import { randomUUID } from "node:crypto";
import {
  CALENDAR_TIMEZONE_OPTIONS,
  getTimezoneOption,
  mapVisualFormatToAnalyticsLabel,
  type CalendarTimezoneOption,
} from "@brandtopost/config";
import {
  TASK_IDS,
  type BundleSocialWebhookPayload,
  type PostStatus,
} from "@brandtopost/contracts";
import {
  findWorkspacePostAcrossStore,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  listAllWorkspacePostsAcrossStore,
  recordUsageLedgerEntry,
  updateWorkspaceAnalyticsState,
  updateWorkspaceCoreState,
  updateWorkspacePostById,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
  ProviderError,
} from "@brandtopost/providers";
import { transitionPostStatus } from "../state-machines";

const logger = createLogger("packages/core:publishing");

export {
  CALENDAR_TIMEZONE_OPTIONS,
  getTimezoneOption,
  mapVisualFormatToAnalyticsLabel,
  type CalendarTimezoneOption,
};

/**
 * Converts a local calendar date ("YYYY-MM-DD") and 24-hour time ("HH:MM")
 * in a given IANA timezone into an exact UTC ISO timestamp (DST-aware).
 */
export function buildScheduledUtcIso(
  dateIso: string,
  time24h: string,
  ianaTimezone: string
): string {
  const dateParts = dateIso.split("-").map(Number);
  const timeParts = time24h.split(":").map(Number);
  const year = dateParts[0] ?? 2026;
  const month = dateParts[1] ?? 1;
  const day = dateParts[2] ?? 1;
  const hour = timeParts[0] ?? 9;
  const minute = timeParts[1] ?? 30;

  const guessUtcMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  try {
    const formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: ianaTimezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const parts = formatter.formatToParts(new Date(guessUtcMs));
    const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
      const val = parts.find((p) => p.type === type)?.value;
      return val ? Number.parseInt(val, 10) : 0;
    };
    const tzAsUtcMs = Date.UTC(
      lookup("year"),
      lookup("month") - 1,
      lookup("day"),
      lookup("hour"),
      lookup("minute"),
      lookup("second")
    );
    const offsetMs = tzAsUtcMs - guessUtcMs;
    return new Date(guessUtcMs - offsetMs).toISOString();
  } catch {
    return new Date(guessUtcMs).toISOString();
  }
}

export function format24hTo12hLabel(time24h: string): string {
  const parts = time24h.split(":").map(Number);
  const rawHour = parts[0] ?? 9;
  const min = parts[1] ?? 30;
  const suffix = rawHour >= 12 ? "PM" : "AM";
  const hour12 = rawHour % 12 === 0 ? 12 : rawHour % 12;
  return `${String(hour12).padStart(2, "0")}:${String(min).padStart(2, "0")} ${suffix}`;
}

export function parseTimePillTo24h(timeLabel: string): {
  time24h: string;
  hour24: number;
  displayLabel: string;
  isIdeaSlot: boolean;
} {
  const trimmed = timeLabel.trim();
  if (trimmed.toLowerCase() === "idea slot") {
    return {
      time24h: "09:30",
      hour24: 10,
      displayLabel: "Idea slot",
      isIdeaSlot: true,
    };
  }

  const amPmMatch = trimmed.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (amPmMatch) {
    const rawH = Number.parseInt(amPmMatch[1] ?? "9", 10);
    const rawM = Number.parseInt(amPmMatch[2] ?? "30", 10);
    const meridiem = (amPmMatch[3] ?? "AM").toUpperCase();
    let hour24 = rawH % 12;
    if (meridiem === "PM") {
      hour24 += 12;
    }
    const time24h = `${String(hour24).padStart(2, "0")}:${String(rawM).padStart(2, "0")}`;
    return {
      time24h,
      hour24,
      displayLabel: format24hTo12hLabel(time24h),
      isIdeaSlot: false,
    };
  }

  const h24Match = trimmed.match(/^(\d{1,2}):(\d{2})$/);
  if (h24Match) {
    const hour24 = Math.min(23, Math.max(0, Number.parseInt(h24Match[1] ?? "9", 10)));
    const min = Math.min(59, Math.max(0, Number.parseInt(h24Match[2] ?? "30", 10)));
    const time24h = `${String(hour24).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    return {
      time24h,
      hour24,
      displayLabel: format24hTo12hLabel(time24h),
      isIdeaSlot: false,
    };
  }

  return {
    time24h: "09:30",
    hour24: 9,
    displayLabel: "09:30 AM",
    isIdeaSlot: false,
  };
}

export function recomputeWorkspaceScheduledCount(workspaceId: string): number {
  const posts = getOrCreateWorkspacePosts(workspaceId);
  const upcomingCount = posts.filter(
    (p) => p.status === "scheduled" || p.status === "planned"
  ).length;
  updateWorkspaceCoreState(workspaceId, (wsDraft) => {
    wsDraft.scheduledCount = upcomingCount;
  });
  return upcomingCount;
}

async function resolveSignedAssetUrl(
  r2Key: string | null,
  fallbackExt: "png" | "pdf"
): Promise<string | undefined> {
  if (!r2Key) return undefined;
  const providers = getProviders();
  try {
    const signed = await providers.storage.createPresignedDownloadUrl({
      key: r2Key,
      expiresInSec: 3600,
    });
    return signed.downloadUrl;
  } catch {
    return `https://assets.brandtopost.com/${encodeURIComponent(r2Key)}.${fallbackExt}`;
  }
}

function appendPublishedPostToAnalytics(post: WorkspacePostRecord): void {
  const externalPostId = post.externalPostId ?? `li_post_${post.id.slice(0, 8)}`;
  const hookLine =
    (post.bodyText.split("\n")[0] ?? post.topic).trim().slice(0, 88) ||
    post.topic;
  const now = new Date();
  const shortMonths = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  const dateLabel = `${shortMonths[now.getMonth()] ?? "Dec"} ${String(
    now.getDate()
  ).padStart(2, "0")}`;
  const snapshotDateIso = now.toISOString().slice(0, 10);

  updateWorkspaceAnalyticsState(post.workspaceId, (draft) => {
    const alreadyExists = draft.posts.some(
      (row) => row.postId === post.id || row.externalPostId === externalPostId
    );
    if (alreadyExists) return;

    draft.posts.unshift({
      id: randomUUID(),
      postId: post.id,
      externalPostId,
      hook: hookLine,
      dateLabel,
      snapshotDateIso,
      format: mapVisualFormatToAnalyticsLabel(post.visualFormat),
      voice: post.voiceName,
      impressions: post.visualFormat === "pdf_deck" ? 1240 : 860,
      likes: 28,
      comments: 7,
      reposts: 2,
      profileVisits: 14,
      outlier: 1.4,
    });
  });
}

export interface PublishScheduledPostResult {
  published: boolean;
  postId: string;
  externalPostId?: string;
  postUrl?: string;
  deduplicated?: boolean;
  skippedReason?: string;
  firstCommentScheduled?: boolean;
}

export async function runPublishScheduledPostWorkflow(input: {
  workspaceId: string;
  postId: string;
  expectedVersion?: number;
  idempotencyKey: string;
  firstCommentDelayMs?: number;
  correlationId?: string;
}): Promise<PublishScheduledPostResult> {
  const providers = getProviders();
  const posts = getOrCreateWorkspacePosts(input.workspaceId);
  const existing = posts.find((p) => p.id === input.postId);

  if (!existing) {
    return {
      published: false,
      postId: input.postId,
      skippedReason: "post_not_found",
    };
  }

  // Non-negotiable guardrail: Planned & Draft rows are strictly inert and NEVER auto-publish
  if (existing.status === "planned" || existing.status === "draft") {
    logger.info(
      { postId: existing.id, status: existing.status },
      "Skipping publish for inert planned/draft post"
    );
    return {
      published: false,
      postId: existing.id,
      skippedReason: `inert_${existing.status}`,
    };
  }

  // Idempotent return if already published
  if (existing.status === "published" && existing.externalPostId) {
    return {
      published: true,
      postId: existing.id,
      externalPostId: existing.externalPostId,
      postUrl: existing.publishedUrl ?? undefined,
      deduplicated: true,
    };
  }

  const lockExpectedVersion = input.expectedVersion ?? existing.version;
  const toPublishing = transitionPostStatus({
    postId: existing.id,
    workspaceId: input.workspaceId,
    currentStatus: existing.status,
    nextStatus: "publishing",
    currentVersion: existing.version,
    expectedVersion: lockExpectedVersion,
    actor: "system:publisher",
    correlationId: input.correlationId ?? getCorrelationId(),
  });

  updateWorkspacePostById(input.workspaceId, existing.id, (draft) => {
    draft.status = toPublishing.nextStatus;
    draft.statusLabel = "Publishing to LinkedIn…";
    draft.version = toPublishing.nextVersion;
    draft.lastPublishError = null;
  });

  const externalAccountId = `bs_acc_${input.workspaceId.slice(0, 8)}`;

  try {
    let publishRes: { externalPostId: string; postUrl?: string };
    const hasReadyVisual =
      existing.visualFormat !== "none" &&
      existing.visualStatus !== "none" &&
      existing.visualStatus !== "degraded_text_only";

    if (existing.visualFormat === "pdf_deck" && hasReadyVisual) {
      const pdfUrl =
        (await resolveSignedAssetUrl(existing.finalAssetR2Key, "pdf")) ??
        `https://assets.brandtopost.com/${existing.id}/deck.pdf`;
      const docTitle =
        existing.visualSpec?.slides[0]?.headline?.slice(0, 110) ||
        existing.topic.slice(0, 110) ||
        "LinkedIn Carousel";

      publishRes = await providers.socialPublisher.publishPdfDocument(
        {
          externalAccountId,
          bodyText: existing.bodyText,
          pdfSignedUrl: pdfUrl,
          documentTitle: docTitle,
        },
        input.idempotencyKey
      );
    } else {
      const imageUrl =
        hasReadyVisual &&
        (existing.visualFormat === "single" ||
          existing.visualFormat === "custom_upload")
          ? await resolveSignedAssetUrl(existing.finalAssetR2Key, "png")
          : undefined;

      publishRes = await providers.socialPublisher.publishTextOrImage(
        {
          externalAccountId,
          bodyText: existing.bodyText,
          imageSignedUrl: imageUrl,
        },
        input.idempotencyKey
      );
    }

    const toPublished = transitionPostStatus({
      postId: existing.id,
      workspaceId: input.workspaceId,
      currentStatus: "publishing",
      nextStatus: "published",
      currentVersion: toPublishing.nextVersion,
      expectedVersion: toPublishing.nextVersion,
      actor: "system:publisher",
      correlationId: input.correlationId ?? getCorrelationId(),
    });

    const publishedIso = new Date().toISOString();
    const updatedPost = updateWorkspacePostById(
      input.workspaceId,
      existing.id,
      (draft) => {
        draft.status = toPublished.nextStatus;
        draft.statusLabel = "Published · Live on LinkedIn";
        draft.externalPostId = publishRes.externalPostId;
        draft.publishedUrl = publishRes.postUrl ?? null;
        draft.publishedAtIso = publishedIso;
        if (!draft.calendarDateIso) {
          draft.calendarDateIso = publishedIso.slice(0, 10);
        }
        draft.version = toPublished.nextVersion;
      }
    );

    recomputeWorkspaceScheduledCount(input.workspaceId);
    recordUsageLedgerEntry({
      workspaceId: input.workspaceId,
      metric: "post_published",
      quantity: 1,
      idempotencyKey: `post_published:${input.workspaceId}:${existing.id}:v${toPublished.nextVersion}`,
    });
    if (updatedPost) {
      appendPublishedPostToAnalytics(updatedPost);
    }

    let firstCommentScheduled = false;
    const trimmedComment = existing.firstCommentText.trim();
    if (existing.autoFirstComment && trimmedComment.length > 0) {
      const delayMs = input.firstCommentDelayMs ?? 60_000;
      const commentIdempotencyKey = `comment:${input.workspaceId}:${existing.id}:${publishRes.externalPostId}`;
      await providers.jobQueue.enqueue(
        TASK_IDS.publishFirstComment,
        {
          workspaceId: input.workspaceId,
          correlationId: input.correlationId ?? getCorrelationId(),
          id: existing.id,
          externalPostId: publishRes.externalPostId,
          commentBody: trimmedComment,
          idempotencyKey: commentIdempotencyKey,
        },
        {
          idempotencyKey: commentIdempotencyKey,
          delayUntil: delayMs > 0 ? new Date(Date.now() + delayMs) : undefined,
        }
      );
      firstCommentScheduled = true;
    }

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: {
        postId: existing.id,
        status: "published",
        externalPostId: publishRes.externalPostId,
        postUrl: publishRes.postUrl ?? null,
      },
    });

    return {
      published: true,
      postId: existing.id,
      externalPostId: publishRes.externalPostId,
      postUrl: publishRes.postUrl,
      firstCommentScheduled,
    };
  } catch (err) {
    const isRetryable =
      err instanceof ProviderError ? err.retryable : true;
    const targetFailureState = isRetryable ? "retrying" : "failed";
    const errMsg =
      err instanceof Error ? err.message : "LinkedIn publish failed";

    const transitionedErr = transitionPostStatus({
      postId: existing.id,
      workspaceId: input.workspaceId,
      currentStatus: "publishing",
      nextStatus: targetFailureState,
      currentVersion: toPublishing.nextVersion,
      expectedVersion: toPublishing.nextVersion,
      actor: "system:publisher",
      correlationId: input.correlationId ?? getCorrelationId(),
    });

    updateWorkspacePostById(input.workspaceId, existing.id, (draft) => {
      draft.status = transitionedErr.nextStatus;
      draft.statusLabel =
        targetFailureState === "retrying"
          ? "Retrying LinkedIn publish…"
          : "Publish failed · Retry ready";
      draft.lastPublishError = errMsg;
      draft.version = transitionedErr.nextVersion;
    });

    broadcastWorkspaceRealtimeEvent({
      workspaceId: input.workspaceId,
      table: "posts",
      payload: {
        postId: existing.id,
        status: targetFailureState,
        error: errMsg,
      },
    });

    throw err;
  }
}

export async function runPublishFirstCommentWorkflow(input: {
  workspaceId: string;
  postId: string;
  externalPostId?: string;
  commentBody?: string;
  idempotencyKey: string;
  correlationId?: string;
}): Promise<{
  commented: boolean;
  postId: string;
  commentId?: string;
  deduplicated?: boolean;
}> {
  const providers = getProviders();
  const existing = getOrCreateWorkspacePosts(input.workspaceId).find(
    (p) => p.id === input.postId
  );
  if (!existing) {
    return { commented: false, postId: input.postId };
  }

  if (existing.firstCommentId) {
    return {
      commented: true,
      postId: existing.id,
      commentId: existing.firstCommentId,
      deduplicated: true,
    };
  }

  const targetExternalPostId = input.externalPostId ?? existing.externalPostId;
  const targetBody = (input.commentBody ?? existing.firstCommentText).trim();
  if (!targetExternalPostId || targetBody.length === 0) {
    return { commented: false, postId: existing.id };
  }

  const res = await providers.socialPublisher.postFirstComment(
    {
      externalPostId: targetExternalPostId,
      body: targetBody,
    },
    input.idempotencyKey
  );

  updateWorkspacePostById(input.workspaceId, existing.id, (draft) => {
    draft.firstCommentId = res.commentId;
    draft.statusLabel = "Published · 1st Comment Live";
    draft.version += 1;
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "posts",
    payload: {
      postId: existing.id,
      firstCommentId: res.commentId,
    },
  });

  return {
    commented: true,
    postId: existing.id,
    commentId: res.commentId,
  };
}

/**
 * 5-minute overdue safety sweeper (Section 8: cron.publish-sweeper).
 * Finds any `scheduled` post > 2 minutes overdue and re-enqueues `publish.schedule-post`
 * using a deterministic idempotency key so posts never get stuck or double-published.
 */
export async function runPublishSweeperWorkflow(options?: {
  nowUtc?: Date;
  overdueThresholdMs?: number;
}): Promise<{
  sweptAtIso: string;
  overdueFound: number;
  reEnqueuedPostIds: string[];
}> {
  const now = options?.nowUtc ?? new Date();
  const thresholdMs = options?.overdueThresholdMs ?? 2 * 60_000;
  const cutoffMs = now.getTime() - thresholdMs;

  const allPosts = listAllWorkspacePostsAcrossStore();
  const overduePosts = allPosts.filter((post) => {
    if (post.status !== "scheduled" || !post.scheduledForIso) {
      return false;
    }
    const scheduledMs = Date.parse(post.scheduledForIso);
    return Number.isFinite(scheduledMs) && scheduledMs <= cutoffMs;
  });

  const providers = getProviders();
  const reEnqueuedPostIds: string[] = [];

  for (const post of overduePosts) {
    const idempotencyKey = `publish:${post.workspaceId}:${post.id}:${post.scheduledForIso}`;
    await providers.jobQueue.enqueue(
      TASK_IDS.publishSchedulePost,
      {
        workspaceId: post.workspaceId,
        correlationId: getCorrelationId(),
        id: post.id,
        expectedVersion: post.version,
        idempotencyKey,
      },
      {
        idempotencyKey: `sweeper:${idempotencyKey}`,
      }
    );
    reEnqueuedPostIds.push(post.id);
  }

  return {
    sweptAtIso: now.toISOString(),
    overdueFound: overduePosts.length,
    reEnqueuedPostIds,
  };
}

/**
 * Reconciles incoming bundle.social webhook events (`post.published`, `post.failed`, `comment.created`).
 */
export function reconcileBundleSocialWebhookEvent(
  payload: BundleSocialWebhookPayload
): {
  matched: boolean;
  workspaceId?: string;
  postId?: string;
  resultingStatus?: string;
} {
  const target = findWorkspacePostAcrossStore((post) => {
    if (
      payload.workspaceId &&
      payload.postId &&
      post.workspaceId === payload.workspaceId &&
      post.id === payload.postId
    ) {
      return true;
    }
    return post.externalPostId === payload.externalPostId;
  });

  if (!target) {
    return { matched: false };
  }

  // Ensure workspace core state exists before updating counters
  getOrCreateWorkspaceCoreState({
    workspaceId: target.workspaceId,
    ownerUserId: target.workspaceId,
    fullName: "Arjun Mehta",
  });

  if (payload.event === "comment.created") {
    const updated = updateWorkspacePostById(
      target.workspaceId,
      target.id,
      (draft) => {
        if (payload.commentId) {
          draft.firstCommentId = payload.commentId;
        }
        draft.statusLabel = "Published · 1st Comment Live";
        draft.version += 1;
      }
    );
    broadcastWorkspaceRealtimeEvent({
      workspaceId: target.workspaceId,
      table: "posts",
      payload: {
        postId: target.id,
        firstCommentId: updated?.firstCommentId ?? null,
      },
    });
    return {
      matched: true,
      workspaceId: target.workspaceId,
      postId: target.id,
      resultingStatus: updated?.status,
    };
  }

  if (payload.event === "post.published") {
    if (target.status === "published") {
      updateWorkspacePostById(target.workspaceId, target.id, (draft) => {
        draft.externalPostId = payload.externalPostId;
        if (payload.postUrl) {
          draft.publishedUrl = payload.postUrl;
        }
      });
      return {
        matched: true,
        workspaceId: target.workspaceId,
        postId: target.id,
        resultingStatus: "published",
      };
    }

    let currentStatus: PostStatus = target.status;
    let currentVersion = target.version;

    if (currentStatus === "scheduled" || currentStatus === "retrying") {
      const step1 = transitionPostStatus({
        postId: target.id,
        workspaceId: target.workspaceId,
        currentStatus,
        nextStatus: "publishing",
        currentVersion,
        expectedVersion: currentVersion,
        actor: "webhook:bundle_social",
      });
      currentStatus = step1.nextStatus;
      currentVersion = step1.nextVersion;
    }

    if (currentStatus === "publishing") {
      const step2 = transitionPostStatus({
        postId: target.id,
        workspaceId: target.workspaceId,
        currentStatus,
        nextStatus: "published",
        currentVersion,
        expectedVersion: currentVersion,
        actor: "webhook:bundle_social",
      });
      currentStatus = step2.nextStatus;
      currentVersion = step2.nextVersion;
    }

    const updated = updateWorkspacePostById(
      target.workspaceId,
      target.id,
      (draft) => {
        draft.status = "published";
        draft.statusLabel = "Published · Live on LinkedIn";
        draft.externalPostId = payload.externalPostId;
        draft.publishedUrl = payload.postUrl ?? draft.publishedUrl ?? null;
        draft.publishedAtIso = payload.occurredAtIso ?? new Date().toISOString();
        draft.version = currentVersion;
      }
    );

    recomputeWorkspaceScheduledCount(target.workspaceId);
    if (updated) {
      appendPublishedPostToAnalytics(updated);
    }

    broadcastWorkspaceRealtimeEvent({
      workspaceId: target.workspaceId,
      table: "posts",
      payload: {
        postId: target.id,
        status: "published",
        externalPostId: payload.externalPostId,
      },
    });

    return {
      matched: true,
      workspaceId: target.workspaceId,
      postId: target.id,
      resultingStatus: "published",
    };
  }

  // payload.event === "post.failed"
  let failStatus: PostStatus = target.status;
  let failVersion = target.version;

  if (failStatus === "scheduled") {
    const step1 = transitionPostStatus({
      postId: target.id,
      workspaceId: target.workspaceId,
      currentStatus: failStatus,
      nextStatus: "publishing",
      currentVersion: failVersion,
      expectedVersion: failVersion,
      actor: "webhook:bundle_social",
    });
    failStatus = step1.nextStatus;
    failVersion = step1.nextVersion;
  }

  if (failStatus === "publishing" || failStatus === "retrying") {
    const step2 = transitionPostStatus({
      postId: target.id,
      workspaceId: target.workspaceId,
      currentStatus: failStatus,
      nextStatus: "failed",
      currentVersion: failVersion,
      expectedVersion: failVersion,
      actor: "webhook:bundle_social",
    });
    failStatus = step2.nextStatus;
    failVersion = step2.nextVersion;
  }

  updateWorkspacePostById(target.workspaceId, target.id, (draft) => {
    draft.status = "failed";
    draft.statusLabel = "Publish failed · Retry ready";
    draft.lastPublishError =
      payload.errorMessage ?? "bundle.social reported a publish error";
    draft.version = failVersion;
  });

  recomputeWorkspaceScheduledCount(target.workspaceId);
  broadcastWorkspaceRealtimeEvent({
    workspaceId: target.workspaceId,
    table: "posts",
    payload: {
      postId: target.id,
      status: "failed",
      error: payload.errorMessage ?? null,
    },
  });

  return {
    matched: true,
    workspaceId: target.workspaceId,
    postId: target.id,
    resultingStatus: "failed",
  };
}

"use server";

import { randomUUID } from "node:crypto";
import { R2_KEYS } from "@brandtopost/config";
import { TASK_IDS } from "@brandtopost/contracts";
import {
  buildScheduledUtcIso,
  ensureFakeOnboardingJobRunnerRegistered,
  format24hTo12hLabel,
  recomputeWorkspaceScheduledCount,
  runPostGenerateWorkflow,
  runPublishScheduledPostWorkflow,
  runSuggestPostIdeasWorkflow,
  runVisualGenerateWorkflow,
  transitionPostStatus,
} from "@brandtopost/core";
import type { PostIdeaSuggestion } from "@brandtopost/contracts";
import {
  flushPendingPostgresWrites,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  prependWorkspacePost,
  updateWorkspaceCoreState,
  updateWorkspacePostById,
  type WorkspaceCoreState,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import {
  getCorrelationId,
  withCorrelationContext,
} from "@brandtopost/observability";
import {
  getProviders,
  type AuthenticatedSessionUser,
} from "@brandtopost/providers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentSessionUser } from "@/lib/session";

async function requireAuthenticatedUser(): Promise<AuthenticatedSessionUser> {
  const user = await getCurrentSessionUser();
  if (!user) {
    redirect("/login");
  }
  return user;
}

export interface PostsWorkspaceSnapshot {
  ws: WorkspaceCoreState;
  posts: WorkspacePostRecord[];
  error?: string;
}

function formatActionError(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim().length > 0) {
    return err.message.slice(0, 220);
  }
  return fallback;
}

function buildSnapshot(user: AuthenticatedSessionUser): PostsWorkspaceSnapshot {
  const ws = getOrCreateWorkspaceCoreState({
    workspaceId: user.workspaceId,
    ownerUserId: user.userId,
    fullName: user.fullName,
  });
  const posts = getOrCreateWorkspacePosts(user.workspaceId);
  return { ws, posts };
}

export async function getPostsWorkspaceSnapshotAction(): Promise<PostsWorkspaceSnapshot> {
  const user = await requireAuthenticatedUser();
  return buildSnapshot(user);
}

const PostTypeSchema = z.enum([
  "story",
  "contrarian",
  "howto",
  "win",
  "bts",
]);

const RequestedVisualFormatSchema = z.enum([
  "auto",
  "single",
  "pdf_deck",
  "none",
]);

const InspirationMediaCardSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("editorial-dark-quote"),
    badge: z.string(),
    portrait: z.string(),
    kicker: z.string(),
    headline: z.string(),
    sub: z.string(),
    footer: z.string(),
  }),
  z.object({
    kind: z.literal("candid-photo"),
    img: z.string(),
    caption: z.string(),
  }),
  z.object({
    kind: z.literal("article-card"),
    publication: z.string(),
    section: z.string(),
    headline: z.string(),
    dek: z.string(),
    img: z.string(),
  }),
  z.object({
    kind: z.literal("compare-card"),
    kicker: z.string(),
    headline: z.string(),
    leftLabel: z.string(),
    leftTitle: z.string(),
    leftSub: z.string(),
    rightLabel: z.string(),
    rightTitle: z.string(),
    rightSub: z.string(),
  }),
  z.object({
    kind: z.literal("carousel-preview"),
    slides: z.string(),
    kicker: z.string(),
    headline: z.string(),
    sub: z.string(),
    bg: z.string(),
  }),
  z.object({
    kind: z.literal("blueprint-card"),
    kicker: z.string(),
    title: z.string(),
    steps: z.array(z.object({ num: z.string(), label: z.string() })),
  }),
]);

const GenerateGuidedPostSchema = z
  .object({
    postType: PostTypeSchema,
    topic: z.string().trim().max(400).default(""),
    proof: z.string().trim().max(260).optional(),
    voiceStyleId: z.string().min(1).max(100),
    brandBlend: z.boolean(),
    requestedVisualFormat: RequestedVisualFormatSchema,
    customArtDirection: z.string().trim().max(240).optional(),
    brandAssetMode: z.enum(["none", "auto", "selected"]).optional(),
    selectedBrandAssetId: z.string().max(120).nullable().optional(),
    inspirationRemix: z
      .object({
        author: z.string().trim().min(1).max(120),
        fullText: z.string().trim().min(5).max(6000),
        media: InspirationMediaCardSchema.optional(),
        usePostFormat: z.boolean(),
        useImageStyle: z.boolean(),
        customTopic: z.string().trim().max(400).optional(),
      })
      .optional(),
  })
  .superRefine((val, ctx) => {
    if (!val.inspirationRemix && val.topic.trim().length < 3) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["topic"],
        message: "Topic must be at least 3 characters.",
      });
    }
  });

const SuggestPostIdeasSchema = z.object({
  voiceStyleId: z.string().min(1).max(100),
  brandBlend: z.boolean(),
  excludeLabels: z.array(z.string().max(80)).max(24).optional(),
  forceRefresh: z.boolean().optional(),
});

export async function suggestPostIdeasAction(
  rawInput: z.input<typeof SuggestPostIdeasSchema>
): Promise<{
  ideas: PostIdeaSuggestion[];
  contextKey: string;
  ws: WorkspaceCoreState;
  error?: string;
}> {
  const input = SuggestPostIdeasSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const res = await runSuggestPostIdeasWorkflow({
          workspaceId: user.workspaceId,
          voiceStyleId: input.voiceStyleId,
          brandBlend: input.brandBlend,
          excludeLabels: input.excludeLabels,
          forceRefresh: input.forceRefresh,
        });
        if (!res.fromCache) {
          await flushPendingPostgresWrites();
        }
        const ws = getOrCreateWorkspaceCoreState({
          workspaceId: user.workspaceId,
          ownerUserId: user.userId,
          fullName: user.fullName,
        });
        return {
          ideas: res.ideas,
          contextKey: res.contextKey,
          ws,
        };
      } catch (err) {
        const ws = getOrCreateWorkspaceCoreState({
          workspaceId: user.workspaceId,
          ownerUserId: user.userId,
          fullName: user.fullName,
        });
        return {
          ideas: ws.suggestedIdeas?.items ?? [],
          contextKey: ws.suggestedIdeas?.contextKey ?? "",
          ws,
          error: formatActionError(
            err,
            "Could not refresh brand ideas right now — try again."
          ),
        };
      }
    }
  );
}

export async function generateGuidedPostAction(
  rawInput: z.input<typeof GenerateGuidedPostSchema>
): Promise<PostsWorkspaceSnapshot & { createdPost?: WorkspacePostRecord }> {
  const input = GenerateGuidedPostSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        ensureFakeOnboardingJobRunnerRegistered();

        // Clear Story Vault prefill once consumed
        updateWorkspaceCoreState(user.workspaceId, (draft) => {
          draft.draftPrefill = null;
          draft.activeStyleId = input.voiceStyleId;
        });

        const createdPost = await runPostGenerateWorkflow({
          workspaceId: user.workspaceId,
          postType: input.postType,
          topic: input.topic,
          proof: input.proof,
          voiceStyleId: input.voiceStyleId,
          brandBlend: input.brandBlend,
          requestedVisualFormat: input.requestedVisualFormat,
          customArtDirection: input.customArtDirection,
          brandAssetMode: input.brandAssetMode,
          selectedBrandAssetId: input.selectedBrandAssetId,
          inspirationRemix: input.inspirationRemix,
        });

        revalidatePath("/posts");
        revalidatePath("/calendar");
        return {
          ...buildSnapshot(user),
          createdPost,
        };
      } catch (err) {
        return {
          ...buildSnapshot(user),
          error: formatActionError(
            err,
            "Post generation timed out or failed — please try again."
          ),
        };
      }
    }
  );
}

const CreateManualPostSchema = z.object({
  bodyText: z.string().trim().min(5).max(3000),
  voiceStyleId: z.string().min(1).max(100),
  brandBlend: z.boolean(),
  requestedVisualFormat: RequestedVisualFormatSchema,
  customArtDirection: z.string().trim().max(240).optional(),
  brandAssetMode: z.enum(["none", "auto", "selected"]).optional(),
  selectedBrandAssetId: z.string().max(120).nullable().optional(),
});

export async function createManualPostAction(
  rawInput: z.input<typeof CreateManualPostSchema>
): Promise<PostsWorkspaceSnapshot & { createdPost?: WorkspacePostRecord }> {
  const input = CreateManualPostSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        ensureFakeOnboardingJobRunnerRegistered();
        const core = getOrCreateWorkspaceCoreState({
          workspaceId: user.workspaceId,
          ownerUserId: user.userId,
          fullName: user.fullName,
        });

        const activeStyle =
          core.styles.find((s) => s.id === input.voiceStyleId) ?? core.styles[0];
        const inspected = inspectAndCleanCaption(input.bodyText, {
          extraBannedPhrases: core.brain.bannedPhrases,
        });

        const firstLine = (
          inspected.cleanedBody.split("\n")[0] ?? input.bodyText
        ).slice(0, 84);
        const postId = randomUUID();
        const nowIso = new Date().toISOString();

        const manualPost: WorkspacePostRecord = {
          id: postId,
          workspaceId: user.workspaceId,
          status: "draft",
          statusLabel: "Draft",
          sourceKind: "manual",
          postType: "story",
          topic: firstLine,
          proof: "",
          voiceStyleId: activeStyle?.id ?? "own",
          voiceName: activeStyle?.name ?? "My own voice",
          brandBlendUsed: input.brandBlend && core.brand.companyBrandEnabled,
          bodyText: inspected.cleanedBody || input.bodyText,
          firstCommentText: inspected.suggestedFirstComment ?? "",
          autoFirstComment: Boolean(inspected.suggestedFirstComment),
          scheduledForIso: null,
          visualFormat:
            input.requestedVisualFormat === "none" ? "none" : "single",
          visualStatus:
            input.requestedVisualFormat === "none" ? "none" : "queued",
          visualSpec: null,
          visualConceptLabel:
            input.requestedVisualFormat === "none"
              ? "Text-only post"
              : "Generating Native 4:5 visual…",
          customArtDirection: input.customArtDirection ?? "",
          ...(input.brandAssetMode ? { brandAssetMode: input.brandAssetMode } : {}),
          ...(input.selectedBrandAssetId !== undefined
            ? { selectedBrandAssetId: input.selectedBrandAssetId }
            : {}),
          uploadedMediaDataUrl: null,
          finalAssetR2Key: null,
          qcScore: null,
          version: 1,
          createdAtIso: nowIso,
          updatedAtIso: nowIso,
        };

        prependWorkspacePost(user.workspaceId, manualPost);

        let finalPost = manualPost;
        if (input.requestedVisualFormat !== "none") {
          const rendered = await runVisualGenerateWorkflow({
            workspaceId: user.workspaceId,
            postId,
            requestedFormat: input.requestedVisualFormat,
            customArtDirection: input.customArtDirection,
            brandAssetMode: input.brandAssetMode,
            selectedBrandAssetId: input.selectedBrandAssetId,
          });
          if (rendered) {
            finalPost = rendered;
          }
        }

        revalidatePath("/posts");
        return {
          ...buildSnapshot(user),
          createdPost: finalPost,
        };
      } catch (err) {
        return {
          ...buildSnapshot(user),
          error: formatActionError(
            err,
            "Could not save manual post right now — please try again."
          ),
        };
      }
    }
  );
}

const PostIdOnlySchema = z.object({
  postId: z.string().min(1).max(100),
  brandAssetMode: z.enum(["none", "auto", "selected"]).optional(),
  selectedBrandAssetId: z.string().max(120).nullable().optional(),
});

export async function regeneratePostVisualAction(
  rawInput: z.input<typeof PostIdOnlySchema>
): Promise<PostsWorkspaceSnapshot> {
  const input = PostIdOnlySchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
          (p) => p.id === input.postId
        );
        if (existing) {
          const fmt =
            existing.visualFormat === "pdf_deck" ? "pdf_deck" : "single";
          await runVisualGenerateWorkflow({
            workspaceId: user.workspaceId,
            postId: input.postId,
            requestedFormat: fmt,
            customArtDirection: existing.customArtDirection,
            brandAssetMode: input.brandAssetMode ?? existing.brandAssetMode,
            selectedBrandAssetId:
              input.selectedBrandAssetId !== undefined
                ? input.selectedBrandAssetId
                : existing.selectedBrandAssetId,
          });
        }
        revalidatePath("/posts");
        return buildSnapshot(user);
      } catch (err) {
        return {
          ...buildSnapshot(user),
          error: formatActionError(err, "Visual regeneration failed — try again."),
        };
      }
    }
  );
}

const SwitchPostVisualFormatSchema = z.object({
  postId: z.string().min(1).max(100),
  targetFormat: z.enum(["single", "pdf_deck", "none"]),
});

export async function switchPostVisualFormatAction(
  rawInput: z.input<typeof SwitchPostVisualFormatSchema>
): Promise<PostsWorkspaceSnapshot> {
  const input = SwitchPostVisualFormatSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        await runVisualGenerateWorkflow({
          workspaceId: user.workspaceId,
          postId: input.postId,
          requestedFormat: input.targetFormat,
        });
        revalidatePath("/posts");
        return buildSnapshot(user);
      } catch (err) {
        return {
          ...buildSnapshot(user),
          error: formatActionError(err, "Could not switch visual format — try again."),
        };
      }
    }
  );
}

const UploadCustomPostVisualSchema = z.object({
  postId: z.string().min(1).max(100),
  fileName: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(3).max(80),
  dataUrl: z.string().min(20).max(5_600_000),
});

export async function uploadCustomPostVisualAction(
  rawInput: z.input<typeof UploadCustomPostVisualSchema>
): Promise<PostsWorkspaceSnapshot> {
  const input = UploadCustomPostVisualSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const providers = getProviders();
      const commaIdx = input.dataUrl.indexOf(",");
      if (commaIdx < 0) {
        throw new Error("Invalid visual upload payload");
      }
      const header = input.dataUrl.slice(0, commaIdx);
      const payload = input.dataUrl.slice(commaIdx + 1);
      const bodyBuffer = header.includes(";base64")
        ? Buffer.from(payload, "base64")
        : Buffer.from(decodeURIComponent(payload), "utf8");

      if (bodyBuffer.byteLength > 4 * 1024 * 1024) {
        throw new Error("Uploaded visual must be 4MB or smaller");
      }

      const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
        (p) => p.id === input.postId
      );
      const nextVersion = (existing?.version ?? 1) + 1;
      const r2Key = R2_KEYS.postFinalPng(
        user.workspaceId,
        input.postId,
        nextVersion
      );
      await providers.storage.putObject({
        key: r2Key,
        body: bodyBuffer,
        contentType: input.mimeType,
      });

      updateWorkspacePostById(user.workspaceId, input.postId, (draft) => {
        draft.visualFormat = "custom_upload";
        draft.visualStatus = "ready";
        // In live mode, serve directly from R2 via /api/posts/[id]/asset instead of bloating Postgres JSONB with multi-MB base64
        draft.uploadedMediaDataUrl =
          providers.mode === "live" ? null : input.dataUrl;
        draft.finalAssetR2Key = r2Key;
        draft.visualConceptLabel = `Uploaded · ${input.fileName.slice(0, 28)}`;
        draft.version = nextVersion;
      });

      revalidatePath("/posts");
      return buildSnapshot(user);
    }
  );
}

const UpdatePostCopyAndStatusSchema = z.object({
  postId: z.string().min(1).max(100),
  expectedVersion: z.number().int().positive(),
  bodyText: z.string().trim().min(5).max(3000),
  firstCommentText: z.string().trim().max(1250),
  nextStatus: z.enum(["draft", "planned"]).optional(),
});

export async function updatePostCopyAndStatusAction(
  rawInput: z.input<typeof UpdatePostCopyAndStatusSchema>
): Promise<PostsWorkspaceSnapshot> {
  const input = UpdatePostCopyAndStatusSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
        (p) => p.id === input.postId
      );
      if (!existing) {
        return buildSnapshot(user);
      }

      let nextStatus = existing.status;
      let nextVersion = existing.version + 1;
      let nextStatusLabel = existing.statusLabel;

      if (input.nextStatus && input.nextStatus !== existing.status) {
        const transitioned = transitionPostStatus({
          postId: existing.id,
          workspaceId: user.workspaceId,
          currentStatus: existing.status,
          nextStatus: input.nextStatus,
          currentVersion: existing.version,
          expectedVersion: input.expectedVersion,
          actor: `user:${user.userId}`,
          correlationId: getCorrelationId(),
        });
        nextStatus = transitioned.nextStatus;
        nextVersion = transitioned.nextVersion;
        nextStatusLabel =
          nextStatus === "planned" ? "Planned · Idea slot" : "Draft";
      }

      updateWorkspacePostById(user.workspaceId, input.postId, (draft) => {
        draft.bodyText = input.bodyText;
        draft.firstCommentText = input.firstCommentText;
        draft.autoFirstComment = input.firstCommentText.length > 0;
        draft.status = nextStatus;
        draft.statusLabel = nextStatusLabel;
        if (nextStatus === "planned") {
          draft.scheduledForIso = null;
          draft.calendarTimeLabel = "Idea slot";
          if (!draft.calendarDateIso) {
            draft.calendarDateIso = new Date(Date.now() + 86_400_000)
              .toISOString()
              .slice(0, 10);
          }
          if (typeof draft.calendarHour !== "number") {
            draft.calendarHour = 10;
          }
        }
        draft.version = nextVersion;
      });

      recomputeWorkspaceScheduledCount(user.workspaceId);
      revalidatePath("/posts");
      revalidatePath("/calendar");
      return buildSnapshot(user);
    }
  );
}

const SchedulePostSchema = z.object({
  postId: z.string().min(1).max(100),
  expectedVersion: z.number().int().positive(),
  scheduledDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledTime: z.string().regex(/^\d{2}:\d{2}$/),
  autoFirstComment: z.boolean(),
});

export async function schedulePostAction(
  rawInput: z.input<typeof SchedulePostSchema>
): Promise<PostsWorkspaceSnapshot> {
  const input = SchedulePostSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      ensureFakeOnboardingJobRunnerRegistered();
      const providers = getProviders();
      const ws = getOrCreateWorkspaceCoreState({
        workspaceId: user.workspaceId,
        ownerUserId: user.userId,
        fullName: user.fullName,
      });
      const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
        (p) => p.id === input.postId
      );
      if (!existing) {
        return buildSnapshot(user);
      }

      let nextVersion = existing.version + 1;
      if (existing.status !== "scheduled") {
        const transitioned = transitionPostStatus({
          postId: existing.id,
          workspaceId: user.workspaceId,
          currentStatus: existing.status,
          nextStatus: "scheduled",
          currentVersion: existing.version,
          expectedVersion: input.expectedVersion,
          actor: `user:${user.userId}`,
          correlationId: getCorrelationId(),
        });
        nextVersion = transitioned.nextVersion;
      }

      const scheduledIso = buildScheduledUtcIso(
        input.scheduledDate,
        input.scheduledTime,
        ws.timezone
      );
      const parsedHour = Number.parseInt(
        input.scheduledTime.split(":")[0] ?? "9",
        10
      );
      const displayTimeLabel = format24hTo12hLabel(input.scheduledTime);

      updateWorkspacePostById(user.workspaceId, input.postId, (draft) => {
        draft.status = "scheduled";
        draft.statusLabel = `Scheduled · ${input.scheduledDate} ${input.scheduledTime}`;
        draft.scheduledForIso = scheduledIso;
        draft.calendarDateIso = input.scheduledDate;
        draft.calendarTimeLabel = displayTimeLabel;
        draft.calendarHour = Number.isFinite(parsedHour) ? parsedHour : 9;
        draft.autoFirstComment = input.autoFirstComment;
        draft.version = nextVersion;
      });

      recomputeWorkspaceScheduledCount(user.workspaceId);

      const idempotencyKey = `schedule:${user.workspaceId}:${input.postId}:${scheduledIso}`;
      await providers.jobQueue.enqueue(
        TASK_IDS.publishSchedulePost,
        {
          workspaceId: user.workspaceId,
          id: input.postId,
          postId: input.postId,
          expectedVersion: nextVersion,
          idempotencyKey,
          scheduledForIso: scheduledIso,
          autoFirstComment: input.autoFirstComment,
          correlationId: getCorrelationId(),
        },
        {
          idempotencyKey,
          delayUntil: new Date(scheduledIso),
        }
      );

      revalidatePath("/posts");
      revalidatePath("/calendar");
      return buildSnapshot(user);
    }
  );
}

const PublishNowSchema = z.object({
  postId: z.string().min(1).max(100),
  expectedVersion: z.number().int().positive(),
  autoFirstComment: z.boolean(),
});

export async function publishNowAction(
  rawInput: z.input<typeof PublishNowSchema>
): Promise<PostsWorkspaceSnapshot> {
  const input = PublishNowSchema.parse(rawInput);
  const user = await requireAuthenticatedUser();

  return withCorrelationContext(
    { workspaceId: user.workspaceId, actor: `user:${user.userId}` },
    async () => {
      try {
        ensureFakeOnboardingJobRunnerRegistered();
        const existing = getOrCreateWorkspacePosts(user.workspaceId).find(
          (p) => p.id === input.postId
        );
        if (!existing || existing.status === "published") {
          return buildSnapshot(user);
        }

        let readyVersion = existing.version;
        if (existing.status !== "scheduled") {
          const toScheduled = transitionPostStatus({
            postId: existing.id,
            workspaceId: user.workspaceId,
            currentStatus: existing.status,
            nextStatus: "scheduled",
            currentVersion: existing.version,
            expectedVersion: input.expectedVersion,
            actor: `user:${user.userId}`,
            correlationId: getCorrelationId(),
          });
          readyVersion = toScheduled.nextVersion;
        }

        const nowIso = new Date().toISOString();
        updateWorkspacePostById(user.workspaceId, input.postId, (draft) => {
          draft.status = "scheduled";
          draft.scheduledForIso = nowIso;
          draft.autoFirstComment = input.autoFirstComment;
          draft.version = readyVersion;
        });

        await runPublishScheduledPostWorkflow({
          workspaceId: user.workspaceId,
          postId: input.postId,
          expectedVersion: readyVersion,
          idempotencyKey: `publish_now:${user.workspaceId}:${input.postId}:v${readyVersion}`,
          firstCommentDelayMs: 0,
          correlationId: getCorrelationId(),
        });

        revalidatePath("/posts");
        revalidatePath("/calendar");
        revalidatePath("/analytics");
        return buildSnapshot(user);
      } catch (err) {
        return {
          ...buildSnapshot(user),
          error: formatActionError(
            err,
            "LinkedIn publish failed — check your LinkedIn connection and retry."
          ),
        };
      }
    }
  );
}

export async function clearDraftPrefillAction(): Promise<PostsWorkspaceSnapshot> {
  const user = await requireAuthenticatedUser();
  updateWorkspaceCoreState(user.workspaceId, (draft) => {
    draft.draftPrefill = null;
  });
  revalidatePath("/posts");
  return buildSnapshot(user);
}

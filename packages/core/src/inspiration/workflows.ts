import { randomUUID } from "node:crypto";
import { LINKEDIN_LIMITS } from "@brandtopost/config";
import { InspirationQuerySchema, TASK_IDS } from "@brandtopost/contracts";
import {
  getOrCreateWorkspaceInspirationState,
  listAllInspirationStatesAcrossStore,
  updateWorkspaceCoreState,
  updateWorkspaceInspirationState,
  type InspirationPostItem,
  type WorkspaceInspirationState,
} from "@brandtopost/db";
import { getCorrelationId } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";

/**
 * Creator-relative Outlier Multiplier:
 * Compares a post's weighted LinkedIn engagement against the creator's personal median baseline.
 */
export function computeCreatorOutlierScore(input: {
  likesCount: number;
  commentsCount: number;
  repostsCount: number;
  baselineEngagement: number;
}): number {
  const weighted =
    Math.max(0, input.likesCount) +
    Math.max(0, input.commentsCount) * 3 +
    Math.max(0, input.repostsCount) * 4;
  const safeBaseline = Math.max(10, input.baselineEngagement);
  const ratio = weighted / safeBaseline;
  return Number(Math.max(0.4, Math.min(12, ratio)).toFixed(1));
}

export function queryWorkspaceInspirationFeedWorkflow(
  workspaceId: string,
  rawQuery: unknown
): {
  posts: InspirationPostItem[];
  topics: string[];
  followedCount: number;
  maxFollowedCreators: number;
  savedCount: number;
} {
  const query = InspirationQuerySchema.parse(rawQuery ?? {});
  const state = getOrCreateWorkspaceInspirationState(workspaceId);
  const qLower = (query.q ?? "").trim().toLowerCase();

  let filtered = state.posts.filter((p) => {
    if (query.topic !== "All" && p.topic !== query.topic) return false;
    if (p.daysAgo > query.days) return false;
    if (query.followingOnly && !p.following) return false;

    if (query.signal === "outliers" && p.outlier < 2.0) return false;
    if (query.signal === "hidden_gems" && !(p.outlier >= 2.0 && p.likes < 500)) {
      return false;
    }
    if (
      query.signal === "top_performers" &&
      !(p.outlier >= 1.8 && p.comments >= 100)
    ) {
      return false;
    }
    if (query.signal === "popular" && p.likes < 1000) return false;
    if (query.signal === "saved" && !p.saved) return false;

    if (
      qLower.length > 0 &&
      !p.full.toLowerCase().includes(qLower) &&
      !p.author.toLowerCase().includes(qLower) &&
      !p.topic.toLowerCase().includes(qLower)
    ) {
      return false;
    }
    return true;
  });

  filtered = [...filtered].sort((a, b) => {
    if (query.sort === "outlier") return b.outlier - a.outlier;
    if (query.sort === "likes") return b.likes - a.likes;
    if (query.sort === "comments") return b.comments - a.comments;
    return a.daysAgo - b.daysAgo;
  });

  return {
    posts: filtered,
    topics: state.topics,
    followedCount: state.followedSlugs.length,
    maxFollowedCreators: LINKEDIN_LIMITS.maxFollowedCreatorsPerWorkspace,
    savedCount: state.posts.filter((p) => p.saved).length,
  };
}

export async function importInspirationCreatorWorkflow(input: {
  workspaceId: string;
  linkedinProfileUrl: string;
}): Promise<{
  ok: boolean;
  error?: string;
  addedCreatorName?: string;
  state: WorkspaceInspirationState;
}> {
  const current = getOrCreateWorkspaceInspirationState(input.workspaceId);
  if (
    current.followedSlugs.length >=
    LINKEDIN_LIMITS.maxFollowedCreatorsPerWorkspace
  ) {
    return {
      ok: false,
      error: `Workspace limit reached (${LINKEDIN_LIMITS.maxFollowedCreatorsPerWorkspace} followed creators max).`,
      state: current,
    };
  }

  const slugMatch = input.linkedinProfileUrl.match(
    /linkedin\.com\/in\/([^/?#]+)/i
  );
  if (!slugMatch?.[1]) {
    return {
      ok: false,
      error: "Paste a valid personal LinkedIn profile URL (linkedin.com/in/slug).",
      state: current,
    };
  }

  const providers = getProviders();
  const scraped = await providers.linkedInScraper.scrapeCreatorPosts(
    input.linkedinProfileUrl,
    5
  );
  const slug = scraped.profile.linkedinSlug.toLowerCase();

  const engagements = scraped.posts.map(
    (p) => p.likesCount + p.commentsCount * 3 + p.repostsCount * 4
  );
  const sortedEng = [...engagements].sort((a, b) => a - b);
  const medianBaseline =
    sortedEng[Math.floor(sortedEng.length / 2)] ?? 120;

  const isLive = providers.mode === "live";
  const topScraped = scraped.posts[0];
  const outlier = topScraped
    ? computeCreatorOutlierScore({
        likesCount: isLive ? topScraped.likesCount : topScraped.likesCount + 180,
        commentsCount: isLive ? topScraped.commentsCount : topScraped.commentsCount + 34,
        repostsCount: isLive ? topScraped.repostsCount : topScraped.repostsCount + 9,
        baselineEngagement: medianBaseline,
      })
    : isLive
      ? 1.0
      : 2.9;

  const updated = updateWorkspaceInspirationState(input.workspaceId, (draft) => {
    if (!draft.followedSlugs.includes(slug)) {
      draft.followedSlugs.push(slug);
    }

    const existingForSlug = draft.posts.filter((p) => p.creatorSlug === slug);
    if (existingForSlug.length > 0) {
      for (const item of existingForSlug) {
        item.following = true;
      }
      return;
    }

    const bodyFull =
      topScraped?.bodyText ??
      (isLive
        ? ""
        : "Three real customer calls taught us more this week than 2 months of internal roadmap debates.");
    const newItem: InspirationPostItem = {
      id: `insp_${randomUUID().slice(0, 8)}`,
      creatorSlug: slug,
      author: scraped.profile.fullName,
      role: scraped.profile.headline || "B2B Operator",
      avatar: isLive
        ? scraped.profile.avatarUrl || ""
        : scraped.profile.avatarUrl || "https://i.pravatar.cc/120?img=33",
      dateLabel: "Just synced",
      daysAgo: 1,
      topic: draft.topics[1] ?? "Business Strategy",
      outlier: isLive ? outlier : Math.max(2.4, outlier),
      likes: isLive
        ? (topScraped?.likesCount ?? 0)
        : (topScraped?.likesCount ?? 160) + 180,
      comments: isLive
        ? (topScraped?.commentsCount ?? 0)
        : (topScraped?.commentsCount ?? 24) + 34,
      reposts: isLive
        ? (topScraped?.repostsCount ?? 0)
        : (topScraped?.repostsCount ?? 6) + 9,
      following: true,
      saved: false,
      linkedinUrl:
        topScraped?.postUrl ?? `https://www.linkedin.com/in/${slug}`,
      preview: bodyFull.slice(0, 175),
      full: isLive
        ? bodyFull
        : `${bodyFull}\n\n1. Measure what buyers actually ask on calls.\n2. Ship the simplest fix first.\n3. Share plain numbers without corporate fluff.`,
      media: {
        kind: "blueprint-card",
        kicker: "TRACKED CREATOR BREAKOUT",
        title: `${scraped.profile.fullName}'s Operator Playbook`,
        steps: [
          { num: "01", label: "Start inside a real customer conversation" },
          { num: "02", label: "Cite concrete before/after metrics" },
          { num: "03", label: "Close on one sharp takeaway" },
        ],
      },
    };
    draft.posts.unshift(newItem);
    draft.lastSyncedAtIso = new Date().toISOString();
  });

  await providers.jobQueue.enqueue(
    TASK_IDS.inspirationImportCreator,
    {
      workspaceId: input.workspaceId,
      correlationId: getCorrelationId(),
      linkedinProfileUrl: input.linkedinProfileUrl,
    },
    {
      idempotencyKey: `insp_follow:${input.workspaceId}:${slug}`,
    }
  );

  return {
    ok: true,
    addedCreatorName: scraped.profile.fullName,
    state: updated,
  };
}

export function toggleSaveInspirationSwipeWorkflow(input: {
  workspaceId: string;
  postId: string;
}): { saved: boolean; state: WorkspaceInspirationState } {
  let savedNow = false;
  const state = updateWorkspaceInspirationState(input.workspaceId, (draft) => {
    const target = draft.posts.find((p) => p.id === input.postId);
    if (target) {
      target.saved = !target.saved;
      savedNow = target.saved;
    }
  });
  return { saved: savedNow, state };
}

export function addInspirationTopicWorkflow(input: {
  workspaceId: string;
  topic: string;
}): WorkspaceInspirationState {
  const clean = input.topic.trim().slice(0, 48);
  if (!clean) {
    return getOrCreateWorkspaceInspirationState(input.workspaceId);
  }
  return updateWorkspaceInspirationState(input.workspaceId, (draft) => {
    if (!draft.topics.includes(clean)) {
      draft.topics.push(clean);
    }
  });
}

export function remixInspirationPostToDraftPrefillWorkflow(input: {
  workspaceId: string;
  postId: string;
}): {
  matched: boolean;
  author?: string;
  outlier?: number;
} {
  const state = getOrCreateWorkspaceInspirationState(input.workspaceId);
  const item = state.posts.find((p) => p.id === input.postId);
  if (!item) {
    return { matched: false };
  }

  const rawSource = item.preview || item.full || item.author;
  const firstHookLine =
    (rawSource.split("\n")[0] ?? item.author).trim().slice(0, 180);
  const previewSnippet = rawSource
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
  const visualFmt =
    item.media.kind === "carousel-preview" ? "pdf_deck" : "single";

  updateWorkspaceCoreState(input.workspaceId, (ws) => {
    ws.draftPrefill = {
      source: "inspiration",
      postType: item.outlier >= 3.5 ? "contrarian" : "story",
      topic: firstHookLine,
      proof: `Inspired by ${item.author}'s ${item.outlier}x post`,
      requestedVisualFormat: visualFmt,
      inspiration: {
        postId: item.id,
        author: item.author,
        outlier: item.outlier,
        topicTag: item.topic,
        previewText: previewSnippet || firstHookLine,
        fullText: item.full || item.preview || firstHookLine,
        media: item.media,
      },
    };
  });

  return {
    matched: true,
    author: item.author,
    outlier: item.outlier,
  };
}

export async function runDailyInspirationSyncCronWorkflow(): Promise<{
  syncedWorkspaces: number;
  recalculatedPosts: number;
  syncedAtIso: string;
}> {
  const all = listAllInspirationStatesAcrossStore();
  let recalculatedPosts = 0;

  for (const wsState of all) {
    updateWorkspaceInspirationState(wsState.workspaceId, (draft) => {
      for (const p of draft.posts) {
        if (!p.following) continue;
        p.outlier = computeCreatorOutlierScore({
          likesCount: p.likes,
          commentsCount: p.comments,
          repostsCount: p.reposts,
          baselineEngagement: Math.max(
            60,
            Math.round((p.likes + p.comments * 3 + p.reposts * 4) / Math.max(p.outlier, 1))
          ),
        });
        recalculatedPosts += 1;
      }
      draft.lastSyncedAtIso = new Date().toISOString();
    });
  }

  return {
    syncedWorkspaces: all.length,
    recalculatedPosts,
    syncedAtIso: new Date().toISOString(),
  };
}

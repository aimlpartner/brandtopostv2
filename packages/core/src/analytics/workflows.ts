import { randomUUID } from "node:crypto";
import {
  getExistingOnboardingState,
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspacePosts,
  listAllWorkspacePostsAcrossStore,
  listTrackedAnalyticsWorkspaceIds,
  updateWorkspaceAnalyticsState,
  type AnalyticsPostRow,
  type AnalyticsRangeKey,
  type AnalyticsRangeSnapshot,
  type WorkspaceAnalyticsState,
} from "@brandtopost/db";
import { createLogger } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
  ProviderError,
} from "@brandtopost/providers";
import { mapVisualFormatToAnalyticsLabel } from "../publishing/workflows";

const logger = createLogger("packages/core:analytics");

function formatShortDateLabel(isoDate: string): string {
  const dt = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(dt.getTime())) return isoDate.slice(5, 10);
  return dt.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    timeZone: "UTC",
  });
}

function buildRangeSnapshotFromPosts(
  rangeKey: AnalyticsRangeKey,
  allPosts: AnalyticsPostRow[],
  usingPublicFallback: boolean
): AnalyticsRangeSnapshot {
  const days = rangeKey === "7d" ? 7 : rangeKey === "90d" ? 90 : 30;
  const cutoffMs = Date.now() - days * 86_400_000;
  const strictlyInRange = allPosts.filter((p) => {
    const t = Date.parse(`${p.snapshotDateIso}T00:00:00Z`);
    return Number.isNaN(t) ? true : t >= cutoffMs;
  });
  const usingAllSyncedFallback =
    strictlyInRange.length === 0 && allPosts.length > 0;
  const inRange = usingAllSyncedFallback ? allPosts : strictlyInRange;

  const totalImpressions = inRange.reduce((sum, p) => sum + p.impressions, 0);
  const totalLikes = inRange.reduce((sum, p) => sum + p.likes, 0);
  const totalComments = inRange.reduce((sum, p) => sum + p.comments, 0);
  const totalReposts = inRange.reduce((sum, p) => sum + p.reposts, 0);
  const totalProfileVisits = inRange.reduce(
    (sum, p) => sum + p.profileVisits,
    0
  );
  const count = inRange.length;
  const engagementTotal = totalLikes + totalComments + totalReposts;
  const engRate =
    totalImpressions > 0
      ? `${((engagementTotal / totalImpressions) * 100).toFixed(1)}%`
      : "0%";

  const avgLikes = count > 0 ? Math.round(totalLikes / count) : 0;
  const avgComments = count > 0 ? Math.round(totalComments / count) : 0;

  const sortedByDate = [...inRange].sort((a, b) =>
    a.snapshotDateIso.localeCompare(b.snapshotDateIso)
  );
  const metricForBar = (row: AnalyticsPostRow) =>
    row.impressions > 0
      ? row.impressions
      : row.likes + row.comments * 2 + row.reposts * 3;
  const dailyTotals = new Map<string, { label: string; val: number }>();
  for (const row of sortedByDate) {
    const key = row.snapshotDateIso || row.dateLabel;
    const prev = dailyTotals.get(key);
    const val = metricForBar(row);
    if (prev) {
      prev.val += val;
    } else {
      dailyTotals.set(key, { label: row.dateLabel, val });
    }
  }
  const dailySeries = Array.from(dailyTotals.values()).slice(-12);
  const maxBarVal = dailySeries.reduce((max, item) => Math.max(max, item.val), 0);
  const maxPostVal = sortedByDate.reduce(
    (max, r) => Math.max(max, metricForBar(r)),
    0
  );
  const peakRow = sortedByDate.find(
    (r) => maxPostVal > 0 && metricForBar(r) === maxPostVal
  );

  const bars = dailySeries.map((item) => ({
    label: item.label,
    val: item.val,
    peak: maxBarVal > 0 && item.val === maxBarVal,
  }));

  return {
    label: rangeKey,
    peakLabel: peakRow
      ? peakRow.impressions > 0
        ? `Peak: ${peakRow.impressions.toLocaleString()} impressions (${peakRow.format})`
        : `Peak: ${peakRow.likes} likes · ${peakRow.comments} comments`
      : "No synced posts yet",
    kpis: [
      {
        title: usingPublicFallback
          ? usingAllSyncedFallback
            ? "Engagements (All)"
            : `Engagements (${rangeKey})`
          : usingAllSyncedFallback
            ? "Impressions (All)"
            : `Impressions (${rangeKey})`,
        value: usingPublicFallback
          ? engagementTotal.toLocaleString()
          : totalImpressions.toLocaleString(),
        sub:
          count === 0
            ? "Publish or sync posts to populate"
            : usingPublicFallback
              ? `${totalLikes} likes · ${totalComments} comments · ${totalReposts} reposts`
              : `Across ${count} synced ${count === 1 ? "post" : "posts"}`,
        positive: engagementTotal > 0 || totalImpressions > 0,
      },
      {
        title: "Engagement Rate",
        value: engRate,
        sub: `Avg ${avgLikes} likes · ${avgComments} comments`,
        positive: false,
      },
      {
        title: "Profile Visits",
        value: totalProfileVisits.toLocaleString(),
        sub:
          totalProfileVisits > 0
            ? "Synced from LinkedIn analytics"
            : usingPublicFallback
              ? "Private impressions require bundle.social Analytics tier"
              : "Synced from published posts",
        positive: totalProfileVisits > 0,
      },
      {
        title: "Posts Synced",
        value: String(count),
        sub:
          count > 0
            ? usingAllSyncedFallback
              ? `All synced history (none in last ${rangeKey})`
              : `${inRange.filter((p) => Boolean(p.postId)).length} via app · ${inRange.filter((p) => !p.postId).length} from LinkedIn`
            : "0 synced in range",
        positive: false,
      },
    ],
    bars,
  };
}

function recomputeLiveAnalyticsRollups(
  draft: WorkspaceAnalyticsState,
  usingPublicFallback: boolean
): void {
  draft.ranges = {
    "7d": buildRangeSnapshotFromPosts("7d", draft.posts, usingPublicFallback),
    "30d": buildRangeSnapshotFromPosts("30d", draft.posts, usingPublicFallback),
    "90d": buildRangeSnapshotFromPosts("90d", draft.posts, usingPublicFallback),
  };

  if (draft.posts.length === 0) {
    draft.formatBreakdown = [];
    draft.topPatternInsight = {
      leadBold: "No published posts synced yet:",
      bodyText: "Publish your first LinkedIn post or run Sync LinkedIn to track ",
      highlightStat: "real engagement & outlier reach",
      tailText: ".",
    };
    return;
  }

  const buckets: Array<{
    format: AnalyticsPostRow["format"];
    label: string;
    tone: "emerald" | "ink" | "muted";
  }> = [
    { format: "Multi-Slide PDF", label: "Multi-Slide PDFs", tone: "emerald" },
    { format: "Single Visual", label: "Single Visuals", tone: "ink" },
    { format: "Text only", label: "Text-Only Posts", tone: "muted" },
  ];

  const scored = buckets
    .map((b) => {
      const subset = draft.posts.filter((p) => p.format === b.format);
      if (subset.length === 0) return null;
      const avgScore =
        subset.reduce(
          (sum, p) =>
            sum +
            (p.impressions > 0
              ? p.impressions
              : p.likes + p.comments * 2 + p.reposts * 3),
          0
        ) / subset.length;
      return { ...b, count: subset.length, avgScore };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const maxAvg = scored.reduce((m, s) => Math.max(m, s.avgScore), 1);
  const minAvg = Math.max(
    1,
    scored.reduce((m, s) => Math.min(m, s.avgScore), maxAvg)
  );

  draft.formatBreakdown = scored.map((s) => ({
    label: s.label,
    badgeText: `${(s.avgScore / minAvg).toFixed(1)}× · ${Math.round(s.avgScore).toLocaleString()} avg (${s.count})`,
    barWidthPct: Math.max(18, Math.round((s.avgScore / maxAvg) * 100)),
    tone: s.tone,
  }));

  const top = [...scored].sort((a, b) => b.avgScore - a.avgScore)[0];
  if (top) {
    draft.topPatternInsight = {
      leadBold: "Top format so far:",
      bodyText: `${top.label} average `,
      highlightStat: `${Math.round(top.avgScore).toLocaleString()} ${usingPublicFallback ? "weighted engagements" : "impressions"}`,
      tailText: ` across ${top.count} synced ${top.count === 1 ? "post" : "posts"}.`,
    };
  }
}

export async function runSyncWorkspaceAnalyticsWorkflow(input: {
  workspaceId: string;
  days?: 7 | 30 | 90;
}): Promise<WorkspaceAnalyticsState> {
  const providers = getProviders();
  const current = getOrCreateWorkspaceAnalyticsState(input.workspaceId);
  const days = input.days ?? 30;
  const ob = getExistingOnboardingState(input.workspaceId);
  const linkedInExternalId =
    ob?.linkedinAccount?.externalAccountId ?? current.externalAccountId;
  const linkedInTeamId = ob?.linkedinAccount?.externalTeamId;
  const linkedInSlug = ob?.linkedinAccount?.linkedinSlug?.trim() || "";

  if (
    providers.mode === "live" &&
    (!linkedInExternalId || linkedInExternalId.startsWith("bs_acc_"))
  ) {
    return updateWorkspaceAnalyticsState(input.workspaceId, (draft) => {
      draft.syncNotice = "Connect your LinkedIn account first to sync real post metrics.";
    });
  }

  let remotePosts: Array<{
    externalPostId: string;
    snapshotDate: string;
    impressions: number;
    likes: number;
    comments: number;
    reposts: number;
    profileVisits: number;
  }> = [];
  let scrapedFallbackPosts: Array<{
    externalPostUrn: string;
    bodyText: string;
    mediaKind: "none" | "image" | "pdf" | "video";
    likesCount: number;
    commentsCount: number;
    repostsCount: number;
    postedAtIso: string;
  }> = [];
  let usingPublicFallback = false;
  let syncNotice: string | undefined;

  try {
    const remote = await providers.socialPublisher.fetchAccountAnalytics({
      externalAccountId: linkedInExternalId,
      externalTeamId: linkedInTeamId,
      days,
    });
    remotePosts = remote.posts;
    syncNotice = "Synced latest LinkedIn metrics via bundle.social API.";
  } catch (err) {
    const isPlanDisabled =
      err instanceof ProviderError &&
      err.code === "BUNDLE_SOCIAL_ANALYTICS_PLAN_DISABLED";

    if (providers.mode !== "live") {
      throw err;
    }

    logger.warn(
      { err, workspaceId: input.workspaceId, isPlanDisabled },
      "bundle.social analytics unavailable; falling back to public LinkedIn profile sync"
    );
    usingPublicFallback = true;

    if (linkedInSlug) {
      try {
        let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
        const scraped = await Promise.race([
          providers.linkedInScraper.scrapeCreatorPosts(
            `https://www.linkedin.com/in/${linkedInSlug}`,
            12
          ),
          new Promise<never>((_, reject) => {
            fallbackTimer = setTimeout(
              () => reject(new Error("Public LinkedIn profile sync timed out after 18s")),
              18_000
            );
          }),
        ]).finally(() => {
          if (fallbackTimer) clearTimeout(fallbackTimer);
        });
        scrapedFallbackPosts = scraped.posts;
        syncNotice =
          scraped.posts.length > 0
            ? `Synced ${scraped.posts.length} public LinkedIn ${scraped.posts.length === 1 ? "post" : "posts"} (likes, comments & reposts). Private impression counts require bundle.social Analytics tier.`
            : "LinkedIn is connected, and no recent public posts were found yet. Private impression counts require bundle.social Analytics tier.";
      } catch (scrapeErr) {
        logger.warn(
          { scrapeErr, workspaceId: input.workspaceId },
          "Apify public LinkedIn fallback failed during analytics sync"
        );
        syncNotice = isPlanDisabled
          ? "Synced workspace posts. Note: bundle.social Analytics API is not enabled on the current subscription tier."
          : "LinkedIn analytics sync is temporarily unavailable — workspace posts refreshed.";
      }
    } else {
      syncNotice = isPlanDisabled
        ? "Synced workspace posts. Note: bundle.social Analytics API is not enabled on the current subscription tier."
        : "Synced workspace posts — reconnect LinkedIn if metrics stay empty.";
    }
  }

  const workspacePosts = getOrCreateWorkspacePosts(input.workspaceId).filter(
    (p) => p.status === "published"
  );

  const synced = updateWorkspaceAnalyticsState(input.workspaceId, (draft) => {
    draft.externalAccountId = linkedInExternalId;
    draft.lastSyncedAtIso = new Date().toISOString();
    draft.syncCount += 1;
    draft.syncNotice = syncNotice;

    // 1. Merge bundle.social post snapshots into existing rows
    for (const snap of remotePosts) {
      const existingRow = draft.posts.find(
        (r) => r.externalPostId === snap.externalPostId
      );
      if (existingRow) {
        existingRow.impressions = Math.max(
          existingRow.impressions,
          snap.impressions
        );
        existingRow.likes = Math.max(existingRow.likes, snap.likes);
        existingRow.comments = Math.max(existingRow.comments, snap.comments);
        existingRow.reposts = Math.max(existingRow.reposts, snap.reposts);
        existingRow.profileVisits = Math.max(
          existingRow.profileVisits,
          snap.profileVisits
        );
      }
    }

    // 2. Merge real public LinkedIn posts from Apify fallback (when bundle.social analytics tier is disabled)
    if (scrapedFallbackPosts.length > 0) {
      const engScores = scrapedFallbackPosts.map(
        (p) => p.likesCount + p.commentsCount * 2 + p.repostsCount * 3
      );
      const baseline = Math.max(
        1,
        engScores.reduce((s, n) => s + n, 0) / engScores.length
      );

      for (const sp of scrapedFallbackPosts) {
        const snapshotDateIso = sp.postedAtIso.slice(0, 10);
        const eng = sp.likesCount + sp.commentsCount * 2 + sp.repostsCount * 3;
        const outlier = Number(Math.max(0.1, eng / baseline).toFixed(1));
        const existingRow = draft.posts.find(
          (r) => r.externalPostId === sp.externalPostUrn
        );
        if (existingRow) {
          existingRow.likes = Math.max(existingRow.likes, sp.likesCount);
          existingRow.comments = Math.max(
            existingRow.comments,
            sp.commentsCount
          );
          existingRow.reposts = Math.max(existingRow.reposts, sp.repostsCount);
          existingRow.outlier = outlier;
        } else {
          const hook =
            (sp.bodyText.split("\n").find((l) => l.trim().length > 0) ??
              sp.bodyText)
              .trim()
              .slice(0, 88) || "LinkedIn post";
          const format: AnalyticsPostRow["format"] =
            sp.mediaKind === "pdf"
              ? "Multi-Slide PDF"
              : sp.mediaKind === "image"
                ? "Single Visual"
                : "Text only";
          draft.posts.push({
            id: randomUUID(),
            postId: null,
            externalPostId: sp.externalPostUrn,
            hook,
            dateLabel: formatShortDateLabel(snapshotDateIso),
            snapshotDateIso,
            format,
            voice: "My own voice",
            impressions: 0,
            likes: sp.likesCount,
            comments: sp.commentsCount,
            reposts: sp.repostsCount,
            profileVisits: 0,
            outlier,
          });
        }
      }
    }

    // 3. Ensure every published workspace post appears in the analytics table
    for (const pub of workspacePosts) {
      const extId = pub.externalPostId ?? `li_post_${pub.id.slice(0, 8)}`;
      const exists = draft.posts.some(
        (r) => r.postId === pub.id || r.externalPostId === extId
      );
      if (!exists) {
        const hook =
          (pub.bodyText.split("\n")[0] ?? pub.topic).trim().slice(0, 88) ||
          pub.topic;
        const snapshotDateIso = (pub.publishedAtIso ?? pub.updatedAtIso).slice(
          0,
          10
        );
        draft.posts.unshift({
          id: randomUUID(),
          postId: pub.id,
          externalPostId: extId,
          hook,
          dateLabel: formatShortDateLabel(snapshotDateIso),
          snapshotDateIso,
          format: mapVisualFormatToAnalyticsLabel(pub.visualFormat),
          voice: pub.voiceName,
          impressions:
            providers.mode === "live"
              ? 0
              : pub.visualFormat === "pdf_deck"
                ? 1680
                : 940,
          likes: providers.mode === "live" ? 0 : 34,
          comments: providers.mode === "live" ? 0 : 9,
          reposts: providers.mode === "live" ? 0 : 3,
          profileVisits: providers.mode === "live" ? 0 : 18,
          outlier: providers.mode === "live" ? 0 : 1.5,
        });
      }
    }

    // 4. In live mode, recompute real range KPIs, bars, and format breakdown from synced posts
    if (providers.mode === "live") {
      recomputeLiveAnalyticsRollups(draft, usingPublicFallback);
    }
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "posts",
    payload: {
      analyticsSyncedAtIso: synced.lastSyncedAtIso,
      syncCount: synced.syncCount,
    },
  });

  return synced;
}

export async function runDailyAnalyticsSyncCronWorkflow(): Promise<{
  syncedAtIso: string;
  workspacesSynced: number;
}> {
  const trackedIds = new Set<string>(listTrackedAnalyticsWorkspaceIds());
  for (const post of listAllWorkspacePostsAcrossStore()) {
    trackedIds.add(post.workspaceId);
  }

  let count = 0;
  for (const workspaceId of trackedIds) {
    try {
      await runSyncWorkspaceAnalyticsWorkflow({ workspaceId, days: 30 });
      count += 1;
    } catch (err) {
      logger.warn({ err, workspaceId }, "Daily analytics sync skipped workspace");
    }
  }

  return {
    syncedAtIso: new Date().toISOString(),
    workspacesSynced: count,
  };
}

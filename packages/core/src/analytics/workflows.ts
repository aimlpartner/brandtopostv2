import { createHash, randomUUID } from "node:crypto";
import { synthesizePerformancePatterns } from "@brandtopost/ai";
import type {
  BrainPerformanceMemory,
  PerformanceOutlierPost,
  PerformancePatternSynthesisDto,
  PostComposerTypeDto,
} from "@brandtopost/contracts";
import {
  getExistingOnboardingState,
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  listAllWorkspacePostsAcrossStore,
  listTrackedAnalyticsWorkspaceIds,
  updateWorkspaceAnalyticsState,
  updateWorkspaceCoreState,
  type AnalyticsPostRow,
  type AnalyticsRangeKey,
  type AnalyticsRangeSnapshot,
  type WorkspaceAnalyticsState,
  type WorkspaceCoreState,
  type WorkspacePostRecord,
} from "@brandtopost/db";
import { createLogger } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
  ProviderError,
} from "@brandtopost/providers";
import { mapVisualFormatToAnalyticsLabel } from "../publishing/workflows";

const logger = createLogger("packages/core:analytics");

function normalizeHookForMatch(text: string): string {
  const firstLine =
    text
      .split("\n")
      .find((l) => l.trim().length > 0) ?? text;
  return firstLine
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "")
    .slice(0, 64);
}

export function computeAnalyticsRowScore(
  row: Pick<
    AnalyticsPostRow,
    "impressions" | "likes" | "comments" | "reposts" | "profileVisits"
  >
): number {
  const eng =
    row.likes +
    row.comments * 3 +
    row.reposts * 4 +
    row.profileVisits * 5;
  if (row.impressions > 0) {
    const engBoost = Math.min(1.5, (eng / Math.max(row.impressions, 100)) * 10);
    return Math.round(row.impressions * (1 + engBoost));
  }
  return eng;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
}

export function recomputeAnalyticsOutlierScores(rows: AnalyticsPostRow[]): void {
  const scored = rows.map((row) => ({
    row,
    score: computeAnalyticsRowScore(row),
  }));
  const positiveScores = scored
    .map((s) => s.score)
    .filter((n) => n > 0);
  if (positiveScores.length === 0) {
    return;
  }
  const baseline = Math.max(1, computeMedian(positiveScores));
  for (const item of scored) {
    if (item.score <= 0) {
      item.row.outlier = 0;
    } else {
      item.row.outlier = Number(
        Math.max(0.1, item.score / baseline).toFixed(1)
      );
    }
  }
}

function analyticsFormatToVisualFormat(
  format: AnalyticsPostRow["format"]
): "pdf_deck" | "single" | "none" {
  if (format === "Multi-Slide PDF") return "pdf_deck";
  if (format === "Single Visual") return "single";
  return "none";
}

function visualFormatToDisplayLabel(
  format: "pdf_deck" | "single" | "none" | null
): string | null {
  if (format === "pdf_deck") return "Multi-Slide PDF";
  if (format === "single") return "Single Visual";
  if (format === "none") return "Text-Only";
  return null;
}

function inferPostTypeFromHook(hook: string): PostComposerTypeDto {
  const h = hook.trim();
  if (/^(how\s+(to|we|i)|\d+\s+(steps|ways|lessons)|step-by-step)/i.test(h)) {
    return "howto";
  }
  if (
    /^(stop\s+|unpopular|everyone\s+tells|most\s+teams|why\s+cutting|don['’]t\s+)/i.test(
      h
    )
  ) {
    return "contrarian";
  }
  if (
    /\b(\+\d+%|\d+x|booked\s+\d+|lifted\s+|cut\s+.*to\s+\d+|doubled)\b/i.test(h)
  ) {
    return "win";
  }
  if (/\b(behind\s+the\s+scenes|built|shipping|changelog|sprint)\b/i.test(h)) {
    return "bts";
  }
  return "story";
}

function matchAnalyticsRowToWorkspacePost(
  row: AnalyticsPostRow,
  workspacePosts: WorkspacePostRecord[]
): WorkspacePostRecord | undefined {
  if (row.postId) {
    const byId = workspacePosts.find((p) => p.id === row.postId);
    if (byId) return byId;
  }
  if (row.externalPostId) {
    const byExt = workspacePosts.find(
      (p) => p.externalPostId && p.externalPostId === row.externalPostId
    );
    if (byExt) return byExt;
  }
  const rowHookNorm = normalizeHookForMatch(row.hook);
  if (rowHookNorm.length >= 12) {
    return workspacePosts.find((p) => {
      const postNorm = normalizeHookForMatch(p.bodyText || p.topic);
      return (
        postNorm.length >= 12 &&
        (postNorm === rowHookNorm ||
          postNorm.startsWith(rowHookNorm.slice(0, 32)) ||
          rowHookNorm.startsWith(postNorm.slice(0, 32)))
      );
    });
  }
  return undefined;
}

function formatPerformanceMarkdown(mem: BrainPerformanceMemory): string {
  const fmtLabel = visualFormatToDisplayLabel(mem.bestVisualFormat) ?? "Balanced";
  const multStr =
    mem.bestFormatMultiplier && mem.bestFormatMultiplier > 1
      ? ` (${mem.bestFormatMultiplier.toFixed(1)}× baseline)`
      : "";
  const lines: string[] = [
    "# LinkedIn Performance Memory (Auto-Learned)",
    `- Last Learned: ${mem.lastLearnedAtIso}`,
    `- Posts Evaluated: ${mem.evaluatedPostsCount} (${mem.appMatchedPostsCount} matched to app drafts)`,
    `- Best Visual Format: ${fmtLabel}${multStr}`,
    `- Top Post Types: ${mem.bestPostTypes.length > 0 ? mem.bestPostTypes.join(", ") : "Balanced"}`,
    `- Summary: ${mem.summaryTakeaway}`,
    "",
    "## Winning Hook & Writing Patterns",
    ...(mem.winningHookPatterns.length > 0
      ? mem.winningHookPatterns.map((p) => `- ${p}`)
      : ["- Keep testing concrete hooks with specific numbers."]),
  ];
  if (mem.underperformingPatterns.length > 0) {
    lines.push(
      "",
      "## Patterns That Underperformed (Avoid)",
      ...mem.underperformingPatterns.map((p) => `- ${p}`)
    );
  }
  if (mem.resonantTopics.length > 0) {
    lines.push(
      "",
      "## Resonant Topics & Angles",
      ...mem.resonantTopics.map((t) => `- ${t}`)
    );
  }
  if (mem.topOutliers.length > 0) {
    lines.push(
      "",
      "## Top Outlier Posts",
      ...mem.topOutliers.map(
        (o) =>
          `- [${o.outlier.toFixed(1)}× · ${o.format}] "${o.hook}" (${o.impressions.toLocaleString()} views, ${o.likes} likes, ${o.comments} comments)`
      )
    );
  }
  return `${lines.join("\n")}\n`;
}

function buildDeterministicPerformanceSynthesis(input: {
  topOutliers: PerformanceOutlierPost[];
  lowPerformers: PerformanceOutlierPost[];
  bestVisualFormat: "pdf_deck" | "single" | "none" | null;
  bestFormatMultiplier: number | null;
  bestPostTypes: PostComposerTypeDto[];
}): PerformancePatternSynthesisDto {
  const winningHookPatterns: string[] = [];
  const topHooks = input.topOutliers.map((o) => o.hook);
  const numericHits = topHooks.filter((h) => /\d/.test(h)).length;
  const shortHooks = topHooks.filter((h) => h.length <= 64).length;

  if (numericHits > 0) {
    winningHookPatterns.push(
      "Lead line 1 with a concrete number, timeframe, or measurable delta"
    );
  }
  if (shortHooks > 0) {
    winningHookPatterns.push(
      "Keep the opening hook tight (under 60 characters) and drop straight into the point"
    );
  }
  const bestFmtLabel = visualFormatToDisplayLabel(input.bestVisualFormat);
  if (bestFmtLabel && (input.bestFormatMultiplier ?? 0) >= 1.2) {
    winningHookPatterns.push(
      `Pair tactical or story posts with ${bestFmtLabel} visuals (${input.bestFormatMultiplier!.toFixed(1)}× format lift)`
    );
  }
  if (winningHookPatterns.length === 0) {
    winningHookPatterns.push(
      "Open directly on a specific lived observation or real outcome with zero warm-up"
    );
  }

  const underperformingPatterns: string[] = [];
  if (input.lowPerformers.length > 0) {
    const lowFormats = new Set(input.lowPerformers.map((p) => p.format));
    if (lowFormats.has("Text only") && input.bestVisualFormat !== "none") {
      underperformingPatterns.push(
        "Avoid text-only posts without a strong visual anchor when sharing breakdowns"
      );
    }
    const lowWithoutDigits = input.lowPerformers.some(
      (p) => !/\d/.test(p.hook)
    );
    if (lowWithoutDigits && numericHits > 0) {
      underperformingPatterns.push(
        "Avoid vague opening hooks that lack a specific number, scene, or contrarian contrast"
      );
    }
    if (underperformingPatterns.length === 0) {
      underperformingPatterns.push(
        "Avoid broad commentary hooks that do not anchor in a concrete personal outcome"
      );
    }
  }

  const resonantTopics = input.topOutliers
    .map((o) =>
      o.hook
        .replace(/[.!?:]+$/, "")
        .trim()
        .slice(0, 80)
    )
    .filter((t) => t.length >= 4)
    .slice(0, 3);

  const postTypePart =
    input.bestPostTypes.length > 0
      ? `${input.bestPostTypes.slice(0, 2).join(" & ")} posts`
      : "Concrete lived posts";
  const formatPart =
    bestFmtLabel && input.bestFormatMultiplier && input.bestFormatMultiplier > 1
      ? `${bestFmtLabel} format (${input.bestFormatMultiplier.toFixed(1)}× avg)`
      : bestFmtLabel
        ? `${bestFmtLabel} format`
        : "specific numeric hooks";
  const summaryTakeaway = `${postTypePart.charAt(0).toUpperCase()}${postTypePart.slice(1)} paired with ${formatPart} consistently outperform your baseline.`;

  return {
    winningHookPatterns: winningHookPatterns.slice(0, 4),
    underperformingPatterns: underperformingPatterns.slice(0, 3),
    resonantTopics:
      resonantTopics.length > 0
        ? resonantTopics
        : ["Real operational lessons & lived wins"],
    summaryTakeaway: summaryTakeaway.slice(0, 240),
  };
}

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

    // 1. Ensure every published workspace post appears in the analytics table first & back-link unlinked rows
    for (const pub of workspacePosts) {
      const extId = pub.externalPostId ?? `li_post_${pub.id.slice(0, 8)}`;
      const pubHookNorm = normalizeHookForMatch(pub.bodyText || pub.topic);
      const existing = draft.posts.find(
        (r) =>
          r.postId === pub.id ||
          r.externalPostId === extId ||
          (r.postId === null &&
            pubHookNorm.length >= 12 &&
            normalizeHookForMatch(r.hook) === pubHookNorm)
      );
      if (existing) {
        if (!existing.postId) existing.postId = pub.id;
        if (pub.externalPostId && existing.externalPostId !== pub.externalPostId) {
          existing.externalPostId = pub.externalPostId;
        }
        if (pub.voiceName) existing.voice = pub.voiceName;
      } else {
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

    // 2. Merge bundle.social post snapshots into existing rows (or insert newly discovered remote rows)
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
      } else {
        const matchedPub = workspacePosts.find(
          (p) => p.externalPostId === snap.externalPostId
        );
        const hook = matchedPub
          ? (matchedPub.bodyText.split("\n")[0] ?? matchedPub.topic)
              .trim()
              .slice(0, 88)
          : `LinkedIn post (${snap.snapshotDate})`;
        draft.posts.unshift({
          id: randomUUID(),
          postId: matchedPub?.id ?? null,
          externalPostId: snap.externalPostId,
          hook,
          dateLabel: formatShortDateLabel(snap.snapshotDate),
          snapshotDateIso: snap.snapshotDate,
          format: matchedPub
            ? mapVisualFormatToAnalyticsLabel(matchedPub.visualFormat)
            : "Text only",
          voice: matchedPub?.voiceName ?? "My own voice",
          impressions: snap.impressions,
          likes: snap.likes,
          comments: snap.comments,
          reposts: snap.reposts,
          profileVisits: snap.profileVisits,
          outlier: 1.0,
        });
      }
    }

    // 3. Merge real public LinkedIn posts from Apify fallback (when bundle.social analytics tier is disabled)
    if (scrapedFallbackPosts.length > 0) {
      for (const sp of scrapedFallbackPosts) {
        const snapshotDateIso = sp.postedAtIso.slice(0, 10);
        const spHookNorm = normalizeHookForMatch(sp.bodyText);
        const matchedPub = workspacePosts.find(
          (p) =>
            p.externalPostId === sp.externalPostUrn ||
            (spHookNorm.length >= 12 &&
              normalizeHookForMatch(p.bodyText || p.topic) === spHookNorm)
        );
        const existingRow = draft.posts.find(
          (r) =>
            r.externalPostId === sp.externalPostUrn ||
            (matchedPub && r.postId === matchedPub.id)
        );
        if (existingRow) {
          if (matchedPub && !existingRow.postId) {
            existingRow.postId = matchedPub.id;
            existingRow.voice = matchedPub.voiceName;
          }
          existingRow.likes = Math.max(existingRow.likes, sp.likesCount);
          existingRow.comments = Math.max(
            existingRow.comments,
            sp.commentsCount
          );
          existingRow.reposts = Math.max(existingRow.reposts, sp.repostsCount);
        } else {
          const hook =
            (sp.bodyText.split("\n").find((l) => l.trim().length > 0) ??
              sp.bodyText)
              .trim()
              .slice(0, 88) || "LinkedIn post";
          const format: AnalyticsPostRow["format"] = matchedPub
            ? mapVisualFormatToAnalyticsLabel(matchedPub.visualFormat)
            : sp.mediaKind === "pdf"
              ? "Multi-Slide PDF"
              : sp.mediaKind === "image"
                ? "Single Visual"
                : "Text only";
          draft.posts.push({
            id: randomUUID(),
            postId: matchedPub?.id ?? null,
            externalPostId: sp.externalPostUrn,
            hook,
            dateLabel: formatShortDateLabel(snapshotDateIso),
            snapshotDateIso,
            format,
            voice: matchedPub?.voiceName ?? "My own voice",
            impressions: 0,
            likes: sp.likesCount,
            comments: sp.commentsCount,
            reposts: sp.repostsCount,
            profileVisits: 0,
            outlier: 1.0,
          });
        }
      }
    }

    // 4. Recompute real outlier scores across all positive-signal rows
    recomputeAnalyticsOutlierScores(draft.posts);

    // 5. In live mode, recompute real range KPIs, bars, and format breakdown from synced posts
    if (providers.mode === "live") {
      recomputeLiveAnalyticsRollups(draft, usingPublicFallback);
    }
  });

  // 6. Close the learning loop: analyze synced performance and feed insights into My Brain
  try {
    await runLearnFromWorkspaceAnalyticsWorkflow({
      workspaceId: input.workspaceId,
    });
  } catch (learnErr) {
    logger.warn(
      { learnErr, workspaceId: input.workspaceId },
      "Analytics performance learning pass skipped on transient error"
    );
  }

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

export async function runLearnFromWorkspaceAnalyticsWorkflow(input: {
  workspaceId: string;
  forceRefresh?: boolean;
  skipLlm?: boolean;
}): Promise<BrainPerformanceMemory | null> {
  const analytics = getOrCreateWorkspaceAnalyticsState(input.workspaceId);
  const allPosts = getOrCreateWorkspacePosts(input.workspaceId);
  const core = getOrCreateWorkspaceCoreState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });

  const evaluated = analytics.posts
    .map((row) => {
      const score = computeAnalyticsRowScore(row);
      const matchedPost = matchAnalyticsRowToWorkspacePost(row, allPosts);
      return { row, score, matchedPost };
    })
    .filter((entry) => entry.score > 0);

  if (evaluated.length === 0) {
    return core.brain.performanceMemory ?? null;
  }

  const baselineScore = Math.max(
    1,
    Math.round(computeMedian(evaluated.map((e) => e.score)))
  );

  // Format breakdown
  const formatTotals = new Map<
    "pdf_deck" | "single" | "none",
    { sum: number; count: number }
  >();
  for (const item of evaluated) {
    const fmt = analyticsFormatToVisualFormat(item.row.format);
    const prev = formatTotals.get(fmt) ?? { sum: 0, count: 0 };
    prev.sum += item.score;
    prev.count += 1;
    formatTotals.set(fmt, prev);
  }
  const rankedFormats = Array.from(formatTotals.entries())
    .map(([format, stats]) => ({
      format,
      avg: stats.sum / Math.max(1, stats.count),
      count: stats.count,
    }))
    .sort((a, b) => b.avg - a.avg);

  let bestVisualFormat: "pdf_deck" | "single" | "none" | null = null;
  let bestFormatMultiplier: number | null = null;
  const topFormat = rankedFormats[0];
  if (topFormat && topFormat.avg > 0) {
    const runnerUp = rankedFormats[1];
    const lowest = rankedFormats[rankedFormats.length - 1];
    const divisor = Math.max(1, lowest?.avg ?? baselineScore);
    const mult = Number((topFormat.avg / divisor).toFixed(1));
    if (
      evaluated.length === 1 ||
      !runnerUp ||
      topFormat.avg >= runnerUp.avg * 1.15
    ) {
      bestVisualFormat = topFormat.format;
      bestFormatMultiplier = mult;
    }
  }

  // Post-type breakdown
  const postTypeTotals = new Map<
    PostComposerTypeDto,
    { sum: number; count: number }
  >();
  for (const item of evaluated) {
    const pt =
      item.matchedPost?.postType ?? inferPostTypeFromHook(item.row.hook);
    const prev = postTypeTotals.get(pt) ?? { sum: 0, count: 0 };
    prev.sum += item.score;
    prev.count += 1;
    postTypeTotals.set(pt, prev);
  }
  const bestPostTypes = Array.from(postTypeTotals.entries())
    .map(([postType, stats]) => ({
      postType,
      avg: stats.sum / Math.max(1, stats.count),
    }))
    .filter((entry) => entry.avg >= baselineScore * 0.95)
    .sort((a, b) => b.avg - a.avg)
    .slice(0, 2)
    .map((entry) => entry.postType);

  // Voice style breakdown
  const voiceTotals = new Map<string, { sum: number; count: number }>();
  for (const item of evaluated) {
    const vName = item.matchedPost?.voiceName || item.row.voice || "My own voice";
    const prev = voiceTotals.get(vName) ?? { sum: 0, count: 0 };
    prev.sum += item.score;
    prev.count += 1;
    voiceTotals.set(vName, prev);
  }
  const bestVoiceName =
    Array.from(voiceTotals.entries())
      .map(([name, stats]) => ({ name, avg: stats.sum / Math.max(1, stats.count) }))
      .sort((a, b) => b.avg - a.avg)[0]?.name ?? null;

  // Top outliers & mature low performers (>= 24h old when >= 3 posts evaluated)
  const sortedDesc = [...evaluated].sort((a, b) => b.score - a.score);
  const toOutlierRecord = (
    item: (typeof evaluated)[number]
  ): PerformanceOutlierPost => ({
    postId: item.matchedPost?.id ?? item.row.postId ?? null,
    externalPostId: item.row.externalPostId,
    hook: item.row.hook.slice(0, 220),
    format: item.row.format,
    ...(item.matchedPost?.postType
      ? { postType: item.matchedPost.postType }
      : { postType: inferPostTypeFromHook(item.row.hook) }),
    voice: item.matchedPost?.voiceName || item.row.voice || "My own voice",
    impressions: item.row.impressions,
    likes: item.row.likes,
    comments: item.row.comments,
    reposts: item.row.reposts,
    profileVisits: item.row.profileVisits,
    outlier: Number(Math.max(0.1, item.score / baselineScore).toFixed(1)),
    ...(item.matchedPost?.bodyText
      ? { bodyExcerpt: item.matchedPost.bodyText.slice(0, 700) }
      : {}),
  });

  const qualifyingWinners = sortedDesc.filter(
    (item) => item.score >= baselineScore
  );
  const topOutliers = (
    qualifyingWinners.length > 0 ? qualifyingWinners : sortedDesc
  )
    .slice(0, 3)
    .map(toOutlierRecord);

  const nowMs = Date.now();
  const todayIso = new Date(nowMs).toISOString().slice(0, 10);
  const lowPerformers: PerformanceOutlierPost[] =
    evaluated.length >= 3
      ? [...evaluated]
          .filter((item) => {
            if (item.score >= baselineScore * 0.8) return false;
            if (item.matchedPost?.publishedAtIso) {
              const pubMs = Date.parse(item.matchedPost.publishedAtIso);
              if (Number.isFinite(pubMs) && nowMs - pubMs < 86_400_000) {
                return false;
              }
            } else if (
              item.row.snapshotDateIso &&
              item.row.snapshotDateIso >= todayIso
            ) {
              return false;
            }
            return true;
          })
          .sort((a, b) => a.score - b.score)
          .slice(0, 2)
          .map(toOutlierRecord)
      : [];

  const fingerprintRaw = evaluated
    .map(
      (e) =>
        `${e.row.externalPostId}:${e.row.impressions}:${e.row.likes}:${e.row.comments}:${e.row.reposts}`
    )
    .sort()
    .join("|");
  const learningFingerprint = createHash("sha256")
    .update(fingerprintRaw)
    .digest("hex")
    .slice(0, 20);

  const prevMem = core.brain.performanceMemory ?? null;
  const enabled = prevMem?.enabled ?? true;
  const dismissedPatterns = prevMem?.dismissedPatterns ?? [];
  const dismissedLower = new Set(
    dismissedPatterns.map((p) => p.trim().toLowerCase())
  );

  const deterministic = buildDeterministicPerformanceSynthesis({
    topOutliers,
    lowPerformers,
    bestVisualFormat,
    bestFormatMultiplier,
    bestPostTypes,
  });

  let synthesis: PerformancePatternSynthesisDto = deterministic;

  if (
    !input.forceRefresh &&
    prevMem &&
    prevMem.learningFingerprint === learningFingerprint &&
    prevMem.winningHookPatterns.length > 0
  ) {
    synthesis = {
      winningHookPatterns: prevMem.winningHookPatterns,
      underperformingPatterns: prevMem.underperformingPatterns,
      resonantTopics: prevMem.resonantTopics,
      summaryTakeaway: prevMem.summaryTakeaway,
    };
  } else if (!input.skipLlm) {
    try {
      const providers = getProviders();
      const llmRes = await synthesizePerformancePatterns({
        gateway: providers.llmGateway,
        workspaceId: input.workspaceId,
        authorDisplayName: core.brain.displayName,
        authorHeadline: core.brain.headline,
        activeGoals: core.brain.activeGoals,
        bestFormatLabel: visualFormatToDisplayLabel(bestVisualFormat),
        bestFormatMultiplier,
        topPosts: topOutliers.map((o) => ({
          hook: o.hook,
          bodyExcerpt: o.bodyExcerpt,
          format: o.format,
          postType: o.postType,
          impressions: o.impressions,
          likes: o.likes,
          comments: o.comments,
          reposts: o.reposts,
          outlier: o.outlier,
        })),
        lowPosts: lowPerformers.map((o) => ({
          hook: o.hook,
          format: o.format,
          postType: o.postType,
          impressions: o.impressions,
          likes: o.likes,
          comments: o.comments,
          outlier: o.outlier,
        })),
      });
      synthesis = llmRes.synthesis;
    } catch (err) {
      logger.warn(
        { err, workspaceId: input.workspaceId },
        "Performance pattern LLM synthesis failed; using deterministic analytics distillation"
      );
    }
  }

  const filterDismissed = (items: string[]): string[] =>
    Array.from(
      new Set(
        items
          .map((item) => item.trim())
          .filter((item) => item.length > 0 && !dismissedLower.has(item.toLowerCase()))
      )
    );

  const winningHookPatterns = filterDismissed(synthesis.winningHookPatterns).slice(0, 5);
  const underperformingPatterns = filterDismissed(
    synthesis.underperformingPatterns
  ).slice(0, 4);
  const resonantTopics = Array.from(
    new Set(synthesis.resonantTopics.map((t) => t.trim()).filter(Boolean))
  ).slice(0, 5);

  const appMatchedPostsCount = evaluated.filter((e) =>
    Boolean(e.matchedPost)
  ).length;

  let autoPromotedExemplarPostId = prevMem?.autoPromotedExemplarPostId ?? null;
  const bestPromotableWinner = sortedDesc.find(
    (item) =>
      item.matchedPost &&
      item.matchedPost.bodyText.trim().length >= 80 &&
      item.score / baselineScore >= 1.4
  );

  const nextMemory: BrainPerformanceMemory = {
    enabled,
    lastLearnedAtIso: new Date().toISOString(),
    learningFingerprint,
    evaluatedPostsCount: evaluated.length,
    appMatchedPostsCount,
    baselineScore,
    bestVisualFormat,
    bestFormatMultiplier,
    bestPostTypes,
    bestVoiceName,
    topOutliers,
    lowPerformers,
    winningHookPatterns,
    underperformingPatterns,
    resonantTopics,
    dismissedPatterns,
    summaryTakeaway: synthesis.summaryTakeaway,
    autoPromotedExemplarPostId,
  };

  updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
    if (nextMemory.enabled && bestPromotableWinner?.matchedPost) {
      const candidateBody = bestPromotableWinner.matchedPost.bodyText.trim();
      const candidateId = bestPromotableWinner.matchedPost.id;
      if (!wsDraft.brain.exemplar1.trim()) {
        wsDraft.brain.exemplar1 = candidateBody;
        autoPromotedExemplarPostId = candidateId;
      } else if (
        wsDraft.brain.exemplar1.trim() !== candidateBody &&
        (!wsDraft.brain.exemplar2.trim() ||
          Boolean(prevMem?.autoPromotedExemplarPostId))
      ) {
        wsDraft.brain.exemplar2 = candidateBody;
        autoPromotedExemplarPostId = candidateId;
      }
      const ownStyle = wsDraft.styles.find((s) => s.id === "own");
      if (ownStyle && !ownStyle.samplePost.trim()) {
        ownStyle.samplePost = candidateBody;
      }
    }

    nextMemory.autoPromotedExemplarPostId = autoPromotedExemplarPostId;
    wsDraft.brain.performanceMemory = nextMemory;

    if (nextMemory.enabled) {
      wsDraft.brain.memoryFiles["analytics/what-works.md"] =
        formatPerformanceMarkdown(nextMemory);
      if (prevMem?.learningFingerprint !== learningFingerprint) {
        wsDraft.suggestedIdeas = null;
      }
    }
  });

  return nextMemory;
}

export function toggleBrainPerformanceLearningWorkflow(input: {
  workspaceId: string;
  enabled: boolean;
}): WorkspaceCoreState {
  return updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
    if (wsDraft.brain.performanceMemory) {
      wsDraft.brain.performanceMemory = {
        ...wsDraft.brain.performanceMemory,
        enabled: input.enabled,
      };
    } else {
      wsDraft.brain.performanceMemory = {
        enabled: input.enabled,
        lastLearnedAtIso: "",
        learningFingerprint: "",
        evaluatedPostsCount: 0,
        appMatchedPostsCount: 0,
        baselineScore: 0,
        bestVisualFormat: null,
        bestFormatMultiplier: null,
        bestPostTypes: [],
        bestVoiceName: null,
        topOutliers: [],
        lowPerformers: [],
        winningHookPatterns: [],
        underperformingPatterns: [],
        resonantTopics: [],
        dismissedPatterns: [],
        summaryTakeaway: "",
        autoPromotedExemplarPostId: null,
      };
    }
    wsDraft.suggestedIdeas = null;
  });
}

export function dismissBrainPerformancePatternWorkflow(input: {
  workspaceId: string;
  pattern: string;
}): WorkspaceCoreState {
  const cleaned = input.pattern.trim();
  const cleanedLower = cleaned.toLowerCase();
  return updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
    const mem = wsDraft.brain.performanceMemory;
    if (!mem || !cleaned) return;
    const alreadyDismissed = mem.dismissedPatterns.some(
      (p) => p.trim().toLowerCase() === cleanedLower
    );
    const nextDismissed = alreadyDismissed
      ? mem.dismissedPatterns
      : [...mem.dismissedPatterns, cleaned];
    const nextMem: BrainPerformanceMemory = {
      ...mem,
      dismissedPatterns: nextDismissed,
      winningHookPatterns: mem.winningHookPatterns.filter(
        (p) => p.trim().toLowerCase() !== cleanedLower
      ),
      underperformingPatterns: mem.underperformingPatterns.filter(
        (p) => p.trim().toLowerCase() !== cleanedLower
      ),
    };
    wsDraft.brain.performanceMemory = nextMem;
    if (nextMem.enabled && nextMem.evaluatedPostsCount > 0) {
      wsDraft.brain.memoryFiles["analytics/what-works.md"] =
        formatPerformanceMarkdown(nextMem);
    }
    wsDraft.suggestedIdeas = null;
  });
}

export function promoteOutlierToBrainExemplarWorkflow(input: {
  workspaceId: string;
  externalPostId: string;
  slot?: 1 | 2;
}): WorkspaceCoreState {
  const analytics = getOrCreateWorkspaceAnalyticsState(input.workspaceId);
  const allPosts = getOrCreateWorkspacePosts(input.workspaceId);
  const row = analytics.posts.find(
    (p) => p.externalPostId === input.externalPostId
  );
  const matched = row
    ? matchAnalyticsRowToWorkspacePost(row, allPosts)
    : allPosts.find((p) => p.externalPostId === input.externalPostId);
  const textToPromote = (
    matched?.bodyText ||
    row?.hook ||
    ""
  ).trim();

  return updateWorkspaceCoreState(input.workspaceId, (wsDraft) => {
    if (!textToPromote) return;
    const slot = input.slot ?? (wsDraft.brain.exemplar1.trim() ? 2 : 1);
    if (slot === 1) {
      wsDraft.brain.exemplar1 = textToPromote;
    } else {
      wsDraft.brain.exemplar2 = textToPromote;
    }
    const ownStyle = wsDraft.styles.find((s) => s.id === "own");
    if (ownStyle && !ownStyle.samplePost.trim()) {
      ownStyle.samplePost = textToPromote;
    }
    if (wsDraft.brain.performanceMemory && matched) {
      wsDraft.brain.performanceMemory = {
        ...wsDraft.brain.performanceMemory,
        autoPromotedExemplarPostId: matched.id,
      };
    }
  });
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

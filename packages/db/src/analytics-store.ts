import { randomUUID } from "node:crypto";
import {
  isLivePostgresMode,
  scheduleWorkspacePostgresSync,
} from "./postgres-sync";

export type AnalyticsRangeKey = "7d" | "30d" | "90d";

export type AnalyticsSortKey = "impressions" | "comments" | "outlier";

export interface AnalyticsKpiItem {
  title: string;
  value: string;
  sub: string;
  positive: boolean;
}

export interface AnalyticsReachBarItem {
  label: string;
  val: number;
  peak: boolean;
}

export interface AnalyticsRangeSnapshot {
  label: AnalyticsRangeKey;
  peakLabel: string;
  kpis: AnalyticsKpiItem[];
  bars: AnalyticsReachBarItem[];
}

export interface AnalyticsFormatBreakdownItem {
  label: string;
  badgeText: string;
  barWidthPct: number;
  tone: "emerald" | "ink" | "muted";
}

export interface AnalyticsPostRow {
  id: string;
  postId: string | null;
  externalPostId: string;
  hook: string;
  dateLabel: string;
  snapshotDateIso: string;
  format: "Multi-Slide PDF" | "Single Visual" | "Text only";
  voice: string;
  impressions: number;
  likes: number;
  comments: number;
  reposts: number;
  profileVisits: number;
  outlier: number;
}

export interface WorkspaceAnalyticsState {
  workspaceId: string;
  externalAccountId: string;
  lastSyncedAtIso: string;
  syncCount: number;
  syncNotice?: string;
  ranges: Record<AnalyticsRangeKey, AnalyticsRangeSnapshot>;
  formatBreakdown: AnalyticsFormatBreakdownItem[];
  topPatternInsight: {
    leadBold: string;
    bodyText: string;
    highlightStat: string;
    tailText: string;
  };
  posts: AnalyticsPostRow[];
}

const globalAnalyticsStore = globalThis as unknown as {
  __btpWorkspaceAnalyticsStore?: Map<string, WorkspaceAnalyticsState>;
};

function getAnalyticsMap(): Map<string, WorkspaceAnalyticsState> {
  if (!globalAnalyticsStore.__btpWorkspaceAnalyticsStore) {
    globalAnalyticsStore.__btpWorkspaceAnalyticsStore = new Map<
      string,
      WorkspaceAnalyticsState
    >();
  }
  return globalAnalyticsStore.__btpWorkspaceAnalyticsStore;
}

function buildSeedAnalyticsState(workspaceId: string): WorkspaceAnalyticsState {
  const nowIso = new Date().toISOString();
  return {
    workspaceId,
    externalAccountId: `bs_acc_${workspaceId.slice(0, 8)}`,
    lastSyncedAtIso: nowIso,
    syncCount: 1,
    ranges: {
      "7d": {
        label: "7d",
        peakLabel: "Peak: 11,240 (PDF Carousel)",
        kpis: [
          {
            title: "Impressions (7d)",
            value: "29,480",
            sub: "+34% vs prev 7d",
            positive: true,
          },
          {
            title: "Engagement Rate",
            value: "5.1%",
            sub: "Avg 148 likes · 36 comments",
            positive: false,
          },
          {
            title: "Profile Visits",
            value: "542",
            sub: "+47% from carousels",
            positive: true,
          },
          {
            title: "Posts Published",
            value: "4",
            sub: "3 via app · 1 native sync",
            positive: false,
          },
        ],
        bars: [
          { label: "Mon", val: 3100, peak: false },
          { label: "Tue", val: 6420, peak: false },
          { label: "Wed", val: 11240, peak: true },
          { label: "Thu", val: 2890, peak: false },
          { label: "Fri", val: 3610, peak: false },
          { label: "Sat", val: 1210, peak: false },
          { label: "Sun", val: 1010, peak: false },
        ],
      },
      "30d": {
        label: "30d",
        peakLabel: "Peak: 24,810 (PDF Carousel)",
        kpis: [
          {
            title: "Impressions (30d)",
            value: "84,210",
            sub: "+28% vs prev 30d",
            positive: true,
          },
          {
            title: "Engagement Rate",
            value: "4.6%",
            sub: "Avg 118 likes · 29 comments",
            positive: false,
          },
          {
            title: "Profile Visits",
            value: "1,490",
            sub: "+41% from carousels",
            positive: true,
          },
          {
            title: "Posts Published",
            value: "14",
            sub: "11 via app · 3 native sync",
            positive: false,
          },
        ],
        bars: [
          { label: "Oct 26", val: 4200, peak: false },
          { label: "Oct 29", val: 6800, peak: false },
          { label: "Nov 02", val: 11400, peak: false },
          { label: "Nov 05", val: 5900, peak: false },
          { label: "Nov 08", val: 14920, peak: false },
          { label: "Nov 11", val: 7200, peak: false },
          { label: "Nov 14", val: 18440, peak: false },
          { label: "Nov 17", val: 9240, peak: false },
          { label: "Nov 20", val: 24810, peak: true },
          { label: "Nov 23", val: 10850, peak: false },
        ],
      },
      "90d": {
        label: "90d",
        peakLabel: "Peak: 38,200 (PDF Carousel)",
        kpis: [
          {
            title: "Impressions (90d)",
            value: "241,600",
            sub: "+62% vs prev 90d",
            positive: true,
          },
          {
            title: "Engagement Rate",
            value: "4.4%",
            sub: "Avg 109 likes · 26 comments",
            positive: false,
          },
          {
            title: "Profile Visits",
            value: "4,280",
            sub: "+53% from spoken stories",
            positive: true,
          },
          {
            title: "Posts Published",
            value: "39",
            sub: "31 via app · 8 native sync",
            positive: false,
          },
        ],
        bars: [
          { label: "W1", val: 11200, peak: false },
          { label: "W2", val: 14800, peak: false },
          { label: "W3", val: 13400, peak: false },
          { label: "W4", val: 19600, peak: false },
          { label: "W5", val: 22100, peak: false },
          { label: "W6", val: 18900, peak: false },
          { label: "W7", val: 26400, peak: false },
          { label: "W8", val: 24200, peak: false },
          { label: "W9", val: 31800, peak: false },
          { label: "W10", val: 27400, peak: false },
          { label: "W11", val: 38200, peak: true },
          { label: "W12", val: 29600, peak: false },
        ],
      },
    },
    formatBreakdown: [
      {
        label: "Multi-Slide PDFs",
        badgeText: "3.8× · 21.4k avg",
        barWidthPct: 94,
        tone: "emerald",
      },
      {
        label: "Single Visuals",
        badgeText: "2.6× · 14.9k avg",
        barWidthPct: 68,
        tone: "ink",
      },
      {
        label: "Text-Only Posts",
        badgeText: "1.0× · 5.6k avg",
        barWidthPct: 26,
        tone: "muted",
      },
    ],
    topPatternInsight: {
      leadBold: "Top pattern:",
      bodyText: "Spoken customer stories paired with a 5-slide carousel drive ",
      highlightStat: "68%",
      tailText: " of your profile visits.",
    },
    posts: [
      {
        id: randomUUID(),
        postId: null,
        externalPostId: "li_post_demo_01",
        hook: "A 2-minute voice rant booked 6 inbound demos in 7 days.",
        dateLabel: "Nov 20",
        snapshotDateIso: "2026-11-20",
        format: "Multi-Slide PDF",
        voice: "My own voice",
        impressions: 24810,
        likes: 312,
        comments: 64,
        reposts: 19,
        profileVisits: 142,
        outlier: 4.2,
      },
      {
        id: randomUUID(),
        postId: null,
        externalPostId: "li_post_demo_02",
        hook: "We cut two layers of status meetings. Shipping speed doubled.",
        dateLabel: "Nov 14",
        snapshotDateIso: "2026-11-14",
        format: "Single Visual",
        voice: "My own voice",
        impressions: 18440,
        likes: 209,
        comments: 41,
        reposts: 14,
        profileVisits: 96,
        outlier: 3.1,
      },
      {
        id: randomUUID(),
        postId: null,
        externalPostId: "li_post_demo_03",
        hook: "Stop rebuilding your homepage before fixing offer clarity.",
        dateLabel: "Nov 08",
        snapshotDateIso: "2026-11-08",
        format: "Single Visual",
        voice: "Adam Robinson",
        impressions: 14920,
        likes: 164,
        comments: 28,
        reposts: 11,
        profileVisits: 74,
        outlier: 2.5,
      },
      {
        id: randomUUID(),
        postId: null,
        externalPostId: "li_post_demo_04",
        hook: "How we cut a 4-second search query to 180ms in 30 lines.",
        dateLabel: "Nov 04",
        snapshotDateIso: "2026-11-04",
        format: "Multi-Slide PDF",
        voice: "Justin Welsh",
        impressions: 11400,
        likes: 138,
        comments: 33,
        reposts: 9,
        profileVisits: 58,
        outlier: 1.9,
      },
      {
        id: randomUUID(),
        postId: null,
        externalPostId: "li_post_demo_05",
        hook: "Why cutting 5 pricing tiers down to 2 lifted conversion +31%.",
        dateLabel: "Nov 01",
        snapshotDateIso: "2026-11-01",
        format: "Single Visual",
        voice: "My own voice",
        impressions: 9240,
        likes: 119,
        comments: 22,
        reposts: 7,
        profileVisits: 45,
        outlier: 1.6,
      },
      {
        id: randomUUID(),
        postId: null,
        externalPostId: "li_post_demo_06",
        hook: "What 14 untouched ChatGPT drafts taught me about founder content.",
        dateLabel: "Oct 27",
        snapshotDateIso: "2026-10-27",
        format: "Text only",
        voice: "Lara Acosta",
        impressions: 5400,
        likes: 74,
        comments: 19,
        reposts: 4,
        profileVisits: 21,
        outlier: 0.9,
      },
    ],
  };
}

function buildEmptyLiveAnalyticsState(
  workspaceId: string
): WorkspaceAnalyticsState {
  return {
    workspaceId,
    externalAccountId: "",
    lastSyncedAtIso: "",
    syncCount: 0,
    ranges: {
      "7d": {
        label: "7d",
        peakLabel: "No synced posts yet",
        kpis: [
          { title: "Impressions (7d)", value: "0", sub: "Connect LinkedIn to sync", positive: false },
          { title: "Engagement Rate", value: "0%", sub: "0 likes · 0 comments", positive: false },
          { title: "Profile Visits", value: "0", sub: "Synced from published posts", positive: false },
          { title: "Posts Published", value: "0", sub: "0 via app", positive: false },
        ],
        bars: [
          { label: "Mon", val: 0, peak: false },
          { label: "Tue", val: 0, peak: false },
          { label: "Wed", val: 0, peak: false },
          { label: "Thu", val: 0, peak: false },
          { label: "Fri", val: 0, peak: false },
          { label: "Sat", val: 0, peak: false },
          { label: "Sun", val: 0, peak: false },
        ],
      },
      "30d": {
        label: "30d",
        peakLabel: "No synced posts yet",
        kpis: [
          { title: "Impressions (30d)", value: "0", sub: "Connect LinkedIn to sync", positive: false },
          { title: "Engagement Rate", value: "0%", sub: "0 likes · 0 comments", positive: false },
          { title: "Profile Visits", value: "0", sub: "Synced from published posts", positive: false },
          { title: "Posts Published", value: "0", sub: "0 via app", positive: false },
        ],
        bars: [],
      },
      "90d": {
        label: "90d",
        peakLabel: "No synced posts yet",
        kpis: [
          { title: "Impressions (90d)", value: "0", sub: "Connect LinkedIn to sync", positive: false },
          { title: "Engagement Rate", value: "0%", sub: "0 likes · 0 comments", positive: false },
          { title: "Profile Visits", value: "0", sub: "Synced from published posts", positive: false },
          { title: "Posts Published", value: "0", sub: "0 via app", positive: false },
        ],
        bars: [],
      },
    },
    formatBreakdown: [],
    topPatternInsight: {
      leadBold: "No synced posts yet:",
      bodyText: "Connect LinkedIn and publish your first posts to track real ",
      highlightStat: "impressions & outlier reach",
      tailText: ".",
    },
    posts: [],
  };
}

export function getOrCreateWorkspaceAnalyticsState(
  workspaceId: string
): WorkspaceAnalyticsState {
  const map = getAnalyticsMap();
  const existing = map.get(workspaceId);
  if (existing) {
    return structuredClone(existing);
  }
  const seeded = isLivePostgresMode()
    ? buildEmptyLiveAnalyticsState(workspaceId)
    : buildSeedAnalyticsState(workspaceId);
  map.set(workspaceId, seeded);
  return structuredClone(seeded);
}

export function updateWorkspaceAnalyticsState(
  workspaceId: string,
  mutator: (draft: WorkspaceAnalyticsState) => void
): WorkspaceAnalyticsState {
  const map = getAnalyticsMap();
  const current = getOrCreateWorkspaceAnalyticsState(workspaceId);
  mutator(current);
  map.set(workspaceId, current);
  scheduleWorkspacePostgresSync(workspaceId);
  return structuredClone(current);
}

export function listTrackedAnalyticsWorkspaceIds(): string[] {
  return Array.from(getAnalyticsMap().keys());
}

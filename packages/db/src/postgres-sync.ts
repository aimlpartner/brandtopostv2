import { createHash } from "node:crypto";
import { getEnv, PLAN_QUOTAS } from "@brandtopost/config";
import {
  createLogger,
  registerCorrelationExitHook,
} from "@brandtopost/observability";
import { eq, or } from "drizzle-orm";
import type { McpScope } from "@brandtopost/contracts";
import type { WorkspaceAnalyticsState } from "./analytics-store";
import { bootstrapFakeWorkspace, deleteFakeWorkspace, getDb } from "./client";
import type { OnboardingWorkspaceState } from "./onboarding-store";
import type {
  AuditLogRecord,
  McpAuthorizationCodeRecord,
  McpRegisteredClientRecord,
  McpTokenRecord,
  UsageLedgerRecord,
  WorkspaceBillingState,
  WorkspaceInspirationState,
} from "./phase6-store";
import type { WorkspacePostRecord } from "./posts-store";
import {
  brandDna,
  mcpAuthorizationCodes,
  mcpClients,
  mcpTokens,
  onboardingRuns,
  posts,
  publicLinks,
  socialAccounts,
  users,
  workspaces,
  workspaceSettings,
} from "./schema";
import type {
  PublicMagicLinkRecord,
  VoiceAndTeamWorkspaceState,
} from "./voice-team-store";
import {
  DUMMY_ARCHETYPE_STYLE_IDS,
  type WorkspaceCoreState,
} from "./workspace-store";

const logger = createLogger("packages/db:postgres-sync");

export interface LiveSessionUserHint {
  userId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
  workspaceId: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
}

export interface LivePersistedWorkspaceSnapshot {
  savedAtMs: number;
  liveCleanV2?: boolean;
  liveCleanV3?: boolean;
  userEmail?: string;
  userFullName?: string;
  userAvatarUrl?: string;
  onboarding?: OnboardingWorkspaceState;
  core?: WorkspaceCoreState;
  posts?: WorkspacePostRecord[];
  analytics?: WorkspaceAnalyticsState;
  voiceTeam?: VoiceAndTeamWorkspaceState;
  billing?: WorkspaceBillingState;
  inspiration?: WorkspaceInspirationState;
  usageLedger?: UsageLedgerRecord[];
  auditLogs?: AuditLogRecord[];
  publicLinks?: PublicMagicLinkRecord[];
  mcpClients?: McpRegisteredClientRecord[];
  mcpAuthCodes?: McpAuthorizationCodeRecord[];
  mcpTokens?: McpTokenRecord[];
}

export function sanitizeLegacyDummySnapshot(
  workspaceId: string,
  snap: LivePersistedWorkspaceSnapshot
): LivePersistedWorkspaceSnapshot {
  if (snap.liveCleanV2 && snap.liveCleanV3) {
    return snap;
  }

  const next = structuredClone(snap);
  const ob = next.onboarding;
  const hasRealLinkedIn = Boolean(ob?.linkedinAccount?.externalAccountId);

  if (!snap.liveCleanV2) {

  if (ob) {
    if (ob.linkedinAccount?.linkedinSlug === "arjunmehta") {
      ob.linkedinAccount = null;
    }
    if (!ob.linkedinAccount && ob.linkedinScanStatus === "running") {
      ob.linkedinScanStatus = "idle";
    }
    if (ob.siteCrawlStatus === "running") {
      ob.siteCrawlStatus = "idle";
    }
    if (!ob.linkedinAccount) {
      ob.analyzedPostsCount = 0;
    }
    if (ob.websiteUrl === "https://brandtopost.com" && ob.crawledPagesCount === 9) {
      ob.websiteUrl = "";
      ob.crawledPagesCount = 0;
    }
  }

  if (next.core) {
    next.core.linkedinConnected = hasRealLinkedIn;
    next.core.scheduledCount = next.posts
      ? next.posts.filter((p) => p.status === "scheduled").length
      : 0;
    const b = next.core.brain;
    if (b.displayName === "Arjun Mehta") {
      b.displayName = ob?.fullName && ob.fullName !== "Arjun Mehta" ? ob.fullName : next.userFullName || "Founder";
    }
    if (b.linkedinSlug === "arjunmehta" && !hasRealLinkedIn) {
      b.linkedinSlug = "";
    }
    if (b.avatarUrl?.includes("pravatar.cc")) {
      b.avatarUrl = ob?.linkedinAccount?.avatarUrl ?? "";
    }
    if (b.headline.startsWith("Product Builder & B2B Operator · Writing honest lessons")) {
      b.headline = ob?.linkedinAccount?.headline ?? "";
    }
    if (b.bio.startsWith("Spent 8 years building B2B software as an engineer")) {
      b.bio = "";
    }
    if (b.currentChapter.startsWith("Auditing real founder & operator workflows")) {
      b.currentChapter = ob?.spokenAnswer1?.trim() ?? "";
    }
    if (b.location === "San Francisco · Remote") b.location = "";
    if (b.cadence === "3–4 posts / wk") b.cadence = "";
    if (b.archetype === "Pragmatic Builder") b.archetype = ob?.selectedVibes?.[0] ?? "";
    if (b.credentials.some((c) => c.includes("Audited 20+ B2B founder LinkedIn accounts"))) {
      b.credentials = [];
    }
    if (b.careerChapters.some((ch) => ch.role === "First Failed Startup")) {
      b.careerChapters = [];
    }
    if (!hasRealLinkedIn) {
      b.analyzedPostsCount = 0;
    }
    if (b.exemplar1.includes("Everyone tells founders to post daily AI templates")) {
      b.exemplar1 = "";
    }
    if (b.exemplar2.includes("How we cut a 4-second search query down to 180ms")) {
      b.exemplar2 = "";
    }
    if (b.contrarianTakes.some((t) => t.myth.includes("viral AI templates to hack LinkedIn reach"))) {
      b.contrarianTakes = [];
    }
    if (b.operatingPrinciples.some((o) => o.title === "Specificity beats frequency.")) {
      b.operatingPrinciples = [];
    }
    if (b.pillars.some((p) => p.title === "Anti-Slop Writing & Distribution")) {
      b.pillars = [];
    }
    if (b.stories.some((s) => s.title.includes("14 untouched ChatGPT drafts"))) {
      b.stories = [];
    }
    if (b.memoryFiles["identity/founder.md"]?.startsWith("# Arjun Mehta")) {
      b.memoryFiles = {};
    }
    if (
      b.performanceMemory?.topOutliers?.some((p) =>
        p.externalPostId.startsWith("li_post_demo_")
      )
    ) {
      b.performanceMemory = null;
      delete b.memoryFiles["analytics/what-works.md"];
    }

    const br = next.core.brand;
    const isRealBrandToPost = br.websiteUrl.includes("brandtopost.com");
    if (!isRealBrandToPost) {
      if (br.brandName === "BrandToPost") {
        const cleanDom = br.websiteUrl.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/.*$/, "");
        const root = cleanDom.split(".")[0] ?? "";
        br.brandName = root.length > 1 ? root.charAt(0).toUpperCase() + root.slice(1) : "";
      }
      if (br.crawlStatus === "crawling") {
        br.crawlStatus = "idle";
      }
      if (br.categoryOneLiner.startsWith("Voice-first LinkedIn Personal & Brand Content OS")) {
        br.categoryOneLiner = ob?.extractedOfferSummary ?? "";
      }
      if (br.whyNow.startsWith("LinkedIn feeds are flooded with generic ChatGPT templates")) {
        br.whyNow = "";
      }
      if (br.elevatorPitch.startsWith("BrandToPost separates your personal Founder Voice")) {
        br.elevatorPitch = "";
      }
      if (br.foundingOrigin.startsWith("After auditing 20 B2B founder accounts")) {
        br.foundingOrigin = "";
      }
      if (br.softCtas.includes("2-minute voice workflow")) br.softCtas = "";
      if (br.firstCommentCtas.includes("brandtopost.com")) br.firstCommentCtas = "";
      if (br.crawledPages.some((p) => p.path === "/voice-capture" || p.path === "/mcp")) {
        br.crawledPages = [];
      }
      if (br.verifiedStats.some((s) => s.metric === "6 inbound demos / 7d")) {
        br.verifiedStats = [];
      }
      if (br.brandDocs["brand/overview.md"]?.startsWith("# BrandToPost Positioning")) {
        br.brandDocs = {};
      }
    }

    for (const style of next.core.styles) {
      if (style.id === "own") {
        if (style.avatarUrl?.includes("pravatar.cc")) {
          style.avatarUrl = b.avatarUrl;
        }
        if (!hasRealLinkedIn && /\d+ posts synced/.test(style.tag)) {
          style.tag = "Not synced yet";
        }
        if (style.samplePost.includes("Everyone tells founders to post daily AI templates")) {
          style.samplePost = "";
        }
      }
    }
  }

  if (next.analytics && next.analytics.posts.some((p) => p.externalPostId.startsWith("li_post_demo_"))) {
    next.analytics = {
      workspaceId,
      externalAccountId: ob?.linkedinAccount?.externalAccountId ?? "",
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

  if (next.voiceTeam) {
    const vt = next.voiceTeam;
    vt.recordings = vt.recordings.filter(
      (r) => r.title !== "Q4 pricing shift rant" && r.title !== "Rohan (CTO) · Latency fix"
    );
    if (vt.callSchedule.phoneE164 === "+14158904321") {
      vt.callSchedule.enabled = false;
      vt.callSchedule.phoneE164 = "";
      vt.callSchedule.phoneVerified = false;
      vt.callSchedule.tcpaConsented = false;
      vt.callSchedule.callMinutesUsedThisMonth = 0;
      vt.callSchedule.callMinutesLimit = 10;
      vt.callSchedule.nextCallAtIso = null;
      vt.callSchedule.consents = [];
      vt.callSchedule.verifications = [];
    }
    const hadDummyTeam = vt.teamMembers.some(
      (m) => m.email === "rohan@brandtopost.com" || m.email === "meera@brandtopost.com" || m.email === "arjun@brandtopost.com"
    );
    if (hadDummyTeam) {
      vt.teamMembers = vt.teamMembers
        .filter((m) => m.email !== "rohan@brandtopost.com" && m.email !== "meera@brandtopost.com")
        .map((m) => ({
          ...m,
          email: m.email === "arjun@brandtopost.com" ? "" : m.email,
          avatarUrl: m.avatarUrl?.includes("pravatar.cc") ? "" : m.avatarUrl,
          linkedinUrl: m.linkedinUrl.includes("arjunmehta") ? "" : m.linkedinUrl,
          voiceNotes: m.voiceNotes.includes("Blunt operator stories, plain digits") ? "" : m.voiceNotes,
        }));
    }
    if (vt.activeCampaign.masterUpdate.startsWith("BrandToPost 1.0 launches")) {
      vt.activeCampaign.masterUpdate = "";
      vt.activeCampaign.drafts = [];
    }
  }

  if (next.inspiration) {
    next.inspiration.posts = next.inspiration.posts.filter((p) => !p.id.startsWith("insp-"));
    next.inspiration.followedSlugs = Array.from(
      new Set(next.inspiration.posts.filter((p) => p.following).map((p) => p.creatorSlug))
    );
  }
  } // end !snap.liveCleanV2

  // liveCleanV3: strip built-in dummy editorial archetypes (Blunt Operator, Contrarian Challenger, etc.)
  // so live workspaces ONLY contain the user's own voice + real cloned/ICP LinkedIn creators.
  if (!snap.liveCleanV3) {
    if (ob && DUMMY_ARCHETYPE_STYLE_IDS.has(ob.selectedVoiceId)) {
      ob.selectedVoiceId = ob.clonedStyles[0]?.id ?? "own";
    }
    if (next.core) {
      next.core.styles = next.core.styles.filter(
        (s) => s.type !== "Vault" && !DUMMY_ARCHETYPE_STYLE_IDS.has(s.id)
      );
      for (const style of next.core.styles) {
        if (style.id === "own") {
          if (style.avatarUrl?.includes("pravatar.cc")) {
            style.avatarUrl = next.core.brain.avatarUrl || "";
          }
          style.rhythm = style.rhythm.map((line) =>
            line.includes("6 demos, 20 accounts, 180ms")
              ? "Use concrete numbers and plain specifics over generic claims"
              : line
          );
          if (
            style.samplePost.includes(
              "Everyone tells founders to post daily AI templates"
            )
          ) {
            style.samplePost = "";
          }
        }
      }
      if (!next.core.styles.some((s) => s.id === next.core!.activeStyleId)) {
        next.core.activeStyleId =
          next.core.styles.find((s) => s.type === "Custom")?.id ??
          next.core.styles[0]?.id ??
          "own";
      }
      next.core.brain.hardRules = next.core.brain.hardRules.map((rule) =>
        rule.id === "always_numerals" && rule.desc.includes("180ms")
          ? {
              ...rule,
              desc: "Write plain digits (e.g. 6, 31%, 24h) instead of spelling out numbers",
            }
          : rule
      );
    }
  }

  next.liveCleanV2 = true;
  next.liveCleanV3 = true;
  return next;
}

interface GlobalStorePointers {
  __btpOnboardingStore?: Map<string, OnboardingWorkspaceState>;
  __btpWorkspaceCoreStore?: Map<string, WorkspaceCoreState>;
  __btpWorkspacePostsStore?: Map<string, WorkspacePostRecord[]>;
  __btpWorkspaceAnalyticsStore?: Map<string, WorkspaceAnalyticsState>;
  __btpVoiceTeamStore?: Map<string, VoiceAndTeamWorkspaceState>;
  __btpPublicLinksByHash?: Map<string, PublicMagicLinkRecord>;
  __btpPhase6Memory?: {
    billingByWorkspace: Map<string, WorkspaceBillingState>;
    usageLedgerByIdempotency: Map<string, UsageLedgerRecord>;
    auditLogs: AuditLogRecord[];
    mcpClientsById: Map<string, McpRegisteredClientRecord>;
    mcpAuthCodesByHash: Map<string, McpAuthorizationCodeRecord>;
    mcpTokensById: Map<string, McpTokenRecord>;
    mcpTokenIdByAccessHash: Map<string, string>;
    mcpTokenIdByRefreshHash: Map<string, string>;
    inspirationByWorkspace: Map<string, WorkspaceInspirationState>;
  };
  __btpHydratedAtMs?: Map<string, number>;
  __btpDirtyWorkspaces?: Set<string>;
  __btpDeletedPostIdsByWorkspace?: Map<string, Set<string>>;
  __btpDirtyGlobal?: boolean;
  __btpPendingFlushPromises?: Set<Promise<void>>;
  __btpUserEmailByWorkspace?: Map<
    string,
    { userId: string; email: string; fullName: string; avatarUrl?: string }
  >;
  __btpWorkspaceRowCache?: Map<
    string,
    {
      ownerUserId: string;
      onboardingCompleted: boolean;
      onboardingStep: number;
      remoteUpdatedAtMs: number;
      checkedAtMs: number;
    }
  >;
  __btpInFlightHydrations?: Map<
    string,
    Promise<LiveSessionUserHint | null>
  >;
  __btpSyncedRowSigs?: Map<string, Map<string, string>>;
}

const g = globalThis as unknown as GlobalStorePointers;

const HYDRATION_BURST_TTL_MS = 2_500;

function getWorkspaceRowCache() {
  if (!g.__btpWorkspaceRowCache) {
    g.__btpWorkspaceRowCache = new Map();
  }
  return g.__btpWorkspaceRowCache;
}

function getInFlightHydrationsMap() {
  if (!g.__btpInFlightHydrations) {
    g.__btpInFlightHydrations = new Map();
  }
  return g.__btpInFlightHydrations;
}

function getWorkspaceSyncedSigs(workspaceId: string): Map<string, string> {
  if (!g.__btpSyncedRowSigs) {
    g.__btpSyncedRowSigs = new Map();
  }
  let map = g.__btpSyncedRowSigs.get(workspaceId);
  if (!map) {
    map = new Map();
    g.__btpSyncedRowSigs.set(workspaceId, map);
  }
  return map;
}

function computePostSyncSig(post: WorkspacePostRecord): string {
  return `${post.version}|${post.status}|${post.visualStatus}|${post.visualFormat}|${post.scheduledForIso ?? ""}|${post.publishedAtIso ?? ""}|${post.calendarDateIso ?? ""}|${post.externalPostId ?? ""}|${post.publishedUrl ?? ""}|${post.bodyText.length}|${post.firstCommentText.length}`;
}

function recordSyncedRowSignaturesFromSnapshot(
  workspaceId: string,
  snap: LivePersistedWorkspaceSnapshot
): void {
  const sigs = getWorkspaceSyncedSigs(workspaceId);
  for (const post of snap.posts ?? []) {
    if (isUuid(post.id)) {
      sigs.set(`post:${post.id}`, computePostSyncSig(post));
    }
  }
  for (const link of snap.publicLinks ?? []) {
    sigs.set(`link:${link.tokenHash}`, `${link.usedAtIso ?? ""}|${link.expiresAtIso}`);
  }
  for (const client of snap.mcpClients ?? []) {
    sigs.set(`mcp_client:${client.clientId}`, "1");
  }
  for (const code of snap.mcpAuthCodes ?? []) {
    sigs.set(`mcp_code:${code.codeHash}`, `${code.consumedAtIso ?? ""}`);
  }
  for (const tok of snap.mcpTokens ?? []) {
    sigs.set(
      `mcp_tok:${tok.accessTokenHash}`,
      `${tok.lastUsedAtIso ?? ""}|${tok.revokedAtIso ?? ""}`
    );
  }
}

function scrubLiveBase64BlobsFromSnapshot(
  snap: LivePersistedWorkspaceSnapshot
): void {
  if (!isLivePostgresMode()) return;
  if (snap.posts) {
    for (const post of snap.posts) {
      if (post.finalAssetR2Key && post.uploadedMediaDataUrl) {
        post.uploadedMediaDataUrl = null;
      }
    }
  }
  if (snap.core?.brand.mediaAssets) {
    for (const asset of snap.core.brand.mediaAssets) {
      if (asset.r2Key && asset.dataUrl) {
        asset.dataUrl = null;
      }
    }
  }
  if (snap.onboarding?.mediaAssets) {
    for (const asset of snap.onboarding.mediaAssets) {
      if (asset.r2Key && asset.dataUrl) {
        asset.dataUrl = null;
      }
    }
  }
}

function buildResolvedUserHintFromMemory(
  workspaceId: string,
  rowMeta: {
    ownerUserId: string;
    onboardingCompleted: boolean;
    onboardingStep: number;
  },
  userHint?: LiveSessionUserHint
): LiveSessionUserHint {
  const ob = g.__btpOnboardingStore?.get(workspaceId);
  const core = g.__btpWorkspaceCoreStore?.get(workspaceId);
  const meta = getUserMetaMap().get(workspaceId);
  const resolvedName =
    ob?.linkedinAccount?.displayName ??
    core?.brain.displayName ??
    meta?.fullName ??
    userHint?.fullName ??
    "Founder";
  return {
    userId: rowMeta.ownerUserId,
    email: meta?.email ?? userHint?.email ?? "",
    fullName: resolvedName,
    avatarUrl: meta?.avatarUrl ?? userHint?.avatarUrl,
    workspaceId,
    onboardingCompleted: rowMeta.onboardingCompleted,
    onboardingStep: rowMeta.onboardingStep,
  };
}

function getHydratedAtMap(): Map<string, number> {
  if (!g.__btpHydratedAtMs) {
    g.__btpHydratedAtMs = new Map<string, number>();
  }
  return g.__btpHydratedAtMs;
}

function getDirtyWorkspaces(): Set<string> {
  if (!g.__btpDirtyWorkspaces) {
    g.__btpDirtyWorkspaces = new Set<string>();
  }
  return g.__btpDirtyWorkspaces;
}

function getDeletedPostIdsMap(): Map<string, Set<string>> {
  if (!g.__btpDeletedPostIdsByWorkspace) {
    g.__btpDeletedPostIdsByWorkspace = new Map<string, Set<string>>();
  }
  return g.__btpDeletedPostIdsByWorkspace;
}

export function markWorkspacePostDeleted(
  workspaceId: string,
  postId: string
): void {
  if (!workspaceId || !postId) return;
  const map = getDeletedPostIdsMap();
  let set = map.get(workspaceId);
  if (!set) {
    set = new Set<string>();
    map.set(workspaceId, set);
  }
  set.add(postId);
}

function pickNewerPostRecord(
  a: WorkspacePostRecord,
  b: WorkspacePostRecord
): WorkspacePostRecord {
  if (b.version !== a.version) {
    return b.version > a.version ? b : a;
  }
  const aTime = Date.parse(a.updatedAtIso || a.createdAtIso || "") || 0;
  const bTime = Date.parse(b.updatedAtIso || b.createdAtIso || "") || 0;
  if (bTime !== aTime) {
    return bTime > aTime ? b : a;
  }
  if (!a.finalAssetR2Key && b.finalAssetR2Key) {
    return b;
  }
  return a;
}

export function mergeWorkspacePosts(
  localPosts: WorkspacePostRecord[],
  remotePosts: WorkspacePostRecord[],
  deletedIds?: ReadonlySet<string>
): WorkspacePostRecord[] {
  const byId = new Map<string, WorkspacePostRecord>();
  for (const post of remotePosts) {
    if (!post?.id || deletedIds?.has(post.id)) continue;
    byId.set(post.id, structuredClone(post));
  }
  for (const post of localPosts) {
    if (!post?.id || deletedIds?.has(post.id)) continue;
    const existing = byId.get(post.id);
    byId.set(
      post.id,
      structuredClone(existing ? pickNewerPostRecord(existing, post) : post)
    );
  }
  return Array.from(byId.values()).sort((a, b) =>
    (b.createdAtIso || "").localeCompare(a.createdAtIso || "")
  );
}

export function isPopulatedBrandDna(
  brand: WorkspaceCoreState["brand"] | undefined
): boolean {
  if (!brand) return false;
  return Boolean(
    brand.crawlStatus === "ready" ||
      brand.crawlStatus === "crawling" ||
      brand.lastSyncedAtIso !== null ||
      brand.websiteUrl.trim().length > 0 ||
      brand.brandName.trim().length > 0 ||
      brand.categoryOneLiner.trim().length > 0 ||
      brand.logoDataUrl ||
      brand.logoSvgR2Key ||
      (brand.mediaAssets?.length ?? 0) > 0 ||
      brand.crawledPages.length > 0 ||
      brand.verifiedStats.length > 0 ||
      Object.keys(brand.brandDocs ?? {}).length > 0
  );
}

function pickRealDisplayName(
  value: string | undefined | null
): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "Founder") {
    return undefined;
  }
  return trimmed;
}

export function mergeLiveWorkspaceSnapshots(
  local: LivePersistedWorkspaceSnapshot,
  remote: LivePersistedWorkspaceSnapshot | undefined,
  deletedPostIds?: ReadonlySet<string>,
  opts?: { wasLocalHydrated?: boolean }
): LivePersistedWorkspaceSnapshot {
  if (!remote) {
    return {
      ...local,
      posts: mergeWorkspacePosts(local.posts ?? [], [], deletedPostIds),
    };
  }

  const wasLocalHydrated = opts?.wasLocalHydrated ?? true;

  let mergedOnboarding = local.onboarding
    ? structuredClone(local.onboarding)
    : remote.onboarding
      ? structuredClone(remote.onboarding)
      : undefined;

  if (
    local.onboarding &&
    remote.onboarding?.onboardingCompleted === true &&
    !local.onboarding.onboardingCompleted &&
    local.onboarding.version <= 1 &&
    local.onboarding.siteCrawlStatus === "idle" &&
    !local.onboarding.websiteUrl.trim() &&
    !local.onboarding.spokenAnswer1.trim()
  ) {
    mergedOnboarding = structuredClone(remote.onboarding);
  }

  const mergedCore = local.core
    ? structuredClone(local.core)
    : remote.core
      ? structuredClone(remote.core)
      : undefined;

  if (mergedCore && remote.core) {
    if (!wasLocalHydrated && !local.core && local.billing) {
      mergedCore.plan = local.billing.plan;
      mergedCore.visualsLimit = local.billing.monthlyVisualsLimit;
    }

    if (
      !isPopulatedBrandDna(mergedCore.brand) &&
      isPopulatedBrandDna(remote.core.brand)
    ) {
      mergedCore.brand = structuredClone(remote.core.brand);
    }

    const remoteRealName = pickRealDisplayName(remote.core.brain.displayName);
    if (
      mergedCore.brain.displayName.trim() === "Founder" &&
      !mergedCore.brain.headline.trim() &&
      !mergedCore.brain.bio.trim() &&
      remoteRealName
    ) {
      mergedCore.brain.displayName = remoteRealName;
      if (remote.core.brain.headline.trim()) {
        mergedCore.brain.headline = remote.core.brain.headline;
      }
      if (remote.core.brain.bio.trim()) {
        mergedCore.brain.bio = remote.core.brain.bio;
      }
    }
  }

  let mergedVoiceTeam = local.voiceTeam
    ? structuredClone(local.voiceTeam)
    : remote.voiceTeam
      ? structuredClone(remote.voiceTeam)
      : undefined;

  if (mergedVoiceTeam && remote.voiceTeam && !wasLocalHydrated && local.billing) {
    if (!local.voiceTeam) {
      mergedVoiceTeam.callSchedule.callMinutesLimit =
        local.billing.monthlyCallMinutesLimit;
    } else {
      const baseRemote = structuredClone(remote.voiceTeam);
      baseRemote.callSchedule.callMinutesLimit =
        local.voiceTeam.callSchedule.callMinutesLimit;
      if (
        local.voiceTeam.callSchedule.callMinutesUsedThisMonth === 0 &&
        local.voiceTeam.callSchedule.callMinutesUsedThisMonth <
          baseRemote.callSchedule.callMinutesUsedThisMonth
      ) {
        baseRemote.callSchedule.callMinutesUsedThisMonth = 0;
      }
      mergedVoiceTeam = baseRemote;
    }
  }

  const ledgerByKey = new Map<string, UsageLedgerRecord>();
  for (const row of remote.usageLedger ?? []) {
    if (row?.idempotencyKey) {
      ledgerByKey.set(row.idempotencyKey, structuredClone(row));
    }
  }
  for (const row of local.usageLedger ?? []) {
    if (row?.idempotencyKey) {
      ledgerByKey.set(row.idempotencyKey, structuredClone(row));
    }
  }

  const auditById = new Map<string, AuditLogRecord>();
  for (const row of remote.auditLogs ?? []) {
    if (row?.id) {
      auditById.set(row.id, structuredClone(row));
    }
  }
  for (const row of local.auditLogs ?? []) {
    if (row?.id) {
      auditById.set(row.id, structuredClone(row));
    }
  }
  const mergedAuditLogs = Array.from(auditById.values())
    .sort((a, b) => (b.createdAtIso || "").localeCompare(a.createdAtIso || ""))
    .slice(0, 100);

  const pickArraySlice = <T>(
    localArr: T[] | undefined,
    remoteArr: T[] | undefined
  ): T[] => {
    if (
      !wasLocalHydrated &&
      (!localArr || localArr.length === 0) &&
      remoteArr &&
      remoteArr.length > 0
    ) {
      return structuredClone(remoteArr);
    }
    if (localArr !== undefined) {
      return structuredClone(localArr);
    }
    return remoteArr ? structuredClone(remoteArr) : [];
  };

  return {
    savedAtMs: Math.max(local.savedAtMs, Date.now()),
    liveCleanV2: true,
    liveCleanV3: true,
    userEmail: local.userEmail ?? remote.userEmail,
    userFullName:
      pickRealDisplayName(local.userFullName) ??
      pickRealDisplayName(remote.userFullName) ??
      local.userFullName ??
      remote.userFullName,
    userAvatarUrl: local.userAvatarUrl ?? remote.userAvatarUrl,
    onboarding: mergedOnboarding,
    core: mergedCore,
    posts: mergeWorkspacePosts(
      local.posts ?? [],
      remote.posts ?? [],
      deletedPostIds
    ),
    analytics: local.analytics
      ? structuredClone(local.analytics)
      : remote.analytics
        ? structuredClone(remote.analytics)
        : undefined,
    voiceTeam: mergedVoiceTeam,
    billing: local.billing
      ? structuredClone(local.billing)
      : remote.billing
        ? structuredClone(remote.billing)
        : undefined,
    inspiration: local.inspiration
      ? structuredClone(local.inspiration)
      : remote.inspiration
        ? structuredClone(remote.inspiration)
        : undefined,
    usageLedger: Array.from(ledgerByKey.values()),
    auditLogs: mergedAuditLogs,
    publicLinks: pickArraySlice(local.publicLinks, remote.publicLinks),
    mcpClients: (() => {
      const byClientId = new Map<string, McpRegisteredClientRecord>();
      for (const c of remote.mcpClients ?? []) {
        if (c?.clientId) byClientId.set(c.clientId, structuredClone(c));
      }
      for (const c of local.mcpClients ?? []) {
        if (c?.clientId) byClientId.set(c.clientId, structuredClone(c));
      }
      return Array.from(byClientId.values());
    })(),
    mcpAuthCodes: (() => {
      const byCodeHash = new Map<string, McpAuthorizationCodeRecord>();
      for (const c of remote.mcpAuthCodes ?? []) {
        if (c?.codeHash) byCodeHash.set(c.codeHash, structuredClone(c));
      }
      for (const c of local.mcpAuthCodes ?? []) {
        if (!c?.codeHash) continue;
        const prev = byCodeHash.get(c.codeHash);
        const merged = structuredClone(c);
        if (prev?.consumedAtIso && !merged.consumedAtIso) {
          merged.consumedAtIso = prev.consumedAtIso;
        }
        byCodeHash.set(c.codeHash, merged);
      }
      return Array.from(byCodeHash.values());
    })(),
    mcpTokens: (() => {
      const byTokenId = new Map<string, McpTokenRecord>();
      for (const t of remote.mcpTokens ?? []) {
        if (t?.id) byTokenId.set(t.id, structuredClone(t));
      }
      for (const t of local.mcpTokens ?? []) {
        if (!t?.id) continue;
        const prev = byTokenId.get(t.id);
        const merged = structuredClone(t);
        if (prev?.revokedAtIso && !merged.revokedAtIso) {
          merged.revokedAtIso = prev.revokedAtIso;
        }
        if (
          prev?.lastUsedAtIso &&
          (!merged.lastUsedAtIso ||
            prev.lastUsedAtIso.localeCompare(merged.lastUsedAtIso) > 0)
        ) {
          merged.lastUsedAtIso = prev.lastUsedAtIso;
        }
        byTokenId.set(t.id, merged);
      }
      return Array.from(byTokenId.values());
    })(),
  };
}

function getPendingPromises(): Set<Promise<void>> {
  if (!g.__btpPendingFlushPromises) {
    g.__btpPendingFlushPromises = new Set<Promise<void>>();
  }
  return g.__btpPendingFlushPromises;
}

function getUserMetaMap(): Map<
  string,
  { userId: string; email: string; fullName: string; avatarUrl?: string }
> {
  if (!g.__btpUserEmailByWorkspace) {
    g.__btpUserEmailByWorkspace = new Map();
  }
  return g.__btpUserEmailByWorkspace;
}

export function isLivePostgresMode(): boolean {
  try {
    const env = getEnv();
    return env.PROVIDERS_MODE === "live" && Boolean(env.DATABASE_URL);
  } catch {
    return false;
  }
}

export function deterministicUuidFromKey(seed: string): string {
  const hex = createHash("sha256").update(seed).digest("hex");
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `a${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join("-");
}

export function deriveDisplayNameFromEmail(email: string): string {
  const local = (email.split("@")[0] ?? "Builder")
    .replace(/\d+$/g, "")
    .replace(/[._-]+/g, " ")
    .trim();
  if (!local) return "Founder";
  return local
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: string | undefined | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

export function scheduleWorkspacePostgresSync(workspaceId: string): void {
  if (!isLivePostgresMode() || !isUuid(workspaceId)) {
    return;
  }
  getDirtyWorkspaces().add(workspaceId);
}

export function scheduleGlobalArtifactsPostgresSync(): void {
  if (!isLivePostgresMode()) {
    return;
  }
  g.__btpDirtyGlobal = true;
}

function applySnapshotToMemory(
  workspaceId: string,
  snap: LivePersistedWorkspaceSnapshot
): void {
  if (snap.userEmail && snap.userEmail.trim()) {
    const existingMeta = getUserMetaMap().get(workspaceId);
    getUserMetaMap().set(workspaceId, {
      userId:
        snap.onboarding?.ownerUserId ??
        snap.core?.ownerUserId ??
        existingMeta?.userId ??
        workspaceId,
      email: snap.userEmail.trim(),
      fullName:
        snap.userFullName ??
        snap.onboarding?.fullName ??
        existingMeta?.fullName ??
        "Founder",
      avatarUrl: snap.userAvatarUrl ?? existingMeta?.avatarUrl,
    });
  }

  if (snap.onboarding) {
    if (!g.__btpOnboardingStore) g.__btpOnboardingStore = new Map();
    g.__btpOnboardingStore.set(workspaceId, structuredClone(snap.onboarding));
    bootstrapFakeWorkspace({
      workspaceId,
      ownerUserId: snap.onboarding.ownerUserId,
      fullName: snap.onboarding.fullName,
    });
  }

  if (snap.core) {
    if (!g.__btpWorkspaceCoreStore) g.__btpWorkspaceCoreStore = new Map();
    g.__btpWorkspaceCoreStore.set(workspaceId, structuredClone(snap.core));
  }

  if (snap.posts) {
    if (!g.__btpWorkspacePostsStore) g.__btpWorkspacePostsStore = new Map();
    g.__btpWorkspacePostsStore.set(workspaceId, structuredClone(snap.posts));
  }

  if (snap.analytics) {
    if (!g.__btpWorkspaceAnalyticsStore) {
      g.__btpWorkspaceAnalyticsStore = new Map();
    }
    g.__btpWorkspaceAnalyticsStore.set(
      workspaceId,
      structuredClone(snap.analytics)
    );
  }

  if (snap.voiceTeam) {
    if (!g.__btpVoiceTeamStore) g.__btpVoiceTeamStore = new Map();
    g.__btpVoiceTeamStore.set(workspaceId, structuredClone(snap.voiceTeam));
  }

  if (
    snap.billing ||
    snap.inspiration ||
    snap.usageLedger ||
    snap.auditLogs ||
    snap.mcpClients ||
    snap.mcpAuthCodes ||
    snap.mcpTokens
  ) {
    if (!g.__btpPhase6Memory) {
      g.__btpPhase6Memory = {
        billingByWorkspace: new Map(),
        usageLedgerByIdempotency: new Map(),
        auditLogs: [],
        mcpClientsById: new Map(),
        mcpAuthCodesByHash: new Map(),
        mcpTokensById: new Map(),
        mcpTokenIdByAccessHash: new Map(),
        mcpTokenIdByRefreshHash: new Map(),
        inspirationByWorkspace: new Map(),
      };
    }
    const p6 = g.__btpPhase6Memory;
    if (snap.billing) {
      p6.billingByWorkspace.set(workspaceId, structuredClone(snap.billing));
    }
    if (snap.inspiration) {
      p6.inspirationByWorkspace.set(
        workspaceId,
        structuredClone(snap.inspiration)
      );
    }
    if (snap.usageLedger) {
      for (const entry of snap.usageLedger) {
        p6.usageLedgerByIdempotency.set(
          entry.idempotencyKey,
          structuredClone(entry)
        );
      }
    }
    if (snap.auditLogs) {
      const seenIds = new Set(p6.auditLogs.map((item) => item.id));
      for (const entry of snap.auditLogs) {
        if (!entry?.id || seenIds.has(entry.id)) continue;
        p6.auditLogs.push(structuredClone(entry));
        seenIds.add(entry.id);
      }
      p6.auditLogs.sort((a, b) =>
        (b.createdAtIso || "").localeCompare(a.createdAtIso || "")
      );
      if (p6.auditLogs.length > 500) {
        p6.auditLogs.length = 500;
      }
    }
    if (snap.mcpClients) {
      for (const client of snap.mcpClients) {
        p6.mcpClientsById.set(client.clientId, structuredClone(client));
      }
    }
    if (snap.mcpAuthCodes) {
      for (const code of snap.mcpAuthCodes) {
        p6.mcpAuthCodesByHash.set(code.codeHash, structuredClone(code));
      }
    }
    if (snap.mcpTokens) {
      for (const tok of snap.mcpTokens) {
        p6.mcpTokensById.set(tok.id, structuredClone(tok));
        p6.mcpTokenIdByAccessHash.set(tok.accessTokenHash, tok.id);
        if (tok.refreshTokenHash) {
          p6.mcpTokenIdByRefreshHash.set(tok.refreshTokenHash, tok.id);
        }
      }
    }
  }

  if (snap.publicLinks) {
    if (!g.__btpPublicLinksByHash) g.__btpPublicLinksByHash = new Map();
    for (const link of snap.publicLinks) {
      g.__btpPublicLinksByHash.set(link.tokenHash, structuredClone(link));
    }
  }

  getHydratedAtMap().set(workspaceId, snap.savedAtMs);
  recordSyncedRowSignaturesFromSnapshot(workspaceId, snap);
}

function buildSnapshotFromMemory(
  workspaceId: string
): LivePersistedWorkspaceSnapshot {
  const userMeta = getUserMetaMap().get(workspaceId);
  const p6 = g.__btpPhase6Memory;

  const usageLedger = p6
    ? Array.from(p6.usageLedgerByIdempotency.values()).filter(
        (u) => u.workspaceId === workspaceId
      )
    : [];
  const auditLogs = p6
    ? p6.auditLogs.filter((a) => a.workspaceId === workspaceId).slice(0, 100)
    : [];
  const wsPublicLinks = g.__btpPublicLinksByHash
    ? Array.from(g.__btpPublicLinksByHash.values()).filter(
        (l) => l.workspaceId === workspaceId
      )
    : [];
  const wsMcpClients = p6 ? Array.from(p6.mcpClientsById.values()) : [];
  const wsMcpCodes = p6
    ? Array.from(p6.mcpAuthCodesByHash.values()).filter(
        (c) => c.workspaceId === workspaceId
      )
    : [];
  const wsMcpTokens = p6
    ? Array.from(p6.mcpTokensById.values()).filter(
        (t) => t.workspaceId === workspaceId
      )
    : [];

  return {
    savedAtMs: Date.now(),
    liveCleanV2: true,
    liveCleanV3: true,
    userEmail: userMeta?.email,
    userFullName: userMeta?.fullName,
    userAvatarUrl: userMeta?.avatarUrl,
    onboarding: g.__btpOnboardingStore?.get(workspaceId),
    core: g.__btpWorkspaceCoreStore?.get(workspaceId),
    posts: g.__btpWorkspacePostsStore?.get(workspaceId),
    analytics: g.__btpWorkspaceAnalyticsStore?.get(workspaceId),
    voiceTeam: g.__btpVoiceTeamStore?.get(workspaceId),
    billing: p6?.billingByWorkspace.get(workspaceId),
    inspiration: p6?.inspirationByWorkspace.get(workspaceId),
    usageLedger,
    auditLogs,
    publicLinks: wsPublicLinks,
    mcpClients: wsMcpClients,
    mcpAuthCodes: wsMcpCodes,
    mcpTokens: wsMcpTokens,
  };
}

async function persistSingleWorkspaceToPostgres(
  workspaceId: string
): Promise<void> {
  if (!isLivePostgresMode() || !isUuid(workspaceId)) {
    return;
  }

  const db = getDb();
  const wasLocalHydrated = (getHydratedAtMap().get(workspaceId) ?? 0) > 0;
  const cachedRow = getWorkspaceRowCache().get(workspaceId);

  let needRemoteFetch = !wasLocalHydrated || !cachedRow;
  if (!needRemoteFetch && cachedRow) {
    const [wsStamp] = await db
      .select({ updatedAt: workspaces.updatedAt })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    if (!wsStamp || wsStamp.updatedAt.getTime() > cachedRow.remoteUpdatedAtMs) {
      needRemoteFetch = true;
    }
  }

  let existingRemoteSnap: LivePersistedWorkspaceSnapshot | undefined;
  if (needRemoteFetch) {
    const [existingSettingsRow] = await db
      .select()
      .from(workspaceSettings)
      .where(eq(workspaceSettings.workspaceId, workspaceId))
      .limit(1);

    existingRemoteSnap = (
      existingSettingsRow?.visualPrefs as
        | { __btpLiveSnapshot?: LivePersistedWorkspaceSnapshot }
        | undefined
    )?.__btpLiveSnapshot;
  }

  const rawLocalSnap = buildSnapshotFromMemory(workspaceId);
  scrubLiveBase64BlobsFromSnapshot(rawLocalSnap);
  const deletedIds = getDeletedPostIdsMap().get(workspaceId);
  const snap = existingRemoteSnap
    ? mergeLiveWorkspaceSnapshots(
        rawLocalSnap,
        existingRemoteSnap,
        deletedIds,
        { wasLocalHydrated }
      )
    : {
        ...rawLocalSnap,
        posts: mergeWorkspacePosts(
          rawLocalSnap.posts ?? [],
          [],
          deletedIds
        ),
      };
  scrubLiveBase64BlobsFromSnapshot(snap);

  const ob = snap.onboarding;
  const core = snap.core;
  const billing = snap.billing;
  const userMeta = getUserMetaMap().get(workspaceId);

  if (ob && !g.__btpOnboardingStore?.has(workspaceId)) {
    if (!g.__btpOnboardingStore) g.__btpOnboardingStore = new Map();
    g.__btpOnboardingStore.set(workspaceId, structuredClone(ob));
  }
  if (core) {
    if (!g.__btpWorkspaceCoreStore) g.__btpWorkspaceCoreStore = new Map();
    const localCore = g.__btpWorkspaceCoreStore.get(workspaceId);
    if (!localCore || (!isPopulatedBrandDna(localCore.brand) && isPopulatedBrandDna(core.brand))) {
      g.__btpWorkspaceCoreStore.set(workspaceId, structuredClone(core));
    }
  }
  if (!g.__btpWorkspacePostsStore) {
    g.__btpWorkspacePostsStore = new Map();
  }
  g.__btpWorkspacePostsStore.set(
    workspaceId,
    structuredClone(snap.posts ?? [])
  );

  const ownerUserId =
    (isUuid(ob?.ownerUserId) ? ob?.ownerUserId : undefined) ??
    (isUuid(core?.ownerUserId) ? core?.ownerUserId : undefined) ??
    (isUuid(userMeta?.userId) ? userMeta?.userId : undefined) ??
    deterministicUuidFromKey(`owner:${workspaceId}`);

  const ownerEmail =
    userMeta?.email ??
    snap.userEmail ??
    `user-${ownerUserId.slice(0, 8)}@brandtopost.local`;
  const fullName =
    pickRealDisplayName(ob?.linkedinAccount?.displayName) ??
    pickRealDisplayName(core?.brain.displayName) ??
    pickRealDisplayName(ob?.fullName) ??
    pickRealDisplayName(userMeta?.fullName) ??
    pickRealDisplayName(snap.userFullName) ??
    deriveDisplayNameFromEmail(ownerEmail);
  const avatarUrl =
    ob?.linkedinAccount?.avatarUrl ??
    core?.brain.avatarUrl ??
    userMeta?.avatarUrl ??
    snap.userAvatarUrl ??
    null;

  await db
    .insert(users)
    .values({
      id: ownerUserId,
      email: ownerEmail,
      fullName,
      avatarUrl,
    })
    .onConflictDoUpdate({
      target: users.id,
      set: {
        fullName,
        avatarUrl,
      },
    });

  const plan = billing?.plan ?? core?.plan ?? "free";
  const onboardingStep = ob?.onboardingStep ?? 1;
  const onboardingCompleted = Boolean(
    ob?.onboardingCompleted ||
      existingRemoteSnap?.onboarding?.onboardingCompleted
  );
  const icpRole = ob?.icpRole ?? "founder";
  const hasCompanyBrand = Boolean(
    ob?.hasCompanyBrand ||
      isPopulatedBrandDna(core?.brand) ||
      core?.brand.companyBrandEnabled
  );
  const companyBrandEnabled =
    core?.brand.companyBrandEnabled ?? hasCompanyBrand;
  const timezone = core?.timezone ?? "America/New_York";

  const writeUpdatedAt = new Date();
  await db
    .insert(workspaces)
    .values({
      id: workspaceId,
      ownerUserId,
      name: `${fullName} · Personal`,
      icpRole,
      customRoleLabel: ob?.customRoleLabel || null,
      hasCompanyBrand,
      companyBrandEnabled,
      brandBlendDefault: companyBrandEnabled,
      timezone,
      plan,
      onboardingStep,
      onboardingCompleted,
      version: Math.max(ob?.version ?? 1, core?.version ?? 1),
      updatedAt: writeUpdatedAt,
    })
    .onConflictDoUpdate({
      target: workspaces.id,
      set: {
        name: `${fullName} · Personal`,
        icpRole,
        customRoleLabel: ob?.customRoleLabel || null,
        hasCompanyBrand,
        companyBrandEnabled,
        brandBlendDefault: companyBrandEnabled,
        timezone,
        plan,
        onboardingStep,
        onboardingCompleted,
        version: Math.max(ob?.version ?? 1, core?.version ?? 1),
        updatedAt: writeUpdatedAt,
      },
    });

  const quota = PLAN_QUOTAS[plan];
  await db
    .insert(workspaceSettings)
    .values({
      workspaceId,
      goals: ob?.selectedGoals ?? core?.brain.activeGoals ?? [],
      visualPrefs: {
        visualTheme: ob?.visualTheme ?? "Bold Brand Color",
        __btpLiveSnapshot: snap as unknown as Record<string, unknown>,
      },
      monthlyVisualsLimit:
        billing?.monthlyVisualsLimit ?? quota.monthlyVisualsLimit,
      monthlyCallMinutesLimit:
        billing?.monthlyCallMinutesLimit ?? quota.monthlyCallMinutesLimit,
      bonusVisuals: billing?.bonusVisuals ?? 0,
      bonusCallMinutes: billing?.bonusCallMinutes ?? 0,
      subscriptionStatus: billing?.subscriptionStatus ?? "none",
      currentPeriodEnd: billing?.currentPeriodEndIso
        ? new Date(billing.currentPeriodEndIso)
        : null,
      stripeCustomerId: billing?.stripeCustomerId ?? null,
      stripeSubscriptionId: billing?.stripeSubscriptionId ?? null,
    })
    .onConflictDoUpdate({
      target: workspaceSettings.workspaceId,
      set: {
        goals: ob?.selectedGoals ?? core?.brain.activeGoals ?? [],
        visualPrefs: {
          visualTheme: ob?.visualTheme ?? "Bold Brand Color",
          __btpLiveSnapshot: snap as unknown as Record<string, unknown>,
        },
        monthlyVisualsLimit:
          billing?.monthlyVisualsLimit ?? quota.monthlyVisualsLimit,
        monthlyCallMinutesLimit:
          billing?.monthlyCallMinutesLimit ?? quota.monthlyCallMinutesLimit,
        bonusVisuals: billing?.bonusVisuals ?? 0,
        bonusCallMinutes: billing?.bonusCallMinutes ?? 0,
        subscriptionStatus: billing?.subscriptionStatus ?? "none",
        currentPeriodEnd: billing?.currentPeriodEndIso
          ? new Date(billing.currentPeriodEndIso)
          : null,
        stripeCustomerId: billing?.stripeCustomerId ?? null,
        stripeSubscriptionId: billing?.stripeSubscriptionId ?? null,
      },
    });

  getHydratedAtMap().set(workspaceId, snap.savedAtMs);
  getWorkspaceRowCache().set(workspaceId, {
    ownerUserId,
    onboardingCompleted,
    onboardingStep,
    remoteUpdatedAtMs: writeUpdatedAt.getTime(),
    checkedAtMs: Date.now(),
  });
  if (deletedIds) {
    deletedIds.clear();
  }

  if (ob) {
    await db
      .insert(onboardingRuns)
      .values({
        workspaceId,
        linkedinScanStatus: ob.linkedinScanStatus,
        siteCrawlStatus: ob.siteCrawlStatus,
        starterPostsStatus: ob.starterPostsStatus,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: onboardingRuns.workspaceId,
        set: {
          linkedinScanStatus: ob.linkedinScanStatus,
          siteCrawlStatus: ob.siteCrawlStatus,
          starterPostsStatus: ob.starterPostsStatus,
          updatedAt: new Date(),
        },
      });

    if (ob.linkedinAccount) {
      const li = ob.linkedinAccount;
      await db
        .insert(socialAccounts)
        .values({
          id: deterministicUuidFromKey(`social:${workspaceId}`),
          workspaceId,
          provider: "bundle_social",
          externalTeamId: li.externalTeamId,
          externalAccountId: li.externalAccountId,
          linkedinUrn: li.linkedinUrn ?? null,
          linkedinSlug: li.linkedinSlug,
          displayName: li.displayName,
          headline: li.headline ?? null,
          avatarUrl: li.avatarUrl ?? null,
          status: "connected",
        })
        .onConflictDoUpdate({
          target: socialAccounts.workspaceId,
          set: {
            externalTeamId: li.externalTeamId,
            externalAccountId: li.externalAccountId,
            linkedinUrn: li.linkedinUrn ?? null,
            linkedinSlug: li.linkedinSlug,
            displayName: li.displayName,
            headline: li.headline ?? null,
            avatarUrl: li.avatarUrl ?? null,
            status: "connected",
          },
        });
    }
  }

  if (core) {
    await db
      .insert(brandDna)
      .values({
        workspaceId,
        websiteUrl: core.brand.websiteUrl || null,
        crawlStatus: core.brand.crawlStatus,
        primaryHex: core.brand.primaryHex,
        accentHex: core.brand.secondaryHex ?? core.brand.primaryHex,
        paperHex: core.brand.paperHex ?? "#F7F6F2",
        inkHex: core.brand.inkHex ?? "#121210",
        displayFont: core.brand.extractedDisplayFont ?? "Instrument Serif",
        bodyFont: core.brand.extractedBodyFont ?? "Inter",
        logoSvgR2Key: core.brand.logoSvgR2Key,
        chaptersJson: core.brand.brandDocs,
        crawledPages: core.brand.crawledPages as unknown as Array<
          Record<string, unknown>
        >,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: brandDna.workspaceId,
        set: {
          websiteUrl: core.brand.websiteUrl || null,
          crawlStatus: core.brand.crawlStatus,
          primaryHex: core.brand.primaryHex,
          accentHex: core.brand.secondaryHex ?? core.brand.primaryHex,
          paperHex: core.brand.paperHex ?? "#F7F6F2",
          inkHex: core.brand.inkHex ?? "#121210",
          displayFont: core.brand.extractedDisplayFont ?? "Instrument Serif",
          bodyFont: core.brand.extractedBodyFont ?? "Inter",
          logoSvgR2Key: core.brand.logoSvgR2Key,
          chaptersJson: core.brand.brandDocs,
          crawledPages: core.brand.crawledPages as unknown as Array<
            Record<string, unknown>
          >,
          updatedAt: new Date(),
        },
      });
  }

  const syncedSigs = getWorkspaceSyncedSigs(workspaceId);

  if (snap.posts && snap.posts.length > 0) {
    for (const post of snap.posts) {
      if (!isUuid(post.id)) continue;
      const postSig = computePostSyncSig(post);
      if (syncedSigs.get(`post:${post.id}`) === postSig) continue;
      await db
        .insert(posts)
        .values({
          id: post.id,
          workspaceId,
          sourceKind: post.sourceKind,
          status: post.status,
          bodyText: post.bodyText,
          firstCommentText: post.firstCommentText || null,
          autoFirstComment: post.autoFirstComment,
          brandBlendUsed: post.brandBlendUsed,
          visualStatus: post.visualStatus,
          visualFormat: post.visualFormat,
          plannedDate: post.calendarDateIso ?? null,
          scheduledFor: post.scheduledForIso
            ? new Date(post.scheduledForIso)
            : null,
          publishedAt: post.publishedAtIso
            ? new Date(post.publishedAtIso)
            : null,
          externalPostId: post.externalPostId ?? null,
          externalPostUrl: post.publishedUrl ?? null,
          version: post.version,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: posts.id,
          set: {
            status: post.status,
            bodyText: post.bodyText,
            firstCommentText: post.firstCommentText || null,
            autoFirstComment: post.autoFirstComment,
            brandBlendUsed: post.brandBlendUsed,
            visualStatus: post.visualStatus,
            visualFormat: post.visualFormat,
            plannedDate: post.calendarDateIso ?? null,
            scheduledFor: post.scheduledForIso
              ? new Date(post.scheduledForIso)
              : null,
            publishedAt: post.publishedAtIso
              ? new Date(post.publishedAtIso)
              : null,
            externalPostId: post.externalPostId ?? null,
            externalPostUrl: post.publishedUrl ?? null,
            version: post.version,
            updatedAt: new Date(),
          },
        });
      syncedSigs.set(`post:${post.id}`, postSig);
    }
  }

  if (snap.publicLinks && snap.publicLinks.length > 0) {
    for (const link of snap.publicLinks) {
      const linkSig = `${link.usedAtIso ?? ""}|${link.expiresAtIso}`;
      if (syncedSigs.get(`link:${link.tokenHash}`) === linkSig) continue;
      const targetUuid = isUuid(link.targetId)
        ? link.targetId
        : deterministicUuidFromKey(`target:${link.targetId}`);
      await db
        .insert(publicLinks)
        .values({
          id: isUuid(link.id)
            ? link.id
            : deterministicUuidFromKey(`link:${link.tokenHash}`),
          workspaceId,
          tokenHash: link.tokenHash,
          kind: link.kind,
          targetId: targetUuid,
          expiresAt: new Date(link.expiresAtIso),
          usedAt: link.usedAtIso ? new Date(link.usedAtIso) : null,
        })
        .onConflictDoUpdate({
          target: publicLinks.tokenHash,
          set: {
            usedAt: link.usedAtIso ? new Date(link.usedAtIso) : null,
          },
        });
      syncedSigs.set(`link:${link.tokenHash}`, linkSig);
    }
  }

  if (snap.mcpClients && snap.mcpClients.length > 0) {
    for (const client of snap.mcpClients) {
      if (syncedSigs.get(`mcp_client:${client.clientId}`) === "1") continue;
      await db
        .insert(mcpClients)
        .values({
          id: isUuid(client.id)
            ? client.id
            : deterministicUuidFromKey(`mcp_client:${client.clientId}`),
          clientId: client.clientId,
          clientName: client.clientName,
          redirectUris: client.redirectUris,
          grantTypes: client.grantTypes,
          tokenEndpointAuthMethod: client.tokenEndpointAuthMethod,
        })
        .onConflictDoNothing();
      syncedSigs.set(`mcp_client:${client.clientId}`, "1");
    }
  }

  if (snap.mcpAuthCodes && snap.mcpAuthCodes.length > 0) {
    for (const code of snap.mcpAuthCodes) {
      if (!isUuid(code.userId)) continue;
      const codeSig = `${code.consumedAtIso ?? ""}`;
      if (syncedSigs.get(`mcp_code:${code.codeHash}`) === codeSig) continue;
      await db
        .insert(mcpAuthorizationCodes)
        .values({
          id: isUuid(code.id)
            ? code.id
            : deterministicUuidFromKey(`mcp_code:${code.codeHash}`),
          codeHash: code.codeHash,
          clientId: code.clientId,
          workspaceId,
          userId: code.userId,
          redirectUri: code.redirectUri,
          codeChallenge: code.codeChallenge,
          codeChallengeMethod: code.codeChallengeMethod,
          scopes: code.scopes,
          expiresAt: new Date(code.expiresAtIso),
          consumedAt: code.consumedAtIso ? new Date(code.consumedAtIso) : null,
        })
        .onConflictDoUpdate({
          target: mcpAuthorizationCodes.codeHash,
          set: {
            consumedAt: code.consumedAtIso
              ? new Date(code.consumedAtIso)
              : null,
          },
        });
      syncedSigs.set(`mcp_code:${code.codeHash}`, codeSig);
    }
  }

  if (snap.mcpTokens && snap.mcpTokens.length > 0) {
    for (const tok of snap.mcpTokens) {
      const tokSig = `${tok.lastUsedAtIso ?? ""}|${tok.revokedAtIso ?? ""}`;
      if (syncedSigs.get(`mcp_tok:${tok.accessTokenHash}`) === tokSig) continue;
      await db
        .insert(mcpTokens)
        .values({
          id: isUuid(tok.id)
            ? tok.id
            : deterministicUuidFromKey(`mcp_tok:${tok.accessTokenHash}`),
          workspaceId,
          userId: isUuid(tok.userId) ? tok.userId : ownerUserId,
          clientId: tok.clientId,
          clientName: tok.clientName,
          accessTokenHash: tok.accessTokenHash,
          refreshTokenHash: tok.refreshTokenHash,
          scopes: tok.scopes,
          accessExpiresAt: new Date(tok.accessExpiresAtIso),
          refreshExpiresAt: tok.refreshExpiresAtIso
            ? new Date(tok.refreshExpiresAtIso)
            : null,
          lastUsedAt: tok.lastUsedAtIso ? new Date(tok.lastUsedAtIso) : null,
          revokedAt: tok.revokedAtIso ? new Date(tok.revokedAtIso) : null,
        })
        .onConflictDoUpdate({
          target: mcpTokens.accessTokenHash,
          set: {
            lastUsedAt: tok.lastUsedAtIso ? new Date(tok.lastUsedAtIso) : null,
            revokedAt: tok.revokedAtIso ? new Date(tok.revokedAtIso) : null,
          },
        });
      syncedSigs.set(`mcp_tok:${tok.accessTokenHash}`, tokSig);
    }
  }

  getHydratedAtMap().set(workspaceId, snap.savedAtMs);
  recordSyncedRowSignaturesFromSnapshot(workspaceId, snap);
}

export async function flushPendingPostgresWrites(): Promise<void> {
  if (!isLivePostgresMode()) {
    return;
  }

  const pending = getPendingPromises();

  for (let pass = 0; pass < 3; pass += 1) {
    const dirty = Array.from(getDirtyWorkspaces());
    getDirtyWorkspaces().clear();

    if (g.__btpDirtyGlobal) {
      g.__btpDirtyGlobal = false;
      if (g.__btpPhase6Memory) {
        const db = getDb();
        for (const client of g.__btpPhase6Memory.mcpClientsById.values()) {
          try {
            await db
              .insert(mcpClients)
              .values({
                id: isUuid(client.id)
                  ? client.id
                  : deterministicUuidFromKey(`mcp_client:${client.clientId}`),
                clientId: client.clientId,
                clientName: client.clientName,
                redirectUris: client.redirectUris,
                grantTypes: client.grantTypes,
                tokenEndpointAuthMethod: client.tokenEndpointAuthMethod,
              })
              .onConflictDoNothing();
          } catch (err) {
            logger.warn({ err }, "Failed to persist global MCP OAuth client");
          }
        }
      }
    }

    for (const wsId of dirty) {
      const p = persistSingleWorkspaceToPostgres(wsId).catch((err: unknown) => {
        logger.error(
          { workspaceId: wsId, err },
          "Failed to flush workspace state to Supabase Postgres"
        );
      });
      pending.add(p);
      void p.finally(() => pending.delete(p));
    }

    if (pending.size > 0) {
      await Promise.all(Array.from(pending));
    }

    if (getDirtyWorkspaces().size === 0 && !g.__btpDirtyGlobal) {
      break;
    }
  }
}

export async function hydrateWorkspaceFromPostgres(
  workspaceId: string,
  userHint?: LiveSessionUserHint
): Promise<LiveSessionUserHint | null> {
  if (userHint) {
    getUserMetaMap().set(workspaceId, {
      userId: userHint.userId,
      email: userHint.email,
      fullName: userHint.fullName,
      avatarUrl: userHint.avatarUrl,
    });
  }

  if (!isLivePostgresMode() || !isUuid(workspaceId)) {
    return userHint ?? null;
  }

  const localAt = getHydratedAtMap().get(workspaceId) ?? 0;
  const cachedRow = getWorkspaceRowCache().get(workspaceId);
  if (
    localAt > 0 &&
    cachedRow &&
    Date.now() - cachedRow.checkedAtMs < HYDRATION_BURST_TTL_MS
  ) {
    return buildResolvedUserHintFromMemory(workspaceId, cachedRow, userHint);
  }

  const inFlightMap = getInFlightHydrationsMap();
  const existingFlight = inFlightMap.get(workspaceId);
  if (existingFlight) {
    const shared = await existingFlight;
    return shared ?? userHint ?? null;
  }

  const runHydration = (async (): Promise<LiveSessionUserHint | null> => {
    try {
      const db = getDb();

      // Lightweight scalar PK lookup (~120 bytes) before touching multi-MB JSONB
      const [existingWs] = await db
        .select({
          id: workspaces.id,
          ownerUserId: workspaces.ownerUserId,
          onboardingCompleted: workspaces.onboardingCompleted,
          onboardingStep: workspaces.onboardingStep,
          updatedAt: workspaces.updatedAt,
        })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);

      if (existingWs) {
        const curLocalAt = getHydratedAtMap().get(workspaceId) ?? 0;
        const curCached = getWorkspaceRowCache().get(workspaceId);
        const remoteUpdatedAtMs = existingWs.updatedAt.getTime();

        // Skip downloading workspace_settings JSONB if memory already holds the latest snapshot!
        if (
          curLocalAt > 0 &&
          curCached &&
          remoteUpdatedAtMs <= curCached.remoteUpdatedAtMs
        ) {
          const refreshedMeta = {
            ownerUserId: existingWs.ownerUserId,
            onboardingCompleted: existingWs.onboardingCompleted,
            onboardingStep: existingWs.onboardingStep,
            remoteUpdatedAtMs,
            checkedAtMs: Date.now(),
          };
          getWorkspaceRowCache().set(workspaceId, refreshedMeta);
          return buildResolvedUserHintFromMemory(
            workspaceId,
            refreshedMeta,
            userHint
          );
        }

        const [settingsRow] = await db
          .select()
          .from(workspaceSettings)
          .where(eq(workspaceSettings.workspaceId, workspaceId))
          .limit(1);

        const rawSnap = (
          settingsRow?.visualPrefs as
            | { __btpLiveSnapshot?: LivePersistedWorkspaceSnapshot }
            | undefined
        )?.__btpLiveSnapshot;

        const isDirty = getDirtyWorkspaces().has(workspaceId);
        if (rawSnap && (curLocalAt === 0 || rawSnap.savedAtMs > curLocalAt)) {
          const hadLiveBase64 = Boolean(
            rawSnap.posts?.some(
              (p) => Boolean(p.finalAssetR2Key && p.uploadedMediaDataUrl)
            )
          );
          const wasLegacy =
            !rawSnap.liveCleanV2 || !rawSnap.liveCleanV3 || hadLiveBase64;
          const cleanSnap = sanitizeLegacyDummySnapshot(workspaceId, rawSnap);
          scrubLiveBase64BlobsFromSnapshot(cleanSnap);
          if (isDirty) {
            // Do not overwrite uncommitted in-memory changes (e.g., newly generated posts in flight)
            const existingLocalPosts =
              g.__btpWorkspacePostsStore?.get(workspaceId) ?? [];
            const mergedPosts = mergeWorkspacePosts(
              existingLocalPosts,
              cleanSnap.posts ?? [],
              getDeletedPostIdsMap().get(workspaceId)
            );
            if (!g.__btpWorkspacePostsStore) {
              g.__btpWorkspacePostsStore = new Map();
            }
            g.__btpWorkspacePostsStore.set(workspaceId, mergedPosts);
            getHydratedAtMap().set(
              workspaceId,
              Math.max(curLocalAt, cleanSnap.savedAtMs)
            );
            recordSyncedRowSignaturesFromSnapshot(workspaceId, cleanSnap);
          } else {
            applySnapshotToMemory(workspaceId, cleanSnap);
            if (wasLegacy) {
              scheduleWorkspacePostgresSync(workspaceId);
            }
          }
        }

        getWorkspaceRowCache().set(workspaceId, {
          ownerUserId: existingWs.ownerUserId,
          onboardingCompleted: existingWs.onboardingCompleted,
          onboardingStep: existingWs.onboardingStep,
          remoteUpdatedAtMs,
          checkedAtMs: Date.now(),
        });

        const resolvedName =
          rawSnap?.onboarding?.linkedinAccount?.displayName ??
          rawSnap?.core?.brain.displayName ??
          rawSnap?.userFullName ??
          userHint?.fullName ??
          "Founder";

        return {
          userId: existingWs.ownerUserId,
          email: rawSnap?.userEmail ?? userHint?.email ?? "",
          fullName: resolvedName,
          avatarUrl: rawSnap?.userAvatarUrl ?? userHint?.avatarUrl,
          workspaceId: existingWs.id,
          onboardingCompleted: existingWs.onboardingCompleted,
          onboardingStep: existingWs.onboardingStep,
        };
      }

    if (!userHint) {
      return null;
    }

    // Provision a clean, non-demo workspace for this real user in Postgres
    const cleanFullName =
      userHint.fullName && userHint.fullName !== "Arjun Mehta"
        ? userHint.fullName
        : deriveDisplayNameFromEmail(userHint.email);

    const freshOnboarding: OnboardingWorkspaceState = {
      workspaceId,
      ownerUserId: userHint.userId,
      fullName: cleanFullName,
      onboardingStep: 1,
      onboardingCompleted: false,
      icpRole: "founder",
      customRoleLabel: "",
      hasCompanyBrand: true,
      websiteUrl: "",
      primaryHex: "#134E8E",
      extractedOfferSummary: "",
      crawledPagesCount: 0,
      selectedGoals: [
        "Signups & users for my product",
        "Inbound customers in my DMs",
      ],
      selectedVibes: ["Blunt & No-BS", "Contrarian Challenger"],
      selectedPeeves: [
        "✕ AI words (“Delve”, “Thrilled”, “Tapestry”)",
        "✕ Emojis on every line",
        "✕ Fake humble-brags",
      ],
      spokenAnswer1: "",
      spokenAnswer2: "",
      roleVibeOverride: "",
      voiceTakeOverride: "",
      visualTheme: "Bold Brand Color",
      selectedVoiceId: "own",
      linkedinAccount: null,
      analyzedPostsCount: 0,
      linkedinScanStatus: "idle",
      siteCrawlStatus: "idle",
      starterPostsStatus: "idle",
      clonedStyles: [],
      starterPosts: [],
      version: 1,
    };

    const freshBilling: WorkspaceBillingState = {
      workspaceId,
      plan: "free",
      subscriptionStatus: "none",
      currentPeriodEndIso: null,
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      monthlyVisualsLimit: PLAN_QUOTAS.free.monthlyVisualsLimit,
      monthlyCallMinutesLimit: PLAN_QUOTAS.free.monthlyCallMinutesLimit,
      bonusVisuals: 0,
      bonusCallMinutes: 0,
      baselineVisualsUsed: 0,
      baselineCallSecondsUsed: 0,
      updatedAtIso: new Date().toISOString(),
    };

    if (!g.__btpOnboardingStore) g.__btpOnboardingStore = new Map();
    g.__btpOnboardingStore.set(workspaceId, freshOnboarding);

    if (!g.__btpWorkspacePostsStore) g.__btpWorkspacePostsStore = new Map();
    g.__btpWorkspacePostsStore.set(workspaceId, []);

    if (!g.__btpPhase6Memory) {
      g.__btpPhase6Memory = {
        billingByWorkspace: new Map(),
        usageLedgerByIdempotency: new Map(),
        auditLogs: [],
        mcpClientsById: new Map(),
        mcpAuthCodesByHash: new Map(),
        mcpTokensById: new Map(),
        mcpTokenIdByAccessHash: new Map(),
        mcpTokenIdByRefreshHash: new Map(),
        inspirationByWorkspace: new Map(),
      };
    }
    g.__btpPhase6Memory.billingByWorkspace.set(workspaceId, freshBilling);

    bootstrapFakeWorkspace({
      workspaceId,
      ownerUserId: userHint.userId,
      fullName: cleanFullName,
    });

    await persistSingleWorkspaceToPostgres(workspaceId);

      return {
        ...userHint,
        fullName: cleanFullName,
        onboardingCompleted: false,
        onboardingStep: 1,
      };
    } catch (err) {
      logger.error(
        { workspaceId, err },
        "Failed to hydrate workspace from Supabase Postgres"
      );
      return userHint ?? null;
    }
  })();

  inFlightMap.set(workspaceId, runHydration);
  try {
    return await runHydration;
  } finally {
    inFlightMap.delete(workspaceId);
  }
}

export async function hydrateWorkspaceForBundleWebhookFromPostgres(input: {
  workspaceId?: string;
  postId?: string;
  externalPostId?: string;
}): Promise<void> {
  if (!isLivePostgresMode()) {
    return;
  }
  if (isUuid(input.workspaceId)) {
    await hydrateWorkspaceFromPostgres(input.workspaceId);
    return;
  }
  try {
    const db = getDb();
    if (input.externalPostId && input.externalPostId.trim().length > 0) {
      const [byExt] = await db
        .select({ workspaceId: posts.workspaceId })
        .from(posts)
        .where(eq(posts.externalPostId, input.externalPostId.trim()))
        .limit(1);
      if (byExt?.workspaceId) {
        await hydrateWorkspaceFromPostgres(byExt.workspaceId);
        return;
      }
    }
    if (isUuid(input.postId)) {
      const [byId] = await db
        .select({ workspaceId: posts.workspaceId })
        .from(posts)
        .where(eq(posts.id, input.postId))
        .limit(1);
      if (byId?.workspaceId) {
        await hydrateWorkspaceFromPostgres(byId.workspaceId);
      }
    }
  } catch (err) {
    logger.warn({ err }, "Targeted bundle.social webhook workspace lookup failed");
  }
}

export async function hydrateAllWorkspacesFromPostgres(): Promise<number> {
  if (!isLivePostgresMode()) {
    return 0;
  }

  try {
    const db = getDb();
    const rows = await db.select({ id: workspaces.id }).from(workspaces);
    for (const row of rows) {
      await hydrateWorkspaceFromPostgres(row.id);
    }
    return rows.length;
  } catch (err) {
    logger.warn({ err }, "Failed to hydrate all workspaces for cron execution");
    return 0;
  }
}

export async function hydrateByPublicTokenOrMcpFromPostgres(input: {
  rawPublicToken?: string;
  rawMcpBearerToken?: string;
  rawMcpRefreshToken?: string;
  rawMcpAnyToken?: string;
  mcpClientId?: string;
  rawMcpAuthCode?: string;
}): Promise<void> {
  if (!isLivePostgresMode()) {
    return;
  }

  const ensurePhase6Mem = () => {
    if (!g.__btpPhase6Memory) {
      g.__btpPhase6Memory = {
        billingByWorkspace: new Map(),
        usageLedgerByIdempotency: new Map(),
        auditLogs: [],
        mcpClientsById: new Map(),
        mcpAuthCodesByHash: new Map(),
        mcpTokensById: new Map(),
        mcpTokenIdByAccessHash: new Map(),
        mcpTokenIdByRefreshHash: new Map(),
        inspirationByWorkspace: new Map(),
      };
    }
    return g.__btpPhase6Memory;
  };

  const syncTokenRowIntoMemory = async (
    tokRow: typeof mcpTokens.$inferSelect
  ) => {
    await hydrateWorkspaceFromPostgres(tokRow.workspaceId);
    const p6 = ensurePhase6Mem();
    const existing = p6.mcpTokensById.get(tokRow.id);
    const record: McpTokenRecord = {
      id: tokRow.id,
      workspaceId: tokRow.workspaceId,
      userId: tokRow.userId ?? tokRow.workspaceId,
      clientId: tokRow.clientId,
      clientName: tokRow.clientName,
      accessTokenHash: tokRow.accessTokenHash,
      refreshTokenHash: tokRow.refreshTokenHash,
      scopes: tokRow.scopes as McpScope[],
      accessExpiresAtIso: tokRow.accessExpiresAt.toISOString(),
      refreshExpiresAtIso: tokRow.refreshExpiresAt
        ? tokRow.refreshExpiresAt.toISOString()
        : null,
      lastUsedAtIso:
        existing?.lastUsedAtIso ??
        (tokRow.lastUsedAt ? tokRow.lastUsedAt.toISOString() : null),
      revokedAtIso:
        existing?.revokedAtIso ??
        (tokRow.revokedAt ? tokRow.revokedAt.toISOString() : null),
      createdAtIso: tokRow.createdAt.toISOString(),
    };
    p6.mcpTokensById.set(record.id, record);
    p6.mcpTokenIdByAccessHash.set(record.accessTokenHash, record.id);
    if (record.refreshTokenHash) {
      p6.mcpTokenIdByRefreshHash.set(record.refreshTokenHash, record.id);
    }
  };

  try {
    const db = getDb();

    if (input.mcpClientId) {
      const [clientRow] = await db
        .select()
        .from(mcpClients)
        .where(eq(mcpClients.clientId, input.mcpClientId))
        .limit(1);
      if (clientRow) {
        const p6 = ensurePhase6Mem();
        p6.mcpClientsById.set(clientRow.clientId, {
          id: clientRow.id,
          clientId: clientRow.clientId,
          clientName: clientRow.clientName,
          redirectUris: clientRow.redirectUris,
          grantTypes: clientRow.grantTypes as Array<
            "authorization_code" | "refresh_token"
          >,
          tokenEndpointAuthMethod: clientRow.tokenEndpointAuthMethod as
            | "none"
            | "client_secret_post",
          createdAtIso: clientRow.createdAt.toISOString(),
        });
      }
    }

    if (input.rawPublicToken) {
      const tokenHash = createHash("sha256")
        .update(input.rawPublicToken.trim())
        .digest("hex");
      const [linkRow] = await db
        .select()
        .from(publicLinks)
        .where(eq(publicLinks.tokenHash, tokenHash))
        .limit(1);
      if (linkRow) {
        await hydrateWorkspaceFromPostgres(linkRow.workspaceId);
      }
    }

    if (input.rawMcpBearerToken) {
      const accessHash = createHash("sha256")
        .update(input.rawMcpBearerToken.trim())
        .digest("hex");
      const [tokRow] = await db
        .select()
        .from(mcpTokens)
        .where(eq(mcpTokens.accessTokenHash, accessHash))
        .limit(1);
      if (tokRow) {
        await syncTokenRowIntoMemory(tokRow);
      }
    }

    if (input.rawMcpRefreshToken) {
      const refreshHash = createHash("sha256")
        .update(input.rawMcpRefreshToken.trim())
        .digest("hex");
      const [tokRow] = await db
        .select()
        .from(mcpTokens)
        .where(eq(mcpTokens.refreshTokenHash, refreshHash))
        .limit(1);
      if (tokRow) {
        await syncTokenRowIntoMemory(tokRow);
      }
    }

    if (input.rawMcpAnyToken) {
      const anyHash = createHash("sha256")
        .update(input.rawMcpAnyToken.trim())
        .digest("hex");
      const [tokRow] = await db
        .select()
        .from(mcpTokens)
        .where(
          or(
            eq(mcpTokens.accessTokenHash, anyHash),
            eq(mcpTokens.refreshTokenHash, anyHash)
          )
        )
        .limit(1);
      if (tokRow) {
        await syncTokenRowIntoMemory(tokRow);
      }
    }

    if (input.rawMcpAuthCode) {
      const codeHash = createHash("sha256")
        .update(input.rawMcpAuthCode.trim())
        .digest("hex");
      const [codeRow] = await db
        .select()
        .from(mcpAuthorizationCodes)
        .where(eq(mcpAuthorizationCodes.codeHash, codeHash))
        .limit(1);
      if (codeRow) {
        await hydrateWorkspaceFromPostgres(codeRow.workspaceId);
        const p6 = ensurePhase6Mem();
        const existingCode = p6.mcpAuthCodesByHash.get(codeRow.codeHash);
        const clientLabel =
          p6.mcpClientsById.get(codeRow.clientId)?.clientName ??
          `MCP Client (${codeRow.clientId.slice(0, 18)})`;
        p6.mcpAuthCodesByHash.set(codeRow.codeHash, {
          id: codeRow.id,
          codeHash: codeRow.codeHash,
          clientId: codeRow.clientId,
          clientName: existingCode?.clientName ?? clientLabel,
          workspaceId: codeRow.workspaceId,
          userId: codeRow.userId,
          redirectUri: codeRow.redirectUri,
          codeChallenge: codeRow.codeChallenge,
          codeChallengeMethod: "S256",
          scopes: codeRow.scopes as McpScope[],
          expiresAtIso: codeRow.expiresAt.toISOString(),
          consumedAtIso:
            existingCode?.consumedAtIso ??
            (codeRow.consumedAt ? codeRow.consumedAt.toISOString() : null),
          createdAtIso: codeRow.createdAt.toISOString(),
        });
      }
    }
  } catch (err) {
    logger.warn({ err }, "Token lookup hydration from Postgres failed");
  }
}

export function getWorkspaceOwnerEmail(workspaceId: string): string | null {
  const fromUserMeta = getUserMetaMap().get(workspaceId)?.email?.trim();
  if (
    fromUserMeta &&
    fromUserMeta.includes("@") &&
    !fromUserMeta.endsWith("@brandtopost.local")
  ) {
    return fromUserMeta;
  }

  const fromTeamMember = g.__btpVoiceTeamStore
    ?.get(workspaceId)
    ?.teamMembers[0]?.email?.trim();
  if (
    fromTeamMember &&
    fromTeamMember.includes("@") &&
    !fromTeamMember.endsWith("@brandtopost.local")
  ) {
    return fromTeamMember;
  }

  return null;
}

function purgeWorkspaceFromMemory(workspaceId: string): void {
  getDirtyWorkspaces().delete(workspaceId);
  getHydratedAtMap().delete(workspaceId);
  getDeletedPostIdsMap().delete(workspaceId);
  getUserMetaMap().delete(workspaceId);
  deleteFakeWorkspace(workspaceId);

  g.__btpOnboardingStore?.delete(workspaceId);
  g.__btpWorkspaceCoreStore?.delete(workspaceId);
  g.__btpWorkspacePostsStore?.delete(workspaceId);
  g.__btpWorkspaceAnalyticsStore?.delete(workspaceId);
  g.__btpVoiceTeamStore?.delete(workspaceId);

  if (g.__btpPublicLinksByHash) {
    for (const [hash, rec] of g.__btpPublicLinksByHash.entries()) {
      if (rec.workspaceId === workspaceId) {
        g.__btpPublicLinksByHash.delete(hash);
      }
    }
  }

  if (g.__btpPhase6Memory) {
    const p6 = g.__btpPhase6Memory;
    p6.billingByWorkspace.delete(workspaceId);
    p6.inspirationByWorkspace.delete(workspaceId);

    for (const [key, row] of p6.usageLedgerByIdempotency.entries()) {
      if (row.workspaceId === workspaceId) {
        p6.usageLedgerByIdempotency.delete(key);
      }
    }

    p6.auditLogs = p6.auditLogs.filter(
      (row) => row.workspaceId !== workspaceId
    );

    for (const [hash, code] of p6.mcpAuthCodesByHash.entries()) {
      if (code.workspaceId === workspaceId) {
        p6.mcpAuthCodesByHash.delete(hash);
      }
    }

    for (const [tokenId, tok] of p6.mcpTokensById.entries()) {
      if (tok.workspaceId === workspaceId) {
        p6.mcpTokenIdByAccessHash.delete(tok.accessTokenHash);
        if (tok.refreshTokenHash) {
          p6.mcpTokenIdByRefreshHash.delete(tok.refreshTokenHash);
        }
        p6.mcpTokensById.delete(tokenId);
      }
    }
  }
}

export async function deleteWorkspaceAndAccount(input: {
  workspaceId: string;
  userId: string;
  email?: string;
}): Promise<{
  deletedWorkspaceIds: string[];
  stripeSubscriptionId: string | null;
}> {
  const { workspaceId, userId } = input;
  const cleanEmail = input.email?.trim().toLowerCase() ?? "";

  // Wait for any already-running flush to settle before deleting rows so
  // an in-flight upsert cannot recreate the deleted workspace.
  const pending = getPendingPromises();
  if (pending.size > 0) {
    await Promise.allSettled(Array.from(pending));
  }

  let stripeSubscriptionId =
    g.__btpPhase6Memory?.billingByWorkspace.get(workspaceId)
      ?.stripeSubscriptionId ?? null;

  const workspaceIdsToPurge = new Set<string>([workspaceId]);

  if (isLivePostgresMode()) {
    const db = getDb();

    const wsConditions = [];
    if (isUuid(workspaceId)) {
      wsConditions.push(eq(workspaces.id, workspaceId));
    }
    if (isUuid(userId)) {
      wsConditions.push(eq(workspaces.ownerUserId, userId));
    }

    const userIdsToDelete = new Set<string>();
    if (isUuid(userId)) {
      userIdsToDelete.add(userId);
    }

    if (wsConditions.length > 0) {
      const matchedWorkspaces = await db
        .select({
          id: workspaces.id,
          ownerUserId: workspaces.ownerUserId,
        })
        .from(workspaces)
        .where(
          wsConditions.length === 1
            ? wsConditions[0]!
            : or(...wsConditions)
        );

      for (const row of matchedWorkspaces) {
        workspaceIdsToPurge.add(row.id);
        if (isUuid(row.ownerUserId)) {
          userIdsToDelete.add(row.ownerUserId);
        }
      }

      if (!stripeSubscriptionId && matchedWorkspaces.length > 0) {
        for (const row of matchedWorkspaces) {
          const [settingsRow] = await db
            .select({ stripeSubscriptionId: workspaceSettings.stripeSubscriptionId })
            .from(workspaceSettings)
            .where(eq(workspaceSettings.workspaceId, row.id))
            .limit(1);
          if (settingsRow?.stripeSubscriptionId) {
            stripeSubscriptionId = settingsRow.stripeSubscriptionId;
            break;
          }
        }
      }

      // Delete workspaces first (all child tables cascade on workspace_id).
      for (const wsId of workspaceIdsToPurge) {
        if (isUuid(wsId)) {
          await db.delete(workspaces).where(eq(workspaces.id, wsId));
        }
      }
    }

    // Delete the user record(s) once owning workspaces are removed.
    const userConditions = [];
    for (const uid of userIdsToDelete) {
      userConditions.push(eq(users.id, uid));
    }
    if (cleanEmail) {
      userConditions.push(eq(users.email, cleanEmail));
    }
    if (userConditions.length > 0) {
      await db
        .delete(users)
        .where(
          userConditions.length === 1
            ? userConditions[0]!
            : or(...userConditions)
        );
    }
  }

  for (const wsId of workspaceIdsToPurge) {
    purgeWorkspaceFromMemory(wsId);
  }

  return {
    deletedWorkspaceIds: Array.from(workspaceIdsToPurge),
    stripeSubscriptionId,
  };
}

// Automatically flush dirty Postgres writes at the end of every async withCorrelationContext block
registerCorrelationExitHook(flushPendingPostgresWrites);

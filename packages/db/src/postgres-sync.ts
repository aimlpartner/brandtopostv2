import { createHash } from "node:crypto";
import { getEnv, PLAN_QUOTAS } from "@brandtopost/config";
import {
  createLogger,
  registerCorrelationExitHook,
} from "@brandtopost/observability";
import { eq } from "drizzle-orm";
import type { WorkspaceAnalyticsState } from "./analytics-store";
import { bootstrapFakeWorkspace, getDb } from "./client";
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
import type { WorkspaceCoreState } from "./workspace-store";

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

interface LivePersistedWorkspaceSnapshot {
  savedAtMs: number;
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
  __btpDirtyGlobal?: boolean;
  __btpPendingFlushPromises?: Set<Promise<void>>;
  __btpUserEmailByWorkspace?: Map<
    string,
    { userId: string; email: string; fullName: string; avatarUrl?: string }
  >;
}

const g = globalThis as unknown as GlobalStorePointers;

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
  const snap = buildSnapshotFromMemory(workspaceId);
  const ob = snap.onboarding;
  const core = snap.core;
  const billing = snap.billing;
  const userMeta = getUserMetaMap().get(workspaceId);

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
    ob?.linkedinAccount?.displayName ??
    core?.brain.displayName ??
    ob?.fullName ??
    userMeta?.fullName ??
    deriveDisplayNameFromEmail(ownerEmail);
  const avatarUrl =
    ob?.linkedinAccount?.avatarUrl ??
    core?.brain.avatarUrl ??
    userMeta?.avatarUrl ??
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
  const onboardingCompleted = ob?.onboardingCompleted ?? false;
  const icpRole = ob?.icpRole ?? "founder";
  const hasCompanyBrand =
    ob?.hasCompanyBrand ?? core?.brand.companyBrandEnabled ?? false;
  const companyBrandEnabled =
    core?.brand.companyBrandEnabled ?? hasCompanyBrand;
  const timezone = core?.timezone ?? "America/New_York";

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
      updatedAt: new Date(),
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
        updatedAt: new Date(),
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
        stripeCustomerId: billing?.stripeCustomerId ?? null,
        stripeSubscriptionId: billing?.stripeSubscriptionId ?? null,
      },
    });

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
        accentHex: core.brand.primaryHex,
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
          accentHex: core.brand.primaryHex,
          logoSvgR2Key: core.brand.logoSvgR2Key,
          chaptersJson: core.brand.brandDocs,
          crawledPages: core.brand.crawledPages as unknown as Array<
            Record<string, unknown>
          >,
          updatedAt: new Date(),
        },
      });
  }

  if (snap.posts && snap.posts.length > 0) {
    for (const post of snap.posts) {
      if (!isUuid(post.id)) continue;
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
    }
  }

  if (snap.publicLinks && snap.publicLinks.length > 0) {
    for (const link of snap.publicLinks) {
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
    }
  }

  if (snap.mcpClients && snap.mcpClients.length > 0) {
    for (const client of snap.mcpClients) {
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
    }
  }

  if (snap.mcpAuthCodes && snap.mcpAuthCodes.length > 0) {
    for (const code of snap.mcpAuthCodes) {
      if (!isUuid(code.userId)) continue;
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
    }
  }

  if (snap.mcpTokens && snap.mcpTokens.length > 0) {
    for (const tok of snap.mcpTokens) {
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
    }
  }

  getHydratedAtMap().set(workspaceId, snap.savedAtMs);
}

export async function flushPendingPostgresWrites(): Promise<void> {
  if (!isLivePostgresMode()) {
    return;
  }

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

  const pending = getPendingPromises();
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

  try {
    const db = getDb();

    // First look up if user already owns a canonical workspace by email/userId
    const [existingWs] = await db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);

    if (existingWs) {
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

      const localAt = getHydratedAtMap().get(workspaceId) ?? 0;
      if (rawSnap && rawSnap.savedAtMs >= localAt) {
        applySnapshotToMemory(workspaceId, rawSnap);
      }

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
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      monthlyVisualsLimit: PLAN_QUOTAS.free.monthlyVisualsLimit,
      monthlyCallMinutesLimit: PLAN_QUOTAS.free.monthlyCallMinutesLimit,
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
  mcpClientId?: string;
  rawMcpAuthCode?: string;
}): Promise<void> {
  if (!isLivePostgresMode()) {
    return;
  }

  try {
    const db = getDb();

    if (input.mcpClientId) {
      const [clientRow] = await db
        .select()
        .from(mcpClients)
        .where(eq(mcpClients.clientId, input.mcpClientId))
        .limit(1);
      if (clientRow) {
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
        g.__btpPhase6Memory.mcpClientsById.set(clientRow.clientId, {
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
        await hydrateWorkspaceFromPostgres(tokRow.workspaceId);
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
      }
    }
  } catch (err) {
    logger.warn({ err }, "Token lookup hydration from Postgres failed");
  }
}

// Automatically flush dirty Postgres writes at the end of every async withCorrelationContext block
registerCorrelationExitHook(flushPendingPostgresWrites);

import { createHash, randomBytes, randomUUID } from "node:crypto";
import { PLAN_QUOTAS } from "@brandtopost/config";
import type {
  McpScope,
  PlanTier,
  SubscriptionStatus,
  UsageMetric,
} from "@brandtopost/contracts";
import {
  queueSqlAuditLogInsert,
  queueSqlUsageLedgerInsert,
} from "./admin-store";
import { hashSecretToken } from "./voice-team-store";
import { REAL_ICP_INSPIRATION_POSTS } from "./icp-inspiration-seed";
import {
  getExistingWorkspaceCoreState,
  updateWorkspaceCoreState,
} from "./workspace-store";
import {
  isLivePostgresMode,
  scheduleGlobalArtifactsPostgresSync,
  scheduleWorkspacePostgresSync,
} from "./postgres-sync";

// ============================================================================
// 1. USAGE LEDGER, STRIPE BILLING & AUDIT LOG STORE
// ============================================================================

export interface UsageLedgerRecord {
  id: string;
  workspaceId: string;
  periodMonth: string; // YYYY-MM
  metric: UsageMetric;
  quantity: number;
  idempotencyKey: string;
  createdAtIso: string;
}

export interface AuditLogRecord {
  id: string;
  workspaceId: string | null;
  actor: string;
  entityType: string;
  entityId: string;
  fromState: string | null;
  toState: string;
  correlationId: string;
  createdAtIso: string;
}

export interface WorkspaceBillingState {
  workspaceId: string;
  plan: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
  currentPeriodEndIso?: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  monthlyVisualsLimit: number;
  monthlyCallMinutesLimit: number;
  bonusVisuals?: number;
  bonusCallMinutes?: number;
  baselineVisualsUsed: number;
  baselineCallSecondsUsed: number;
  updatedAtIso: string;
}

interface Phase6GlobalMemory {
  billingByWorkspace: Map<string, WorkspaceBillingState>;
  usageLedgerByIdempotency: Map<string, UsageLedgerRecord>;
  auditLogs: AuditLogRecord[];
  mcpClientsById: Map<string, McpRegisteredClientRecord>;
  mcpAuthCodesByHash: Map<string, McpAuthorizationCodeRecord>;
  mcpTokensById: Map<string, McpTokenRecord>;
  mcpTokenIdByAccessHash: Map<string, string>;
  mcpTokenIdByRefreshHash: Map<string, string>;
  inspirationByWorkspace: Map<string, WorkspaceInspirationState>;
}

const globalPhase6 = globalThis as unknown as {
  __btpPhase6Memory?: Phase6GlobalMemory;
};

function getPhase6Memory(): Phase6GlobalMemory {
  if (!globalPhase6.__btpPhase6Memory) {
    globalPhase6.__btpPhase6Memory = {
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
  return globalPhase6.__btpPhase6Memory;
}

export function formatUsagePeriodMonth(utcDate: Date = new Date()): string {
  const y = utcDate.getUTCFullYear();
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

export function getOrCreateWorkspaceBillingState(
  workspaceId: string
): WorkspaceBillingState {
  const mem = getPhase6Memory();
  const existing = mem.billingByWorkspace.get(workspaceId);
  if (existing) {
    return structuredClone(existing);
  }

  const liveMode = isLivePostgresMode();
  const created: WorkspaceBillingState = {
    workspaceId,
    plan: liveMode ? "free" : "pro",
    subscriptionStatus: liveMode ? "none" : "active",
    currentPeriodEndIso: null,
    stripeCustomerId: liveMode ? null : `cus_demo_${workspaceId.slice(0, 8)}`,
    stripeSubscriptionId: liveMode
      ? null
      : `sub_demo_${workspaceId.slice(0, 8)}`,
    monthlyVisualsLimit: liveMode
      ? PLAN_QUOTAS.free.monthlyVisualsLimit
      : PLAN_QUOTAS.pro.monthlyVisualsLimit,
    monthlyCallMinutesLimit: liveMode
      ? PLAN_QUOTAS.free.monthlyCallMinutesLimit
      : PLAN_QUOTAS.pro.monthlyCallMinutesLimit,
    bonusVisuals: 0,
    bonusCallMinutes: 0,
    baselineVisualsUsed: liveMode ? 0 : 14,
    baselineCallSecondsUsed: liveMode ? 0 : 18 * 60,
    updatedAtIso: new Date().toISOString(),
  };
  mem.billingByWorkspace.set(workspaceId, created);
  return structuredClone(created);
}

export function updateWorkspaceBillingState(
  workspaceId: string,
  mutator: (draft: WorkspaceBillingState) => void
): WorkspaceBillingState {
  const mem = getPhase6Memory();
  const current = getOrCreateWorkspaceBillingState(workspaceId);
  const next = structuredClone(current);
  mutator(next);
  next.updatedAtIso = new Date().toISOString();
  mem.billingByWorkspace.set(workspaceId, next);
  scheduleWorkspacePostgresSync(workspaceId);

  if (getExistingWorkspaceCoreState(workspaceId)) {
    const usage = getWorkspaceMonthlyUsageSummary(workspaceId);
    updateWorkspaceCoreState(workspaceId, (ws) => {
      ws.plan = next.plan;
      ws.visualsLimit = usage.visualsLimit;
      ws.visualsUsed = usage.visualsUsed;
    });
  }

  return structuredClone(next);
}

export function recordUsageLedgerEntry(input: {
  workspaceId: string;
  metric: UsageMetric;
  quantity: number;
  idempotencyKey: string;
  nowUtc?: Date;
}): { entry: UsageLedgerRecord; deduplicated: boolean } {
  const mem = getPhase6Memory();
  const existing = mem.usageLedgerByIdempotency.get(input.idempotencyKey);
  if (existing) {
    return { entry: structuredClone(existing), deduplicated: true };
  }

  const now = input.nowUtc ?? new Date();
  const entry: UsageLedgerRecord = {
    id: randomUUID(),
    workspaceId: input.workspaceId,
    periodMonth: formatUsagePeriodMonth(now),
    metric: input.metric,
    quantity: Math.max(0, Math.round(input.quantity)),
    idempotencyKey: input.idempotencyKey,
    createdAtIso: now.toISOString(),
  };
  mem.usageLedgerByIdempotency.set(input.idempotencyKey, entry);
  queueSqlUsageLedgerInsert(entry);
  scheduleWorkspacePostgresSync(input.workspaceId);

  if (getExistingWorkspaceCoreState(input.workspaceId)) {
    const summary = getWorkspaceMonthlyUsageSummary(input.workspaceId, now);
    updateWorkspaceCoreState(input.workspaceId, (ws) => {
      ws.visualsUsed = summary.visualsUsed;
      ws.visualsLimit = summary.visualsLimit;
    });
  }

  return { entry: structuredClone(entry), deduplicated: false };
}

export interface WorkspaceMonthlyUsageSummary {
  periodMonth: string;
  plan: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  currentPeriodEndIso: string | null;
  visualsUsed: number;
  visualsLimit: number;
  baseVisualsLimit: number;
  bonusVisuals: number;
  callSecondsUsed: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
  baseCallMinutesLimit: number;
  bonusCallMinutes: number;
  postsPublished: number;
}

export function getWorkspaceMonthlyUsageSummary(
  workspaceId: string,
  nowUtc: Date = new Date()
): WorkspaceMonthlyUsageSummary {
  const mem = getPhase6Memory();
  const billing = getOrCreateWorkspaceBillingState(workspaceId);
  const periodMonth = formatUsagePeriodMonth(nowUtc);

  let ledgerVisuals = 0;
  let ledgerCallSeconds = 0;
  let ledgerPublished = 0;

  for (const row of mem.usageLedgerByIdempotency.values()) {
    if (row.workspaceId !== workspaceId || row.periodMonth !== periodMonth) {
      continue;
    }
    if (row.metric === "visual_generated") {
      ledgerVisuals += row.quantity;
    } else if (row.metric === "call_seconds") {
      ledgerCallSeconds += row.quantity;
    } else if (row.metric === "post_published") {
      ledgerPublished += row.quantity;
    }
  }

  const visualsUsed = billing.baselineVisualsUsed + ledgerVisuals;
  const callSecondsUsed = billing.baselineCallSecondsUsed + ledgerCallSeconds;
  const bonusVisuals = Math.max(0, billing.bonusVisuals ?? 0);
  const bonusCallMinutes = Math.max(0, billing.bonusCallMinutes ?? 0);

  return {
    periodMonth,
    plan: billing.plan,
    subscriptionStatus: billing.subscriptionStatus ?? "none",
    currentPeriodEndIso: billing.currentPeriodEndIso ?? null,
    visualsUsed,
    visualsLimit: billing.monthlyVisualsLimit + bonusVisuals,
    baseVisualsLimit: billing.monthlyVisualsLimit,
    bonusVisuals,
    callSecondsUsed,
    callMinutesUsed: Math.ceil(callSecondsUsed / 60),
    callMinutesLimit: billing.monthlyCallMinutesLimit + bonusCallMinutes,
    baseCallMinutesLimit: billing.monthlyCallMinutesLimit,
    bonusCallMinutes,
    postsPublished: ledgerPublished,
  };
}

export function appendAuditLogEntry(input: {
  workspaceId: string | null;
  actor: string;
  entityType: string;
  entityId: string;
  fromState: string | null;
  toState: string;
  correlationId: string;
}): AuditLogRecord {
  const mem = getPhase6Memory();
  const record: AuditLogRecord = {
    id: randomUUID(),
    workspaceId: input.workspaceId,
    actor: input.actor,
    entityType: input.entityType,
    entityId: input.entityId,
    fromState: input.fromState,
    toState: input.toState,
    correlationId: input.correlationId,
    createdAtIso: new Date().toISOString(),
  };
  mem.auditLogs.unshift(record);
  queueSqlAuditLogInsert(record);
  return structuredClone(record);
}

export function listWorkspaceAuditLogs(
  workspaceId: string,
  limit = 25
): AuditLogRecord[] {
  const mem = getPhase6Memory();
  return mem.auditLogs
    .filter((a) => a.workspaceId === workspaceId)
    .slice(0, limit)
    .map((a) => structuredClone(a));
}

// ============================================================================
// 2. REMOTE MCP OAUTH 2.1 PKCE (S256) & TOKEN STORE
// ============================================================================

export interface McpRegisteredClientRecord {
  id: string;
  clientId: string;
  clientName: string;
  redirectUris: string[];
  grantTypes: Array<"authorization_code" | "refresh_token">;
  tokenEndpointAuthMethod: "none" | "client_secret_post";
  createdAtIso: string;
}

export interface McpAuthorizationCodeRecord {
  id: string;
  codeHash: string;
  clientId: string;
  clientName: string;
  workspaceId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  scopes: McpScope[];
  expiresAtIso: string;
  consumedAtIso: string | null;
  createdAtIso: string;
}

export interface McpTokenRecord {
  id: string;
  workspaceId: string;
  userId: string;
  clientId: string;
  clientName: string;
  accessTokenHash: string;
  refreshTokenHash: string | null;
  scopes: McpScope[];
  accessExpiresAtIso: string;
  refreshExpiresAtIso: string | null;
  lastUsedAtIso: string | null;
  revokedAtIso: string | null;
  createdAtIso: string;
}

export interface McpConnectionSummary {
  id: string;
  clientId: string;
  clientName: string;
  scopes: McpScope[];
  createdAtIso: string;
  lastUsedAtIso: string | null;
}

export const PERSONAL_MCP_TOKEN_TTL_SEC = 365 * 86_400;

export function computePkceS256Challenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

export function registerMcpOAuthClient(input: {
  clientName: string;
  redirectUris: string[];
  grantTypes?: Array<"authorization_code" | "refresh_token">;
  tokenEndpointAuthMethod?: "none" | "client_secret_post";
}): McpRegisteredClientRecord {
  const mem = getPhase6Memory();
  const clientId = `btp_mcp_${randomBytes(12).toString("hex")}`;
  const created: McpRegisteredClientRecord = {
    id: randomUUID(),
    clientId,
    clientName: input.clientName.trim() || "AI Assistant MCP Client",
    redirectUris: [...input.redirectUris],
    grantTypes: input.grantTypes ?? ["authorization_code", "refresh_token"],
    tokenEndpointAuthMethod: input.tokenEndpointAuthMethod ?? "none",
    createdAtIso: new Date().toISOString(),
  };
  mem.mcpClientsById.set(clientId, created);
  scheduleGlobalArtifactsPostgresSync();
  return structuredClone(created);
}

export function findMcpOAuthClient(
  clientId: string
): McpRegisteredClientRecord | null {
  const mem = getPhase6Memory();
  const found = mem.mcpClientsById.get(clientId);
  return found ? structuredClone(found) : null;
}

/**
 * Ensures an `mcp_clients` record exists for implicit/unregistered public OAuth
 * clients so `mcp_authorization_codes.client_id -> mcp_clients.client_id`
 * foreign-key persistence in Postgres never fails.
 */
export function ensureMcpOAuthClientRecord(input: {
  clientId: string;
  clientName?: string;
  redirectUri: string;
}): McpRegisteredClientRecord {
  const mem = getPhase6Memory();
  const existing = mem.mcpClientsById.get(input.clientId);
  if (existing) {
    return structuredClone(existing);
  }
  const created: McpRegisteredClientRecord = {
    id: randomUUID(),
    clientId: input.clientId,
    clientName:
      input.clientName?.trim() || `MCP Client (${input.clientId.slice(0, 18)})`,
    redirectUris: [input.redirectUri],
    grantTypes: ["authorization_code", "refresh_token"],
    tokenEndpointAuthMethod: "none",
    createdAtIso: new Date().toISOString(),
  };
  mem.mcpClientsById.set(input.clientId, created);
  scheduleGlobalArtifactsPostgresSync();
  return structuredClone(created);
}

export function createMcpAuthorizationCode(input: {
  clientId: string;
  clientName: string;
  workspaceId: string;
  userId: string;
  redirectUri: string;
  codeChallenge: string;
  scopes: McpScope[];
  ttlSec?: number;
  nowUtc?: Date;
}): { rawCode: string; record: McpAuthorizationCodeRecord } {
  const mem = getPhase6Memory();
  const now = input.nowUtc ?? new Date();
  const rawCode = `btp_ac_${randomBytes(24).toString("base64url")}`;
  const codeHash = hashSecretToken(rawCode);
  const ttlMs = (input.ttlSec ?? 600) * 1000;

  const record: McpAuthorizationCodeRecord = {
    id: randomUUID(),
    codeHash,
    clientId: input.clientId,
    clientName: input.clientName,
    workspaceId: input.workspaceId,
    userId: input.userId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: "S256",
    scopes: [...input.scopes],
    expiresAtIso: new Date(now.getTime() + ttlMs).toISOString(),
    consumedAtIso: null,
    createdAtIso: now.toISOString(),
  };
  mem.mcpAuthCodesByHash.set(codeHash, record);
  scheduleWorkspacePostgresSync(input.workspaceId);
  return { rawCode, record: structuredClone(record) };
}

export function consumeMcpAuthorizationCode(input: {
  rawCode: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
  nowUtc?: Date;
}):
  | { ok: true; record: McpAuthorizationCodeRecord }
  | { ok: false; errorCode: string; message: string } {
  const mem = getPhase6Memory();
  const now = input.nowUtc ?? new Date();
  const codeHash = hashSecretToken(input.rawCode);
  const record = mem.mcpAuthCodesByHash.get(codeHash);

  if (!record) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "Authorization code not found.",
    };
  }

  if (record.consumedAtIso) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "Authorization code has already been redeemed.",
    };
  }

  if (new Date(record.expiresAtIso).getTime() < now.getTime()) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "Authorization code has expired.",
    };
  }

  if (
    record.clientId !== input.clientId ||
    record.redirectUri !== input.redirectUri
  ) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "client_id or redirect_uri mismatch.",
    };
  }

  const computedChallenge = computePkceS256Challenge(input.codeVerifier);
  if (computedChallenge !== record.codeChallenge) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "PKCE S256 code_verifier check failed.",
    };
  }

  record.consumedAtIso = now.toISOString();
  scheduleWorkspacePostgresSync(record.workspaceId);
  return { ok: true, record: structuredClone(record) };
}

export function issueMcpTokenPair(input: {
  workspaceId: string;
  userId: string;
  clientId: string;
  clientName: string;
  scopes: McpScope[];
  accessTtlSec?: number;
  refreshTtlSec?: number;
  nowUtc?: Date;
}): {
  accessToken: string;
  refreshToken: string;
  expiresInSec: number;
  record: McpTokenRecord;
} {
  const mem = getPhase6Memory();
  const now = input.nowUtc ?? new Date();
  const expiresInSec = input.accessTtlSec ?? 3600;
  const refreshTtlSec = input.refreshTtlSec ?? 30 * 86_400;

  const accessToken = `btp_mcp_at_${randomBytes(24).toString("base64url")}`;
  const refreshToken = `btp_mcp_rt_${randomBytes(24).toString("base64url")}`;
  const accessTokenHash = hashSecretToken(accessToken);
  const refreshTokenHash = hashSecretToken(refreshToken);

  const record: McpTokenRecord = {
    id: randomUUID(),
    workspaceId: input.workspaceId,
    userId: input.userId,
    clientId: input.clientId,
    clientName: input.clientName,
    accessTokenHash,
    refreshTokenHash,
    scopes: [...input.scopes],
    accessExpiresAtIso: new Date(
      now.getTime() + expiresInSec * 1000
    ).toISOString(),
    refreshExpiresAtIso: new Date(
      now.getTime() + refreshTtlSec * 1000
    ).toISOString(),
    lastUsedAtIso: null,
    revokedAtIso: null,
    createdAtIso: now.toISOString(),
  };

  mem.mcpTokensById.set(record.id, record);
  mem.mcpTokenIdByAccessHash.set(accessTokenHash, record.id);
  mem.mcpTokenIdByRefreshHash.set(refreshTokenHash, record.id);
  scheduleWorkspacePostgresSync(input.workspaceId);

  return {
    accessToken,
    refreshToken,
    expiresInSec,
    record: structuredClone(record),
  };
}

export function verifyMcpAccessToken(
  rawAccessToken: string,
  nowUtc: Date = new Date()
): McpTokenRecord | null {
  const mem = getPhase6Memory();
  const hash = hashSecretToken(rawAccessToken.trim());
  const id = mem.mcpTokenIdByAccessHash.get(hash);
  if (!id) return null;

  const record = mem.mcpTokensById.get(id);
  if (!record || record.revokedAtIso) return null;
  if (new Date(record.accessExpiresAtIso).getTime() < nowUtc.getTime()) {
    return null;
  }

  record.lastUsedAtIso = nowUtc.toISOString();
  return structuredClone(record);
}

export function rotateMcpRefreshToken(input: {
  rawRefreshToken: string;
  clientId?: string;
  nowUtc?: Date;
}):
  | {
      ok: true;
      accessToken: string;
      refreshToken: string;
      expiresInSec: number;
      record: McpTokenRecord;
    }
  | { ok: false; errorCode: string; message: string } {
  const mem = getPhase6Memory();
  const now = input.nowUtc ?? new Date();
  const refreshHash = hashSecretToken(input.rawRefreshToken.trim());
  const id = mem.mcpTokenIdByRefreshHash.get(refreshHash);
  if (!id) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "Refresh token not found.",
    };
  }

  const existing = mem.mcpTokensById.get(id);
  if (!existing || existing.revokedAtIso) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "Refresh token has been revoked.",
    };
  }

  if (input.clientId && existing.clientId !== input.clientId) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "client_id mismatch for refresh token.",
    };
  }

  if (
    existing.refreshExpiresAtIso &&
    new Date(existing.refreshExpiresAtIso).getTime() < now.getTime()
  ) {
    return {
      ok: false,
      errorCode: "invalid_grant",
      message: "Refresh token expired.",
    };
  }

  existing.revokedAtIso = now.toISOString();
  const rotated = issueMcpTokenPair({
    workspaceId: existing.workspaceId,
    userId: existing.userId,
    clientId: existing.clientId,
    clientName: existing.clientName,
    scopes: existing.scopes,
    nowUtc: now,
  });

  return { ok: true, ...rotated };
}

export function revokeMcpTokenByRawValue(rawToken: string): boolean {
  const mem = getPhase6Memory();
  const hash = hashSecretToken(rawToken.trim());
  const id =
    mem.mcpTokenIdByAccessHash.get(hash) ??
    mem.mcpTokenIdByRefreshHash.get(hash);
  if (!id) return false;
  const rec = mem.mcpTokensById.get(id);
  if (!rec) return false;
  rec.revokedAtIso = new Date().toISOString();
  scheduleWorkspacePostgresSync(rec.workspaceId);
  return true;
}

export function revokeMcpConnectionById(
  workspaceId: string,
  tokenId: string
): boolean {
  const mem = getPhase6Memory();
  const rec = mem.mcpTokensById.get(tokenId);
  if (!rec || rec.workspaceId !== workspaceId) return false;
  rec.revokedAtIso = new Date().toISOString();
  scheduleWorkspacePostgresSync(rec.workspaceId);
  return true;
}

export function listWorkspaceMcpConnections(
  workspaceId: string
): McpConnectionSummary[] {
  const mem = getPhase6Memory();
  const active: McpConnectionSummary[] = [];
  for (const rec of mem.mcpTokensById.values()) {
    if (rec.workspaceId === workspaceId && !rec.revokedAtIso) {
      active.push({
        id: rec.id,
        clientId: rec.clientId,
        clientName: rec.clientName,
        scopes: [...rec.scopes],
        createdAtIso: rec.createdAtIso,
        lastUsedAtIso: rec.lastUsedAtIso,
      });
    }
  }
  return active.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
}

// ============================================================================
// 3. INSPIRATION OUTLIER FEED & SWIPE VAULT STORE
// ============================================================================

export type InspirationMediaCard =
  | {
      kind: "editorial-dark-quote";
      badge: string;
      portrait: string;
      kicker: string;
      headline: string;
      sub: string;
      footer: string;
    }
  | {
      kind: "candid-photo";
      img: string;
      caption: string;
    }
  | {
      kind: "article-card";
      publication: string;
      section: string;
      headline: string;
      dek: string;
      img: string;
    }
  | {
      kind: "compare-card";
      kicker: string;
      headline: string;
      leftLabel: string;
      leftTitle: string;
      leftSub: string;
      rightLabel: string;
      rightTitle: string;
      rightSub: string;
    }
  | {
      kind: "carousel-preview";
      slides: string;
      kicker: string;
      headline: string;
      sub: string;
      bg: string;
    }
  | {
      kind: "blueprint-card";
      kicker: string;
      title: string;
      steps: Array<{ num: string; label: string }>;
    };

export interface InspirationPostItem {
  id: string;
  creatorSlug: string;
  author: string;
  role: string;
  avatar: string;
  dateLabel: string;
  daysAgo: number;
  topic: string;
  outlier: number;
  likes: number;
  comments: number;
  reposts: number;
  following: boolean;
  saved: boolean;
  linkedinUrl: string;
  preview: string;
  full: string;
  media: InspirationMediaCard;
}

export interface WorkspaceInspirationState {
  workspaceId: string;
  topics: string[];
  followedSlugs: string[];
  posts: InspirationPostItem[];
  lastSyncedAtIso: string;
}

const SEEDED_INSPIRATION_POSTS: ReadonlyArray<InspirationPostItem> = [
  {
    id: "insp-1",
    creatorSlug: "obaloluwa",
    author: "Obaloluwa Ola-Joseph Isaiah",
    role: "AI Product Strategist",
    avatar: "https://i.pravatar.cc/120?img=53",
    dateLabel: "Aug 3, 2026",
    daysAgo: 2,
    topic: "Artificial Intelligence",
    outlier: 4.6,
    likes: 141,
    comments: 41,
    reposts: 18,
    following: true,
    saved: true,
    linkedinUrl: "https://www.linkedin.com/posts/obaloluwa-claude-startup-validation",
    preview:
      "Most startup ideas do not fail because the founder was not smart enough.\n\nThey fail because the founder fell in love with the idea before it ever proved itself.",
    full: "Most startup ideas do not fail because the founder was not smart enough.\n\nThey fail because the founder fell in love with the idea before it ever proved itself.\n\nInstead of asking AI to validate your pitch deck, ask Claude to attack your core assumptions with brutal honesty.\n\nHere are the exact 3 prompts I run before writing a single line of code:\n1. Demand-side killer test\n2. Switching-cost teardown\n3. Distribution bottleneck audit.",
    media: {
      kind: "editorial-dark-quote",
      badge: "Claude",
      portrait: "https://i.pravatar.cc/300?img=60",
      kicker: "AI VALIDATION TEARDOWN",
      headline:
        "CLAUDE CAN NOW REFINE YOUR STARTUP IDEA WITH BRUTAL HONESTY FOR FREE.",
      sub: "HERE ARE 3 PROMPTS MOST FOUNDERS WISH THEY HAD EARLIER",
      footer: "3 POWERFUL PROMPTS",
    },
  },
  {
    id: "insp-2",
    creatorSlug: "joshuaferrari",
    author: "Joshua Ferrari",
    role: "Founder & Real Estate Operator",
    avatar: "https://i.pravatar.cc/120?img=59",
    dateLabel: "Jul 31, 2026",
    daysAgo: 5,
    topic: "Business Strategy",
    outlier: 3.9,
    likes: 284,
    comments: 63,
    reposts: 14,
    following: false,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/joshuaferrari-self-employed-trap",
    preview:
      "Most operators never actually build real leverage...\n\nThey just become self-employed with bigger problems and fewer weekends.",
    full: "Most operators never actually build real leverage...\n\nThey just become self-employed with bigger problems and fewer weekends.\n\nTook my family out on a random Thursday afternoon without checking Slack once.\n\nFive years ago that would have stalled three client deals. The turning point was documenting every repeatable decision into systems instead of hoarding control.",
    media: {
      kind: "candid-photo",
      img: "https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=900&q=80",
      caption: "Real operator moment · Candid lifestyle visual",
    },
  },
  {
    id: "insp-3",
    creatorSlug: "justinwelsh",
    author: "Justin Welsh",
    role: "Founder & Solopreneur",
    avatar: "https://i.pravatar.cc/120?img=12",
    dateLabel: "Jul 31, 2026",
    daysAgo: 5,
    topic: "Business Strategy",
    outlier: 2.8,
    likes: 1940,
    comments: 888,
    reposts: 53,
    following: true,
    saved: true,
    linkedinUrl: "https://www.linkedin.com/posts/justinwelsh-wsj-one-person-business",
    preview:
      'The WSJ ran a story this week on one-person businesses doing a million dollars.\n\nThey\'re calling it a "rise."',
    full: 'The WSJ ran a story this week on one-person businesses doing a million dollars.\n\nThey\'re calling it a "rise."\n\nIt\'s not a sudden trend. Small, focused operators have been quietly replacing bloated agency headcount with sharp positioning, repeatable systems, and direct audience distribution for five years.\n\nYou don\'t need 40 employees to build a meaningful business anymore. You need clarity and consistent execution.',
    media: {
      kind: "article-card",
      publication: "WSJ",
      section: "ARTIFICIAL INTELLIGENCE",
      headline: "The Rise of Million-Dollar Companies With Just One Employee",
      dek: "AI tools make it easier for founders to get started alone, and many stay that way as they grow",
      img: "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=900&q=80",
    },
  },
  {
    id: "insp-4",
    creatorSlug: "adamrobinson",
    author: "Adam Robinson",
    role: "Founder at RB2B",
    avatar: "https://i.pravatar.cc/120?img=11",
    dateLabel: "Aug 2, 2026",
    daysAgo: 3,
    topic: "Marketing",
    outlier: 4.2,
    likes: 642,
    comments: 118,
    reposts: 29,
    following: true,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/adamrobinson-raw-sales-call-notes",
    preview:
      'We stopped writing "thought leadership" and started posting raw notes from our Monday sales calls.\n\nPipeline from LinkedIn tripled in 45 days.',
    full: 'We stopped writing "thought leadership" and started posting raw notes from our Monday sales calls.\n\nPipeline from LinkedIn tripled in 45 days.\n\nBuyers do not want polished corporate essays. They want proof you actually sit in the trenches and understand their exact bottleneck better than their current vendor.',
    media: {
      kind: "compare-card",
      kicker: "B2B LINKEDIN PLAYBOOK · 45-DAY AUDIT",
      headline: "Thought Leadership vs. Raw Sales Call Notes",
      leftLabel: "OLD PLAYBOOK",
      leftTitle: "Polished PR Essays",
      leftSub: "14 likes · 0 warm demos",
      rightLabel: "NEW PLAYBOOK",
      rightTitle: "Monday Call Notes",
      rightSub: "3.1× inbound pipeline in 45d",
    },
  },
  {
    id: "insp-5",
    creatorSlug: "laraacosta",
    author: "Lara Acosta",
    role: "Founder at Literally",
    avatar: "https://i.pravatar.cc/120?img=32",
    dateLabel: "Aug 1, 2026",
    daysAgo: 4,
    topic: "Marketing",
    outlier: 2.5,
    likes: 1420,
    comments: 216,
    reposts: 64,
    following: true,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/laraacosta-3-sentence-hook-system",
    preview:
      "Most founders have 10 winning LinkedIn posts trapped inside their weekly customer calls.\n\nThey just never write them down before the details fade.",
    full: "Most founders have 10 winning LinkedIn posts trapped inside their weekly customer calls.\n\nThey just never write them down before the details fade.\n\nHere is the exact 6-slide hook framework we use with founder clients to turn 1 raw call into 3 high-intent posts every week.\n\nSwipe through slide 3 for the 2-line curiosity bridge.",
    media: {
      kind: "carousel-preview",
      slides: "1 / 6",
      kicker: "LINKEDIN PDF CAROUSEL",
      headline: "The 3-Sentence Hook System That Turns Cold Readers Into DMs.",
      sub: "Built from 120+ audited B2B founder profiles",
      bg: "#134E8E",
    },
  },
  {
    id: "insp-6",
    creatorSlug: "gregisenberg",
    author: "Greg Isenberg",
    role: "CEO at Late Checkout",
    avatar: "https://i.pravatar.cc/120?img=14",
    dateLabel: "Jul 30, 2026",
    daysAgo: 6,
    topic: "Artificial Intelligence",
    outlier: 3.6,
    likes: 1180,
    comments: 174,
    reposts: 81,
    following: true,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/gregisenberg-voice-memo-workflow",
    preview:
      "The best B2B LinkedIn workflow right now is stupidly simple.\n\nRecord a 2-minute voice memo right after solving a real problem. Zero content calendar stress.",
    full: "The best B2B LinkedIn workflow right now is stupidly simple.\n\nRecord a 2-minute voice memo right after solving a real problem. Zero content calendar stress.\n\n1. Capture the raw story while the exact phrasing is still fresh.\n2. Strip filler words without killing your natural voice.\n3. Pair with one crisp diagram or screenshot.\n\nConsistency becomes effortless when you stop staring at blank Google Docs.",
    media: {
      kind: "blueprint-card",
      kicker: "AI CONTENT SYSTEM · 2026",
      title: "2-Minute Voice-to-Authority Loop",
      steps: [
        { num: "01", label: "Speak 120s after a real call" },
        { num: "02", label: "Compile into your Voice Spec (v6)" },
        { num: "03", label: "Ship 1 clean post + brand visual" },
      ],
    },
  },
  {
    id: "insp-7",
    creatorSlug: "mattbarker",
    author: "Matt Barker",
    role: "B2B Copywriter",
    avatar: "https://i.pravatar.cc/120?img=15",
    dateLabel: "Jul 27, 2026",
    daysAgo: 9,
    topic: "Marketing",
    outlier: 3.1,
    likes: 318,
    comments: 74,
    reposts: 22,
    following: false,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/mattbarker-specificity-sells-faster",
    preview:
      "Why specificity sells faster than credentials on LinkedIn:\n\nI audited 4 founder landing pages that doubled demo bookings by cutting vague promises.",
    full: 'Why specificity sells faster than credentials on LinkedIn:\n\nI audited 4 founder landing pages that doubled demo bookings by cutting vague promises and showing exact customer math.\n\nReplace "streamline your workflow" with "cut weekly client approval time from 6 hours to 12 minutes." Readers trust numbers they can picture immediately.',
    media: {
      kind: "carousel-preview",
      slides: "1 / 5",
      kicker: "COPYWRITING TEARDOWN",
      headline: "Specific Customer Math Beats Vague Promises by 2.1×.",
      sub: "4 real SaaS homepage rewrites broken down line by line",
      bg: "#121210",
    },
  },
  {
    id: "insp-8",
    creatorSlug: "elenaverna",
    author: "Elena Verna",
    role: "Growth & PLG Advisor",
    avatar: "https://i.pravatar.cc/120?img=47",
    dateLabel: "Jul 24, 2026",
    daysAgo: 12,
    topic: "Business Strategy",
    outlier: 2.3,
    likes: 1620,
    comments: 192,
    reposts: 94,
    following: false,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/elenaverna-free-wedge-distribution",
    preview:
      'Giving away your highest-habit feature on the $0 tier is not "leaving money on the table."\n\nIt is the cheapest acquisition loop in B2B SaaS.',
    full: 'Giving away your highest-habit feature on the $0 tier is not "leaving money on the table."\n\nIt is the cheapest acquisition loop in B2B SaaS.\n\nWhen a free product solves a weekly recurring pain point without gating core utility, users become your loudest internal champions before sales ever joins a call.',
    media: {
      kind: "compare-card",
      kicker: "PLG DISTRIBUTION BENCHMARK",
      headline: "Gated Free Trial vs. Unlimited Core Wedge",
      leftLabel: "14-DAY GATED TRIAL",
      leftTitle: "Credit Card Upfront",
      leftSub: "1.8% visitor-to-active · high CAC",
      rightLabel: "OPEN HABIT WEDGE",
      rightTitle: "$0 Core Workflow + MCP",
      rightSub: "4.4× organic team expansion",
    },
  },
  {
    id: "insp-9",
    creatorSlug: "arvidkahl",
    author: "Arvid Kahl",
    role: "Bootstrapped Founder & Author",
    avatar: "https://i.pravatar.cc/120?img=68",
    dateLabel: "Jul 18, 2026",
    daysAgo: 18,
    topic: "Artificial Intelligence",
    outlier: 2.9,
    likes: 215,
    comments: 52,
    reposts: 11,
    following: false,
    saved: false,
    linkedinUrl: "https://www.linkedin.com/posts/arvidkahl-anti-slop-ai-writing",
    preview:
      "Readers are developing an instant allergic reaction to AI-written LinkedIn posts.\n\nThree dead giveaways kill trust before line 3.",
    full: 'Readers are developing an instant allergic reaction to AI-written LinkedIn posts.\n\nThree dead giveaways kill trust before line 3:\n1. Em dashes packed into every second sentence\n2. Dramatic warm-up intros ("In today\'s fast-paced world...")\n3. Generic advice with zero personal scar tissue.\n\nUse AI as an interviewer and editor, never as a replacement for lived proof.',
    media: {
      kind: "blueprint-card",
      kicker: "BOOTSTRAPPED WRITING NOTES",
      title: "3 Anti-Slop Signals Readers Trust",
      steps: [
        { num: "01", label: "Zero em dashes or emoji soup" },
        { num: "02", label: "Open inside the real conversation" },
        { num: "03", label: "Cite plain numbers from lived work" },
      ],
    },
  },
];

export function getOrCreateWorkspaceInspirationState(
  workspaceId: string
): WorkspaceInspirationState {
  const mem = getPhase6Memory();
  const existing = mem.inspirationByWorkspace.get(workspaceId);
  if (existing) {
    return structuredClone(existing);
  }

  const liveMode = isLivePostgresMode();
  const posts = liveMode
    ? REAL_ICP_INSPIRATION_POSTS.map((p) => {
        const cloned = structuredClone(p);
        cloned.following = false;
        cloned.saved = false;
        return cloned;
      })
    : [
        ...REAL_ICP_INSPIRATION_POSTS.map((p) => structuredClone(p)),
        ...SEEDED_INSPIRATION_POSTS.map((p) => {
          const cloned = structuredClone(p);
          cloned.following = false;
          cloned.saved = false;
          return cloned;
        }),
      ];
  const followedSlugs = Array.from(
    new Set(posts.filter((p) => p.following).map((p) => p.creatorSlug))
  );

  const created: WorkspaceInspirationState = {
    workspaceId,
    topics: [
      "All",
      "Artificial Intelligence",
      "Business Strategy",
      "Marketing",
      "Career & Growth",
    ],
    followedSlugs,
    posts,
    lastSyncedAtIso: new Date().toISOString(),
  };
  mem.inspirationByWorkspace.set(workspaceId, created);
  return structuredClone(created);
}

export function updateWorkspaceInspirationState(
  workspaceId: string,
  mutator: (draft: WorkspaceInspirationState) => void
): WorkspaceInspirationState {
  const mem = getPhase6Memory();
  const current = getOrCreateWorkspaceInspirationState(workspaceId);
  const next = structuredClone(current);
  mutator(next);
  mem.inspirationByWorkspace.set(workspaceId, next);

  const savedCount = next.posts.filter((p) => p.saved).length;
  updateWorkspaceCoreState(workspaceId, (ws) => {
    ws.swipesCount = savedCount;
  });

  return structuredClone(next);
}

export function listAllInspirationStatesAcrossStore(): WorkspaceInspirationState[] {
  const mem = getPhase6Memory();
  return Array.from(mem.inspirationByWorkspace.values()).map((s) =>
    structuredClone(s)
  );
}

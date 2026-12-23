import { randomUUID } from "node:crypto";
import {
  DEFAULT_FEATURE_FLAGS,
  PLAN_PRICING_USD_MONTHLY,
  PLAN_QUOTAS,
} from "@brandtopost/config";
import type {
  ErrorCategory,
  LifecycleStage,
  PlanTier,
  PlatformRole,
  SubscriptionStatus,
  WorkspaceStatus,
} from "@brandtopost/contracts";
import {
  createLogger,
  registerAiCallSink,
  registerCorrelationExitHook,
  registerIncidentSink,
  type AiCallTelemetryEvent,
  type CapturedIncident,
} from "@brandtopost/observability";
import { desc, eq, gte } from "drizzle-orm";
import { getDb } from "./client";
import type { OnboardingWorkspaceState } from "./onboarding-store";
import {
  formatUsagePeriodMonth,
  getOrCreateWorkspaceBillingState,
  getWorkspaceMonthlyUsageSummary,
  listWorkspaceMcpConnections,
  type AuditLogRecord,
  type UsageLedgerRecord,
  type WorkspaceBillingState,
} from "./phase6-store";
import { isLivePostgresMode } from "./postgres-sync";
import type { WorkspacePostRecord } from "./posts-store";
import {
  adminAuditLog,
  aiCalls,
  auditLog,
  brandDna,
  featureFlags,
  mcpTokens,
  posts,
  socialAccounts,
  systemIncidents,
  usageLedger,
  users,
  webhookEvents,
  workspaces,
  workspaceSettings,
} from "./schema";
import { getWaitlistStats } from "./waitlist-store";
import type { WorkspaceCoreState } from "./workspace-store";

const logger = createLogger("packages/db:admin-store");

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: string | undefined | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

// ============================================================================
// TYPES
// ============================================================================

export interface WorkspaceGovernanceRecord {
  workspaceId: string;
  status: WorkspaceStatus;
  suspendedReason: string | null;
  suspendedAtIso: string | null;
  adminNotes: string;
  healthScore: number | null;
  frictionScore: number;
  lifecycleStage: LifecycleStage;
}

export interface FeatureFlagRecord {
  key: string;
  description: string;
  enabled: boolean;
  allowedPlans: PlanTier[];
  allowedWorkspaceIds: string[];
  configJson: Record<string, unknown>;
  updatedBy: string | null;
  updatedAtIso: string;
}

export interface SystemIncidentRecord {
  id: string;
  workspaceId: string | null;
  correlationId: string;
  category: ErrorCategory;
  code: string | null;
  source: string | null;
  message: string;
  metadata: Record<string, unknown>;
  resolvedAtIso: string | null;
  createdAtIso: string;
}

export interface AdminAuditLogRecord {
  id: string;
  adminUserId: string | null;
  adminEmail: string;
  action: string;
  targetWorkspaceId: string | null;
  targetUserId: string | null;
  reason: string | null;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  correlationId: string;
  createdAtIso: string;
}

export interface PersistedWebhookEventRecord {
  id: string;
  provider: string;
  externalEventId: string;
  payload: Record<string, unknown>;
  processedAtIso: string | null;
  createdAtIso: string;
}

export interface AdminWorkspaceListItem {
  workspaceId: string;
  workspaceName: string;
  ownerUserId: string;
  ownerEmail: string;
  ownerName: string;
  platformRole: PlatformRole;
  icpRole: string;
  plan: PlanTier;
  subscriptionStatus: SubscriptionStatus;
  status: WorkspaceStatus;
  suspendedReason: string | null;
  onboardingStep: number;
  onboardingCompleted: boolean;
  linkedinConnected: boolean;
  companyBrandEnabled: boolean;
  postsTotal: number;
  postsPublished: number;
  postsScheduled: number;
  visualsUsed: number;
  visualsLimit: number;
  bonusVisuals: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
  bonusCallMinutes: number;
  aiSpendMicros30d: number;
  aiCallsCount30d: number;
  healthScore: number | null;
  frictionScore: number;
  lifecycleStage: LifecycleStage;
  lastSeenAtIso: string | null;
  createdAtIso: string;
}

export interface AdminWorkspaceDetailDto {
  summary: AdminWorkspaceListItem;
  timezone: string;
  adminNotes: string;
  suspendedAtIso: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  currentPeriodEndIso: string | null;
  linkedinProfile: {
    displayName: string;
    linkedinSlug: string | null;
    headline: string | null;
    status: string;
  } | null;
  brandDna: {
    websiteUrl: string | null;
    crawlStatus: string;
    primaryHex: string;
  } | null;
  mcpConnections: Array<{
    id: string;
    clientName: string;
    scopes: string[];
    lastUsedAtIso: string | null;
    createdAtIso: string;
  }>;
  aiSpendByTask: Array<{
    task: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costMicros: number;
  }>;
  recentPosts: Array<{
    id: string;
    status: string;
    sourceKind: string;
    visualStatus: string;
    visualFormat: string;
    bodyPreview: string;
    scheduledForIso: string | null;
    publishedAtIso: string | null;
    createdAtIso: string;
  }>;
  recentIncidents: SystemIncidentRecord[];
  recentAuditLogs: AdminAuditLogRecord[];
}

export interface AdminOverviewDto {
  rangeDays: 7 | 30 | 90;
  mode: "fake" | "live";
  kpis: {
    totalWorkspaces: number;
    totalUsers: number;
    dau: number;
    wau: number;
    mau: number;
    paidWorkspaces: number;
    freeWorkspaces: number;
    proWorkspaces: number;
    teamWorkspaces: number;
    suspendedWorkspaces: number;
    estimatedMrrUsd: number;
    estimatedArrUsd: number;
    aiSpendMtdUsd: number;
    aiTokensMtd: number;
    grossMarginPct: number;
    waitlistCount: number;
  };
  health: {
    failedPublishes24h: number;
    openIncidents: number;
    aiErrorRate24hPct: number;
    aiAvgLatency24hMs: number;
    stuckOnboardingCount: number;
    visualDegradedCount: number;
  };
  dailySeries: Array<{
    dateIso: string;
    label: string;
    calls: number;
    costUsd: number;
    tokens: number;
    errors: number;
  }>;
  topSpendWorkspaces: Array<{
    workspaceId: string;
    workspaceName: string;
    ownerEmail: string;
    plan: PlanTier;
    monthlyRevenueUsd: number;
    spendUsd: number;
    calls: number;
    marginUsd: number;
  }>;
  recentActivity: Array<{
    id: string;
    kind: "admin_audit" | "incident" | "webhook";
    title: string;
    detail: string;
    severity: "info" | "warn" | "error";
    timestampIso: string;
    href?: string;
  }>;
}

export interface AdminBillingSnapshotDto {
  estimatedMrrUsd: number;
  estimatedArrUsd: number;
  freeToPaidConversionPct: number;
  pastDueCount: number;
  compedCount: number;
  planCounts: { free: number; pro: number; team: number };
  customerMargins: Array<{
    workspaceId: string;
    workspaceName: string;
    ownerEmail: string;
    plan: PlanTier;
    subscriptionStatus: SubscriptionStatus;
    stripeCustomerId: string | null;
    monthlyRevenueUsd: number;
    aiCost30dUsd: number;
    netMarginUsd: number;
    visualsUsed: number;
    visualsLimit: number;
    quotaPct: number;
  }>;
  upgradeCandidates: Array<{
    workspaceId: string;
    workspaceName: string;
    ownerEmail: string;
    plan: PlanTier;
    visualsUsed: number;
    visualsLimit: number;
    callMinutesUsed: number;
    callMinutesLimit: number;
    quotaPct: number;
  }>;
  recentStripeWebhooks: PersistedWebhookEventRecord[];
}

export interface AdminAiUsageSnapshotDto {
  rangeDays: 7 | 30 | 90;
  totals: {
    calls: number;
    succeededCalls: number;
    failedCalls: number;
    successRatePct: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    totalCostUsd: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
  };
  dailySeries: Array<{
    dateIso: string;
    label: string;
    calls: number;
    tokens: number;
    costUsd: number;
    errors: number;
  }>;
  byTask: Array<{
    task: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    avgLatencyMs: number;
    errorRatePct: number;
  }>;
  byModel: Array<{
    model: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
    avgLatencyMs: number;
    p95LatencyMs: number;
    errorRatePct: number;
  }>;
  recentCalls: AiCallTelemetryEvent[];
}

export interface AdminOperationsSnapshotDto {
  publishQueue: Array<{
    postId: string;
    workspaceId: string;
    workspaceName: string;
    ownerEmail: string;
    status: string;
    scheduledForIso: string | null;
    bodyPreview: string;
    visualStatus: string;
    updatedAtIso: string;
  }>;
  providerHealth24h: Array<{
    provider: string;
    calls24h: number;
    successRatePct: number;
    avgLatencyMs: number;
    errors24h: number;
    status: "healthy" | "degraded" | "idle";
  }>;
  incidents: SystemIncidentRecord[];
  incidentCounts: {
    open: number;
    resolved: number;
    byCategory: Record<ErrorCategory, number>;
  };
  webhooks: PersistedWebhookEventRecord[];
}

// ============================================================================
// MEMORY STATE & NON-BLOCKING SQL FLUSH QUEUE
// ============================================================================

interface AdminMemoryStore {
  initializedFakeSeed: boolean;
  aiCalls: AiCallTelemetryEvent[];
  incidents: SystemIncidentRecord[];
  webhooks: PersistedWebhookEventRecord[];
  featureFlags: Map<string, FeatureFlagRecord>;
  adminAuditLogs: AdminAuditLogRecord[];
  governanceByWorkspace: Map<string, WorkspaceGovernanceRecord>;
  governanceFetchedAtMs: Map<string, number>;
  userRolesByKey: Map<string, PlatformRole>;
  roleFetchedAtMs: Map<string, number>;
  flagFetchedAtMs: Map<string, number>;
  userLastSeenByUserId: Map<string, string>;
  lastSeenSqlWriteAtMs: Map<string, number>;
  pendingSqlPromises: Set<Promise<void>>;
}

interface SharedGlobalStores {
  __btpAdminMemoryStore?: AdminMemoryStore;
  __btpAdminSinksRegistered?: boolean;
  __btpOnboardingStore?: Map<string, OnboardingWorkspaceState>;
  __btpWorkspaceCoreStore?: Map<string, WorkspaceCoreState>;
  __btpWorkspacePostsStore?: Map<string, WorkspacePostRecord[]>;
  __btpPhase6Memory?: {
    billingByWorkspace: Map<string, WorkspaceBillingState>;
    usageLedgerByIdempotency: Map<string, UsageLedgerRecord>;
    auditLogs: AuditLogRecord[];
  };
  __btpUserEmailByWorkspace?: Map<
    string,
    { userId: string; email: string; fullName: string; avatarUrl?: string }
  >;
}

const g = globalThis as unknown as SharedGlobalStores;

function getAdminMemory(): AdminMemoryStore {
  if (!g.__btpAdminMemoryStore) {
    const flags = new Map<string, FeatureFlagRecord>();
    const nowIso = new Date().toISOString();
    for (const seed of DEFAULT_FEATURE_FLAGS) {
      flags.set(seed.key, {
        key: seed.key,
        description: seed.description,
        enabled: seed.enabled,
        allowedPlans: [...seed.allowedPlans],
        allowedWorkspaceIds: [...seed.allowedWorkspaceIds],
        configJson: { ...seed.configJson },
        updatedBy: "system:default",
        updatedAtIso: nowIso,
      });
    }

    g.__btpAdminMemoryStore = {
      initializedFakeSeed: false,
      aiCalls: [],
      incidents: [],
      webhooks: [],
      featureFlags: flags,
      adminAuditLogs: [],
      governanceByWorkspace: new Map(),
      governanceFetchedAtMs: new Map(),
      userRolesByKey: new Map(),
      roleFetchedAtMs: new Map(),
      flagFetchedAtMs: new Map(),
      userLastSeenByUserId: new Map(),
      lastSeenSqlWriteAtMs: new Map(),
      pendingSqlPromises: new Set(),
    };
  }

  const mem = g.__btpAdminMemoryStore;
  if (
    !mem.initializedFakeSeed &&
    !isLivePostgresMode() &&
    !process.env.VITEST &&
    process.env.NODE_ENV !== "test"
  ) {
    mem.initializedFakeSeed = true;
    seedFakeDemoAdminTelemetry(mem);
  }

  return mem;
}

function seedFakeDemoAdminTelemetry(mem: AdminMemoryStore): void {
  const now = Date.now();
  const demoWsId = "00000000-0000-4000-a000-000000000002";
  const demoSamples: Array<Omit<AiCallTelemetryEvent, "id" | "correlationId">> = [
    {
      workspaceId: demoWsId,
      task: "writer",
      model: "gemini-4-carbon",
      promptVersion: "writer@v1",
      inputTokens: 1840,
      outputTokens: 610,
      costMicros: 13_750,
      latencyMs: 3120,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 25 * 60_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "art_director",
      model: "gemini-3-flash-preview",
      promptVersion: "art-director@v1",
      inputTokens: 1420,
      outputTokens: 520,
      costMicros: 2_270,
      latencyMs: 1640,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 24 * 60_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "image_plate",
      model: "gemini-3.1-flash-image",
      promptVersion: "image-plate@v1",
      inputTokens: 140,
      outputTokens: 0,
      costMicros: 33_600,
      latencyMs: 6800,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 23 * 60_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "compose_bespoke",
      model: "gemini-3-flash-preview",
      promptVersion: "compose-bespoke@v1",
      inputTokens: 2450,
      outputTokens: 1680,
      costMicros: 6_265,
      latencyMs: 4210,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 22 * 60_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "vision_qc",
      model: "gemini-3.5-flash-lite",
      promptVersion: "vision-qc@v1",
      inputTokens: 890,
      outputTokens: 140,
      costMicros: 145,
      latencyMs: 920,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 21 * 60_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "cf_browser_render",
      model: "cloudflare-browser-screenshot",
      promptVersion: "vendor@v1",
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 1_200,
      latencyMs: 1420,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 21 * 60_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "apify_scrape",
      model: "apify-linkedin-scraper",
      promptVersion: "vendor@v1",
      inputTokens: 0,
      outputTokens: 35,
      costMicros: 12_000,
      latencyMs: 8400,
      succeeded: true,
      errorCode: null,
      createdAtIso: new Date(now - 26 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      task: "writer",
      model: "gemini-4-carbon",
      promptVersion: "writer@v1",
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 0,
      latencyMs: 9850,
      succeeded: false,
      errorCode: "GEMINI_4_CARBON_TIMEOUT",
      createdAtIso: new Date(now - 4 * 3600_000).toISOString(),
    },
  ];

  for (const s of demoSamples) {
    mem.aiCalls.push({
      id: randomUUID(),
      correlationId: `corr_demo_${randomUUID().slice(0, 8)}`,
      ...s,
    });
  }

  mem.incidents.push({
    id: randomUUID(),
    workspaceId: demoWsId,
    correlationId: `corr_demo_${randomUUID().slice(0, 8)}`,
    category: "TRANSIENT",
    code: "GEMINI_4_CARBON_TIMEOUT",
    source: "gemini_writer_gemini-4-carbon",
    message:
      "Primary writer model timed out after 10000ms; failover to gemini-3-flash-preview succeeded.",
    metadata: { failoverSucceeded: true, model: "gemini-4-carbon" },
    resolvedAtIso: null,
    createdAtIso: new Date(now - 4 * 3600_000).toISOString(),
  });

  mem.webhooks.push({
    id: randomUUID(),
    provider: "stripe",
    externalEventId: "evt_demo_checkout_001",
    payload: { type: "checkout.session.completed", plan: "pro" },
    processedAtIso: new Date(now - 48 * 3600_000).toISOString(),
    createdAtIso: new Date(now - 48 * 3600_000).toISOString(),
  });
}

function trackPendingSqlWrite(promise: Promise<void>): void {
  const mem = getAdminMemory();
  mem.pendingSqlPromises.add(promise);
  void promise.finally(() => {
    mem.pendingSqlPromises.delete(promise);
  });
}

export async function flushPendingAdminTelemetryWrites(): Promise<void> {
  const mem = getAdminMemory();
  if (mem.pendingSqlPromises.size === 0) return;
  await Promise.allSettled(Array.from(mem.pendingSqlPromises));
}

// ============================================================================
// NON-BLOCKING SQL DUAL-WRITE HELPERS (USAGE LEDGER, AUDIT LOG, WEBHOOKS, AI, INCIDENTS)
// ============================================================================

export function queueSqlUsageLedgerInsert(entry: UsageLedgerRecord): void {
  if (!isLivePostgresMode() || !isUuid(entry.workspaceId)) return;
  const p = (async () => {
    try {
      const db = getDb();
      await db
        .insert(usageLedger)
        .values({
          id: isUuid(entry.id) ? entry.id : randomUUID(),
          workspaceId: entry.workspaceId,
          periodMonth: entry.periodMonth,
          metric: entry.metric,
          quantity: entry.quantity,
          idempotencyKey: entry.idempotencyKey,
          createdAt: new Date(entry.createdAtIso),
        })
        .onConflictDoNothing();
    } catch (err) {
      logger.warn({ err, metric: entry.metric }, "Non-blocking usage_ledger SQL insert skipped");
    }
  })();
  trackPendingSqlWrite(p);
}

export function queueSqlAuditLogInsert(entry: AuditLogRecord): void {
  if (!isLivePostgresMode()) return;
  const p = (async () => {
    try {
      const db = getDb();
      await db
        .insert(auditLog)
        .values({
          id: isUuid(entry.id) ? entry.id : randomUUID(),
          workspaceId: isUuid(entry.workspaceId) ? entry.workspaceId : null,
          actor: entry.actor,
          entityType: entry.entityType,
          entityId: isUuid(entry.entityId) ? entry.entityId : randomUUID(),
          fromState: entry.fromState,
          toState: entry.toState,
          correlationId: entry.correlationId,
          createdAt: new Date(entry.createdAtIso),
        })
        .onConflictDoNothing();
    } catch (err) {
      logger.warn({ err }, "Non-blocking audit_log SQL insert skipped");
    }
  })();
  trackPendingSqlWrite(p);
}

export function queueSqlWebhookEventInsert(input: {
  provider: string;
  externalEventId: string;
  payload?: Record<string, unknown>;
}): void {
  const mem = getAdminMemory();
  const nowIso = new Date().toISOString();
  const record: PersistedWebhookEventRecord = {
    id: randomUUID(),
    provider: input.provider,
    externalEventId: input.externalEventId,
    payload: input.payload ?? {},
    processedAtIso: nowIso,
    createdAtIso: nowIso,
  };
  mem.webhooks.unshift(record);
  if (mem.webhooks.length > 300) {
    mem.webhooks.length = 300;
  }

  if (!isLivePostgresMode()) return;
  const p = (async () => {
    try {
      const db = getDb();
      await db
        .insert(webhookEvents)
        .values({
          id: record.id,
          provider: record.provider,
          externalEventId: record.externalEventId,
          payload: record.payload,
          processedAt: new Date(nowIso),
          createdAt: new Date(nowIso),
        })
        .onConflictDoNothing();
    } catch (err) {
      logger.warn({ err, provider: input.provider }, "Non-blocking webhook_events SQL insert skipped");
    }
  })();
  trackPendingSqlWrite(p);
}

function handleIncomingAiCallMetric(event: AiCallTelemetryEvent): void {
  const mem = getAdminMemory();
  mem.aiCalls.unshift(event);
  if (mem.aiCalls.length > 1000) {
    mem.aiCalls.length = 1000;
  }

  if (!isLivePostgresMode()) return;
  const p = (async () => {
    try {
      const db = getDb();
      await db
        .insert(aiCalls)
        .values({
          id: isUuid(event.id) ? event.id : randomUUID(),
          workspaceId: isUuid(event.workspaceId) ? event.workspaceId : null,
          correlationId: event.correlationId,
          task: event.task,
          model: event.model,
          promptVersion: event.promptVersion,
          inputTokens: event.inputTokens,
          outputTokens: event.outputTokens,
          costMicros: event.costMicros,
          latencyMs: event.latencyMs,
          succeeded: event.succeeded,
          errorCode: event.errorCode,
          createdAt: new Date(event.createdAtIso),
        })
        .onConflictDoNothing();
    } catch (err) {
      logger.warn({ err, task: event.task }, "Non-blocking ai_calls SQL insert skipped");
    }
  })();
  trackPendingSqlWrite(p);
}

function handleIncomingIncident(incident: CapturedIncident): void {
  const mem = getAdminMemory();
  const record: SystemIncidentRecord = {
    id: isUuid(incident.id) ? incident.id : randomUUID(),
    workspaceId: incident.workspaceId ?? null,
    correlationId: incident.correlationId,
    category: incident.category,
    code: incident.code ?? null,
    source: incident.source ?? null,
    message: incident.message,
    metadata: incident.metadata ?? {},
    resolvedAtIso: null,
    createdAtIso: incident.timestampIso,
  };
  mem.incidents.unshift(record);
  if (mem.incidents.length > 500) {
    mem.incidents.length = 500;
  }

  if (!isLivePostgresMode()) return;
  const p = (async () => {
    try {
      const db = getDb();
      await db
        .insert(systemIncidents)
        .values({
          id: record.id,
          workspaceId: isUuid(record.workspaceId) ? record.workspaceId : null,
          correlationId: record.correlationId,
          category: record.category,
          code: record.code,
          source: record.source,
          message: record.message,
          metadata: record.metadata,
          resolvedAt: null,
          createdAt: new Date(record.createdAtIso),
        })
        .onConflictDoNothing();
    } catch (err) {
      logger.warn({ err }, "Non-blocking system_incidents SQL insert skipped");
    }
  })();
  trackPendingSqlWrite(p);
}

// Register global observability sinks + exit flush hook once per process
if (!g.__btpAdminSinksRegistered) {
  g.__btpAdminSinksRegistered = true;
  registerAiCallSink(handleIncomingAiCallMetric);
  registerIncidentSink(handleIncomingIncident);
  registerCorrelationExitHook(flushPendingAdminTelemetryWrites);
}

// ============================================================================
// AUTH, GOVERNANCE, FEATURE FLAGS & AUDIT LOG REPOSITORIES
// ============================================================================

function normalizePlatformRole(raw: string | undefined | null): PlatformRole {
  if (
    raw === "superadmin" ||
    raw === "admin" ||
    raw === "support" ||
    raw === "user"
  ) {
    return raw;
  }
  return "user";
}

function normalizeLifecycleStage(raw: string | undefined | null): LifecycleStage {
  if (
    raw === "onboarding" ||
    raw === "stuck" ||
    raw === "activated" ||
    raw === "power_user" ||
    raw === "at_risk" ||
    raw === "dormant"
  ) {
    return raw;
  }
  return "onboarding";
}

function normalizeSubscriptionStatus(
  raw: string | undefined | null
): SubscriptionStatus {
  if (
    raw === "none" ||
    raw === "active" ||
    raw === "trialing" ||
    raw === "past_due" ||
    raw === "canceled" ||
    raw === "comped"
  ) {
    return raw;
  }
  return "none";
}

const ADMIN_LAYOUT_CACHE_TTL_MS = 30_000;

export async function getUserPlatformRole(
  userId: string,
  email: string
): Promise<PlatformRole> {
  const cleanEmail = email.trim().toLowerCase();
  const mem = getAdminMemory();

  if (isLivePostgresMode()) {
    const cacheKey = isUuid(userId) ? userId : cleanEmail;
    const cachedAt = cacheKey ? mem.roleFetchedAtMs.get(cacheKey) ?? 0 : 0;
    const cachedRole =
      (cacheKey ? mem.userRolesByKey.get(cacheKey) : undefined) ??
      (cleanEmail ? mem.userRolesByKey.get(cleanEmail) : undefined);
    if (cachedRole && Date.now() - cachedAt < ADMIN_LAYOUT_CACHE_TTL_MS) {
      return cachedRole;
    }

    try {
      const db = getDb();
      if (isUuid(userId)) {
        const [byId] = await db
          .select({ platformRole: users.platformRole })
          .from(users)
          .where(eq(users.id, userId))
          .limit(1);
        if (byId) {
          const resolved = normalizePlatformRole(byId.platformRole);
          mem.userRolesByKey.set(userId, resolved);
          mem.roleFetchedAtMs.set(userId, Date.now());
          if (cleanEmail) {
            mem.userRolesByKey.set(cleanEmail, resolved);
            mem.roleFetchedAtMs.set(cleanEmail, Date.now());
          }
          return resolved;
        }
      }
      if (cleanEmail) {
        const [byEmail] = await db
          .select({ platformRole: users.platformRole })
          .from(users)
          .where(eq(users.email, cleanEmail))
          .limit(1);
        if (byEmail) {
          const resolved = normalizePlatformRole(byEmail.platformRole);
          mem.userRolesByKey.set(cleanEmail, resolved);
          mem.roleFetchedAtMs.set(cleanEmail, Date.now());
          return resolved;
        }
      }
    } catch (err) {
      logger.warn({ err }, "Failed to read users.platform_role from Postgres");
    }
  }

  return (
    mem.userRolesByKey.get(userId) ??
    mem.userRolesByKey.get(cleanEmail) ??
    "user"
  );
}

export async function setUserPlatformRole(input: {
  userId: string;
  email?: string;
  platformRole: PlatformRole;
}): Promise<void> {
  const mem = getAdminMemory();
  const nowMs = Date.now();
  mem.userRolesByKey.set(input.userId, input.platformRole);
  mem.roleFetchedAtMs.set(input.userId, nowMs);
  if (input.email) {
    const clean = input.email.trim().toLowerCase();
    mem.userRolesByKey.set(clean, input.platformRole);
    mem.roleFetchedAtMs.set(clean, nowMs);
  }

  if (isLivePostgresMode() && isUuid(input.userId)) {
    const db = getDb();
    await db
      .update(users)
      .set({ platformRole: input.platformRole })
      .where(eq(users.id, input.userId));
  }
}

export async function touchUserLastSeen(userId: string): Promise<void> {
  if (!userId) return;
  const mem = getAdminMemory();
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  mem.userLastSeenByUserId.set(userId, nowIso);

  if (!isLivePostgresMode() || !isUuid(userId)) return;

  const prevWrite = mem.lastSeenSqlWriteAtMs.get(userId) ?? 0;
  if (nowMs - prevWrite < 5 * 60_000) {
    return;
  }
  mem.lastSeenSqlWriteAtMs.set(userId, nowMs);

  try {
    const db = getDb();
    await db
      .update(users)
      .set({ lastSeenAt: new Date(nowMs) })
      .where(eq(users.id, userId));
  } catch (err) {
    logger.warn({ err, userId }, "Non-blocking touchUserLastSeen failed");
  }
}

export async function getWorkspaceGovernance(
  workspaceId: string
): Promise<WorkspaceGovernanceRecord> {
  const mem = getAdminMemory();
  const fallback: WorkspaceGovernanceRecord = mem.governanceByWorkspace.get(
    workspaceId
  ) ?? {
    workspaceId,
    status: "active",
    suspendedReason: null,
    suspendedAtIso: null,
    adminNotes: "",
    healthScore: null,
    frictionScore: 0,
    lifecycleStage: "onboarding",
  };

  if (isLivePostgresMode() && isUuid(workspaceId)) {
    const cachedGov = mem.governanceByWorkspace.get(workspaceId);
    const fetchedAt = mem.governanceFetchedAtMs.get(workspaceId) ?? 0;
    if (cachedGov && Date.now() - fetchedAt < ADMIN_LAYOUT_CACHE_TTL_MS) {
      return structuredClone(cachedGov);
    }

    try {
      const db = getDb();
      const [row] = await db
        .select({
          status: workspaces.status,
          suspendedReason: workspaces.suspendedReason,
          suspendedAt: workspaces.suspendedAt,
          adminNotes: workspaces.adminNotes,
          healthScore: workspaces.healthScore,
          frictionScore: workspaces.frictionScore,
          lifecycleStage: workspaces.lifecycleStage,
        })
        .from(workspaces)
        .where(eq(workspaces.id, workspaceId))
        .limit(1);

      if (row) {
        const resolved: WorkspaceGovernanceRecord = {
          workspaceId,
          status: row.status === "suspended" ? "suspended" : "active",
          suspendedReason: row.suspendedReason ?? null,
          suspendedAtIso: row.suspendedAt ? row.suspendedAt.toISOString() : null,
          adminNotes: row.adminNotes ?? "",
          healthScore: row.healthScore ?? null,
          frictionScore: row.frictionScore ?? 0,
          lifecycleStage: normalizeLifecycleStage(row.lifecycleStage),
        };
        mem.governanceByWorkspace.set(workspaceId, resolved);
        mem.governanceFetchedAtMs.set(workspaceId, Date.now());
        return structuredClone(resolved);
      }
    } catch (err) {
      logger.warn({ err, workspaceId }, "Failed to read workspace governance from Postgres");
    }
  }

  return structuredClone(fallback);
}

export async function updateWorkspaceGovernance(
  workspaceId: string,
  patch: Partial<
    Pick<
      WorkspaceGovernanceRecord,
      | "status"
      | "suspendedReason"
      | "suspendedAtIso"
      | "adminNotes"
      | "healthScore"
      | "frictionScore"
      | "lifecycleStage"
    >
  >
): Promise<WorkspaceGovernanceRecord> {
  const mem = getAdminMemory();
  const current = await getWorkspaceGovernance(workspaceId);
  const next: WorkspaceGovernanceRecord = {
    ...current,
    ...patch,
  };
  mem.governanceByWorkspace.set(workspaceId, next);
  mem.governanceFetchedAtMs.set(workspaceId, Date.now());

  if (isLivePostgresMode() && isUuid(workspaceId)) {
    const db = getDb();
    await db
      .update(workspaces)
      .set({
        status: next.status,
        suspendedReason: next.suspendedReason,
        suspendedAt: next.suspendedAtIso ? new Date(next.suspendedAtIso) : null,
        adminNotes: next.adminNotes || null,
        healthScore: next.healthScore,
        frictionScore: next.frictionScore,
        lifecycleStage: next.lifecycleStage,
        updatedAt: new Date(),
      })
      .where(eq(workspaces.id, workspaceId));
  }

  return structuredClone(next);
}

export async function listFeatureFlags(): Promise<FeatureFlagRecord[]> {
  const mem = getAdminMemory();

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db.select().from(featureFlags);
      const merged = new Map<string, FeatureFlagRecord>();
      for (const [k, v] of mem.featureFlags.entries()) {
        merged.set(k, structuredClone(v));
      }
      for (const row of rows) {
        const parsed: FeatureFlagRecord = {
          key: row.key,
          description: row.description,
          enabled: row.enabled,
          allowedPlans: (row.allowedPlans ?? []).filter(
            (p): p is PlanTier => p === "free" || p === "pro" || p === "team"
          ),
          allowedWorkspaceIds: [...(row.allowedWorkspaceIds ?? [])],
          configJson: row.configJson ?? {},
          updatedBy: row.updatedBy ?? null,
          updatedAtIso: row.updatedAt.toISOString(),
        };
        merged.set(row.key, parsed);
        mem.featureFlags.set(row.key, parsed);
      }
      return Array.from(merged.values()).sort((a, b) =>
        a.key.localeCompare(b.key)
      );
    } catch (err) {
      logger.warn({ err }, "Failed to list feature_flags from Postgres");
    }
  }

  return Array.from(mem.featureFlags.values())
    .map((f) => structuredClone(f))
    .sort((a, b) => a.key.localeCompare(b.key));
}

export async function getFeatureFlag(
  key: string
): Promise<FeatureFlagRecord | null> {
  const mem = getAdminMemory();

  if (isLivePostgresMode()) {
    const cachedFlag = mem.featureFlags.get(key);
    const fetchedAt = mem.flagFetchedAtMs.get(key) ?? 0;
    if (cachedFlag && Date.now() - fetchedAt < ADMIN_LAYOUT_CACHE_TTL_MS) {
      return structuredClone(cachedFlag);
    }

    try {
      const db = getDb();
      const [row] = await db
        .select()
        .from(featureFlags)
        .where(eq(featureFlags.key, key))
        .limit(1);
      if (row) {
        const parsed: FeatureFlagRecord = {
          key: row.key,
          description: row.description,
          enabled: row.enabled,
          allowedPlans: (row.allowedPlans ?? []).filter(
            (p): p is PlanTier => p === "free" || p === "pro" || p === "team"
          ),
          allowedWorkspaceIds: [...(row.allowedWorkspaceIds ?? [])],
          configJson: row.configJson ?? {},
          updatedBy: row.updatedBy ?? null,
          updatedAtIso: row.updatedAt.toISOString(),
        };
        mem.featureFlags.set(row.key, parsed);
        mem.flagFetchedAtMs.set(row.key, Date.now());
        return structuredClone(parsed);
      }
      mem.flagFetchedAtMs.set(key, Date.now());
    } catch (err) {
      logger.warn({ err, key }, "Failed to read feature_flag from Postgres");
    }
  }

  const found = mem.featureFlags.get(key);
  return found ? structuredClone(found) : null;
}

export async function upsertFeatureFlag(
  input: Omit<FeatureFlagRecord, "updatedAtIso">
): Promise<FeatureFlagRecord> {
  const mem = getAdminMemory();
  const nowIso = new Date().toISOString();
  const record: FeatureFlagRecord = {
    ...input,
    updatedAtIso: nowIso,
  };
  mem.featureFlags.set(record.key, record);
  mem.flagFetchedAtMs.set(record.key, Date.now());

  if (isLivePostgresMode()) {
    const db = getDb();
    await db
      .insert(featureFlags)
      .values({
        key: record.key,
        description: record.description,
        enabled: record.enabled,
        allowedPlans: record.allowedPlans,
        allowedWorkspaceIds: record.allowedWorkspaceIds,
        configJson: record.configJson,
        updatedBy: record.updatedBy,
        updatedAt: new Date(nowIso),
      })
      .onConflictDoUpdate({
        target: featureFlags.key,
        set: {
          description: record.description,
          enabled: record.enabled,
          allowedPlans: record.allowedPlans,
          allowedWorkspaceIds: record.allowedWorkspaceIds,
          configJson: record.configJson,
          updatedBy: record.updatedBy,
          updatedAt: new Date(nowIso),
        },
      });
  }

  return structuredClone(record);
}

export async function appendAdminAuditLog(input: {
  adminUserId: string | null;
  adminEmail: string;
  action: string;
  targetWorkspaceId?: string | null;
  targetUserId?: string | null;
  reason?: string | null;
  beforeJson?: Record<string, unknown> | null;
  afterJson?: Record<string, unknown> | null;
  correlationId: string;
}): Promise<AdminAuditLogRecord> {
  const mem = getAdminMemory();
  const nowIso = new Date().toISOString();
  const record: AdminAuditLogRecord = {
    id: randomUUID(),
    adminUserId: input.adminUserId,
    adminEmail: input.adminEmail,
    action: input.action,
    targetWorkspaceId: input.targetWorkspaceId ?? null,
    targetUserId: input.targetUserId ?? null,
    reason: input.reason ?? null,
    beforeJson: input.beforeJson ?? null,
    afterJson: input.afterJson ?? null,
    correlationId: input.correlationId,
    createdAtIso: nowIso,
  };
  mem.adminAuditLogs.unshift(record);
  if (mem.adminAuditLogs.length > 500) {
    mem.adminAuditLogs.length = 500;
  }

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      await db.insert(adminAuditLog).values({
        id: record.id,
        adminUserId: isUuid(record.adminUserId) ? record.adminUserId : null,
        adminEmail: record.adminEmail,
        action: record.action,
        targetWorkspaceId: isUuid(record.targetWorkspaceId)
          ? record.targetWorkspaceId
          : null,
        targetUserId: isUuid(record.targetUserId) ? record.targetUserId : null,
        reason: record.reason,
        beforeJson: record.beforeJson,
        afterJson: record.afterJson,
        correlationId: record.correlationId,
        createdAt: new Date(nowIso),
      });
    } catch (err) {
      logger.error({ err, action: record.action }, "Failed to persist admin_audit_log row");
    }
  }

  return structuredClone(record);
}

export async function listAdminAuditLogs(options?: {
  workspaceId?: string;
  action?: string;
  adminEmail?: string;
  limit?: number;
}): Promise<AdminAuditLogRecord[]> {
  const limit = Math.min(200, Math.max(1, options?.limit ?? 80));

  let items: AdminAuditLogRecord[] = [];
  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(adminAuditLog)
        .orderBy(desc(adminAuditLog.createdAt))
        .limit(300);
      items = rows.map((r) => ({
        id: r.id,
        adminUserId: r.adminUserId ?? null,
        adminEmail: r.adminEmail,
        action: r.action,
        targetWorkspaceId: r.targetWorkspaceId ?? null,
        targetUserId: r.targetUserId ?? null,
        reason: r.reason ?? null,
        beforeJson: r.beforeJson ?? null,
        afterJson: r.afterJson ?? null,
        correlationId: r.correlationId,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to query admin_audit_log from Postgres");
    }
  } else {
    items = getAdminMemory().adminAuditLogs.map((a) => structuredClone(a));
  }

  return items
    .filter((row) => {
      if (options?.workspaceId && row.targetWorkspaceId !== options.workspaceId) {
        return false;
      }
      if (
        options?.action &&
        !row.action.toLowerCase().includes(options.action.toLowerCase())
      ) {
        return false;
      }
      if (
        options?.adminEmail &&
        !row.adminEmail.toLowerCase().includes(options.adminEmail.toLowerCase())
      ) {
        return false;
      }
      return true;
    })
    .slice(0, limit);
}

export async function resolveSystemIncident(
  incidentId: string,
  resolved: boolean
): Promise<void> {
  const mem = getAdminMemory();
  const resolvedIso = resolved ? new Date().toISOString() : null;
  const local = mem.incidents.find((i) => i.id === incidentId);
  if (local) {
    local.resolvedAtIso = resolvedIso;
  }

  if (isLivePostgresMode() && isUuid(incidentId)) {
    const db = getDb();
    await db
      .update(systemIncidents)
      .set({ resolvedAt: resolvedIso ? new Date(resolvedIso) : null })
      .where(eq(systemIncidents.id, incidentId));
  }
}

// ============================================================================
// INTERNAL DATA LOADERS (LIVE SQL + FAKE MEMORY PARITY)
// ============================================================================

async function loadAiCallsSince(sinceDate: Date): Promise<AiCallTelemetryEvent[]> {
  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(aiCalls)
        .where(gte(aiCalls.createdAt, sinceDate))
        .orderBy(desc(aiCalls.createdAt))
        .limit(5000);
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId ?? null,
        correlationId: r.correlationId,
        task: r.task,
        model: r.model,
        promptVersion: r.promptVersion,
        inputTokens: r.inputTokens,
        outputTokens: r.outputTokens,
        costMicros: Number(r.costMicros ?? 0),
        latencyMs: r.latencyMs,
        succeeded: r.succeeded,
        errorCode: r.errorCode ?? null,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to read ai_calls from Postgres");
    }
  }

  const sinceMs = sinceDate.getTime();
  return getAdminMemory()
    .aiCalls.filter((c) => Date.parse(c.createdAtIso) >= sinceMs)
    .map((c) => structuredClone(c));
}

async function loadSystemIncidents(limit = 150): Promise<SystemIncidentRecord[]> {
  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(systemIncidents)
        .orderBy(desc(systemIncidents.createdAt))
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId ?? null,
        correlationId: r.correlationId,
        category:
          r.category === "PERMANENT" ||
          r.category === "QUOTA" ||
          r.category === "USER_ACTION_REQUIRED"
            ? r.category
            : "TRANSIENT",
        code: r.code ?? null,
        source: r.source ?? null,
        message: r.message,
        metadata: r.metadata ?? {},
        resolvedAtIso: r.resolvedAt ? r.resolvedAt.toISOString() : null,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to read system_incidents from Postgres");
    }
  }

  return getAdminMemory()
    .incidents.slice(0, limit)
    .map((i) => structuredClone(i));
}

async function loadWebhookEvents(limit = 120): Promise<PersistedWebhookEventRecord[]> {
  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(webhookEvents)
        .orderBy(desc(webhookEvents.createdAt))
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        provider: r.provider,
        externalEventId: r.externalEventId,
        payload: r.payload ?? {},
        processedAtIso: r.processedAt ? r.processedAt.toISOString() : null,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to read webhook_events from Postgres");
    }
  }

  return getAdminMemory()
    .webhooks.slice(0, limit)
    .map((w) => structuredClone(w));
}

function deriveLifecycleStage(input: {
  onboardingCompleted: boolean;
  postsTotal: number;
  postsPublished: number;
  lastSeenAtIso: string | null;
  createdAtIso: string;
}): LifecycleStage {
  const nowMs = Date.now();
  const createdMs = Date.parse(input.createdAtIso) || nowMs;
  const lastSeenMs = input.lastSeenAtIso ? Date.parse(input.lastSeenAtIso) : createdMs;
  const daysSinceSeen = (nowMs - lastSeenMs) / 86_400_000;

  if (!input.onboardingCompleted) {
    return (nowMs - createdMs) > 24 * 3600_000 ? "stuck" : "onboarding";
  }
  if (daysSinceSeen >= 14) return "dormant";
  if (daysSinceSeen >= 5) return "at_risk";
  if (input.postsPublished >= 3 || input.postsTotal >= 8) return "power_user";
  if (input.postsTotal >= 1) return "activated";
  return "onboarding";
}

function collectFakeWorkspacesList(
  aiCalls30d: AiCallTelemetryEvent[]
): AdminWorkspaceListItem[] {
  const mem = getAdminMemory();
  const workspaceIds = new Set<string>();
  if (g.__btpWorkspaceCoreStore) {
    for (const id of g.__btpWorkspaceCoreStore.keys()) workspaceIds.add(id);
  }
  if (g.__btpOnboardingStore) {
    for (const id of g.__btpOnboardingStore.keys()) workspaceIds.add(id);
  }
  if (g.__btpPhase6Memory?.billingByWorkspace) {
    for (const id of g.__btpPhase6Memory.billingByWorkspace.keys()) {
      workspaceIds.add(id);
    }
  }
  if (workspaceIds.size === 0) {
    workspaceIds.add("00000000-0000-4000-a000-000000000002");
  }

  const aiByWs = new Map<string, { spendMicros: number; calls: number }>();
  for (const c of aiCalls30d) {
    if (!c.workspaceId) continue;
    const prev = aiByWs.get(c.workspaceId) ?? { spendMicros: 0, calls: 0 };
    prev.spendMicros += c.costMicros;
    prev.calls += 1;
    aiByWs.set(c.workspaceId, prev);
  }

  const out: AdminWorkspaceListItem[] = [];
  for (const wsId of workspaceIds) {
    const core = g.__btpWorkspaceCoreStore?.get(wsId);
    const ob = g.__btpOnboardingStore?.get(wsId);
    const wsPosts = g.__btpWorkspacePostsStore?.get(wsId) ?? [];
    const userMeta = g.__btpUserEmailByWorkspace?.get(wsId);
    const billing = getOrCreateWorkspaceBillingState(wsId);
    const usage = getWorkspaceMonthlyUsageSummary(wsId);
    const gov = mem.governanceByWorkspace.get(wsId);
    const ownerUserId =
      userMeta?.userId ?? core?.ownerUserId ?? ob?.ownerUserId ?? wsId;
    const ownerEmail = userMeta?.email ?? "arjun@brandtopost.com";
    const ownerName =
      userMeta?.fullName ??
      core?.brain.displayName ??
      ob?.fullName ??
      "Arjun Mehta";
    const role =
      mem.userRolesByKey.get(ownerUserId) ??
      mem.userRolesByKey.get(ownerEmail.toLowerCase()) ??
      (ownerEmail.toLowerCase() === "arjun@brandtopost.com"
        ? "superadmin"
        : "user");

    const aiStats = aiByWs.get(wsId) ?? { spendMicros: 0, calls: 0 };
    const createdAtIso = billing.updatedAtIso;
    const lastSeenAtIso =
      mem.userLastSeenByUserId.get(ownerUserId) ?? new Date().toISOString();
    const onboardingCompleted = ob?.onboardingCompleted ?? true;
    const postsPublished = wsPosts.filter((p) => p.status === "published").length;
    const postsScheduled = wsPosts.filter((p) => p.status === "scheduled").length;

    out.push({
      workspaceId: wsId,
      workspaceName: `${ownerName} · Personal`,
      ownerUserId,
      ownerEmail,
      ownerName,
      platformRole: role,
      icpRole: ob?.icpRole ?? "founder",
      plan: billing.plan,
      subscriptionStatus: billing.subscriptionStatus ?? "none",
      status: gov?.status ?? "active",
      suspendedReason: gov?.suspendedReason ?? null,
      onboardingStep: ob?.onboardingStep ?? 8,
      onboardingCompleted,
      linkedinConnected: Boolean(
        ob?.linkedinAccount?.externalAccountId || core?.linkedinConnected
      ),
      companyBrandEnabled: Boolean(core?.brand.companyBrandEnabled),
      postsTotal: wsPosts.length,
      postsPublished,
      postsScheduled,
      visualsUsed: usage.visualsUsed,
      visualsLimit: usage.visualsLimit,
      bonusVisuals: billing.bonusVisuals ?? 0,
      callMinutesUsed: usage.callMinutesUsed,
      callMinutesLimit: usage.callMinutesLimit,
      bonusCallMinutes: billing.bonusCallMinutes ?? 0,
      aiSpendMicros30d: aiStats.spendMicros,
      aiCallsCount30d: aiStats.calls,
      healthScore: gov?.healthScore ?? (onboardingCompleted ? 82 : 45),
      frictionScore: gov?.frictionScore ?? 0,
      lifecycleStage:
        gov?.lifecycleStage ??
        deriveLifecycleStage({
          onboardingCompleted,
          postsTotal: wsPosts.length,
          postsPublished,
          lastSeenAtIso,
          createdAtIso,
        }),
      lastSeenAtIso,
      createdAtIso,
    });
  }

  return out;
}

async function loadAllWorkspacesList(
  aiCalls30d: AiCallTelemetryEvent[]
): Promise<AdminWorkspaceListItem[]> {
  if (!isLivePostgresMode()) {
    return collectFakeWorkspacesList(aiCalls30d);
  }

  const db = getDb();
  const periodMonth = formatUsagePeriodMonth(new Date());

  const [wsRows, userRows, settingsRows, socialRows, postRows, ledgerRows] =
    await Promise.all([
      db.select().from(workspaces).orderBy(desc(workspaces.createdAt)),
      db.select().from(users),
      db
        .select({
          workspaceId: workspaceSettings.workspaceId,
          monthlyVisualsLimit: workspaceSettings.monthlyVisualsLimit,
          monthlyCallMinutesLimit: workspaceSettings.monthlyCallMinutesLimit,
          bonusVisuals: workspaceSettings.bonusVisuals,
          bonusCallMinutes: workspaceSettings.bonusCallMinutes,
          subscriptionStatus: workspaceSettings.subscriptionStatus,
        })
        .from(workspaceSettings),
      db
        .select({
          workspaceId: socialAccounts.workspaceId,
          status: socialAccounts.status,
        })
        .from(socialAccounts),
      db
        .select({
          workspaceId: posts.workspaceId,
          status: posts.status,
          deletedAt: posts.deletedAt,
        })
        .from(posts),
      db
        .select()
        .from(usageLedger)
        .where(eq(usageLedger.periodMonth, periodMonth)),
    ]);

  const userById = new Map(userRows.map((u) => [u.id, u]));
  const settingsByWs = new Map(settingsRows.map((s) => [s.workspaceId, s]));
  const socialByWs = new Map(socialRows.map((s) => [s.workspaceId, s]));

  const postStatsByWs = new Map<
    string,
    { total: number; published: number; scheduled: number }
  >();
  for (const p of postRows) {
    if (p.deletedAt) continue;
    const st = postStatsByWs.get(p.workspaceId) ?? {
      total: 0,
      published: 0,
      scheduled: 0,
    };
    st.total += 1;
    if (p.status === "published") st.published += 1;
    if (p.status === "scheduled") st.scheduled += 1;
    postStatsByWs.set(p.workspaceId, st);
  }

  const ledgerByWs = new Map<
    string,
    { visuals: number; callSeconds: number }
  >();
  for (const row of ledgerRows) {
    const agg = ledgerByWs.get(row.workspaceId) ?? {
      visuals: 0,
      callSeconds: 0,
    };
    if (row.metric === "visual_generated") agg.visuals += row.quantity;
    if (row.metric === "call_seconds") agg.callSeconds += row.quantity;
    ledgerByWs.set(row.workspaceId, agg);
  }

  const aiByWs = new Map<string, { spendMicros: number; calls: number }>();
  for (const c of aiCalls30d) {
    if (!c.workspaceId) continue;
    const prev = aiByWs.get(c.workspaceId) ?? { spendMicros: 0, calls: 0 };
    prev.spendMicros += c.costMicros;
    prev.calls += 1;
    aiByWs.set(c.workspaceId, prev);
  }

  return wsRows.map((ws) => {
    const owner = userById.get(ws.ownerUserId);
    const settings = settingsByWs.get(ws.id);
    const social = socialByWs.get(ws.id);
    const pStats = postStatsByWs.get(ws.id) ?? {
      total: 0,
      published: 0,
      scheduled: 0,
    };
    const sqlUsage = ledgerByWs.get(ws.id);
    const visualsUsed = sqlUsage?.visuals ?? 0;
    const callSecondsUsed = sqlUsage?.callSeconds ?? 0;
    const plan: PlanTier = ws.plan;
    const baseVisuals =
      settings?.monthlyVisualsLimit ?? PLAN_QUOTAS[plan].monthlyVisualsLimit;
    const baseCallMins =
      settings?.monthlyCallMinutesLimit ??
      PLAN_QUOTAS[plan].monthlyCallMinutesLimit;
    const bonusVisuals = settings?.bonusVisuals ?? 0;
    const bonusCallMinutes = settings?.bonusCallMinutes ?? 0;
    const aiStats = aiByWs.get(ws.id) ?? { spendMicros: 0, calls: 0 };
    const lastSeenAtIso = owner?.lastSeenAt
      ? owner.lastSeenAt.toISOString()
      : ws.updatedAt.toISOString();

    return {
      workspaceId: ws.id,
      workspaceName: ws.name,
      ownerUserId: ws.ownerUserId,
      ownerEmail: owner?.email ?? "unknown@brandtopost.local",
      ownerName: owner?.fullName ?? ws.name,
      platformRole: normalizePlatformRole(owner?.platformRole),
      icpRole: ws.icpRole,
      plan,
      subscriptionStatus: normalizeSubscriptionStatus(
        settings?.subscriptionStatus
      ),
      status: ws.status === "suspended" ? "suspended" : "active",
      suspendedReason: ws.suspendedReason ?? null,
      onboardingStep: ws.onboardingStep,
      onboardingCompleted: ws.onboardingCompleted,
      linkedinConnected: Boolean(social && social.status === "connected"),
      companyBrandEnabled: ws.companyBrandEnabled,
      postsTotal: pStats.total,
      postsPublished: pStats.published,
      postsScheduled: pStats.scheduled,
      visualsUsed,
      visualsLimit: baseVisuals + bonusVisuals,
      bonusVisuals,
      callMinutesUsed: Math.ceil(callSecondsUsed / 60),
      callMinutesLimit: baseCallMins + bonusCallMinutes,
      bonusCallMinutes,
      aiSpendMicros30d: aiStats.spendMicros,
      aiCallsCount30d: aiStats.calls,
      healthScore: ws.healthScore ?? null,
      frictionScore: ws.frictionScore ?? 0,
      lifecycleStage:
        ws.healthScore !== null && ws.lifecycleStage
          ? normalizeLifecycleStage(ws.lifecycleStage)
          : deriveLifecycleStage({
              onboardingCompleted: ws.onboardingCompleted,
              postsTotal: pStats.total,
              postsPublished: pStats.published,
              lastSeenAtIso,
              createdAtIso: ws.createdAt.toISOString(),
            }),
      lastSeenAtIso,
      createdAtIso: ws.createdAt.toISOString(),
    };
  });
}

function buildDailySeries(
  calls: AiCallTelemetryEvent[],
  rangeDays: 7 | 30 | 90
): Array<{
  dateIso: string;
  label: string;
  calls: number;
  tokens: number;
  costUsd: number;
  errors: number;
}> {
  const buckets = new Map<
    string,
    { calls: number; tokens: number; costMicros: number; errors: number }
  >();
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);

  const daysToPlot = Math.min(rangeDays, 30);
  const keys: string[] = [];
  for (let i = daysToPlot - 1; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    keys.push(key);
    buckets.set(key, { calls: 0, tokens: 0, costMicros: 0, errors: 0 });
  }

  for (const c of calls) {
    const key = c.createdAtIso.slice(0, 10);
    const b = buckets.get(key);
    if (!b) continue;
    b.calls += 1;
    b.tokens += c.inputTokens + c.outputTokens;
    b.costMicros += c.costMicros;
    if (!c.succeeded) b.errors += 1;
  }

  return keys.map((key) => {
    const b = buckets.get(key)!;
    return {
      dateIso: key,
      label: key.slice(5),
      calls: b.calls,
      tokens: b.tokens,
      costUsd: Number((b.costMicros / 1_000_000).toFixed(4)),
      errors: b.errors,
    };
  });
}

function computeP95(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(sorted.length * 0.95) - 1)
  );
  return Math.round(sorted[idx] ?? 0);
}

// ============================================================================
// ADMIN DASHBOARD QUERY FUNCTIONS
// ============================================================================

export async function listAdminWorkspaces(filters?: {
  search?: string;
  plan?: PlanTier | "all";
  status?: WorkspaceStatus | "all";
  onboarding?: "all" | "completed" | "incomplete";
  linkedin?: "all" | "connected" | "disconnected";
  sort?: "newest" | "spend" | "posts" | "last_seen";
  limit?: number;
}): Promise<AdminWorkspaceListItem[]> {
  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const aiCalls30d = await loadAiCallsSince(since30d);
  let rows = await loadAllWorkspacesList(aiCalls30d);

  const q = filters?.search?.trim().toLowerCase();
  if (q) {
    rows = rows.filter(
      (r) =>
        r.ownerEmail.toLowerCase().includes(q) ||
        r.ownerName.toLowerCase().includes(q) ||
        r.workspaceName.toLowerCase().includes(q) ||
        r.workspaceId.toLowerCase().includes(q) ||
        r.icpRole.toLowerCase().includes(q)
    );
  }
  if (filters?.plan && filters.plan !== "all") {
    rows = rows.filter((r) => r.plan === filters.plan);
  }
  if (filters?.status && filters.status !== "all") {
    rows = rows.filter((r) => r.status === filters.status);
  }
  if (filters?.onboarding === "completed") {
    rows = rows.filter((r) => r.onboardingCompleted);
  } else if (filters?.onboarding === "incomplete") {
    rows = rows.filter((r) => !r.onboardingCompleted);
  }
  if (filters?.linkedin === "connected") {
    rows = rows.filter((r) => r.linkedinConnected);
  } else if (filters?.linkedin === "disconnected") {
    rows = rows.filter((r) => !r.linkedinConnected);
  }

  const sort = filters?.sort ?? "newest";
  rows.sort((a, b) => {
    if (sort === "spend") return b.aiSpendMicros30d - a.aiSpendMicros30d;
    if (sort === "posts") return b.postsTotal - a.postsTotal;
    if (sort === "last_seen") {
      return (b.lastSeenAtIso ?? "").localeCompare(a.lastSeenAtIso ?? "");
    }
    return b.createdAtIso.localeCompare(a.createdAtIso);
  });

  return rows.slice(0, filters?.limit ?? 200);
}

export async function getAdminWorkspaceDetail(
  workspaceId: string
): Promise<AdminWorkspaceDetailDto | null> {
  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const [aiCalls30d, allIncidents, allAudits] = await Promise.all([
    loadAiCallsSince(since30d),
    loadSystemIncidents(100),
    listAdminAuditLogs({ workspaceId, limit: 30 }),
  ]);

  const allWorkspaces = await loadAllWorkspacesList(aiCalls30d);
  const summary = allWorkspaces.find((w) => w.workspaceId === workspaceId);
  if (!summary) return null;

  const wsAiCalls = aiCalls30d.filter((c) => c.workspaceId === workspaceId);
  const taskAgg = new Map<
    string,
    {
      task: string;
      calls: number;
      inputTokens: number;
      outputTokens: number;
      costMicros: number;
    }
  >();
  for (const c of wsAiCalls) {
    const cur = taskAgg.get(c.task) ?? {
      task: c.task,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 0,
    };
    cur.calls += 1;
    cur.inputTokens += c.inputTokens;
    cur.outputTokens += c.outputTokens;
    cur.costMicros += c.costMicros;
    taskAgg.set(c.task, cur);
  }

  const recentIncidents = allIncidents
    .filter((i) => i.workspaceId === workspaceId)
    .slice(0, 20);

  if (!isLivePostgresMode()) {
    const core = g.__btpWorkspaceCoreStore?.get(workspaceId);
    const ob = g.__btpOnboardingStore?.get(workspaceId);
    const wsPosts = g.__btpWorkspacePostsStore?.get(workspaceId) ?? [];
    const billing = getOrCreateWorkspaceBillingState(workspaceId);
    const gov = await getWorkspaceGovernance(workspaceId);
    const mcpConns = listWorkspaceMcpConnections(workspaceId);

    return {
      summary,
      timezone: core?.timezone ?? "America/New_York",
      adminNotes: gov.adminNotes,
      suspendedAtIso: gov.suspendedAtIso,
      stripeCustomerId: billing.stripeCustomerId,
      stripeSubscriptionId: billing.stripeSubscriptionId,
      currentPeriodEndIso: billing.currentPeriodEndIso ?? null,
      linkedinProfile: ob?.linkedinAccount
        ? {
            displayName: ob.linkedinAccount.displayName,
            linkedinSlug: ob.linkedinAccount.linkedinSlug ?? null,
            headline: ob.linkedinAccount.headline ?? null,
            status: "connected",
          }
        : null,
      brandDna: core
        ? {
            websiteUrl: core.brand.websiteUrl || null,
            crawlStatus: core.brand.crawlStatus,
            primaryHex: core.brand.primaryHex,
          }
        : null,
      mcpConnections: mcpConns.map((c) => ({
        id: c.id,
        clientName: c.clientName,
        scopes: c.scopes,
        lastUsedAtIso: c.lastUsedAtIso,
        createdAtIso: c.createdAtIso,
      })),
      aiSpendByTask: Array.from(taskAgg.values()).sort(
        (a, b) => b.costMicros - a.costMicros
      ),
      recentPosts: wsPosts.slice(0, 20).map((p) => ({
        id: p.id,
        status: p.status,
        sourceKind: p.sourceKind,
        visualStatus: p.visualStatus,
        visualFormat: p.visualFormat,
        bodyPreview: p.bodyText.slice(0, 140),
        scheduledForIso: p.scheduledForIso ?? null,
        publishedAtIso: p.publishedAtIso ?? null,
        createdAtIso: p.createdAtIso,
      })),
      recentIncidents,
      recentAuditLogs: allAudits,
    };
  }

  const db = getDb();
  const [wsRow] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId))
    .limit(1);
  const [settingsRow] = await db
    .select()
    .from(workspaceSettings)
    .where(eq(workspaceSettings.workspaceId, workspaceId))
    .limit(1);
  const [socialRow] = await db
    .select()
    .from(socialAccounts)
    .where(eq(socialAccounts.workspaceId, workspaceId))
    .limit(1);
  const [brandRow] = await db
    .select()
    .from(brandDna)
    .where(eq(brandDna.workspaceId, workspaceId))
    .limit(1);
  const wsPostRows = await db
    .select()
    .from(posts)
    .where(eq(posts.workspaceId, workspaceId))
    .orderBy(desc(posts.createdAt))
    .limit(20);
  const mcpRows = await db
    .select()
    .from(mcpTokens)
    .where(eq(mcpTokens.workspaceId, workspaceId))
    .orderBy(desc(mcpTokens.createdAt))
    .limit(20);

  return {
    summary,
    timezone: wsRow?.timezone ?? "America/New_York",
    adminNotes: wsRow?.adminNotes ?? "",
    suspendedAtIso: wsRow?.suspendedAt ? wsRow.suspendedAt.toISOString() : null,
    stripeCustomerId: settingsRow?.stripeCustomerId ?? null,
    stripeSubscriptionId: settingsRow?.stripeSubscriptionId ?? null,
    currentPeriodEndIso: settingsRow?.currentPeriodEnd
      ? settingsRow.currentPeriodEnd.toISOString()
      : null,
    linkedinProfile: socialRow
      ? {
          displayName: socialRow.displayName,
          linkedinSlug: socialRow.linkedinSlug ?? null,
          headline: socialRow.headline ?? null,
          status: socialRow.status,
        }
      : null,
    brandDna: brandRow
      ? {
          websiteUrl: brandRow.websiteUrl ?? null,
          crawlStatus: brandRow.crawlStatus,
          primaryHex: brandRow.primaryHex,
        }
      : null,
    mcpConnections: mcpRows
      .filter((t) => !t.revokedAt)
      .map((t) => ({
        id: t.id,
        clientName: t.clientName,
        scopes: t.scopes,
        lastUsedAtIso: t.lastUsedAt ? t.lastUsedAt.toISOString() : null,
        createdAtIso: t.createdAt.toISOString(),
      })),
    aiSpendByTask: Array.from(taskAgg.values()).sort(
      (a, b) => b.costMicros - a.costMicros
    ),
    recentPosts: wsPostRows
      .filter((p) => !p.deletedAt)
      .map((p) => ({
        id: p.id,
        status: p.status,
        sourceKind: p.sourceKind,
        visualStatus: p.visualStatus,
        visualFormat: p.visualFormat,
        bodyPreview: p.bodyText.slice(0, 140),
        scheduledForIso: p.scheduledFor ? p.scheduledFor.toISOString() : null,
        publishedAtIso: p.publishedAt ? p.publishedAt.toISOString() : null,
        createdAtIso: p.createdAt.toISOString(),
      })),
    recentIncidents,
    recentAuditLogs: allAudits,
  };
}

export async function getAdminOverviewSnapshot(
  rangeDays: 7 | 30 | 90 = 30
): Promise<AdminOverviewDto> {
  const nowMs = Date.now();
  const sinceRange = new Date(nowMs - rangeDays * 86_400_000);
  const since24h = nowMs - 86_400_000;
  const since7d = nowMs - 7 * 86_400_000;
  const since30d = nowMs - 30 * 86_400_000;

  const [rangeAiCalls, incidents, webhooks, audits, waitlistStats] =
    await Promise.all([
      loadAiCallsSince(sinceRange),
      loadSystemIncidents(100),
      loadWebhookEvents(60),
      listAdminAuditLogs({ limit: 30 }),
      getWaitlistStats(),
    ]);

  const aiCalls30d =
    rangeDays >= 30
      ? rangeAiCalls.filter((c) => Date.parse(c.createdAtIso) >= since30d)
      : await loadAiCallsSince(new Date(since30d));
  const wsList = await loadAllWorkspacesList(aiCalls30d);

  const uniqueUsers = new Set(wsList.map((w) => w.ownerUserId));
  let dau = 0;
  let wau = 0;
  let mau = 0;
  let freeWorkspaces = 0;
  let proWorkspaces = 0;
  let teamWorkspaces = 0;
  let suspendedWorkspaces = 0;
  let stuckOnboardingCount = 0;

  for (const w of wsList) {
    const seenMs = w.lastSeenAtIso ? Date.parse(w.lastSeenAtIso) : 0;
    if (seenMs >= since24h) dau += 1;
    if (seenMs >= since7d) wau += 1;
    if (seenMs >= since30d) mau += 1;

    if (w.plan === "pro") proWorkspaces += 1;
    else if (w.plan === "team") teamWorkspaces += 1;
    else freeWorkspaces += 1;

    if (w.status === "suspended") suspendedWorkspaces += 1;
    if (w.lifecycleStage === "stuck") stuckOnboardingCount += 1;
  }

  const paidWorkspaces = proWorkspaces + teamWorkspaces;
  const estimatedMrrUsd =
    proWorkspaces * PLAN_PRICING_USD_MONTHLY.pro +
    teamWorkspaces * PLAN_PRICING_USD_MONTHLY.team;
  const estimatedArrUsd = estimatedMrrUsd * 12;

  const mtdPrefix = formatUsagePeriodMonth(new Date());
  const mtdCalls = aiCalls30d.filter((c) =>
    c.createdAtIso.startsWith(mtdPrefix)
  );
  const aiSpendMtdMicros = mtdCalls.reduce((s, c) => s + c.costMicros, 0);
  const aiSpendMtdUsd = Number((aiSpendMtdMicros / 1_000_000).toFixed(4));
  const aiTokensMtd = mtdCalls.reduce(
    (s, c) => s + c.inputTokens + c.outputTokens,
    0
  );
  const grossMarginPct =
    estimatedMrrUsd > 0
      ? Number(
          (((estimatedMrrUsd - aiSpendMtdUsd) / estimatedMrrUsd) * 100).toFixed(
            1
          )
        )
      : 0;

  const calls24h = rangeAiCalls.filter(
    (c) => Date.parse(c.createdAtIso) >= since24h
  );
  const failed24h = calls24h.filter((c) => !c.succeeded).length;
  const aiErrorRate24hPct =
    calls24h.length > 0
      ? Number(((failed24h / calls24h.length) * 100).toFixed(1))
      : 0;
  const aiAvgLatency24hMs =
    calls24h.length > 0
      ? Math.round(
          calls24h.reduce((s, c) => s + c.latencyMs, 0) / calls24h.length
        )
      : 0;

  let failedPublishes24h = 0;
  let visualDegradedCount = 0;
  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const recentPosts = await db
        .select({
          status: posts.status,
          visualStatus: posts.visualStatus,
          updatedAt: posts.updatedAt,
        })
        .from(posts)
        .where(gte(posts.updatedAt, new Date(since24h)));
      failedPublishes24h = recentPosts.filter(
        (p) => p.status === "failed"
      ).length;
      visualDegradedCount = recentPosts.filter(
        (p) => p.visualStatus === "degraded_text_only"
      ).length;
    } catch {
      // ignore non-fatal
    }
  } else if (g.__btpWorkspacePostsStore) {
    for (const list of g.__btpWorkspacePostsStore.values()) {
      for (const p of list) {
        if (p.status === "failed") failedPublishes24h += 1;
        if (p.visualStatus === "degraded_text_only") visualDegradedCount += 1;
      }
    }
  }

  const topSpendWorkspaces = [...wsList]
    .sort((a, b) => b.aiSpendMicros30d - a.aiSpendMicros30d)
    .slice(0, 8)
    .map((w) => {
      const rev = PLAN_PRICING_USD_MONTHLY[w.plan];
      const spendUsd = Number((w.aiSpendMicros30d / 1_000_000).toFixed(4));
      return {
        workspaceId: w.workspaceId,
        workspaceName: w.workspaceName,
        ownerEmail: w.ownerEmail,
        plan: w.plan,
        monthlyRevenueUsd: rev,
        spendUsd,
        calls: w.aiCallsCount30d,
        marginUsd: Number((rev - spendUsd).toFixed(2)),
      };
    });

  const recentActivity: AdminOverviewDto["recentActivity"] = [
    ...audits.slice(0, 8).map((a) => ({
      id: `audit_${a.id}`,
      kind: "admin_audit" as const,
      title: `${a.adminEmail} · ${a.action}`,
      detail: a.reason ?? "Admin configuration updated",
      severity: "info" as const,
      timestampIso: a.createdAtIso,
      href: a.targetWorkspaceId
        ? `/admin/users/${a.targetWorkspaceId}`
        : "/admin/settings",
    })),
    ...incidents.slice(0, 8).map((i) => ({
      id: `inc_${i.id}`,
      kind: "incident" as const,
      title: `${i.category}${i.code ? ` · ${i.code}` : ""}`,
      detail: i.message.slice(0, 140),
      severity:
        i.category === "PERMANENT"
          ? ("error" as const)
          : ("warn" as const),
      timestampIso: i.createdAtIso,
      href: "/admin/operations",
    })),
    ...webhooks.slice(0, 6).map((w) => ({
      id: `wh_${w.id}`,
      kind: "webhook" as const,
      title: `Webhook · ${w.provider}`,
      detail: `${w.externalEventId}`,
      severity: "info" as const,
      timestampIso: w.createdAtIso,
      href: "/admin/operations",
    })),
  ]
    .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso))
    .slice(0, 14);

  return {
    rangeDays,
    mode: isLivePostgresMode() ? "live" : "fake",
    kpis: {
      totalWorkspaces: wsList.length,
      totalUsers: uniqueUsers.size,
      dau,
      wau,
      mau,
      paidWorkspaces,
      freeWorkspaces,
      proWorkspaces,
      teamWorkspaces,
      suspendedWorkspaces,
      estimatedMrrUsd,
      estimatedArrUsd,
      aiSpendMtdUsd,
      aiTokensMtd,
      grossMarginPct,
      waitlistCount: waitlistStats.totalCount,
    },
    health: {
      failedPublishes24h,
      openIncidents: incidents.filter((i) => !i.resolvedAtIso).length,
      aiErrorRate24hPct,
      aiAvgLatency24hMs,
      stuckOnboardingCount,
      visualDegradedCount,
    },
    dailySeries: buildDailySeries(rangeAiCalls, rangeDays),
    topSpendWorkspaces,
    recentActivity,
  };
}

export async function getAdminBillingSnapshot(): Promise<AdminBillingSnapshotDto> {
  const since30d = new Date(Date.now() - 30 * 86_400_000);
  const [aiCalls30d, webhooks] = await Promise.all([
    loadAiCallsSince(since30d),
    loadWebhookEvents(80),
  ]);
  const wsList = await loadAllWorkspacesList(aiCalls30d);

  const planCounts = { free: 0, pro: 0, team: 0 };
  let pastDueCount = 0;
  let compedCount = 0;

  const stripeCustomerByWs = new Map<string, string | null>();
  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select({
          workspaceId: workspaceSettings.workspaceId,
          stripeCustomerId: workspaceSettings.stripeCustomerId,
        })
        .from(workspaceSettings);
      for (const r of rows) {
        stripeCustomerByWs.set(r.workspaceId, r.stripeCustomerId ?? null);
      }
    } catch {
      // ignore
    }
  } else {
    for (const w of wsList) {
      const b = getOrCreateWorkspaceBillingState(w.workspaceId);
      stripeCustomerByWs.set(w.workspaceId, b.stripeCustomerId);
    }
  }

  for (const w of wsList) {
    planCounts[w.plan] += 1;
    if (w.subscriptionStatus === "past_due") pastDueCount += 1;
    if (w.subscriptionStatus === "comped") compedCount += 1;
  }

  const paid = planCounts.pro + planCounts.team;
  const estimatedMrrUsd =
    planCounts.pro * PLAN_PRICING_USD_MONTHLY.pro +
    planCounts.team * PLAN_PRICING_USD_MONTHLY.team;
  const freeToPaidConversionPct =
    wsList.length > 0
      ? Number(((paid / wsList.length) * 100).toFixed(1))
      : 0;

  const customerMargins = wsList
    .map((w) => {
      const monthlyRevenueUsd =
        w.subscriptionStatus === "comped" ? 0 : PLAN_PRICING_USD_MONTHLY[w.plan];
      const aiCost30dUsd = Number((w.aiSpendMicros30d / 1_000_000).toFixed(4));
      const quotaPct = Math.round(
        (w.visualsUsed / Math.max(1, w.visualsLimit)) * 100
      );
      return {
        workspaceId: w.workspaceId,
        workspaceName: w.workspaceName,
        ownerEmail: w.ownerEmail,
        plan: w.plan,
        subscriptionStatus: w.subscriptionStatus,
        stripeCustomerId: stripeCustomerByWs.get(w.workspaceId) ?? null,
        monthlyRevenueUsd,
        aiCost30dUsd,
        netMarginUsd: Number((monthlyRevenueUsd - aiCost30dUsd).toFixed(2)),
        visualsUsed: w.visualsUsed,
        visualsLimit: w.visualsLimit,
        quotaPct,
      };
    })
    .sort((a, b) => a.netMarginUsd - b.netMarginUsd);

  const upgradeCandidates = wsList
    .map((w) => {
      const visPct = (w.visualsUsed / Math.max(1, w.visualsLimit)) * 100;
      const callPct =
        (w.callMinutesUsed / Math.max(1, w.callMinutesLimit)) * 100;
      return {
        workspaceId: w.workspaceId,
        workspaceName: w.workspaceName,
        ownerEmail: w.ownerEmail,
        plan: w.plan,
        visualsUsed: w.visualsUsed,
        visualsLimit: w.visualsLimit,
        callMinutesUsed: w.callMinutesUsed,
        callMinutesLimit: w.callMinutesLimit,
        quotaPct: Math.round(Math.max(visPct, callPct)),
      };
    })
    .filter((w) => w.quotaPct >= 80)
    .sort((a, b) => b.quotaPct - a.quotaPct);

  return {
    estimatedMrrUsd,
    estimatedArrUsd: estimatedMrrUsd * 12,
    freeToPaidConversionPct,
    pastDueCount,
    compedCount,
    planCounts,
    customerMargins,
    upgradeCandidates,
    recentStripeWebhooks: webhooks
      .filter((w) => w.provider === "stripe")
      .slice(0, 30),
  };
}

export async function getAdminAiUsageSnapshot(
  rangeDays: 7 | 30 | 90 = 30
): Promise<AdminAiUsageSnapshotDto> {
  const since = new Date(Date.now() - rangeDays * 86_400_000);
  const calls = await loadAiCallsSince(since);

  let succeededCalls = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let totalCostMicros = 0;
  let totalLatency = 0;
  const latencies: number[] = [];

  const byTaskMap = new Map<
    string,
    {
      calls: number;
      failed: number;
      inputTokens: number;
      outputTokens: number;
      costMicros: number;
      totalLatency: number;
    }
  >();
  const byModelMap = new Map<
    string,
    {
      calls: number;
      failed: number;
      inputTokens: number;
      outputTokens: number;
      costMicros: number;
      latencies: number[];
    }
  >();

  for (const c of calls) {
    if (c.succeeded) succeededCalls += 1;
    inputTokens += c.inputTokens;
    outputTokens += c.outputTokens;
    totalCostMicros += c.costMicros;
    totalLatency += c.latencyMs;
    latencies.push(c.latencyMs);

    const t = byTaskMap.get(c.task) ?? {
      calls: 0,
      failed: 0,
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 0,
      totalLatency: 0,
    };
    t.calls += 1;
    if (!c.succeeded) t.failed += 1;
    t.inputTokens += c.inputTokens;
    t.outputTokens += c.outputTokens;
    t.costMicros += c.costMicros;
    t.totalLatency += c.latencyMs;
    byTaskMap.set(c.task, t);

    const m = byModelMap.get(c.model) ?? {
      calls: 0,
      failed: 0,
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 0,
      latencies: [],
    };
    m.calls += 1;
    if (!c.succeeded) m.failed += 1;
    m.inputTokens += c.inputTokens;
    m.outputTokens += c.outputTokens;
    m.costMicros += c.costMicros;
    m.latencies.push(c.latencyMs);
    byModelMap.set(c.model, m);
  }

  const totalCalls = calls.length;
  const failedCalls = totalCalls - succeededCalls;

  return {
    rangeDays,
    totals: {
      calls: totalCalls,
      succeededCalls,
      failedCalls,
      successRatePct:
        totalCalls > 0
          ? Number(((succeededCalls / totalCalls) * 100).toFixed(1))
          : 100,
      inputTokens,
      outputTokens,
      totalTokens: inputTokens + outputTokens,
      totalCostUsd: Number((totalCostMicros / 1_000_000).toFixed(4)),
      avgLatencyMs: totalCalls > 0 ? Math.round(totalLatency / totalCalls) : 0,
      p95LatencyMs: computeP95(latencies),
    },
    dailySeries: buildDailySeries(calls, rangeDays),
    byTask: Array.from(byTaskMap.entries())
      .map(([task, v]) => ({
        task,
        calls: v.calls,
        inputTokens: v.inputTokens,
        outputTokens: v.outputTokens,
        costUsd: Number((v.costMicros / 1_000_000).toFixed(4)),
        avgLatencyMs: Math.round(v.totalLatency / Math.max(1, v.calls)),
        errorRatePct: Number(((v.failed / Math.max(1, v.calls)) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.costUsd - a.costUsd),
    byModel: Array.from(byModelMap.entries())
      .map(([model, v]) => ({
        model,
        calls: v.calls,
        inputTokens: v.inputTokens,
        outputTokens: v.outputTokens,
        costUsd: Number((v.costMicros / 1_000_000).toFixed(4)),
        avgLatencyMs: Math.round(
          v.latencies.reduce((s, n) => s + n, 0) / Math.max(1, v.latencies.length)
        ),
        p95LatencyMs: computeP95(v.latencies),
        errorRatePct: Number(((v.failed / Math.max(1, v.calls)) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.costUsd - a.costUsd),
    recentCalls: calls.slice(0, 120),
  };
}

function classifyProviderFromTask(task: string): string {
  if (task.startsWith("cf_browser")) return "Cloudflare Browser Run";
  if (task === "apify_scrape") return "Apify";
  if (task === "deepgram_transcribe") return "Deepgram Nova-3";
  if (task === "livekit_outbound_call") return "LiveKit SIP";
  if (task === "resend_email") return "Resend";
  return "Google Gemini";
}

export async function getAdminOperationsSnapshot(): Promise<AdminOperationsSnapshotDto> {
  const since24h = new Date(Date.now() - 86_400_000);
  const [calls24h, incidents, webhooks] = await Promise.all([
    loadAiCallsSince(since24h),
    loadSystemIncidents(120),
    loadWebhookEvents(80),
  ]);

  const wsList = await loadAllWorkspacesList(calls24h);
  const wsById = new Map(wsList.map((w) => [w.workspaceId, w]));

  const publishQueue: AdminOperationsSnapshotDto["publishQueue"] = [];
  const queueStatuses = new Set(["scheduled", "publishing", "retrying", "failed"]);

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const postRows = await db
        .select()
        .from(posts)
        .orderBy(desc(posts.updatedAt))
        .limit(200);
      for (const p of postRows) {
        if (p.deletedAt || !queueStatuses.has(p.status)) continue;
        const ws = wsById.get(p.workspaceId);
        publishQueue.push({
          postId: p.id,
          workspaceId: p.workspaceId,
          workspaceName: ws?.workspaceName ?? p.workspaceId.slice(0, 8),
          ownerEmail: ws?.ownerEmail ?? "",
          status: p.status,
          scheduledForIso: p.scheduledFor ? p.scheduledFor.toISOString() : null,
          bodyPreview: p.bodyText.slice(0, 140),
          visualStatus: p.visualStatus,
          updatedAtIso: p.updatedAt.toISOString(),
        });
      }
    } catch (err) {
      logger.warn({ err }, "Failed to read publish queue from Postgres");
    }
  } else if (g.__btpWorkspacePostsStore) {
    for (const [wsId, list] of g.__btpWorkspacePostsStore.entries()) {
      const ws = wsById.get(wsId);
      for (const p of list) {
        if (!queueStatuses.has(p.status)) continue;
        publishQueue.push({
          postId: p.id,
          workspaceId: wsId,
          workspaceName: ws?.workspaceName ?? wsId.slice(0, 8),
          ownerEmail: ws?.ownerEmail ?? "",
          status: p.status,
          scheduledForIso: p.scheduledForIso ?? null,
          bodyPreview: p.bodyText.slice(0, 140),
          visualStatus: p.visualStatus,
          updatedAtIso: p.updatedAtIso,
        });
      }
    }
  }

  const providerBuckets = new Map<
    string,
    { calls: number; errors: number; totalLatency: number }
  >([
    ["Google Gemini", { calls: 0, errors: 0, totalLatency: 0 }],
    ["Cloudflare Browser Run", { calls: 0, errors: 0, totalLatency: 0 }],
    ["Apify", { calls: 0, errors: 0, totalLatency: 0 }],
    ["Deepgram Nova-3", { calls: 0, errors: 0, totalLatency: 0 }],
    ["LiveKit SIP", { calls: 0, errors: 0, totalLatency: 0 }],
    ["Resend", { calls: 0, errors: 0, totalLatency: 0 }],
  ]);

  for (const c of calls24h) {
    const prov = classifyProviderFromTask(c.task);
    const b = providerBuckets.get(prov) ?? {
      calls: 0,
      errors: 0,
      totalLatency: 0,
    };
    b.calls += 1;
    if (!c.succeeded) b.errors += 1;
    b.totalLatency += c.latencyMs;
    providerBuckets.set(prov, b);
  }

  const providerHealth24h: AdminOperationsSnapshotDto["providerHealth24h"] =
    Array.from(providerBuckets.entries()).map(([provider, b]) => {
      const successRatePct =
        b.calls > 0
          ? Number((((b.calls - b.errors) / b.calls) * 100).toFixed(1))
          : 100;
      const status: "healthy" | "degraded" | "idle" =
        b.calls === 0
          ? "idle"
          : successRatePct < 92
            ? "degraded"
            : "healthy";
      return {
        provider,
        calls24h: b.calls,
        successRatePct,
        avgLatencyMs: b.calls > 0 ? Math.round(b.totalLatency / b.calls) : 0,
        errors24h: b.errors,
        status,
      };
    });

  const byCategory: Record<ErrorCategory, number> = {
    TRANSIENT: 0,
    PERMANENT: 0,
    QUOTA: 0,
    USER_ACTION_REQUIRED: 0,
  };
  let open = 0;
  let resolved = 0;
  for (const inc of incidents) {
    byCategory[inc.category] += 1;
    if (inc.resolvedAtIso) resolved += 1;
    else open += 1;
  }

  return {
    publishQueue: publishQueue.slice(0, 60),
    providerHealth24h,
    incidents,
    incidentCounts: { open, resolved, byCategory },
    webhooks,
  };
}

export function resetAdminMemoryStoreForTests(): void {
  g.__btpAdminMemoryStore = undefined;
}

import { randomUUID } from "node:crypto";
import {
  DEFAULT_NUDGE_RULES,
  WORKSPACE_FEATURE_AREAS,
  type WorkspaceFeatureAreaKey,
} from "@brandtopost/config";
import type {
  LifecycleStage,
  NudgeChannel,
  NudgeDeliveryStatus,
  NudgeTone,
  ProductEventCategory,
  ProductEventInput,
} from "@brandtopost/contracts";
import { createLogger } from "@brandtopost/observability";
import { and, desc, eq, gte } from "drizzle-orm";
import {
  listAdminWorkspaces,
  updateWorkspaceGovernance,
  type AdminWorkspaceListItem,
} from "./admin-store";
import { getDb } from "./client";
import { isLivePostgresMode } from "./postgres-sync";
import { nudgeDeliveries, nudgeRules, productEvents } from "./schema";

const logger = createLogger("packages/db:telemetry-store");

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(val: string | undefined | null): val is string {
  return Boolean(val && UUID_REGEX.test(val));
}

const DISALLOWED_PROP_KEYS = new Set([
  "body",
  "caption",
  "text",
  "draft",
  "content",
  "transcript",
  "password",
  "token",
  "secret",
  "email",
  "phone",
  "authorization",
  "cookie",
  "apikey",
]);

/**
 * Strips potentially sensitive or free-text fields from telemetry properties.
 * Keeps only structured semantics (booleans, finite numbers, short strings <= 120 chars).
 */
export function sanitizeTelemetryProperties(
  raw: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return {};
  const clean: Record<string, unknown> = {};
  let count = 0;
  for (const [k, v] of Object.entries(raw)) {
    if (count >= 20) break;
    const key = k.trim().slice(0, 60);
    if (!key) continue;
    const lower = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (DISALLOWED_PROP_KEYS.has(lower)) continue;

    if (typeof v === "boolean") {
      clean[key] = v;
      count += 1;
    } else if (typeof v === "number" && Number.isFinite(v)) {
      clean[key] = v;
      count += 1;
    } else if (typeof v === "string") {
      const trimmed = v.trim();
      if (trimmed.length > 0 && trimmed.length <= 120) {
        clean[key] = trimmed;
        count += 1;
      }
    }
  }
  return clean;
}

export function inferFeatureAreaFromPath(path: string): string {
  const clean = path.split("?")[0]?.trim() || "/";
  if (clean.startsWith("/onboarding")) return "onboarding";
  if (clean.startsWith("/posts")) return "posts";
  if (clean.startsWith("/voice")) return "voice";
  if (clean.startsWith("/inspiration")) return "inspiration";
  if (clean.startsWith("/styles")) return "styles";
  if (clean.startsWith("/calendar")) return "calendar";
  if (clean.startsWith("/team")) return "team";
  if (clean.startsWith("/brain")) return "brain";
  if (clean.startsWith("/company")) return "company";
  if (clean.startsWith("/analytics")) return "analytics";
  if (clean.startsWith("/billing")) return "billing";
  return "other";
}

// ============================================================================
// TYPES
// ============================================================================

export interface ProductEventRecord {
  id: string;
  workspaceId: string | null;
  userId: string | null;
  sessionId: string;
  eventName: string;
  category: ProductEventCategory;
  path: string;
  featureArea: string | null;
  properties: Record<string, unknown>;
  durationMs: number | null;
  createdAtIso: string;
}

export interface NudgeRuleRecord {
  key: string;
  name: string;
  description: string;
  channel: NudgeChannel;
  triggerType: string;
  enabled: boolean;
  priority: number;
  cooldownHours: number;
  targetPaths: string[];
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  tone: NudgeTone;
  goalEvent: string;
  updatedBy: string | null;
  updatedAtIso: string;
}

export interface NudgeDeliveryRecord {
  id: string;
  workspaceId: string;
  userId: string | null;
  ruleKey: string;
  channel: NudgeChannel;
  sessionId: string | null;
  path: string | null;
  status: NudgeDeliveryStatus;
  metadata: Record<string, unknown>;
  shownAtIso: string;
  interactedAtIso: string | null;
  convertedAtIso: string | null;
}

export interface WorkspaceBehaviorSummary {
  workspaceId: string;
  totalEvents30d: number;
  totalEvents7d: number;
  lastEventAtIso: string | null;
  visitedStudios30d: string[];
  visitedStudios7d: string[];
  postsViews7d: number;
  visualRegens24h: number;
  frictionEvents24h: number;
  frictionEvents7d: number;
  frictionByType7d: Record<string, number>;
  onboardingStep3DwellMs: number;
  recentErrorCount15m: number;
}

export interface AdminProductAnalyticsOverviewDto {
  generatedAtIso: string;
  rangeDays: 7 | 30 | 90;
  kpis: {
    totalEvents: number;
    trackedWorkspaces: number;
    avgHealthScore: number;
    activationRatePct: number;
    frictionSignals7d: number;
    pqlUpgradeCandidates: number;
  };
  onboardingFunnel: Array<{
    step: number;
    label: string;
    workspacesReached: number;
    pctOfTotal: number;
    avgDwellSec: number;
  }>;
  coreLoopFunnel: Array<{
    stage: string;
    count: number;
    pctOfTotal: number;
  }>;
  featureAdoptionMatrix: Array<{
    key: WorkspaceFeatureAreaKey;
    label: string;
    path: string;
    discoveredWorkspaces: number;
    weeklyActiveWorkspaces: number;
    adoptionPct: number;
    totalEvents: number;
  }>;
  frictionBreakdown: Array<{
    eventName: string;
    label: string;
    count7d: number;
    affectedWorkspaces: number;
  }>;
  lifecycleDistribution: Array<{
    stage: LifecycleStage;
    count: number;
    pct: number;
  }>;
  strugglingWorkspaces: Array<{
    workspaceId: string;
    workspaceName: string;
    ownerEmail: string;
    plan: string;
    lifecycleStage: LifecycleStage;
    healthScore: number;
    frictionScore: number;
    frictionEvents7d: number;
    onboardingStep: number;
    onboardingCompleted: boolean;
    lastSeenAtIso: string | null;
  }>;
  dailyEventSeries: Array<{
    dateIso: string;
    label: string;
    events: number;
    friction: number;
  }>;
}

export interface AdminEngagementOverviewDto {
  generatedAtIso: string;
  kpis: {
    shown30d: number;
    clicked30d: number;
    dismissed30d: number;
    converted30d: number;
    emailed30d: number;
    ctrPct: number;
    conversionPct: number;
  };
  rules: Array<
    NudgeRuleRecord & {
      shown30d: number;
      clicked30d: number;
      dismissed30d: number;
      converted30d: number;
      emailed30d: number;
      ctrPct: number;
      conversionPct: number;
    }
  >;
  recentDeliveries: Array<
    NudgeDeliveryRecord & {
      workspaceName: string;
      ownerEmail: string;
      ruleName: string;
    }
  >;
}

// ============================================================================
// IN-MEMORY STORE (FAKE MODE + LIVE NON-BLOCKING CACHE)
// ============================================================================

interface TelemetryMemoryState {
  events: ProductEventRecord[];
  rules: Map<string, NudgeRuleRecord>;
  deliveries: NudgeDeliveryRecord[];
  seededDemo: boolean;
  pendingSqlPromises: Set<Promise<void>>;
}

const g = globalThis as typeof globalThis & {
  __btpTelemetryMemory?: TelemetryMemoryState;
};

function getTelemetryMemory(): TelemetryMemoryState {
  if (!g.__btpTelemetryMemory) {
    const rules = new Map<string, NudgeRuleRecord>();
    const nowIso = new Date().toISOString();
    for (const seed of DEFAULT_NUDGE_RULES) {
      rules.set(seed.key, {
        ...seed,
        targetPaths: [...seed.targetPaths],
        updatedBy: "system:default",
        updatedAtIso: nowIso,
      });
    }
    g.__btpTelemetryMemory = {
      events: [],
      rules,
      deliveries: [],
      seededDemo: false,
      pendingSqlPromises: new Set(),
    };
  }
  return g.__btpTelemetryMemory;
}

function trackPendingTelemetryWrite(promise: Promise<void>): void {
  const mem = getTelemetryMemory();
  mem.pendingSqlPromises.add(promise);
  void promise.finally(() => {
    mem.pendingSqlPromises.delete(promise);
  });
}

export async function flushPendingTelemetryWrites(): Promise<void> {
  const mem = getTelemetryMemory();
  if (mem.pendingSqlPromises.size === 0) return;
  await Promise.allSettled(Array.from(mem.pendingSqlPromises));
}

function ensureFakeTelemetrySeeded(): void {
  if (isLivePostgresMode()) return;
  const mem = getTelemetryMemory();
  if (mem.seededDemo) return;
  mem.seededDemo = true;

  const demoWsId = "00000000-0000-4000-a000-000000000001";
  const demoUserId = "00000000-0000-4000-a000-000000000002";
  const now = Date.now();
  const sess1 = "sess_demo_001";
  const sess2 = "sess_demo_002";

  const demoEvents: Array<Omit<ProductEventRecord, "id">> = [
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess1,
      eventName: "onboarding.step_completed",
      category: "onboarding",
      path: "/onboarding",
      featureArea: "onboarding",
      properties: { step: 1, icpRole: "founder" },
      durationMs: 14_000,
      createdAtIso: new Date(now - 52 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess1,
      eventName: "onboarding.step_completed",
      category: "onboarding",
      path: "/onboarding",
      featureArea: "onboarding",
      properties: { step: 3, linkedinConnected: true },
      durationMs: 32_000,
      createdAtIso: new Date(now - 51 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess1,
      eventName: "onboarding.completed",
      category: "activation",
      path: "/onboarding",
      featureArea: "onboarding",
      properties: { step: 8 },
      durationMs: 18_000,
      createdAtIso: new Date(now - 50 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "page.view",
      category: "navigation",
      path: "/posts",
      featureArea: "posts",
      properties: {},
      durationMs: 85_000,
      createdAtIso: new Date(now - 18 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "post.created",
      category: "activation",
      path: "/posts",
      featureArea: "posts",
      properties: { mode: "ai", format: "single" },
      durationMs: 4200,
      createdAtIso: new Date(now - 17 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "page.view",
      category: "navigation",
      path: "/calendar",
      featureArea: "calendar",
      properties: {},
      durationMs: 42_000,
      createdAtIso: new Date(now - 16 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "post.scheduled",
      category: "activation",
      path: "/calendar",
      featureArea: "calendar",
      properties: {},
      durationMs: null,
      createdAtIso: new Date(now - 15 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "page.view",
      category: "navigation",
      path: "/brain",
      featureArea: "brain",
      properties: {},
      durationMs: 28_000,
      createdAtIso: new Date(now - 4 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "visual.regenerated",
      category: "engagement",
      path: "/posts",
      featureArea: "posts",
      properties: { format: "single" },
      durationMs: 6500,
      createdAtIso: new Date(now - 2 * 3600_000).toISOString(),
    },
    {
      workspaceId: demoWsId,
      userId: demoUserId,
      sessionId: sess2,
      eventName: "friction.modal_abandoned",
      category: "friction",
      path: "/posts",
      featureArea: "posts",
      properties: { modalLabel: "new-post-composer" },
      durationMs: 26_000,
      createdAtIso: new Date(now - 70 * 60_000).toISOString(),
    },
  ];

  for (const e of demoEvents) {
    mem.events.unshift({ id: randomUUID(), ...e });
  }

  mem.deliveries.unshift({
    id: randomUUID(),
    workspaceId: demoWsId,
    userId: demoUserId,
    ruleKey: "draft_hoarder_schedule",
    channel: "in_app",
    sessionId: sess2,
    path: "/posts",
    status: "converted",
    metadata: { headline: "Your drafts are ready to ship" },
    shownAtIso: new Date(now - 17 * 3600_000).toISOString(),
    interactedAtIso: new Date(now - 16.5 * 3600_000).toISOString(),
    convertedAtIso: new Date(now - 15 * 3600_000).toISOString(),
  });
}

// ============================================================================
// NORMALIZERS
// ============================================================================

function normalizeEventCategory(raw: string | undefined | null): ProductEventCategory {
  if (
    raw === "navigation" ||
    raw === "onboarding" ||
    raw === "activation" ||
    raw === "engagement" ||
    raw === "friction" ||
    raw === "nudge" ||
    raw === "billing"
  ) {
    return raw;
  }
  return "navigation";
}

function normalizeNudgeChannel(raw: string | undefined | null): NudgeChannel {
  return raw === "email" ? "email" : "in_app";
}

function normalizeNudgeTone(raw: string | undefined | null): NudgeTone {
  if (
    raw === "cobalt" ||
    raw === "emerald" ||
    raw === "amber" ||
    raw === "neutral"
  ) {
    return raw;
  }
  return "cobalt";
}

function normalizeDeliveryStatus(
  raw: string | undefined | null
): NudgeDeliveryStatus {
  if (
    raw === "shown" ||
    raw === "clicked" ||
    raw === "dismissed" ||
    raw === "converted" ||
    raw === "emailed"
  ) {
    return raw;
  }
  return "shown";
}

// ============================================================================
// PRODUCT EVENTS INGESTION & QUERIES
// ============================================================================

export async function recordProductEventsBatch(input: {
  workspaceId: string | null;
  userId: string | null;
  events: ProductEventInput[];
}): Promise<{ accepted: number }> {
  if (input.events.length === 0) return { accepted: 0 };

  ensureFakeTelemetrySeeded();
  const mem = getTelemetryMemory();
  const nowIso = new Date().toISOString();

  const records: ProductEventRecord[] = input.events.map((ev) => ({
    id: randomUUID(),
    workspaceId: input.workspaceId,
    userId: input.userId,
    sessionId: ev.sessionId.slice(0, 80),
    eventName: ev.eventName.slice(0, 80),
    category: ev.category,
    path: ev.path.split("?")[0]?.slice(0, 160) || "/",
    featureArea: ev.featureArea?.slice(0, 40) ?? inferFeatureAreaFromPath(ev.path),
    properties: sanitizeTelemetryProperties(ev.properties),
    durationMs: typeof ev.durationMs === "number" ? ev.durationMs : null,
    createdAtIso: ev.clientTimestampIso ?? nowIso,
  }));

  for (const r of records) {
    mem.events.unshift(r);
  }
  if (mem.events.length > 4000) {
    mem.events.length = 4000;
  }

  // Non-blocking SQL persistence + goal conversion attribution
  if (isLivePostgresMode()) {
    const p = (async () => {
      try {
        const db = getDb();
        await db
          .insert(productEvents)
          .values(
            records.map((r) => ({
              id: r.id,
              workspaceId: isUuid(r.workspaceId) ? r.workspaceId : null,
              userId: isUuid(r.userId) ? r.userId : null,
              sessionId: r.sessionId,
              eventName: r.eventName,
              category: r.category,
              path: r.path,
              featureArea: r.featureArea,
              properties: r.properties,
              durationMs: r.durationMs,
              createdAt: new Date(r.createdAtIso),
            }))
          )
          .onConflictDoNothing();
      } catch (err) {
        logger.warn({ err }, "Non-blocking product_events SQL insert skipped");
      }
    })();
    trackPendingTelemetryWrite(p);
  }

  // Goal conversion attribution for any matching nudge rules
  if (input.workspaceId) {
    const firedNames = new Set(records.map((r) => r.eventName));
    void attributeGoalConversionsForEvents(input.workspaceId, firedNames);
  }

  return { accepted: records.length };
}

async function attributeGoalConversionsForEvents(
  workspaceId: string,
  firedEventNames: Set<string>
): Promise<void> {
  if (firedEventNames.size === 0) return;
  try {
    const rules = await listNudgeRules();
    const matchingRuleKeys = new Set(
      rules
        .filter((r) => firedEventNames.has(r.goalEvent))
        .map((r) => r.key)
    );
    if (matchingRuleKeys.size === 0) return;

    const cutoffMs = Date.now() - 72 * 3600_000;
    const nowIso = new Date().toISOString();
    const mem = getTelemetryMemory();

    for (const d of mem.deliveries) {
      if (
        d.workspaceId === workspaceId &&
        matchingRuleKeys.has(d.ruleKey) &&
        (d.status === "shown" || d.status === "clicked" || d.status === "emailed") &&
        Date.parse(d.shownAtIso) >= cutoffMs
      ) {
        d.status = "converted";
        d.convertedAtIso = nowIso;
      }
    }

    if (isLivePostgresMode() && isUuid(workspaceId)) {
      const db = getDb();
      const recent = await db
        .select()
        .from(nudgeDeliveries)
        .where(
          and(
            eq(nudgeDeliveries.workspaceId, workspaceId),
            gte(nudgeDeliveries.shownAt, new Date(cutoffMs))
          )
        );
      for (const row of recent) {
        if (
          matchingRuleKeys.has(row.ruleKey) &&
          (row.status === "shown" ||
            row.status === "clicked" ||
            row.status === "emailed")
        ) {
          await db
            .update(nudgeDeliveries)
            .set({ status: "converted", convertedAt: new Date(nowIso) })
            .where(eq(nudgeDeliveries.id, row.id));
        }
      }
    }
  } catch (err) {
    logger.warn({ err, workspaceId }, "Non-blocking nudge conversion attribution skipped");
  }
}

export async function listWorkspaceProductEvents(
  workspaceId: string,
  limit = 40
): Promise<ProductEventRecord[]> {
  ensureFakeTelemetrySeeded();
  if (isLivePostgresMode() && isUuid(workspaceId)) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(productEvents)
        .where(eq(productEvents.workspaceId, workspaceId))
        .orderBy(desc(productEvents.createdAt))
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId ?? null,
        userId: r.userId ?? null,
        sessionId: r.sessionId,
        eventName: r.eventName,
        category: normalizeEventCategory(r.category),
        path: r.path,
        featureArea: r.featureArea ?? null,
        properties: r.properties ?? {},
        durationMs: r.durationMs ?? null,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err, workspaceId }, "Failed to read product_events from Postgres");
    }
  }

  const mem = getTelemetryMemory();
  return mem.events
    .filter((e) => e.workspaceId === workspaceId)
    .sort((a, b) => Date.parse(b.createdAtIso) - Date.parse(a.createdAtIso))
    .slice(0, limit);
}

export async function getWorkspaceBehaviorSummary(
  workspaceId: string
): Promise<WorkspaceBehaviorSummary> {
  ensureFakeTelemetrySeeded();
  const now = Date.now();
  const cutoff30d = now - 30 * 86_400_000;
  const cutoff7d = now - 7 * 86_400_000;
  const cutoff24h = now - 24 * 3600_000;
  const cutoff15m = now - 15 * 60_000;

  let events: ProductEventRecord[] = [];
  if (isLivePostgresMode() && isUuid(workspaceId)) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(productEvents)
        .where(
          and(
            eq(productEvents.workspaceId, workspaceId),
            gte(productEvents.createdAt, new Date(cutoff30d))
          )
        )
        .orderBy(desc(productEvents.createdAt))
        .limit(1000);
      events = rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId ?? null,
        userId: r.userId ?? null,
        sessionId: r.sessionId,
        eventName: r.eventName,
        category: normalizeEventCategory(r.category),
        path: r.path,
        featureArea: r.featureArea ?? null,
        properties: r.properties ?? {},
        durationMs: r.durationMs ?? null,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err, workspaceId }, "Failed to query workspace behavior summary");
    }
  } else {
    const mem = getTelemetryMemory();
    events = mem.events.filter(
      (e) => e.workspaceId === workspaceId && Date.parse(e.createdAtIso) >= cutoff30d
    );
  }

  const visited30d = new Set<string>();
  const visited7d = new Set<string>();
  const frictionByType7d: Record<string, number> = {};
  let totalEvents7d = 0;
  let postsViews7d = 0;
  let visualRegens24h = 0;
  let frictionEvents24h = 0;
  let frictionEvents7d = 0;
  let onboardingStep3DwellMs = 0;
  let recentErrorCount15m = 0;

  const studioKeys = new Set<string>(WORKSPACE_FEATURE_AREAS.map((f) => f.key));

  for (const e of events) {
    const ts = Date.parse(e.createdAtIso);
    const area = e.featureArea ?? inferFeatureAreaFromPath(e.path);
    if (studioKeys.has(area)) {
      visited30d.add(area);
      if (ts >= cutoff7d) visited7d.add(area);
    }
    if (ts >= cutoff7d) {
      totalEvents7d += 1;
      if (e.eventName === "page.view" && area === "posts") {
        postsViews7d += 1;
      }
      if (e.category === "friction" || e.eventName.startsWith("friction.")) {
        frictionEvents7d += 1;
        frictionByType7d[e.eventName] = (frictionByType7d[e.eventName] ?? 0) + 1;
      }
    }
    if (ts >= cutoff24h) {
      if (e.eventName === "visual.regenerated") {
        visualRegens24h += 1;
      }
      if (e.category === "friction" || e.eventName.startsWith("friction.")) {
        frictionEvents24h += 1;
      }
    }
    if (ts >= cutoff15m) {
      if (
        e.category === "friction" ||
        e.eventName === "friction.post_error_exit" ||
        e.eventName === "friction.rage_click"
      ) {
        recentErrorCount15m += 1;
      }
    }
    if (
      (e.eventName === "onboarding.step_viewed" ||
        e.eventName === "onboarding.step_dwell") &&
      Number(e.properties?.step) === 3 &&
      typeof e.durationMs === "number"
    ) {
      onboardingStep3DwellMs = Math.max(onboardingStep3DwellMs, e.durationMs);
    }
  }

  return {
    workspaceId,
    totalEvents30d: events.length,
    totalEvents7d,
    lastEventAtIso: events[0]?.createdAtIso ?? null,
    visitedStudios30d: Array.from(visited30d),
    visitedStudios7d: Array.from(visited7d),
    postsViews7d,
    visualRegens24h,
    frictionEvents24h,
    frictionEvents7d,
    frictionByType7d,
    onboardingStep3DwellMs,
    recentErrorCount15m,
  };
}

// ============================================================================
// NUDGE RULES & DELIVERIES REPOSITORIES
// ============================================================================

export async function listNudgeRules(): Promise<NudgeRuleRecord[]> {
  ensureFakeTelemetrySeeded();
  const mem = getTelemetryMemory();

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db.select().from(nudgeRules);
      const merged = new Map<string, NudgeRuleRecord>();
      for (const [k, v] of mem.rules.entries()) {
        merged.set(k, structuredClone(v));
      }
      for (const row of rows) {
        const parsed: NudgeRuleRecord = {
          key: row.key,
          name: row.name,
          description: row.description,
          channel: normalizeNudgeChannel(row.channel),
          triggerType: row.triggerType,
          enabled: row.enabled,
          priority: row.priority,
          cooldownHours: row.cooldownHours,
          targetPaths: [...(row.targetPaths ?? [])],
          headline: row.headline,
          body: row.body,
          ctaLabel: row.ctaLabel,
          ctaHref: row.ctaHref,
          tone: normalizeNudgeTone(row.tone),
          goalEvent: row.goalEvent,
          updatedBy: row.updatedBy ?? null,
          updatedAtIso: row.updatedAt.toISOString(),
        };
        merged.set(row.key, parsed);
        mem.rules.set(row.key, parsed);
      }
      return Array.from(merged.values()).sort(
        (a, b) => b.priority - a.priority || a.key.localeCompare(b.key)
      );
    } catch (err) {
      logger.warn({ err }, "Failed to list nudge_rules from Postgres");
    }
  }

  return Array.from(mem.rules.values())
    .map((r) => structuredClone(r))
    .sort((a, b) => b.priority - a.priority || a.key.localeCompare(b.key));
}

export async function getNudgeRule(key: string): Promise<NudgeRuleRecord | null> {
  const all = await listNudgeRules();
  return all.find((r) => r.key === key) ?? null;
}

export async function upsertNudgeRule(input: {
  key: string;
  name: string;
  description: string;
  channel: NudgeChannel;
  triggerType: string;
  enabled: boolean;
  priority: number;
  cooldownHours: number;
  targetPaths: string[];
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  tone: NudgeTone;
  goalEvent: string;
  updatedBy: string;
}): Promise<NudgeRuleRecord> {
  const mem = getTelemetryMemory();
  const now = new Date();
  const record: NudgeRuleRecord = {
    ...input,
    targetPaths: [...input.targetPaths],
    updatedAtIso: now.toISOString(),
  };
  mem.rules.set(record.key, record);

  if (isLivePostgresMode()) {
    const db = getDb();
    await db
      .insert(nudgeRules)
      .values({
        key: record.key,
        name: record.name,
        description: record.description,
        channel: record.channel,
        triggerType: record.triggerType,
        enabled: record.enabled,
        priority: record.priority,
        cooldownHours: record.cooldownHours,
        targetPaths: record.targetPaths,
        headline: record.headline,
        body: record.body,
        ctaLabel: record.ctaLabel,
        ctaHref: record.ctaHref,
        tone: record.tone,
        goalEvent: record.goalEvent,
        updatedBy: record.updatedBy,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: nudgeRules.key,
        set: {
          name: record.name,
          description: record.description,
          channel: record.channel,
          triggerType: record.triggerType,
          enabled: record.enabled,
          priority: record.priority,
          cooldownHours: record.cooldownHours,
          targetPaths: record.targetPaths,
          headline: record.headline,
          body: record.body,
          ctaLabel: record.ctaLabel,
          ctaHref: record.ctaHref,
          tone: record.tone,
          goalEvent: record.goalEvent,
          updatedBy: record.updatedBy,
          updatedAt: now,
        },
      });
  }

  return structuredClone(record);
}

export async function recordNudgeDelivery(input: {
  workspaceId: string;
  userId?: string | null;
  ruleKey: string;
  channel: NudgeChannel;
  sessionId?: string | null;
  path?: string | null;
  status?: NudgeDeliveryStatus;
  metadata?: Record<string, unknown>;
}): Promise<NudgeDeliveryRecord> {
  ensureFakeTelemetrySeeded();
  const mem = getTelemetryMemory();
  const nowIso = new Date().toISOString();
  const record: NudgeDeliveryRecord = {
    id: randomUUID(),
    workspaceId: input.workspaceId,
    userId: input.userId ?? null,
    ruleKey: input.ruleKey,
    channel: input.channel,
    sessionId: input.sessionId ?? null,
    path: input.path ?? null,
    status: input.status ?? (input.channel === "email" ? "emailed" : "shown"),
    metadata: input.metadata ?? {},
    shownAtIso: nowIso,
    interactedAtIso: null,
    convertedAtIso: null,
  };

  mem.deliveries.unshift(record);
  if (mem.deliveries.length > 2000) {
    mem.deliveries.length = 2000;
  }

  if (isLivePostgresMode() && isUuid(input.workspaceId)) {
    const p = (async () => {
      try {
        const db = getDb();
        await db
          .insert(nudgeDeliveries)
          .values({
            id: record.id,
            workspaceId: record.workspaceId,
            userId: isUuid(record.userId) ? record.userId : null,
            ruleKey: record.ruleKey,
            channel: record.channel,
            sessionId: record.sessionId,
            path: record.path,
            status: record.status,
            metadata: record.metadata,
            shownAt: new Date(record.shownAtIso),
            interactedAt: null,
            convertedAt: null,
          })
          .onConflictDoNothing();
      } catch (err) {
        logger.warn({ err, ruleKey: record.ruleKey }, "Non-blocking nudge_deliveries insert skipped");
      }
    })();
    trackPendingTelemetryWrite(p);
  }

  return structuredClone(record);
}

export async function updateNudgeDeliveryStatus(input: {
  deliveryId: string;
  workspaceId: string;
  status: "clicked" | "dismissed";
}): Promise<boolean> {
  ensureFakeTelemetrySeeded();
  const mem = getTelemetryMemory();
  const nowIso = new Date().toISOString();

  let found = false;
  for (const d of mem.deliveries) {
    if (d.id === input.deliveryId && d.workspaceId === input.workspaceId) {
      if (d.status !== "converted") {
        d.status = input.status;
      }
      d.interactedAtIso = nowIso;
      found = true;
      break;
    }
  }

  if (isLivePostgresMode() && isUuid(input.deliveryId) && isUuid(input.workspaceId)) {
    try {
      const db = getDb();
      await db
        .update(nudgeDeliveries)
        .set({
          status: input.status,
          interactedAt: new Date(nowIso),
        })
        .where(
          and(
            eq(nudgeDeliveries.id, input.deliveryId),
            eq(nudgeDeliveries.workspaceId, input.workspaceId)
          )
        );
      found = true;
    } catch (err) {
      logger.warn({ err }, "Failed to update nudge_deliveries status");
    }
  }

  return found;
}

export async function listWorkspaceNudgeDeliveries(
  workspaceId: string,
  limit = 25
): Promise<NudgeDeliveryRecord[]> {
  ensureFakeTelemetrySeeded();
  if (isLivePostgresMode() && isUuid(workspaceId)) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(nudgeDeliveries)
        .where(eq(nudgeDeliveries.workspaceId, workspaceId))
        .orderBy(desc(nudgeDeliveries.shownAt))
        .limit(limit);
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        userId: r.userId ?? null,
        ruleKey: r.ruleKey,
        channel: normalizeNudgeChannel(r.channel),
        sessionId: r.sessionId ?? null,
        path: r.path ?? null,
        status: normalizeDeliveryStatus(r.status),
        metadata: r.metadata ?? {},
        shownAtIso: r.shownAt.toISOString(),
        interactedAtIso: r.interactedAt ? r.interactedAt.toISOString() : null,
        convertedAtIso: r.convertedAt ? r.convertedAt.toISOString() : null,
      }));
    } catch (err) {
      logger.warn({ err, workspaceId }, "Failed to read workspace nudge_deliveries");
    }
  }

  const mem = getTelemetryMemory();
  return mem.deliveries
    .filter((d) => d.workspaceId === workspaceId)
    .sort((a, b) => Date.parse(b.shownAtIso) - Date.parse(a.shownAtIso))
    .slice(0, limit);
}

/**
 * Finds an admin-queued targeted in-app tip waiting to be shown to a workspace (if any).
 */
export async function findPendingTargetedInAppNudge(
  workspaceId: string
): Promise<NudgeDeliveryRecord | null> {
  const recent = await listWorkspaceNudgeDeliveries(workspaceId, 15);
  const cutoff = Date.now() - 7 * 86_400_000;
  return (
    recent.find(
      (d) =>
        d.ruleKey === "admin_targeted_tip" &&
        d.channel === "in_app" &&
        d.status === "shown" &&
        !d.interactedAtIso &&
        Date.parse(d.shownAtIso) >= cutoff
    ) ?? null
  );
}

export async function updateWorkspaceHealthAndLifecycle(
  workspaceId: string,
  profile: {
    healthScore: number;
    frictionScore: number;
    lifecycleStage: LifecycleStage;
  }
): Promise<void> {
  await updateWorkspaceGovernance(workspaceId, {
    healthScore: Math.max(0, Math.min(100, Math.round(profile.healthScore))),
    frictionScore: Math.max(0, Math.min(100, Math.round(profile.frictionScore))),
    lifecycleStage: profile.lifecycleStage,
  });
}

// ============================================================================
// ADMIN ANALYTICS & ENGAGEMENT AGGREGATIONS
// ============================================================================

async function loadAllRecentEvents(rangeDays: number): Promise<ProductEventRecord[]> {
  ensureFakeTelemetrySeeded();
  const cutoff = new Date(Date.now() - rangeDays * 86_400_000);

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(productEvents)
        .where(gte(productEvents.createdAt, cutoff))
        .orderBy(desc(productEvents.createdAt))
        .limit(8000);
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId ?? null,
        userId: r.userId ?? null,
        sessionId: r.sessionId,
        eventName: r.eventName,
        category: normalizeEventCategory(r.category),
        path: r.path,
        featureArea: r.featureArea ?? null,
        properties: r.properties ?? {},
        durationMs: r.durationMs ?? null,
        createdAtIso: r.createdAt.toISOString(),
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to load product_events from Postgres");
    }
  }

  const mem = getTelemetryMemory();
  const cutoffMs = cutoff.getTime();
  return mem.events.filter((e) => Date.parse(e.createdAtIso) >= cutoffMs);
}

async function loadAllRecentDeliveries(
  rangeDays: number
): Promise<NudgeDeliveryRecord[]> {
  ensureFakeTelemetrySeeded();
  const cutoff = new Date(Date.now() - rangeDays * 86_400_000);

  if (isLivePostgresMode()) {
    try {
      const db = getDb();
      const rows = await db
        .select()
        .from(nudgeDeliveries)
        .where(gte(nudgeDeliveries.shownAt, cutoff))
        .orderBy(desc(nudgeDeliveries.shownAt))
        .limit(2000);
      return rows.map((r) => ({
        id: r.id,
        workspaceId: r.workspaceId,
        userId: r.userId ?? null,
        ruleKey: r.ruleKey,
        channel: normalizeNudgeChannel(r.channel),
        sessionId: r.sessionId ?? null,
        path: r.path ?? null,
        status: normalizeDeliveryStatus(r.status),
        metadata: r.metadata ?? {},
        shownAtIso: r.shownAt.toISOString(),
        interactedAtIso: r.interactedAt ? r.interactedAt.toISOString() : null,
        convertedAtIso: r.convertedAt ? r.convertedAt.toISOString() : null,
      }));
    } catch (err) {
      logger.warn({ err }, "Failed to load nudge_deliveries from Postgres");
    }
  }

  const mem = getTelemetryMemory();
  const cutoffMs = cutoff.getTime();
  return mem.deliveries.filter((d) => Date.parse(d.shownAtIso) >= cutoffMs);
}

const ONBOARDING_STEP_LABELS: Record<number, string> = {
  1: "1 · ICP Role",
  2: "2 · Goals",
  3: "3 · LinkedIn Connect",
  4: "4 · Brand Scope",
  5: "5 · Guardrails",
  6: "6 · Voice Kickoff",
  7: "7 · Brand Brain",
  8: "8 · Starter Posts",
};

const FRICTION_LABELS: Record<string, string> = {
  "friction.ping_pong": "Page Ping-Pong / Tab Thrashing",
  "friction.modal_abandoned": "Composer / Modal Abandonment",
  "friction.retry_loop": "Visual / Draft Retry Loop",
  "friction.rage_click": "Rage / Dead Clicks",
  "friction.post_error_exit": "Post-Error Exit",
};

export async function getAdminProductAnalyticsOverview(
  rangeDays: 7 | 30 | 90 = 30
): Promise<AdminProductAnalyticsOverviewDto> {
  const [workspacesList, events] = await Promise.all([
    listAdminWorkspaces(),
    loadAllRecentEvents(rangeDays),
  ]);

  const totalWs = Math.max(1, workspacesList.length);
  const now = Date.now();
  const cutoff7d = now - 7 * 86_400_000;

  // Onboarding 8-step funnel
  const dwellByStep = new Map<number, { sumMs: number; count: number }>();
  for (const e of events) {
    if (
      (e.eventName === "onboarding.step_viewed" ||
        e.eventName === "onboarding.step_completed" ||
        e.eventName === "onboarding.step_dwell") &&
      typeof e.durationMs === "number" &&
      e.durationMs > 0
    ) {
      const step = Number(e.properties?.step);
      if (step >= 1 && step <= 8) {
        const agg = dwellByStep.get(step) ?? { sumMs: 0, count: 0 };
        agg.sumMs += e.durationMs;
        agg.count += 1;
        dwellByStep.set(step, agg);
      }
    }
  }

  const onboardingFunnel = Array.from({ length: 8 }, (_, idx) => {
    const step = idx + 1;
    const reached = workspacesList.filter(
      (w) => w.onboardingCompleted || w.onboardingStep >= step
    ).length;
    const dwell = dwellByStep.get(step);
    return {
      step,
      label: ONBOARDING_STEP_LABELS[step] ?? `Step ${step}`,
      workspacesReached: reached,
      pctOfTotal: Math.round((reached / totalWs) * 100),
      avgDwellSec:
        dwell && dwell.count > 0
          ? Math.round(dwell.sumMs / dwell.count / 1000)
          : 0,
    };
  });

  // Core-loop activation funnel
  const onboardedCount = workspacesList.filter((w) => w.onboardingCompleted).length;
  const firstDraftCount = workspacesList.filter((w) => w.postsTotal > 0).length;
  const firstVisualCount = workspacesList.filter((w) => w.visualsUsed > 0).length;
  const linkedinConnectedCount = workspacesList.filter(
    (w) => w.linkedinConnected
  ).length;
  const shippedCount = workspacesList.filter(
    (w) => w.postsScheduled > 0 || w.postsPublished > 0
  ).length;

  const coreLoopFunnel = [
    { stage: "Signed Up", count: workspacesList.length, pctOfTotal: 100 },
    {
      stage: "Onboarding Complete",
      count: onboardedCount,
      pctOfTotal: Math.round((onboardedCount / totalWs) * 100),
    },
    {
      stage: "First Draft Created",
      count: firstDraftCount,
      pctOfTotal: Math.round((firstDraftCount / totalWs) * 100),
    },
    {
      stage: "First Visual Generated",
      count: firstVisualCount,
      pctOfTotal: Math.round((firstVisualCount / totalWs) * 100),
    },
    {
      stage: "LinkedIn Connected",
      count: linkedinConnectedCount,
      pctOfTotal: Math.round((linkedinConnectedCount / totalWs) * 100),
    },
    {
      stage: "Scheduled or Published",
      count: shippedCount,
      pctOfTotal: Math.round((shippedCount / totalWs) * 100),
    },
  ];

  // 9-Studio Feature Adoption Matrix
  const studioDiscovered = new Map<string, Set<string>>();
  const studioWeekly = new Map<string, Set<string>>();
  const studioEventCount = new Map<string, number>();

  for (const e of events) {
    if (!e.workspaceId) continue;
    const area = e.featureArea ?? inferFeatureAreaFromPath(e.path);
    const ts = Date.parse(e.createdAtIso);
    const dSet = studioDiscovered.get(area) ?? new Set<string>();
    dSet.add(e.workspaceId);
    studioDiscovered.set(area, dSet);
    studioEventCount.set(area, (studioEventCount.get(area) ?? 0) + 1);
    if (ts >= cutoff7d) {
      const wSet = studioWeekly.get(area) ?? new Set<string>();
      wSet.add(e.workspaceId);
      studioWeekly.set(area, wSet);
    }
  }

  const featureAdoptionMatrix = WORKSPACE_FEATURE_AREAS.map((f) => {
    const discovered = studioDiscovered.get(f.key)?.size ?? 0;
    const weekly = studioWeekly.get(f.key)?.size ?? 0;
    return {
      key: f.key,
      label: f.label,
      path: f.path,
      discoveredWorkspaces: discovered,
      weeklyActiveWorkspaces: weekly,
      adoptionPct: Math.round((discovered / totalWs) * 100),
      totalEvents: studioEventCount.get(f.key) ?? 0,
    };
  });

  // Friction signals (7d)
  const frictionCounts = new Map<string, { count: number; ws: Set<string> }>();
  const wsFrictionCount7d = new Map<string, number>();
  let totalFriction7d = 0;

  for (const e of events) {
    if (Date.parse(e.createdAtIso) < cutoff7d) continue;
    if (e.category === "friction" || e.eventName.startsWith("friction.")) {
      totalFriction7d += 1;
      const prev = frictionCounts.get(e.eventName) ?? {
        count: 0,
        ws: new Set<string>(),
      };
      prev.count += 1;
      if (e.workspaceId) {
        prev.ws.add(e.workspaceId);
        wsFrictionCount7d.set(
          e.workspaceId,
          (wsFrictionCount7d.get(e.workspaceId) ?? 0) + 1
        );
      }
      frictionCounts.set(e.eventName, prev);
    }
  }

  const frictionBreakdown = Object.entries(FRICTION_LABELS).map(
    ([eventName, label]) => {
      const agg = frictionCounts.get(eventName);
      return {
        eventName,
        label,
        count7d: agg?.count ?? 0,
        affectedWorkspaces: agg?.ws.size ?? 0,
      };
    }
  );

  // Lifecycle stage distribution & avg health score
  const stageCounts = new Map<LifecycleStage, number>();
  let healthSum = 0;
  let healthCount = 0;
  let pqlCount = 0;

  for (const w of workspacesList) {
    stageCounts.set(
      w.lifecycleStage,
      (stageCounts.get(w.lifecycleStage) ?? 0) + 1
    );
    const hs = w.healthScore ?? 50;
    healthSum += hs;
    healthCount += 1;
    const visPct = w.visualsLimit > 0 ? (w.visualsUsed / w.visualsLimit) * 100 : 0;
    const callPct =
      w.callMinutesLimit > 0 ? (w.callMinutesUsed / w.callMinutesLimit) * 100 : 0;
    if (w.plan === "free" && (visPct >= 80 || callPct >= 80 || hs >= 75)) {
      pqlCount += 1;
    }
  }

  const stagesOrder: LifecycleStage[] = [
    "power_user",
    "activated",
    "onboarding",
    "stuck",
    "at_risk",
    "dormant",
  ];
  const lifecycleDistribution = stagesOrder.map((stage) => {
    const count = stageCounts.get(stage) ?? 0;
    return {
      stage,
      count,
      pct: Math.round((count / totalWs) * 100),
    };
  });

  // Top struggling workspaces (stuck, at_risk, high friction, or low health)
  const strugglingWorkspaces = workspacesList
    .map((w) => {
      const fCount = wsFrictionCount7d.get(w.workspaceId) ?? 0;
      return {
        workspaceId: w.workspaceId,
        workspaceName: w.workspaceName,
        ownerEmail: w.ownerEmail,
        plan: w.plan,
        lifecycleStage: w.lifecycleStage,
        healthScore: w.healthScore ?? 50,
        frictionScore: w.frictionScore ?? 0,
        frictionEvents7d: fCount,
        onboardingStep: w.onboardingStep,
        onboardingCompleted: w.onboardingCompleted,
        lastSeenAtIso: w.lastSeenAtIso,
      };
    })
    .sort((a, b) => {
      const aRisk =
        a.frictionScore * 2 +
        a.frictionEvents7d * 10 +
        (100 - a.healthScore) +
        (a.lifecycleStage === "stuck" || a.lifecycleStage === "at_risk" ? 30 : 0);
      const bRisk =
        b.frictionScore * 2 +
        b.frictionEvents7d * 10 +
        (100 - b.healthScore) +
        (b.lifecycleStage === "stuck" || b.lifecycleStage === "at_risk" ? 30 : 0);
      return bRisk - aRisk;
    })
    .slice(0, 12);

  // Daily event series (last min(rangeDays, 30) days)
  const daysToPlot = Math.min(rangeDays, 30);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const dayBuckets = new Map<string, { events: number; friction: number }>();
  const dayKeys: string[] = [];
  for (let i = daysToPlot - 1; i >= 0; i -= 1) {
    const d = new Date(today.getTime() - i * 86_400_000);
    const key = d.toISOString().slice(0, 10);
    dayKeys.push(key);
    dayBuckets.set(key, { events: 0, friction: 0 });
  }
  for (const e of events) {
    const key = e.createdAtIso.slice(0, 10);
    const bucket = dayBuckets.get(key);
    if (!bucket) continue;
    bucket.events += 1;
    if (e.category === "friction" || e.eventName.startsWith("friction.")) {
      bucket.friction += 1;
    }
  }
  const dailyEventSeries = dayKeys.map((dateIso) => {
    const b = dayBuckets.get(dateIso)!;
    return {
      dateIso,
      label: dateIso.slice(5),
      events: b.events,
      friction: b.friction,
    };
  });

  const trackedWsSet = new Set(
    events.map((e) => e.workspaceId).filter((id): id is string => Boolean(id))
  );

  return {
    generatedAtIso: new Date().toISOString(),
    rangeDays,
    kpis: {
      totalEvents: events.length,
      trackedWorkspaces: trackedWsSet.size,
      avgHealthScore:
        healthCount > 0 ? Math.round(healthSum / healthCount) : 0,
      activationRatePct: Math.round((shippedCount / totalWs) * 100),
      frictionSignals7d: totalFriction7d,
      pqlUpgradeCandidates: pqlCount,
    },
    onboardingFunnel,
    coreLoopFunnel,
    featureAdoptionMatrix,
    frictionBreakdown,
    lifecycleDistribution,
    strugglingWorkspaces,
    dailyEventSeries,
  };
}

export async function getAdminEngagementOverview(): Promise<AdminEngagementOverviewDto> {
  const [rules, deliveries, workspacesList] = await Promise.all([
    listNudgeRules(),
    loadAllRecentDeliveries(30),
    listAdminWorkspaces(),
  ]);

  const wsById = new Map<string, AdminWorkspaceListItem>(
    workspacesList.map((w) => [w.workspaceId, w])
  );
  const ruleByKey = new Map<string, NudgeRuleRecord>(
    rules.map((r) => [r.key, r])
  );

  const statsByRule = new Map<
    string,
    {
      shown: number;
      clicked: number;
      dismissed: number;
      converted: number;
      emailed: number;
    }
  >();

  let totalShown = 0;
  let totalClicked = 0;
  let totalDismissed = 0;
  let totalConverted = 0;
  let totalEmailed = 0;

  for (const d of deliveries) {
    const agg = statsByRule.get(d.ruleKey) ?? {
      shown: 0,
      clicked: 0,
      dismissed: 0,
      converted: 0,
      emailed: 0,
    };

    if (d.channel === "email") {
      agg.emailed += 1;
      totalEmailed += 1;
    } else {
      agg.shown += 1;
      totalShown += 1;
    }

    if (d.status === "clicked") {
      agg.clicked += 1;
      totalClicked += 1;
    } else if (d.status === "dismissed") {
      agg.dismissed += 1;
      totalDismissed += 1;
    } else if (d.status === "converted") {
      agg.converted += 1;
      totalConverted += 1;
      if (d.interactedAtIso) {
        agg.clicked += 1;
        totalClicked += 1;
      }
    }

    statsByRule.set(d.ruleKey, agg);
  }

  const enrichedRules = rules.map((r) => {
    const s = statsByRule.get(r.key) ?? {
      shown: 0,
      clicked: 0,
      dismissed: 0,
      converted: 0,
      emailed: 0,
    };
    const denom = r.channel === "email" ? s.emailed : s.shown;
    return {
      ...r,
      shown30d: s.shown,
      clicked30d: s.clicked,
      dismissed30d: s.dismissed,
      converted30d: s.converted,
      emailed30d: s.emailed,
      ctrPct: denom > 0 ? Math.round((s.clicked / denom) * 100) : 0,
      conversionPct: denom > 0 ? Math.round((s.converted / denom) * 100) : 0,
    };
  });

  const totalImpressions = totalShown + totalEmailed;
  const recentDeliveries = deliveries.slice(0, 50).map((d) => {
    const ws = wsById.get(d.workspaceId);
    const rule = ruleByKey.get(d.ruleKey);
    return {
      ...d,
      workspaceName: ws?.workspaceName ?? d.workspaceId.slice(0, 8),
      ownerEmail: ws?.ownerEmail ?? "unknown",
      ruleName:
        rule?.name ??
        (d.ruleKey === "admin_targeted_tip"
          ? "Admin Targeted Tip"
          : d.ruleKey),
    };
  });

  return {
    generatedAtIso: new Date().toISOString(),
    kpis: {
      shown30d: totalShown,
      clicked30d: totalClicked,
      dismissed30d: totalDismissed,
      converted30d: totalConverted,
      emailed30d: totalEmailed,
      ctrPct:
        totalShown > 0 ? Math.round((totalClicked / totalShown) * 100) : 0,
      conversionPct:
        totalImpressions > 0
          ? Math.round((totalConverted / totalImpressions) * 100)
          : 0,
    },
    rules: enrichedRules,
    recentDeliveries,
  };
}

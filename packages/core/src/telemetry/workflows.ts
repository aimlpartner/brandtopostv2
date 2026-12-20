import { getEnv } from "@brandtopost/config";
import {
  AdminSendTargetedNudgeInputSchema,
  AdminUpsertNudgeRuleInputSchema,
  NudgeInteractionInputSchema,
  type LifecycleStage,
  type NudgeTone,
} from "@brandtopost/contracts";
import {
  appendAdminAuditLog,
  findPendingTargetedInAppNudge,
  flushPendingAdminTelemetryWrites,
  flushPendingTelemetryWrites,
  getAdminWorkspaceDetail,
  getExistingOnboardingState,
  getExistingWorkspaceCoreState,
  getNudgeRule,
  getOrCreateWorkspacePosts,
  getWorkspaceBehaviorSummary,
  getWorkspaceMonthlyUsageSummary,
  hydrateWorkspaceFromPostgres,
  listAdminWorkspaces,
  listNudgeRules,
  listWorkspaceNudgeDeliveries,
  recordNudgeDelivery,
  recordProductEventsBatch,
  updateNudgeDeliveryStatus,
  updateWorkspaceHealthAndLifecycle,
  upsertNudgeRule,
  type AdminWorkspaceListItem,
  type NudgeDeliveryRecord,
  type NudgeRuleRecord,
  type WorkspaceBehaviorSummary,
} from "@brandtopost/db";
import { createLogger, getCorrelationId } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import {
  isFeatureEnabledForWorkspace,
  type AdminActorContext,
} from "../admin/workflows";

const logger = createLogger("packages/core:telemetry");

// ============================================================================
// DETERMINISTIC HEALTH SCORE, FRICTION SCORE & LIFECYCLE STAGE ENGINE
// ============================================================================

export interface ComputedWorkspaceHealthProfile {
  healthScore: number;
  frictionScore: number;
  lifecycleStage: LifecycleStage;
  isPql: boolean;
  breakdown: {
    setupPoints: number;
    coreLoopPoints: number;
    recencyPoints: number;
    breadthPoints: number;
    frictionPenalty: number;
  };
}

export function computeWorkspaceHealthProfile(input: {
  workspace: Pick<
    AdminWorkspaceListItem,
    | "onboardingCompleted"
    | "linkedinConnected"
    | "companyBrandEnabled"
    | "postsTotal"
    | "postsPublished"
    | "postsScheduled"
    | "visualsUsed"
    | "visualsLimit"
    | "callMinutesUsed"
    | "callMinutesLimit"
    | "plan"
    | "lastSeenAtIso"
    | "createdAtIso"
  >;
  behavior: WorkspaceBehaviorSummary;
  failedPublishCount?: number;
  nowMs?: number;
}): ComputedWorkspaceHealthProfile {
  const { workspace: ws, behavior } = input;
  const failedPublishCount = input.failedPublishCount ?? 0;
  const now = input.nowMs ?? Date.now();

  // 1. Friction Score (0 - 100)
  const fMap = behavior.frictionByType7d;
  const rawFriction =
    (fMap["friction.post_error_exit"] ?? 0) * 20 +
    (fMap["friction.retry_loop"] ?? 0) * 15 +
    (fMap["friction.modal_abandoned"] ?? 0) * 12 +
    (fMap["friction.ping_pong"] ?? 0) * 10 +
    (fMap["friction.rage_click"] ?? 0) * 8 +
    failedPublishCount * 20 +
    (behavior.visualRegens24h >= 3 ? 15 : 0);
  const frictionScore = Math.max(0, Math.min(100, rawFriction));

  // 2. Setup & Activation (0 - 30)
  const setupPoints =
    (ws.onboardingCompleted ? 15 : 0) +
    (ws.linkedinConnected ? 10 : 0) +
    (ws.companyBrandEnabled ? 5 : 0);

  // 3. Core Loop Output (0 - 30)
  const coreLoopPoints =
    (ws.postsTotal > 0 ? 10 : 0) +
    (ws.visualsUsed > 0 ? 10 : 0) +
    (ws.postsScheduled > 0 || ws.postsPublished > 0 ? 10 : 0);

  // 4. Recency & Habit (0 - 25)
  const lastActivityMs = Math.max(
    ws.lastSeenAtIso ? Date.parse(ws.lastSeenAtIso) || 0 : 0,
    behavior.lastEventAtIso ? Date.parse(behavior.lastEventAtIso) || 0 : 0
  );
  const daysSinceSeen =
    lastActivityMs > 0 ? (now - lastActivityMs) / 86_400_000 : 99;
  const recencyPoints =
    daysSinceSeen <= 1
      ? 25
      : daysSinceSeen <= 3
        ? 20
        : daysSinceSeen <= 7
          ? 12
          : daysSinceSeen <= 14
            ? 5
            : 0;

  // 5. Studio Breadth (0 - 15) & Friction Penalty (0 - 15)
  const breadthPoints = Math.min(15, behavior.visitedStudios30d.length * 3);
  const frictionPenalty = Math.min(15, Math.round(frictionScore * 0.15));

  const healthScore = Math.max(
    0,
    Math.min(
      100,
      setupPoints +
        coreLoopPoints +
        recencyPoints +
        breadthPoints -
        frictionPenalty
    )
  );

  // Lifecycle Stage Classification
  const ageHours =
    (now - (Date.parse(ws.createdAtIso) || now)) / 3_600_000;

  let lifecycleStage: LifecycleStage;
  if (!ws.onboardingCompleted) {
    lifecycleStage =
      ageHours >= 24 || frictionScore >= 30 ? "stuck" : "onboarding";
  } else if (daysSinceSeen > 14) {
    lifecycleStage = "dormant";
  } else if (daysSinceSeen >= 5 || failedPublishCount > 0 || frictionScore >= 50) {
    lifecycleStage = "at_risk";
  } else if (
    healthScore >= 80 &&
    (ws.postsPublished >= 2 || behavior.visitedStudios30d.length >= 4)
  ) {
    lifecycleStage = "power_user";
  } else {
    lifecycleStage = "activated";
  }

  const visPct =
    ws.visualsLimit > 0 ? (ws.visualsUsed / ws.visualsLimit) * 100 : 0;
  const callPct =
    ws.callMinutesLimit > 0
      ? (ws.callMinutesUsed / ws.callMinutesLimit) * 100
      : 0;
  const isPql =
    ws.plan === "free" && (visPct >= 80 || callPct >= 80 || healthScore >= 75);

  return {
    healthScore,
    frictionScore,
    lifecycleStage,
    isPql,
    breakdown: {
      setupPoints,
      coreLoopPoints,
      recencyPoints,
      breadthPoints,
      frictionPenalty,
    },
  };
}

export async function runWorkspaceHealthScoringCronWorkflow(): Promise<{
  scoredCount: number;
  atRiskCount: number;
  stuckCount: number;
  powerUsersCount: number;
}> {
  const workspacesList = await listAdminWorkspaces();
  let scoredCount = 0;
  let atRiskCount = 0;
  let stuckCount = 0;
  let powerUsersCount = 0;

  for (const ws of workspacesList) {
    try {
      const behavior = await getWorkspaceBehaviorSummary(ws.workspaceId);
      const wsPosts = getOrCreateWorkspacePosts(ws.workspaceId);
      const failedPublishCount = wsPosts.filter(
        (p) => p.status === "failed"
      ).length;

      const profile = computeWorkspaceHealthProfile({
        workspace: ws,
        behavior,
        failedPublishCount,
      });

      await updateWorkspaceHealthAndLifecycle(ws.workspaceId, {
        healthScore: profile.healthScore,
        frictionScore: profile.frictionScore,
        lifecycleStage: profile.lifecycleStage,
      });

      scoredCount += 1;
      if (profile.lifecycleStage === "at_risk") atRiskCount += 1;
      if (profile.lifecycleStage === "stuck") stuckCount += 1;
      if (profile.lifecycleStage === "power_user") powerUsersCount += 1;
    } catch (err) {
      logger.warn(
        { err, workspaceId: ws.workspaceId },
        "Skipping workspace health scoring due to transient error"
      );
    }
  }

  await flushPendingAdminTelemetryWrites();
  await flushPendingTelemetryWrites();
  return { scoredCount, atRiskCount, stuckCount, powerUsersCount };
}

// ============================================================================
// CONTEXTUAL NUDGE ENGINE (CALM, DETERMINISTIC, COOLDOWN-GATED)
// ============================================================================

export interface ActiveContextualNudge {
  deliveryId: string;
  ruleKey: string;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  tone: NudgeTone;
}

function pathMatchesRule(path: string, targetPaths: string[]): boolean {
  if (targetPaths.length === 0) return true;
  const clean = path.split("?")[0] || "/";
  return targetPaths.some(
    (prefix) => clean === prefix || clean.startsWith(`${prefix}/`)
  );
}

function isRuleOnCooldown(
  deliveries: NudgeDeliveryRecord[],
  ruleKey: string,
  cooldownHours: number,
  nowMs: number
): boolean {
  const cutoff = nowMs - cooldownHours * 3_600_000;
  return deliveries.some(
    (d) => d.ruleKey === ruleKey && Date.parse(d.shownAtIso) >= cutoff
  );
}

export async function evaluateContextualNudgeForWorkspace(input: {
  workspaceId: string;
  userId: string;
  path: string;
  sessionId: string;
  nowMs?: number;
}): Promise<ActiveContextualNudge | null> {
  try {
    const nowMs = input.nowMs ?? Date.now();
    const usage = getWorkspaceMonthlyUsageSummary(input.workspaceId);

    const enabledGlobally = await isFeatureEnabledForWorkspace(
      "contextual_nudges_enabled",
      { workspaceId: input.workspaceId, plan: usage.plan }
    );
    if (!enabledGlobally) {
      return null;
    }

    // 1. Admin-targeted in-app tip (always surfaced until clicked/dismissed)
    const pendingTargeted = await findPendingTargetedInAppNudge(
      input.workspaceId
    );
    if (pendingTargeted) {
      const meta = pendingTargeted.metadata;
      const headline =
        typeof meta.headline === "string" && meta.headline
          ? meta.headline
          : "A quick note from BrandToPost";
      const body =
        typeof meta.body === "string" && meta.body
          ? meta.body
          : "We noticed something that could help you publish faster today.";
      const ctaLabel =
        typeof meta.ctaLabel === "string" && meta.ctaLabel
          ? meta.ctaLabel
          : "Explore";
      const ctaHref =
        typeof meta.ctaHref === "string" && meta.ctaHref
          ? meta.ctaHref
          : "/posts";
      return {
        deliveryId: pendingTargeted.id,
        ruleKey: pendingTargeted.ruleKey,
        headline,
        body,
        ctaLabel,
        ctaHref,
        tone: "cobalt",
      };
    }

    const [rules, recentDeliveries, behavior] = await Promise.all([
      listNudgeRules(),
      listWorkspaceNudgeDeliveries(input.workspaceId, 40),
      getWorkspaceBehaviorSummary(input.workspaceId),
    ]);

    const alreadyShownInSession = recentDeliveries.some(
      (d) =>
        d.channel === "in_app" &&
        d.sessionId === input.sessionId &&
        d.ruleKey !== "admin_targeted_tip"
    );

    const wsCore = getExistingWorkspaceCoreState(input.workspaceId);
    const ob = getExistingOnboardingState(input.workspaceId);
    const posts = getOrCreateWorkspacePosts(input.workspaceId);

    const draftsCount = posts.filter((p) => p.status === "draft").length;
    const scheduledCount = posts.filter(
      (p) => p.status === "scheduled" || p.status === "planned"
    ).length;
    const publishedCount = posts.filter((p) => p.status === "published").length;
    const failedCount = posts.filter((p) => p.status === "failed").length;
    const linkedinConnected = Boolean(
      ob?.linkedinAccount?.externalAccountId || wsCore?.linkedinConnected
    );
    const onboardingCompleted = ob?.onboardingCompleted ?? true;
    const onboardingStep = ob?.onboardingStep ?? 8;

    const inAppRules = rules.filter(
      (r) =>
        r.enabled &&
        r.channel === "in_app" &&
        pathMatchesRule(input.path, r.targetPaths)
    );

    for (const rule of inAppRules) {
      // Calmness guarantee: max 1 nudge per session (except P0 publish rescue)
      if (
        alreadyShownInSession &&
        rule.triggerType !== "publish_failed_or_disconnected"
      ) {
        continue;
      }

      if (
        isRuleOnCooldown(
          recentDeliveries,
          rule.key,
          rule.cooldownHours,
          nowMs
        )
      ) {
        continue;
      }

      const matched = doesInAppTriggerMatch({
        triggerType: rule.triggerType,
        onboardingCompleted,
        onboardingStep,
        linkedinConnected,
        draftsCount,
        scheduledCount,
        publishedCount,
        failedCount,
        plan: usage.plan,
        visualsUsed: usage.visualsUsed,
        visualsLimit: usage.visualsLimit,
        callMinutesUsed: usage.callMinutesUsed,
        callMinutesLimit: usage.callMinutesLimit,
        behavior,
      });

      if (!matched) continue;

      const delivery = await recordNudgeDelivery({
        workspaceId: input.workspaceId,
        userId: input.userId,
        ruleKey: rule.key,
        channel: "in_app",
        sessionId: input.sessionId,
        path: input.path,
        status: "shown",
        metadata: {
          headline: rule.headline,
          triggerType: rule.triggerType,
        },
      });

      void recordProductEventsBatch({
        workspaceId: input.workspaceId,
        userId: input.userId,
        events: [
          {
            eventName: "nudge.shown",
            category: "nudge",
            path: input.path,
            sessionId: input.sessionId,
            properties: {
              ruleKey: rule.key,
              triggerType: rule.triggerType,
              deliveryId: delivery.id,
            },
          },
        ],
      });

      return {
        deliveryId: delivery.id,
        ruleKey: rule.key,
        headline: rule.headline,
        body: rule.body,
        ctaLabel: rule.ctaLabel,
        ctaHref: rule.ctaHref,
        tone: rule.tone,
      };
    }

    return null;
  } catch (err) {
    logger.warn(
      { err, workspaceId: input.workspaceId },
      "Non-blocking contextual nudge evaluation skipped"
    );
    return null;
  }
}

function doesInAppTriggerMatch(ctx: {
  triggerType: string;
  onboardingCompleted: boolean;
  onboardingStep: number;
  linkedinConnected: boolean;
  draftsCount: number;
  scheduledCount: number;
  publishedCount: number;
  failedCount: number;
  plan: string;
  visualsUsed: number;
  visualsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
  behavior: WorkspaceBehaviorSummary;
}): boolean {
  switch (ctx.triggerType) {
    case "publish_failed_or_disconnected":
      return ctx.failedCount > 0 || (!ctx.linkedinConnected && ctx.scheduledCount > 0);

    case "onboarding_step3_hesitation":
      return (
        !ctx.onboardingCompleted &&
        ctx.onboardingStep === 3 &&
        ctx.behavior.onboardingStep3DwellMs >= 20_000
      );

    case "visual_retry_loop":
      return (
        ctx.behavior.visualRegens24h >= 3 ||
        (ctx.behavior.frictionByType7d["friction.retry_loop"] ?? 0) >= 1
      );

    case "blank_page_hesitation":
      return (
        ctx.onboardingCompleted &&
        ctx.behavior.postsViews7d >= 2 &&
        ctx.draftsCount === 0 &&
        ctx.publishedCount === 0
      );

    case "draft_hoarder":
      return (
        ctx.onboardingCompleted &&
        ctx.draftsCount >= 3 &&
        ctx.scheduledCount === 0 &&
        ctx.publishedCount === 0
      );

    case "quota_approaching": {
      if (ctx.plan !== "free") return false;
      if (ctx.behavior.recentErrorCount15m > 0) return false;
      const visPct =
        ctx.visualsLimit > 0 ? (ctx.visualsUsed / ctx.visualsLimit) * 100 : 0;
      const callPct =
        ctx.callMinutesLimit > 0
          ? (ctx.callMinutesUsed / ctx.callMinutesLimit) * 100
          : 0;
      return visPct >= 80 || callPct >= 80;
    }

    case "untapped_studio_voice":
      return (
        ctx.onboardingCompleted &&
        ctx.behavior.totalEvents30d >= 4 &&
        !ctx.behavior.visitedStudios30d.includes("voice")
      );

    case "untapped_studio_styles":
      return (
        ctx.onboardingCompleted &&
        ctx.behavior.totalEvents30d >= 6 &&
        !ctx.behavior.visitedStudios30d.includes("styles")
      );

    default:
      return false;
  }
}

export async function recordNudgeInteractionWorkflow(input: {
  workspaceId: string;
  userId: string;
  sessionId: string;
  path: string;
  rawInput: unknown;
}): Promise<{ ok: boolean }> {
  const parsed = NudgeInteractionInputSchema.parse(input.rawInput);
  const ok = await updateNudgeDeliveryStatus({
    deliveryId: parsed.deliveryId,
    workspaceId: input.workspaceId,
    status: parsed.action,
  });

  await recordProductEventsBatch({
    workspaceId: input.workspaceId,
    userId: input.userId,
    events: [
      {
        eventName:
          parsed.action === "clicked" ? "nudge.clicked" : "nudge.dismissed",
        category: "nudge",
        path: input.path || "/posts",
        sessionId: input.sessionId || "sess_unknown",
        properties: { deliveryId: parsed.deliveryId },
      },
    ],
  });

  await flushPendingTelemetryWrites();
  return { ok };
}

// ============================================================================
// CHURN-RESCUE LIFECYCLE EMAIL CRON (RESEND)
// ============================================================================

function buildGroundedChurnAngle(input: {
  ownerName: string;
  icpRole: string;
  companyName?: string | null;
  storySnippet?: string | null;
}): { subject: string; angleHeadline: string; anglePrompt: string } {
  const firstName = input.ownerName.split(" ")[0] || "there";
  if (input.storySnippet && input.storySnippet.trim().length > 12) {
    const snippet = input.storySnippet.trim().slice(0, 140);
    return {
      subject: `${firstName}, a quick LinkedIn angle from your Brain`,
      angleHeadline: `Revisit your note: "${snippet}"`,
      anglePrompt:
        "Turn this real lesson into a crisp 6-line founder takeaway — what changed after it happened, and what you'd tell someone facing the same call today.",
    };
  }
  const org = input.companyName?.trim() || "your team";
  return {
    subject: `${firstName}, 1 ready LinkedIn angle for this week`,
    angleHeadline: `One contrarian lesson from building ${org}`,
    anglePrompt: `Share one assumption most people in ${input.icpRole} roles get wrong — and the concrete rule you now use instead. Takes 60 seconds in Voice Capture.`,
  };
}

export async function runChurnRescueEmailsCronWorkflow(options?: {
  dryRun?: boolean;
  nowMs?: number;
}): Promise<{
  checkedCount: number;
  eligibleCount: number;
  sentCount: number;
  skippedReason?: string;
}> {
  const dryRun = options?.dryRun ?? false;
  const nowMs = options?.nowMs ?? Date.now();

  const globalEnabled = await isFeatureEnabledForWorkspace(
    "contextual_nudges_enabled"
  );
  if (!globalEnabled) {
    return {
      checkedCount: 0,
      eligibleCount: 0,
      sentCount: 0,
      skippedReason: "contextual_nudges_enabled_off",
    };
  }

  const rule = await getNudgeRule("churn_risk_email");
  if (!rule || !rule.enabled) {
    return {
      checkedCount: 0,
      eligibleCount: 0,
      sentCount: 0,
      skippedReason: "churn_risk_email_rule_disabled",
    };
  }

  const workspacesList = await listAdminWorkspaces();
  const appUrl = getEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  const providers = getProviders();

  let eligibleCount = 0;
  let sentCount = 0;

  for (const ws of workspacesList) {
    if (ws.status === "suspended" || !ws.onboardingCompleted) continue;
    if (!ws.ownerEmail || ws.ownerEmail.endsWith(".local")) continue;

    const lastSeenMs = ws.lastSeenAtIso ? Date.parse(ws.lastSeenAtIso) : 0;
    if (!lastSeenMs) continue;
    const daysInactive = (nowMs - lastSeenMs) / 86_400_000;
    if (daysInactive < 5 || daysInactive > 30) continue;

    const deliveries = await listWorkspaceNudgeDeliveries(ws.workspaceId, 20);
    if (isRuleOnCooldown(deliveries, rule.key, rule.cooldownHours, nowMs)) {
      continue;
    }

    eligibleCount += 1;
    if (dryRun) continue;

    try {
      await hydrateWorkspaceFromPostgres(ws.workspaceId);
      const core = getExistingWorkspaceCoreState(ws.workspaceId);
      const firstStoryObj = core?.brain.stories.find(
        (st) => st.title.trim().length > 8 || st.lesson.trim().length > 12
      );
      const firstStory = firstStoryObj
        ? `${firstStoryObj.title}${firstStoryObj.lesson ? ` — ${firstStoryObj.lesson}` : ""}`
        : null;

      const angle = buildGroundedChurnAngle({
        ownerName: ws.ownerName,
        icpRole: ws.icpRole,
        companyName: core?.brand.brandName ?? null,
        storySnippet: firstStory,
      });

      const ctaUrl = `${appUrl}${rule.ctaHref.startsWith("/") ? rule.ctaHref : "/posts"}`;
      const htmlBody = `
        <div style="font-family:Inter,system-ui,sans-serif;max-width:560px;margin:0 auto;color:#111318;line-height:1.55;">
          <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#0562EF;font-weight:600;margin-bottom:8px;">BrandToPost · Fresh Angle</p>
          <h2 style="font-size:20px;margin:0 0 12px 0;">${angle.angleHeadline}</h2>
          <p style="font-size:14px;color:#3d4451;margin:0 0 16px 0;">${rule.body}</p>
          <div style="background:#f4f7fb;border:1px solid #dbe4f0;border-radius:10px;padding:14px 16px;margin:0 0 20px 0;">
            <p style="font-size:13px;margin:0;color:#111318;"><strong>Suggested prompt:</strong> ${angle.anglePrompt}</p>
          </div>
          <a href="${ctaUrl}" style="display:inline-block;background:#0562EF;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;">${rule.ctaLabel}</a>
        </div>
      `;
      const textBody = `${angle.angleHeadline}\n\n${rule.body}\n\nSuggested prompt: ${angle.anglePrompt}\n\nOpen: ${ctaUrl}`;

      await providers.email.sendTransactionalEmail(
        {
          to: ws.ownerEmail,
          subject: angle.subject,
          htmlBody,
          textBody,
          tags: [
            { name: "category", value: "churn_rescue" },
            { name: "rule", value: rule.key },
          ],
        },
        `churn_rescue:${ws.workspaceId}:${new Date(nowMs).toISOString().slice(0, 10)}`
      );

      await recordNudgeDelivery({
        workspaceId: ws.workspaceId,
        userId: ws.ownerUserId,
        ruleKey: rule.key,
        channel: "email",
        status: "emailed",
        metadata: {
          subject: angle.subject,
          daysInactive: Math.round(daysInactive),
        },
      });
      sentCount += 1;
    } catch (err) {
      logger.warn(
        { err, workspaceId: ws.workspaceId },
        "Failed to send churn rescue email"
      );
    }
  }

  await flushPendingTelemetryWrites();
  return {
    checkedCount: workspacesList.length,
    eligibleCount,
    sentCount,
  };
}

// ============================================================================
// ADMIN ENGAGEMENT WORKFLOWS (AUDITED)
// ============================================================================

export async function adminUpsertNudgeRuleWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<NudgeRuleRecord> {
  const input = AdminUpsertNudgeRuleInputSchema.parse(rawInput);
  const before = await getNudgeRule(input.key);

  const updated = await upsertNudgeRule({
    key: input.key,
    name: input.name,
    description: input.description,
    channel: input.channel,
    triggerType: input.triggerType,
    enabled: input.enabled,
    priority: input.priority,
    cooldownHours: input.cooldownHours,
    targetPaths: input.targetPaths,
    headline: input.headline,
    body: input.body,
    ctaLabel: input.ctaLabel,
    ctaHref: input.ctaHref,
    tone: input.tone,
    goalEvent: input.goalEvent,
    updatedBy: actor.adminEmail,
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "nudge_rule.upsert",
    reason: input.reason,
    beforeJson: before
      ? {
          enabled: before.enabled,
          priority: before.priority,
          cooldownHours: before.cooldownHours,
          headline: before.headline,
        }
      : null,
    afterJson: {
      key: updated.key,
      enabled: updated.enabled,
      priority: updated.priority,
      cooldownHours: updated.cooldownHours,
      headline: updated.headline,
    },
    correlationId: getCorrelationId(),
  });

  await flushPendingAdminTelemetryWrites();
  return updated;
}

export async function adminSendTargetedNudgeWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<NudgeDeliveryRecord> {
  const input = AdminSendTargetedNudgeInputSchema.parse(rawInput);
  const detail = await getAdminWorkspaceDetail(input.workspaceId);
  if (!detail) {
    throw new Error("Workspace not found");
  }

  const appUrl = getEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");

  if (input.channel === "email") {
    const providers = getProviders();
    const ctaUrl = input.ctaHref.startsWith("http")
      ? input.ctaHref
      : `${appUrl}${input.ctaHref.startsWith("/") ? input.ctaHref : `/${input.ctaHref}`}`;

    await providers.email.sendTransactionalEmail(
      {
        to: detail.summary.ownerEmail,
        subject: input.headline,
        htmlBody: `
          <div style="font-family:Inter,system-ui,sans-serif;max-width:560px;margin:0 auto;color:#111318;line-height:1.55;">
            <p style="font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#0562EF;font-weight:600;">BrandToPost Team</p>
            <h2 style="font-size:19px;margin:8px 0 12px 0;">${input.headline}</h2>
            <p style="font-size:14px;color:#3d4451;white-space:pre-line;">${input.body}</p>
            <p style="margin-top:20px;">
              <a href="${ctaUrl}" style="display:inline-block;background:#0562EF;color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-size:13px;font-weight:600;">${input.ctaLabel}</a>
            </p>
          </div>
        `,
        textBody: `${input.headline}\n\n${input.body}\n\n${ctaUrl}`,
        tags: [{ name: "category", value: "admin_targeted_nudge" }],
      },
      `admin_nudge:${input.workspaceId}:${Date.now()}`
    );
  }

  const delivery = await recordNudgeDelivery({
    workspaceId: input.workspaceId,
    userId: detail.summary.ownerUserId,
    ruleKey:
      input.channel === "email" ? "admin_targeted_email" : "admin_targeted_tip",
    channel: input.channel,
    status: input.channel === "email" ? "emailed" : "shown",
    metadata: {
      headline: input.headline,
      body: input.body,
      ctaLabel: input.ctaLabel,
      ctaHref: input.ctaHref,
      sentBy: actor.adminEmail,
    },
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "workspace.nudge.send",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason,
    beforeJson: null,
    afterJson: {
      channel: input.channel,
      headline: input.headline,
      deliveryId: delivery.id,
    },
    correlationId: getCorrelationId(),
  });

  await flushPendingAdminTelemetryWrites();
  await flushPendingTelemetryWrites();
  return delivery;
}

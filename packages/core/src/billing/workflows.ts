import { PLAN_QUOTAS } from "@brandtopost/config";
import type {
  PaidPlanTier,
  PlanTier,
  StripeWebhookPayload,
  SubscriptionStatus,
} from "@brandtopost/contracts";
import {
  appendAuditLogEntry,
  getExistingVoiceAndTeamState,
  getExistingWorkspaceCoreState,
  getOrCreateWorkspaceBillingState,
  getWorkspaceMonthlyUsageSummary,
  hasProcessedWebhookEvent,
  markWebhookEventProcessed,
  updateVoiceAndTeamState,
  updateWorkspaceBillingState,
  updateWorkspaceCoreState,
  type WorkspaceBillingState,
  type WorkspaceMonthlyUsageSummary,
} from "@brandtopost/db";
import { getCorrelationId } from "@brandtopost/observability";
import {
  broadcastWorkspaceRealtimeEvent,
  getProviders,
} from "@brandtopost/providers";

export interface VisualQuotaEvaluation {
  allowed: boolean;
  plan: PlanTier;
  visualsUsed: number;
  visualsLimit: number;
  remaining: number;
  summary: WorkspaceMonthlyUsageSummary;
}

export function evaluateVisualQuotaForWorkspace(
  workspaceId: string,
  nowUtc: Date = new Date()
): VisualQuotaEvaluation {
  const summary = getWorkspaceMonthlyUsageSummary(workspaceId, nowUtc);
  const remaining = Math.max(0, summary.visualsLimit - summary.visualsUsed);
  return {
    allowed: summary.visualsUsed < summary.visualsLimit,
    plan: summary.plan,
    visualsUsed: summary.visualsUsed,
    visualsLimit: summary.visualsLimit,
    remaining,
    summary,
  };
}

export interface CallMinutesQuotaEvaluation {
  allowed: boolean;
  plan: PlanTier;
  callSecondsUsed: number;
  callSecondsLimit: number;
  callMinutesUsed: number;
  callMinutesLimit: number;
}

export function evaluateCallMinutesQuotaForWorkspace(
  workspaceId: string,
  nowUtc: Date = new Date()
): CallMinutesQuotaEvaluation {
  const summary = getWorkspaceMonthlyUsageSummary(workspaceId, nowUtc);
  const callSecondsLimit = summary.callMinutesLimit * 60;
  return {
    allowed: summary.callSecondsUsed < callSecondsLimit,
    plan: summary.plan,
    callSecondsUsed: summary.callSecondsUsed,
    callSecondsLimit,
    callMinutesUsed: summary.callMinutesUsed,
    callMinutesLimit: summary.callMinutesLimit,
  };
}

export function applyWorkspacePlanTierWorkflow(input: {
  workspaceId: string;
  plan: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
  currentPeriodEndIso?: string | null;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  resetBaselines?: boolean;
  actor?: string;
}): WorkspaceBillingState {
  const prev = getOrCreateWorkspaceBillingState(input.workspaceId);
  const quotas = PLAN_QUOTAS[input.plan];

  const updated = updateWorkspaceBillingState(input.workspaceId, (draft) => {
    draft.plan = input.plan;
    draft.monthlyVisualsLimit = quotas.monthlyVisualsLimit;
    draft.monthlyCallMinutesLimit = quotas.monthlyCallMinutesLimit;
    if (input.subscriptionStatus !== undefined) {
      draft.subscriptionStatus = input.subscriptionStatus;
    }
    if (input.currentPeriodEndIso !== undefined) {
      draft.currentPeriodEndIso = input.currentPeriodEndIso;
    }
    if (input.stripeCustomerId !== undefined) {
      draft.stripeCustomerId = input.stripeCustomerId;
    }
    if (input.stripeSubscriptionId !== undefined) {
      draft.stripeSubscriptionId = input.stripeSubscriptionId;
    }
    if (input.resetBaselines) {
      draft.baselineVisualsUsed = 0;
      draft.baselineCallSecondsUsed = 0;
    }
  });

  const effectiveSummary = getWorkspaceMonthlyUsageSummary(input.workspaceId);

  if (getExistingVoiceAndTeamState(input.workspaceId)) {
    updateVoiceAndTeamState(input.workspaceId, (vt) => {
      vt.callSchedule.callMinutesLimit = effectiveSummary.callMinutesLimit;
      if (input.resetBaselines) {
        vt.callSchedule.callMinutesUsedThisMonth = 0;
      }
    });
  }

  if (getExistingWorkspaceCoreState(input.workspaceId)) {
    updateWorkspaceCoreState(input.workspaceId, (coreDraft) => {
      coreDraft.plan = input.plan;
      coreDraft.visualsLimit = effectiveSummary.visualsLimit;
    });
  }

  appendAuditLogEntry({
    workspaceId: input.workspaceId,
    actor: input.actor ?? "system:stripe",
    entityType: "workspace_plan",
    entityId: input.workspaceId,
    fromState: prev.plan,
    toState: input.plan,
    correlationId: getCorrelationId(),
  });

  broadcastWorkspaceRealtimeEvent({
    workspaceId: input.workspaceId,
    table: "posts",
    payload: {
      billingUpdated: true,
      plan: input.plan,
      visualsLimit: quotas.monthlyVisualsLimit,
    },
  });

  return updated;
}

export async function startStripeCheckoutWorkflow(input: {
  workspaceId: string;
  ownerEmail: string;
  plan: PaidPlanTier;
  appBaseUrl: string;
}): Promise<{ sessionId: string; checkoutUrl: string }> {
  const providers = getProviders();
  const current = getOrCreateWorkspaceBillingState(input.workspaceId);
  const cleanBase = input.appBaseUrl.replace(/\/$/, "");
  const minuteBucket = Math.floor(Date.now() / 60_000);
  const idempotencyKey = `stripe_checkout:${input.workspaceId}:${input.plan}:${minuteBucket}`;

  const successUrl =
    providers.mode === "fake"
      ? `${cleanBase}/api/billing/fake-checkout`
      : `${cleanBase}/analytics?billing=upgraded`;
  const cancelUrl = `${cleanBase}/analytics?billing=cancelled`;

  return providers.billing.createCheckoutSession(
    {
      workspaceId: input.workspaceId,
      ownerEmail: input.ownerEmail,
      plan: input.plan,
      successUrl,
      cancelUrl,
      stripeCustomerId: current.stripeCustomerId,
    },
    idempotencyKey
  );
}

export async function openStripeCustomerPortalWorkflow(input: {
  workspaceId: string;
  appBaseUrl: string;
}): Promise<{ portalUrl: string }> {
  const providers = getProviders();
  const current = getOrCreateWorkspaceBillingState(input.workspaceId);
  const customerId =
    current.stripeCustomerId ?? `cus_demo_${input.workspaceId.slice(0, 8)}`;
  const returnUrl = `${input.appBaseUrl.replace(/\/$/, "")}/analytics`;

  return providers.billing.createCustomerPortalSession({
    workspaceId: input.workspaceId,
    stripeCustomerId: customerId,
    returnUrl,
  });
}

function extractStringField(
  obj: Record<string, unknown>,
  key: string
): string | null {
  const v = obj[key];
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

function extractWorkspaceAndPlanFromStripeObject(
  obj: Record<string, unknown>
): {
  workspaceId: string | null;
  plan: PlanTier;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  subscriptionStatus: string | null;
} {
  const metadata =
    typeof obj.metadata === "object" && obj.metadata !== null
      ? (obj.metadata as Record<string, unknown>)
      : {};

  const workspaceId =
    extractStringField(metadata, "workspaceId") ??
    extractStringField(obj, "client_reference_id");

  const rawPlan = extractStringField(metadata, "plan");
  const plan: PlanTier =
    rawPlan === "team" ? "team" : rawPlan === "free" ? "free" : "pro";

  const stripeCustomerId = extractStringField(obj, "customer");
  const stripeSubscriptionId =
    extractStringField(obj, "subscription") ??
    (extractStringField(obj, "object") === "subscription"
      ? extractStringField(obj, "id")
      : null);
  const subscriptionStatus = extractStringField(obj, "status");

  return {
    workspaceId,
    plan,
    stripeCustomerId,
    stripeSubscriptionId,
    subscriptionStatus,
  };
}

export function reconcileStripeWebhookEventWorkflow(
  payload: StripeWebhookPayload
): {
  deduplicated: boolean;
  handled: boolean;
  workspaceId: string | null;
  resultingPlan?: PlanTier;
} {
  if (hasProcessedWebhookEvent("stripe", payload.id)) {
    return {
      deduplicated: true,
      handled: true,
      workspaceId: null,
    };
  }

  const info = extractWorkspaceAndPlanFromStripeObject(payload.data.object);
  const rawPeriodEnd = payload.data.object.current_period_end;
  const currentPeriodEndIso =
    typeof rawPeriodEnd === "number" && Number.isFinite(rawPeriodEnd)
      ? new Date(rawPeriodEnd * 1000).toISOString()
      : null;

  markWebhookEventProcessed("stripe", payload.id, {
    type: payload.type,
    workspaceId: info.workspaceId,
    plan: info.plan,
    subscriptionStatus: info.subscriptionStatus,
  });

  if (!info.workspaceId) {
    return {
      deduplicated: false,
      handled: false,
      workspaceId: null,
    };
  }

  if (payload.type === "checkout.session.completed") {
    const updated = applyWorkspacePlanTierWorkflow({
      workspaceId: info.workspaceId,
      plan: info.plan === "free" ? "pro" : info.plan,
      subscriptionStatus: "active",
      currentPeriodEndIso,
      stripeCustomerId: info.stripeCustomerId,
      stripeSubscriptionId: info.stripeSubscriptionId,
      actor: "webhook:stripe",
    });
    return {
      deduplicated: false,
      handled: true,
      workspaceId: info.workspaceId,
      resultingPlan: updated.plan,
    };
  }

  if (payload.type === "customer.subscription.updated") {
    const inactiveStatuses = new Set([
      "canceled",
      "unpaid",
      "incomplete_expired",
    ]);
    const targetPlan: PlanTier =
      info.subscriptionStatus && inactiveStatuses.has(info.subscriptionStatus)
        ? "free"
        : info.plan;

    const mappedSubStatus: SubscriptionStatus =
      info.subscriptionStatus === "trialing"
        ? "trialing"
        : info.subscriptionStatus === "past_due" ||
            info.subscriptionStatus === "unpaid"
          ? "past_due"
          : info.subscriptionStatus === "canceled" ||
              info.subscriptionStatus === "incomplete_expired"
            ? "canceled"
            : "active";

    const updated = applyWorkspacePlanTierWorkflow({
      workspaceId: info.workspaceId,
      plan: targetPlan,
      subscriptionStatus: mappedSubStatus,
      currentPeriodEndIso,
      stripeCustomerId: info.stripeCustomerId,
      stripeSubscriptionId: info.stripeSubscriptionId,
      actor: "webhook:stripe",
    });
    return {
      deduplicated: false,
      handled: true,
      workspaceId: info.workspaceId,
      resultingPlan: updated.plan,
    };
  }

  if (payload.type === "customer.subscription.deleted") {
    const updated = applyWorkspacePlanTierWorkflow({
      workspaceId: info.workspaceId,
      plan: "free",
      subscriptionStatus: "canceled",
      stripeSubscriptionId: null,
      actor: "webhook:stripe",
    });
    return {
      deduplicated: false,
      handled: true,
      workspaceId: info.workspaceId,
      resultingPlan: updated.plan,
    };
  }

  if (payload.type === "invoice.payment_failed") {
    updateWorkspaceBillingState(info.workspaceId, (draft) => {
      draft.subscriptionStatus = "past_due";
    });
  } else if (payload.type === "invoice.paid") {
    updateWorkspaceBillingState(info.workspaceId, (draft) => {
      if (draft.plan !== "free") {
        draft.subscriptionStatus = "active";
      }
      if (currentPeriodEndIso) {
        draft.currentPeriodEndIso = currentPeriodEndIso;
      }
    });
  }

  appendAuditLogEntry({
    workspaceId: info.workspaceId,
    actor: "webhook:stripe",
    entityType: "stripe_invoice",
    entityId: info.workspaceId,
    fromState: null,
    toState: payload.type,
    correlationId: getCorrelationId(),
  });

  return {
    deduplicated: false,
    handled: true,
    workspaceId: info.workspaceId,
  };
}

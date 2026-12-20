"use server";

import type {
  NudgeChannel,
  NudgeTone,
  PlanTier,
  PlatformRole,
  SubscriptionStatus,
  WorkspaceStatus,
} from "@brandtopost/contracts";
import {
  adminGrantBonusQuotaWorkflow,
  adminInviteWaitlistEmailWorkflow,
  adminResetWorkspaceOnboardingWorkflow,
  adminResolveIncidentWorkflow,
  adminRetryFailedPostPublishWorkflow,
  adminRevokeWorkspaceMcpTokensWorkflow,
  adminSendTargetedNudgeWorkflow,
  adminSetUserPlatformRoleWorkflow,
  adminSetWorkspaceStatusWorkflow,
  adminUpdateWorkspaceNotesWorkflow,
  adminUpdateWorkspacePlanWorkflow,
  adminUpsertFeatureFlagWorkflow,
  adminUpsertNudgeRuleWorkflow,
  runChurnRescueEmailsCronWorkflow,
  runWorkspaceHealthScoringCronWorkflow,
} from "@brandtopost/core";
import { withCorrelationContext } from "@brandtopost/observability";
import { revalidatePath } from "next/cache";
import { requireAdminActionSession } from "@/lib/admin-auth";

export async function updateWorkspacePlanAction(input: {
  workspaceId: string;
  plan: PlanTier;
  subscriptionStatus?: SubscriptionStatus;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminUpdateWorkspacePlanWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to update plan.",
    };
  }
}

export async function grantBonusQuotaAction(input: {
  workspaceId: string;
  bonusVisuals: number;
  bonusCallMinutes: number;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminGrantBonusQuotaWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to grant bonus quotas.",
    };
  }
}

export async function setWorkspaceStatusAction(input: {
  workspaceId: string;
  status: WorkspaceStatus;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminSetWorkspaceStatusWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update workspace status.",
    };
  }
}

export async function updateWorkspaceNotesAction(input: {
  workspaceId: string;
  notes: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminUpdateWorkspaceNotesWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to save notes.",
    };
  }
}

export async function resetWorkspaceOnboardingAction(input: {
  workspaceId: string;
  targetStep?: number;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminResetWorkspaceOnboardingWorkflow(session.actor, {
          workspaceId: input.workspaceId,
          targetStep: input.targetStep ?? 1,
          reason: input.reason,
        });
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to reset onboarding.",
    };
  }
}

export async function revokeWorkspaceMcpTokensAction(input: {
  workspaceId: string;
  reason: string;
}): Promise<{ ok: true; revokedCount: number } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    const res = await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => adminRevokeWorkspaceMcpTokensWorkflow(session.actor, input)
    );
    revalidatePath("/admin", "layout");
    return { ok: true, revokedCount: res.revokedCount };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to revoke MCP tokens.",
    };
  }
}

export async function setUserPlatformRoleAction(input: {
  userId: string;
  email?: string;
  platformRole: PlatformRole;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({
      requireMutation: true,
      requireSuperadmin: true,
    });
    await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () => {
        await adminSetUserPlatformRoleWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update platform role.",
    };
  }
}

export async function upsertFeatureFlagAction(input: {
  key: string;
  description: string;
  enabled: boolean;
  allowedPlans: PlanTier[];
  allowedWorkspaceIds: string[];
  configJson: Record<string, unknown>;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () => {
        await adminUpsertFeatureFlagWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update feature flag.",
    };
  }
}

export async function resolveIncidentAction(input: {
  incidentId: string;
  resolved: boolean;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () => {
        await adminResolveIncidentWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update incident status.",
    };
  }
}

export async function retryFailedPublishAction(input: {
  workspaceId: string;
  postId: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminRetryFailedPostPublishWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to retry publish job.",
    };
  }
}

export async function inviteWaitlistUserAction(input: {
  email: string;
  reason?: string;
}): Promise<
  { ok: true; previewUrl?: string } | { ok: false; error: string }
> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    const res = await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () => adminInviteWaitlistEmailWorkflow(session.actor, input)
    );
    revalidatePath("/admin", "layout");
    return { ok: true, previewUrl: res.previewUrl };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to send waitlist invite.",
    };
  }
}

export async function upsertNudgeRuleAction(input: {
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
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () => {
        await adminUpsertNudgeRuleWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to update nudge playbook.",
    };
  }
}

export async function sendTargetedNudgeAction(input: {
  workspaceId: string;
  channel: NudgeChannel;
  headline: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  reason: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    await withCorrelationContext(
      { workspaceId: input.workspaceId, actor: `admin:${session.user.email}` },
      async () => {
        await adminSendTargetedNudgeWorkflow(session.actor, input);
      }
    );
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error ? err.message : "Failed to send targeted nudge.",
    };
  }
}

export async function triggerHealthScoringAction(): Promise<
  | {
      ok: true;
      scoredCount: number;
      atRiskCount: number;
      stuckCount: number;
      powerUsersCount: number;
    }
  | { ok: false; error: string }
> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    const res = await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () => runWorkspaceHealthScoringCronWorkflow()
    );
    revalidatePath("/admin", "layout");
    return { ok: true, ...res };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to recalculate health scores.",
    };
  }
}

export async function triggerChurnRescueEmailsAction(input?: {
  dryRun?: boolean;
}): Promise<
  | {
      ok: true;
      checkedCount: number;
      eligibleCount: number;
      sentCount: number;
      skippedReason?: string;
    }
  | { ok: false; error: string }
> {
  try {
    const session = await requireAdminActionSession({ requireMutation: true });
    const res = await withCorrelationContext(
      { actor: `admin:${session.user.email}` },
      async () =>
        runChurnRescueEmailsCronWorkflow({ dryRun: input?.dryRun ?? false })
    );
    revalidatePath("/admin", "layout");
    return { ok: true, ...res };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : "Failed to run churn-rescue email sweep.",
    };
  }
}

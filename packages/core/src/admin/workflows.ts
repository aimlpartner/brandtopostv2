import { getAdminEmailAllowlist, getEnv } from "@brandtopost/config";
import {
  AdminGrantBonusQuotaInputSchema,
  AdminInviteWaitlistInputSchema,
  AdminResetOnboardingInputSchema,
  AdminResolveIncidentInputSchema,
  AdminSetUserRoleInputSchema,
  AdminSetWorkspaceStatusInputSchema,
  AdminUpdateWorkspaceNotesInputSchema,
  AdminUpdateWorkspacePlanInputSchema,
  AdminUpsertFeatureFlagInputSchema,
  TASK_IDS,
  type PlanTier,
  type PlatformRole,
  type SubscriptionStatus,
} from "@brandtopost/contracts";
import {
  appendAdminAuditLog,
  flushPendingAdminTelemetryWrites,
  flushPendingPostgresWrites,
  getExistingVoiceAndTeamState,
  getExistingWorkspaceCoreState,
  getFeatureFlag,
  getOrCreateOnboardingState,
  getOrCreateWorkspaceBillingState,
  getUserPlatformRole,
  getWorkspaceGovernance,
  getWorkspaceMonthlyUsageSummary,
  hydrateWorkspaceFromPostgres,
  listWorkspaceMcpConnections,
  resolveSystemIncident,
  revokeMcpConnectionById,
  setUserPlatformRole,
  updateOnboardingState,
  updateVoiceAndTeamState,
  updateWorkspaceBillingState,
  updateWorkspaceCoreState,
  updateWorkspaceGovernance,
  updateWorkspacePostById,
  upsertFeatureFlag,
  type FeatureFlagRecord,
  type WorkspaceBillingState,
  type WorkspaceGovernanceRecord,
} from "@brandtopost/db";
import { getCorrelationId } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { applyWorkspacePlanTierWorkflow } from "../billing/workflows";
import { transitionPostStatus } from "../state-machines";

export interface AdminActorContext {
  adminUserId: string;
  adminEmail: string;
  role: PlatformRole;
}

export interface PlatformAdminAccess {
  isAdmin: boolean;
  role: PlatformRole;
  canMutate: boolean;
  isSuperadmin: boolean;
}

export async function resolvePlatformAdminAccess(user: {
  userId: string;
  email: string;
}): Promise<PlatformAdminAccess> {
  const cleanEmail = user.email.trim().toLowerCase();
  const env = getEnv();
  const allowlist = getAdminEmailAllowlist(env);

  let role: PlatformRole = "user";
  if (allowlist.has(cleanEmail)) {
    role = "superadmin";
  } else {
    role = await getUserPlatformRole(user.userId, cleanEmail);
    if (
      role === "user" &&
      env.PROVIDERS_MODE === "fake" &&
      allowlist.size === 0 &&
      cleanEmail === "arjun@brandtopost.com"
    ) {
      role = "superadmin";
    }
  }

  const isAdmin =
    role === "support" || role === "admin" || role === "superadmin";
  return {
    isAdmin,
    role,
    canMutate: role === "admin" || role === "superadmin",
    isSuperadmin: role === "superadmin",
  };
}

export async function isFeatureEnabledForWorkspace(
  key: string,
  ctx: { workspaceId?: string; plan?: PlanTier } = {}
): Promise<boolean> {
  const flag = await getFeatureFlag(key);
  if (!flag) return false;

  if (ctx.workspaceId && flag.allowedWorkspaceIds.includes(ctx.workspaceId)) {
    return true;
  }

  if (!flag.enabled) {
    return false;
  }

  if (flag.allowedPlans.length > 0 && ctx.plan) {
    return flag.allowedPlans.includes(ctx.plan);
  }

  return true;
}

export async function adminUpdateWorkspacePlanWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<WorkspaceBillingState> {
  const input = AdminUpdateWorkspacePlanInputSchema.parse(rawInput);
  await hydrateWorkspaceFromPostgres(input.workspaceId);

  const before = getOrCreateWorkspaceBillingState(input.workspaceId);
  const subStatus: SubscriptionStatus =
    input.subscriptionStatus ??
    (input.plan === "free" ? "none" : "comped");

  const updated = applyWorkspacePlanTierWorkflow({
    workspaceId: input.workspaceId,
    plan: input.plan,
    subscriptionStatus: subStatus,
    actor: `admin:${actor.adminEmail}`,
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "workspace.plan.update",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason,
    beforeJson: {
      plan: before.plan,
      subscriptionStatus: before.subscriptionStatus,
      monthlyVisualsLimit: before.monthlyVisualsLimit,
      monthlyCallMinutesLimit: before.monthlyCallMinutesLimit,
    },
    afterJson: {
      plan: updated.plan,
      subscriptionStatus: updated.subscriptionStatus,
      monthlyVisualsLimit: updated.monthlyVisualsLimit,
      monthlyCallMinutesLimit: updated.monthlyCallMinutesLimit,
    },
    correlationId: getCorrelationId(),
  });

  await flushPendingPostgresWrites();
  await flushPendingAdminTelemetryWrites();
  return updated;
}

export async function adminGrantBonusQuotaWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<WorkspaceBillingState> {
  const input = AdminGrantBonusQuotaInputSchema.parse(rawInput);
  await hydrateWorkspaceFromPostgres(input.workspaceId);

  const before = getOrCreateWorkspaceBillingState(input.workspaceId);
  const updated = updateWorkspaceBillingState(input.workspaceId, (draft) => {
    draft.bonusVisuals = input.bonusVisuals;
    draft.bonusCallMinutes = input.bonusCallMinutes;
  });

  const effective = getWorkspaceMonthlyUsageSummary(input.workspaceId);
  if (getExistingWorkspaceCoreState(input.workspaceId)) {
    updateWorkspaceCoreState(input.workspaceId, (ws) => {
      ws.visualsLimit = effective.visualsLimit;
    });
  }
  if (getExistingVoiceAndTeamState(input.workspaceId)) {
    updateVoiceAndTeamState(input.workspaceId, (vt) => {
      vt.callSchedule.callMinutesLimit = effective.callMinutesLimit;
    });
  }

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "workspace.quota.grant_bonus",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason,
    beforeJson: {
      bonusVisuals: before.bonusVisuals,
      bonusCallMinutes: before.bonusCallMinutes,
    },
    afterJson: {
      bonusVisuals: updated.bonusVisuals,
      bonusCallMinutes: updated.bonusCallMinutes,
      effectiveVisualsLimit: effective.visualsLimit,
      effectiveCallMinutesLimit: effective.callMinutesLimit,
    },
    correlationId: getCorrelationId(),
  });

  await flushPendingPostgresWrites();
  await flushPendingAdminTelemetryWrites();
  return updated;
}

export async function adminSetWorkspaceStatusWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<WorkspaceGovernanceRecord> {
  const input = AdminSetWorkspaceStatusInputSchema.parse(rawInput);
  const before = await getWorkspaceGovernance(input.workspaceId);

  const updated = await updateWorkspaceGovernance(input.workspaceId, {
    status: input.status,
    suspendedReason: input.status === "suspended" ? input.reason : null,
    suspendedAtIso:
      input.status === "suspended" ? new Date().toISOString() : null,
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action:
      input.status === "suspended"
        ? "workspace.suspend"
        : "workspace.unsuspend",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason,
    beforeJson: {
      status: before.status,
      suspendedReason: before.suspendedReason,
    },
    afterJson: {
      status: updated.status,
      suspendedReason: updated.suspendedReason,
    },
    correlationId: getCorrelationId(),
  });

  await flushPendingAdminTelemetryWrites();
  return updated;
}

export async function adminUpdateWorkspaceNotesWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<WorkspaceGovernanceRecord> {
  const input = AdminUpdateWorkspaceNotesInputSchema.parse(rawInput);
  const before = await getWorkspaceGovernance(input.workspaceId);

  const updated = await updateWorkspaceGovernance(input.workspaceId, {
    adminNotes: input.notes.trim(),
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "workspace.notes.update",
    targetWorkspaceId: input.workspaceId,
    reason: "Updated internal support notes",
    beforeJson: { notesLength: before.adminNotes.length },
    afterJson: { notesLength: updated.adminNotes.length },
    correlationId: getCorrelationId(),
  });

  return updated;
}

export async function adminResetWorkspaceOnboardingWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<{ onboardingStep: number; onboardingCompleted: boolean }> {
  const input = AdminResetOnboardingInputSchema.parse(rawInput);
  await hydrateWorkspaceFromPostgres(input.workspaceId);

  const current = getOrCreateOnboardingState({
    workspaceId: input.workspaceId,
    ownerUserId: input.workspaceId,
    fullName: "Founder",
  });

  const next = updateOnboardingState(input.workspaceId, (draft) => {
    draft.onboardingCompleted = false;
    draft.onboardingStep = input.targetStep;
    if (draft.linkedinScanStatus === "running") {
      draft.linkedinScanStatus = "idle";
    }
    if (draft.siteCrawlStatus === "running") {
      draft.siteCrawlStatus = "idle";
    }
    if (draft.starterPostsStatus === "running") {
      draft.starterPostsStatus = "idle";
    }
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "workspace.onboarding.reset",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason,
    beforeJson: {
      onboardingStep: current.onboardingStep,
      onboardingCompleted: current.onboardingCompleted,
    },
    afterJson: {
      onboardingStep: next.onboardingStep,
      onboardingCompleted: next.onboardingCompleted,
    },
    correlationId: getCorrelationId(),
  });

  await flushPendingPostgresWrites();
  return {
    onboardingStep: next.onboardingStep,
    onboardingCompleted: next.onboardingCompleted,
  };
}

export async function adminRevokeWorkspaceMcpTokensWorkflow(
  actor: AdminActorContext,
  input: { workspaceId: string; reason: string }
): Promise<{ revokedCount: number }> {
  await hydrateWorkspaceFromPostgres(input.workspaceId);
  const active = listWorkspaceMcpConnections(input.workspaceId);
  let revokedCount = 0;
  for (const conn of active) {
    if (revokeMcpConnectionById(input.workspaceId, conn.id)) {
      revokedCount += 1;
    }
  }

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "workspace.mcp.revoke_all",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason,
    beforeJson: { activeMcpTokens: active.length },
    afterJson: { revokedCount },
    correlationId: getCorrelationId(),
  });

  await flushPendingPostgresWrites();
  return { revokedCount };
}

export async function adminSetUserPlatformRoleWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<{ userId: string; platformRole: PlatformRole }> {
  if (actor.role !== "superadmin") {
    throw new Error("Only superadmins can modify platform roles.");
  }
  const input = AdminSetUserRoleInputSchema.parse(rawInput);
  if (input.userId === actor.adminUserId && input.platformRole !== "superadmin") {
    throw new Error("Superadmins cannot demote their own platform role.");
  }

  const prevRole = await getUserPlatformRole(input.userId, input.email ?? "");
  await setUserPlatformRole({
    userId: input.userId,
    email: input.email,
    platformRole: input.platformRole,
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "user.role.update",
    targetUserId: input.userId,
    reason: input.reason,
    beforeJson: { platformRole: prevRole },
    afterJson: { platformRole: input.platformRole },
    correlationId: getCorrelationId(),
  });

  return { userId: input.userId, platformRole: input.platformRole };
}

export async function adminUpsertFeatureFlagWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<FeatureFlagRecord> {
  const input = AdminUpsertFeatureFlagInputSchema.parse(rawInput);
  const before = await getFeatureFlag(input.key);

  const updated = await upsertFeatureFlag({
    key: input.key,
    description: input.description,
    enabled: input.enabled,
    allowedPlans: input.allowedPlans,
    allowedWorkspaceIds: input.allowedWorkspaceIds,
    configJson: input.configJson,
    updatedBy: actor.adminEmail,
  });

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: `feature_flag.update:${input.key}`,
    reason: input.reason,
    beforeJson: before
      ? {
          enabled: before.enabled,
          allowedPlans: before.allowedPlans,
          allowedWorkspaceIds: before.allowedWorkspaceIds,
        }
      : null,
    afterJson: {
      enabled: updated.enabled,
      allowedPlans: updated.allowedPlans,
      allowedWorkspaceIds: updated.allowedWorkspaceIds,
      configJson: updated.configJson,
    },
    correlationId: getCorrelationId(),
  });

  return updated;
}

export async function adminResolveIncidentWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<{ incidentId: string; resolved: boolean }> {
  const input = AdminResolveIncidentInputSchema.parse(rawInput);
  await resolveSystemIncident(input.incidentId, input.resolved);

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: input.resolved ? "incident.resolve" : "incident.reopen",
    reason: input.resolved
      ? "Marked incident resolved"
      : "Reopened incident",
    afterJson: { incidentId: input.incidentId, resolved: input.resolved },
    correlationId: getCorrelationId(),
  });

  return input;
}

export async function adminRetryFailedPostPublishWorkflow(
  actor: AdminActorContext,
  input: { workspaceId: string; postId: string; reason?: string }
): Promise<{ postId: string; status: string; queued: boolean }> {
  await hydrateWorkspaceFromPostgres(input.workspaceId);
  const nowIso = new Date().toISOString();

  const updated = updateWorkspacePostById(
    input.workspaceId,
    input.postId,
    (post) => {
      if (post.status === "failed") {
        const res = transitionPostStatus({
          postId: post.id,
          workspaceId: input.workspaceId,
          currentStatus: post.status,
          nextStatus: "scheduled",
          currentVersion: post.version,
          expectedVersion: post.version,
          actor: `admin:${actor.adminEmail}`,
          correlationId: getCorrelationId(),
        });
        post.status = res.nextStatus;
        post.scheduledForIso = nowIso;
        post.lastPublishError = null;
        post.version = res.nextVersion;
      }
    }
  );

  if (!updated) {
    throw new Error("Post not found in workspace.");
  }

  const correlationId = getCorrelationId();
  const idempotencyKey = `publish:${updated.id}:v${updated.version}`;
  await getProviders().jobQueue.enqueue(
    TASK_IDS.publishSchedulePost,
    {
      workspaceId: input.workspaceId,
      id: updated.id,
      expectedVersion: updated.version,
      idempotencyKey,
      correlationId,
    },
    { idempotencyKey }
  );

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "post.publish.retry",
    targetWorkspaceId: input.workspaceId,
    reason: input.reason ?? "Admin retried failed publish job",
    afterJson: {
      postId: updated.id,
      status: updated.status,
      version: updated.version,
    },
    correlationId,
  });

  await flushPendingPostgresWrites();
  return { postId: updated.id, status: updated.status, queued: true };
}

export async function adminInviteWaitlistEmailWorkflow(
  actor: AdminActorContext,
  rawInput: unknown
): Promise<{ email: string; sent: boolean; previewUrl?: string }> {
  const input = AdminInviteWaitlistInputSchema.parse(rawInput);
  const env = getEnv();
  const redirectTo = `${env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/auth/callback`;
  const idempotencyKey = `admin_waitlist_invite:${input.email.toLowerCase()}:${Math.floor(Date.now() / 60_000)}`;

  const res = await getProviders().auth.sendMagicLink(
    {
      email: input.email.toLowerCase(),
      redirectTo,
    },
    idempotencyKey
  );

  await appendAdminAuditLog({
    adminUserId: actor.adminUserId,
    adminEmail: actor.adminEmail,
    action: "waitlist.invite",
    reason: input.reason ?? "Invited waitlist user via magic link",
    afterJson: {
      email: input.email.toLowerCase(),
      sent: res.sent,
    },
    correlationId: getCorrelationId(),
  });

  return {
    email: input.email.toLowerCase(),
    sent: res.sent,
    previewUrl: res.previewUrl,
  };
}

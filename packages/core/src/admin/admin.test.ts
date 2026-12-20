import { randomUUID } from "node:crypto";
import { resetEnvCache } from "@brandtopost/config";
import {
  getAdminAiUsageSnapshot,
  getAdminOperationsSnapshot,
  getWorkspaceGovernance,
  listAdminAuditLogs,
  resetAdminMemoryStoreForTests,
  setUserPlatformRole,
} from "@brandtopost/db";
import {
  captureClassifiedError,
  clearCapturedIncidents,
  clearRecentAiCallMetrics,
  recordAiCallMetric,
} from "@brandtopost/observability";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  evaluateCallMinutesQuotaForWorkspace,
  evaluateVisualQuotaForWorkspace,
} from "../billing/workflows";
import {
  adminGrantBonusQuotaWorkflow,
  adminResolveIncidentWorkflow,
  adminSetWorkspaceStatusWorkflow,
  adminUpdateWorkspacePlanWorkflow,
  adminUpsertFeatureFlagWorkflow,
  isFeatureEnabledForWorkspace,
  resolvePlatformAdminAccess,
} from "./workflows";

const ADMIN_ACTOR = {
  adminUserId: "00000000-0000-4000-a000-000000000099",
  adminEmail: "founder@brandtopost.com",
  role: "superadmin" as const,
};

const WS_ID = "00000000-0000-4000-a000-000000000123";

describe("Admin Control Plane Workflows, AI Ledger & Governance", () => {
  const originalAllowlist = process.env.ADMIN_EMAIL_ALLOWLIST;

  beforeEach(() => {
    resetEnvCache();
    resetAdminMemoryStoreForTests();
    clearRecentAiCallMetrics();
    clearCapturedIncidents();
  });

  afterEach(() => {
    if (originalAllowlist === undefined) {
      delete process.env.ADMIN_EMAIL_ALLOWLIST;
    } else {
      process.env.ADMIN_EMAIL_ALLOWLIST = originalAllowlist;
    }
    resetEnvCache();
  });

  it("enforces allowlist, DB roles, read-only support, and non-admin rejection", async () => {
    process.env.ADMIN_EMAIL_ALLOWLIST = "founder@brandtopost.com, ops@brandtopost.com";
    resetEnvCache();

    const allowlisted = await resolvePlatformAdminAccess({
      userId: "00000000-0000-4000-a000-000000000001",
      email: "Founder@BrandToPost.com",
    });
    expect(allowlisted).toEqual({
      isAdmin: true,
      role: "superadmin",
      canMutate: true,
      isSuperadmin: true,
    });

    const regularUser = await resolvePlatformAdminAccess({
      userId: "00000000-0000-4000-a000-000000000002",
      email: "customer@example.com",
    });
    expect(regularUser).toEqual({
      isAdmin: false,
      role: "user",
      canMutate: false,
      isSuperadmin: false,
    });

    await setUserPlatformRole({
      userId: "00000000-0000-4000-a000-000000000003",
      email: "support@brandtopost.com",
      platformRole: "support",
    });
    const supportAccess = await resolvePlatformAdminAccess({
      userId: "00000000-0000-4000-a000-000000000003",
      email: "support@brandtopost.com",
    });
    expect(supportAccess).toEqual({
      isAdmin: true,
      role: "support",
      canMutate: false,
      isSuperadmin: false,
    });
  });

  it("captures AI token/cost telemetry via observability sink and aggregates models & tasks", async () => {
    recordAiCallMetric({
      workspaceId: WS_ID,
      task: "writer",
      model: "gemini-4-carbon",
      promptVersion: "writer@v1",
      inputTokens: 1500,
      outputTokens: 500,
      costMicros: 11_250,
      latencyMs: 1200,
      succeeded: true,
      errorCode: null,
    });
    recordAiCallMetric({
      workspaceId: WS_ID,
      task: "writer",
      model: "gemini-4-carbon",
      promptVersion: "writer@v1",
      inputTokens: 0,
      outputTokens: 0,
      costMicros: 0,
      latencyMs: 5000,
      succeeded: false,
      errorCode: "GEMINI_TIMEOUT",
    });

    const snap = await getAdminAiUsageSnapshot(30);
    expect(snap.totals.calls).toBe(2);
    expect(snap.totals.succeededCalls).toBe(1);
    expect(snap.totals.failedCalls).toBe(1);
    expect(snap.totals.inputTokens).toBe(1500);
    expect(snap.totals.outputTokens).toBe(500);
    expect(snap.totals.totalCostUsd).toBeCloseTo(0.0113, 3);
    expect(snap.byModel[0]?.model).toBe("gemini-4-carbon");
    expect(snap.byModel[0]?.errorRatePct).toBe(50);
  });

  it("applies plan overrides and bonus quotas that immediately expand visual and call limits", async () => {
    const testWsId = randomUUID();
    await adminUpdateWorkspacePlanWorkflow(ADMIN_ACTOR, {
      workspaceId: testWsId,
      plan: "free",
      subscriptionStatus: "none",
      reason: "Test downgrade to free baseline",
    });

    const beforeVisual = evaluateVisualQuotaForWorkspace(testWsId);
    expect(beforeVisual.visualsLimit).toBe(5);

    await adminGrantBonusQuotaWorkflow(ADMIN_ACTOR, {
      workspaceId: testWsId,
      bonusVisuals: 25,
      bonusCallMinutes: 30,
      reason: "Founding customer goodwill bonus",
    });

    const afterVisual = evaluateVisualQuotaForWorkspace(testWsId);
    const afterCall = evaluateCallMinutesQuotaForWorkspace(testWsId);
    expect(afterVisual.visualsLimit).toBe(30);
    expect(afterCall.callMinutesLimit).toBe(40);

    const audits = await listAdminAuditLogs({ workspaceId: testWsId });
    expect(audits.some((a) => a.action === "workspace.quota.grant_bonus")).toBe(
      true
    );
  });

  it("suspends and unsuspends workspaces with immutable admin audit logs", async () => {
    await adminSetWorkspaceStatusWorkflow(ADMIN_ACTOR, {
      workspaceId: WS_ID,
      status: "suspended",
      reason: "Automated abuse threshold triggered",
    });

    const suspended = await getWorkspaceGovernance(WS_ID);
    expect(suspended.status).toBe("suspended");
    expect(suspended.suspendedReason).toBe(
      "Automated abuse threshold triggered"
    );

    await adminSetWorkspaceStatusWorkflow(ADMIN_ACTOR, {
      workspaceId: WS_ID,
      status: "active",
      reason: "Verified legitimate customer usage",
    });

    const restored = await getWorkspaceGovernance(WS_ID);
    expect(restored.status).toBe("active");
    expect(restored.suspendedReason).toBeNull();

    const audits = await listAdminAuditLogs({ workspaceId: WS_ID });
    expect(audits.map((a) => a.action)).toEqual([
      "workspace.unsuspend",
      "workspace.suspend",
    ]);
  });

  it("evaluates feature flags by global state, plan tier, and workspace UUID override", async () => {
    await adminUpsertFeatureFlagWorkflow(ADMIN_ACTOR, {
      key: "beta_carousel_studio",
      description: "Pro & Team carousel beta",
      enabled: true,
      allowedPlans: ["pro", "team"],
      allowedWorkspaceIds: [WS_ID],
      configJson: {},
      reason: "Enable beta flag for Pro/Team + specific VIP free workspace",
    });

    expect(
      await isFeatureEnabledForWorkspace("beta_carousel_studio", {
        plan: "pro",
      })
    ).toBe(true);
    expect(
      await isFeatureEnabledForWorkspace("beta_carousel_studio", {
        plan: "free",
        workspaceId: "00000000-0000-4000-a000-000000000999",
      })
    ).toBe(false);
    expect(
      await isFeatureEnabledForWorkspace("beta_carousel_studio", {
        plan: "free",
        workspaceId: WS_ID,
      })
    ).toBe(true);
  });

  it("persists classified errors to system_incidents and resolves them via admin workflow", async () => {
    const captured = captureClassifiedError({
      error: new Error("Simulated upstream 502"),
      category: "TRANSIENT",
      code: "UPSTREAM_502",
      source: "test_suite",
      workspaceId: WS_ID,
    });

    const opsBefore = await getAdminOperationsSnapshot();
    expect(opsBefore.incidentCounts.open).toBeGreaterThanOrEqual(1);
    expect(opsBefore.incidents.some((i) => i.id === captured.id)).toBe(true);

    await adminResolveIncidentWorkflow(ADMIN_ACTOR, {
      incidentId: captured.id,
      resolved: true,
    });

    const opsAfter = await getAdminOperationsSnapshot();
    const resolvedItem = opsAfter.incidents.find((i) => i.id === captured.id);
    expect(resolvedItem?.resolvedAtIso).toBeTruthy();
  });
});

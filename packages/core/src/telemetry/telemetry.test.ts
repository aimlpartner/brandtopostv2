import { randomUUID } from "node:crypto";
import {
  getAdminEngagementOverview,
  getAdminProductAnalyticsOverview,
  getOrCreateWorkspaceCoreState,
  getWorkspaceBehaviorSummary,
  listWorkspaceNudgeDeliveries,
  recordProductEventsBatch,
  sanitizeTelemetryProperties,
  updateOnboardingState,
  updateWorkspaceCoreState,
  upsertFeatureFlag,
  type AdminWorkspaceListItem,
} from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  adminSendTargetedNudgeWorkflow,
  adminUpsertNudgeRuleWorkflow,
  computeWorkspaceHealthProfile,
  evaluateContextualNudgeForWorkspace,
  recordNudgeInteractionWorkflow,
  runChurnRescueEmailsCronWorkflow,
  runWorkspaceHealthScoringCronWorkflow,
} from "./workflows";

describe("Phase 3 & 4 — Behavioral Telemetry, Health Scoring & Contextual Nudge Engine", () => {
  it("sanitizes telemetry properties to prevent free-text, draft, or secret leakage", () => {
    const clean = sanitizeTelemetryProperties({
      step: 3,
      mode: "ai",
      success: true,
      body: "My confidential LinkedIn draft body text",
      draft: "Secret draft",
      token: "eyJhbGci...",
      password: "abc",
      longString: "x".repeat(250),
    });

    expect(clean).toEqual({
      step: 3,
      mode: "ai",
      success: true,
    });
  });

  it("computes deterministic Health Score, Friction Score, Lifecycle Stage, and PQL flags", () => {
    const now = Date.now();
    const baseWs: Pick<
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
    > = {
      onboardingCompleted: true,
      linkedinConnected: true,
      companyBrandEnabled: true,
      postsTotal: 6,
      postsPublished: 3,
      postsScheduled: 2,
      visualsUsed: 4,
      visualsLimit: 5,
      callMinutesUsed: 3,
      callMinutesLimit: 10,
      plan: "free",
      lastSeenAtIso: new Date(now - 2 * 3600_000).toISOString(),
      createdAtIso: new Date(now - 10 * 86_400_000).toISOString(),
    };

    const powerProfile = computeWorkspaceHealthProfile({
      workspace: baseWs,
      behavior: {
        workspaceId: "ws-1",
        totalEvents30d: 45,
        totalEvents7d: 20,
        lastEventAtIso: new Date(now - 3600_000).toISOString(),
        visitedStudios30d: ["posts", "voice", "calendar", "styles", "brain"],
        visitedStudios7d: ["posts", "voice", "calendar"],
        postsViews7d: 5,
        visualRegens24h: 0,
        frictionEvents24h: 0,
        frictionEvents7d: 0,
        frictionByType7d: {},
        onboardingStep3DwellMs: 0,
        recentErrorCount15m: 0,
      },
      nowMs: now,
    });

    expect(powerProfile.healthScore).toBe(100);
    expect(powerProfile.frictionScore).toBe(0);
    expect(powerProfile.lifecycleStage).toBe("power_user");
    expect(powerProfile.isPql).toBe(true);

    const stuckProfile = computeWorkspaceHealthProfile({
      workspace: {
        ...baseWs,
        onboardingCompleted: false,
        linkedinConnected: false,
        postsTotal: 0,
        postsPublished: 0,
        postsScheduled: 0,
        visualsUsed: 0,
        createdAtIso: new Date(now - 48 * 3600_000).toISOString(),
      },
      behavior: {
        workspaceId: "ws-2",
        totalEvents30d: 5,
        totalEvents7d: 5,
        lastEventAtIso: new Date(now - 2 * 3600_000).toISOString(),
        visitedStudios30d: [],
        visitedStudios7d: [],
        postsViews7d: 0,
        visualRegens24h: 0,
        frictionEvents24h: 2,
        frictionEvents7d: 2,
        frictionByType7d: {
          "friction.post_error_exit": 1,
          "friction.rage_click": 2,
        },
        onboardingStep3DwellMs: 45_000,
        recentErrorCount15m: 1,
      },
      nowMs: now,
    });

    expect(stuckProfile.lifecycleStage).toBe("stuck");
    expect(stuckProfile.frictionScore).toBeGreaterThanOrEqual(30);
    expect(stuckProfile.healthScore).toBeLessThan(40);
  });

  it("evaluates contextual nudges with calmness, cooldowns, kill switch, and goal conversion", async () => {
    const wsId = randomUUID();
    const userId = randomUUID();
    const sessionA = `sess_${randomUUID().slice(0, 8)}`;

    updateOnboardingState(wsId, (draft) => {
      draft.onboardingCompleted = true;
      draft.onboardingStep = 8;
    });
    getOrCreateWorkspaceCoreState({
      workspaceId: wsId,
      ownerUserId: userId,
      fullName: "Test Founder",
    });
    updateWorkspaceCoreState(wsId, (draft) => {
      draft.linkedinConnected = true;
    });

    // Simulate 3 visual regenerations in 24h to trigger visual_retry_art_direction
    await recordProductEventsBatch({
      workspaceId: wsId,
      userId,
      events: [
        {
          eventName: "visual.regenerated",
          category: "engagement",
          path: "/posts",
          sessionId: sessionA,
          properties: { format: "single" },
        },
        {
          eventName: "visual.regenerated",
          category: "engagement",
          path: "/posts",
          sessionId: sessionA,
          properties: { format: "single" },
        },
        {
          eventName: "visual.regenerated",
          category: "engagement",
          path: "/posts",
          sessionId: sessionA,
          properties: { format: "single" },
        },
      ],
    });

    const summary = await getWorkspaceBehaviorSummary(wsId);
    expect(summary.visualRegens24h).toBe(3);

    const nudge1 = await evaluateContextualNudgeForWorkspace({
      workspaceId: wsId,
      userId,
      path: "/posts",
      sessionId: sessionA,
    });
    expect(nudge1).not.toBeNull();
    expect(nudge1?.ruleKey).toBe("visual_retry_art_direction");

    // Calmness guarantee: same session should not show a second automated nudge
    const secondInSameSession = await evaluateContextualNudgeForWorkspace({
      workspaceId: wsId,
      userId,
      path: "/posts",
      sessionId: sessionA,
    });
    expect(secondInSameSession).toBeNull();

    // User clicks nudge
    await recordNudgeInteractionWorkflow({
      workspaceId: wsId,
      userId,
      sessionId: sessionA,
      path: "/posts",
      rawInput: { deliveryId: nudge1!.deliveryId, action: "clicked" },
    });

    // Firing goalEvent ("post.scheduled") attributes conversion to the delivery
    await recordProductEventsBatch({
      workspaceId: wsId,
      userId,
      events: [
        {
          eventName: "post.scheduled",
          category: "activation",
          path: "/calendar",
          sessionId: sessionA,
          properties: {},
        },
      ],
    });
    // Allow microtask attribution to settle
    await new Promise((r) => setTimeout(r, 20));

    const deliveries = await listWorkspaceNudgeDeliveries(wsId, 10);
    expect(deliveries.some((d) => d.id === nudge1!.deliveryId && d.status === "converted")).toBe(true);

    // Kill switch disables nudges immediately
    await upsertFeatureFlag({
      key: "contextual_nudges_enabled",
      description: "Test toggle",
      enabled: false,
      allowedPlans: [],
      allowedWorkspaceIds: [],
      configJson: {},
      updatedBy: "test",
    });

    const suppressed = await evaluateContextualNudgeForWorkspace({
      workspaceId: wsId,
      userId,
      path: "/posts",
      sessionId: `sess_${randomUUID().slice(0, 8)}`,
    });
    expect(suppressed).toBeNull();

    // Restore kill switch
    await upsertFeatureFlag({
      key: "contextual_nudges_enabled",
      description: "Restore",
      enabled: true,
      allowedPlans: ["free", "pro", "team"],
      allowedWorkspaceIds: [],
      configJson: {},
      updatedBy: "test",
    });
  });

  it("supports admin playbook updates, targeted nudges, health scoring cron, and analytics DTOs", async () => {
    const actor = {
      adminUserId: randomUUID(),
      adminEmail: "founder@brandtopost.com",
      role: "superadmin" as const,
    };

    const updatedRule = await adminUpsertNudgeRuleWorkflow(actor, {
      key: "discover_styles_studio",
      name: "Discover Style Cloner",
      description: "Updated copy",
      channel: "in_app",
      triggerType: "untapped_studio_styles",
      enabled: true,
      priority: 52,
      cooldownHours: 72,
      targetPaths: ["/posts", "/inspiration"],
      headline: "Clone any creator's LinkedIn cadence",
      body: "Try Writing Styles to lock in your signature hook and rhythm.",
      ctaLabel: "Try Styles",
      ctaHref: "/styles",
      tone: "cobalt",
      goalEvent: "feature.used",
      reason: "Tighten CTA copy",
    });
    expect(updatedRule.priority).toBe(52);

    const scoreRun = await runWorkspaceHealthScoringCronWorkflow();
    expect(scoreRun.scoredCount).toBeGreaterThanOrEqual(1);

    const churnDry = await runChurnRescueEmailsCronWorkflow({ dryRun: true });
    expect(churnDry.checkedCount).toBeGreaterThanOrEqual(1);

    const demoWsId = "00000000-0000-4000-a000-000000000001";
    getOrCreateWorkspaceCoreState({
      workspaceId: demoWsId,
      ownerUserId: "00000000-0000-4000-a000-000000000002",
      fullName: "Arjun Mehta",
    });
    const targeted = await adminSendTargetedNudgeWorkflow(actor, {
      workspaceId: demoWsId,
      channel: "in_app",
      headline: "Quick tip from the founders",
      body: "Try Voice Capture on your next commute for 3 instant drafts.",
      ctaLabel: "Open Voice",
      ctaHref: "/voice",
      reason: "Founder concierge outreach",
    });
    expect(targeted.ruleKey).toBe("admin_targeted_tip");

    const analyticsDto = await getAdminProductAnalyticsOverview(30);
    expect(analyticsDto.onboardingFunnel).toHaveLength(8);
    expect(analyticsDto.featureAdoptionMatrix).toHaveLength(9);

    const engagementDto = await getAdminEngagementOverview();
    expect(engagementDto.rules.length).toBeGreaterThanOrEqual(9);
  });
});

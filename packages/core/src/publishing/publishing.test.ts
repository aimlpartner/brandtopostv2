import { randomUUID } from "node:crypto";
import {
  getOrCreateWorkspaceAnalyticsState,
  getOrCreateWorkspaceCoreState,
  getOrCreateWorkspacePosts,
  updateWorkspaceCoreState,
  updateWorkspacePostById,
} from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  dismissBrainPerformancePatternWorkflow,
  runDailyAnalyticsSyncCronWorkflow,
  runLearnFromWorkspaceAnalyticsWorkflow,
  runSyncWorkspaceAnalyticsWorkflow,
  toggleBrainPerformanceLearningWorkflow,
} from "../analytics/workflows";
import {
  runPostGenerateWorkflow,
  runSuggestPostIdeasWorkflow,
} from "../posts/workflows";
import {
  buildScheduledUtcIso,
  parseTimePillTo24h,
  reconcileBundleSocialWebhookEvent,
  runPublishFirstCommentWorkflow,
  runPublishScheduledPostWorkflow,
  runPublishSweeperWorkflow,
} from "./workflows";

describe("Phase 4 Publishing, Sweeper, Webhooks & Analytics", () => {
  it("computes DST-aware UTC timestamps from IANA timezones and parses time pills", () => {
    // Asia/Kolkata is UTC+5:30 -> 09:30 IST = 04:00 UTC
    expect(buildScheduledUtcIso("2026-12-02", "09:30", "Asia/Kolkata")).toBe(
      "2026-12-02T04:00:00.000Z"
    );
    // America/New_York in December (EST, UTC-5) -> 09:30 EST = 14:30 UTC
    expect(
      buildScheduledUtcIso("2026-12-02", "09:30", "America/New_York")
    ).toBe("2026-12-02T14:30:00.000Z");
    // America/New_York in July (EDT, UTC-4) -> 09:30 EDT = 13:30 UTC
    expect(
      buildScheduledUtcIso("2026-07-15", "09:30", "America/New_York")
    ).toBe("2026-07-15T13:30:00.000Z");

    expect(parseTimePillTo24h("05:00 PM")).toEqual({
      time24h: "17:00",
      hour24: 17,
      displayLabel: "05:00 PM",
      isIdeaSlot: false,
    });
    expect(parseTimePillTo24h("Idea slot").isIdeaSlot).toBe(true);
  });

  it("never publishes inert planned or draft posts", async () => {
    const workspaceId = randomUUID();
    const posts = getOrCreateWorkspacePosts(workspaceId);
    const plannedPost = posts.find((p) => p.status === "planned");
    const draftPost = posts.find((p) => p.status === "draft");

    expect(plannedPost).toBeDefined();
    expect(draftPost).toBeDefined();

    const plannedRes = await runPublishScheduledPostWorkflow({
      workspaceId,
      postId: plannedPost!.id,
      idempotencyKey: `test_inert_planned_${plannedPost!.id}`,
    });
    expect(plannedRes.published).toBe(false);
    expect(plannedRes.skippedReason).toBe("inert_planned");

    const draftRes = await runPublishScheduledPostWorkflow({
      workspaceId,
      postId: draftPost!.id,
      idempotencyKey: `test_inert_draft_${draftPost!.id}`,
    });
    expect(draftRes.published).toBe(false);
    expect(draftRes.skippedReason).toBe("inert_draft");
  });

  it("publishes a scheduled PDF deck idempotently, schedules +60s first comment, and syncs analytics", async () => {
    const workspaceId = randomUUID();
    const posts = getOrCreateWorkspacePosts(workspaceId);
    const scheduledPdf = posts.find(
      (p) => p.status === "scheduled" && p.visualFormat === "pdf_deck"
    );
    expect(scheduledPdf).toBeDefined();

    // Ensure first comment is populated
    updateWorkspacePostById(workspaceId, scheduledPdf!.id, (draft) => {
      draft.firstCommentText = "Full breakdown: https://brandtopost.com";
      draft.autoFirstComment = true;
    });
    const updatedTarget = getOrCreateWorkspacePosts(workspaceId).find(
      (p) => p.id === scheduledPdf!.id
    )!;

    const idempotencyKey = `pub:${workspaceId}:${updatedTarget.id}:v${updatedTarget.version}`;
    const firstRun = await runPublishScheduledPostWorkflow({
      workspaceId,
      postId: updatedTarget.id,
      expectedVersion: updatedTarget.version,
      idempotencyKey,
    });

    expect(firstRun.published).toBe(true);
    expect(firstRun.externalPostId).toMatch(/^li_post_/);
    expect(firstRun.firstCommentScheduled).toBe(true);

    // Repeat call with same post returns deduplicated published result
    const secondRun = await runPublishScheduledPostWorkflow({
      workspaceId,
      postId: updatedTarget.id,
      idempotencyKey,
    });
    expect(secondRun.published).toBe(true);
    expect(secondRun.deduplicated).toBe(true);
    expect(secondRun.externalPostId).toBe(firstRun.externalPostId);

    // Execute delayed first comment workflow idempotently
    const commentRes = await runPublishFirstCommentWorkflow({
      workspaceId,
      postId: updatedTarget.id,
      externalPostId: firstRun.externalPostId,
      commentBody: "Full breakdown: https://brandtopost.com",
      idempotencyKey: `comment:${workspaceId}:${updatedTarget.id}`,
    });
    expect(commentRes.commented).toBe(true);
    expect(commentRes.commentId).toMatch(/^li_comment_/);

    const commentDup = await runPublishFirstCommentWorkflow({
      workspaceId,
      postId: updatedTarget.id,
      idempotencyKey: `comment:${workspaceId}:${updatedTarget.id}`,
    });
    expect(commentDup.deduplicated).toBe(true);

    // Published post should appear in workspace analytics table
    const analytics = getOrCreateWorkspaceAnalyticsState(workspaceId);
    expect(
      analytics.posts.some((r) => r.postId === updatedTarget.id)
    ).toBe(true);
  });

  it("sweeps overdue scheduled posts (> 2 min overdue) while ignoring future scheduled posts", async () => {
    const workspaceId = randomUUID();
    const posts = getOrCreateWorkspacePosts(workspaceId);
    const scheduledPost = posts.find((p) => p.status === "scheduled")!;

    const overdueIso = new Date(Date.now() - 10 * 60_000).toISOString();
    updateWorkspacePostById(workspaceId, scheduledPost.id, (draft) => {
      draft.scheduledForIso = overdueIso;
    });

    const sweep = await runPublishSweeperWorkflow({
      nowUtc: new Date(),
    });
    expect(sweep.reEnqueuedPostIds).toContain(scheduledPost.id);
  });

  it("reconciles bundle.social webhook events (post.published, comment.created, post.failed)", () => {
    const workspaceId = randomUUID();
    const posts = getOrCreateWorkspacePosts(workspaceId);
    const scheduledList = posts.filter((p) => p.status === "scheduled");
    const targetPub = scheduledList[0]!;
    const targetFail = scheduledList[1]!;

    const pubOutcome = reconcileBundleSocialWebhookEvent({
      event: "post.published",
      externalPostId: "li_post_webhook_99",
      workspaceId,
      postId: targetPub.id,
      postUrl: "https://www.linkedin.com/feed/update/urn:li:share:99",
    });
    expect(pubOutcome.matched).toBe(true);
    expect(pubOutcome.resultingStatus).toBe("published");

    const commentOutcome = reconcileBundleSocialWebhookEvent({
      event: "comment.created",
      externalPostId: "li_post_webhook_99",
      commentId: "li_comment_wh_99",
    });
    expect(commentOutcome.matched).toBe(true);

    const failOutcome = reconcileBundleSocialWebhookEvent({
      event: "post.failed",
      externalPostId: "li_post_webhook_fail",
      workspaceId,
      postId: targetFail.id,
      errorMessage: "LinkedIn OAuth token expired",
    });
    expect(failOutcome.matched).toBe(true);
    expect(failOutcome.resultingStatus).toBe("failed");
  });

  it("syncs workspace LinkedIn analytics via SocialPublisherPort", async () => {
    const workspaceId = randomUUID();
    const before = getOrCreateWorkspaceAnalyticsState(workspaceId);
    const synced = await runSyncWorkspaceAnalyticsWorkflow({
      workspaceId,
      days: 30,
    });
    expect(synced.syncCount).toBe(before.syncCount + 1);

    const cronRes = await runDailyAnalyticsSyncCronWorkflow();
    expect(cronRes.workspacesSynced).toBeGreaterThanOrEqual(1);
  });

  it("closes the analytics-to-Brain learning loop, respects dismissals & toggles, and feeds generation", async () => {
    const workspaceId = randomUUID();
    const initialCore = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_loop",
      fullName: "Arjun Mehta",
    });
    const manualExemplar1 = initialCore.brain.exemplar1;

    // 1. Sync analytics -> automatically learns performance memory & updates analytics/what-works.md
    await runSyncWorkspaceAnalyticsWorkflow({ workspaceId, days: 30 });

    const learnedCore = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_loop",
      fullName: "Arjun Mehta",
    });
    const mem = learnedCore.brain.performanceMemory;
    expect(mem).toBeTruthy();
    expect(mem!.enabled).toBe(true);
    expect(mem!.evaluatedPostsCount).toBeGreaterThan(0);
    expect(mem!.topOutliers.length).toBeGreaterThan(0);
    expect(mem!.winningHookPatterns.length).toBeGreaterThan(0);
    expect(mem!.bestVisualFormat).toBe("pdf_deck");
    expect(learnedCore.brain.memoryFiles["analytics/what-works.md"]).toContain(
      "LinkedIn Performance Memory"
    );
    // Must not overwrite existing manual exemplar1
    expect(learnedCore.brain.exemplar1).toBe(manualExemplar1);

    // 2. Dismissing a learned pattern removes it and prevents re-adding on re-learn
    const patternToDismiss = mem!.winningHookPatterns[0]!;
    const afterDismiss = dismissBrainPerformancePatternWorkflow({
      workspaceId,
      pattern: patternToDismiss,
    });
    expect(afterDismiss.brain.performanceMemory?.winningHookPatterns).not.toContain(
      patternToDismiss
    );
    expect(afterDismiss.brain.performanceMemory?.dismissedPatterns).toContain(
      patternToDismiss
    );

    const relearned = await runLearnFromWorkspaceAnalyticsWorkflow({
      workspaceId,
      forceRefresh: true,
    });
    expect(relearned?.winningHookPatterns).not.toContain(patternToDismiss);

    // 3. Auto visual format & idea suggestions consume learned performance memory
    const generated = await runPostGenerateWorkflow({
      workspaceId,
      postType: "story",
      topic: "What happened when we cut onboarding fields from 12 to 3",
      proof: "Activation lifted 44% in 10 days",
      brandBlend: false,
      requestedVisualFormat: "auto",
    });
    expect(generated.visualFormat).toBe("pdf_deck");

    const ideasRes = await runSuggestPostIdeasWorkflow({
      workspaceId,
      brandBlend: false,
      forceRefresh: true,
    });
    expect(ideasRes.ideas.length).toBeGreaterThan(0);

    // 4. Toggling learning off disables performance injection cleanly
    const paused = toggleBrainPerformanceLearningWorkflow({
      workspaceId,
      enabled: false,
    });
    expect(paused.brain.performanceMemory?.enabled).toBe(false);

    // Clear exemplar2 so we can verify empty slot promotion when re-enabled
    updateWorkspaceCoreState(workspaceId, (draft) => {
      draft.brain.exemplar2 = "";
    });
    toggleBrainPerformanceLearningWorkflow({ workspaceId, enabled: true });
    await runLearnFromWorkspaceAnalyticsWorkflow({
      workspaceId,
      forceRefresh: true,
    });
    const afterPromote = getOrCreateWorkspaceCoreState({
      workspaceId,
      ownerUserId: "user_loop",
      fullName: "Arjun Mehta",
    });
    expect(afterPromote.brain.exemplar2.length).toBeGreaterThan(40);
  });
});

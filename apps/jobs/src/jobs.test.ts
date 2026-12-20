import { randomUUID } from "node:crypto";
import { getOrCreateWorkspacePosts } from "@brandtopost/db";
import { describe, expect, it } from "vitest";
import {
  ALL_JOB_QUEUES,
  cronDailyCallDispatcher,
  cronPublishSweeper,
  executeAudioRetentionPurgeCronHandler,
  executeChurnRescueEmailsCronHandler,
  executeDailyAnalyticsSyncHandler,
  executeDailyCallDispatcherCronHandler,
  executeDispatchCallHandler,
  executePostGenerateHandler,
  executePublishFirstCommentHandler,
  executePublishSchedulePostHandler,
  executePublishSweeperHandler,
  executeTeamFanOutDraftsHandler,
  executeVoiceFanOutPostsHandler,
  executeVoiceTranscribeExecLinkHandler,
  executeWorkspaceHealthScoringCronHandler,
  inngest,
  REGISTERED_TASKS,
} from "./index";

describe("@brandtopost/jobs (Inngest v4 catalog)", () => {
  it("registers all 7 shared concurrency queues and all 22 Inngest functions/crons across Phase 1–6 + Telemetry", () => {
    expect(inngest.id).toBe("brandtopost");
    expect(Object.keys(ALL_JOB_QUEUES)).toHaveLength(7);
    for (const queue of Object.values(ALL_JOB_QUEUES)) {
      expect(queue.concurrency.limit).toBeLessThanOrEqual(5);
    }
    expect(ALL_JOB_QUEUES.apifyQueue.concurrency).toEqual({
      scope: "env",
      key: '"apify"',
      limit: 3,
    });
    expect(REGISTERED_TASKS).toHaveLength(22);
    const ids = REGISTERED_TASKS.map((fn) => fn.id());
    expect(new Set(ids).size).toBe(22);
    expect(cronDailyCallDispatcher.opts.triggers).toEqual([
      { cron: "*/15 * * * *" },
    ]);
    expect(cronDailyCallDispatcher.opts.retries).toBe(0);
    expect(cronPublishSweeper.opts.triggers).toEqual([{ cron: "0 * * * *" }]);
    expect(cronPublishSweeper.opts.retries).toBe(0);
  });

  it("executes post.generate and voice.dispatch-call handlers deterministically in fake mode", async () => {
    const postRes = await executePostGenerateHandler({
      id: "00000000-0000-4000-a000-000000000001",
      workspaceId: "00000000-0000-4000-a000-000000000002",
      expectedVersion: 1,
      correlationId: "corr_job_1",
    });
    expect(postRes.antiSlopClean).toBe(true);

    const callRes = await executeDispatchCallHandler({
      workspaceId: "00000000-0000-4000-a000-000000000002",
      callAttemptId: "00000000-0000-4000-a000-000000000003",
      phoneE164: "+14155552671",
      expectedScheduleVersion: 1,
      idempotencyKey: "call:ws2:2026-12-01:attempt1",
      correlationId: "corr_job_2",
    });
    expect(callRes.dispatched).toBe(true);
    expect(callRes.livekitCallId).toMatch(/^lk_call_/);
  });

  it("executes Phase 4 publish, first-comment, sweeper, and analytics cron handlers", async () => {
    const workspaceId = randomUUID();
    const scheduled = getOrCreateWorkspacePosts(workspaceId).find(
      (p) => p.status === "scheduled"
    )!;

    const pubRes = await executePublishSchedulePostHandler({
      id: scheduled.id,
      workspaceId,
      expectedVersion: scheduled.version,
      idempotencyKey: `job_pub:${workspaceId}:${scheduled.id}`,
      correlationId: "corr_phase4_pub",
    });
    expect(pubRes.published).toBe(true);
    expect(pubRes.externalPostId).toMatch(/^li_post_/);

    const cmtRes = await executePublishFirstCommentHandler({
      id: scheduled.id,
      workspaceId,
      externalPostId: pubRes.externalPostId!,
      commentBody: "First comment link: https://brandtopost.com",
      idempotencyKey: `job_cmt:${workspaceId}:${scheduled.id}`,
      correlationId: "corr_phase4_cmt",
    });
    expect(cmtRes.commented).toBe(true);

    const sweepRes = await executePublishSweeperHandler();
    expect(sweepRes.sweptAtIso).toBeTruthy();

    const anRes = await executeDailyAnalyticsSyncHandler();
    expect(anRes.workspacesSynced).toBeGreaterThanOrEqual(1);
  });

  it("executes Phase 5 voice fan-out, exec-link transcribe, team fan-out, daily call cron, and audio purge cron", async () => {
    const workspaceId = randomUUID();
    const sessionId = randomUUID();

    const fanRes = await executeVoiceFanOutPostsHandler({
      workspaceId,
      voiceSessionId: sessionId,
      transcriptText:
        "We replaced 5 confusing pricing tiers with 2 simple plans and conversion rose 31%.",
      title: "Pricing lesson",
      correlationId: "corr_phase5_fan",
    });
    expect(fanRes.generatedAngles).toBe(3);

    const transRes = await executeVoiceTranscribeExecLinkHandler({
      workspaceId,
      voiceSessionId: randomUUID(),
      audioR2Key: `workspaces/${workspaceId}/voice/test/raw.webm`,
      correlationId: "corr_phase5_dg",
    });
    expect(transRes.transcribed).toBe(true);
    expect(transRes.anglesCount).toBe(3);

    const teamRes = await executeTeamFanOutDraftsHandler({
      workspaceId,
      campaignId: randomUUID(),
      masterUpdate: "BrandToPost 1.0 ships today with free MCP and voice interviews.",
      memberIds: ["tm-any"],
      correlationId: "corr_phase5_team",
    });
    expect(teamRes.status).toBe("ready");

    const callCron = await executeDailyCallDispatcherCronHandler();
    expect(callCron.checkedCount).toBeGreaterThanOrEqual(1);

    const purgeCron = await executeAudioRetentionPurgeCronHandler();
    expect(purgeCron.purgedCount).toBeGreaterThanOrEqual(0);

    const healthCron = await executeWorkspaceHealthScoringCronHandler();
    expect(healthCron.scoredCount).toBeGreaterThanOrEqual(1);

    const churnCron = await executeChurnRescueEmailsCronHandler();
    expect(churnCron.checkedCount).toBeGreaterThanOrEqual(1);
  });
});

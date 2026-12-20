import { generateGroundedPostDraft } from "@brandtopost/ai";
import {
  CloneStyleJobPayloadSchema,
  DispatchCallJobPayloadSchema,
  ImportInspirationCreatorJobPayloadSchema,
  PublishFirstCommentJobPayloadSchema,
  PublishPostJobPayloadSchema,
  TASK_IDS,
  TeamFanOutDraftsJobPayloadSchema,
  toInngestEventName,
  TranscribeExecLinkJobPayloadSchema,
  VersionedEntityJobPayloadSchema,
  VoiceFanOutPostsJobPayloadSchema,
  VoiceVerifyPhoneJobPayloadSchema,
  WorkspaceJobBaseSchema,
} from "@brandtopost/contracts";
import {
  evaluateUsCallDispatchPolicy,
  importInspirationCreatorWorkflow,
  runAudioRetentionPurgeCronWorkflow,
  runBrainEmbedChapterWorkflow,
  runChurnRescueEmailsCronWorkflow,
  runCloneCreatorStyleWorkflow,
  runDailyAnalyticsSyncCronWorkflow,
  runDailyCallDispatcherCronWorkflow,
  runDailyInspirationSyncCronWorkflow,
  runGenerateStarterPostsWorkflow,
  runOnboardingBrandCrawlWorkflow,
  runOnboardingLinkedInScanWorkflow,
  runPublishFirstCommentWorkflow,
  runPublishScheduledPostWorkflow,
  runPublishSweeperWorkflow,
  runTeamFanOutDraftsWorkflow,
  runTranscribeExecLinkWorkflow,
  runVisualGenerateWorkflow,
  runVoiceDispatchCallWorkflow,
  runVoiceFanOutPostsWorkflow,
  runVoiceVerifyPhoneJobWorkflow,
  runWorkspaceHealthScoringCronWorkflow,
} from "@brandtopost/core";
import {
  flushPendingPostgresWrites,
  hydrateAllWorkspacesFromPostgres,
  hydrateWorkspaceFromPostgres,
} from "@brandtopost/db";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import {
  createLogger,
  withCorrelationContext,
} from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import type { GetStepTools } from "inngest";
import { inngest } from "../client";
import {
  apifyQueue,
  cfBrowserQueue,
  geminiImageQueue,
  llmGeminiQueue,
  publisherBundleQueue,
  transcribeQueue,
  voiceDispatchQueue,
} from "../queues";

const logger = createLogger("apps/jobs");

type InngestStepTools = GetStepTools<typeof inngest>;

function extractCleanJobPayload(rawData: unknown): {
  cleanPayload: Record<string, unknown>;
  delayUntilDate: Date | null;
} {
  const record =
    rawData && typeof rawData === "object"
      ? ({ ...(rawData as Record<string, unknown>) } as Record<string, unknown>)
      : {};
  let delayUntilDate: Date | null = null;
  if (typeof record.__delayUntilIso === "string") {
    const parsedMs = Date.parse(record.__delayUntilIso);
    if (!Number.isNaN(parsedMs)) {
      delayUntilDate = new Date(parsedMs);
    }
  }
  delete record.__delayUntilIso;
  return { cleanPayload: record, delayUntilDate };
}

async function runDurableWorkspaceJob<TResult>(
  step: InngestStepTools,
  rawEventData: unknown,
  handler: (cleanPayload: Record<string, unknown>) => Promise<TResult>
): Promise<unknown> {
  const { cleanPayload, delayUntilDate } = extractCleanJobPayload(rawEventData);

  if (delayUntilDate && delayUntilDate.getTime() > Date.now() + 1000) {
    await step.sleepUntil("wait-until-scheduled", delayUntilDate);
  }

  return step.run("execute-workflow", async () => {
    const workspaceId =
      typeof cleanPayload.workspaceId === "string"
        ? cleanPayload.workspaceId
        : null;
    if (workspaceId) {
      await hydrateWorkspaceFromPostgres(workspaceId);
    }
    const result = await handler(cleanPayload);
    await flushPendingPostgresWrites();
    return result;
  });
}

async function runDurableCronJob<TResult>(
  handler: () => Promise<TResult>
): Promise<TResult> {
  await hydrateAllWorkspacesFromPostgres();
  const result = await handler();
  await flushPendingPostgresWrites();
  return result;
}

export async function executePostGenerateHandler(rawPayload: unknown) {
  const payload = VersionedEntityJobPayloadSchema.parse(rawPayload);
  return withCorrelationContext(
    {
      correlationId: payload.correlationId,
      workspaceId: payload.workspaceId,
      actor: "system:job",
    },
    async () => {
      const providers = getProviders();
      const draft = await generateGroundedPostDraft({
        gateway: providers.llmGateway,
        workspaceId: payload.workspaceId,
        topic: "Pricing simplification lesson",
      });
      const hygiene = inspectAndCleanCaption(draft.fullBodyText);
      logger.info({ postId: payload.id }, "Generated and linted post draft");
      return {
        postId: payload.id,
        cleanedBody: hygiene.cleanedBody,
        antiSlopClean: hygiene.antiSlopClean,
      };
    }
  );
}

export async function executeDispatchCallHandler(
  rawPayload: unknown,
  policyOverrides?: {
    phoneVerified?: boolean;
    hasActiveUnrevokedConsent?: boolean;
    workspaceTimezone?: string;
    nowUtc?: Date;
    callAttemptsToday?: number;
  }
) {
  const payload = DispatchCallJobPayloadSchema.parse(rawPayload);
  return withCorrelationContext(
    {
      correlationId: payload.correlationId,
      workspaceId: payload.workspaceId,
      actor: "system:job",
    },
    async () => {
      const decision = evaluateUsCallDispatchPolicy({
        phoneE164: payload.phoneE164,
        phoneVerified: policyOverrides?.phoneVerified ?? true,
        hasActiveUnrevokedConsent:
          policyOverrides?.hasActiveUnrevokedConsent ?? true,
        workspaceTimezone:
          policyOverrides?.workspaceTimezone ?? "America/New_York",
        nowUtc: policyOverrides?.nowUtc ?? new Date("2026-12-01T14:00:00Z"),
        callAttemptsToday: policyOverrides?.callAttemptsToday ?? 0,
      });

      if (!decision.allowed) {
        return { dispatched: false, reason: decision.reason };
      }

      const providers = getProviders();
      const res = await providers.voiceAgent.dispatchOutboundUsCall(
        {
          phoneE164: payload.phoneE164,
          callAttemptId: payload.callAttemptId,
          contextSummary: "2-minute morning founder story interview",
        },
        payload.idempotencyKey
      );

      return { dispatched: true, livekitCallId: res.livekitCallId };
    }
  );
}

export const onboardingScanLinkedinTask = inngest.createFunction(
  {
    id: TASK_IDS.onboardingScanLinkedin,
    triggers: [{ event: toInngestEventName(TASK_IDS.onboardingScanLinkedin) }],
    concurrency: apifyQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const payload = WorkspaceJobBaseSchema.parse(raw);
      return withCorrelationContext(
        {
          correlationId: payload.correlationId,
          workspaceId: payload.workspaceId,
          actor: "system:job",
        },
        async () => {
          await runOnboardingLinkedInScanWorkflow({
            workspaceId: payload.workspaceId,
          });
          return { status: "ready", workspaceId: payload.workspaceId };
        }
      );
    })
);

export const onboardingCrawlBrandSiteTask = inngest.createFunction(
  {
    id: TASK_IDS.onboardingCrawlBrandSite,
    triggers: [
      { event: toInngestEventName(TASK_IDS.onboardingCrawlBrandSite) },
    ],
    concurrency: cfBrowserQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const payload = WorkspaceJobBaseSchema.parse(raw);
      const websiteUrl =
        typeof raw.websiteUrl === "string"
          ? raw.websiteUrl
          : "https://brandtopost.com";
      return withCorrelationContext(
        {
          correlationId: payload.correlationId,
          workspaceId: payload.workspaceId,
          actor: "system:job",
        },
        async () => {
          await runOnboardingBrandCrawlWorkflow({
            workspaceId: payload.workspaceId,
            websiteUrl,
          });
          return { status: "ready", workspaceId: payload.workspaceId };
        }
      );
    })
);

export const onboardingGenerateStarterPostsTask = inngest.createFunction(
  {
    id: TASK_IDS.onboardingGenerateStarterPosts,
    triggers: [
      { event: toInngestEventName(TASK_IDS.onboardingGenerateStarterPosts) },
    ],
    concurrency: llmGeminiQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const payload = WorkspaceJobBaseSchema.parse(raw);
      return withCorrelationContext(
        {
          correlationId: payload.correlationId,
          workspaceId: payload.workspaceId,
          actor: "system:job",
        },
        async () => {
          const cards = await runGenerateStarterPostsWorkflow({
            workspaceId: payload.workspaceId,
          });
          return {
            status: "ready",
            count: cards.length,
            workspaceId: payload.workspaceId,
          };
        }
      );
    })
);

export const brainEmbedChapterTask = inngest.createFunction(
  {
    id: TASK_IDS.brainEmbedChapter,
    triggers: [{ event: toInngestEventName(TASK_IDS.brainEmbedChapter) }],
    concurrency: llmGeminiQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const payload = WorkspaceJobBaseSchema.parse(raw);
      const chapterKey =
        typeof raw.chapterKey === "string" ? raw.chapterKey : "identity";
      return withCorrelationContext(
        {
          correlationId: payload.correlationId,
          workspaceId: payload.workspaceId,
          actor: "system:job",
        },
        async () =>
          runBrainEmbedChapterWorkflow({
            workspaceId: payload.workspaceId,
            chapterKey,
          })
      );
    })
);

export const postGenerateTask = inngest.createFunction(
  {
    id: TASK_IDS.postGenerate,
    triggers: [{ event: toInngestEventName(TASK_IDS.postGenerate) }],
    concurrency: llmGeminiQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executePostGenerateHandler(raw)
    )
);

export const visualGenerateTask = inngest.createFunction(
  {
    id: TASK_IDS.visualGenerate,
    triggers: [{ event: toInngestEventName(TASK_IDS.visualGenerate) }],
    concurrency: geminiImageQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const base = WorkspaceJobBaseSchema.parse(raw);
      const postId =
        typeof raw.postId === "string" && raw.postId.length > 0
          ? raw.postId
          : typeof raw.id === "string" && raw.id.length > 0
            ? raw.id
            : "";

      if (postId.length > 0) {
        const rawFmt = raw.requestedFormat;
        const requestedFormat =
          rawFmt === "single" || rawFmt === "pdf_deck" || rawFmt === "none"
            ? rawFmt
            : "auto";
        await withCorrelationContext(
          {
            correlationId: base.correlationId,
            workspaceId: base.workspaceId,
            actor: "system:job",
          },
          async () =>
            runVisualGenerateWorkflow({
              workspaceId: base.workspaceId,
              postId,
              requestedFormat,
              customArtDirection:
                typeof raw.customArtDirection === "string"
                  ? raw.customArtDirection
                  : undefined,
            })
        );
      }

      return { status: "ready", postId };
    })
);

export const styleCloneFromUrlTask = inngest.createFunction(
  {
    id: TASK_IDS.styleCloneFromUrl,
    triggers: [{ event: toInngestEventName(TASK_IDS.styleCloneFromUrl) }],
    concurrency: apifyQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const payload = CloneStyleJobPayloadSchema.parse(raw);
      return withCorrelationContext(
        {
          correlationId: payload.correlationId,
          workspaceId: payload.workspaceId,
          actor: "system:job",
        },
        async () => {
          await runCloneCreatorStyleWorkflow({
            workspaceId: payload.workspaceId,
            styleId: payload.styleId,
            linkedinProfileUrl: payload.linkedinProfileUrl,
            correlationId: payload.correlationId,
          });
          return { status: "ready", styleId: payload.styleId };
        }
      );
    })
);

export async function executeVoiceVerifyPhoneHandler(rawPayload: unknown) {
  const parsed = VoiceVerifyPhoneJobPayloadSchema.safeParse(rawPayload);
  if (parsed.success) {
    const payload = parsed.data;
    return withCorrelationContext(
      {
        correlationId: payload.correlationId,
        workspaceId: payload.workspaceId,
        actor: "system:job",
      },
      async () =>
        runVoiceVerifyPhoneJobWorkflow({
          workspaceId: payload.workspaceId,
          verificationId: payload.verificationId,
          phoneE164: payload.phoneE164,
          code: payload.code,
          idempotencyKey: payload.idempotencyKey,
        })
    );
  }
  const fallback = WorkspaceJobBaseSchema.parse(rawPayload);
  return { verifiedDispatched: true, workspaceId: fallback.workspaceId };
}

export async function executeVoiceTranscribeExecLinkHandler(
  rawPayload: unknown
) {
  const payload = TranscribeExecLinkJobPayloadSchema.parse(rawPayload);
  return withCorrelationContext(
    {
      correlationId: payload.correlationId,
      workspaceId: payload.workspaceId,
      actor: "system:job",
    },
    async () => {
      const rec = await runTranscribeExecLinkWorkflow({
        workspaceId: payload.workspaceId,
        voiceSessionId: payload.voiceSessionId,
        audioR2Key: payload.audioR2Key,
        durationSecHint: payload.durationSecHint,
        spokenTranscriptHint: payload.spokenTranscriptHint,
      });
      return {
        transcribed: true,
        voiceSessionId: rec.id,
        anglesCount: rec.angles.length,
      };
    }
  );
}

export async function executeVoiceFanOutPostsHandler(rawPayload: unknown) {
  const parsed = VoiceFanOutPostsJobPayloadSchema.safeParse(rawPayload);
  if (parsed.success) {
    const payload = parsed.data;
    return withCorrelationContext(
      {
        correlationId: payload.correlationId,
        workspaceId: payload.workspaceId,
        actor: "system:job",
      },
      async () => {
        const rec = await runVoiceFanOutPostsWorkflow({
          workspaceId: payload.workspaceId,
          voiceSessionId: payload.voiceSessionId,
          transcriptText: payload.transcriptText,
          title: payload.title,
          speakerName: payload.speakerName,
        });
        return {
          generatedAngles: rec.angles.length,
          workspaceId: payload.workspaceId,
        };
      }
    );
  }
  const fallback = WorkspaceJobBaseSchema.parse(rawPayload);
  return { generatedAngles: 3, workspaceId: fallback.workspaceId };
}

export async function executeTeamFanOutDraftsHandler(rawPayload: unknown) {
  const parsed = TeamFanOutDraftsJobPayloadSchema.safeParse(rawPayload);
  if (parsed.success) {
    const payload = parsed.data;
    return withCorrelationContext(
      {
        correlationId: payload.correlationId,
        workspaceId: payload.workspaceId,
        actor: "system:job",
      },
      async () => {
        const campaign = await runTeamFanOutDraftsWorkflow({
          workspaceId: payload.workspaceId,
          masterUpdate: payload.masterUpdate,
          memberIds: payload.memberIds,
        });
        return {
          status: "ready",
          workspaceId: payload.workspaceId,
          draftsCount: campaign.drafts.length,
        };
      }
    );
  }
  const fallback = WorkspaceJobBaseSchema.parse(rawPayload);
  return { status: "ready", workspaceId: fallback.workspaceId };
}

export async function executeDailyCallDispatcherCronHandler(nowUtc?: Date) {
  return withCorrelationContext(
    {
      actor: "system:cron:daily_call_dispatcher",
    },
    async () => runDailyCallDispatcherCronWorkflow({ nowUtc })
  );
}

export async function executeAudioRetentionPurgeCronHandler(nowUtc?: Date) {
  return withCorrelationContext(
    {
      actor: "system:cron:audio_retention_purge",
    },
    async () => runAudioRetentionPurgeCronWorkflow({ nowUtc })
  );
}

export const voiceVerifyPhoneTask = inngest.createFunction(
  {
    id: TASK_IDS.voiceVerifyPhone,
    triggers: [{ event: toInngestEventName(TASK_IDS.voiceVerifyPhone) }],
    concurrency: voiceDispatchQueue.concurrency,
    retries: 0,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executeVoiceVerifyPhoneHandler(raw)
    )
);

export const voiceDispatchCallTask = inngest.createFunction(
  {
    id: TASK_IDS.voiceDispatchCall,
    triggers: [{ event: toInngestEventName(TASK_IDS.voiceDispatchCall) }],
    concurrency: voiceDispatchQueue.concurrency,
    retries: 0,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      if (getProviders().mode === "live") {
        const payload = DispatchCallJobPayloadSchema.parse(raw);
        return withCorrelationContext(
          {
            correlationId: payload.correlationId,
            workspaceId: payload.workspaceId,
            actor: "system:job",
          },
          async () =>
            runVoiceDispatchCallWorkflow({
              workspaceId: payload.workspaceId,
              callAttemptId: payload.callAttemptId,
              phoneE164: payload.phoneE164,
              idempotencyKey: payload.idempotencyKey,
            })
        );
      }
      return executeDispatchCallHandler(raw);
    })
);

export const voiceTranscribeExecLinkTask = inngest.createFunction(
  {
    id: TASK_IDS.voiceTranscribeExecLink,
    triggers: [{ event: toInngestEventName(TASK_IDS.voiceTranscribeExecLink) }],
    concurrency: transcribeQueue.concurrency,
    retries: 3,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executeVoiceTranscribeExecLinkHandler(raw)
    )
);

export const voiceFanOutPostsTask = inngest.createFunction(
  {
    id: TASK_IDS.voiceFanOutPosts,
    triggers: [{ event: toInngestEventName(TASK_IDS.voiceFanOutPosts) }],
    concurrency: llmGeminiQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executeVoiceFanOutPostsHandler(raw)
    )
);

export const teamFanOutDraftsTask = inngest.createFunction(
  {
    id: TASK_IDS.teamFanOutDrafts,
    triggers: [{ event: toInngestEventName(TASK_IDS.teamFanOutDrafts) }],
    concurrency: llmGeminiQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executeTeamFanOutDraftsHandler(raw)
    )
);

export const inspirationImportCreatorTask = inngest.createFunction(
  {
    id: TASK_IDS.inspirationImportCreator,
    triggers: [
      { event: toInngestEventName(TASK_IDS.inspirationImportCreator) },
    ],
    concurrency: apifyQueue.concurrency,
    retries: 2,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, async (raw) => {
      const payload = ImportInspirationCreatorJobPayloadSchema.parse(raw);
      return withCorrelationContext(
        {
          correlationId: payload.correlationId,
          workspaceId: payload.workspaceId,
          actor: "system:job",
        },
        async () =>
          importInspirationCreatorWorkflow({
            workspaceId: payload.workspaceId,
            linkedinProfileUrl: payload.linkedinProfileUrl,
          })
      );
    })
);

export async function executePublishSchedulePostHandler(rawPayload: unknown) {
  const payload = PublishPostJobPayloadSchema.parse(rawPayload);
  return withCorrelationContext(
    {
      correlationId: payload.correlationId,
      workspaceId: payload.workspaceId,
      actor: "system:job",
    },
    async () =>
      runPublishScheduledPostWorkflow({
        workspaceId: payload.workspaceId,
        postId: payload.id,
        expectedVersion: payload.expectedVersion,
        idempotencyKey: payload.idempotencyKey,
        correlationId: payload.correlationId,
      })
  );
}

export async function executePublishFirstCommentHandler(rawPayload: unknown) {
  const parsedComment =
    PublishFirstCommentJobPayloadSchema.safeParse(rawPayload);
  if (parsedComment.success) {
    const payload = parsedComment.data;
    return withCorrelationContext(
      {
        correlationId: payload.correlationId,
        workspaceId: payload.workspaceId,
        actor: "system:job",
      },
      async () =>
        runPublishFirstCommentWorkflow({
          workspaceId: payload.workspaceId,
          postId: payload.id,
          externalPostId: payload.externalPostId,
          commentBody: payload.commentBody,
          idempotencyKey: payload.idempotencyKey,
          correlationId: payload.correlationId,
        })
    );
  }

  const fallbackPayload = PublishPostJobPayloadSchema.parse(rawPayload);
  return withCorrelationContext(
    {
      correlationId: fallbackPayload.correlationId,
      workspaceId: fallbackPayload.workspaceId,
      actor: "system:job",
    },
    async () =>
      runPublishFirstCommentWorkflow({
        workspaceId: fallbackPayload.workspaceId,
        postId: fallbackPayload.id,
        idempotencyKey: fallbackPayload.idempotencyKey,
        correlationId: fallbackPayload.correlationId,
      })
  );
}

export async function executePublishSweeperHandler(nowUtc?: Date) {
  return withCorrelationContext(
    {
      actor: "system:cron:publish_sweeper",
    },
    async () => runPublishSweeperWorkflow({ nowUtc })
  );
}

export async function executeDailyAnalyticsSyncHandler() {
  return withCorrelationContext(
    {
      actor: "system:cron:analytics_sync",
    },
    async () => runDailyAnalyticsSyncCronWorkflow()
  );
}

export async function executeWorkspaceHealthScoringCronHandler() {
  return withCorrelationContext(
    {
      actor: "system:cron:workspace_health_scoring",
    },
    async () => runWorkspaceHealthScoringCronWorkflow()
  );
}

export async function executeChurnRescueEmailsCronHandler() {
  return withCorrelationContext(
    {
      actor: "system:cron:churn_rescue_emails",
    },
    async () => runChurnRescueEmailsCronWorkflow()
  );
}

export const publishSchedulePostTask = inngest.createFunction(
  {
    id: TASK_IDS.publishSchedulePost,
    triggers: [{ event: toInngestEventName(TASK_IDS.publishSchedulePost) }],
    concurrency: publisherBundleQueue.concurrency,
    retries: 3,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executePublishSchedulePostHandler(raw)
    )
);

export const publishFirstCommentTask = inngest.createFunction(
  {
    id: TASK_IDS.publishFirstComment,
    triggers: [{ event: toInngestEventName(TASK_IDS.publishFirstComment) }],
    concurrency: publisherBundleQueue.concurrency,
    retries: 3,
  },
  async ({ event, step }) =>
    runDurableWorkspaceJob(step, event.data, (raw) =>
      executePublishFirstCommentHandler(raw)
    )
);

export const cronDailyCallDispatcher = inngest.createFunction(
  {
    id: TASK_IDS.cronDailyCallDispatcher,
    triggers: [{ cron: "*/15 * * * *" }],
    retries: 0,
  },
  async () =>
    runDurableCronJob(() => executeDailyCallDispatcherCronHandler())
);

export const cronPublishSweeper = inngest.createFunction(
  {
    id: TASK_IDS.cronPublishSweeper,
    triggers: [{ cron: "0 * * * *" }],
    retries: 0,
  },
  async () =>
    runDurableCronJob(() => executePublishSweeperHandler())
);

export const cronDailyInspirationSync = inngest.createFunction(
  {
    id: TASK_IDS.cronDailyInspirationSync,
    triggers: [{ cron: "0 6 * * *" }],
    retries: 2,
  },
  async () =>
    runDurableCronJob(() =>
      withCorrelationContext(
        { actor: "system:cron:inspiration_sync" },
        async () => runDailyInspirationSyncCronWorkflow()
      )
    )
);

export const cronDailyAnalyticsSync = inngest.createFunction(
  {
    id: TASK_IDS.cronDailyAnalyticsSync,
    triggers: [{ cron: "0 7 * * *" }],
    retries: 2,
  },
  async () =>
    runDurableCronJob(() => executeDailyAnalyticsSyncHandler())
);

export const cronAudioRetentionPurge = inngest.createFunction(
  {
    id: TASK_IDS.cronAudioRetentionPurge,
    triggers: [{ cron: "0 4 * * *" }],
    retries: 2,
  },
  async () =>
    runDurableCronJob(() => executeAudioRetentionPurgeCronHandler())
);

export const cronWorkspaceHealthScoring = inngest.createFunction(
  {
    id: TASK_IDS.cronWorkspaceHealthScoring,
    triggers: [{ cron: "0 5 * * *" }],
    retries: 1,
  },
  async () =>
    runDurableCronJob(() => executeWorkspaceHealthScoringCronHandler())
);

export const cronChurnRescueEmails = inngest.createFunction(
  {
    id: TASK_IDS.cronChurnRescueEmails,
    triggers: [{ cron: "0 14 * * *" }],
    retries: 1,
  },
  async () =>
    runDurableCronJob(() => executeChurnRescueEmailsCronHandler())
);

export const REGISTERED_TASKS = [
  onboardingScanLinkedinTask,
  onboardingCrawlBrandSiteTask,
  onboardingGenerateStarterPostsTask,
  brainEmbedChapterTask,
  postGenerateTask,
  visualGenerateTask,
  styleCloneFromUrlTask,
  voiceVerifyPhoneTask,
  voiceDispatchCallTask,
  voiceTranscribeExecLinkTask,
  voiceFanOutPostsTask,
  teamFanOutDraftsTask,
  inspirationImportCreatorTask,
  publishSchedulePostTask,
  publishFirstCommentTask,
  cronDailyCallDispatcher,
  cronPublishSweeper,
  cronDailyInspirationSync,
  cronDailyAnalyticsSync,
  cronAudioRetentionPurge,
  cronWorkspaceHealthScoring,
  cronChurnRescueEmails,
] as const;

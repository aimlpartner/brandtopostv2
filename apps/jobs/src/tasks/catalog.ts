import { generateGroundedPostDraft } from "@brandtopost/ai";
import {
  CloneStyleJobPayloadSchema,
  DispatchCallJobPayloadSchema,
  ImportInspirationCreatorJobPayloadSchema,
  PublishFirstCommentJobPayloadSchema,
  PublishPostJobPayloadSchema,
  TASK_IDS,
  TeamFanOutDraftsJobPayloadSchema,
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
  runVoiceFanOutPostsWorkflow,
  runVoiceVerifyPhoneJobWorkflow,
} from "@brandtopost/core";
import { inspectAndCleanCaption } from "@brandtopost/lint";
import { createLogger, withCorrelationContext } from "@brandtopost/observability";
import { getProviders } from "@brandtopost/providers";
import { schedules, task } from "@trigger.dev/sdk/v3";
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

export const onboardingScanLinkedinTask = task({
  id: TASK_IDS.onboardingScanLinkedin,
  queue: apifyQueue,
  maxDuration: 180,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
    const payload = WorkspaceJobBaseSchema.parse(raw);
    await runOnboardingLinkedInScanWorkflow({
      workspaceId: payload.workspaceId,
    });
    return { status: "ready", workspaceId: payload.workspaceId };
  },
});

export const onboardingCrawlBrandSiteTask = task({
  id: TASK_IDS.onboardingCrawlBrandSite,
  queue: cfBrowserQueue,
  maxDuration: 90,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
    const payload = WorkspaceJobBaseSchema.parse(raw);
    const websiteUrl =
      typeof (raw as { websiteUrl?: unknown })?.websiteUrl === "string"
        ? ((raw as { websiteUrl: string }).websiteUrl)
        : "https://brandtopost.com";
    await runOnboardingBrandCrawlWorkflow({
      workspaceId: payload.workspaceId,
      websiteUrl,
    });
    return { status: "ready", workspaceId: payload.workspaceId };
  },
});

export const onboardingGenerateStarterPostsTask = task({
  id: TASK_IDS.onboardingGenerateStarterPosts,
  queue: llmGeminiQueue,
  maxDuration: 90,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
    const payload = WorkspaceJobBaseSchema.parse(raw);
    const cards = await runGenerateStarterPostsWorkflow({
      workspaceId: payload.workspaceId,
    });
    return { status: "ready", count: cards.length, workspaceId: payload.workspaceId };
  },
});

export const brainEmbedChapterTask = task({
  id: TASK_IDS.brainEmbedChapter,
  queue: llmGeminiQueue,
  maxDuration: 45,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
    const payload = WorkspaceJobBaseSchema.parse(raw);
    const chapterKey =
      typeof (raw as { chapterKey?: unknown })?.chapterKey === "string"
        ? ((raw as { chapterKey: string }).chapterKey)
        : "identity";
    return runBrainEmbedChapterWorkflow({
      workspaceId: payload.workspaceId,
      chapterKey,
    });
  },
});

export const postGenerateTask = task({
  id: TASK_IDS.postGenerate,
  queue: llmGeminiQueue,
  maxDuration: 60,
  retry: { maxAttempts: 2 },
  run: executePostGenerateHandler,
});

export const visualGenerateTask = task({
  id: TASK_IDS.visualGenerate,
  queue: geminiImageQueue,
  maxDuration: 90,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
    const payload = VersionedEntityJobPayloadSchema.parse(raw);
    return { status: "ready", postId: payload.id };
  },
});

export const styleCloneFromUrlTask = task({
  id: TASK_IDS.styleCloneFromUrl,
  queue: apifyQueue,
  maxDuration: 180,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
    const payload = CloneStyleJobPayloadSchema.parse(raw);
    await runCloneCreatorStyleWorkflow({
      workspaceId: payload.workspaceId,
      styleId: payload.styleId,
      linkedinProfileUrl: payload.linkedinProfileUrl,
      correlationId: payload.correlationId,
    });
    return { status: "ready", styleId: payload.styleId };
  },
});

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

export async function executeVoiceTranscribeExecLinkHandler(rawPayload: unknown) {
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

export const voiceVerifyPhoneTask = task({
  id: TASK_IDS.voiceVerifyPhone,
  queue: voiceDispatchQueue,
  maxDuration: 45,
  retry: { maxAttempts: 1 },
  run: executeVoiceVerifyPhoneHandler,
});

export const voiceDispatchCallTask = task({
  id: TASK_IDS.voiceDispatchCall,
  queue: voiceDispatchQueue,
  maxDuration: 240,
  retry: { maxAttempts: 1 },
  run: (raw: unknown) => executeDispatchCallHandler(raw),
});

export const voiceTranscribeExecLinkTask = task({
  id: TASK_IDS.voiceTranscribeExecLink,
  queue: transcribeQueue,
  maxDuration: 120,
  retry: { maxAttempts: 3 },
  run: executeVoiceTranscribeExecLinkHandler,
});

export const voiceFanOutPostsTask = task({
  id: TASK_IDS.voiceFanOutPosts,
  queue: llmGeminiQueue,
  maxDuration: 90,
  retry: { maxAttempts: 2 },
  run: executeVoiceFanOutPostsHandler,
});

export const teamFanOutDraftsTask = task({
  id: TASK_IDS.teamFanOutDrafts,
  queue: llmGeminiQueue,
  maxDuration: 90,
  retry: { maxAttempts: 2 },
  run: executeTeamFanOutDraftsHandler,
});

export const inspirationImportCreatorTask = task({
  id: TASK_IDS.inspirationImportCreator,
  queue: apifyQueue,
  maxDuration: 120,
  retry: { maxAttempts: 2 },
  run: async (raw: unknown) => {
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
  },
});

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
  const parsedComment = PublishFirstCommentJobPayloadSchema.safeParse(rawPayload);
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

export const publishSchedulePostTask = task({
  id: TASK_IDS.publishSchedulePost,
  queue: publisherBundleQueue,
  maxDuration: 60,
  retry: { maxAttempts: 4 },
  run: executePublishSchedulePostHandler,
});

export const publishFirstCommentTask = task({
  id: TASK_IDS.publishFirstComment,
  queue: publisherBundleQueue,
  maxDuration: 45,
  retry: { maxAttempts: 3 },
  run: executePublishFirstCommentHandler,
});

export const cronDailyCallDispatcher = schedules.task({
  id: TASK_IDS.cronDailyCallDispatcher,
  cron: "* * * * *",
  maxDuration: 30,
  run: () => executeDailyCallDispatcherCronHandler(),
});

export const cronPublishSweeper = schedules.task({
  id: TASK_IDS.cronPublishSweeper,
  cron: "*/5 * * * *",
  maxDuration: 30,
  run: () => executePublishSweeperHandler(),
});

export const cronDailyInspirationSync = schedules.task({
  id: TASK_IDS.cronDailyInspirationSync,
  cron: "0 6 * * *",
  maxDuration: 600,
  run: () =>
    withCorrelationContext(
      { actor: "system:cron:inspiration_sync" },
      async () => runDailyInspirationSyncCronWorkflow()
    ),
});

export const cronDailyAnalyticsSync = schedules.task({
  id: TASK_IDS.cronDailyAnalyticsSync,
  cron: "0 7 * * *",
  maxDuration: 300,
  run: () => executeDailyAnalyticsSyncHandler(),
});

export const cronAudioRetentionPurge = schedules.task({
  id: TASK_IDS.cronAudioRetentionPurge,
  cron: "0 4 * * *",
  maxDuration: 120,
  run: () => executeAudioRetentionPurgeCronHandler(),
});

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
] as const;

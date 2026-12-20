import { z } from "zod";
import { IdempotencyKeySchema, UsPhoneE164Schema } from "./common";

export const QUEUE_CONFIGS = {
  apify: { name: "apify", concurrencyLimit: 3 },
  cfBrowser: { name: "cf-browser", concurrencyLimit: 3 },
  llmGemini: { name: "llm-gemini", concurrencyLimit: 5 },
  geminiImage: { name: "gemini-image", concurrencyLimit: 5 },
  voiceDispatch: { name: "voice-dispatch", concurrencyLimit: 5 },
  transcribe: { name: "transcribe", concurrencyLimit: 5 },
  publisherBundle: { name: "publisher-bundle", concurrencyLimit: 5 },
} as const;

export const TASK_IDS = {
  onboardingScanLinkedin: "onboarding.scan-linkedin",
  onboardingCrawlBrandSite: "onboarding.crawl-brand-site",
  onboardingGenerateStarterPosts: "onboarding.generate-starter-posts",
  brainEmbedChapter: "brain.embed-chapter",
  postGenerate: "post.generate",
  visualGenerate: "visual.generate",
  styleCloneFromUrl: "style.clone-from-url",
  voiceVerifyPhone: "voice.verify-phone",
  voiceDispatchCall: "voice.dispatch-call",
  voiceTranscribeExecLink: "voice.transcribe-exec-link",
  voiceFanOutPosts: "voice.fan-out-posts",
  teamFanOutDrafts: "team.fan-out-drafts",
  inspirationImportCreator: "inspiration.import-creator",
  publishSchedulePost: "publish.schedule-post",
  publishFirstComment: "publish.first-comment",
  cronDailyCallDispatcher: "cron.daily-call-dispatcher",
  cronPublishSweeper: "cron.publish-sweeper",
  cronDailyInspirationSync: "cron.daily-inspiration-sync",
  cronDailyAnalyticsSync: "cron.daily-analytics-sync",
  cronAudioRetentionPurge: "cron.audio-retention-purge",
  cronWorkspaceHealthScoring: "cron.workspace-health-scoring",
  cronChurnRescueEmails: "cron.churn-rescue-emails",
} as const;

export type TaskId = (typeof TASK_IDS)[keyof typeof TASK_IDS];

export const INNGEST_EVENT_PREFIX = "brandtopost" as const;

export type InngestTaskEventName<T extends TaskId = TaskId> =
  `${typeof INNGEST_EVENT_PREFIX}/${T}`;

export function toInngestEventName<T extends TaskId>(
  taskId: T
): InngestTaskEventName<T> {
  return `${INNGEST_EVENT_PREFIX}/${taskId}`;
}

export const WorkspaceJobBaseSchema = z.object({
  workspaceId: z.string().uuid(),
  correlationId: z.string().min(4),
});

export const VersionedEntityJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  id: z.string().uuid(),
  expectedVersion: z.number().int().positive(),
});
export type VersionedEntityJobPayload = z.infer<
  typeof VersionedEntityJobPayloadSchema
>;

export const PublishPostJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  id: z.string().min(1),
  expectedVersion: z.number().int().positive(),
  idempotencyKey: IdempotencyKeySchema,
});
export type PublishPostJobPayload = z.infer<typeof PublishPostJobPayloadSchema>;

export const PublishFirstCommentJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  id: z.string().min(1),
  externalPostId: z.string().min(1),
  commentBody: z.string().min(1).max(1250),
  idempotencyKey: IdempotencyKeySchema,
});
export type PublishFirstCommentJobPayload = z.infer<
  typeof PublishFirstCommentJobPayloadSchema
>;

export const DispatchCallJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  callAttemptId: z.string().uuid(),
  phoneE164: UsPhoneE164Schema,
  expectedScheduleVersion: z.number().int().positive(),
  idempotencyKey: IdempotencyKeySchema,
});
export type DispatchCallJobPayload = z.infer<
  typeof DispatchCallJobPayloadSchema
>;

export const CloneStyleJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  styleId: z.string().uuid(),
  linkedinProfileUrl: z.string().url(),
});
export type CloneStyleJobPayload = z.infer<typeof CloneStyleJobPayloadSchema>;

export const TranscribeExecLinkJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  voiceSessionId: z.string().min(1),
  audioR2Key: z.string().min(5),
  durationSecHint: z.number().nonnegative().optional(),
  spokenTranscriptHint: z.string().optional(),
});
export type TranscribeExecLinkJobPayload = z.infer<
  typeof TranscribeExecLinkJobPayloadSchema
>;

export const VoiceVerifyPhoneJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  verificationId: z.string().uuid(),
  phoneE164: UsPhoneE164Schema,
  code: z.string().regex(/^\d{4,6}$/),
  idempotencyKey: IdempotencyKeySchema,
});
export type VoiceVerifyPhoneJobPayload = z.infer<
  typeof VoiceVerifyPhoneJobPayloadSchema
>;

export const VoiceFanOutPostsJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  voiceSessionId: z.string().min(1),
  transcriptText: z.string().min(10).max(15000),
  title: z.string().min(1).max(160).optional(),
  speakerName: z.string().min(1).max(100).optional(),
});
export type VoiceFanOutPostsJobPayload = z.infer<
  typeof VoiceFanOutPostsJobPayloadSchema
>;

export const TeamFanOutDraftsJobPayloadSchema = WorkspaceJobBaseSchema.extend({
  campaignId: z.string().min(1),
  masterUpdate: z.string().min(5).max(2000),
  memberIds: z.array(z.string().min(1)).min(1).max(30),
});
export type TeamFanOutDraftsJobPayload = z.infer<
  typeof TeamFanOutDraftsJobPayloadSchema
>;

export const ImportInspirationCreatorJobPayloadSchema =
  WorkspaceJobBaseSchema.extend({
    linkedinProfileUrl: z.string().url(),
  });
export type ImportInspirationCreatorJobPayload = z.infer<
  typeof ImportInspirationCreatorJobPayloadSchema
>;

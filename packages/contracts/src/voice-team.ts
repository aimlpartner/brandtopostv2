import { z } from "zod";
import { UsPhoneE164Schema } from "./common";

export const VoiceSessionModeSchema = z.enum([
  "onboarding_orb",
  "browser_self",
  "daily_phone_call",
  "exec_magic_link",
]);
export type VoiceSessionMode = z.infer<typeof VoiceSessionModeSchema>;

export const DailyCallPublishModeSchema = z.enum([
  "auto",
  "email_preview_15m",
]);
export type DailyCallPublishMode = z.infer<typeof DailyCallPublishModeSchema>;

export const PublicLinkKindSchema = z.enum([
  "exec_voice",
  "team_draft",
  "team_campaign",
  "call_preview_cancel",
]);
export type PublicLinkKind = z.infer<typeof PublicLinkKindSchema>;

export const LiveKitWebhookEventTypeSchema = z.enum([
  "call.completed",
  "call.no_answer",
  "call.spoken_opt_out",
  "call.failed",
  "room.transcript_ready",
  "verification.confirmed",
]);
export type LiveKitWebhookEventType = z.infer<
  typeof LiveKitWebhookEventTypeSchema
>;

export const LiveKitWebhookPayloadSchema = z.object({
  eventId: z.string().min(4).max(160),
  event: LiveKitWebhookEventTypeSchema,
  workspaceId: z.string().min(1),
  sessionId: z.string().min(1).optional(),
  roomName: z.string().min(1).optional(),
  phoneE164: UsPhoneE164Schema.optional(),
  transcriptText: z.string().max(15000).optional(),
  durationSec: z.number().int().nonnegative().max(600).optional(),
  utterance: z.string().max(2000).optional(),
  verificationCode: z.string().regex(/^\d{4,6}$/).optional(),
  occurredAtIso: z.string().datetime().optional(),
});
export type LiveKitWebhookPayload = z.infer<typeof LiveKitWebhookPayloadSchema>;

export const PublicVoiceUploadUrlRequestSchema = z.object({
  mimeType: z
    .enum(["audio/webm", "audio/mp4", "audio/m4a", "audio/mpeg", "audio/wav"])
    .default("audio/webm"),
  byteLength: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024, "Voice upload exceeds 25 MB maximum")
    .default(128_000),
});
export type PublicVoiceUploadUrlRequest = z.infer<
  typeof PublicVoiceUploadUrlRequestSchema
>;

export const PublicVoiceCompleteRequestSchema = z.object({
  audioR2Key: z.string().min(5).max(512),
  durationSec: z.number().int().positive().max(300).default(95),
  spokenTranscriptHint: z.string().max(8000).optional(),
});
export type PublicVoiceCompleteRequest = z.infer<
  typeof PublicVoiceCompleteRequestSchema
>;

export const PublicTeamReviewActionSchema = z.object({
  draftId: z.string().min(1),
  bodyText: z.string().trim().min(10).max(3000),
  action: z.enum(["save", "copied", "approve_schedule"]).default("copied"),
});
export type PublicTeamReviewAction = z.infer<
  typeof PublicTeamReviewActionSchema
>;

export const PublicCallPreviewActionSchema = z.object({
  action: z.enum(["cancel", "update_caption"]),
  bodyText: z.string().trim().min(10).max(3000).optional(),
});
export type PublicCallPreviewAction = z.infer<
  typeof PublicCallPreviewActionSchema
>;

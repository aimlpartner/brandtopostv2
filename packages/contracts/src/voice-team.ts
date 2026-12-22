import { z } from "zod";
import { UsPhoneE164Schema } from "./common";

export const VoiceSessionModeSchema = z.enum([
  "onboarding_orb",
  "browser_self",
  "daily_phone_call",
  "exec_magic_link",
]);
export type VoiceSessionMode = z.infer<typeof VoiceSessionModeSchema>;

export const BrowserInterviewStyleSchema = z.enum(["guided_3q", "freestyle"]);
export type BrowserInterviewStyle = z.infer<typeof BrowserInterviewStyleSchema>;

export const AdvanceInterviewQuestionToolSchema = z.object({
  nextQuestionIndex: z
    .number()
    .int()
    .min(1)
    .max(2)
    .describe(
      "0-based index of the next question to display on screen: 1 for Question 2 of 3, 2 for Question 3 of 3."
    ),
  realMomentCaptured: z
    .boolean()
    .optional()
    .describe(
      "True if the user has shared a concrete story, customer moment, or real experience so far."
    ),
  specificDetailCaptured: z
    .boolean()
    .optional()
    .describe(
      "True if the user has shared a concrete detail, quote, example, or number so far."
    ),
  clearTakeawayCaptured: z
    .boolean()
    .optional()
    .describe(
      "True if the user has shared a clear lesson, opinion, or takeaway so far."
    ),
});

export const CompleteBrowserInterviewToolSchema = z.object({
  reason: z
    .enum(["all_questions_answered", "user_finished", "freestyle_done"])
    .default("all_questions_answered")
    .describe(
      "Why the interview is wrapping up: all_questions_answered after Q3, freestyle_done when a freestyle speaker finishes, or user_finished if the user asks to wrap up early."
    ),
  realMomentCaptured: z.boolean().optional(),
  specificDetailCaptured: z.boolean().optional(),
  clearTakeawayCaptured: z.boolean().optional(),
});

export const BrowserInterviewCoverageSchema = z.object({
  realMoment: z.boolean().optional(),
  specificNumber: z.boolean().optional(),
  clearTakeaway: z.boolean().optional(),
});
export type BrowserInterviewCoverage = z.infer<
  typeof BrowserInterviewCoverageSchema
>;

export const BrowserInterviewControlEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("question_advanced"),
    questionIndex: z.number().int().min(0).max(2),
    questionText: z.string().max(400).optional(),
    coverage: BrowserInterviewCoverageSchema.optional(),
  }),
  z.object({
    type: z.literal("interview_completed"),
    reason: z.enum([
      "all_questions_answered",
      "user_finished",
      "freestyle_done",
      "max_duration_reached",
    ]),
    coverage: BrowserInterviewCoverageSchema.optional(),
  }),
]);
export type BrowserInterviewControlEvent = z.infer<
  typeof BrowserInterviewControlEventSchema
>;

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

export const PreparedDailyPostContextSchema = z.object({
  postId: z.string().min(1),
  topic: z.string().min(1).max(240),
  spokenSummary: z.string().min(1).max(500),
  status: z.enum(["scheduled", "draft", "planned"]),
  publishTimeLabel: z.string().max(40).optional(),
  brandName: z.string().max(120).optional(),
});
export type PreparedDailyPostContext = z.infer<
  typeof PreparedDailyPostContextSchema
>;

export const CapturedCustomerProblemSchema = z.object({
  id: z.string().min(1).max(64),
  problemSummary: z.string().min(3).max(2000),
  customerContext: z.string().max(2000).optional(),
  postTiming: z.enum(["today", "later", "unspecified"]).default("unspecified"),
});
export type CapturedCustomerProblem = z.infer<
  typeof CapturedCustomerProblemSchema
>;

export const DailyCallOutcomeSchema = z.object({
  preparedPostId: z.string().min(1).optional(),
  additionNotes: z.array(z.string().min(1).max(2000)).default([]),
  sendPostLinkAfterCall: z.boolean().default(false),
  postLinkPreferenceAsked: z.boolean().default(false),
  customerProblems: z.array(CapturedCustomerProblemSchema).default([]),
  userTranscriptText: z.string().max(15000).optional(),
});
export type DailyCallOutcome = z.infer<typeof DailyCallOutcomeSchema>;

export const RecordDailyPostAdditionToolSchema = z.object({
  additionNotes: z
    .string()
    .min(2)
    .max(1500)
    .describe(
      "Concrete update, detail, metric, or angle the user wants folded into today's prepared LinkedIn post."
    ),
});

export const CaptureCustomerProblemToolSchema = z.object({
  problemSummary: z
    .string()
    .min(3)
    .max(1500)
    .describe(
      "Clear summary of the customer problem, objection, or pain point the user shared."
    ),
  customerContext: z
    .string()
    .max(1500)
    .optional()
    .describe(
      "Optional extra detail, quote, or outcome the user mentioned about the problem."
    ),
  postTiming: z
    .enum(["ask_user", "today", "later"])
    .describe(
      "Set to 'today' or 'later' ONLY if the user already stated when they want the post; otherwise set to 'ask_user' and ask whether they want a post on it today or later."
    ),
});

export const SetCustomerProblemTimingToolSchema = z.object({
  timing: z
    .enum(["today", "later"])
    .describe(
      "Whether the user wants a post based on the captured customer problem today or saved for later."
    ),
  problemId: z
    .string()
    .optional()
    .describe(
      "Optional problem ID returned by capture_customer_problem; defaults to the most recently captured problem."
    ),
});

export const SetPostLinkDeliveryToolSchema = z.object({
  sendLinkAfterCall: z
    .boolean()
    .describe(
      "True if the user wants the post preview/edit link sent to them after the call; false if they declined."
    ),
});

export const EndDailyCallToolSchema = z.object({
  reason: z
    .enum(["checkin_complete", "caller_explicit_goodbye"])
    .describe(
      "Use 'checkin_complete' ONLY after you have confirmed today's post plan AND asked whether to send the post preview link (via set_post_link_delivery). Use 'caller_explicit_goodbye' ONLY if the caller clearly confirms they want to end the call now."
    ),
});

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
  callOutcome: DailyCallOutcomeSchema.optional(),
});
export type LiveKitWebhookPayload = z.infer<typeof LiveKitWebhookPayloadSchema>;

export const PublicVoiceUploadUrlRequestSchema = z.object({
  mimeType: z
    .enum([
      "audio/webm",
      "audio/mp4",
      "audio/m4a",
      "audio/mpeg",
      "audio/wav",
      "audio/ogg",
    ])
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

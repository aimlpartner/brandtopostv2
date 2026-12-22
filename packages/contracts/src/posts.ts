import { z } from "zod";

export const PlanTierSchema = z.enum(["free", "pro", "team"]);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const PostStatusSchema = z.enum([
  "draft",
  "planned",
  "scheduled",
  "publishing",
  "retrying",
  "published",
  "failed",
]);
export type PostStatus = z.infer<typeof PostStatusSchema>;

export const VisualStatusSchema = z.enum([
  "none",
  "queued",
  "generating",
  "ready",
  "degraded_text_only",
]);
export type VisualStatus = z.infer<typeof VisualStatusSchema>;

export const VisualFormatSchema = z.enum([
  "none",
  "single",
  "pdf_deck",
  "custom_upload",
]);
export type VisualFormat = z.infer<typeof VisualFormatSchema>;

export const PostSourceKindSchema = z.enum([
  "guided",
  "manual",
  "voice_self",
  "daily_call",
  "exec_link",
  "inspiration_remix",
  "team",
  "mcp",
  "onboarding",
]);
export type PostSourceKind = z.infer<typeof PostSourceKindSchema>;

export const PostDraftJsonSchema = z.object({
  hook: z.string().min(5).max(210),
  bodyBlocks: z.array(z.string().min(1)).min(1).max(25),
  fullBodyText: z.string().min(10).max(3000),
  extractedUrls: z.array(z.string().url()).default([]),
  suggestedFirstComment: z.string().max(1250).nullable().default(null),
  suggestedVisualFormat: VisualFormatSchema.default("single"),
  antiSlopClean: z.boolean().default(true),
});
export type PostDraftJson = z.infer<typeof PostDraftJsonSchema>;

export const PostComposerTypeSchema = z.enum([
  "story",
  "contrarian",
  "howto",
  "win",
  "bts",
]);
export type PostComposerTypeDto = z.infer<typeof PostComposerTypeSchema>;

export const PostIdeaSuggestionSchema = z.object({
  label: z.string().trim().min(2).max(48),
  type: PostComposerTypeSchema,
  topic: z.string().trim().min(6).max(260),
  proof: z.string().trim().max(220).default(""),
});
export type PostIdeaSuggestion = z.infer<typeof PostIdeaSuggestionSchema>;

export const PostIdeaSuggestionsBatchSchema = z.object({
  ideas: z.array(PostIdeaSuggestionSchema).min(1).max(6),
});
export type PostIdeaSuggestionsBatch = z.infer<
  typeof PostIdeaSuggestionsBatchSchema
>;

export const AnalyticsDisplayFormatSchema = z.enum([
  "Multi-Slide PDF",
  "Single Visual",
  "Text only",
]);
export type AnalyticsDisplayFormat = z.infer<
  typeof AnalyticsDisplayFormatSchema
>;

export const PerformancePatternSynthesisDtoSchema = z.object({
  winningHookPatterns: z.array(z.string().trim().min(4).max(160)).min(1).max(4),
  underperformingPatterns: z
    .array(z.string().trim().min(4).max(160))
    .max(3)
    .default([]),
  resonantTopics: z.array(z.string().trim().min(3).max(120)).min(1).max(4),
  summaryTakeaway: z.string().trim().min(8).max(240),
});
export type PerformancePatternSynthesisDto = z.infer<
  typeof PerformancePatternSynthesisDtoSchema
>;

export const PerformanceOutlierPostSchema = z.object({
  postId: z.string().nullable(),
  externalPostId: z.string().min(1),
  hook: z.string().min(1).max(220),
  format: AnalyticsDisplayFormatSchema,
  postType: PostComposerTypeSchema.optional(),
  voice: z.string().min(1).max(100),
  impressions: z.number().int().nonnegative(),
  likes: z.number().int().nonnegative(),
  comments: z.number().int().nonnegative(),
  reposts: z.number().int().nonnegative(),
  profileVisits: z.number().int().nonnegative().default(0),
  outlier: z.number().nonnegative(),
  bodyExcerpt: z.string().max(900).optional(),
});
export type PerformanceOutlierPost = z.infer<
  typeof PerformanceOutlierPostSchema
>;

export const BrainPerformanceMemorySchema = z.object({
  enabled: z.boolean().default(true),
  lastLearnedAtIso: z.string(),
  learningFingerprint: z.string(),
  evaluatedPostsCount: z.number().int().nonnegative(),
  appMatchedPostsCount: z.number().int().nonnegative(),
  baselineScore: z.number().nonnegative(),
  bestVisualFormat: z.enum(["pdf_deck", "single", "none"]).nullable(),
  bestFormatMultiplier: z.number().nonnegative().nullable(),
  bestPostTypes: z.array(PostComposerTypeSchema).max(3),
  bestVoiceName: z.string().nullable(),
  topOutliers: z.array(PerformanceOutlierPostSchema).max(3),
  lowPerformers: z.array(PerformanceOutlierPostSchema).max(2),
  winningHookPatterns: z.array(z.string()).max(5),
  underperformingPatterns: z.array(z.string()).max(4),
  resonantTopics: z.array(z.string()).max(5),
  dismissedPatterns: z.array(z.string()).default([]),
  summaryTakeaway: z.string(),
  autoPromotedExemplarPostId: z.string().nullable().default(null),
});
export type BrainPerformanceMemory = z.infer<
  typeof BrainPerformanceMemorySchema
>;

export const ConnectedLinkedInAccountSchema = z.object({
  externalTeamId: z.string().min(1),
  externalAccountId: z.string().min(1),
  linkedinUrn: z.string().optional(),
  linkedinSlug: z.string(),
  displayName: z.string().min(1),
  headline: z.string().optional(),
  avatarUrl: z.string().url().optional(),
});
export type ConnectedLinkedInAccount = z.infer<
  typeof ConnectedLinkedInAccountSchema
>;

export const PublishPostCmdSchema = z.object({
  externalAccountId: z.string().min(1),
  bodyText: z.string().min(1).max(3000),
  imageSignedUrl: z.string().url().optional(),
});
export type PublishPostCmd = z.infer<typeof PublishPostCmdSchema>;

export const PublishPdfCmdSchema = z.object({
  externalAccountId: z.string().min(1),
  bodyText: z.string().min(1).max(3000),
  pdfSignedUrl: z.string().url(),
  documentTitle: z.string().min(1).max(120),
});
export type PublishPdfCmd = z.infer<typeof PublishPdfCmdSchema>;

export const AccountAnalyticsDtoSchema = z.object({
  externalAccountId: z.string().min(1),
  days: z.number().int().positive(),
  totalImpressions: z.number().int().nonnegative(),
  totalLikes: z.number().int().nonnegative(),
  totalComments: z.number().int().nonnegative(),
  totalReposts: z.number().int().nonnegative(),
  posts: z.array(
    z.object({
      externalPostId: z.string().min(1),
      snapshotDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      impressions: z.number().int().nonnegative(),
      likes: z.number().int().nonnegative(),
      comments: z.number().int().nonnegative(),
      reposts: z.number().int().nonnegative(),
      profileVisits: z.number().int().nonnegative(),
    })
  ),
});
export type AccountAnalyticsDto = z.infer<typeof AccountAnalyticsDtoSchema>;

export const ScrapedProfileDtoSchema = z.object({
  linkedinSlug: z.string().min(1),
  fullName: z.string().min(1),
  headline: z.string().optional(),
  avatarUrl: z.string().url().optional(),
  followerCount: z.number().int().nonnegative().optional(),
});
export type ScrapedProfileDto = z.infer<typeof ScrapedProfileDtoSchema>;

export const ScrapedPostDtoSchema = z.object({
  externalPostUrn: z.string().min(1),
  postUrl: z.string().url().optional(),
  bodyText: z.string().min(1),
  mediaKind: z.enum(["none", "image", "pdf", "video"]).default("none"),
  likesCount: z.number().int().nonnegative(),
  commentsCount: z.number().int().nonnegative(),
  repostsCount: z.number().int().nonnegative(),
  postedAtIso: z.string().datetime(),
});
export type ScrapedPostDto = z.infer<typeof ScrapedPostDtoSchema>;

export const BundleSocialWebhookEventTypeSchema = z.enum([
  "post.published",
  "post.failed",
  "comment.created",
]);
export type BundleSocialWebhookEventType = z.infer<
  typeof BundleSocialWebhookEventTypeSchema
>;

export const BundleSocialWebhookPayloadSchema = z.object({
  event: BundleSocialWebhookEventTypeSchema,
  externalPostId: z.string().min(1),
  workspaceId: z.string().min(1).optional(),
  postId: z.string().min(1).optional(),
  postUrl: z.string().url().optional(),
  commentId: z.string().min(1).optional(),
  errorMessage: z.string().max(500).optional(),
  occurredAtIso: z.string().datetime().optional(),
});
export type BundleSocialWebhookPayload = z.infer<
  typeof BundleSocialWebhookPayloadSchema
>;

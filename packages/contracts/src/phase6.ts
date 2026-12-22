import { z } from "zod";

// --- 1. OAuth 2.1 PKCE & Remote MCP Contracts ---

export const McpScopeSchema = z.enum(["mcp:read", "mcp:draft", "mcp:publish"]);
export type McpScope = z.infer<typeof McpScopeSchema>;

export const DEFAULT_MCP_SCOPES: ReadonlyArray<McpScope> = [
  "mcp:read",
  "mcp:draft",
  "mcp:publish",
];

export const OAuthClientRegistrationRequestSchema = z.object({
  client_name: z.string().min(1).max(120).default("AI Assistant MCP Client"),
  redirect_uris: z.array(z.string().url()).min(1).max(10),
  grant_types: z
    .array(z.enum(["authorization_code", "refresh_token"]))
    .default(["authorization_code", "refresh_token"]),
  response_types: z.array(z.literal("code")).default(["code"]),
  token_endpoint_auth_method: z
    .enum(["none", "client_secret_post"])
    .default("none"),
  scope: z.string().max(256).optional(),
});
export type OAuthClientRegistrationRequest = z.infer<
  typeof OAuthClientRegistrationRequestSchema
>;

export const OAuthAuthorizeRequestSchema = z.object({
  response_type: z.literal("code"),
  client_id: z.string().min(3).max(128),
  redirect_uri: z.string().url(),
  code_challenge: z.string().min(43).max(128),
  code_challenge_method: z.literal("S256"),
  state: z.string().max(512).optional(),
  scope: z.string().max(256).optional(),
});
export type OAuthAuthorizeRequest = z.infer<typeof OAuthAuthorizeRequestSchema>;

export const OAuthTokenAuthorizationCodeGrantSchema = z.object({
  grant_type: z.literal("authorization_code"),
  code: z.string().min(10).max(256),
  redirect_uri: z.string().url(),
  client_id: z.string().min(3).max(128),
  code_verifier: z.string().min(43).max(128),
});

export const OAuthTokenRefreshGrantSchema = z.object({
  grant_type: z.literal("refresh_token"),
  refresh_token: z.string().min(10).max(256),
  client_id: z.string().min(3).max(128).optional(),
});

export const OAuthTokenRequestSchema = z.discriminatedUnion("grant_type", [
  OAuthTokenAuthorizationCodeGrantSchema,
  OAuthTokenRefreshGrantSchema,
]);
export type OAuthTokenRequest = z.infer<typeof OAuthTokenRequestSchema>;

export const OAuthRevokeRequestSchema = z.object({
  token: z.string().min(6).max(256),
  token_type_hint: z.enum(["access_token", "refresh_token"]).optional(),
});

export const McpJsonRpcRequestSchema = z.object({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string(), z.number(), z.null()]).optional(),
  method: z.string().min(1).max(120),
  params: z.record(z.unknown()).optional(),
});
export type McpJsonRpcRequest = z.infer<typeof McpJsonRpcRequestSchema>;

// MCP Tool Input Schemas (3 Permission Tiers)

export const McpGetMyBrainArgsSchema = z.object({
  chapter: z
    .enum([
      "all",
      "identity",
      "voice_v6",
      "beliefs",
      "stories",
      "pillars",
      "guardrails",
      "notes",
      "performance",
    ])
    .default("all"),
});

export const McpGetCompanyBrandArgsSchema = z.object({});

export const McpListPostsAndCalendarArgsSchema = z.object({
  status: z
    .enum(["all", "draft", "planned", "scheduled", "published"])
    .default("all"),
  limit: z.number().int().min(1).max(50).default(15),
});

export const McpGetLinkedInAnalyticsArgsSchema = z.object({
  range: z.enum(["7d", "30d", "90d"]).default("30d"),
});

export const McpCreatePostDraftArgsSchema = z.object({
  postType: z
    .enum(["story", "contrarian", "howto", "win", "bts"])
    .default("story"),
  topic: z.string().min(4).max(600),
  proof: z.string().max(600).optional(),
  brandBlend: z.boolean().default(false),
  visualFormat: z
    .enum(["auto", "single", "pdf_deck", "none"])
    .default("single"),
});

export const McpUpdatePostDraftArgsSchema = z.object({
  postId: z.string().min(1),
  bodyText: z.string().min(10).max(3000),
  firstCommentText: z.string().max(1250).optional(),
});

export const McpPlanCalendarSlotArgsSchema = z.object({
  dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  titleOrBody: z.string().min(4).max(3000),
  visualFormat: z.enum(["none", "single", "pdf_deck"]).default("single"),
});

export const McpScheduleOrPublishPostArgsSchema = z.object({
  postId: z.string().min(1),
  mode: z.enum(["schedule", "publish_now"]).default("schedule"),
  dateIso: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  localTime24h: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .default("09:30"),
  confirmed: z.boolean().default(false),
});

export const McpDeletePostDraftArgsSchema = z.object({
  postId: z.string().min(1),
  confirmed: z.boolean().default(false),
});

// --- 2. Stripe Billing & Usage Ledger Contracts ---

export const PaidPlanTierSchema = z.enum(["pro", "team"]);
export type PaidPlanTier = z.infer<typeof PaidPlanTierSchema>;

export const UsageMetricSchema = z.enum([
  "visual_generated",
  "call_seconds",
  "post_published",
]);
export type UsageMetric = z.infer<typeof UsageMetricSchema>;

export const StripeWebhookEventTypeSchema = z.enum([
  "checkout.session.completed",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "invoice.paid",
  "invoice.payment_failed",
]);
export type StripeWebhookEventType = z.infer<
  typeof StripeWebhookEventTypeSchema
>;

export const StripeWebhookPayloadSchema = z.object({
  id: z.string().min(3),
  type: StripeWebhookEventTypeSchema,
  data: z.object({
    object: z.record(z.unknown()),
  }),
});
export type StripeWebhookPayload = z.infer<typeof StripeWebhookPayloadSchema>;

// --- 3. Inspiration Feed Query Contract ---

export const InspirationSignalSchema = z.enum([
  "outliers",
  "hidden_gems",
  "top_performers",
  "popular",
  "saved",
]);
export type InspirationSignal = z.infer<typeof InspirationSignalSchema>;

export const InspirationSortSchema = z.enum([
  "newest",
  "outlier",
  "likes",
  "comments",
]);
export type InspirationSort = z.infer<typeof InspirationSortSchema>;

export const InspirationQuerySchema = z.object({
  q: z.string().max(200).optional(),
  topic: z.string().max(80).default("All"),
  days: z.coerce.number().int().min(1).max(3650).default(30),
  sort: InspirationSortSchema.default("newest"),
  signal: InspirationSignalSchema.optional(),
  followingOnly: z.coerce.boolean().default(false),
});
export type InspirationQuery = z.infer<typeof InspirationQuerySchema>;

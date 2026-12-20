import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  time,
  timestamp,
  unique,
  uuid,
  vector,
} from "drizzle-orm/pg-core";

// 1. CORE ENUMS
export const planTierEnum = pgEnum("plan_tier", ["free", "pro", "team"]);
export const postStatusEnum = pgEnum("post_status", [
  "draft",
  "planned",
  "scheduled",
  "publishing",
  "retrying",
  "published",
  "failed",
]);
export const visualStatusEnum = pgEnum("visual_status", [
  "none",
  "queued",
  "generating",
  "ready",
  "degraded_text_only",
]);
export const visualFormatEnum = pgEnum("visual_format", [
  "none",
  "single",
  "pdf_deck",
  "custom_upload",
]);

// 1. CORE TENANCY & ONBOARDING
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  email: text("email").notNull().unique(),
  fullName: text("full_name"),
  avatarUrl: text("avatar_url"),
  platformRole: text("platform_role").notNull().default("user"),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey(),
  ownerUserId: uuid("owner_user_id")
    .notNull()
    .references(() => users.id),
  name: text("name").notNull(),
  icpRole: text("icp_role").notNull().default("founder"),
  customRoleLabel: text("custom_role_label"),
  hasCompanyBrand: boolean("has_company_brand").notNull().default(false),
  companyBrandEnabled: boolean("company_brand_enabled")
    .notNull()
    .default(false),
  brandBlendDefault: boolean("brand_blend_default").notNull().default(false),
  activeStyleId: uuid("active_style_id"),
  timezone: text("timezone").notNull().default("America/New_York"),
  plan: planTierEnum("plan").notNull().default("free"),
  status: text("status").notNull().default("active"),
  suspendedReason: text("suspended_reason"),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  adminNotes: text("admin_notes"),
  healthScore: integer("health_score"),
  frictionScore: integer("friction_score").notNull().default(0),
  lifecycleStage: text("lifecycle_stage").notNull().default("onboarding"),
  onboardingStep: integer("onboarding_step").notNull().default(1),
  onboardingCompleted: boolean("onboarding_completed").notNull().default(false),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const workspaceSettings = pgTable("workspace_settings", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  goals: jsonb("goals").$type<string[]>().notNull().default([]),
  visualPrefs: jsonb("visual_prefs")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  monthlyVisualsLimit: integer("monthly_visuals_limit").notNull().default(20),
  monthlyCallMinutesLimit: integer("monthly_call_minutes_limit")
    .notNull()
    .default(60),
  bonusVisuals: integer("bonus_visuals").notNull().default(0),
  bonusCallMinutes: integer("bonus_call_minutes").notNull().default(0),
  subscriptionStatus: text("subscription_status").notNull().default("none"),
  currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
});

export const onboardingRuns = pgTable("onboarding_runs", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  linkedinScanStatus: text("linkedin_scan_status").notNull().default("idle"),
  siteCrawlStatus: text("site_crawl_status").notNull().default("idle"),
  starterPostsStatus: text("starter_posts_status").notNull().default("idle"),
  matchedCreatorIds: uuid("matched_creator_ids")
    .array()
    .notNull()
    .default(sql`'{}'::uuid[]`),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 2. CONNECTED PERSONAL LINKEDIN ACCOUNT
export const socialAccounts = pgTable("social_accounts", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .unique()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  provider: text("provider").notNull().default("bundle_social"),
  externalTeamId: text("external_team_id").notNull(),
  externalAccountId: text("external_account_id").notNull(),
  linkedinUrn: text("linkedin_urn"),
  linkedinSlug: text("linkedin_slug"),
  displayName: text("display_name").notNull(),
  headline: text("headline"),
  avatarUrl: text("avatar_url"),
  status: text("status").notNull().default("connected"),
  connectedAt: timestamp("connected_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 3. MY BRAIN & COMPANY BRAND DNA
export const brainFiles = pgTable(
  "brain_files",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    chapterKey: text("chapter_key").notNull(),
    title: text("title").notNull(),
    structuredJson: jsonb("structured_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    contentMarkdown: text("content_markdown").notNull().default(""),
    embedding: vector("embedding", { dimensions: 1536 }),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [unique("uq_brain_files_ws_chapter").on(table.workspaceId, table.chapterKey)]
);

export const brandDna = pgTable("brand_dna", {
  workspaceId: uuid("workspace_id")
    .primaryKey()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  websiteUrl: text("website_url"),
  crawlStatus: text("crawl_status").notNull().default("idle"),
  primaryHex: text("primary_hex").notNull().default("#134E8E"),
  paperHex: text("paper_hex").notNull().default("#F7F6F2"),
  inkHex: text("ink_hex").notNull().default("#121210"),
  accentHex: text("accent_hex").notNull().default("#134E8E"),
  displayFont: text("display_font").notNull().default("Instrument Serif"),
  bodyFont: text("body_font").notNull().default("Inter"),
  logoSvgR2Key: text("logo_svg_r2_key"),
  logoPngR2Key: text("logo_png_r2_key"),
  chaptersJson: jsonb("chapters_json")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  crawledPages: jsonb("crawled_pages")
    .$type<Array<Record<string, unknown>>>()
    .notNull()
    .default([]),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 4. GLOBAL SHARED INSPIRATION CACHE & WRITING STYLES
export const creators = pgTable("creators", {
  id: uuid("id").primaryKey(),
  linkedinSlug: text("linkedin_slug").notNull().unique(),
  fullName: text("full_name").notNull(),
  headline: text("headline"),
  avatarUrl: text("avatar_url"),
  followerCount: integer("follower_count"),
  lastScrapedAt: timestamp("last_scraped_at", { withTimezone: true }),
  baselineEngagement: doublePrecision("baseline_engagement"),
});

export const creatorPosts = pgTable(
  "creator_posts",
  {
    id: uuid("id").primaryKey(),
    creatorId: uuid("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    externalPostUrn: text("external_post_urn").notNull().unique(),
    postUrl: text("post_url"),
    bodyText: text("body_text").notNull(),
    mediaJson: jsonb("media_json")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    likesCount: integer("likes_count").notNull().default(0),
    commentsCount: integer("comments_count").notNull().default(0),
    repostsCount: integer("reposts_count").notNull().default(0),
    outlierScore: doublePrecision("outlier_score"),
    topicTags: text("topic_tags")
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    embedding: vector("embedding", { dimensions: 1536 }),
    postedAt: timestamp("posted_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("idx_creator_posts_posted").on(table.postedAt),
    index("idx_creator_posts_outlier").on(table.outlierScore),
  ]
);

export const workspaceFollowedCreators = pgTable(
  "workspace_followed_creators",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    creatorId: uuid("creator_id")
      .notNull()
      .references(() => creators.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "pk_workspace_followed_creators",
      columns: [table.workspaceId, table.creatorId],
    }),
  ]
);

export const savedSwipes = pgTable(
  "saved_swipes",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    creatorPostId: uuid("creator_post_id")
      .notNull()
      .references(() => creatorPosts.id, { onDelete: "cascade" }),
    savedAt: timestamp("saved_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "pk_saved_swipes",
      columns: [table.workspaceId, table.creatorPostId],
    }),
  ]
);

export const writingStyles = pgTable("writing_styles", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id").references(() => workspaces.id, {
    onDelete: "cascade",
  }),
  creatorId: uuid("creator_id").references(() => creators.id),
  name: text("name").notNull(),
  avatarUrl: text("avatar_url"),
  status: text("status").notNull().default("ready"),
  voiceSpecV6: jsonb("voice_spec_v6")
    .$type<Record<string, unknown>>()
    .notNull(),
  voiceMarkdown: text("voice_markdown").notNull(),
  samplePost: text("sample_post").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 5. POSTS, VISUAL SPECS & PUBLISHING
export const posts = pgTable(
  "posts",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    sourceKind: text("source_kind").notNull(),
    sourceRefId: uuid("source_ref_id"),
    status: postStatusEnum("status").notNull().default("draft"),
    bodyText: text("body_text").notNull(),
    firstCommentText: text("first_comment_text"),
    autoFirstComment: boolean("auto_first_comment").notNull().default(true),
    styleId: uuid("style_id").references(() => writingStyles.id),
    brandBlendUsed: boolean("brand_blend_used").notNull().default(false),
    visualStatus: visualStatusEnum("visual_status").notNull().default("none"),
    visualFormat: visualFormatEnum("visual_format").notNull().default("none"),
    activeVisualSpecId: uuid("active_visual_spec_id"),
    plannedDate: date("planned_date"),
    scheduledFor: timestamp("scheduled_for", { withTimezone: true }),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    externalPostId: text("external_post_id"),
    externalPostUrl: text("external_post_url"),
    antiSlopClean: boolean("anti_slop_clean").notNull().default(true),
    promptVersions: jsonb("prompt_versions")
      .$type<Record<string, string>>()
      .notNull()
      .default({}),
    version: integer("version").notNull().default(1),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_posts_ws_status")
      .on(table.workspaceId, table.status)
      .where(sql`${table.deletedAt} IS NULL`),
    index("idx_posts_due_sched")
      .on(table.scheduledFor)
      .where(
        sql`${table.status} = 'scheduled' AND ${table.deletedAt} IS NULL`
      ),
  ]
);

export const visualSpecs = pgTable("visual_specs", {
  id: uuid("id").primaryKey(),
  postId: uuid("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  specVersion: integer("spec_version").notNull().default(1),
  specJson: jsonb("spec_json").$type<Record<string, unknown>>().notNull(),
  renderedPngR2Key: text("rendered_png_r2_key"),
  renderedPdfR2Key: text("rendered_pdf_r2_key"),
  slidePreviewR2Keys: text("slide_preview_r2_keys")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  qcScore: integer("qc_score"),
  qcReport: jsonb("qc_report").$type<Record<string, unknown>>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const publishJobs = pgTable("publish_jobs", {
  id: uuid("id").primaryKey(),
  postId: uuid("post_id")
    .notNull()
    .references(() => posts.id, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  postVersion: integer("post_version").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  triggerRunId: text("trigger_run_id"),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
  firstCommentStatus: text("first_comment_status")
    .notNull()
    .default("pending"),
  lastErrorCode: text("last_error_code"),
  lastErrorMessage: text("last_error_message"),
  attempts: integer("attempts").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 6. VOICE CAPTURE, DAILY US AI CALLS & PUBLIC LINKS
export const callConsents = pgTable("call_consents", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  phoneE164: text("phone_e164").notNull(),
  consentTextVersion: text("consent_text_version").notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  consentedAt: timestamp("consented_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
});

export const phoneVerifications = pgTable("phone_verifications", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  phoneE164: text("phone_e164").notNull(),
  codeHash: text("code_hash").notNull(),
  verifiedAt: timestamp("verified_at", { withTimezone: true }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const callSchedules = pgTable(
  "call_schedules",
  {
    workspaceId: uuid("workspace_id")
      .primaryKey()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    phoneE164: text("phone_e164").notNull(),
    phoneVerified: boolean("phone_verified").notNull().default(false),
    localCallTime: time("local_call_time").notNull().default("08:15"),
    activeDays: integer("active_days")
      .array()
      .notNull()
      .default(sql`'{1,2,3,4,5}'::integer[]`),
    retryDelayMins: integer("retry_delay_mins").notNull().default(30),
    localPublishTime: time("local_publish_time").notNull().default("09:30"),
    publishMode: text("publish_mode").notNull().default("auto"),
    autoVisual: boolean("auto_visual").notNull().default(true),
    nextCallAt: timestamp("next_call_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_call_schedules_due")
      .on(table.nextCallAt)
      .where(
        sql`${table.enabled} = true AND ${table.phoneVerified} = true`
      ),
  ]
);

export const voiceSessions = pgTable("voice_sessions", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  mode: text("mode").notNull(),
  recipientName: text("recipient_name"),
  promptsJson: jsonb("prompts_json")
    .$type<string[]>()
    .notNull()
    .default([]),
  audioR2Key: text("audio_r2_key"),
  transcriptText: text("transcript_text"),
  durationSec: integer("duration_sec"),
  callAttemptNum: integer("call_attempt_num").notNull().default(1),
  status: text("status").notNull().default("pending"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const publicLinks = pgTable("public_links", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  kind: text("kind").notNull(),
  targetId: uuid("target_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 7. TEAM POSTS, ANALYTICS, MCP & PLATFORM LEDGERS
export const teamMembers = pgTable("team_members", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  fullName: text("full_name").notNull(),
  roleTitle: text("role_title").notNull(),
  email: text("email"),
  avatarUrl: text("avatar_url"),
  linkedinUrl: text("linkedin_url"),
  voiceNotes: text("voice_notes").notNull().default(""),
});

export const teamCampaigns = pgTable("team_campaigns", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  masterUpdate: text("master_update").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const teamDrafts = pgTable("team_drafts", {
  id: uuid("id").primaryKey(),
  campaignId: uuid("campaign_id")
    .notNull()
    .references(() => teamCampaigns.id, { onDelete: "cascade" }),
  teamMemberId: uuid("team_member_id")
    .notNull()
    .references(() => teamMembers.id, { onDelete: "cascade" }),
  bodyText: text("body_text").notNull(),
  status: text("status").notNull().default("ready"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const postAnalyticsSnapshots = pgTable(
  "post_analytics_snapshots",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    postId: uuid("post_id").references(() => posts.id, {
      onDelete: "set null",
    }),
    externalPostId: text("external_post_id").notNull(),
    snapshotDate: date("snapshot_date").notNull(),
    impressions: integer("impressions").notNull().default(0),
    likes: integer("likes").notNull().default(0),
    comments: integer("comments").notNull().default(0),
    reposts: integer("reposts").notNull().default(0),
    profileVisits: integer("profile_visits").notNull().default(0),
  },
  (table) => [
    unique("uq_post_analytics_ext_date").on(
      table.externalPostId,
      table.snapshotDate
    ),
  ]
);

export const webhookEvents = pgTable(
  "webhook_events",
  {
    id: uuid("id").primaryKey(),
    provider: text("provider").notNull(),
    externalEventId: text("external_event_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_webhook_provider_event").on(
      table.provider,
      table.externalEventId
    ),
  ]
);

export const aiCalls = pgTable(
  "ai_calls",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id"),
    correlationId: text("correlation_id").notNull(),
    task: text("task").notNull(),
    model: text("model").notNull(),
    promptVersion: text("prompt_version").notNull(),
    inputTokens: integer("input_tokens").notNull().default(0),
    outputTokens: integer("output_tokens").notNull().default(0),
    costMicros: bigint("cost_micros", { mode: "number" }).notNull().default(0),
    latencyMs: integer("latency_ms").notNull(),
    succeeded: boolean("succeeded").notNull(),
    errorCode: text("error_code"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_ai_calls_created").on(table.createdAt),
    index("idx_ai_calls_ws_created").on(table.workspaceId, table.createdAt),
  ]
);

export const usageLedger = pgTable("usage_ledger", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  periodMonth: text("period_month").notNull(),
  metric: text("metric").notNull(),
  quantity: integer("quantity").notNull(),
  idempotencyKey: text("idempotency_key").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey(),
  workspaceId: uuid("workspace_id"),
  actor: text("actor").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: uuid("entity_id").notNull(),
  fromState: text("from_state"),
  toState: text("to_state").notNull(),
  correlationId: text("correlation_id").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// 8. PHASE 6 REMOTE MCP OAUTH 2.1 PKCE CLIENTS & TOKENS
export const mcpClients = pgTable("mcp_clients", {
  id: uuid("id").primaryKey(),
  clientId: text("client_id").notNull().unique(),
  clientName: text("client_name").notNull(),
  redirectUris: text("redirect_uris")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  grantTypes: text("grant_types")
    .array()
    .notNull()
    .default(sql`'{authorization_code,refresh_token}'::text[]`),
  tokenEndpointAuthMethod: text("token_endpoint_auth_method")
    .notNull()
    .default("none"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mcpAuthorizationCodes = pgTable("mcp_authorization_codes", {
  id: uuid("id").primaryKey(),
  codeHash: text("code_hash").notNull().unique(),
  clientId: text("client_id")
    .notNull()
    .references(() => mcpClients.clientId, { onDelete: "cascade" }),
  workspaceId: uuid("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" }),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  redirectUri: text("redirect_uri").notNull(),
  codeChallenge: text("code_challenge").notNull(),
  codeChallengeMethod: text("code_challenge_method").notNull().default("S256"),
  scopes: text("scopes")
    .array()
    .notNull()
    .default(sql`'{mcp:read,mcp:draft,mcp:publish}'::text[]`),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const mcpTokens = pgTable(
  "mcp_tokens",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "cascade",
    }),
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull(),
    accessTokenHash: text("access_token_hash").notNull().unique(),
    refreshTokenHash: text("refresh_token_hash").unique(),
    scopes: text("scopes")
      .array()
      .notNull()
      .default(sql`'{mcp:read,mcp:draft,mcp:publish}'::text[]`),
    accessExpiresAt: timestamp("access_expires_at", {
      withTimezone: true,
    }).notNull(),
    refreshExpiresAt: timestamp("refresh_expires_at", {
      withTimezone: true,
    }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_mcp_tokens_workspace").on(table.workspaceId),
  ]
);

// 9. ADMIN CONTROL PLANE: FEATURE FLAGS, INCIDENTS & IMMUTABLE ADMIN AUDIT LOG
export const featureFlags = pgTable("feature_flags", {
  key: text("key").primaryKey(),
  description: text("description").notNull().default(""),
  enabled: boolean("enabled").notNull().default(false),
  allowedPlans: text("allowed_plans")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  allowedWorkspaceIds: uuid("allowed_workspace_ids")
    .array()
    .notNull()
    .default(sql`'{}'::uuid[]`),
  configJson: jsonb("config_json")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const systemIncidents = pgTable(
  "system_incidents",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id"),
    correlationId: text("correlation_id").notNull(),
    category: text("category").notNull(),
    code: text("code"),
    source: text("source"),
    message: text("message").notNull(),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_system_incidents_created").on(table.createdAt)]
);

export const adminAuditLog = pgTable(
  "admin_audit_log",
  {
    id: uuid("id").primaryKey(),
    adminUserId: uuid("admin_user_id"),
    adminEmail: text("admin_email").notNull(),
    action: text("action").notNull(),
    targetWorkspaceId: uuid("target_workspace_id"),
    targetUserId: uuid("target_user_id"),
    reason: text("reason"),
    beforeJson: jsonb("before_json").$type<Record<string, unknown> | null>(),
    afterJson: jsonb("after_json").$type<Record<string, unknown> | null>(),
    correlationId: text("correlation_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_admin_audit_created").on(table.createdAt)]
);

// 10. PHASE 3 & 4: FIRST-PARTY BEHAVIORAL TELEMETRY & CONTEXTUAL NUDGE ENGINE
export const productEvents = pgTable(
  "product_events",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id").references(() => workspaces.id, {
      onDelete: "cascade",
    }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    sessionId: text("session_id").notNull(),
    eventName: text("event_name").notNull(),
    category: text("category").notNull().default("navigation"),
    path: text("path").notNull(),
    featureArea: text("feature_area"),
    properties: jsonb("properties")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    durationMs: integer("duration_ms"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_product_events_ws_created").on(
      table.workspaceId,
      table.createdAt
    ),
    index("idx_product_events_name_created").on(
      table.eventName,
      table.createdAt
    ),
    index("idx_product_events_category_created").on(
      table.category,
      table.createdAt
    ),
  ]
);

export const nudgeRules = pgTable("nudge_rules", {
  key: text("key").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  channel: text("channel").notNull().default("in_app"),
  triggerType: text("trigger_type").notNull(),
  enabled: boolean("enabled").notNull().default(true),
  priority: integer("priority").notNull().default(50),
  cooldownHours: integer("cooldown_hours").notNull().default(48),
  targetPaths: text("target_paths")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  headline: text("headline").notNull(),
  body: text("body").notNull(),
  ctaLabel: text("cta_label").notNull(),
  ctaHref: text("cta_href").notNull(),
  tone: text("tone").notNull().default("cobalt"),
  goalEvent: text("goal_event").notNull(),
  updatedBy: text("updated_by"),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const nudgeDeliveries = pgTable(
  "nudge_deliveries",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    ruleKey: text("rule_key").notNull(),
    channel: text("channel").notNull().default("in_app"),
    sessionId: text("session_id"),
    path: text("path"),
    status: text("status").notNull().default("shown"),
    metadata: jsonb("metadata")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    shownAt: timestamp("shown_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    interactedAt: timestamp("interacted_at", { withTimezone: true }),
    convertedAt: timestamp("converted_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_nudge_deliveries_ws_rule").on(
      table.workspaceId,
      table.ruleKey,
      table.shownAt
    ),
    index("idx_nudge_deliveries_shown").on(table.shownAt),
  ]
);

export const ALL_SCHEMA_TABLES = {
  users,
  workspaces,
  workspaceSettings,
  onboardingRuns,
  socialAccounts,
  brainFiles,
  brandDna,
  creators,
  creatorPosts,
  workspaceFollowedCreators,
  savedSwipes,
  writingStyles,
  posts,
  visualSpecs,
  publishJobs,
  callConsents,
  phoneVerifications,
  callSchedules,
  voiceSessions,
  publicLinks,
  teamMembers,
  teamCampaigns,
  teamDrafts,
  postAnalyticsSnapshots,
  webhookEvents,
  aiCalls,
  usageLedger,
  auditLog,
  mcpClients,
  mcpAuthorizationCodes,
  mcpTokens,
  featureFlags,
  systemIncidents,
  adminAuditLog,
  productEvents,
  nudgeRules,
  nudgeDeliveries,
} as const;

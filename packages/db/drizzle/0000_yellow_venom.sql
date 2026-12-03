CREATE TYPE "public"."plan_tier" AS ENUM('free', 'pro', 'team');--> statement-breakpoint
CREATE TYPE "public"."post_status" AS ENUM('draft', 'planned', 'scheduled', 'publishing', 'retrying', 'published', 'failed');--> statement-breakpoint
CREATE TYPE "public"."visual_format" AS ENUM('none', 'single', 'pdf_deck', 'custom_upload');--> statement-breakpoint
CREATE TYPE "public"."visual_status" AS ENUM('none', 'queued', 'generating', 'ready', 'degraded_text_only');--> statement-breakpoint
CREATE TABLE "ai_calls" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid,
	"correlation_id" text NOT NULL,
	"task" text NOT NULL,
	"model" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_micros" bigint DEFAULT 0 NOT NULL,
	"latency_ms" integer NOT NULL,
	"succeeded" boolean NOT NULL,
	"error_code" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid,
	"actor" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"from_state" text,
	"to_state" text NOT NULL,
	"correlation_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brain_files" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"chapter_key" text NOT NULL,
	"title" text NOT NULL,
	"structured_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"content_markdown" text DEFAULT '' NOT NULL,
	"embedding" vector(1536),
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_brain_files_ws_chapter" UNIQUE("workspace_id","chapter_key")
);
--> statement-breakpoint
CREATE TABLE "brand_dna" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"website_url" text,
	"crawl_status" text DEFAULT 'idle' NOT NULL,
	"primary_hex" text DEFAULT '#134E8E' NOT NULL,
	"paper_hex" text DEFAULT '#F7F6F2' NOT NULL,
	"ink_hex" text DEFAULT '#121210' NOT NULL,
	"accent_hex" text DEFAULT '#134E8E' NOT NULL,
	"display_font" text DEFAULT 'Instrument Serif' NOT NULL,
	"body_font" text DEFAULT 'Inter' NOT NULL,
	"logo_svg_r2_key" text,
	"logo_png_r2_key" text,
	"chapters_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"crawled_pages" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call_consents" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"phone_e164" text NOT NULL,
	"consent_text_version" text NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"consented_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "call_schedules" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"phone_e164" text NOT NULL,
	"phone_verified" boolean DEFAULT false NOT NULL,
	"local_call_time" time DEFAULT '08:15' NOT NULL,
	"active_days" integer[] DEFAULT '{1,2,3,4,5}'::integer[] NOT NULL,
	"retry_delay_mins" integer DEFAULT 30 NOT NULL,
	"local_publish_time" time DEFAULT '09:30' NOT NULL,
	"publish_mode" text DEFAULT 'auto' NOT NULL,
	"auto_visual" boolean DEFAULT true NOT NULL,
	"next_call_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "creator_posts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"creator_id" uuid NOT NULL,
	"external_post_urn" text NOT NULL,
	"post_url" text,
	"body_text" text NOT NULL,
	"media_json" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"likes_count" integer DEFAULT 0 NOT NULL,
	"comments_count" integer DEFAULT 0 NOT NULL,
	"reposts_count" integer DEFAULT 0 NOT NULL,
	"outlier_score" double precision,
	"topic_tags" text[] DEFAULT '{}'::text[] NOT NULL,
	"embedding" vector(1536),
	"posted_at" timestamp with time zone NOT NULL,
	CONSTRAINT "creator_posts_external_post_urn_unique" UNIQUE("external_post_urn")
);
--> statement-breakpoint
CREATE TABLE "creators" (
	"id" uuid PRIMARY KEY NOT NULL,
	"linkedin_slug" text NOT NULL,
	"full_name" text NOT NULL,
	"headline" text,
	"avatar_url" text,
	"follower_count" integer,
	"last_scraped_at" timestamp with time zone,
	"baseline_engagement" double precision,
	CONSTRAINT "creators_linkedin_slug_unique" UNIQUE("linkedin_slug")
);
--> statement-breakpoint
CREATE TABLE "onboarding_runs" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"linkedin_scan_status" text DEFAULT 'idle' NOT NULL,
	"site_crawl_status" text DEFAULT 'idle' NOT NULL,
	"starter_posts_status" text DEFAULT 'idle' NOT NULL,
	"matched_creator_ids" uuid[] DEFAULT '{}'::uuid[] NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "phone_verifications" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"phone_e164" text NOT NULL,
	"code_hash" text NOT NULL,
	"verified_at" timestamp with time zone,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "post_analytics_snapshots" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"post_id" uuid,
	"external_post_id" text NOT NULL,
	"snapshot_date" date NOT NULL,
	"impressions" integer DEFAULT 0 NOT NULL,
	"likes" integer DEFAULT 0 NOT NULL,
	"comments" integer DEFAULT 0 NOT NULL,
	"reposts" integer DEFAULT 0 NOT NULL,
	"profile_visits" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "uq_post_analytics_ext_date" UNIQUE("external_post_id","snapshot_date")
);
--> statement-breakpoint
CREATE TABLE "posts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source_kind" text NOT NULL,
	"source_ref_id" uuid,
	"status" "post_status" DEFAULT 'draft' NOT NULL,
	"body_text" text NOT NULL,
	"first_comment_text" text,
	"auto_first_comment" boolean DEFAULT true NOT NULL,
	"style_id" uuid,
	"brand_blend_used" boolean DEFAULT false NOT NULL,
	"visual_status" "visual_status" DEFAULT 'none' NOT NULL,
	"visual_format" "visual_format" DEFAULT 'none' NOT NULL,
	"active_visual_spec_id" uuid,
	"planned_date" date,
	"scheduled_for" timestamp with time zone,
	"published_at" timestamp with time zone,
	"external_post_id" text,
	"external_post_url" text,
	"anti_slop_clean" boolean DEFAULT true NOT NULL,
	"prompt_versions" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "public_links" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"kind" text NOT NULL,
	"target_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "public_links_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "publish_jobs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"post_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"post_version" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"trigger_run_id" text,
	"scheduled_for" timestamp with time zone NOT NULL,
	"first_comment_status" text DEFAULT 'pending' NOT NULL,
	"last_error_code" text,
	"last_error_message" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "publish_jobs_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "saved_swipes" (
	"workspace_id" uuid NOT NULL,
	"creator_post_id" uuid NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_saved_swipes" PRIMARY KEY("workspace_id","creator_post_id")
);
--> statement-breakpoint
CREATE TABLE "social_accounts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"provider" text DEFAULT 'bundle_social' NOT NULL,
	"external_team_id" text NOT NULL,
	"external_account_id" text NOT NULL,
	"linkedin_urn" text,
	"linkedin_slug" text,
	"display_name" text NOT NULL,
	"headline" text,
	"avatar_url" text,
	"status" text DEFAULT 'connected' NOT NULL,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "social_accounts_workspace_id_unique" UNIQUE("workspace_id")
);
--> statement-breakpoint
CREATE TABLE "team_campaigns" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"master_update" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_drafts" (
	"id" uuid PRIMARY KEY NOT NULL,
	"campaign_id" uuid NOT NULL,
	"team_member_id" uuid NOT NULL,
	"body_text" text NOT NULL,
	"status" text DEFAULT 'ready' NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "team_members" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"full_name" text NOT NULL,
	"role_title" text NOT NULL,
	"email" text,
	"avatar_url" text,
	"linkedin_url" text,
	"voice_notes" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_ledger" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"period_month" text NOT NULL,
	"metric" text NOT NULL,
	"quantity" integer NOT NULL,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "usage_ledger_idempotency_key_unique" UNIQUE("idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"full_name" text,
	"avatar_url" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "visual_specs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"post_id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"spec_version" integer DEFAULT 1 NOT NULL,
	"spec_json" jsonb NOT NULL,
	"rendered_png_r2_key" text,
	"rendered_pdf_r2_key" text,
	"slide_preview_r2_keys" text[] DEFAULT '{}'::text[] NOT NULL,
	"qc_score" integer,
	"qc_report" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "voice_sessions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"mode" text NOT NULL,
	"recipient_name" text,
	"prompts_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"audio_r2_key" text,
	"transcript_text" text,
	"duration_sec" integer,
	"call_attempt_num" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "webhook_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"provider" text NOT NULL,
	"external_event_id" text NOT NULL,
	"payload" jsonb NOT NULL,
	"processed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_webhook_provider_event" UNIQUE("provider","external_event_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_followed_creators" (
	"workspace_id" uuid NOT NULL,
	"creator_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pk_workspace_followed_creators" PRIMARY KEY("workspace_id","creator_id")
);
--> statement-breakpoint
CREATE TABLE "workspace_settings" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"goals" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"visual_prefs" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"monthly_visuals_limit" integer DEFAULT 20 NOT NULL,
	"monthly_call_minutes_limit" integer DEFAULT 60 NOT NULL,
	"stripe_customer_id" text,
	"stripe_subscription_id" text
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"name" text NOT NULL,
	"icp_role" text DEFAULT 'founder' NOT NULL,
	"custom_role_label" text,
	"has_company_brand" boolean DEFAULT false NOT NULL,
	"company_brand_enabled" boolean DEFAULT false NOT NULL,
	"brand_blend_default" boolean DEFAULT false NOT NULL,
	"active_style_id" uuid,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"plan" "plan_tier" DEFAULT 'free' NOT NULL,
	"onboarding_step" integer DEFAULT 1 NOT NULL,
	"onboarding_completed" boolean DEFAULT false NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "writing_styles" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid,
	"creator_id" uuid,
	"name" text NOT NULL,
	"avatar_url" text,
	"status" text DEFAULT 'ready' NOT NULL,
	"voice_spec_v6" jsonb NOT NULL,
	"voice_markdown" text NOT NULL,
	"sample_post" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "brain_files" ADD CONSTRAINT "brain_files_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_dna" ADD CONSTRAINT "brand_dna_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_consents" ADD CONSTRAINT "call_consents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call_schedules" ADD CONSTRAINT "call_schedules_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "creator_posts" ADD CONSTRAINT "creator_posts_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "onboarding_runs" ADD CONSTRAINT "onboarding_runs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "phone_verifications" ADD CONSTRAINT "phone_verifications_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_analytics_snapshots" ADD CONSTRAINT "post_analytics_snapshots_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "post_analytics_snapshots" ADD CONSTRAINT "post_analytics_snapshots_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "posts" ADD CONSTRAINT "posts_style_id_writing_styles_id_fk" FOREIGN KEY ("style_id") REFERENCES "public"."writing_styles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "public_links" ADD CONSTRAINT "public_links_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD CONSTRAINT "publish_jobs_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "publish_jobs" ADD CONSTRAINT "publish_jobs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_swipes" ADD CONSTRAINT "saved_swipes_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_swipes" ADD CONSTRAINT "saved_swipes_creator_post_id_creator_posts_id_fk" FOREIGN KEY ("creator_post_id") REFERENCES "public"."creator_posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "social_accounts" ADD CONSTRAINT "social_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_campaigns" ADD CONSTRAINT "team_campaigns_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_drafts" ADD CONSTRAINT "team_drafts_campaign_id_team_campaigns_id_fk" FOREIGN KEY ("campaign_id") REFERENCES "public"."team_campaigns"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_drafts" ADD CONSTRAINT "team_drafts_team_member_id_team_members_id_fk" FOREIGN KEY ("team_member_id") REFERENCES "public"."team_members"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "team_members" ADD CONSTRAINT "team_members_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "usage_ledger" ADD CONSTRAINT "usage_ledger_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_specs" ADD CONSTRAINT "visual_specs_post_id_posts_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."posts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "visual_specs" ADD CONSTRAINT "visual_specs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_followed_creators" ADD CONSTRAINT "workspace_followed_creators_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_followed_creators" ADD CONSTRAINT "workspace_followed_creators_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_settings" ADD CONSTRAINT "workspace_settings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_styles" ADD CONSTRAINT "writing_styles_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "writing_styles" ADD CONSTRAINT "writing_styles_creator_id_creators_id_fk" FOREIGN KEY ("creator_id") REFERENCES "public"."creators"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_call_schedules_due" ON "call_schedules" USING btree ("next_call_at") WHERE "call_schedules"."enabled" = true AND "call_schedules"."phone_verified" = true;--> statement-breakpoint
CREATE INDEX "idx_creator_posts_posted" ON "creator_posts" USING btree ("posted_at");--> statement-breakpoint
CREATE INDEX "idx_creator_posts_outlier" ON "creator_posts" USING btree ("outlier_score");--> statement-breakpoint
CREATE INDEX "idx_posts_ws_status" ON "posts" USING btree ("workspace_id","status") WHERE "posts"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "idx_posts_due_sched" ON "posts" USING btree ("scheduled_for") WHERE "posts"."status" = 'scheduled' AND "posts"."deleted_at" IS NULL;
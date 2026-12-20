CREATE TABLE "nudge_deliveries" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid,
	"rule_key" text NOT NULL,
	"channel" text DEFAULT 'in_app' NOT NULL,
	"session_id" text,
	"path" text,
	"status" text DEFAULT 'shown' NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"shown_at" timestamp with time zone DEFAULT now() NOT NULL,
	"interacted_at" timestamp with time zone,
	"converted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "nudge_rules" (
	"key" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"channel" text DEFAULT 'in_app' NOT NULL,
	"trigger_type" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"priority" integer DEFAULT 50 NOT NULL,
	"cooldown_hours" integer DEFAULT 48 NOT NULL,
	"target_paths" text[] DEFAULT '{}'::text[] NOT NULL,
	"headline" text NOT NULL,
	"body" text NOT NULL,
	"cta_label" text NOT NULL,
	"cta_href" text NOT NULL,
	"tone" text DEFAULT 'cobalt' NOT NULL,
	"goal_event" text NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "product_events" (
	"id" uuid PRIMARY KEY NOT NULL,
	"workspace_id" uuid,
	"user_id" uuid,
	"session_id" text NOT NULL,
	"event_name" text NOT NULL,
	"category" text DEFAULT 'navigation' NOT NULL,
	"path" text NOT NULL,
	"feature_area" text,
	"properties" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"duration_ms" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "workspaces" ADD COLUMN "friction_score" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "nudge_deliveries" ADD CONSTRAINT "nudge_deliveries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "nudge_deliveries" ADD CONSTRAINT "nudge_deliveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_events" ADD CONSTRAINT "product_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "product_events" ADD CONSTRAINT "product_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_nudge_deliveries_ws_rule" ON "nudge_deliveries" USING btree ("workspace_id","rule_key","shown_at");--> statement-breakpoint
CREATE INDEX "idx_nudge_deliveries_shown" ON "nudge_deliveries" USING btree ("shown_at");--> statement-breakpoint
CREATE INDEX "idx_product_events_ws_created" ON "product_events" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_product_events_name_created" ON "product_events" USING btree ("event_name","created_at");--> statement-breakpoint
CREATE INDEX "idx_product_events_category_created" ON "product_events" USING btree ("category","created_at");
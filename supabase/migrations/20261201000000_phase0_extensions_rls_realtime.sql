-- BrandToPost v2 — Phase 0 Supabase Extensions, RLS Defense-in-Depth & Realtime Publication
-- Note: Core table DDL is managed by committed Drizzle migrations in packages/db/drizzle/.

CREATE EXTENSION IF NOT EXISTS vector;

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'users',
    'workspaces',
    'workspace_settings',
    'onboarding_runs',
    'social_accounts',
    'brain_files',
    'brand_dna',
    'creators',
    'creator_posts',
    'workspace_followed_creators',
    'saved_swipes',
    'writing_styles',
    'posts',
    'visual_specs',
    'publish_jobs',
    'call_consents',
    'phone_verifications',
    'call_schedules',
    'voice_sessions',
    'public_links',
    'team_members',
    'team_campaigns',
    'team_drafts',
    'post_analytics_snapshots',
    'webhook_events',
    'ai_calls',
    'usage_ledger',
    'audit_log'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END IF;
  END LOOP;
END $$;

-- Workspace owner read-only Realtime policies (Engineering Rule 10: zero client-to-Postgres writes!)
DO $$
BEGIN
  IF to_regclass('public.workspaces') IS NOT NULL THEN
    DROP POLICY IF EXISTS workspace_owner_select ON public.workspaces;
    CREATE POLICY workspace_owner_select ON public.workspaces
      FOR SELECT USING (owner_user_id = auth.uid());
  END IF;
END $$;

-- Enable Supabase Realtime on the 5 live UI tables (Section 9.1 & Section 12.3)
DO $$
DECLARE
  rt_tbl text;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    FOREACH rt_tbl IN ARRAY ARRAY[
      'onboarding_runs',
      'posts',
      'visual_specs',
      'writing_styles',
      'voice_sessions'
    ]
    LOOP
      IF to_regclass('public.' || rt_tbl) IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = rt_tbl
      ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', rt_tbl);
      END IF;
    END LOOP;
  END IF;
END $$;

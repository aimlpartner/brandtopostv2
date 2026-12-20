-- BrandToPost — Admin Control Plane RLS Defense-in-Depth & Operational Indexes
-- Zero public/anon policies: all admin tables are accessed strictly via server-side Drizzle / service role.

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'feature_flags',
    'system_incidents',
    'admin_audit_log',
    'waitlist_signups'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END IF;
  END LOOP;
END $$;

-- Helpful operational indexes for admin analytics queries (safe IF NOT EXISTS)
CREATE INDEX IF NOT EXISTS idx_ai_calls_created_desc ON public.ai_calls (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ai_calls_ws_created_desc ON public.ai_calls (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_system_incidents_created_desc ON public.system_incidents (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_audit_log_created_desc ON public.admin_audit_log (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_usage_ledger_period_ws ON public.usage_ledger (period_month, workspace_id);
CREATE INDEX IF NOT EXISTS idx_webhook_events_created_desc ON public.webhook_events (created_at DESC);

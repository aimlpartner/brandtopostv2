-- BrandToPost — Phase 3 & 4 Behavioral Telemetry & Contextual Nudge Engine RLS + Operational Indexes
-- Zero public/anon policies: all telemetry and nudge tables are accessed strictly via authenticated server routes / service role.

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'product_events',
    'nudge_rules',
    'nudge_deliveries'
  ]
  LOOP
    IF to_regclass('public.' || tbl) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);
    END IF;
  END LOOP;
END $$;

-- Operational indexes for fast funnel, friction, and nudge cooldown queries
CREATE INDEX IF NOT EXISTS idx_product_events_created_desc
  ON public.product_events (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_events_ws_created_desc
  ON public.product_events (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_product_events_cat_created_desc
  ON public.product_events (category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nudge_deliveries_ws_rule_shown_desc
  ON public.nudge_deliveries (workspace_id, rule_key, shown_at DESC);
CREATE INDEX IF NOT EXISTS idx_nudge_deliveries_shown_desc
  ON public.nudge_deliveries (shown_at DESC);

-- Waitlist signups table (Cohort 01 early access)
CREATE TABLE IF NOT EXISTS public.waitlist_signups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'founder',
  challenge text,
  referral_code text NOT NULL UNIQUE,
  referred_by text,
  queue_position integer NOT NULL,
  source text NOT NULL DEFAULT 'waitlist',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.waitlist_signups
  ADD COLUMN IF NOT EXISTS challenge text;

ALTER TABLE public.waitlist_signups ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS waitlist_signups_referral_code_idx
  ON public.waitlist_signups (referral_code);

CREATE INDEX IF NOT EXISTS waitlist_signups_created_at_idx
  ON public.waitlist_signups (created_at DESC);

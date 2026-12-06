-- ============================================================
--  Kauriram Energy Log — Supply Position schema
--  Run once in the Supabase SQL Editor.
--  Stores daily supply position records (per-feeder supply hours,
--  tripping counts/durations, capacitor bank hours) keyed by
--  station_id + log_date (DD-MM-YYYY).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.supply_days (
  station_id  text        NOT NULL,
  log_date    text        NOT NULL,           -- DD-MM-YYYY
  payload     jsonb       NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (station_id, log_date)
);

ALTER TABLE public.supply_days ENABLE ROW LEVEL SECURITY;

-- Allow the publishable key full access (single-substation trusted app)
DROP POLICY IF EXISTS supply_days_all ON public.supply_days;
CREATE POLICY supply_days_all ON public.supply_days
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS supply_days_updated_idx ON public.supply_days (updated_at DESC);

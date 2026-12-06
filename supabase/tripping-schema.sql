-- ============================================================
--  Kauriram Energy Log — Tripping & Max Load schema
--  Run once in the Supabase SQL Editor.
--  Stores tripping counts, max load, voltage, and capacitor
--  run hours per month, keyed by station_id + month_key (MM-YYYY).
--
--  26-Aug-2026 UPDATE: Added daily_cap_hours + manual-override
--  columns. If you created this table before 26-Aug-2026, run the
--  ALTER TABLE block at the bottom to add the new columns.
-- ============================================================

create table if not exists public.tripping_records (
  station_id      text        not null,
  month_key        text        not null,           -- "MM-YYYY" e.g. "09-2026"
  record_date     text,                            -- "01/09/2026"
  tripping        jsonb       not null,            -- { "gola": {oc, ef, ocef}, ... }
  max_load        jsonb       not null,            -- { "gola": {load, date, time}, ... }
  voltage         jsonb       not null,            -- { kv132_max: {value, date, time}, ... }
  capacitor_hours text,                            -- "HH:MM" (monthly total)
  -- NEW (26-Aug-2026): Daily cap bank run hours + manual override flags
  daily_cap_hours            jsonb,               -- { "01-08-2026": "24:00", ... }
  daily_cap_hours_manual     jsonb,               -- { "01-08-2026": false, "02-08-2026": true, ... }
  tripping_manual            jsonb,               -- { "goyal_edibles": { oc: true, ef: false, ... }, ... }
  capacitor_run_hours_manual boolean default false,
  updated_at      timestamptz not null default now(),
  primary key (station_id, month_key)
);

alter table public.tripping_records enable row level security;

-- Allow the publishable key full access (single-substation trusted app)
drop policy if exists tripping_all on public.tripping_records;
create policy tripping_all on public.tripping_records
  for all to anon, authenticated using (true) with check (true);

create index if not exists tripping_updated_idx on public.tripping_records (updated_at desc);

-- ============================================================
-- MIGRATION (run this block if you created the table before
-- 26-Aug-2026 and need to add the new columns):
-- ============================================================
alter table public.tripping_records
  add column if not exists daily_cap_hours jsonb,
  add column if not exists daily_cap_hours_manual jsonb,
  add column if not exists tripping_manual jsonb,
  add column if not exists capacitor_run_hours_manual boolean default false;

-- Substation Energy Log — cloud mirror schema
-- Run once in the Supabase SQL Editor.

create table if not exists public.energy_days (
  station_id  text        not null,
  log_date    text        not null,          -- DD-MM-YYYY
  payload     jsonb       not null,
  updated_at  timestamptz not null default now(),
  primary key (station_id, log_date)
);

create table if not exists public.energy_meta (
  station_id  text primary key,
  feeders     jsonb,
  station     jsonb,
  updated_at  timestamptz not null default now()
);

-- ── Supply Position daily records ────────────────────────────────────
-- Used by src/lib/supplyDb.js (pushSupplyDay / pullSupplyDays / pushAllSupply).
-- Without this table, supply cloud sync silently fails with PGRST205
-- (relation does not exist). BUGFIX (27-Aug-2026, audit-1 #4 / audit-2 #4).
create table if not exists public.supply_days (
  station_id  text        not null,
  log_date    text        not null,          -- DD-MM-YYYY
  payload     jsonb       not null,
  updated_at  timestamptz not null default now(),
  primary key (station_id, log_date)
);

-- ── Tripping / Max Load / Voltage / Capacitor monthly records ───────
-- Used by src/lib/tripping.js (pushTrippingRecord / pullTrippingRecords / pushAllTripping).
-- Mirror of emptyTrippingRecord()'s field list — every column the JS
-- pusher writes must exist here.
create table if not exists public.tripping_records (
  station_id                   text        not null,
  month_key                    text        not null,  -- MM-YYYY
  record_date                  text        not null default '',
  tripping                     jsonb       not null default '{}'::jsonb,
  max_load                     jsonb       not null default '{}'::jsonb,
  voltage                      jsonb       not null default '{}'::jsonb,
  capacitor_hours              text        not null default '',
  daily_cap_hours              jsonb       not null default '{}'::jsonb,
  daily_cap_hours_manual       jsonb       not null default '{}'::jsonb,
  tripping_manual              jsonb       not null default '{}'::jsonb,
  capacitor_run_hours_manual  boolean      not null default false,
  updated_at                   timestamptz not null default now(),
  primary key (station_id, month_key)
);

alter table public.energy_days       enable row level security;
alter table public.energy_meta       enable row level security;
alter table public.supply_days       enable row level security;
alter table public.tripping_records  enable row level security;

drop policy if exists energy_days_all on public.energy_days;
create policy energy_days_all on public.energy_days
  for all to anon, authenticated using (true) with check (true);

drop policy if exists energy_meta_all on public.energy_meta;
create policy energy_meta_all on public.energy_meta
  for all to anon, authenticated using (true) with check (true);

drop policy if exists supply_days_all on public.supply_days;
create policy supply_days_all on public.supply_days
  for all to anon, authenticated using (true) with check (true);

drop policy if exists tripping_records_all on public.tripping_records;
create policy tripping_records_all on public.tripping_records
  for all to anon, authenticated using (true) with check (true);

create index if not exists energy_days_updated_idx      on public.energy_days      (updated_at desc);
create index if not exists supply_days_updated_idx      on public.supply_days      (updated_at desc);
create index if not exists tripping_records_updated_idx on public.tripping_records (updated_at desc);


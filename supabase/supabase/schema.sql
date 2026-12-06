-- ============================================================
--  Substation Energy Log — cloud mirror schema
--  Run once in the Supabase SQL Editor.
-- ============================================================

create table if not exists public.energy_days (
  station_id  text        not null,
  log_date    text        not null,          -- DD-MM-YYYY (matches the app exactly)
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

alter table public.energy_days enable row level security;
alter table public.energy_meta enable row level security;

-- Single-substation, device-only app: allow the publishable key full access.
-- Tighten later by adding Supabase Auth and swapping these for user-scoped policies.
drop policy if exists energy_days_all on public.energy_days;
create policy energy_days_all on public.energy_days
  for all to anon, authenticated using (true) with check (true);

drop policy if exists energy_meta_all on public.energy_meta;
create policy energy_meta_all on public.energy_meta
  for all to anon, authenticated using (true) with check (true);

create index if not exists energy_days_updated_idx on public.energy_days (updated_at desc);

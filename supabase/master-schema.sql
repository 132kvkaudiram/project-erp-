-- ================================================================
--  कौड़ीराम 132/33 KV SUBSTATION LOG — MASTER SQL SCHEMA
--  ================================================================
--  कैसे चलाएँ (How to run):
--    1. Supabase Dashboard → अपना project खोलें
--       (https://<your-project-ref>.supabase.co)
--    2. बाईं ओर SQL Editor → New query
--    3. इस पूरी file को paste करें (सब कुछ, शुरू से आख़िर तक)
--    4. RUN दबाएँ — बस इतना ही।
--
--  यह MASTER schema है — पुराने 4 अलग-अलग files (schema.sql,
--  supply-schema.sql, tripping-schema.sql, system-config.sql) की
--  जगह यही एक file काफ़ी है। AppSavy integration के बाद से जो
--  भी नए tables/columns बने थे, सब इसमें शामिल हैं।
--
--  SAFE TO RUN ANY NUMBER OF TIMES:
--    • Fresh project (कोई table नहीं) → सब कुछ नया बनेगा
--    • Purana project (पुराने tables हैं) → missing columns जुड़ेंगे,
--      पुराना DATA कतई नहीं बिगड़ेगा (non-destructive)
--    • Stored AppSavy credentials (mobile/password/session) कभी
--      overwrite नहीं होंगे
--
--  TABLE → FUNCTION MAP (कौन सा table किस काम के लिए):
--  ┌─────────────────────┬──────────────────────────────────────────┐
--  │ energy_days         │ Daily Energy register (Daily Entry) —    │
--  │                     │ हर दिन के meter readings, upsert on      │
--  │                     │ station_id + log_date. Monthly Report   │
--  │                     │ इसी से days pull करके बनती है।           │
--  ├─────────────────────┼──────────────────────────────────────────┤
--  │ energy_meta         │ Feeder config + station info mirror      │
--  ├─────────────────────┼──────────────────────────────────────────┤
--  │ supply_days         │ Supply Position (Trip/S-D/B-D/Roasting/  │
--  │                     │ remarks + per-feeder supply hours) —     │
--  │                     │ OCR remarks camera का data यहीं save है  │
--  ├─────────────────────┼──────────────────────────────────────────┤
--  │ tripping_records    │ Monthly Tripping Max/Min + Max Load +    │
--  │                     │ Voltage + Capacitor Bank Run Hours       │
--  │                     │ (supply_days से auto-aggregate होता है)  │
--  ├─────────────────────┼──────────────────────────────────────────┤
--  │ system_config       │ AppSavy session vault (key='appsavy_     │
--  │                     │ session'): mobileNo, password, token,    │
--  │                     │ aesKey/Iv, cookies, regToken — सारे      │
--  │                     │ 5-6 devices एक ही row sync करते हैं       │
--  ├─────────────────────┼──────────────────────────────────────────┤
--  │ bucket 'updates'    │ APK auto-updater: version.json +         │
--  │                     │ app-release.apk (Storage → uploads tab)  │
--  └─────────────────────┴──────────────────────────────────────────┘
--
--  ये कभी SQL में नहीं रहते (LOCAL-ONLY, इसलिए इनकी ज़रूरत नहीं):
--    • IndexedDB 'SubstationEnergyLog' (days/supply/tripping) —
--      device पर source of truth; cloud सिर्फ mirror है
--    • Gemini/MiMo OCR API keys — localStorage (per device)
--    • appsavy_pending_restorations — local reminder list
--
--  Written 05-Sep-2026. App build: master (post Tier-2.9).
-- ================================================================


-- ================================================================
--  1. ENERGY DAYS — Daily Energy register mirror
--  (src/lib/sync.js: DAYS_TABLE, upsert on station_id+log_date)
-- ================================================================

create table if not exists public.energy_days (
  station_id  text        not null,
  log_date    text        not null,          -- DD-MM-YYYY (matches the app exactly)
  payload     jsonb       not null,          -- full day record {rows, savedAt, ...}
  updated_at  timestamptz not null default now(),
  primary key (station_id, log_date)
);

comment on table public.energy_days is
  'Daily Energy register — one row per station per day. Keyed DD-MM-YYYY like the app.';

alter table public.energy_days enable row level security;

-- Single-substation, device-only app: the publishable key needs full
-- access. (Tighten later with Supabase Auth + user-scoped policies.)
drop policy if exists energy_days_all on public.energy_days;
create policy energy_days_all on public.energy_days
  for all to anon, authenticated using (true) with check (true);

create index if not exists energy_days_updated_idx on public.energy_days (updated_at desc);
create index if not exists energy_days_date_idx    on public.energy_days (log_date);


-- ================================================================
--  2. ENERGY META — feeder/station configuration mirror
--  (src/lib/sync.js: META_TABLE, single row per station)
-- ================================================================

create table if not exists public.energy_meta (
  station_id  text        primary key,
  feeders     jsonb,                         -- feeder config snapshot
  station     jsonb,                         -- station name/info
  updated_at  timestamptz not null default now()
);

comment on table public.energy_meta is 'Feeder + station configuration mirror (single row).';

alter table public.energy_meta enable row level security;

drop policy if exists energy_meta_all on public.energy_meta;
create policy energy_meta_all on public.energy_meta
  for all to anon, authenticated using (true) with check (true);


-- ================================================================
--  3. SUPPLY DAYS — Supply Position daily records
--  (src/lib/supplyDb.js: SUPPLY_TABLE, upsert on station_id+log_date)
--  Trip / S-D / B-D / Roasting / per-feeder supply hours / cap-bank
--  events — remarks camera का पूरा day-record यहीं जाता है।
-- ================================================================

create table if not exists public.supply_days (
  station_id  text        not null,
  log_date    text        not null,           -- DD-MM-YYYY
  payload     jsonb       not null,           -- {date, feeders, savedAt, ...}
  updated_at  timestamptz not null default now(),
  primary key (station_id, log_date)
);

comment on table public.supply_days is
  'Supply Position daily records — trips, S-D, B-D, roasting, supply hours, cap-bank events.';

alter table public.supply_days enable row level security;

drop policy if exists supply_days_all on public.supply_days;
create policy supply_days_all on public.supply_days
  for all to anon, authenticated using (true) with check (true);

create index if not exists supply_days_updated_idx on public.supply_days (updated_at desc);
create index if not exists supply_days_date_idx    on public.supply_days (log_date);


-- ================================================================
--  4. TRIPPING RECORDS — Monthly Tripping Max/Min + Max Load +
--     Voltage + Capacitor Bank Run Hours
--  (src/lib/tripping.js: TRIPPING_TABLE, upsert on station_id+month_key)
--  supply_days से monthly aggregation का result यहीं store होता है
--  (Trip Max/Min + cap-bank running hours इसी table से आते हैं)।
-- ================================================================

create table if not exists public.tripping_records (
  station_id      text        not null,
  month_key       text        not null,           -- "MM-YYYY" e.g. "09-2026"
  record_date     text,                           -- "01/09/2026"
  tripping        jsonb       not null,            -- { "gola": {oc, ef, ocef}, ... }
  max_load        jsonb       not null,            -- { "gola": {load, date, time}, ... }
  voltage         jsonb       not null,            -- { "kv132_max": {value, date, time}, ... }
  capacitor_hours text,                           -- "HH:MM" (monthly total)
  -- 26-Aug-2026: daily cap-bank run hours + manual override flags
  daily_cap_hours            jsonb,               -- { "01-08-2026": "24:00", ... }
  daily_cap_hours_manual     jsonb,               -- { "01-08-2026": false, ... }
  tripping_manual            jsonb,               -- { "goyal_edibles": {oc: true, ...} }
  capacitor_run_hours_manual boolean default false,
  updated_at      timestamptz not null default now(),
  primary key (station_id, month_key)
);

comment on table public.tripping_records is
  'Monthly tripping max/min, max load, voltage and capacitor-bank run hours (aggregated from supply_days).';

-- MIGRATION (पुराने installs जो 26-Aug-2026 से पहले बने थों): missing
-- columns जोड़ो। Fresh install पर यह no-op है (columns पहले से हैं)।
alter table public.tripping_records
  add column if not exists daily_cap_hours            jsonb,
  add column if not exists daily_cap_hours_manual     jsonb,
  add column if not exists tripping_manual            jsonb,
  add column if not exists capacitor_run_hours_manual boolean default false;

alter table public.tripping_records enable row level security;

drop policy if exists tripping_all on public.tripping_records;
create policy tripping_all on public.tripping_records
  for all to anon, authenticated using (true) with check (true);

create index if not exists tripping_updated_idx on public.tripping_records (updated_at desc);


-- ================================================================
--  5. SYSTEM CONFIG — AppSavy session vault (+ future config keys)
--  (src/lib/appsavySessionVault.js: table system_config, key
--   'appsavy_session')
--
--  एक ही row पूरे fleet (5-6 devices) की AppSavy session रखती है:
--    mobileNo, password     — operator ने Settings में डाला (once)
--    token                  — portal session GUID (#xcode)
--    regToken               — native OTP login का long-term Reg_Token
--    aesKey, aesIv          — portal page के key/iv globals
--    iuvLogin, roleId       — page globals
--    cookies                — appsavy.com की cookies
--    nativeLoginAt          — native login timestamp
--
--  SEED SAFETY: existing row के values कभी overwrite नहीं होंगे —
--  सिर्फ missing keys (regToken, nativeLoginAt) null के साथ जुड़ते
--  हैं, ताकि पुराना captured session बचा रहे। Fresh install पर
--  full empty vault seed होता है।
-- ================================================================

create table if not exists public.system_config (
  key          text        primary key,
  payload      jsonb       not null,
  updated_at   timestamptz not null default now()
);

comment on table public.system_config is 'Key-value config store. Key appsavy_session = AppSavy session vault shared by all devices.';

alter table public.system_config enable row level security;

drop policy if exists system_config_all on public.system_config;
create policy system_config_all on public.system_config
  for all to anon, authenticated using (true) with check (true);

create index if not exists system_config_key_idx on public.system_config (key);

-- Seed the AppSavy vault row (fresh install → full empty vault).
insert into public.system_config (key, payload)
values ('appsavy_session', '{
  "mobileNo": null,
  "password": null,
  "token": null,
  "regToken": null,
  "aesKey": null,
  "aesIv": null,
  "iuvLogin": null,
  "roleId": null,
  "cookies": null,
  "nativeLoginAt": null,
  "lastUpdated": null
}'::jsonb)
on conflict (key) do update
  -- NON-DESTRUCTIVE: right-hand side of || wins, so EXISTING values are
  -- preserved and only the NEW keys (regToken, nativeLoginAt) are added
  -- as null when missing. (The old system-config.sql used the unsafe
  -- direction and could null-out a captured session on re-run.)
  set payload = '{"regToken": null, "nativeLoginAt": null}'::jsonb
                || public.system_config.payload;


-- ================================================================
--  6. STORAGE BUCKET 'updates' — APK auto-updater
--  (src/lib/updater.js reads:
--   /storage/v1/object/public/updates/version.json)
--
--  SQL से bucket बन जाएगा; इसके बाद Dashboard → Storage → updates
--  bucket में manually upload करें:
--    • version.json   (latestVersion, apkUrl, releaseNotes, force)
--      — template: supabase/version.json.example
--    • app-release.apk (नया build)
--  Upload के बाद दोनों objects पर 'public' access रखें।
-- ================================================================

insert into storage.buckets (id, name, public)
values ('updates', 'updates', true)
on conflict (id) do nothing;

-- Object-level public read (bucket-level 'public' के साथ):
-- insert into storage.objects ... की ज़रूरत नहीं — public bucket के
-- objects URL से सीधे पढ़े जा सकते हैं।


-- ================================================================
--  7. VERIFICATION — चलाने के बाद यह block Results में हर object
--     की स्थिति दिखाएगा। सब lines में 'ok' दिखे = schema तैयार।
-- ================================================================

do $$
declare
  n_tables  int;
  n_policies int;
  n_indexes int;
  bucket_ok boolean;
  vault_ok  boolean;
begin
  select count(*) into n_tables
  from information_schema.tables
  where table_schema = 'public'
    and table_name in ('energy_days','energy_meta','supply_days',
                       'tripping_records','system_config');

  select count(*) into n_policies
  from pg_policies
  where schemaname = 'public'
    and policyname in ('energy_days_all','energy_meta_all','supply_days_all',
                       'tripping_all','system_config_all');

  select count(*) into n_indexes
  from pg_indexes
  where schemaname = 'public'
    and indexname in ('energy_days_updated_idx','energy_days_date_idx',
                      'supply_days_updated_idx','supply_days_date_idx',
                      'tripping_updated_idx','system_config_key_idx');

  select exists (select 1 from storage.buckets where id = 'updates')
    into bucket_ok;

  select exists (
    select 1 from public.system_config
    where key = 'appsavy_session'
      and payload is not null
      and payload ? 'regToken'
      and payload ? 'nativeLoginAt'
  ) into vault_ok;

  raise notice '──────── MASTER SCHEMA VERIFICATION ────────';
  raise notice 'tables    : %/5  %', n_tables,
    case when n_tables = 5 then 'ok' else 'MISSING — दोबारा run करें' end;
  raise notice 'policies  : %/5  %', n_policies,
    case when n_policies = 5 then 'ok' else 'MISSING — दोबारा run करें' end;
  raise notice 'indexes   : %/6  %', n_indexes,
    case when n_indexes = 6 then 'ok' else 'MISSING — दोबारा run करें' end;
  raise notice 'bucket    : %', case when bucket_ok then 'ok (updates)' else 'MISSING — Storage देखें' end;
  raise notice 'vault row : %',
    case when vault_ok then 'ok (regToken+nativeLoginAt keys present)'
         else 'MISSING — दोबारा run करें' end;
  raise notice '──────── App को दोबारा खोलें — auto-pull हो जाएगा ────────';
end $$;


-- ================================================================
--  8. POST-RUN CHECKLIST (app side)
--  1) `.env` में `VITE_SUPABASE_URL` और `VITE_SUPABASE_KEY` सेट करें।
--     (जब तक सेट नहीं होंगे, app offline-first मोड में चलेगा।)
--  2) Daily Entry save करें → कुछ seconds बाद Supabase Table Editor
--     में energy_days में row दिखनी चाहिए।
--  3) Supply Position save → supply_days row + (अगली open पर)
--     tripping_records में month row।
--  4) Settings → AppSavy: mobile + password डालें → system_config की
--     appsavy_session row update हो जानी चाहिए।
--  5) APK update चाहिए तो: Storage → updates में version.json + apk।
-- ================================================================

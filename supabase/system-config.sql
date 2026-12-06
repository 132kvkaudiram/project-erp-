-- ============================================================
--  APPSAVY TIER-2.3 — Session Vault (semi-auto login version)
--  Run once in the Supabase SQL Editor (after schema.sql).
--
--  Stores BOTH:
--    • Login credentials (mobileNo + password) — entered once
--      in Settings; used to PRE-FILL the AppSavy login form
--      (the captcha itself is always typed by the operator)
--    • Captured live session — read automatically from the
--      logged-in form page by the InAppBrowser:
--        token   → #xcode hidden input (session GUID)
--        aesKey  → page `key` global (portal AES key)
--        aesIv   → page `iv` global
--        iuvLogin→ page IUVLOGIN global
--        roleId  → page ROLE_ID global
--        cookies → HttpOnly + visible cookies of appsavy.com
--
--  Flow:
--    1. Operator enters mobile + password in Settings (one-time)
--    2. App opens AppSavy login page (InAppBrowser)
--    3. App pre-fills mobile + password; operator types ONLY
--       the captcha and taps LOGIN
--    4. Dashboard loads → token/key/iv/cookies captured
--    5. Browser closes automatically
--    6. All 5-6 devices sync via Supabase
--    7. Session expired? → repeat step 2-5 (rare)
-- ============================================================

create table if not exists public.system_config (
  key          text        primary key,
  payload      jsonb       not null,
  updated_at   timestamptz not null default now()
);

alter table public.system_config enable row level security;

drop policy if exists system_config_all on public.system_config;
create policy system_config_all on public.system_config
  for all to anon, authenticated using (true) with check (true);

insert into public.system_config (key, payload)
values ('appsavy_session', '{
  "mobileNo": null,
  "password": null,
  "token": null,
  "aesKey": null,
  "aesIv": null,
  "iuvLogin": null,
  "roleId": null,
  "cookies": null,
  "lastUpdated": null
}'::jsonb)
on conflict (key) do update
  set payload = public.system_config.payload
    || '{"aesKey": null, "aesIv": null, "iuvLogin": null, "roleId": null}'::jsonb;

create index if not exists system_config_key_idx on public.system_config (key);

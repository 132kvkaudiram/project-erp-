/* ============================================================
   OPTIONAL CLOUD BACKUP (Supabase)
   ------------------------------------------------------------
   The app is fully functional with zero network. Supabase is a
   pure convenience layer: it mirrors saved days so the log can
   be restored on a new phone or opened on a second device.

   Run supabase/schema.sql once in the Supabase SQL editor to
   create the tables. Until then every call degrades silently.
   ============================================================ */

import { createClient } from '@supabase/supabase-js';

// Configure Supabase credentials via `.env` (`VITE_SUPABASE_URL` and
// `VITE_SUPABASE_KEY` / `VITE_SUPABASE_ANON_KEY`). When omitted, cloud sync
// stays disabled and the app works offline-first without errors.
const MOCK_INSTALLED = (typeof globalThis !== 'undefined' &&
  globalThis.__SUPABASE_TEST_MOCK__ === true);
const ENV_URL = (import.meta.env?.VITE_SUPABASE_URL || '').trim();
const ENV_KEY = (import.meta.env?.VITE_SUPABASE_KEY || import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
const URL = ENV_URL || (MOCK_INSTALLED ? 'https://mock.supabase.local' : '');
const KEY = ENV_KEY || (MOCK_INSTALLED ? 'mock-publishable-key' : '');

/* ★ TIER42 (14-Sep-2026, live-verified data-poisoning incident):
   Node test-runs (scripts/test_*.mjs — otp/captcha/native login suites)
   import this module directly, and any upsertSession() inside them was
   writing FIXTURE sessions (token 56d174e2-…, cookies "A=1; B=2",
   xcode-abc-999, …) into the PRODUCTION system_config vault —
   poisoning every real device's AppSavy push (server rejects the
   fake session; TIER40 code then showed a false "push successful").
   Guard: when the Node ENTRY script looks like a test run, the client
   stays null → all vault/cloud writes fall to the localStorage mock
   every test file already provides.
   EXCEPTION — cloud-behavior suites (audit-5 pattern) install a
   PostgREST fetch-mock BEFORE dynamic-importing src modules and set
   `globalThis.__SUPABASE_TEST_MOCK__ = true`; they keep a real client
   instance (offline — its requests route through their mock).
   (Note: detecting "native fetch" via [native code] does NOT work —
   Node's global fetch is an undici JS wrapper.)
   Browser/APK runtime: process.argv undefined → live client, zero
   behavior change. */
const IS_NODE_TEST_RUN = (typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.length > 1 &&
  /(^|[\\/])(test[-_]|.*_test)[^\\/]*\.mjs$/i.test(String(process.argv[1] || '')));
const TEST_RUN_ISOLATION = IS_NODE_TEST_RUN && !MOCK_INSTALLED;

export const CLOUD_ENABLED = !!(URL && KEY);

export const supabase = (CLOUD_ENABLED && !TEST_RUN_ISOLATION)
  ? createClient(URL, KEY, { auth: { persistSession: false } })
  : null;

/** Every device writes under one station id so the whole S/S shares a log. */
export const STATION_ID = 'kaudiram-132kv';

export const DAYS_TABLE = 'energy_days';
export const META_TABLE = 'energy_meta';

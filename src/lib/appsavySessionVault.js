/* ============================================================
   APPSAVY SESSION VAULT (Tier-2.3 — Captured-Session Version)
   ------------------------------------------------------------
   Stores in Supabase (one row, shared by all 5-6 devices):
     • mobileNo + password (operator enters once in Settings)
     • Captured live session — read from a logged-in AppSavy
       form page by appsavyAutoLogin.js:
         token   — the #xcode hidden input (session GUID)
         aesKey  — the page's `key` global (CryptoJS WordArray
                   serialized back to its UTF-8 secret)
         aesIv   — the page's `iv` global (same treatment)
         iuvLogin— the page's IUVLOGIN global
         roleId  — the page's ROLE_ID global
         cookies — HttpOnly + visible cookies of appsavy.com

   appsavyPush.js uses the CAPTURED key/iv to encrypt request
   headers exactly like the portal's CommunicationManager does,
   and transmits the captured cookies with every API POST.
   ============================================================ */

import { supabase } from './supabase.js';

const VAULT_KEY = 'appsavy_session';
const CACHE_TTL_MS = 60_000;

let cache = null;
let inflight = null;

async function readLocalFallback() {
  try {
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
      const { Preferences } = await import('@capacitor/preferences');
      const { value } = await Preferences.get({ key: VAULT_KEY });
      return value ? JSON.parse(value) : null;
    }
  } catch { /* fall through */ }
  try {
    const raw = localStorage.getItem(VAULT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

async function writeLocalFallback(payload) {
  try {
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key: VAULT_KEY, value: JSON.stringify(payload) });
      return;
    }
  } catch { /* fall through */ }
  try { localStorage.setItem(VAULT_KEY, JSON.stringify(payload)); } catch { /* quota */ }
}

function emptyVault() {
  return {
    mobileNo: null, password: null,
    token: null, aesKey: null, aesIv: null,
    iuvLogin: null, roleId: null, cookies: null,
    regToken: null, nativeLoginAt: null,
    lastUpdated: null,
  };
}

export async function syncSessionFromVault() {
  if (cache && (Date.now() - cache.fetchedAt) < CACHE_TTL_MS) {
    return cache.data;
  }
  if (inflight) return inflight;

  inflight = (async () => {
    if (!supabase) {
      const local = await readLocalFallback();
      cache = { data: local || emptyVault(), fetchedAt: Date.now() };
      return cache.data;
    }
    try {
      const { data, error } = await supabase
        .from('system_config')
        .select('payload')
        .eq('key', VAULT_KEY)
        .maybeSingle();
      if (error) throw error;
      const payload = data?.payload || emptyVault();
      cache = { data: payload, fetchedAt: Date.now() };
      await writeLocalFallback(payload);
      return payload;
    } catch (e) {
      console.warn('[appsavyVault] fetch failed — local fallback:', e?.message || e);
      const local = await readLocalFallback();
      cache = { data: local || emptyVault(), fetchedAt: Date.now() };
      return cache.data;
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export async function upsertSession(patch) {
  if (!patch || typeof patch !== 'object') {
    throw new Error('upsertSession: patch must be an object');
  }
  let current = cache?.data || emptyVault();
  if (supabase) {
    try {
      const { data, error } = await supabase
        .from('system_config')
        .select('payload')
        .eq('key', VAULT_KEY)
        .maybeSingle();
      if (error) throw error;
      if (data?.payload) current = data.payload;
    } catch (e) {
      console.warn('[appsavyVault] pre-write fetch failed:', e?.message || e);
      const local = await readLocalFallback();
      if (local) current = local;
    }
  } else {
    const local = await readLocalFallback();
    if (local) current = local;
  }

  const next = { ...emptyVault(), ...current };
  for (const k of ['mobileNo', 'password', 'token', 'aesKey', 'aesIv',
                   'iuvLogin', 'roleId', 'cookies', 'regToken', 'nativeLoginAt']) {
    if (patch[k] !== undefined) next[k] = patch[k];
  }
  next.lastUpdated = new Date().toISOString();

  if (supabase) {
    const { error } = await supabase
      .from('system_config')
      .upsert({ key: VAULT_KEY, payload: next, updated_at: new Date().toISOString() },
              { onConflict: 'key' });
    if (error) console.warn('[appsavyVault] upsert failed:', error.message);
  }
  await writeLocalFallback(next);
  cache = { data: next, fetchedAt: Date.now() };
  return next;
}

/**
 * Check if the session is ready for an authenticated push.
 * Requires the captured token + cookies (aesKey falls back to the
 * native-app key when the page didn't expose one).
 */
export async function ensureSessionReady() {
  const session = await syncSessionFromVault();
  if (session?.token && session?.cookies) {
    return { state: 'ready', session };
  }
  return { state: 'login', session };
}

/**
 * Check if semi-auto login is possible (mobile + password stored).
 */
export async function canAutoLogin() {
  const session = await syncSessionFromVault();
  return !!(session?.mobileNo && session?.password);
}

/** Test-only helpers */
export async function _clearLocalForTests() {
  cache = null;
  inflight = null;
  try {
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.remove({ key: VAULT_KEY });
    }
  } catch { /* fall through */ }
  try { localStorage.removeItem(VAULT_KEY); } catch { /* nothing */ }
}

export function _setCacheForTests(payload) {
  cache = payload ? { data: payload, fetchedAt: Date.now() } : null;
}

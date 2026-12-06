/* ─────────────────────────────────────────────────────────────
   APPSAVY NATIVE LOGIN — Tier-2.5 (LIVE-VERIFIED 2026-09-04)
   ─────────────────────────────────────────────────────────────

   THE VERIFIED NATIVE FLOW (exactly what the AppSavy APK does,
   decoded from classes2.dex and verified live end-to-end):

   1. OTP SMS dispatch — the proven portal RSA route
      (reuse appsavyOtpLogin.sendOtp — UppclLogin.js replica).
   2. ValidateOTPA {MOBILENO, OTP, IMEINO, PROJECT_ID:"0",
      IDENTIFIER_HASHCODE} → STATUS=0 "OTP Verified"
      = ONE-TIME device registration (binds mobile+IMEI).
   3. CHECK_APPASAVYLOGINREGISTRATIONA {APPSAVYLOGIN, MOBILENO,
      PASSWORD=AES(pw), IMEINO, BUILDID} → STATUS=4
      "Login successful" + <TOKEN> = Reg_Token (MONTHS-long).
      NO captcha, NO browser, NO web session needed.

   ★★ THE HEADER RULE (root cause of EVERY past
      "Error in authentication") ★★
   The /api/AppSavyServices bridge's auth filter expects ALL of
   these as AES-128-CBC (key=iv="8080808080808080") base64:
     formId, appsavylogin, token, sourcetype,
     DEVICETYPE ("Android"), BUILDID ("com.mobi.dds_iuv")
   plus a PLAIN "version: 1" header. Sending DEVICETYPE/BUILDID
   as plain text (what every earlier attempt did) fails the
   filter's decryption → "Error in authentication". Live-verified
   today: plain → error; encrypted → STATUS=4 Login successful.

   Device identity (zs4.c replica): random 12-digit number,
   obfuscated with AES-256-CBC(key=SHA-256("I AM UNBREAKABLE"),
   iv=16 zero bytes) → base64 = the IMEINO value. Persisted
   forever per device (Preferences/localStorage) — this is what
   makes the server's device registration stick.

   Verified business calls with the Reg_Token (sourcetype=MOBILE):
     GetProjectsA    {APPVERSION:50(int), MOBILENO,
                      USERIDENTIFIER=imeino, SOURCE:"Android",
                      APPID:"com.mobi.dds_iuv"}
     GetProjectDetailsA {PROJECTID, APPVERSION:50, MOBILENO,
                      UNIQEID=imeino, SOURCE:"ANDROID",
                      USERCATEGORY:"U", APPID}
   Web-only methods (GetFormsMenu/UploadSurveyDataNewA) still
   need the web xcode session — kept in appsavyOtpLogin.js.
   ============================================================ */

import { upsertSession } from './appsavySessionVault.js';
import { sendOtp, normalizeMobile } from './appsavyOtpLogin.js';
// ★ TIER38: shared transport ladder — CapacitorHttp (@capacitor/core,
// हर Cap-6 APK में built-in) → community plugin → fetch।
import { appsavyRequest } from './appsavyHttp.js';

// ── Constants (dex-verified) ─────────────────────────────────
export const APPSAVY_API_BASE   = 'https://1912.uppcl.org/api/AppsavyServices'; /* ★ T79: new domain + casing */
export const NATIVE_BUILD_ID    = 'com.mobi.dds_iuv';
export const NATIVE_UA =
  'Mozilla/5.0 (Linux; Android 11) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/120.0.0.0 Mobile Safari/537.36';
const IDENTITY_KEY = 'appsavy_device_identity';
const NATIVE_STATE_KEY = 'appsavy_native_session';

// ── Test hooks ───────────────────────────────────────────────
let _http = null;
let _store = null;
export function _setHttpForTests(mock)   { _http = mock; }
export function _resetHttpForTests()     { _http = null; }
export function _setStoreForTests(mock)  { _store = mock; }
export function _resetStoreForTests()    { _store = null; }

// ── Local storage abstraction (Preferences → localStorage) ──
async function storeGet(key) {
  if (_store) return _store.get(key);
  if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
    const { Preferences } = await import('@capacitor/preferences');
    const { value } = await Preferences.get({ key });
    return value ? JSON.parse(value) : null;
  }
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}

async function storeSet(key, value) {
  if (_store) return _store.set(key, value);
  if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
    const { Preferences } = await import('@capacitor/preferences');
    await Preferences.set({ key, value: JSON.stringify(value) });
    return;
  }
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* quota */ }
}

// ── HTTP transport (TIER38 shared ladder) ─────────────────
async function httpRequest(method, url, { headers = {}, body, timeoutMs = 45000 } = {}) {
  if (_http) return _http(method, url, { headers, body, timeoutMs });
  const bodyStr = body ?? null;
  return appsavyRequest(method, url, {
    headers,
    body: bodyStr !== null && bodyStr !== undefined && typeof bodyStr !== 'string'
      ? JSON.stringify(bodyStr) : bodyStr,
    timeoutMs,
  });
}

// ── v.b replica: AES-128-CBC(key=iv="8080808080808080") ─────
// WebCrypto AES-CBC applies PKCS#7 padding automatically —
// byte-identical to the APK's javax.crypto "AES/CBC/PKCS5PADDING".
export async function aes128(plain) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto unavailable (needs secure context)');
  const keyBytes = new TextEncoder().encode('8080808080808080');
  const key = await subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['encrypt']);
  const enc = await subtle.encrypt(
    { name: 'AES-CBC', iv: keyBytes }, key, new TextEncoder().encode(String(plain)));
  const arr = new Uint8Array(enc);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

// ── u.e replica: "I AM UNBREAKABLE" device-id obfuscation ───
// AES-256-CBC(key=SHA-256(passphrase), iv=16 zero bytes, PKCS7) → b64
async function imeiObfuscate(raw) {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto unavailable (needs secure context)');
  const keyBytes = new Uint8Array(await subtle.digest('SHA-256', new TextEncoder().encode('I AM UNBREAKABLE')));
  const key = await subtle.importKey('raw', keyBytes, { name: 'AES-CBC' }, false, ['encrypt']);
  const enc = await subtle.encrypt(
    { name: 'AES-CBC', iv: new Uint8Array(16) }, key, new TextEncoder().encode(String(raw)));
  const arr = new Uint8Array(enc);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

// Java String.hashCode → IDENTIFIER_HASHCODE
export function javaHashCode(s) {
  let h = 0;
  const str = String(s);
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) - h) + str.charCodeAt(i);
    h |= 0;
  }
  return h;
}

// ── Persistent device identity (zs4.c replica) ───────────────
/**
 * Creates (once) and persists the device identity:
 *   rawImei — random 12-digit (first digit 1-9)
 *   imeino  — obfuscated rawImei ("I AM UNBREAKABLE" pass)
 *   identifierHashcode — Java hashCode of rawImei
 */
export async function getDeviceIdentity() {
  const existing = await storeGet(IDENTITY_KEY);
  if (existing?.rawImei && existing.imeino) return existing;
  let raw = String(Math.floor(Math.random() * 9) + 1);
  for (let i = 0; i < 11; i++) raw += String(Math.floor(Math.random() * 10));
  const identity = {
    rawImei: raw,
    imeino: await imeiObfuscate(raw),
    identifierHashcode: javaHashCode(raw),
    buildid: NATIVE_BUILD_ID,
    createdAt: new Date().toISOString(),
    note: 'zs4.c replica — persisted per device',
  };
  await storeSet(IDENTITY_KEY, identity);
  return identity;
}

// ── ★ THE FIXED native headers (zl3.j / qc.w replica) ────────
export async function buildNativeHeaders({ login = '', token = '', formId = '' } = {}) {
  const [encFormId, encLogin, encToken, encSource, encDeviceType, encBuildId] =
    await Promise.all([
      aes128(formId),
      aes128(login),
      aes128(token),
      aes128('MOBILE'),
      aes128('Android'),
      aes128(NATIVE_BUILD_ID),
    ]);
  return {
    'Content-Type': 'application/json',
    Accept: 'application/json, text/plain, */*',
    'User-Agent': NATIVE_UA,
    formId: encFormId,
    appsavylogin: encLogin,
    token: encToken,
    sourcetype: encSource,
    DEVICETYPE: encDeviceType,     // ★ AES-encrypted — plain text = "Error in authentication"
    BUILDID: encBuildId,           // ★ AES-encrypted
    version: '1',                  // ★ plain
  };
}

// ── XML response helpers ─────────────────────────────────────
function xmlTag(xml, tag) {
  const m = String(xml || '').match(new RegExp(`<${tag}>(.*?)</${tag}>`, 'i'));
  return m ? m[1] : '';
}
export function parseNativeResponse(xml) {
  const text = String(xml || '');
  return {
    status: xmlTag(text, 'STATUS'),
    message: xmlTag(text, 'MESSAGE') || xmlTag(text, 'RESULTMESSAGE'),
    token: xmlTag(text, 'TOKEN'),
    count: xmlTag(text, 'COUNT'),
    raw: text,
  };
}

// ── PUBLIC: dispatch OTP (re-export for one-stop import) ─────
export { sendOtp, normalizeMobile };

// ── PUBLIC: ValidateOTPA — one-time device registration ──────
/**
 * @returns {Promise<{ok: boolean, message: string, registered: boolean}>}
 */
export async function nativeValidateOtp(mobileInput, otp) {
  const mobile = normalizeMobile(mobileInput);
  if (!mobile) return { ok: false, message: 'Mobile नंबर 10 अंकों का होना चाहिए', registered: false };
  if (!/^\d{4,8}$/.test(String(otp ?? ''))) {
    return { ok: false, message: 'OTP 4-8 अंकों का होता है', registered: false };
  }
  const identity = await getDeviceIdentity();
  const headers = await buildNativeHeaders({ login: mobile });
  const body = {
    MOBILENO: mobile,
    OTP: String(otp),
    IMEINO: identity.imeino,
    PROJECT_ID: '0',            // server model binds String
    IDENTIFIER_HASHCODE: String(identity.identifierHashcode),
  };
  const r = await httpRequest('POST', `${APPSAVY_API_BASE}/ValidateOTPA`, { headers, body });
  if (r.status !== 200) {
    return { ok: false, message: `Server ने HTTP ${r.status} दिया — दोबारा कोशिश करें`, registered: false };
  }
  const parsed = parseNativeResponse(r.text);
  // STATUS=0 = "OTP Verified" (dex Z0 handler — success is 0 here!)
  if (parsed.status === '0') {
    return { ok: true, message: '✓ OTP verified — device registered', registered: true };
  }
  return {
    ok: false,
    message: parsed.message || 'OTP गलत या expire — नई OTP भेजें',
    registered: false,
  };
}

// ── PUBLIC: credential login → Reg_Token (MONTHS-long) ───────
/**
 * @param {string} mobileInput — username/mobile (APPSAVYLOGIN)
 * @param {string} password    — plain password (AES'd inside)
 * @param {object} [opts] { save = true }
 * @returns {Promise<{ok: boolean, message: string, regToken?: string,
 *                    status?: string, count?: string}>}
 */
export async function nativeLogin(mobileInput, password, { save = true } = {}) {
  const mobile = normalizeMobile(mobileInput);
  if (!mobile) return { ok: false, message: 'Mobile नंबर 10 अंकों का होना चाहिए' };
  if (!password || password.length < 8) {
    return { ok: false, message: 'Password कम से कम 8 characters का होना चाहिए' };
  }
  const identity = await getDeviceIdentity();
  const headers = await buildNativeHeaders({ login: mobile });
  const body = {
    APPSAVYLOGIN: mobile,          // username = mobile (login id)
    MOBILENO: mobile,
    PASSWORD: await aes128(password),
    IMEINO: identity.imeino,
    BUILDID: NATIVE_BUILD_ID,
  };
  const r = await httpRequest(
    'POST', `${APPSAVY_API_BASE}/CHECK_APPASAVYLOGINREGISTRATIONA`, { headers, body });
  if (r.status !== 200) {
    return { ok: false, message: `Server ने HTTP ${r.status} दिया — दोबारा कोशिश करें` };
  }
  const parsed = parseNativeResponse(r.text);
  // ★ STATUS=4 = "Login successful" (dex Q0 handler) + TOKEN = Reg_Token
  if (parsed.status === '4' && parsed.token) {
    const session = {
      mobileNo: mobile,
      regToken: parsed.token,
      nativeLoginAt: new Date().toISOString(),
      deviceRawImei: identity.rawImei,
    };
    if (save) {
      await storeSet(NATIVE_STATE_KEY, session);
      // share across devices via the vault (password kept for silent re-login)
      await upsertSession({ mobileNo: mobile, password, regToken: parsed.token });
    }
    return {
      ok: true,
      message: '✓ Login successful — Reg_Token (months-long) मिल गया',
      regToken: parsed.token,
      status: parsed.status,
      count: parsed.count,
      session,
    };
  }
  if (/Error in authentication/i.test(parsed.message)) {
    return {
      ok: false,
      message: 'Server ने login reject किया — password check करें (captcha नहीं चाहिए)',
      status: parsed.status,
    };
  }
  return { ok: false, message: parsed.message || 'Login नहीं हुआ — दोबारा कोशिश करें', status: parsed.status };
}

// ── PUBLIC: silent re-login (stored credentials → fresh token) ──
/** Re-runs nativeLogin with the vault's saved password — no OTP. */
export async function nativeSilentReLogin() {
  const state = await storeGet(NATIVE_STATE_KEY);
  if (!state?.mobileNo) return { ok: false, message: 'पहले एक बार login करें' };
  const { syncSessionFromVault } = await import('./appsavySessionVault.js');
  const vault = await syncSessionFromVault();
  const password = vault?.password;
  if (!password) return { ok: false, message: 'Saved password नहीं मिला — दोबारा login करें' };
  return nativeLogin(state.mobileNo, password, { save: true });
}

// ── PUBLIC: get stored native session ────────────────────────
export async function getNativeSession() {
  return storeGet(NATIVE_STATE_KEY);
}

// ── PUBLIC: GetProjectsA — silent-login / connectivity check ─
/** Live-verified read call that works with the Reg_Token. */
export async function nativeGetProjects() {
  const state = await storeGet(NATIVE_STATE_KEY);
  const mobile = state?.mobileNo || '';
  const token = state?.regToken || '';
  if (!mobile || !token) return { ok: false, message: 'पहले login करें (Reg_Token नहीं है)' };
  const identity = await getDeviceIdentity();
  const headers = await buildNativeHeaders({ login: mobile, token });
  const body = {
    APPVERSION: 50, // int (dex: Integer.valueOf(50))
    MOBILENO: mobile,
    USERIDENTIFIER: identity.imeino,
    SOURCE: 'Android',
    APPID: NATIVE_BUILD_ID,
  };
  const r = await httpRequest('POST', `${APPSAVY_API_BASE}/GetProjectsA`, { headers, body });
  if (r.status !== 200) {
    return { ok: false, message: `HTTP ${r.status} — token expire हो सकता है, re-login करें` };
  }
  if (/Error in authentication|Unauthorized/i.test(r.text)) {
    return { ok: false, message: 'Token invalid — re-login करें' };
  }
  const projects = [...r.text.matchAll(/<PROJECTID>(\d+)<\/PROJECTID>/g)].map((m) => m[1]);
  return {
    ok: true,
    message: projects.length
      ? `✓ Business API चल रही है (${projects.length} project${projects.length > 1 ? 's' : ''}: ${projects.join(', ')})`
      : '✓ Server ने जवाब दिया',
    projects,
  };
}

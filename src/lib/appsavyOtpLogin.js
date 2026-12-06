/* ─────────────────────────────────────────────────────────────
   APPSAVY OTP LOGIN — Tier-2.4 (LIVE-VERIFIED 2026-09-04)
   ─────────────────────────────────────────────────────────────

   WHY THIS MODULE EXISTS
   The portal's password login needs a CAPTCHA every time, and the
   native CHECK_MOBILEREGISTRATIONA route never dispatches an SMS
   (STATUS=6 ≠ OTP sent), GET_OTPA is 401 session-gated, and
   GetOtpForPWD is a forgot-password false-positive. The ONLY
   captcha-free, password-free, SMS-proven route is the portal's
   mobile-login tab (UppclLogin.js) — decoded and live-verified:

   ── SEND (UppclLogin.js fnOnSendOtpForMobile) ──
   1. GET  {PORTAL}/auth/challenge → {publicKey(SPKI b64), nonce, timestamp}
   2. payload = `${mobile}|com.mobi.UPPCLConsumer|${nonce}|${timestamp}`
      ★ mobile = 10-digit LOCAL format, NO +91 — the OTP is stored
        against the LOCAL number; sending +91 causes the later
        "Information Mismatch" on verify (live-verified twice).
   3. RSA-OAEP + SHA-256 → base64  (authcrypto.js replica)
   4. POST {PORTAL}/UserAccounts/SendOTPForMobile
      body: form-urlencoded { encryptedPayload }
      → {"Status":"1","DtTemp":"True"} = SMS dispatched

   ── VERIFY (UppclLogin.js fnValidateOTPForMobile) ──
   1. Fresh challenge
   2. payload = `${mobile}|${otp}|${nonce}|${timestamp}` (RSA as above)
   3. POST {PORTAL}/UserAccounts/ValidateOTPForMobileLogin
      body: form-urlencoded { encryptedPayload }
      → JSON {"Status":"1","Action":…,"FormsID":13905,"FormFormats":"N"}
      + Set-Cookie (session) → no captcha anywhere in this flow
   4. GET {PORTAL}/UI/Form?FormId={FormsID} with the session cookie
      → logged-in page HTML → parse xcode / IUVLOGIN / ROLE_ID /
        PROJECT_ID / COMPANY_ID (+ key/iv when present)
   5. upsertSession(...) → vault → 🚀 push ready

   Session lifetime ≈ 30 min (portal xcode rule) — when it lapses,
   the operator just taps "Send OTP" again and re-verifies in ~10 s.
   ============================================================ */

import { upsertSession } from './appsavySessionVault.js';
// ★ TIER38: shared transport ladder — CapacitorHttp (@capacitor/core,
// हर Cap-6 APK में built-in) → community plugin → fetch। यही
// APK में "Failed to fetch" (CORS) की जड़ का इलाज है।
import { appsavyRequest } from './appsavyHttp.js';

// ── Constants ────────────────────────────────────────────────
export const APPSAVY_PORTAL      = 'https://1912.uppcl.org';
export const OTP_BUILD_ID        = 'com.mobi.UPPCLConsumer'; // portal hardcodes the CONSUMER buildId
export const OTP_ENDPOINT_SEND   = 'SendOTPForMobile';
export const OTP_ENDPOINT_VERIFY = 'ValidateOTPForMobileLogin';

/* ★ LIVE LESSON (04-Sep-2026, A/B-verified on the portal): /UI/Form pages
   are UA-sensitive — a DESKTOP UA gets the form page (200), a MOBILE UA
   gets 302 → /UserAccounts/Logout. CapacitorHttp would send Android's
   mobile UA, so EVERY portal page fetch must override it with this. */
export const PORTAL_DESKTOP_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

// ── Test hooks ───────────────────────────────────────────────
let _http = null;
let _rsa = null;
export function _setHttpForTests(mock) { _http = mock; }
export function _resetHttpForTests()   { _http = null; }
export function _setRsaForTests(mock)  { _rsa = mock; }
export function _resetRsaForTests()    { _rsa = null; }

// ── Mobile normalization (THE critical fix) ──────────────────
/**
 * The server stores the OTP against the 10-digit LOCAL mobile.
 * "+91 94530 43689", "919453043689", "09453043689" must all
 * normalize to "9453043689" before ANY request is fired.
 * @returns {string} 10-digit local number ('' when invalid)
 */
export function normalizeMobile(input) {
  let m = String(input ?? '').replace(/\D/g, '');
  if (m.length === 12 && m.startsWith('91')) m = m.slice(2);   // 91XXXXXXXXXX
  if (m.length === 11 && m.startsWith('0')) m = m.slice(1);    // 0XXXXXXXXXX
  return /^\d{10}$/.test(m) ? m : '';
}

// ── HTTP transport (TIER38 shared ladder) ─────────────────
/* Per-module test hook पहले (पुराने suites वैसे ही चलते रहें),
   फिर साझा ladder — native पर CapacitorHttp, web/Node पर fetch। */
async function httpRequest(method, url, { headers = {}, body, timeoutMs = 45000 } = {}) {
  if (_http) return _http(method, url, { headers, body, timeoutMs });
  const bodyStr = body ?? null;
  return appsavyRequest(method, url, {
    headers,
    body: bodyStr !== null && typeof bodyStr !== 'string' ? String(bodyStr) : bodyStr,
    timeoutMs,
  });
}

// ── RSA-OAEP + SHA-256 (authcrypto.js exact replica) ─────────
async function rsaOaepSha256(publicKeyB64, plaintext) {
  if (_rsa) return _rsa(publicKeyB64, plaintext); // test hook
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error('WebCrypto unavailable (needs secure context)');
  const bin = atob(publicKeyB64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const key = await subtle.importKey(
    'spki', bytes, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const enc = await subtle.encrypt({ name: 'RSA-OAEP' }, key,
    new TextEncoder().encode(plaintext));
  const arr = new Uint8Array(enc);
  let s = '';
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s);
}

// ── AuthCrypto.encryptPayload replica ────────────────────────
async function getChallenge() {
  const r = await httpRequest('GET', `${APPSAVY_PORTAL}/auth/challenge`, {
    headers: { Accept: 'application/json' },
  });
  if (!r.ok && r.status !== 200) throw new Error(`auth/challenge HTTP ${r.status}`);
  let j = null;
  try { j = JSON.parse(r.text); } catch { /* fallthrough */ }
  if (!j?.publicKey) throw new Error('auth/challenge: publicKey missing');
  return j;
}

async function encryptPortalPayload(payload) {
  const { publicKey, nonce, timestamp } = await getChallenge();
  return rsaOaepSha256(publicKey, `${payload}|${nonce}|${timestamp}`);
}

// ── Cookie helpers ───────────────────────────────────────────
/* ★ LIVE LESSON (04-Sep-2026, verified on the portal): the web login
   state lives in the ASP.NET session that exists from the FIRST page
   GET through send-OTP → verify. A jar built fresh at verify time is
   never marked logged-in server-side — the form page 302s to
   /UserAccounts/Logout. So this module keeps ONE jar across the
   whole flow: seedLoginPage() → sendOtp() → verifyOtp(). */
let _portalJar = new Map();

function eatSetCookies(jar, headers) {
  const raw = headers?.['set-cookie'] ?? headers?.['Set-Cookie'] ?? headers?.['SET-COOKIE'];
  if (!raw) return;
  const list = Array.isArray(raw) ? raw : String(raw).split(/,(?=[^;]+=)/);
  for (const c of list) {
    const [kv] = String(c).split(';');
    const eq = kv.indexOf('=');
    if (eq > 0) jar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim());
  }
}

const cookieString = (jar) => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join('; ');

/** Seed the portal session like a browser page-load (GET /UserAccounts/Login).
 *  Call before sendOtp — cheap (one GET), makes the whole flow session-bound. */
export async function seedLoginPage() {
  try {
    const r = await httpRequest('GET', `${APPSAVY_PORTAL}/UserAccounts/Login`, {
      headers: {
        Accept: 'text/html,*/*',
        ...(_portalJar.size ? { Cookie: cookieString(_portalJar) } : {}),
      },
    });
    eatSetCookies(_portalJar, r.headers);
  } catch { /* best-effort seed */ }
  return cookieString(_portalJar);
}

/** Test-only: reset the persistent portal jar between tests. */
export function _resetPortalJarForTests() { _portalJar = new Map(); }
/** Test-only: inspect the persistent portal jar. */
export function _portalJarForTests() { return _portalJar; }

function safeJson(text) {
  try { return JSON.parse(text); } catch { return null; }
}

// ── Session-var extraction from the logged-in page ───────────
function grab(html, patterns) {
  for (const re of patterns) {
    const m = html.match(re);
    if (m && m[1]) return m[1];
  }
  return '';
}

export function parseSessionFromHtml(html) {
  const h = String(html || '');
  return {
    xcode: grab(h, [
      /id=["']xcode["'][^>]*value=["']([^"']+)["']/i,
      /value=["']([^"']+)["'][^>]*id=["']xcode["']/i,
      /["']?xcode["']?\s*[:=]\s*["']([^"']+)["']/i,
    ]),
    iuvLogin: grab(h, [
      /IUVLOGIN\s*[:=]\s*["']([^"']+)["']/i,
      /id=["']IUVLOGIN["'][^>]*value=["']([^"']+)["']/i,
    ]),
    roleId: grab(h, [
      /ROLE_ID\s*[:=]\s*["']?(\w+)["']?/i,
      /id=["']ROLE_ID["'][^>]*value=["']([^"']+)["']/i,
    ]),
    projectId: grab(h, [/PROJECT_ID\s*[:=]\s*["']?(\w+)["']?/i]),
    companyId: grab(h, [/COMPANY_ID\s*[:=]\s*["']?(\w+)["']?/i]),
    aesKey: grab(h, [
      /var\s+key\s*=\s*["']([0-9a-fA-F]{16})["']/i,
      /\bkey\s*[:=]\s*["']([0-9a-fA-F]{16})["']/i,
    ]),
    aesIv: grab(h, [
      /var\s+iv\s*=\s*["']([0-9a-fA-F]{16})["']/i,
      /\biv\s*[:=]\s*["']([0-9a-fA-F]{16})["']/i,
    ]),
  };
}

// ── PUBLIC: send OTP SMS ─────────────────────────────────────
/**
 * @param {string} mobileInput — any format; normalized to 10-digit local
 * @returns {Promise<{ok: boolean, status: string, message: string, mobile: string}>}
 */
export async function sendOtp(mobileInput) {
  const mobile = normalizeMobile(mobileInput);
  if (!mobile) {
    return { ok: false, status: '0', message: 'Mobile नंबर 10 अंकों का होना चाहिए (देश कोड नहीं)', mobile: '' };
  }
  // ★ Seed the server session FIRST (browser parity — the OTP + login
  // candidate must be stored against a session we can verify later).
  if (!_portalJar.size) await seedLoginPage();
  const encryptedPayload = await encryptPortalPayload(`${mobile}|${OTP_BUILD_ID}`);
  const r = await httpRequest('POST', `${APPSAVY_PORTAL}/UserAccounts/${OTP_ENDPOINT_SEND}`, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json, text/plain, */*',
      ...(_portalJar.size ? { Cookie: cookieString(_portalJar) } : {}),
    },
    body: new URLSearchParams({ encryptedPayload }).toString(),
  });
  eatSetCookies(_portalJar, r.headers);
  const j = safeJson(r.text);
  const ok = String(j?.Status) === '1';
  return {
    ok,
    status: String(j?.Status ?? r.status),
    message: j?.Message || (ok ? 'OTP SMS भेज दी गई है' : 'OTP नहीं भेजी जा सकी — दोबारा कोशिश करें'),
    mobile,
  };
}

// ── PUBLIC: verify OTP → capture session → vault ─────────────
/**
 * @param {string} mobileInput
 * @param {string|number} otp — 4-8 digit code from the SMS
 * @param {object} [opts] { saveSession = true }
 * @returns {Promise<{ok: boolean, message: string, session?: object}>}
 */
export async function verifyOtp(mobileInput, otp, { saveSession = true } = {}) {
  const mobile = normalizeMobile(mobileInput);
  if (!mobile) return { ok: false, message: 'Mobile नंबर 10 अंकों का होना चाहिए' };
  if (!/^\d{4,8}$/.test(String(otp ?? ''))) {
    return { ok: false, message: 'OTP 4-8 अंकों का होता है' };
  }

  const encryptedPayload = await encryptPortalPayload(`${mobile}|${otp}`);
  const r = await httpRequest('POST', `${APPSAVY_PORTAL}/UserAccounts/${OTP_ENDPOINT_VERIFY}`, {
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json, text/plain, */*',
      // ★ Same server session that received the OTP — the login mark
      // binds to THIS session (live-verified 04-Sep-2026).
      ...(_portalJar.size ? { Cookie: cookieString(_portalJar) } : {}),
    },
    body: new URLSearchParams({ encryptedPayload }).toString(),
  });

  // Reuse the PERSISTENT jar (seeded at sendOtp) + this response's cookies
  const jar = _portalJar;
  eatSetCookies(jar, r.headers);

  let j = safeJson(r.text);
  let formsId = j?.FormsID || j?.FormId || '';

  // CapacitorHttp auto-follows redirects: the response may already
  // be the logged-in HTML page instead of the JSON body.
  if (!j && typeof r.text === 'string' && /<html/i.test(r.text)) {
    const parsed = parseSessionFromHtml(r.text);
    if (parsed.xcode) {
      const session = buildSession(mobile, parsed, cookieString(jar));
      if (saveSession) await upsertSession(session);
      return { ok: true, message: '✓ OTP login सफल — session capture हो गया', session };
    }
    return { ok: false, message: 'Login page मिला पर session vars नहीं मिले — OTP दोबारा भेजें' };
  }

  if (String(j?.Status) !== '1') {
    return {
      ok: false,
      message: j?.Message || 'OTP गलत या expire हो गया है — नई OTP भेजें',
    };
  }

  // Status=1 → fetch the logged-in landing page to harvest session vars
  if (!formsId) formsId = '13905'; // transmission dashboard (live-verified fallback)
  let pageHtml = '';
  const pageUrl = `${APPSAVY_PORTAL}/UI/Form?FormId=${formsId}`;
  try {
    const page = await httpRequest('GET', pageUrl, {
      headers: {
        Accept: 'text/html,*/*',
        // ★ DESKTOP UA — mobile UAs get 302→Logout on /UI/Form (live-verified)
        'User-Agent': PORTAL_DESKTOP_UA,
        ...(jar.size ? { Cookie: cookieString(jar) } : {}),
      },
    });
    eatSetCookies(jar, page.headers);
    pageHtml = page.text || '';
  } catch { /* page fetch optional — token may already suffice */ }

  const parsed = parseSessionFromHtml(pageHtml);
  if (!parsed.xcode) {
    return {
      ok: false,
      message: 'OTP सही था पर session (xcode) capture नहीं हुआ — दोबारा कोशिश करें',
    };
  }

  const session = buildSession(mobile, parsed, cookieString(jar));
  if (saveSession) await upsertSession(session);
  return { ok: true, message: '✓ OTP login सफल — session capture हो गया', session };
}

function buildSession(mobile, parsed, cookies) {
  return {
    mobileNo: mobile,
    token: parsed.xcode,
    iuvLogin: parsed.iuvLogin || mobile,
    roleId: parsed.roleId || null,
    ...(parsed.aesKey ? { aesKey: parsed.aesKey } : {}),
    ...(parsed.aesIv ? { aesIv: parsed.aesIv } : {}),
    ...(cookies ? { cookies } : {}),
  };
}

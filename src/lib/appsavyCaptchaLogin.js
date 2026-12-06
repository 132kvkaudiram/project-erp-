/* ─────────────────────────────────────────────────────────────
   APPSAVY CAPTCHA LOGIN — TIER38 (08-Sep-2026)
   ─────────────────────────────────────────────────────────────

   WHY THIS MODULE EXISTS
   Owner की requirement: "userID = mob no / password (vault) /
   Captcha — सिर्फ captcha भरना हो।" Portal पर operator रोज़ यही
   करता है (UserID = mobile, password, captcha टाइप)। OTP वाला flow
   SMS-delivery पर निर्भर है; InAppBrowser वाला पुराना semi-auto
   flow @capgo/inappbrowser plugin पर (जो APK में sync न होने पर
   काम करना बंद कर देता था)। यह module पूरा login APP के अंदर
   करता है — कोई browser नहीं, कोई plugin नहीं, कोई SMS नहीं।

   PROTOCOL — 100% decoded from the portal's own Login.vanilla.js
   (fetched 08-Sep-2026, one-time public GET; zero auth attempts):

   1. SEED   GET  {PORTAL}/UserAccounts/Login (desktop UA)
             → ASP.NET session cookie (jar) — captcha + challenge
             इसी session से bind होते हैं।
   2. CAPTCHA GET  {PORTAL}/UserAccounts/GenerateCaptchaForLogin
             ?timeTick={.NET ticks}   (same jar)
             → image/jpeg (~1.9 KB, live-verified)
             → app में base64 data-URL से दिखती है (operator
               को सिर्फ यही टाइप करना है)।
   3. CHALLENGE GET {PORTAL}/auth/challenge (same jar)
             → {publicKey (SPKI b64), nonce, timestamp}
   4. LOGIN  POST {PORTAL}/UserAccounts/Login
             form-urlencoded:
               encryptedPayload = RSA-OAEP+SHA-256(
                 `${username}|${password}|${captcha}|${nonce}|${timestamp}`)
               rdtype     = 'L'        (UserID tab — operator की आदत)
               captchavh  = 'true'     (captcha हमेशा visible)
             → JSON {Status, Action, FormsID, FormFormats,
                     Message, CapHideShows}
               Status=1 → follow Action/FormsID landing
               Status=2 → password बदलना ज़रूरी
               Status=3 → email verify बाकी
               else    → Message + नई captcha (auto-refresh)
   5. LANDING  GET {PORTAL}/UI/Form?FormId={FormsID} (desktop UA,
              same jar) → parseSessionFromHtml → xcode + cookies
              → upsertSession → 🚀 PUSH READY
              (fallbacks: AppLists/Projects, Login/ProjectLogin,
               और आख़िर में form 13905 — OTP flow की तरह)

   एक ही jar (module-level) पूरे राउंड में रहता है — captcha
   text server-side उसी session में जमा होता है जिससे image
   माँगी गई थी; अलग-अलग cookie होने पर captcha हमेशा fail होता।
   ============================================================ */

import { upsertSession } from './appsavySessionVault.js';
import { appsavyRequest } from './appsavyHttp.js';
import { parseSessionFromHtml, PORTAL_DESKTOP_UA, normalizeMobile } from './appsavyOtpLogin.js';

// ── Constants ────────────────────────────────────────────────
export const APPSAVY_PORTAL       = 'https://1912.uppcl.org';
export const CAPTCHA_ENDPOINT     = 'UserAccounts/GenerateCaptchaForLogin';
export const CAPTCHA_LOGIN_ACTION = 'UserAccounts/Login';
export const CAPTCHA_CHALLENGE    = 'auth/challenge';
/** .NET ticks: ms since epoch × 10000 + 621355968000000000
 *  (Login.vanilla.js fnRefreshCaptcha का exact replica)। */
export const dotNetTicks = (nowMs = Date.now()) =>
  (nowMs * 10000) + 621355968000000000;

// ── Test hooks ───────────────────────────────────────────────
let _http = null;   // (method, url, {headers, body, timeoutMs, responseType}) => resp
let _rsa = null;    // (publicKeyB64, plaintext) => b64
export function _setHttpForTests(mock)  { _http = mock; }
export function _resetHttpForTests()    { _http = null; }
export function _setRsaForTests(mock)   { _rsa = mock; }
export function _resetRsaForTests()     { _rsa = null; }
export function _resetCaptchaJarForTests() { _captchaJar = new Map(); }
export function _captchaJarForTests() { return _captchaJar; }

// ── Portal session jar (पूरे captcha round के लिए एक) ───────
let _captchaJar = new Map();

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
const jarCookies = () => (_captchaJar.size ? { Cookie: cookieString(_captchaJar) } : {});

async function transport(method, url, opts = {}) {
  if (_http) return _http(method, url, opts);
  return appsavyRequest(method, url, opts);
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

/* challenge भी उसी jar-session से जाता है — browser में
   authcrypto.js same-origin fetch करता है जिसमें cookies
   automatically जाती हैं (हमारा faithfulness इसी से match)। */
async function encryptPortalPayload(payload) {
  const r = await transport('GET', `${APPSAVY_PORTAL}/${CAPTCHA_CHALLENGE}`, {
    headers: { Accept: 'application/json', ...jarCookies() },
  });
  if (!r.ok && r.status !== 200) throw new Error(`auth/challenge HTTP ${r.status}`);
  let j = null;
  try { j = JSON.parse(r.text); } catch { /* fallthrough */ }
  if (!j?.publicKey) throw new Error('auth/challenge: publicKey missing');
  eatSetCookies(_captchaJar, r.headers);
  return rsaOaepSha256(j.publicKey, `${payload}|${j.nonce}|${j.timestamp}`);
}

// ── ArrayBuffer → base64 data-URL (captcha image display) ────
/* ★ TIER39 defensive: ladder हमेशा असली bytes देता है, पर किसी
   mock/test-hook पथ से base64 string आ जाए तो उसे भी सीधे
   data-URL बना दो — decode करके re-encode करने की ज़रूरत ही नहीं। */
export function arrayBufferToDataUrl(buf, mime = 'image/jpeg') {
  if (typeof buf === 'string' && buf) {
    const b64 = buf.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    return `data:${mime};base64,${b64}`;
  }
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  const CHUNK = 0x8000; // 32k per chunk (apply-stack safety)
  for (let i = 0; i < bytes.length; i += CHUNK) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return `data:${mime};base64,${btoa(s)}`;
}

// ── PUBLIC: seed + captcha image लाओ ─────────────────────────
/**
 * Login page seed करके (session cookie) fresh captcha image लाता है।
 * UI: image दिखाओ + 🔄 refresh दबाने पर यही फिर बुलाओ (new timeTick)।
 * @param {object} [opts] { onProgress }
 * @returns {Promise<{ok: boolean, captchaDataUrl: string, message: string}>}
 */
export async function fetchCaptcha({ onProgress } = {}) {
  const log = (m) => onProgress?.(m);
  try {
    // 1. seed — session बिना captcha कभी validate नहीं होगी
    if (!_captchaJar.size) {
      log?.('Login page खोल रहे हैं …');
      const seed = await transport('GET', `${APPSAVY_PORTAL}/UserAccounts/Login`, {
        headers: {
          Accept: 'text/html,*/*',
          // ★ DESKTOP UA — mobile UA को portal अलग treat करता है
          'User-Agent': PORTAL_DESKTOP_UA,
          ...jarCookies(),
        },
      });
      eatSetCookies(_captchaJar, seed.headers);
    }
    // 2. captcha image (same jar)
    log?.('Captcha लाई जा रही है …');
    const url = `${APPSAVY_PORTAL}/${CAPTCHA_ENDPOINT}?timeTick=${dotNetTicks()}`;
    const r = await transport('GET', url, {
      headers: {
        Accept: 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8',
        'User-Agent': PORTAL_DESKTOP_UA,
        ...jarCookies(),
      },
      responseType: 'arraybuffer',
    });
    eatSetCookies(_captchaJar, r.headers);
    if (!r.data || (r.status && r.status !== 200)) {
      return { ok: false, captchaDataUrl: '', message: `Captcha नहीं मिली (HTTP ${r.status})` };
    }
    // ★ TIER39: headers lowercase contract (native as-sent case सुरक्षित)
    const ctRaw = r.headers?.['content-type'] || r.headers?.['Content-Type'] || '';
    const mime = String(ctRaw).includes('png') ? 'image/png' : 'image/jpeg';
    const captchaDataUrl = arrayBufferToDataUrl(r.data, mime);
    if (!/^data:image\//.test(captchaDataUrl)) {
      return { ok: false, captchaDataUrl: '', message: 'Captcha image corrupt लगी — दोबारा try करें' };
    }
    return { ok: true, captchaDataUrl, message: 'Captcha तैयार — दिख रही image के अक्षर टाइप करें' };
  } catch (e) {
    return { ok: false, captchaDataUrl: '', message: `Captcha नहीं आ सकी: ${e?.message || e}` };
  }
}

// ── Landing follow + session harvest ─────────────────────────
async function captureSessionFromLanding(j, jar) {
  // fnLoginResponse के exact branches:
  let landing = '';
  if (j.Action === 'AppLists') {
    landing = `${APPSAVY_PORTAL}/AppLists/Projects`;
  } else if (j.Action === 'Login') {
    landing = `${APPSAVY_PORTAL}/Login/ProjectLogin`;
  } else if (j.FormsID && j.FormsID !== 0) {
    landing = `${APPSAVY_PORTAL}/UI/Form?FormId=${j.FormsID}`;
  }

  const candidates = [];
  if (landing) candidates.push(landing);
  // आख़िरी fallback — OTP flow का live-verified landing (13905)
  if (!candidates.some((u) => u.includes('/UI/Form'))) {
    candidates.push(`${APPSAVY_PORTAL}/UI/Form?FormId=13905`);
  }

  for (const pageUrl of candidates) {
    try {
      const page = await transport('GET', pageUrl, {
        headers: {
          Accept: 'text/html,*/*',
          // ★ DESKTOP UA — /UI/Form मोबाइल UA को 302→Logout देता है
          'User-Agent': PORTAL_DESKTOP_UA,
          ...(jar.size ? { Cookie: cookieString(jar) } : {}),
        },
      });
      eatSetCookies(jar, page.headers);
      const parsed = parseSessionFromHtml(page.text || '');
      if (parsed.xcode) return parsed;
    } catch { /* अगला candidate */ }
  }
  return null;
}

// ── PUBLIC: captcha login → session capture → vault ─────────
/**
 * @param {object} p
 * @param {string} p.username  — userID (operator का mobile no)
 * @param {string} p.password  — plain password (RSA में encrypt होता है)
 * @param {string} p.captcha   — operator ने image में जो पढ़ा
 * @param {object} [p.opts]    { saveSession = true }
 * @returns {Promise<{ok: boolean, message: string, session?: object,
 *                    wrongCaptcha?: boolean, captchaDataUrl?: string}>}
 */
export async function captchaLogin({ username, password, captcha, opts = {} }) {
  const { saveSession = true } = opts;
  const user = String(username ?? '').trim();
  const pass = String(password ?? '');
  const cap = String(captcha ?? '').trim();
  if (!user) return { ok: false, message: 'UserID (mobile no) डालें', wrongCaptcha: false };
  if (!pass) return { ok: false, message: 'Password डालें', wrongCaptcha: false };
  if (!/^[a-zA-Z0-9]{4,8}$/.test(cap)) {
    return { ok: false, message: 'Captcha में 4-8 अक्षर/अंक टाइप करें', wrongCaptcha: false };
  }
  if (!_captchaJar.size) {
    // fetchCaptcha पहले बुलाया जा चुका हो — नहीं तो seed कर दो
    const seed = await transport('GET', `${APPSAVY_PORTAL}/UserAccounts/Login`, {
      headers: { Accept: 'text/html,*/*', 'User-Agent': PORTAL_DESKTOP_UA },
    });
    eatSetCookies(_captchaJar, seed.headers);
  }

  try {
    // Login.vanilla.js fnOnLoginClick का exact payload:
    //   `${username}|${password}|${captcha}` + nonce + timestamp → RSA
    const encryptedPayload = await encryptPortalPayload(`${user}|${pass}|${cap}`);
    const r = await transport('POST', `${APPSAVY_PORTAL}/${CAPTCHA_LOGIN_ACTION}`, {
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json, text/plain, */*',
        'User-Agent': PORTAL_DESKTOP_UA,
        ...jarCookies(),
      },
      body: new URLSearchParams({
        encryptedPayload,
        rdtype: 'L',
        captchavh: 'true',
      }).toString(),
    });
    eatSetCookies(_captchaJar, r.headers);

    let j = null;
    try { j = JSON.parse(r.text); } catch { /* HTML/hmm */ }

    // JSON नहीं आया — शायद redirect/HTML landing पहुँच चुकी है
    if (!j && typeof r.text === 'string' && /<html/i.test(r.text)) {
      const parsed = parseSessionFromHtml(r.text);
      if (parsed.xcode) {
        const session = buildSession(user, pass, parsed, cookieString(_captchaJar));
        if (saveSession) await upsertSession(session);
        return { ok: true, message: '✓ Captcha login सफल — session capture हो गया', session };
      }
      return {
        ok: false, wrongCaptcha: true,
        message: 'Server का जवाब समझ नहीं आया — नई captcha लेकर दोबारा try करें',
      };
    }

    if (String(j?.Status) === '1') {
      const parsed = await captureSessionFromLanding(j, _captchaJar);
      if (!parsed) {
        return {
          ok: false, wrongCaptcha: false,
          message: 'Login सही था पर session (xcode) capture नहीं हुआ — दोबारा try करें',
        };
      }
      const session = buildSession(user, pass, parsed, cookieString(_captchaJar));
      if (saveSession) await upsertSession(session);
      return { ok: true, message: '✓ Captcha login सफल — push-session capture हो गया', session };
    }

    if (String(j?.Status) === '2') {
      return {
        ok: false, wrongCaptcha: false,
        message: 'Portal कह रहा है: password बददलना ज़रूरी (weak password policy) — portal पर बदलकर नई password से try करें',
      };
    }
    if (String(j?.Status) === '3') {
      return { ok: false, wrongCaptcha: false, message: j?.Message || 'Email verification बाकी है' };
    }

    // गलत captcha / गलत password — नई captcha auto-refresh करके दो
    const fresh = await fetchCaptcha();
    return {
      ok: false,
      wrongCaptcha: true,
      captchaDataUrl: fresh.captchaDataUrl,
      message: j?.Message || 'Login नहीं हुआ — captcha/password दोबारा जाँचें',
    };
  } catch (e) {
    return { ok: false, message: `Login त्रुटि: ${e?.message || e}`, wrongCaptcha: false };
  }
}

function buildSession(username, password, parsed, cookies) {
  const mobile = normalizeMobile(username);
  return {
    // userID ही operator का mobile है — push IUVLOGINID इसी से बनता है;
    // password भी साथ चलता है ताकि push-time lazy re-login (VerifyModal)
    // अगली बार userID+password खुद भर पाए।
    mobileNo: mobile || String(username),
    password: String(password ?? ''),
    token: parsed.xcode,
    iuvLogin: parsed.iuvLogin || String(username),
    roleId: parsed.roleId || null,
    ...(parsed.aesKey ? { aesKey: parsed.aesKey } : {}),
    ...(parsed.aesIv ? { aesIv: parsed.aesIv } : {}),
    ...(cookies ? { cookies } : {}),
  };
}

/**
 * Session के साथ username+password भी vault में रखो — push-time
 * lazy re-login (VerifyModal) इन्हीं से खुद भर लेता है।
 * (upsertSession undefined-skip merge करता है — बाक़ी keys untouched।)
 */
export async function saveCaptchaCredentials(username, password) {
  const mobile = normalizeMobile(username);
  await upsertSession({
    mobileNo: mobile || String(username),
    password: String(password ?? ''),
  });
}

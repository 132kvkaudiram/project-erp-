/* ============================================================
   APPSAVY SHARED HTTP TRANSPORT — TIER38 → TIER39 (09-Sep-2026)
   ------------------------------------------------------------
   OWNER DEVICE REPORT (07-Sep-2026, screenshot 01:41 + 06:42):
   "पूछा विफल / Failed to fetch" — हर login/push कोशिश APK में
   इसी पर गिर रही थी।

   ROOT CAUSE (TIER38 निदान):
   पुराना transport सिर्फ़ @capacitor-community/http@1.4.1 का
   Http.request उपयोग करता था। वह plugin अगर APK build में
   native sync नहीं हुआ तो उसकी WEB implementation चल जाती है —
   जो plain fetch() करती है। Capacitor WebView (origin
   https://localhost) से appsavy.com का fetch **CORS-blocked**
   है (portal कभी Access-Control-Allow-Origin नहीं भेजता) →
   "Failed to fetch"। OTP, push, restoration — सब इसी जड़ से टूटते
   थे। (यही error पुराने APK में अब भी दिखता है — TIER38+ build
   इस जड़ से मुक्त है।)

   THE FIX — transport ladder:
   1. CapacitorHttp from @capacitor/core — Bridge.java:644 —
      हर Capacitor-6 Android runtime में ALWAYS registered
      (config flag सिर्फ global fetch-interception के लिए है,
      direct request() के लिए नहीं)। किसी plugin sync की
      ज़रूरत नहीं। Native HttpURLConnection से चलता है → CORS
      लागू ही नहीं होता।
   2. @capacitor-community/http — पुराने APKs के लिए secondary
      (10s sanity-race hang-guard वही पुराना httpBridge verdict)।
   3. window.fetch — web preview / Node live-runner (वहाँ CORS
      नहीं होता या dev-proxy चलता है)।

   ★ TIER39 (09-Sep-2026) — APK-only bugs जो Node/web में कभी नहीं
   दिखते थे (यही "APK में काम नहीं कर रहा" वाली क्लास):
   (a) Native CapacitorHttp `responseType:'arraybuffer'` का data
       BASE64 STRING लौटाता ह (HttpRequestHandler.java:
       readStreamAsBase64 — Android Base64.DEFAULT में trailing
       '\n' तक होता है); सिर्फ हमारा fetch-rung असली ArrayBuffer
       देता था → captcha image APK में garbage बनती। FIX:
       toArrayBufferData() — native rungs का data हमेशा bytes
       में normalize होता है।
   (b) Native के headers as-sent आते हैं ('Set-Cookie',
       'Content-Type') जबकि fetch-rung lowercase देता है →
       consumer checks अधूरे। FIX: lowerHeaders() — हर rung
       से एक ही lowercase contract।
   (c) Native वास्तविक network-error पर ladder fetch-rung में
       गिरती थी → CORS "Failed to fetch" असली error को ढक देता
       था। FIX: pickTransportError() — device पर native error
       ही सामने आता है (fetch का context साथ में)।
   (d) Diagnostics: हर response पर `via` (किस rung से गया),
       getLastTransport(), और probeAppSavyTransport() — Settings
       का 🧪 Transport Test — owner एक tap में जान लेता है कि
       APK का transport ठीक है या नहीं।

   Pure transport — कोई React, कोई localStorage, कोई jar logic
   नहीं। सारे AppSavy modules (otpLogin / nativeLogin / push /
   captchaLogin) इसी से अपने requests भेजते हैं।
   ============================================================ */

import { isNativeHttpBroken, markNativeHttpBroken, nativeHttpRace } from './httpBridge.js';

// ── Test hooks ───────────────────────────────────────────────
let _transport = null;
export function _setTransportForTests(mock) { _transport = mock; }
export function _resetTransportForTests()   { _transport = null; }

/** Native-env override for tests (null = real detection). */
let _nativeEnvOverride = null;
export function _setNativeEnvForTests(fn) { _nativeEnvOverride = typeof fn === 'function' ? fn : null; }

/** Native-Android check shared by every AppSavy transport call. */
export const isNativeAndroidEnv = () =>
  _nativeEnvOverride
    ? !!_nativeEnvOverride()
    : (typeof window !== 'undefined' &&
       !!window.Capacitor &&
       !!window.Capacitor.isNativePlatform?.());

/** CapacitorHttp mock seam for tests (null = real dynamic import). */
let _coreHttpForTests = null;
export function _setCoreHttpForTests(mock) { _coreHttpForTests = mock; }

/* ── TIER39 native-response normalization (exported for tests) ──
   Native plugins के headers as-sent case में आते हैं ('Set-Cookie'),
   fetch हमेशा lowercase देता है — एक contract: lowercase. */
export function lowerHeaders(h) {
  const out = {};
  if (h && typeof h === 'object' && !Array.isArray(h)) {
    for (const k of Object.keys(h)) {
      if (h[k] !== undefined && h[k] !== null) out[String(k).toLowerCase()] = h[k];
    }
  }
  return out;
}

/* ★ TIER39 (a): CapacitorHttp/community native rung
   arraybuffer data = BASE64 STRING (Android Base64.DEFAULT में
   trailing newline तक) — इसे असली bytes में decode करो। fetch-rung
   पहले से ArrayBuffer देता है — दोनों का contract एक करना ही यह
   fix है (नहीं तो APK में captcha image garbage बनती)। */
export function toArrayBufferData(data) {
  if (data == null) return data == null ? null : data;
  if (typeof data === 'string') {
    if (!data) return null;
    const b64 = data.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  if (data instanceof ArrayBuffer) return data;
  if (ArrayBuffer.isView(data)) {
    // subarray-view का सिर्फ़ अपना ही हिस्सा — पूरा underlying
    // buffer नहीं (view.buffer गलत answer देता)।
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
  }
  return data; // unknown shape — consumer की null/length check संभालेगी
}

/** Normalize ANY transport's response into one shape. */
function normalizeResponse(resp) {
  let text = '';
  if (typeof resp.data === 'string') {
    text = resp.data;
  } else if (resp.data != null) {
    // native JSON content-type पर object auto-parse करके देता है
    const s = typeof resp.data === 'object' ? JSON.stringify(resp.data) : String(resp.data);
    text = s ?? '';
  }
  return {
    ok: resp.status >= 200 && resp.status < 300,
    status: resp.status,
    text,
    headers: lowerHeaders(resp.headers),
  };
}

/* ── Ladder step 1: CapacitorHttp (@capacitor/core) ──────────
   Returns null when unavailable (not native / import failed) so
   the caller can fall to the next rung. NEVER throws for
   "unavailable" — only real network errors propagate. */
async function tryCapacitorCoreHttp(method, url, { headers, body, timeoutMs, responseType }) {
  if (!isNativeAndroidEnv()) return null;
  let CapacitorHttp;
  if (_coreHttpForTests) {
    CapacitorHttp = _coreHttpForTests; // test seam — APK-shape सीधे
  } else {
    try {
      ({ CapacitorHttp } = await import('@capacitor/core'));
    } catch {
      return null; // core not importable — shouldn't happen in any Cap app
    }
  }
  if (typeof CapacitorHttp?.request !== 'function') return null;
  // ★ string data = raw body; headers honoured as-is. Native side
  // auto-follows redirects (disableRedirects unset) — same semantic
  // the OTP module already relied on for the HTML-landing case.
  const resp = await CapacitorHttp.request({
    method, url,
    headers: { ...headers },
    data: body ?? undefined,
    responseType: responseType === 'arraybuffer' ? 'arraybuffer' : 'text',
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
  });
  // arraybuffer requests need the raw bytes (captcha image) — keep
  // them out of the text-normalization path. ★ TIER39: native base64
  // string → real bytes (garbage-image बग की जड़)।
  if (responseType === 'arraybuffer') {
    return {
      ok: resp.status >= 200 && resp.status < 300,
      status: resp.status,
      data: toArrayBufferData(resp.data),
      headers: lowerHeaders(resp.headers),
    };
  }
  return normalizeResponse(resp);
}

/* ── Ladder step 2: @capacitor-community/http (legacy APKs) ── */
async function tryCommunityHttp(method, url, { headers, body, timeoutMs, responseType }) {
  if (!isNativeAndroidEnv()) return null;
  if (isNativeHttpBroken()) return null;
  let Http;
  try {
    ({ Http } = await import('@capacitor-community/http'));
  } catch {
    return null; // plugin not bundled — silent, step 3 handles it
  }
  if (typeof Http?.request !== 'function') return null;
  // TIER35 sanity race — a stale APK's half-registered plugin can
  // leave the promise pending forever. 10s cap, then bridge marked
  // broken (session-wide verdict) and we fall through.
  const resp = await nativeHttpRace(Http.request({
    method, url,
    headers: { ...headers },
    data: body ?? undefined,
    responseType: responseType === 'arraybuffer' ? 'arraybuffer' : 'text',
    connectTimeout: timeoutMs,
    readTimeout: timeoutMs,
  }));
  // ★ TIER39: community plugin भी arraybuffer को base64 STRING में
  // लौटाता है (web impl: readBlobAsBase64; native fork: वही
  // readStreamAsBase64) — वही normalization यहाँ भी।
  if (responseType === 'arraybuffer') {
    return {
      ok: resp.status >= 200 && resp.status < 300,
      status: resp.status,
      data: toArrayBufferData(resp.data),
      headers: lowerHeaders(resp.headers),
    };
  }
  return normalizeResponse(resp);
}

/* ── Ladder step 3: window.fetch (web / Node live-runner) ──── */
async function fetchFallback(method, url, { headers, body, timeoutMs, responseType }) {
  if (typeof fetch !== 'function') {
    throw new Error('No HTTP transport available');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { method, headers, body, signal: controller.signal });
    if (responseType === 'arraybuffer') {
      return {
        ok: resp.ok, status: resp.status,
        data: await resp.arrayBuffer(),
        headers: lowerHeaders(Object.fromEntries(resp.headers.entries())),
      };
    }
    const text = await resp.text();
    return {
      ok: resp.ok, status: resp.status, text,
      headers: lowerHeaders(Object.fromEntries(resp.headers.entries())),
    };
  } finally { clearTimeout(timer); }
}

/* ── TIER39 (c): असली error सामने लाओ ─────────────────────────
   Native पर native transports असली network error देते हैं; आख़िरी
   fetch-rung का CORS TypeError उसे ढक देता था। Native env में
   native error + fetch का context साथ में दो। (pure — testable) */
export function pickTransportError(nativeErrs, fetchErr, isNative) {
  if (!isNative || !nativeErrs?.length) return fetchErr;
  const [rung, err] = nativeErrs[0];
  const nativeMsg = (err?.message || String(err)).slice(0, 300);
  const fetchMsg = String(fetchErr?.message || fetchErr || '').slice(0, 160);
  const wrapped = new Error(
    `${nativeMsg} — (native ${rung} से; web-fetch भी fail: ${fetchMsg})`
  );
  wrapped.nativeError = err;
  wrapped.fetchError = fetchErr;
  wrapped.transports = [...nativeErrs.map((x) => x[0]), 'fetch'];
  return wrapped;
}

/* ── TIER39 (d): diagnostics ────────────────────────────────── */
const lastTransport = { via: null, at: 0, url: null };
export function getLastTransport() { return { ...lastTransport }; }
function markVia(via, url) {
  lastTransport.via = via;
  lastTransport.at = Date.now();
  lastTransport.url = url || null;
}

/**
 * Shared AppSavy HTTP request — the TIER38/39 ladder.
 * @param {string} method
 * @param {string} url
 * @param {object} [opts] { headers, body (string|null), timeoutMs=45000,
 *                          responseType: 'text'|'arraybuffer' }
 * @returns {Promise<{ok, status, text?, data?, headers, via?}>}
 *          `via` = किस rung से request गई ('capacitor-http' |
 *          'community-http' | 'fetch') — diagnostics + tests।
 */
export async function appsavyRequest(method, url, opts = {}) {
  const { headers = {}, body = null, timeoutMs = 45000, responseType = 'text' } = opts;
  if (_transport) return _transport(method, url, { headers, body, timeoutMs, responseType });

  let bodyStr = body;
  if (bodyStr !== null && bodyStr !== undefined && typeof bodyStr !== 'string') {
    bodyStr = String(bodyStr);
  }
  const reqOpts = { headers, body: bodyStr, timeoutMs, responseType };

  const nativeErrs = [];

  // 1) CapacitorHttp (core — guaranteed in every Cap-6 APK)
  try {
    const r = await tryCapacitorCoreHttp(method, url, reqOpts);
    if (r) {
      markVia('capacitor-http', url);
      return { ...r, via: 'capacitor-http' };
    }
  } catch (e) {
    // Real network error → community plugin / fetch से एक कोशिश और
    // (कुछ पुराने devices पर core-http अजीब behave कर सकता है)।
    nativeErrs.push(['capacitor-http', e]);
    console.warn('[appsavyHttp] CapacitorHttp failed, trying fallbacks:', e?.message || e);
  }

  // 2) community plugin (legacy APKs — sanity-raced)
  try {
    const r = await tryCommunityHttp(method, url, reqOpts);
    if (r) {
      markVia('community-http', url);
      return { ...r, via: 'community-http' };
    }
  } catch (e) {
    if (typeof fetch !== 'function') throw e;
    if (!e?.hung) markNativeHttpBroken(e?.message || String(e));
    nativeErrs.push(['community-http', e]);
  }

  // 3) fetch (web preview / Node live-runner)
  try {
    const r = await fetchFallback(method, url, reqOpts);
    markVia('fetch', url);
    return { ...r, via: 'fetch' };
  } catch (e) {
    // ★ TIER39: device पर असली (native) error छुपाओ मत — CORS
    // "Failed to fetch" native गिरावट का मुखौटा है।
    markVia('failed:' + (nativeErrs.length ? 'native+fetch' : 'fetch'), url);
    throw pickTransportError(nativeErrs, e, isNativeAndroidEnv());
  }
}

/* ── TIER39 (d): Transport self-test — Settings का 🧪 बटन ────
   REAL ladder से portal के दो सार्वजनिक endpoints, एक ही cookie-jar
   के साथ (असली chain जैसा round-trip):
   1. GET /UserAccounts/Login (text) → Antiforgery cookie + HTML
   2. GET /UserAccounts/GenerateCaptchaForLogin (arraybuffer, वही
      cookies भेजकर) → .AspNetCore.Session cookie + JPEG magic
      bytes (FF D8) — यही वह रास्ता है जो TIER38 में APK-only
      base64 बग से टूटा था; test इसे सीधे साबित करता है।
   (Live-verified 09-Sep-2026: session-cookie captcha के जवाब पर
   आती है, seed पर नहीं — captcha generate होते ही session बनती है।)
   Read-only, कोई auth attempt नहीं। कभी throw नहीं करता। */
export async function probeAppSavyTransport({ timeoutMs = 20000 } = {}) {
  const PORTAL = 'https://1912.uppcl.org'; /* ★ T79: portal migrated */
  const DESKTOP_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
  const t0 = Date.now();
  const out = {
    ok: false, via: null, ms: 0,
    login: { status: 0, html: false },
    captcha: { bytes: 0, jpegMagic: false },
    sessionCookie: false, antiforgeryCookie: false,
    message: '',
  };
  // probe-local जार — सिर्फ़ इस round के लिए (module jars अछूते)
  let cookieStr = '';
  const eat = (headers) => {
    const raw = headers?.['set-cookie'];
    if (!raw) return;
    const list = Array.isArray(raw) ? raw : String(raw).split(/,(?=[^;]+=)/);
    for (const c of list) {
      const [kv] = String(c).split(';');
      const eq = kv.indexOf('=');
      if (eq > 0) cookieStr += (cookieStr ? '; ' : '') + kv.slice(0, eq).trim() + '=' + kv.slice(eq + 1).trim();
    }
  };
  try {
    // Phase 1 — login page (text) — desktop UA (portal UA-sensitive)
    const r = await appsavyRequest('GET', `${PORTAL}/UserAccounts/Login`, {
      headers: { Accept: 'text/html,*/*', 'User-Agent': DESKTOP_UA },
      timeoutMs,
    });
    out.via = r.via || null;
    out.login.status = r.status;
    out.login.html = /<html/i.test(r.text || '');
    eat(r.headers);
    out.antiforgeryCookie = /antiforgery/i.test(cookieStr);

    // Phase 2 — captcha image (arraybuffer, phase-1 cookies भेजकर)
    try {
      const ticks = (Date.now() * 10000) + 621355968000000000;
      const img = await appsavyRequest('GET',
        `${PORTAL}/UserAccounts/GenerateCaptchaForLogin?timeTick=${ticks}`, {
          headers: {
            Accept: 'image/*,*/*;q=0.8',
            'User-Agent': DESKTOP_UA,
            ...(cookieStr ? { Cookie: cookieStr } : {}),
          },
          responseType: 'arraybuffer',
          timeoutMs,
        });
      const bytes = img.data instanceof ArrayBuffer ? new Uint8Array(img.data) : null;
      out.captcha.bytes = bytes ? bytes.length : 0;
      out.captcha.jpegMagic = !!(bytes && bytes.length > 100 &&
        bytes[0] === 0xff && bytes[1] === 0xd8);
      eat(img.headers);
    } catch { /* captcha phase optional — login phase मुख्य संकेत */ }
    out.sessionCookie = /session/i.test(cookieStr);

    out.ms = Date.now() - t0;
    out.ok = out.login.html && out.captcha.jpegMagic;
    out.message = out.ok
      ? `✓ Transport जीवित — via: ${out.via}, ${out.ms}ms, captcha image ✓ (${out.captcha.bytes} bytes)${out.sessionCookie ? ', session cookie ✓' : ''}`
      : `पोर्टल जवाब दिया (HTTP ${out.login.status}) पर login-page/captcha पूरी नहीं मिली — दोबारा test करें`;
  } catch (e) {
    out.ms = Date.now() - t0;
    out.message = `✗ Transport fail: ${(e?.message || e)}` +
      (e?.transports ? ` (tried: ${e.transports.join(' → ')})` : '');
  }
  return out;
}

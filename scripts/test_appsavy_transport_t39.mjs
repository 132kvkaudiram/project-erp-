// APPSAVY TRANSPORT APK-TRUTH — TIER39 (09-Sep-2026)
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_appsavy_transport_t39.mjs
//
// Owner report: "ये एरर क्यों? एक बार पुनः अच्छे से चेक करे और फिक्स करें"
// (screenshot: पूछा विफल / Failed to fetch @ Supply-Position push modal)
//
// Covers the APK-only bugs that Node/web tests could never catch:
//  A. lowerHeaders — native as-sent case → one lowercase contract
//  B. toArrayBufferData — native arraybuffer = BASE64 STRING
//     (HttpRequestHandler.java readStreamAsBase64; trailing '\n'
//     from Android Base64.DEFAULT) → real bytes. THIS was the
//     captcha-image-garbage bug (TIER38) — APK में captcha login
//     इसी से नहीं चलता था।
//  C. pickTransportError — native पर असली error CORS-fetch के
//     पीछे न छुपे ("Failed to fetch" मुखौटा)
//  D. Full native-shape ladder integration — _setNativeEnvForTests
//     + _setCoreHttpForTests से rung-1 का असली APK contract:
//     base64 image + 'Set-Cookie'/'Content-Type' headers + via tag
//  E. fetch-rung via-tag + getLastTransport (diagnostics)
//  F. arrayBufferToDataUrl defensive base64 (display path)
//  G. source pins — regression guards for every fix
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(fileURLToPath(import.meta.url), '..');

// Mock localStorage for Node.js test environment
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

import {
  appsavyRequest,
  isNativeAndroidEnv,
  lowerHeaders,
  toArrayBufferData,
  pickTransportError,
  getLastTransport,
  probeAppSavyTransport,
  _setTransportForTests,
  _resetTransportForTests,
  _setNativeEnvForTests,
  _setCoreHttpForTests,
} from '../src/lib/appsavyHttp.js';

import { arrayBufferToDataUrl } from '../src/lib/appsavyCaptchaLogin.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

const realFetch = globalThis.fetch;

// ── test plumbing: reset every hook after each block ─────────
function resetAll() {
  _resetTransportForTests();
  _setNativeEnvForTests(null);
  _setCoreHttpForTests(null);
  globalThis.fetch = realFetch;
}

// JPEG magic + 130 bytes payload (captcha-sized)
const jpegBytes = () => {
  const b = new Uint8Array(130);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe0;
  for (let i = 4; i < 130; i++) b[i] = (i * 7) & 0xff;
  return b;
};
const b64 = (bytes) => Buffer.from(bytes).toString('base64');

/* ══ A. lowerHeaders ═══════════════════════════════════════════ */
console.log('══ A. lowerHeaders — एक lowercase contract ══');
{
  const h = lowerHeaders({
    'Set-Cookie': '.AspNetCore.Session=abc; path=/, XSRF-TOKEN=xyz',
    'Content-Type': 'image/jpeg',
    'CONTENT-LENGTH': '1912',
  });
  check('A1: as-sent case → lowercase keys',
    h['set-cookie'] !== undefined && h['content-type'] !== undefined &&
    h['content-length'] !== undefined);
  check('A1: values preserved (joined Set-Cookie untouched)',
    h['set-cookie'].includes('XSRF-TOKEN=xyz') && h['content-type'] === 'image/jpeg');
  check('A1: null/undefined header values dropped, no crash',
    lowerHeaders({ 'x-a': undefined, 'x-b': null, 'x-c': 0 })['x-a'] === undefined &&
    lowerHeaders({ 'x-a': undefined, 'x-b': null, 'x-c': 0 })['x-c'] === 0);
  check('A1: non-object headers → empty object (never throws)',
    lowerHeaders(null) && Object.keys(lowerHeaders(null)).length === 0 &&
    Array.isArray(lowerHeaders(['a'])) === false);
}

/* ══ B. toArrayBufferData — APK का असली native contract ══════ */
console.log('══ B. toArrayBufferData (native base64 → bytes) ══');
{
  // Android Base64.DEFAULT appends '\n' — must survive
  const nativeB64 = b64(jpegBytes()) + '\n';
  const out = toArrayBufferData(nativeB64);
  check('B1: base64 STRING (with trailing \\n) → real ArrayBuffer',
    out instanceof ArrayBuffer);
  const v = new Uint8Array(out);
  check('B1: JPEG magic bytes survive (FF D8) — captcha image अब असली',
    v[0] === 0xff && v[1] === 0xd8 && v.length === 130);
  check('B1: mid-payload byte fidelity',
    v[4] === ((4 * 7) & 0xff) && v[129] === ((129 * 7) & 0xff));

  check('B2: ArrayBuffer passthrough (fetch-rung shape)',
    toArrayBufferData(jpegBytes().buffer) instanceof ArrayBuffer);
  check('B2: data-URL prefixed string stripped',
    new Uint8Array(toArrayBufferData('data:image/jpeg;base64,' + b64(jpegBytes())))[0] === 0xff);
  const view = new Uint8Array(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer, 2, 4);
  const sliced = toArrayBufferData(view);
  check('B2: TypedArray subarray-view → सिर्फ़ अपना हिस्सा (पूरा buffer नहीं)',
    sliced instanceof ArrayBuffer && new Uint8Array(sliced).length === 4 &&
    new Uint8Array(sliced)[0] === 3);
  check('B2: null/undefined passthrough, empty string → null',
    toArrayBufferData(null) === null && toArrayBufferData('') === null);
}

/* ══ C. pickTransportError — असली error सामने ══════════════════ */
console.log('══ C. pickTransportError (Failed-to-fetch मुखौटा हटा) ══');
{
  const nativeErr = new Error('SocketTimeoutException: timeout');
  const fetchErr = new TypeError('Failed to fetch');
  const wrapped = pickTransportError(
    [['capacitor-http', nativeErr]], fetchErr, true);
  check('C1: native env → composite (native message FIRST, fetch का context साथ)',
    wrapped.message.startsWith('SocketTimeoutException') &&
    wrapped.message.includes('capacitor-http') &&
    wrapped.message.includes('Failed to fetch'));
  check('C1: transports trail recorded',
    Array.isArray(wrapped.transports) && wrapped.transports.join(',') === 'capacitor-http,fetch');
  check('C1: original errors attached (nativeError/fetchError)',
    wrapped.nativeError === nativeErr && wrapped.fetchError === fetchErr);
  const same = pickTransportError([], fetchErr, true);
  check('C2: no native errors → fetch error as-is (identity)',
    same === fetchErr);
  const webSame = pickTransportError([['capacitor-http', nativeErr]], fetchErr, false);
  check('C2: web env → fetch error as-is (identity)',
    webSame === fetchErr);
}

/* ══ D. Full native-shape ladder integration (rung-1) ══════════ */
console.log('══ D. Native ladder integration — APK का असली जवाब-आकार ══');
{
  let fetchCalled = 0;
  globalThis.fetch = async () => { fetchCalled++; throw new TypeError('Failed to fetch'); };
  _setNativeEnvForTests(() => true);
  _setCoreHttpForTests({
    request: async (opts) => ({
      status: 200,
      // ★ असली Android contract: arraybuffer → base64 STRING
      data: b64(jpegBytes()) + '\n',
      // ★ असली HttpURLConnection contract: headers as-sent case
      headers: { 'Content-Type': 'image/jpeg', 'Set-Cookie': '.AspNetCore.Session=s1; path=/, XSRF-TOKEN=t1' },
    }),
  });
  const r = await appsavyRequest('GET', 'https://1912.uppcl.org/x.jpg',
    { responseType: 'arraybuffer' });
  resetAll();

  check('D1: rung-1 (CapacitorHttp) answered — via tag',
    r.via === 'capacitor-http' && getLastTransport().via === 'capacitor-http');
  check('D1: fetch-rung छुआ तक नहीं गया (native success)',
    fetchCalled === 0);
  check('D2: base64 string → REAL bytes (FFD8, 130) — captcha image सही',
    r.data instanceof ArrayBuffer && new Uint8Array(r.data)[0] === 0xff &&
    new Uint8Array(r.data).length === 130);
  check('D2: headers lowercase contract from native case',
    r.headers['content-type'] === 'image/jpeg' &&
    String(r.headers['set-cookie']).includes('XSRF-TOKEN=t1'));
  check('D2: arraybuffer response में text नहीं (consumer contract)',
    r.text === undefined);
}

{
  // native JSON auto-parse contract (content-type: application/json)
  globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
  _setNativeEnvForTests(() => true);
  _setCoreHttpForTests({
    request: async () => ({
      status: 200,
      data: { Status: '1', Message: 'ok' }, // native parseJSON object
      headers: { 'Set-Cookie': '.AspNetCore.Session=s2' },
    }),
  });
  const r = await appsavyRequest('POST', 'https://1912.uppcl.org/UserAccounts/Login',
    { body: 'encryptedPayload=x&rdtype=L&captchavh=true' });
  resetAll();

  const j = JSON.parse(r.text);
  check('D3: native JSON-object data → text round-trip (safeJson पथ)',
    j.Status === '1' && j.Message === 'ok');
  check('D3: native text-response headers lowercase',
    r.headers['set-cookie'] === '.AspNetCore.Session=s2');
}

{
  // native real network error → fetch CORS मुखौटा नहीं, असली error सामने
  let fetchCalled = 0;
  globalThis.fetch = async () => { fetchCalled++; throw new TypeError('Failed to fetch'); };
  _setNativeEnvForTests(() => true);
  _setCoreHttpForTests({
    request: async () => { throw new Error('java.net.SocketTimeoutException: read timeout'); },
  });
  let threw = null;
  try {
    await appsavyRequest('GET', 'https://1912.uppcl.org/UserAccounts/Login');
  } catch (e) { threw = e; }
  resetAll();

  check('D4: native error surface हुआ (CORS-fetch mask नहीं)',
    threw && threw.message.includes('SocketTimeoutException'));
  check('D4: fetch का CORS context भी साथ (composite)',
    threw && threw.message.includes('Failed to fetch'));
  check('D4: transports trail — पूरी ladder दर्ज',
    threw && threw.transports && threw.transports.includes('capacitor-http') &&
    threw.transports.includes('fetch'));
  check('D4: fetch fallback tried (web-impl भी गिनती में — env-dependent) फिर भी असली error सामने',
    fetchCalled >= 1 && fetchCalled <= 2);
  check('D4: lastTransport failed-marker दर्ज',
    String(getLastTransport().via).startsWith('failed:'));
}

/* ══ E. fetch-rung via-tag + diagnostics (web/Node) ════════════ */
console.log('══ E. fetch-rung diagnostics ══');
{
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    text: async () => 'pong',
    headers: { entries() { return [['x-a', '1']]; } },
  });
  _setNativeEnvForTests(() => false);
  const r = await appsavyRequest('GET', 'https://example.com/ping');
  resetAll();
  check('E1: via tag on fetch rung',
    r.via === 'fetch' && getLastTransport().via === 'fetch');
  check('E1: getLastTransport().url recorded',
    getLastTransport().url === 'https://example.com/ping');
  check('E1: web में native rungs skip (isNativeAndroidEnv false)',
    isNativeAndroidEnv() === false);
  const before = getLastTransport();
  _setTransportForTests(async () => ({ ok: true, status: 200, text: 'hook', headers: {} }));
  await appsavyRequest('GET', 'https://example.com/hook');
  resetAll();
  check('E2: _transport hook diagnostics को नहीं छेड़ता (mock contract)',
    getLastTransport().url === before.url);
}

/* ══ F. arrayBufferToDataUrl defensive (display path) ══════════ */
console.log('══ F. arrayBufferToDataUrl defensive base64 ══');
{
  const urlFromBytes = arrayBufferToDataUrl(jpegBytes());
  check('F1: bytes → data:image/jpeg;base64, (unchanged old behavior)',
    urlFromBytes.startsWith('data:image/jpeg;base64,') && urlFromBytes.length > 40);
  const urlFromB64 = arrayBufferToDataUrl(b64(jpegBytes()) + '\n');
  check('F1: base64 STRING input → सीधा data-URL (decode-reencode नहीं)',
    urlFromB64.startsWith('data:image/jpeg;base64,') &&
    urlFromB64.replace(/\s+/g, '') === urlFromBytes);
  check('F1: data-URL prefixed string → same data-URL',
    arrayBufferToDataUrl('data:image/jpeg;base64,' + b64(jpegBytes())) === urlFromBytes);
}

/* ══ G. Source pins — हर TIER39 fix का regression guard ════════ */
console.log('══ G. Source pins (regression guards) ══');
{
  const httpSrc = readFileSync(join(here, '../src/lib/appsavyHttp.js'), 'utf8');
  const capSrc = readFileSync(join(here, '../src/lib/appsavyCaptchaLogin.js'), 'utf8');
  const setSrc = readFileSync(join(here, '../src/components/AppSavySettings.jsx'), 'utf8');
  const vmSrc = readFileSync(join(here, '../src/components/AppSavyVerifyModal.jsx'), 'utf8');

  check('G1: rung-1 arraybuffer normalize करता है (BUG: base64-string fix)',
    /tryCapacitorCoreHttp[\s\S]{0,2000}?data: toArrayBufferData\(resp\.data\)/.test(httpSrc));
  check('G1: rung-2 (community) arraybuffer भी normalize',
    /tryCommunityHttp[\s\S]{0,2600}?data: toArrayBufferData\(resp\.data\)/.test(httpSrc));
  check('G1: normalizeResponse lowerHeaders के साथ',
    /function normalizeResponse[\s\S]{0,700}?headers: lowerHeaders\(resp\.headers\)/.test(httpSrc));
  check('G1: fetch-rung headers भी lowerHeaders',
    /fetchFallback[\s\S]{0,2000}?headers: lowerHeaders\(Object\.fromEntries/.test(httpSrc));
  check('G2: pickTransportError fetch-catch में wired',
    httpSrc.includes('throw pickTransportError(nativeErrs, e, isNativeAndroidEnv())'));
  check('G2: तीनों rungs पर via-tag (capacitor-http/community-http/fetch)',
    httpSrc.includes("via: 'capacitor-http'") &&
    httpSrc.includes("via: 'community-http'") &&
    httpSrc.includes("via: 'fetch'"));
  check('G3: probeAppSavyTransport exported (login-page + captcha image probe)',
    /export async function probeAppSavyTransport[\s\S]{0,2200}?GenerateCaptchaForLogin/.test(httpSrc));
  check('G3: probe cookie-jar round-trip (phase-1 cookies captcha के साथ जाते हैं)',
    /probeAppSavyTransport[\s\S]{0,2000}?Cookie: cookieStr/.test(httpSrc));
  check('G3: probe read-only (कोई auth endpoint नहीं छुआ)',
    !/probeAppSavyTransport[\s\S]{0,1500}?ValidateOTP|SendOTP/.test(httpSrc));
  check('G4: Settings में 🧪 Transport Test card wired',
    setSrc.includes('probeAppSavyTransport') && setSrc.includes('AppSavy Transport Test'));
  check('G4: VerifyModal error-box में transport line',
    vmSrc.includes('getLastTransport') && vmSrc.includes('transport:'));
  check('G5: captcha display-path defensive (base64 string संभालता है)',
    /arrayBufferToDataUrl[\s\S]{0,600}?typeof buf === 'string'/.test(capSrc));
  check('G5: captcha mime case-insensitive fallback बचा है',
    /r\.headers\?\.\['Content-Type'\]/.test(capSrc));
  check('G6: पुराने TIER38 pins ज़िंदा — ladder order अपरिवर्तित',
    httpSrc.indexOf("import('@capacitor/core')") <
      httpSrc.indexOf("import('@capacitor-community/http')"));
  check('G6: पुराने TIER35 pins ज़िंदा — hang-guard + broken-marking',
    /tryCommunityHttp[\s\S]{0,900}?nativeHttpRace\(Http\.request\(/.test(httpSrc) &&
    /if \(!e\?\.hung\) markNativeHttpBroken/.test(httpSrc) &&
    httpSrc.includes('if (isNativeHttpBroken()) return null;'));
  check('G6: string body raw passthrough अपरिवर्तित',
    httpSrc.includes('data: body ?? undefined'));
  check('G7: ladder doc-block में TIER39 बग-क्लास documented (arraybuffer base64)',
    /TIER39[\s\S]{0,900}?BASE64 STRING/.test(httpSrc));
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);

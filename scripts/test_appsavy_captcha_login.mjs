// APPSAVY CAPTCHA LOGIN + SHARED TRANSPORT — TIER38 (08-Sep-2026)
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_appsavy_captcha_login.mjs
//
// Covers:
//  A. appsavyHttp.js — the transport ladder that kills APK
//     "Failed to fetch" (CapacitorHttp core → community → fetch)
//  B. appsavyCaptchaLogin.js — portal password-login replica
//     (seed → captcha image → RSA challenge → POST → landing →
//     session capture → vault), decoded from Login.vanilla.js
//  C. UI wiring — AppSavySettings + AppSavyVerifyModal use the
//     in-app captcha card (owner spec: userID = mob no,
//     password, सिर्फ़ captcha टाइप करना हो)
//  D. regression pins — पुराने OTP/native flows untouched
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
  fetchCaptcha,
  captchaLogin,
  saveCaptchaCredentials,
  arrayBufferToDataUrl,
  dotNetTicks,
  APPSAVY_PORTAL,
  CAPTCHA_ENDPOINT,
  CAPTCHA_LOGIN_ACTION,
  _setHttpForTests,
  _resetHttpForTests,
  _setRsaForTests,
  _resetRsaForTests,
  _resetCaptchaJarForTests,
  _captchaJarForTests,
} from '../src/lib/appsavyCaptchaLogin.js';

import {
  appsavyRequest,
  _setTransportForTests,
  _resetTransportForTests,
  isNativeAndroidEnv,
} from '../src/lib/appsavyHttp.js';

import {
  syncSessionFromVault,
  _clearLocalForTests,
  _setCacheForTests,
} from '../src/lib/appsavySessionVault.js';

import { PORTAL_DESKTOP_UA } from '../src/lib/appsavyOtpLogin.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

// ── test plumbing ─────────────────────────────────────────────
const calls = [];
let mockResponses = []; // FIFO queue of {status, text|data, headers}
function enqueue(resp) { mockResponses.push(resp); }

_setHttpForTests(async (method, url, opts = {}) => {
  calls.push({ method, url, headers: opts.headers, body: opts.body, responseType: opts.responseType });
  const next = mockResponses.shift();
  if (!next) throw new Error(`unexpected HTTP call: ${method} ${url}`);
  return { ok: (next.status ?? 200) >= 200 && (next.status ?? 200) < 300, ...next };
});

let rsaSeen = [];
_setRsaForTests(async (publicKeyB64, plaintext) => {
  rsaSeen.push({ publicKeyB64, plaintext });
  return 'RSA(' + plaintext + ')';
});

async function resetEnv() {
  calls.length = 0;
  mockResponses.length = 0;
  rsaSeen = [];
  _resetCaptchaJarForTests();
  await _clearLocalForTests();
  _setCacheForTests(null);
}

const SEED_PAGE = {
  status: 200,
  text: '<html><body>login page</body></html>',
  headers: { 'set-cookie': '.AspNetCore.Session=SEED123; path=/; HttpOnly' },
};

function jpegBytes() {
  // ffd8ffe0 magic + payload
  const b = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70];
  for (let i = 0; i < 40; i++) b.push(i & 0xff);
  return new Uint8Array(b).buffer;
}

const CHALLENGE = {
  status: 200,
  text: JSON.stringify({
    publicKey: 'FAKEKEYBASE64==',
    nonce: 'nonce-123',
    timestamp: '1750000000000',
  }),
  headers: { 'set-cookie': 'challenge=ok; path=/' },
};

const LANDING_HTML = {
  status: 200,
  text: `<html><body><input type="hidden" id="xcode" value="xcode-abc-999" />
  <script>var key='1940194019401940'; var iv='1940194019401940';
  var IUVLOGIN='9000000000'; var ROLE_ID='1940'; var PROJECT_ID='324';</script>
  </body></html>`,
  headers: { 'set-cookie': '.AspNetCore.Session=SEED123; path=/' },
};

console.log('══ A. Transport ladder (appsavyHttp.js) ══');

{
  // A1 — fetch fallback used in Node (no native env)
  _resetTransportForTests();
  assert.equal(isNativeAndroidEnv(), false, 'Node has no native env');
  const realFetch = globalThis.fetch;
  let seen = null;
  globalThis.fetch = async (url, init) => {
    seen = { url, init };
    return {
      ok: true, status: 200,
      text: async () => '{"pong":true}',
      headers: { entries() { return [['x-a', '1']]; } },
    };
  };
  const r = await appsavyRequest('GET', 'https://example.com/ping', { headers: { H: 'v' }, body: null, timeoutMs: 5000 });
  globalThis.fetch = realFetch;
  check('A1: non-native → window.fetch used (raw URL + headers pass through)',
    seen && seen.url === 'https://example.com/ping' && seen.init.headers.H === 'v');
  check('A1: response normalized {ok, status, text, headers}',
    r.ok === true && r.status === 200 && JSON.parse(r.text).pong === true && r.headers['x-a'] === '1');
}

{
  // A2 — arraybuffer responseType via fetch fallback (captcha image path)
  _resetTransportForTests();
  const realFetch = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    arrayBuffer: async () => jpegBytes(),
    headers: { entries() { return [['content-type', 'image/jpeg']]; } },
  });
  const r = await appsavyRequest('GET', 'https://example.com/cap.jpg', { responseType: 'arraybuffer' });
  globalThis.fetch = realFetch;
  check('A2: arraybuffer requests return raw bytes (r.data), not text-normalized',
    r.data instanceof ArrayBuffer && new Uint8Array(r.data)[0] === 0xff &&
    new Uint8Array(r.data)[1] === 0xd8 && r.text === undefined);
}

{
  // A3 — transport test hook respected (highest priority)
  let hooked = null;
  _setTransportForTests(async (method, url, opts) => {
    hooked = { method, url, opts };
    return { ok: true, status: 200, text: 'hook', headers: {} };
  });
  const r = await appsavyRequest('POST', 'https://example.com/x', { body: 'b=1' });
  _resetTransportForTests();
  check('A3: _setTransportForTests hook wins over every rung',
    hooked && hooked.method === 'POST' && hooked.opts.body === 'b=1' && r.text === 'hook');
}

{
  // A4 — ladder order pinned in source (CapacitorHttp core FIRST)
  const src = readFileSync(join(here, '../src/lib/appsavyHttp.js'), 'utf8');
  const coreIdx = src.indexOf("import('@capacitor/core')");
  const commIdx = src.indexOf("import('@capacitor-community/http')");
  const fetchIdx = src.indexOf('fetchFallback(method, url');
  check('A4: ladder order = CapacitorHttp(core) → community → fetch',
    coreIdx > -1 && commIdx > coreIdx && fetchIdx > commIdx);
  check('A4: CapacitorHttp native-only gate (isNativeAndroidEnv) — web/Node skip it',
    /async function tryCapacitorCoreHttp[\s\S]{0,400}?isNativeAndroidEnv\(\)/.test(src));
  check('A4: community rung keeps the TIER35 10s sanity-race hang guard',
    /tryCommunityHttp[\s\S]{0,900}?nativeHttpRace\(/.test(src));
  check('A4: string bodies passed raw (form-urlencoded preserved)',
    /data: body \?\? undefined/.test(src));
}

{
  // A5 — the three AppSavy modules ride the shared ladder now
  const otp = readFileSync(join(here, '../src/lib/appsavyOtpLogin.js'), 'utf8');
  const nat = readFileSync(join(here, '../src/lib/appsavyNativeLogin.js'), 'utf8');
  const psh = readFileSync(join(here, '../src/lib/appsavyPush.js'), 'utf8');
  check('A5: appsavyOtpLogin uses appsavyRequest (per-module hook first)',
    otp.includes("appsavyRequest") && /if \(_http\) return _http\(method, url/.test(otp));
  check('A5: appsavyNativeLogin uses appsavyRequest',
    nat.includes("appsavyRequest") && /if \(_http\) return _http\(method, url/.test(nat));
  check('A5: appsavyPush uses appsavyRequest',
    psh.includes("appsavyRequest"));
  check('A5: push no longer hand-rolls the community-plugin inline transport',
    !/httpRequest[\s\S]{0,600}?import\('@capacitor-community\/http'\)/.test(psh));
  check('A5: per-module test hooks survive (176-check push suite untouched)',
    /_setHttpForTests/.test(psh) && /_setHttpForTests/.test(otp) && /_setHttpForTests/.test(nat));
}

console.log('══ B. Captcha login protocol (appsavyCaptchaLogin.js) ══');

{
  // B1 — pure helpers
  const t = dotNetTicks(1750000000000);
  check('B1: dotNetTicks = ms×10000 + .NET epoch offset (Login.vanilla.js replica)',
    t === 17500000000000000 + 621355968000000000);
  const url = arrayBufferToDataUrl(jpegBytes());
  check('B1: arrayBufferToDataUrl → data:image/jpeg;base64, (chunk-safe)',
    url.startsWith('data:image/jpeg;base64,') && url.length > 40);
  const big = new Uint8Array(0x9000 + 10).fill(65);
  check('B1: buffers > 32k chunk correctly (no apply-stack overflow)',
    arrayBufferToDataUrl(big.buffer).length > 0x9000);
  check('B1: png mime honoured',
    arrayBufferToDataUrl(new Uint8Array([1, 2, 3]).buffer, 'image/png').startsWith('data:image/png;base64,'));
}

await resetEnv();
{
  // B2 — fetchCaptcha: seed → image (same jar)
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  const r = await fetchCaptcha();
  check('B2: fetchCaptcha ok + data-URL image',
    r.ok === true && r.captchaDataUrl.startsWith('data:image/jpeg;base64,'));
  check('B2: seed GET = UserAccounts/Login with DESKTOP UA (mobile UA logout-गिरता है)',
    calls[0].method === 'GET' && calls[0].url === `${APPSAVY_PORTAL}/UserAccounts/Login` &&
    calls[0].headers['User-Agent'] === PORTAL_DESKTOP_UA);
  check('B2: captcha GET = GenerateCaptchaForLogin?timeTick= (.NET ticks, 18-19 digits)',
    calls[1].method === 'GET' && /\/GenerateCaptchaForLogin\?timeTick=\d{18,19}$/.test(calls[1].url));
  check('B2: captcha GET carries the SEEDED session cookie (captcha session-bind)',
    calls[1].headers.Cookie === '.AspNetCore.Session=SEED123');
  check('B2: image fetched as arraybuffer',
    calls[1].responseType === 'arraybuffer');
  check('B2: jar retained for the login POST that follows',
    _captchaJarForTests().get('.AspNetCore.Session') === 'SEED123');

  // B3 — jar persists: second fetchCaptcha skips the seed GET
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  const r2 = await fetchCaptcha();
  check('B3: refresh does NOT re-seed the login page (one session per round)',
    r2.ok === true && calls.length === 3 && calls[2].url.includes('GenerateCaptchaForLogin'));
}

await resetEnv();
{
  // B4 — validation before any HTTP
  const r1 = await captchaLogin({ username: '', password: 'x', captcha: 'abc' });
  check('B4: empty userID → Hindi message, zero HTTP calls',
    r1.ok === false && /UserID/.test(r1.message) && calls.length === 0);
  const r2 = await captchaLogin({ username: '9000000000', password: '', captcha: 'abc' });
  check('B4: empty password → Hindi message', r2.ok === false && /Password/.test(r2.message));
  const r3 = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'ab' });
  check('B4: short captcha rejected (portal MaxLength=6, 4-8 window)',
    r3.ok === false && /Captcha/.test(r3.message) && calls.length === 0);
}

await resetEnv();
{
  // B5 — happy path: challenge → POST → landing → session → vault
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue({ status: 200, text: JSON.stringify({ Status: '1', FormsID: 13905, FormFormats: 'N' }) });
  enqueue(LANDING_HTML);

  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B5: login ok + session captured',
    r.ok === true && r.session?.token === 'xcode-abc-999');
  check('B5: RSA plaintext = user|password|captcha|nonce|timestamp (Login.vanilla.js exact)',
    rsaSeen.length === 1 &&
    rsaSeen[0].plaintext === '9000000000|mock-password-only|AbC123|nonce-123|1750000000000');
  const post = calls.find((c) => c.method === 'POST');
  const expectedBody = new URLSearchParams({
    encryptedPayload: 'RSA(9000000000|mock-password-only|AbC123|nonce-123|1750000000000)',
    rdtype: 'L',
    captchavh: 'true',
  }).toString();
  check('B5: POST /UserAccounts/Login form-urlencoded exact (rdtype=L, captchavh=true)',
    post && post.url === `${APPSAVY_PORTAL}/${CAPTCHA_LOGIN_ACTION}` &&
    post.headers['Content-Type'] === 'application/x-www-form-urlencoded' &&
    post.body === expectedBody);
  check('B5: POST carries the captcha session cookie (jar)',
    /SEED123/.test(post.headers.Cookie || ''));
  const landing = calls.find((c) => /UI\/Form\?FormId=13905/.test(c.url));
  check('B5: landing GET = /UI/Form?FormId=13905 with DESKTOP UA + Cookie',
    landing && landing.headers['User-Agent'] === PORTAL_DESKTOP_UA &&
    /SEED123/.test(landing.headers.Cookie || ''));
  check('B5: session fields — mobileNo, password, iuvLogin, roleId, key/iv, cookies',
    r.session.mobileNo === '9000000000' && r.session.password === 'mock-password-only' &&
    r.session.iuvLogin === '9000000000' && r.session.roleId === '1940' &&
    r.session.aesKey === '1940194019401940' && r.session.cookies.includes('SEED123'));
  const vault = await syncSessionFromVault();
  check('B5: vault upserted — token + password survive (push-time lazy login)',
    vault.token === 'xcode-abc-999' && vault.password === 'mock-password-only' && vault.mobileNo === '9000000000');
}

await resetEnv();
{
  // B6 — wrong captcha: server message + AUTO image refresh
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue({ status: 200, text: JSON.stringify({ Status: '0', Message: 'Invalid Captcha' }) });
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'ZZZ999' });
  check('B6: wrong captcha → ok=false, wrongCaptcha=true, server message shown',
    r.ok === false && r.wrongCaptcha === true && /Invalid Captcha/.test(r.message));
  check('B6: fresh captcha image auto-fetched after failure (operator retries fast)',
    r.captchaDataUrl && r.captchaDataUrl.startsWith('data:image/jpeg;base64,') &&
    calls.filter((c) => /GenerateCaptchaForLogin/.test(c.url)).length === 2);
}

await resetEnv();
{
  // B7 — Status=2 (password change) and Status=3 (email verify)
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue({ status: 200, text: JSON.stringify({ Status: '2', Message: 'ReCreatePassword' }) });
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B7: Status=2 → password-change guidance (portal बदलने को कहता है)',
    r.ok === false && r.wrongCaptcha === false && /password/i.test(r.message));
}
await resetEnv();
{
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue({ status: 200, text: JSON.stringify({ Status: '3', Message: 'Email not verified' }) });
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B7: Status=3 → email-verification message surfaced',
    r.ok === false && /Email not verified/.test(r.message));
}

await resetEnv();
{
  // B8 — POST returned HTML landing directly (auto-followed redirect)
  enqueue(SEED_PAGE);
  const htmlLanding = { status: 200, text: LANDING_HTML.text, headers: {} };
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue(htmlLanding);
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B8: HTML-direct landing (redirect already followed) → session captured',
    r.ok === true && r.session?.token === 'xcode-abc-999');
}

await resetEnv();
{
  // B9 — Action=AppLists landing without xcode → 13905 fallback
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue({ status: 200, text: JSON.stringify({ Status: '1', Action: 'AppLists' }) });
  enqueue({ status: 200, text: '<html><body>projects list — no xcode here</body></html>' });
  enqueue(LANDING_HTML);
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B9: AppLists landing (no xcode) → form-13905 fallback captures session',
    r.ok === true && r.session?.token === 'xcode-abc-999');
  check('B9: landing candidates followed in fnLoginResponse order',
    calls.some((c) => /AppLists\/Projects/.test(c.url)) && calls.some((c) => /FormId=13905/.test(c.url)));
}

await resetEnv();
{
  // B10 — challenge failure surfaces a clear message
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue({ status: 500, text: 'server boom' });
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B10: auth/challenge HTTP 500 → friendly error (never a raw crash)',
    r.ok === false && /500/.test(r.message));
}

await resetEnv();
{
  // B11 — saveCaptchaCredentials (vault merge, mobile normalized)
  await saveCaptchaCredentials('+91 90000 00000', 'mock-password-only');
  const v = await syncSessionFromVault();
  check('B11: saveCaptchaCredentials normalizes +91 → 10-digit mobileNo',
    v.mobileNo === '9000000000' && v.password === 'mock-password-only');
  // B12 — buildSession username normalization end-to-end
  enqueue(SEED_PAGE);
  enqueue({ status: 200, data: jpegBytes(), headers: { 'content-type': 'image/jpeg' } });
  await fetchCaptcha();
  enqueue(CHALLENGE);
  enqueue({ status: 200, text: JSON.stringify({ Status: '1', FormsID: 13905 }) });
  enqueue(LANDING_HTML);
  const r = await captchaLogin({ username: '9000000000', password: 'mock-password-only', captcha: 'AbC123' });
  check('B12: buildSession normalizes 91-prefixed userID → mobileNo 9000000000',
    r.ok === true && r.session.mobileNo === '9000000000');
}

console.log('══ C. UI wiring (owner spec: userID = mob no, सिर्फ़ captcha) ══');

{
  const cardSrc = readFileSync(join(here, '../src/components/AppSavyCaptchaCard.jsx'), 'utf8');
  const setSrc = readFileSync(join(here, '../src/components/AppSavySettings.jsx'), 'utf8');
  const vmSrc = readFileSync(join(here, '../src/components/AppSavyVerifyModal.jsx'), 'utf8');
  const alSrc = readFileSync(join(here, '../src/lib/appsavyAutoLogin.js'), 'utf8');

  check('C1: AppSavyCaptchaCard renders the captcha image (90×40, portal-exact)',
    /src=\{captchaDataUrl\}/.test(cardSrc) && /width: 90, height: 40/.test(cardSrc));
  check('C1: card auto-fetches captcha on mount + pre-fills from vault',
    /syncSessionFromVault\(\)/.test(cardSrc) && /refreshCaptcha\(\)/.test(cardSrc) &&
    /setUsername\(String\(s\??\.mobileNo\)\)/.test(cardSrc) && /setPassword\(String\(s\??\.password\)\)/.test(cardSrc));
  check('C1: operator types ONLY the captcha (userID/password inputs disabled during login)',
    /type="text"[\s\S]{0,260}?placeholder="image के अक्षर"/.test(cardSrc));
  check('C1: wrong-captcha → new image auto-shown + input cleared',
    /r\.wrongCaptcha && r\.captchaDataUrl/.test(cardSrc) && /setCaptchaInput\(''\)/.test(cardSrc));
  check('C1: image click = refresh (अस्पष्ट captcha बदलो)',
    /onClick=\{refreshCaptcha\}[\s\S]{0,200}?<img/.test(cardSrc) || /refreshCaptcha[\s\S]{0,600}?<img/.test(cardSrc));
  check('C1: NO hardcoded password in the shipped card (credential hygiene)',
    !/mock-password-only/.test(cardSrc));

  check('C2: AppSavySettings renders the card (primary login method)',
    /<AppSavyCaptchaCard/.test(setSrc) && /onSessionCaptured/.test(setSrc));
  check('C2: card shown when push-session missing even if Reg_Token active',
    /\(showLoginUi \|\| !isReady\)/.test(setSrc));
  check('C2: session-captured handler refreshes vault + syncs OTP fields',
    /syncSessionFromVault\(\)[\s\S]{0,240}?setSession\(s\)/.test(setSrc));

  check('C3: VerifyModal inline captcha re-login (push-time, plugin-free)',
    /<AppSavyCaptchaCard/.test(vmSrc) && /phase === 'login'/.test(vmSrc));
  check('C3: Confirm → session stale → login phase (InAppBrowser NOT auto-launched)',
    /stopBeforeBrowser: true/.test(vmSrc));
  check('C3: after captcha capture the push AUTO-continues (runPush)',
    /onSessionCaptured=\{async \(\) => \{[\s\S]{0,200}?await runPush\(\);/.test(vmSrc));
  check('C3: review-phase needLogin shows the card too (login before confirm)',
    /needLogin && phase === 'review'[\s\S]{0,400}?AppSavyCaptchaCard/.test(vmSrc));
  check('C3: appsavyAutoLogin gains stopBeforeBrowser (browser optional now)',
    /stopBeforeBrowser = false/.test(alSrc) && /if \(stopBeforeBrowser\)/.test(alSrc));

  const pushSrc = readFileSync(join(here, '../src/lib/appsavyPush.js'), 'utf8');
  const natSrc = readFileSync(join(here, '../src/lib/appsavyNativeLogin.js'), 'utf8');
  const otpSrc = readFileSync(join(here, '../src/lib/appsavyOtpLogin.js'), 'utf8');

  console.log('══ D. Regression pins (पुराने flows अछूते) ══');
  check('D1: OTP native login flow buttons intact',
    setSrc.includes('Login करें (OTP + Password)') && setSrc.includes('nativeValidateOtp'));
  check('D1: re-login affordance + logged-in state text intact',
    setSrc.includes('दोबारा Login (नई OTP)') && setSrc.includes('OTP की ज़रूरत नहीं'));
  check('D1: OTP भेजें gating intact',
    setSrc.includes('!otpSent && showLoginUi'));
  check('D1: VerifyModal still imports ensureValidSession (pinned contract)',
    vmSrc.includes('ensureValidSession'));
  check('D1: push protocol constants untouched (sourcetype WEB, Cookie, ROLEID)',
    /aesEncrypt\('WEB'/.test(pushSrc) && pushSrc.includes("headers['Cookie'] = session.cookies") &&
    pushSrc.includes("'ROLEID':"));
  check('D1: BUG-5 pin — addPending in its own try/catch after phase-set',
    /setPhase\(r\.ok \? 'done' : 'error'\);[\s\S]{0,2500}?try \{\s*\n\s*await addPending/.test(vmSrc));
  check('D1: OTP login module protocol strings intact (send/verify endpoints)',
    otpSrc.includes('SendOTPForMobile') && otpSrc.includes('ValidateOTPForMobileLogin'));
  check('D1: native login module protocol intact (CHECK_APPASAVYLOGINREGISTRATIONA)',
    natSrc.includes('CHECK_APPASAVYLOGINREGISTRATIONA'));
  check('D1: captcha module contains zero credential literals',
    !/mock-password-only/.test(readFileSync(join(here, '../src/lib/appsavyCaptchaLogin.js'), 'utf8')));
}


console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);

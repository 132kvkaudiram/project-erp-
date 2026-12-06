// APPSAVY NATIVE LOGIN (Tier-2.5) — live-verified protocol tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_appsavy_native_login.mjs
import assert from 'node:assert';

// Mock localStorage for Node.js test environment
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

import {
  normalizeMobile,
  javaHashCode,
  aes128,
  buildNativeHeaders,
  getDeviceIdentity,
  nativeValidateOtp,
  nativeLogin,
  nativeGetProjects,
  parseNativeResponse,
  getNativeSession,
  APPSAVY_API_BASE,
  NATIVE_BUILD_ID,
  _setHttpForTests,
  _resetHttpForTests,
  _setStoreForTests,
  _resetStoreForTests,
} from '../src/lib/appsavyNativeLogin.js';

import {
  syncSessionFromVault,
  _clearLocalForTests,
} from '../src/lib/appsavySessionVault.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

// ── mock transport ────────────────────────────────────────────
const calls = [];
let responses = [];
_setHttpForTests(async (method, url, { headers, body } = {}) => {
  const parsed = typeof body === 'string' ? JSON.parse(body) : (body ?? null);
  calls.push({ method, url, headers, body: parsed, rawBody: body });
  const next = responses.shift();
  if (!next) throw new Error(`unexpected HTTP call: ${method} ${url}`);
  return { ok: (next.status ?? 200) >= 200 && (next.status ?? 200) < 300, ...next };
});

// ── mock local store ──────────────────────────────────────────
const storeMap = new Map();
_setStoreForTests({
  get: async (k) => (storeMap.has(k) ? storeMap.get(k) : null),
  set: async (k, v) => { storeMap.set(k, v); },
});

console.log('── aes128 (v.b replica — verified vectors) ──────────');
{
  // Known vectors from the live portal (worklog Task-1 verification)
  const v = await aes128('WEB');
  check('AES("WEB") matches portal vector', v === 'tzoukK4N1FBlaVGohFL/oQ==', v);
  const r = await aes128('1940');
  check('AES("1940") matches portal vector', r === 'T7QJNtc0m4Fc4thYBR5zPw==', r);
  const empty = await aes128('');
  check('AES("") encrypts to a 24-char padded block', typeof empty === 'string' && empty.length === 24, empty);
}

console.log('── javaHashCode (IDENTIFIER_HASHCODE) ───────────────');
{
  check('hashCode("") = 0', javaHashCode('') === 0);
  check('hashCode("abc") = 96354 (Java reference)', javaHashCode('abc') === 96354);
  // The live device identity from today's verification: rawImei 182945755511
  check('hashCode("182945755511") = 853688077 (live-verified)', javaHashCode('182945755511') === 853688077);
}

console.log('── buildNativeHeaders (THE auth-filter fix) ─────────');
{
  const h = await buildNativeHeaders({ login: '9453043689', token: 'tok-1' });
  check('returns formId (camelCase key)', 'formId' in h);
  check('appsavylogin is AES (base64, ≠ plaintext)', h.appsavylogin === await aes128('9453043689'));
  check('token is AES', h.token === await aes128('tok-1'));
  check('sourcetype = AES("MOBILE")', h.sourcetype === await aes128('MOBILE'));
  // ★ The root-cause regression guards — plain values caused
  //   "Error in authentication" on every prior attempt:
  check('★ DEVICETYPE is AES-encrypted (NOT plain "Android")', h.DEVICETYPE === await aes128('Android') && h.DEVICETYPE !== 'Android', h.DEVICETYPE);
  check('★ BUILDID is AES-encrypted (NOT plain)', h.BUILDID === await aes128(NATIVE_BUILD_ID) && h.BUILDID !== NATIVE_BUILD_ID, h.BUILDID);
  check('★ version header present and plain "1"', h.version === '1');
  check('Content-Type json', /json/i.test(h['Content-Type']));
}

console.log('── getDeviceIdentity (zs4.c replica) ────────────────');
{
  storeMap.clear();
  const id = await getDeviceIdentity();
  check('rawImei is 12 digits', /^\d{12}$/.test(id.rawImei), id.rawImei);
  check('rawImei first digit 1-9', /^[1-9]/.test(id.rawImei));
  check('imeino is base64 (obfuscated)', /^[A-Za-z0-9+/]+={0,2}$/.test(id.imeino), id.imeino);
  check('identifierHashcode = Java hashCode(rawImei)', id.identifierHashcode === javaHashCode(id.rawImei));
  check('buildid = com.mobi.dds_iuv', id.buildid === NATIVE_BUILD_ID);
  const again = await getDeviceIdentity();
  check('identity persisted (same on re-read)', again.rawImei === id.rawImei && again.imeino === id.imeino);
}

console.log('── parseNativeResponse ──────────────────────────────');
{
  const p = parseNativeResponse('<RESULT><STATUS>4</STATUS><MESSAGE>Login successful</MESSAGE><TOKEN>abc-123</TOKEN><COUNT>0</COUNT></RESULT>');
  check('status parsed', p.status === '4');
  check('message parsed', p.message === 'Login successful');
  check('token parsed', p.token === 'abc-123');
  const e = parseNativeResponse('<RESULTS><RESULTMESSAGE>Error in authentication</RESULTMESSAGE></RESULTS>');
  check('RESULTMESSAGE error parsed', e.message === 'Error in authentication');
}

console.log('── nativeValidateOtp (ValidateOTPA) ─────────────────');
{
  storeMap.clear(); calls.length = 0; responses.length = 0;
  responses.push({ status: 200, text: '<RESULT><STATUS>0</STATUS><MESSAGE>OTP Verified </MESSAGE></RESULT>' });
  const r = await nativeValidateOtp('9453043689', '880008');
  check('STATUS=0 → ok (dex Z0: success is 0)', r.ok === true && r.registered === true, JSON.stringify(r));
  const c = calls[0];
  check('POST to /ValidateOTPA', c.url === `${APPSAVY_API_BASE}/ValidateOTPA`, c.url);
  check('body MOBILENO', c.body.MOBILENO === '9453043689');
  check('body OTP', c.body.OTP === '880008');
  check('body IMEINO = obfuscated identity', typeof c.body.IMEINO === 'string' && c.body.IMEINO.length > 10);
  check('body PROJECT_ID = "0" (string — server binding)', c.body.PROJECT_ID === '0');
  check('body IDENTIFIER_HASHCODE is a string', typeof c.body.IDENTIFIER_HASHCODE === 'string');
  check('request has encrypted DEVICETYPE header', c.headers.DEVICETYPE === await aes128('Android'));
  check('request has version "1" header', c.headers.version === '1');

  responses.push({ status: 200, text: '<RESULT><STATUS>1</STATUS><MESSAGE>Invalid OTP</MESSAGE></RESULT>' });
  const bad = await nativeValidateOtp('9453043689', '000000');
  check('wrong OTP → ok=false with message', bad.ok === false && /Invalid/i.test(bad.message));

  const short = await nativeValidateOtp('9453043689', '12');
  check('short OTP rejected client-side', short.ok === false && /OTP/.test(short.message));
}

console.log('── nativeLogin (CHECK_APPASAVYLOGINREGISTRATIONA) ───');
{
  storeMap.clear(); calls.length = 0; responses.length = 0;
  await _clearLocalForTests();
  responses.push({
    status: 200,
    text: '<RESULT><STATUS>4</STATUS><MESSAGE>Login successful</MESSAGE><TOKEN>2a728888-63b3-46ec-8ae1-7f0c2e2c0540</TOKEN><COUNT>0</COUNT></RESULT>',
  });
  const r = await nativeLogin('9453043689', 'Admin@123');
  check('STATUS=4 + TOKEN → ok with regToken', r.ok === true && r.regToken === '2a728888-63b3-46ec-8ae1-7f0c2e2c0540', JSON.stringify(r));
  const c = calls[0];
  check('POST to /CHECK_APPASAVYLOGINREGISTRATIONA', c.url === `${APPSAVY_API_BASE}/CHECK_APPASAVYLOGINREGISTRATIONA`);
  check('body APPSAVYLOGIN = mobile', c.body.APPSAVYLOGIN === '9453043689');
  check('body MOBILENO = mobile', c.body.MOBILENO === '9453043689');
  check('body PASSWORD is AES (never plaintext)', c.body.PASSWORD === await aes128('Admin@123') && c.body.PASSWORD !== 'Admin@123');
  check('body BUILDID plain in body (per zl3.b)', c.body.BUILDID === NATIVE_BUILD_ID);
  check('headers: encrypted DEVICETYPE + BUILDID + version', c.headers.DEVICETYPE === await aes128('Android') && c.headers.BUILDID === await aes128(NATIVE_BUILD_ID) && c.headers.version === '1');

  // session persisted locally
  const st = await getNativeSession();
  check('native session saved locally (regToken + mobile)', st?.regToken === '2a728888-63b3-46ec-8ae1-7f0c2e2c0540' && st?.mobileNo === '9453043689');
  // vault shares it
  const vault = await syncSessionFromVault();
  check('vault has regToken (shared across devices)', vault?.regToken === '2a728888-63b3-46ec-8ae1-7f0c2e2c0540');
  check('vault has mobileNo + password (silent re-login)', vault?.mobileNo === '9453043689' && vault?.password === 'Admin@123');

  // failure paths
  responses.push({ status: 200, text: '<RESULTS><RESULTMESSAGE>Error in authentication</RESULTMESSAGE></RESULTS>' });
  const auth = await nativeLogin('9453043689', 'WrongPass1@');
  check('★ "Error in authentication" → friendly password hint (regression)', auth.ok === false && /password check/i.test(auth.message), auth.message);

  responses.push({ status: 200, text: '<RESULT><STATUS>0</STATUS><MESSAGE>bad</MESSAGE></RESULT>' });
  const st0 = await nativeLogin('9453043689', 'Admin@123');
  check('STATUS≠4 → fail', st0.ok === false);

  responses.push({ status: 401, text: 'Unauthorized' });
  const http401 = await nativeLogin('9453043689', 'Admin@123');
  check('HTTP 401 → fail with status', http401.ok === false && /401/.test(http401.message));

  const shortPw = await nativeLogin('9453043689', 'abc');
  check('short password rejected client-side', shortPw.ok === false);
}

console.log('── nativeGetProjects (GetProjectsA) ─────────────────');
{
  storeMap.clear(); calls.length = 0; responses.length = 0;
  await storeMap.set('appsavy_native_session', { mobileNo: '9453043689', regToken: 'tok-xyz' });
  responses.push({
    status: 200,
    text: '<RESULT><PROJECT><PROJECTID>324</PROJECTID><APPLICATIONNAME>Substation Information System</APPLICATIONNAME></PROJECT></RESULT>',
  });
  const r = await nativeGetProjects();
  check('project XML parsed → ok', r.ok === true, JSON.stringify(r));
  check('projects list extracted', r.projects?.[0] === '324');
  const c = calls[0];
  check('POST to /GetProjectsA', c.url === `${APPSAVY_API_BASE}/GetProjectsA`);
  check('body APPVERSION = 50 as NUMBER (dex Integer)', c.body.APPVERSION === 50 && typeof c.body.APPVERSION === 'number');
  check('body USERIDENTIFIER = imeino', typeof c.body.USERIDENTIFIER === 'string' && c.body.USERIDENTIFIER.length > 10);
  check('body SOURCE = "Android"', c.body.SOURCE === 'Android');
  check('body APPID', c.body.APPID === NATIVE_BUILD_ID);
  check('token header = AES(regToken)', c.headers.token === await aes128('tok-xyz'));

  responses.push({ status: 200, text: 'Error in authentication' });
  const bad = await nativeGetProjects();
  check('auth error → re-login hint', bad.ok === false && /re-login/i.test(bad.message));

  storeMap.delete('appsavy_native_session'); // simulate fresh install
  const none = await nativeGetProjects();
  check('no session → prompt to login', none.ok === false && /login/i.test(none.message));
}

console.log('── module hygiene ───────────────────────────────────');
{
  check('APPSAVY_API_BASE points at the AppsavyServices bridge (T79/T48: 1912.uppcl.org new casing)', APPSAVY_API_BASE.endsWith('/api/AppsavyServices'));
  check('normalizeMobile re-exported', normalizeMobile('+91 94530 43689') === '9453043689');
}

_resetHttpForTests();
_resetStoreForTests();

console.log(`\n═══════ native-login: ${pass} passed, ${fail} failed ═══════`);
process.exit(fail ? 1 : 0);

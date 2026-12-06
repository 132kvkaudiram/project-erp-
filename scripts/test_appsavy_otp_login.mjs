// APPSAVY OTP LOGIN (Tier-2.4) — live-verified protocol tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_appsavy_otp_login.mjs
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
  sendOtp,
  verifyOtp,
  parseSessionFromHtml,
  APPSAVY_PORTAL,
  OTP_BUILD_ID,
  PORTAL_DESKTOP_UA,
  _setHttpForTests,
  _resetHttpForTests,
  _setRsaForTests,
  _resetRsaForTests,
  _resetPortalJarForTests,
  _portalJarForTests,
} from '../src/lib/appsavyOtpLogin.js';

import {
  syncSessionFromVault,
  _clearLocalForTests,
  _setCacheForTests,
} from '../src/lib/appsavySessionVault.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

// ── test plumbing ─────────────────────────────────────────────
const calls = [];
let mockResponses = []; // FIFO queue of {status, text, headers}

function enqueue(resp) { mockResponses.push(resp); }

_setHttpForTests(async (method, url, { headers, body } = {}) => {
  calls.push({ method, url, headers, body });
  const next = mockResponses.shift();
  if (!next) throw new Error(`unexpected HTTP call: ${method} ${url}`);
  return { ok: (next.status ?? 200) >= 200 && (next.status ?? 200) < 300, ...next };
});

const CHALLENGE = {
  status: 200,
  text: JSON.stringify({
    publicKey: 'FAKEKEYBASE64==',
    nonce: 'nonce-123',
    timestamp: '1750000000000',
  }),
};

// RSA mock — records the plaintext, returns fake ciphertext
let rsaSeen = [];
_setRsaForTests(async (publicKeyB64, plaintext) => {
  rsaSeen.push({ publicKeyB64, plaintext });
  return 'RSA(' + plaintext + ')';
});

async function resetEnv() {
  calls.length = 0;
  mockResponses.length = 0;
  rsaSeen = [];
  _resetPortalJarForTests(); // ★ Tier-2.6: persistent portal jar resets per test
  await _clearLocalForTests();
  _setCacheForTests(null);
}

const SEED_PAGE = { status: 200, text: '<html><body>login page</body></html>' };

console.log('── normalizeMobile ─────────────────────────────────');
check('10-digit local passes through', normalizeMobile('9453043689') === '9453043689');
check('+91 prefix stripped', normalizeMobile('+919453043689') === '9453043689');
check('91 prefix stripped (no plus)', normalizeMobile('919453043689') === '9453043689');
check('leading 0 stripped', normalizeMobile('09453043689') === '9453043689');
check('spaces/dashes removed', normalizeMobile('94530 43-689') === '9453043689');
check('9-digit rejected', normalizeMobile('945304368') === '');
check('empty rejected', normalizeMobile('') === '');
check('null rejected', normalizeMobile(null) === '');

console.log('── sendOtp — request construction ──────────────────');
await resetEnv();
enqueue(SEED_PAGE); // ★ jar empty → seedLoginPage fires first
enqueue(CHALLENGE);
enqueue({ status: 200, text: JSON.stringify({ Status: '1', Message: '', DtTemp: 'True' }) });
const s1 = await sendOtp('9453043689');

check('sendOtp ok', s1.ok === true, JSON.stringify(s1));
check('sendOtp returns normalized mobile', s1.mobile === '9453043689');
check('3 HTTP calls fired (seed + challenge + send)', calls.length === 3, `got ${calls.length}`);
check('seed GET /UserAccounts/Login (session-affinity, live lesson)',
  calls[0].method === 'GET' && /\/UserAccounts\/Login$/.test(calls[0].url), calls[0]?.url);
check('challenge GET /auth/challenge', calls[1].method === 'GET' && calls[1].url === `${APPSAVY_PORTAL}/auth/challenge`);
check('send POST SendOTPForMobile', calls[2].method === 'POST' && /\/UserAccounts\/SendOTPForMobile$/.test(calls[2].url));
check('form-urlencoded content-type', /application\/x-www-form-urlencoded/i.test(calls[2].headers['Content-Type'] || ''));
check('body has encryptedPayload field', /^encryptedPayload=/.test(calls[2].body || ''));
check('body decodes to the RSA ciphertext',
  new URLSearchParams(calls[2].body || '').get('encryptedPayload') === 'RSA(9453043689|' + OTP_BUILD_ID + '|nonce-123|1750000000000)',
  calls[2].body);

console.log('── sendOtp — payload + normalization ───────────────');
check('RSA payload = mobile|buildId|nonce|timestamp',
  rsaSeen.length === 1 && rsaSeen[0].plaintext === '9453043689|' + OTP_BUILD_ID + '|nonce-123|1750000000000',
  JSON.stringify(rsaSeen));
check('RSA got portal public key', rsaSeen[0]?.publicKeyB64 === 'FAKEKEYBASE64==');

await resetEnv();
enqueue(SEED_PAGE);
enqueue(CHALLENGE);
enqueue({ status: 200, text: JSON.stringify({ Status: '1' }) });
const s2 = await sendOtp('+91 94530 43689'); // messy input
check('messy +91 input auto-normalized in payload',
  rsaSeen[0]?.plaintext.startsWith('9453043689|' + OTP_BUILD_ID),
  JSON.stringify(rsaSeen));

await resetEnv();
const s3 = await sendOtp('12345'); // invalid — no HTTP fired
check('invalid mobile → no HTTP calls, hindi error', s3.ok === false && calls.length === 0 && /10 अंक/.test(s3.message));

await resetEnv();
enqueue(SEED_PAGE);
enqueue(CHALLENGE);
enqueue({ status: 200, text: JSON.stringify({ Status: '0', Message: 'Some error occered' }) });
const s4 = await sendOtp('9453043689');
check('server Status=0 → ok:false + server message', s4.ok === false && s4.message === 'Some error occered');

console.log('── verifyOtp — session affinity (send→verify same jar) ──');
// ★ LIVE LESSON 04-Sep-2026: the login mark binds to the ASP.NET session
// seeded at sendOtp — verify MUST POST with those cookies.
const FAKE_HTML = `
  <html><body>
  <input type="hidden" id="xcode" value="56d174e2-1111-2222-3333-444455556666" />
  <script> var IUVLOGIN = '9453043689'; var ROLE_ID = '1940';
          var PROJECT_ID = '324'; var COMPANY_ID = '64'; </script>
  </body></html>`;
await resetEnv();
const SEED_WITH_COOKIE = {
  ...SEED_PAGE,
  headers: { 'set-cookie': ['.AspNetCore.Session=SEED1; path=/'] },
};
enqueue(SEED_WITH_COOKIE); // send: seed (sets a session cookie)
enqueue(CHALLENGE);        // send: challenge
enqueue({ status: 200, text: JSON.stringify({ Status: '1' }) }); // send: dispatch
await sendOtp('9453043689');
check('sendOtp seeded the persistent jar',
  _portalJarForTests().get('.AspNetCore.Session') === 'SEED1');
enqueue(CHALLENGE); // verify: challenge
enqueue({
  status: 200,
  text: JSON.stringify({ Status: '1', Message: '', Action: '', FormsID: 13905, FormFormats: 'N' }),
  headers: { 'set-cookie': ['.AspNetCore.Session=VERIFY1; path=/'] },
});
enqueue({ status: 200, text: FAKE_HTML, headers: {} });
const v0 = await verifyOtp('9453043689', '654321');
check('affinity flow verify ok', v0.ok === true, JSON.stringify(v0));
const verifyCall = calls.find(c => /ValidateOTPForMobileLogin$/.test(c.url));
check('verify POST carries the SEEDED session cookie',
  /AspNetCore\.Session=SEED1/.test(verifyCall?.headers?.Cookie || ''), verifyCall?.headers?.Cookie || '');
check('verify response cookies merged into the jar',
  _portalJarForTests().get('.AspNetCore.Session') === 'VERIFY1');
check('page GET uses DESKTOP UA (mobile UA → 302 Logout, live lesson)',
  (() => { const pg = calls.find(c => /UI\/Form\?FormId=13905$/.test(c.url)); return pg?.headers?.['User-Agent'] === PORTAL_DESKTOP_UA; })());

console.log('── verifyOtp — happy path (JSON + page harvest) ────');
await resetEnv();
enqueue(CHALLENGE);
enqueue({
  status: 200,
  text: JSON.stringify({ Status: '1', Message: '', Action: '', FormsID: 13905, FormFormats: 'N' }),
  headers: { 'set-cookie': ['.AspNetCore.Session=CfDJ8abc; path=/; httponly=true', 'XSRF-TOKEN=CfDJ8xyz; path=/'] },
});
enqueue({ status: 200, text: FAKE_HTML, headers: {} });

const v1 = await verifyOtp('9453043689', '876899');
check('verifyOtp ok', v1.ok === true, JSON.stringify(v1));
check('3 HTTP calls (challenge + verify + page)', calls.length === 3, `got ${calls.length}`);
check('verify POST ValidateOTPForMobileLogin', /\/UserAccounts\/ValidateOTPForMobileLogin$/.test(calls[1].url));
check('RSA verify payload = mobile|otp|nonce|timestamp',
  rsaSeen[0]?.plaintext === '9453043689|876899|nonce-123|1750000000000', JSON.stringify(rsaSeen));
check('page fetched at FormsID', calls[2].url === `${APPSAVY_PORTAL}/UI/Form?FormId=13905`);
check('page request carries session cookie',
  /AspNetCore\.Session=CfDJ8abc/.test(calls[2].headers?.Cookie || ''), calls[2].headers?.Cookie || '');

check('session token = xcode', v1.session?.token === '56d174e2-1111-2222-3333-444455556666');
check('session iuvLogin harvested', v1.session?.iuvLogin === '9453043689');
check('session roleId harvested', v1.session?.roleId === '1940');
check('session cookies string built', v1.session?.cookies === '.AspNetCore.Session=CfDJ8abc; XSRF-TOKEN=CfDJ8xyz');
check('session saved to vault', (await syncSessionFromVault())?.token === '56d174e2-1111-2222-3333-444455556666');

console.log('── verifyOtp — Capacitor auto-followed redirect (HTML) ─');
await resetEnv();
enqueue(CHALLENGE);
enqueue({ status: 200, text: FAKE_HTML, headers: { 'set-cookie': 'sid=1' } });
const v2 = await verifyOtp('9453043689', '111222');
check('HTML response → session parsed directly', v2.ok === true && v2.session?.token === '56d174e2-1111-2222-3333-444455556666');

console.log('── verifyOtp — failure modes ────────────────────────');
await resetEnv();
enqueue(CHALLENGE);
enqueue({ status: 200, text: JSON.stringify({ Status: '0', Message: 'Information Mismatch or Invalid/Expired OTP' }) });
const v3 = await verifyOtp('9453043689', '000000');
check('Status=0 → ok:false + server message', v3.ok === false && /Information Mismatch/.test(v3.message));

await resetEnv();
const v4 = await verifyOtp('9453043689', '12'); // bad OTP length, no HTTP
check('short OTP rejected client-side', v4.ok === false && calls.length === 0 && /4-8 अंक/.test(v4.message));

await resetEnv();
const v5 = await verifyOtp('9453', '876899'); // bad mobile, no HTTP
check('bad mobile rejected client-side', v5.ok === false && calls.length === 0);

console.log('── parseSessionFromHtml edge cases ─────────────────');
const p1 = parseSessionFromHtml('');
check('empty html → all empty', !p1.xcode && !p1.iuvLogin && !p1.roleId);
const p2 = parseSessionFromHtml(`<input value="GUID-1" id="xcode" type="hidden"/>`);
check('xcode value-before-id order also matched', p2.xcode === 'GUID-1');
const p3 = parseSessionFromHtml(`<script>var xcode = 'GUID-2'; var ROLE_ID = 1940;</script>`);
check('xcode as JS var matched', p3.xcode === 'GUID-2');
check('ROLE_ID numeric matched', p3.roleId === '1940');
const p4 = parseSessionFromHtml(`<script>var key='8080808080808080'; var iv='8080808080808080';</script>`);
check('aes key/iv harvested when present', p4.aesKey === '8080808080808080' && p4.aesIv === '8080808080808080');

console.log('── set-cookie header shape tolerance ───────────────');
await resetEnv();
enqueue(CHALLENGE);
enqueue({
  status: 200,
  text: JSON.stringify({ Status: '1', FormsID: 13905 }),
  headers: { 'Set-Cookie': 'A=1; path=/, B=2; path=/' }, // capital + comma-joined
});
enqueue({ status: 200, text: FAKE_HTML });
const v6 = await verifyOtp('9453043689', '123456');
check('capital Set-Cookie + comma-joined parsed', v6.session?.cookies === 'A=1; B=2', v6.session?.cookies);

// ── summary ───────────────────────────────────────────────────
_resetHttpForTests();
_resetRsaForTests();
console.log(`\n${'─'.repeat(50)}`);
console.log(`RESULT: ${pass} pass, ${fail} fail / ${pass + fail} total`);
process.exit(fail ? 1 : 0);

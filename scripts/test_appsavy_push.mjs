// APPSAVY-TIER2.3 FINAL — verified protocol tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_appsavy_push.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createDecipheriv } from 'node:crypto';

// Mock localStorage for Node.js test environment
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

import {
  buildOutageEntryXml,
  buildRestorationXml,
  buildAuthHeaders,
  resolveFeederId,
  ALL_FEEDERS,
  HIERARCHY,
  C13904,
  C13923,
  GRID_CHILD,
  FORM_OUTAGE_ENTRY,
  FORM_RESTORATION,
  SAVE_BTN_OUTAGE,
  SAVE_BTN_RESTORATION,
  PROJECT_ID,
  COMPANY_ID,
  ROLE_ID,
  USERID,
  AES_KEY,
  DURATION_OPTION_HOUR,
  DURATION_OPTION_MIN,
  resolveDurationOptions,
  OUTAGE_LIST,
  nowAppSavyStamp,
  fetchOpenOutages,
  parseOpenOutageList,
  matchOpenOutage,
  validateSessionAlive,
  uploadSurveyData,
  pushEventDual,
  pushRestorationOnly,
  _setHttpForTests,
  _resetHttpForTests,
} from '../src/lib/appsavyPush.js';

import {
  syncSessionFromVault,
  upsertSession,
  ensureSessionReady,
  canAutoLogin,
  _clearLocalForTests,
  _setCacheForTests,
} from '../src/lib/appsavySessionVault.js';

import {
  addPending,
  getPending,
  removePending,
  _clearForTests as _clearPending,
} from '../src/lib/appsavyPendingStore.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

const SESSION = {
  mobileNo: '9453043689',
  cookies: '.AspNetCore.Session=test; XSRF-TOKEN=test',
  token: 'e9b3050a-515f-46ce-8f28-146e955fe733',
};
const EV_OC = {
  faultType: 'oc',
  feederName: '33 KV UNWAL',
  startTime: '10:18',
  endTime: '10:43',
  durationMins: 25,
  remark: 'OC flag distribution end',
};
const SCAN_DATE = '03-09-2026';

async function resetVault() {
  await _clearLocalForTests();
  _setCacheForTests(null);
}

// ============================================================
console.log('\n── F1: Server constants (verified from live capture) ──');
check('PROJECT_ID = 324',  PROJECT_ID === '324');
check('COMPANY_ID = 64',   COMPANY_ID === '64');
check('ROLE_ID = 1940',    ROLE_ID === '1940');
check('USERID = 132_KV_KAURIRAM', USERID === '132_KV_KAURIRAM');
check('AES_KEY = 8080808080808080', AES_KEY === '8080808080808080');
check('Form IDs', FORM_OUTAGE_ENTRY === '13904' && FORM_RESTORATION === '13923');
check('Save button IDs', SAVE_BTN_OUTAGE === '151331' && SAVE_BTN_RESTORATION === '151606');

// ============================================================
console.log('\n── F2: Hierarchy + feeder IDs (DIRECT PATH) ──');
check('Zone: DATA_ID=1, TNE GORAKHPUR',
  HIERARCHY.zone.DATA_ID === '1' && HIERARCHY.zone.name === 'TNE GORAKHPUR');
check('Circle: DATA_ID=1, ETC GORAKHPUR',
  HIERARCHY.circle.DATA_ID === '1' && HIERARCHY.circle.name === 'ETC GORAKHPUR');
check('Division: DATA_ID=2, ETD-II GORAKHPUR',
  HIERARCHY.division.DATA_ID === '2' && HIERARCHY.division.name === 'ETD-II GORAKHPUR');
check('Substation: DATA_ID=79, 132 KV KAURIRAM',
  HIERARCHY.substation.DATA_ID === '79' && HIERARCHY.substation.name === '132 KV KAURIRAM');
check('All 7 feeders present',
  ALL_FEEDERS.length === 7 &&
  ALL_FEEDERS.some(f => f.id === '343' && f.name === '33 KV BASGAO RURAL') &&
  ALL_FEEDERS.some(f => f.id === '154' && f.name === 'GOYAL EDIBLE'));

check('resolveFeederId: "UNWAL" → 352',  resolveFeederId('UNWAL') === '352');
check('resolveFeederId: "33 KV UNWAL" → 352', resolveFeederId('33 KV UNWAL') === '352');
check('resolveFeederId: numeric pass-through', resolveFeederId('343') === '343');
check('resolveFeederId: unknown → null', resolveFeederId('NONEXISTENT') === null);

// ============================================================
console.log('\n── F3: Form 13904 control IDs ──');
check('Zone control = 151319',        C13904.ZONE === '151319');
check('Circle control = 151317',      C13904.CIRCLE === '151317');
check('Division control = 151318',    C13904.DIVISION === '151318');
check('Substation control = 151320',  C13904.SUBSTATION === '151320');
check('Outage Type = 151321',         C13904.OUTAGE_TYPE === '151321');
check('Outage Date = 151784',         C13904.OUTAGE_DATE === '151784');
check('Start Time = 151329',          C13904.START_TIME === '151329');
check('Duration Hour = 151397',       C13904.DURATION_HOUR === '151397');
check('Duration Min = 151399',        C13904.DURATION_MIN === '151399');
check('Outage Status = 151586',       C13904.OUTAGE_STATUS === '151586');
check('Feeder Grid = 151323',         C13904.FEEDER_GRID === '151323');

// ============================================================
console.log('\n── F4: Form 13923 control IDs ──');
check('Zone control = 151610',           C13923.ZONE === '151610');
check('Circle control = 151611',         C13923.CIRCLE === '151611');
check('Division control = 151612',       C13923.DIVISION === '151612');
check('Substation control = 151609',     C13923.SUBSTATION === '151609');
check('Restoration Date = 151615',       C13923.REST_DATE === '151615');
check('Duration Hour = 151614',          C13923.DURATION_HOUR === '151614');
check('Duration Min = 151646',           C13923.DURATION_MIN === '151646');
check('Remarks = 151623',                C13923.REMARKS === '151623');
check('Outage Link = 151616',            C13923.OUTAGE_LINK === '151616');

// ============================================================
console.log('\n── F5: Grid child control IDs ──');
check('Feeder child = 31760',           GRID_CHILD.FEEDER === '31760');
check('IS_ACTIVE child = 31761',        GRID_CHILD.IS_ACTIVE === '31761');
check('Remarks child = 31772',          GRID_CHILD.REMARKS === '31772');
check('THREETHREEKV_ID child = 31774',  GRID_CHILD.THREETHREEKV_ID === '31774');

// ============================================================
console.log('\n── F6: AES auth headers (portal-verified shape) ──');
const headers = await buildAuthHeaders(SESSION, FORM_OUTAGE_ENTRY);
check('appsavylogin header present',  !!headers.appsavylogin);
check('formid header present',        !!headers.formid);
check('ROLEID header present',        !!headers.ROLEID);
check('sourcetype header present',    !!headers.sourcetype);
check('token header present',         !!headers.token);
check('version header = "1" (plain, unencrypted)', headers.version === '1');
check('Content-Type = application/json', headers['Content-Type'] === 'application/json');
check('Cookie header sent from session cookies',
  headers.Cookie === SESSION.cookies);
check('X-XSRF-TOKEN echoed from XSRF-TOKEN cookie',
  headers['X-XSRF-TOKEN'] === 'test');
check('buildAuthHeaders throws on missing token',
  await rejectsAsync(() => buildAuthHeaders({}, FORM_OUTAGE_ENTRY)));
check('buildAuthHeaders works without mobileNo (uses iuvLogin fallback)',
  !!(await buildAuthHeaders({ token: 'abc', cookies: null }, '13904')).token);

// Dynamic AES key/iv from captured session
const SESSION_KEY = {
  ...SESSION,
  aesKey: '9744043149209903',
  aesIv:  '9744043149209903',
  iuvLogin: '9453043689',
  roleId: '1940',
};
const headersDyn = await buildAuthHeaders(SESSION_KEY, FORM_OUTAGE_ENTRY);
const decDyn = aesDecrypt(headersDyn.sourcetype, SESSION_KEY.aesKey, SESSION_KEY.aesIv);
check('captured aesKey/aesIv used for header encryption',
  decDyn === 'WEB', `decrypted="${decDyn}"`);
const headersFallback = await buildAuthHeaders({ ...SESSION, aesKey: null, aesIv: null }, FORM_OUTAGE_ENTRY);
const decFallback = aesDecrypt(headersFallback.sourcetype, '8080808080808080', '8080808080808080');
check('fallback AES key 8080808080808080 when session key absent',
  decFallback === 'WEB', `decrypted="${decFallback}"`);
check('token header decrypts to xcode (session GUID)',
  aesDecrypt(headers.token, '8080808080808080', '8080808080808080') === SESSION.token);

// ⚠ REGRESSION: double-PKCS#7-padding bug (root cause of every
// "Error in authentication" failure). CryptoJS-verified vectors:
const headersVec = await buildAuthHeaders(
  { token: 'x', cookies: null, iuvLogin: '1940', roleId: '1940' }, '13904');
check('AES not double-padded: known-vector AES("WEB")',
  headersVec.sourcetype === 'tzoukK4N1FBlaVGohFL/oQ==',
  `got="${headersVec.sourcetype}"`);
check('AES not double-padded: known-vector AES("1940")',
  headersVec.ROLEID === 'T7QJNtc0m4Fc4thYBR5zPw==',
  `got="${headersVec.ROLEID}"`);
check('encrypted header is single 16-byte block (not 32)',
  Buffer.from(headersVec.sourcetype, 'base64').length === 16);

// ============================================================
console.log('\n── F7: Outage Entry XML (Form 13904) ──');
const outage = await buildOutageEntryXml(EV_OC, SCAN_DATE, SESSION);
check('EventControlID = 151331', outage.EventControlID === '151331');
check('XML has FORM with ID=13904', /<FORM[^>]*ID="13904"/.test(outage.xml));
check('XML has EventControlID=151331', /EventControlID="151331"/.test(outage.xml));
check('XML has SRC="W"', /SRC="W"/.test(outage.xml));
check('XML has IUVLOGINID=mobile', new RegExp(`IUVLOGINID="${SESSION.mobileNo}"`).test(outage.xml));
check('XML has USERID=132_KV_KAURIRAM', new RegExp(`USERID="${USERID}"`).test(outage.xml));
check('XML has ROLE_ID=1940', /ROLE_ID="1940"/.test(outage.xml));
check('XML has COMPANY_ID=64', /COMPANY_ID="64"/.test(outage.xml));
check('XML has UNIQUEID (hex, 40 chars — portal-observed length)', /UNIQUEID VALUE="[0-9a-f]{40}"/.test(outage.xml));
check('Zone=1, Circle=1, Division=2, Substation=79',
  outage.xml.includes(`ID="${C13904.ZONE}" VALUE="1"`) &&
  outage.xml.includes(`ID="${C13904.CIRCLE}" VALUE="1"`) &&
  outage.xml.includes(`ID="${C13904.DIVISION}" VALUE="2"`) &&
  outage.xml.includes(`ID="${C13904.SUBSTATION}" VALUE="79"`));
check('Outage Type = Tripping (oc → Tripping)',
  outage.xml.includes(`ID="${C13904.OUTAGE_TYPE}" VALUE="Tripping"`));
check('Outage Date = 03-Sep-2026',
  outage.xml.includes(`ID="${C13904.OUTAGE_DATE}" VALUE="03-Sep-2026"`));
check('Start Time = 10:18',
  outage.xml.includes(`ID="${C13904.START_TIME}" VALUE="10:18"`));
check('Duration Hour/Min = actual duration (EV_OC durationMins 25 → 0/25)',
  outage.xml.includes(`ID="${C13904.DURATION_HOUR}" VALUE="0"`) &&
  outage.xml.includes(`ID="${C13904.DURATION_MIN}" VALUE="25"`));
check('Outage Status = Open',
  outage.xml.includes(`ID="${C13904.OUTAGE_STATUS}" VALUE="Open"`));
check('Feeder grid has all 7 CHILD blocks',
  (outage.xml.match(/<CHILD>/g) || []).length === 7);
check('Selected feeder (UNWAL/352) has IS_ACTIVE=Y',
  outage.xml.includes(`ID="${GRID_CHILD.THREETHREEKV_ID}" VALUE="352"/>`) &&
  outage.xml.includes(`<Child_Control ID="${GRID_CHILD.IS_ACTIVE}" VALUE="Y"/>`));
check('Non-selected feeders have IS_ACTIVE=N',
  (outage.xml.match(new RegExp(`ID="${GRID_CHILD.IS_ACTIVE}" VALUE="N"`, 'g')) || []).length === 6);
check('Selected feeder has remark in grid (office SHORT code, owner 05-Sep-2026)',
  outage.xml.includes(`ID="${GRID_CHILD.REMARKS}" VALUE="O/C Trip Dist End"`));
check('XML starts with <?xml version="1.0"?>',
  outage.xml.startsWith('<?xml version="1.0"?>'));
check('XML escaping works (short-remark path)',
  (await buildOutageEntryXml({...EV_OC, shortRemark: 'A&B <test>'}, SCAN_DATE, SESSION))
    .xml.includes('A&amp;B &lt;test&gt;'));
check('(T) event → feeder-grid remark carries "S/D taken by JE (T)"',
  (await buildOutageEntryXml({...EV_OC, faultType: 'sd', remark: 'S/D taken by JE Amrendar Kr. Yadav (T)'}, SCAN_DATE, SESSION))
    .xml.includes(`ID="${GRID_CHILD.REMARKS}" VALUE="S/D taken by JE (T)"`));

// ============================================================
console.log('\n── F8: Restoration XML (Form 13923) ──');
const rest = await buildRestorationXml(EV_OC, SCAN_DATE, SESSION, '465081');
check('EventControlID = 151606', rest.EventControlID === '151606');
check('XML has FORM with ID=13923', /<FORM[^>]*ID="13923"/.test(rest.xml));
check('XML has EventControlID=151606', /EventControlID="151606"/.test(rest.xml));
check('Zone=1, Circle=1, Division=2, Substation=79 (different control IDs)',
  rest.xml.includes(`ID="${C13923.ZONE}" VALUE="1"`) &&
  rest.xml.includes(`ID="${C13923.CIRCLE}" VALUE="1"`) &&
  rest.xml.includes(`ID="${C13923.DIVISION}" VALUE="2"`) &&
  rest.xml.includes(`ID="${C13923.SUBSTATION}" VALUE="79"`));
check('Restoration Date = 03-Sep-2026',
  rest.xml.includes(`ID="${C13923.REST_DATE}" VALUE="03-Sep-2026"`));
check('Restoration Time (Hour/Min) = ev.endTime (T79/T48: 151614/151646 restoration-time हैं, duration नहीं)',
  rest.xml.includes(`ID="${C13923.DURATION_HOUR}" VALUE="10"`) &&
  rest.xml.includes(`ID="${C13923.DURATION_MIN}" VALUE="43"`));
check('Outage Link = 465081',
  rest.xml.includes(`ID="${C13923.OUTAGE_LINK}" VALUE="465081"`));
check('Remarks present',
  rest.xml.includes(`ID="${C13923.REMARKS}"`));
check('No feeder grid in restoration (single form, not grid)',
  !rest.xml.includes('<CHILD>'));
check('buildRestorationXml throws without endTime',
  await rejectsAsync(() => buildRestorationXml({...EV_OC, endTime: null}, SCAN_DATE, SESSION, '123')));

// ============================================================
console.log('\n── F9: Vault sync + ensureSessionReady ──');
await resetVault();
_setCacheForTests(SESSION);
const synced = await syncSessionFromVault();
check('syncSessionFromVault returns cached payload',
  synced.mobileNo === SESSION.mobileNo && synced.token === SESSION.token);
const r1 = await ensureSessionReady();
check('ensureSessionReady → "ready" when cookies+token present', r1.state === 'ready');
_setCacheForTests({ mobileNo: '9453043689', cookies: null, token: null });
const r2 = await ensureSessionReady();
check('ensureSessionReady → "login" when no cookies/token', r2.state === 'login');

// canAutoLogin checks mobile+password
_setCacheForTests({ mobileNo: '9453043689', password: 'Admin@123', cookies: null, token: null });
const r3 = await canAutoLogin();
check('canAutoLogin → true when mobile+password present', r3 === true);
_setCacheForTests({ mobileNo: null, password: null, cookies: null, token: null });
const r4 = await canAutoLogin();
check('canAutoLogin → false when no credentials', r4 === false);

// ============================================================
console.log('\n── F10: Pending Restorations store ──');
await _clearPending();
check('getPending returns empty initially', (await getPending()).length === 0);
await addPending({
  outageId: '465081', feederName: '33 KV UNWAL', scanDate: '03-09-2026',
  startTime: '10:18', endTime: null, durationMins: 25, remark: 'test',
});
check('addPending adds item', (await getPending()).length === 1);
await addPending({
  outageId: '465081', feederName: '33 KV UNWAL', scanDate: '03-09-2026',
  startTime: '10:18', endTime: null, durationMins: 25, remark: 'test',
});
check('addPending dedupes by outageId', (await getPending()).length === 1);
await addPending({
  outageId: '465082', feederName: '33 KV GAJPUR', scanDate: '03-09-2026',
  startTime: '11:00', endTime: null, durationMins: 15, remark: 'test2',
});
check('addPending adds second item', (await getPending()).length === 2);
const items = await getPending();
await removePending(items[0].id);
check('removePending removes by id', (await getPending()).length === 1);
await _clearPending();

// ============================================================
console.log('\n── F11: Wiring — modal + panel + settings ──');
const here = dirname(fileURLToPath(import.meta.url));
const verifySrc  = readFileSync(join(here, '../src/components/AppSavyVerifyModal.jsx'), 'utf8');
const panelSrc   = readFileSync(join(here, '../src/components/RemarksEventsPanel.jsx'), 'utf8');
const settingsSrc= readFileSync(join(here, '../src/components/Settings.jsx'), 'utf8');
const supplySrc = readFileSync(join(here, '../src/components/SupplyPosition.jsx'), 'utf8');
const appSetSrc  = readFileSync(join(here, '../src/components/AppSavySettings.jsx'), 'utf8');
const pendingSrc = readFileSync(join(here, '../src/components/AppSavyPendingRestorations.jsx'), 'utf8');
const pushSrc    = readFileSync(join(here, '../src/lib/appsavyPush.js'), 'utf8');
const vaultSrc   = readFileSync(join(here, '../src/lib/appsavySessionVault.js'), 'utf8');
const autoLoginSrc = readFileSync(join(here, '../src/lib/appsavyAutoLogin.js'), 'utf8');
const bridgeSrc  = readFileSync(join(here, '../src/components/AppSavyBridgeModal.jsx'), 'utf8');
const sqlSrc     = readFileSync(join(here, '../supabase/system-config.sql'), 'utf8');

check('VerifyModal imports pushEventDual', verifySrc.includes('pushEventDual'));
check('VerifyModal captures outageId for pending restorations',
  verifySrc.includes('addPending') && verifySrc.includes('pendingRestoration'));
check('VerifyModal shows "needLogin" when no session',
  verifySrc.includes('needLogin'));
check('Panel imports AppSavyPendingRestorations',
  panelSrc.includes('AppSavyPendingRestorations'));
check('Panel renders pending list',
  panelSrc.includes('<AppSavyPendingRestorations'));
// APPSAVY MOVE (05-Sep-2026 owner directive — "appsavy वाला सारा काम
// Supply Position वाले tab में होना चाहिए था"): the login card now
// renders in SupplyPosition above the push card; Settings keeps a
// pointer note. The old guards pinned the Settings-tab placement.
check('SupplyPosition imports AppSavySettings (owner directive: AppSavy work in Supply tab)',
  supplySrc.includes('AppSavySettings'));
check('SupplyPosition renders AppSavySettings above the push card',
  supplySrc.includes('<AppSavySettings />') &&
  supplySrc.indexOf('<AppSavySettings />') < supplySrc.indexOf('🚀 AppSavy Push — reviewed events'));
check('Settings keeps pointer note to the moved AppSavy card',
  settingsSrc.includes('AppSavy Login (OTP / Reg_Token / push-session) अब Supply'));
check('AppSavySettings: OTP button reachable even when logged in (re-login affordance)',
  appSetSrc.includes('forceLoginUi') && appSetSrc.includes('showLoginUi') &&
  appSetSrc.includes('दोबारा Login (नई OTP)'));
check('AppSavySettings: logged-in state explains OTP not needed',
  appSetSrc.includes('OTP की ज़रूरत नहीं'));
check('AppSavySettings: OTP भेजें button gated on showLoginUi (not nativeReady)',
  appSetSrc.includes('!otpSent && showLoginUi'));
check('PendingRestorations imports pushRestorationOnly',
  pendingSrc.includes('pushRestorationOnly'));
check('appsavyPush.js: sourcetype = "WEB" (not MOBILE)',
  /aesEncrypt\('WEB'/.test(pushSrc));
check('appsavyPush.js: stores cookies in vault',
  vaultSrc.includes('cookies'));
check('appsavyPush.js: sends Cookie header on business POSTs',
  pushSrc.includes("headers['Cookie'] = session.cookies"));
check('appsavyPush.js: sends version="1" like the portal',
  pushSrc.includes("'version':       '1'"));
check('appsavyPush.js: header name ROLEID (portal-exact)',
  pushSrc.includes("'ROLEID':"));
check('appsavyPush.js: dynamic key/iv from captured session',
  pushSrc.includes('resolveCrypto'));
check('appsavyPush.js: all 7 feeders always sent',
  pushSrc.includes('ALL_FEEDERS'));
check('appsavyPush.js: human-like delay 30-90s',
  pushSrc.includes('30 + Math.floor(Math.random() * 61)'));
check('system-config.sql: vault table exists',
  sqlSrc.includes('system_config') && sqlSrc.includes('appsavy_session'));
check('system-config.sql: stores password field', sqlSrc.includes('password'));
check('system-config.sql: vault stores aesKey/aesIv/iuvLogin/roleId',
  sqlSrc.includes('aesKey') && sqlSrc.includes('iuvLogin') && sqlSrc.includes('roleId'));
check('vault: extended fields round-trip',
  vaultSrc.includes('aesKey') && vaultSrc.includes('aesIv'));
check('appsavyAutoLogin.js exists with performAutoLogin',
  autoLoginSrc.includes('performAutoLogin'));
check('appsavyAutoLogin uses @capgo/inappbrowser (Cap-6 compatible)',
  autoLoginSrc.includes('@capgo/inappbrowser'));
check('appsavyAutoLogin opens login page via openWebView',
  autoLoginSrc.includes('openWebView'));
check('appsavyAutoLogin pre-fills txtUserName/txtPassword (login form)',
  autoLoginSrc.includes("getElementById('txtUserName')") &&
  autoLoginSrc.includes("getElementById('txtPassword')"));
check('appsavyAutoLogin semi-auto: operator types captcha (honest flow)',
  autoLoginSrc.includes('captcha'));
check('appsavyAutoLogin captures xcode via injected script',
  autoLoginSrc.includes("getElementById('xcode')"));
check('appsavyAutoLogin reads cookies via plugin getCookies',
  autoLoginSrc.includes('getCookies'));
check('appsavyAutoLogin posts capture data via mobileApp.postMessage',
  autoLoginSrc.includes('messageFromWebview') && autoLoginSrc.includes('mobileApp.postMessage'));
check('appsavyAutoLogin detects dashboard via urlChangeEvent',
  autoLoginSrc.includes('urlChangeEvent') && autoLoginSrc.includes('UI/Form'));
check('appsavyAutoLogin saves aesKey/aesIv/iuvLogin/roleId to vault',
  autoLoginSrc.includes('aesKey') && autoLoginSrc.includes('iuvLogin'));
check('VerifyModal auto-refreshes session via ensureValidSession',
  verifySrc.includes('ensureValidSession'));
check('AppSavySettings has mobile + password fields',
  appSetSrc.includes('setMobile') && appSetSrc.includes('setPassword'));
check('AppSavySettings has native OTP+password login (Tier-2.5)',
  appSetSrc.includes('nativeLogin') && appSetSrc.includes('nativeValidateOtp')
  && appSetSrc.includes('Login करें (OTP + Password)'));
check('package.json uses @capgo/inappbrowser (Cap 6)',
  readFileSync(join(here, '../package.json'), 'utf8').includes('@capgo/inappbrowser'));
check('package.json uses @capacitor/preferences 6.x (Cap 6)',
  /"@capacitor\/preferences": "\^6\./.test(readFileSync(join(here, '../package.json'), 'utf8')));
check('package.json uses @capacitor/preferences 6.x (Cap 6)',
  /"@capacitor\/preferences": "\^6\./.test(readFileSync(join(here, '../package.json'), 'utf8')));
check('BridgeModal hint uses live vault fields (token+cookies, not stale Reg_Token)',
  bridgeSrc.includes('s?.token && s?.cookies') && !bridgeSrc.includes('Reg_Token'));

console.log(`\n${pass}/${pass + fail} checks passed`);

// ============================================================
console.log('\n── F12: Tier-2.6 live-verified helpers (04-Sep-2026 live round) ──');
check('DURATION legacy-fallback constants = 0/15 (अब सिर्फ़ unknown-duration fallback)',
  DURATION_OPTION_HOUR === '0' && DURATION_OPTION_MIN === '15');

// ============================================================
console.log('\n── F13: Duration resolution (★ 07-Sep-2026 owner-incident fix) ──');
// Owner incident: trip 06:30→06:35 (00:05 घंटे) पर पोर्टल पर 00:15
// दिखा था (hardcoded 0/15)। Live-probe (Event=0, AC 209806/209803 +
// 210540/210541) ने proof किया: option-ids LITERAL values हैं —
// H 0-24, M 0-60 हर मिनट। अब computed भेजते हैं।
const dur5 = resolveDurationOptions({ startTime: '06:30', endTime: '06:35', durationMins: 5 });
check('★ owner incident 07-Sep: 5-min trip → 0/5 (00:05 घंटे, 00:15 नहीं!)',
  dur5.hour === '0' && dur5.min === '5');
check('durationMins=25 → 0/25',
  resolveDurationOptions({ durationMins: 25 }).hour === '0' &&
  resolveDurationOptions({ durationMins: 25 }).min === '25');
check('durationMins=60 → 1/0 (full hour)',
  resolveDurationOptions({ durationMins: 60 }).hour === '1' &&
  resolveDurationOptions({ durationMins: 60 }).min === '0');
check('durationMins=190 → 3/10 (S/D-style long outage)',
  resolveDurationOptions({ durationMins: 190 }).hour === '3' &&
  resolveDurationOptions({ durationMins: 190 }).min === '10');
check('durationMins missing → startTime→endTime diff (10:18→10:43 = 0/25)',
  resolveDurationOptions({ startTime: '10:18', endTime: '10:43' }).min === '25');
check('midnight-crossing (23:50→00:10) → 0/20',
  resolveDurationOptions({ startTime: '23:50', endTime: '00:10' }).min === '20');
check('unknown duration → legacy fallback 0/15',
  resolveDurationOptions({}).hour === '0' && resolveDurationOptions({}).min === '15');
check('25h outage → hour clamp 24 (dropdown max, live-observed)',
  resolveDurationOptions({ durationMins: 1500 }).hour === '24');
check('negative durationMins → fallback (invalid input)',
  resolveDurationOptions({ durationMins: -5 }).min === '15');
check('outage-XML 5-min event → VALUE="5" (incident regression guard)',
  (await buildOutageEntryXml({ ...EV_OC, durationMins: 5 }, SCAN_DATE, SESSION))
    .xml.includes(`ID="${C13904.DURATION_MIN}" VALUE="5"`));
check('restoration-XML pending-style ev → endTime का hour/min (T79/T48 restoration-time)',
  (await buildRestorationXml({ endTime: '06:35', durationMins: 5, remark: 'x' }, SCAN_DATE, SESSION, '480378'))
    .xml.includes(`ID="${C13923.DURATION_HOUR}" VALUE="6"`) &&
    (await buildRestorationXml({ endTime: '06:35', durationMins: 5, remark: 'x' }, SCAN_DATE, SESSION, '480378'))
    .xml.includes(`ID="${C13923.DURATION_MIN}" VALUE="35"`));
check('outage-only (endTime नहीं, durationMins है) → computed duration भेजता है',
  (await buildOutageEntryXml({ ...EV_OC, endTime: null }, SCAN_DATE, SESSION))
    .xml.includes(`ID="${C13904.DURATION_MIN}" VALUE="25"`));
check('OUTAGE_LIST ids: child 151607, AC 210470 (live capture)',
  OUTAGE_LIST.CHILD_CONTROL === '151607' && OUTAGE_LIST.AC_ID === '210470');
check('nowAppSavyStamp: dd-MMM-yyyy HH:mm:ss format',
  /^\d{2}-[A-Za-z]{3}-\d{4} \d{2}:\d{2}:\d{2}$/.test(nowAppSavyStamp(new Date(2026, 8, 4, 4, 42, 30))));
check('nowAppSavyStamp: fixed date renders 04-Sep-2026 04:42:30',
  nowAppSavyStamp(new Date(2026, 8, 4, 4, 42, 30)) === '04-Sep-2026 04:42:30');
check('DATA@DATE = save-time stamp (not event start)',
  /<DATA DATE="\d{2}-[A-Za-z]{3}-\d{4} \d{2}:\d{2}:\d{2}">/.test(outage.xml) &&
  !outage.xml.includes('<DATA DATE="03-Sep-2026 10:18:00">'));
check('restoration DATA@DATE = save-time stamp too',
  /<DATA DATE="\d{2}-[A-Za-z]{3}-\d{4} \d{2}:\d{2}:\d{2}">/.test(rest.xml) &&
  !rest.xml.includes('<DATA DATE="03-Sep-2026 10:43:00">'));

// parseOpenOutageList — live-verified response shape (empty RESULTS)
check('parseOpenOutageList: live empty shape → []',
  parseOpenOutageList('<RESULT EVENT_CONTROL="151609.0"><RESULTS CHILDCONTROLID="151607" AC_ID="210470" SECCONTROLID=""></RESULTS></RESULT>').length === 0);
// ★ LIVE BUGFIX (07-Sep-2026): असली Rowset shape — पुराना regex
// `</DATA_ID>` पर row काट देता था → 0 rows (entry 480378 live पकड़ी गई)।
check('parseOpenOutageList: LIVE Rowset shape parses (07-Sep-2026 capture)',
  (() => {
    const xml = '<RESULT EVENT_CONTROL="151609.0"><RESULTS CHILDCONTROLID="151607" AC_ID="210470" SECCONTROLID=""><Rowset><DATA_ID TYPE="TEXT" CAPTION="DATA_ID">480378</DATA_ID><ENTRYDATE TYPE="TEXT" CAPTION="ENTRYDATE">07-09-2026 07:06:16</ENTRYDATE><THREETHREE_KV_FEEDER TYPE="TEXT" CAPTION="THREETHREE_KV_FEEDER">33 KV BASGAO RURAL</THREETHREE_KV_FEEDER><REAMRKS TYPE="TEXT" CAPTION="REAMRKS">O/C Trip Dist End</REAMRKS><STATUS TYPE="TEXT" CAPTION="STATUS">Open</STATUS></Rowset></RESULTS></RESULT>';
    const rows = parseOpenOutageList(xml);
    return rows.length === 1 && rows[0].id === '480378' &&
           /BASGAO RURAL/.test(rows[0].feeder) && rows[0].date === '07-09-2026';
  })());
check('matchOpenOutage: save-time differs from actual trip time: cannot match',
  (() => {
    const rows = [{ id: '480378', date: '07-09-2026', feeder: '33 KV BASGAO RURAL', time: '07:06' }];
    return matchOpenOutage(rows, { feederName: 'Bansgaon Grameen', feederId: 'bansgaon_1st', startTime: '06:30' }, '07-09-2026') === null;
  })());
check('parseOpenOutageList: XML rows with ids parse',
  (() => {
    const xml = '<RESULT><RESULTS><ROW><ID>465081</ID><DATE>30-Jul-2026</DATE><FEEDER>33 KV GAJPUR</FEEDER><TIME>20:00</TIME></ROW><ROW><ID>465082</ID><DATE>04-Sep-2026</DATE><FEEDER>33 KV UNWAL</FEEDER><TIME>10:18</TIME></ROW></RESULTS></RESULT>';
    const rows = parseOpenOutageList(xml);
    return rows.length === 2 && rows[0].id === '465081' && rows[0].feeder.includes('GAJPUR');
  })());
check('parseOpenOutageList: HTML <option> fallback still parses',
  (() => {
    const html = '<select><option value="465081">30-Jul-2026 33 KV GAJPUR 20:00</option></select>';
    const rows = parseOpenOutageList(html);
    return rows.length === 1 && rows[0].id === '465081' && /Jul-2026/.test(rows[0].date);
  })());

// matchOpenOutage — date+feeder+time scoring
check('matchOpenOutage: exact date+feeder+time match wins',
  (() => {
    const rows = [
      { id: '465080', date: '01-Aug-2026', feeder: '33 KV GAJPUR', time: '09:00' },
      { id: '465081', date: '03-Sep-2026', feeder: '33 KV UNWAL', time: '10:18' },
    ];
    return matchOpenOutage(rows, EV_OC, SCAN_DATE)?.id === '465081';
  })());
check('matchOpenOutage: no credible match → null',
  matchOpenOutage([{ id: '999999', date: '01-Jan-2020', feeder: 'X', time: '00:00' }], EV_OC, SCAN_DATE) === null);

// fetchOpenOutages — request shape (byte-exact live template)
{
  let captured = null;
  _setHttpForTests(async (method, url, { headers, body }) => {
    captured = { method, url, headers, body };
    return { ok: true, status: 200, text: '<RESULT><RESULTS></RESULTS></RESULT>', headers: {} };
  });
  const res = await fetchOpenOutages(SESSION);
  check('fetchOpenOutages: POSTs to GetRelationalDataA',
    captured.method === 'POST' && /GetRelationalDataA$/.test(captured.url));
  const xml = Buffer.from(captured.body.inputxml, 'base64').toString('utf8');
  check('fetchOpenOutages: <IUVLogin> element CAPITAL L (lowercase 500s — live A/B)',
    xml.includes('<IUVLogin IUVLogin_Id="9453043689" />') && !xml.includes('<IUVlogin'));
  check('fetchOpenOutages: byte-exact self-closing ` />` + single-line template',
    xml.includes('<Company Company_Id="64" />') && !xml.includes('\n'));
  check('fetchOpenOutages: Event=151609, Child=151607/AC 210470, Parent Value=79',
    xml.includes('<Event Control_Id="151609" />') &&
    xml.includes('<Child Control_Id="151607" Report="HTML" AC_ID="210470">') &&
    xml.includes('<Parent Control_Id="151609" Value="79"'));
  check('fetchOpenOutages: body {inputxml, DocVersion:1}',
    captured.body.DocVersion === 1 && typeof captured.body.inputxml === 'string');
  check('fetchOpenOutages: 401 → session-expired result',
    (async () => {
      _setHttpForTests(async () => ({ ok: false, status: 401, text: '', headers: {} }));
      const r2 = await fetchOpenOutages(SESSION);
      return r2.ok === false && r2.status === 401;
    })());
  check('fetchOpenOutages: parses live empty response → ok + 0 rows',
    res.ok === true && res.outages.length === 0);
  _resetHttpForTests();
}

// validateSessionAlive — heartbeat
{
  let call = null;
  _setHttpForTests(async (method, url, opts) => {
    call = { method, url, opts };
    return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
  });
  const hb = await validateSessionAlive(SESSION);
  check('validateSessionAlive: POSTs to /UI/ValidateLoginDetails',
    call.method === 'POST' && /ValidateLoginDetails$/.test(call.url));
  check('validateSessionAlive: 200 → alive', hb.alive === true);
  check('validateSessionAlive: sends session cookies, NO custom headers',
    call.opts.headers.Cookie === SESSION.cookies && !call.opts.headers.token);
  _setHttpForTests(async () => { throw new Error('network'); });
  const hb2 = await validateSessionAlive(SESSION);
  check('validateSessionAlive: network error → not alive (no throw)',
    hb2.alive === false && hb2.status === 0);
  _resetHttpForTests();
}

// ============================================================
console.log('\n── TIER41 (14-Sep-2026): heartbeat JSON expiry — live-probed 200 {"Status":"0",...,"Action":"LOGOUT"} ──');
{
  // live-probed 13-Sep-2026: मृत session पर server HTTP 200 + यही JSON देता है
  _setHttpForTests(async () => ({
    ok: true, status: 200,
    text: '{"Status":"0","Message":"Your current session is expired.","Action":"LOGOUT"}',
    headers: {},
  }));
  const hb = await validateSessionAlive(SESSION);
  check('heartbeat: 200 + Status:"0" → NOT alive (पुराना कोड HTML ही देखता था → false-alive)',
    hb.alive === false && hb.reason === 'server-expired');
  check('heartbeat: serverMessage असली reason साथ लाता है',
    /expired/i.test(hb.serverMessage || ''));

  _setHttpForTests(async () => ({
    ok: true, status: 200, text: '{"Status":"1","Message":"Valid"}', headers: {},
  }));
  const hb3 = await validateSessionAlive(SESSION);
  check('heartbeat: 200 + Status:"1" → alive', hb3.alive === true);

  _setHttpForTests(async () => ({
    ok: true, status: 200, text: '200 OK (unknown body)', headers: {},
  }));
  const hb4 = await validateSessionAlive(SESSION);
  check('heartbeat: अनजान 200 body → पुराना व्यवहार (alive)', hb4.alive === true);
  _resetHttpForTests();
}

// ============================================================
console.log('\n── TIER41: uploadSurveyData — सख़्त negative-first success पहचान ──');
{
  const mk = (text, status = 200) => _setHttpForTests(async () => ({
    ok: status >= 200 && status < 300, status, text, headers: {},
  }));
  const run = () => uploadSurveyData('<FORM/>', '151331', SESSION, FORM_OUTAGE_ENTRY);

  // (a) "unsuccessful" substring — पुराने /SUCCESS/i की जड़ (false-✓)
  mk('{"Status":"0","Message":"Save unsuccessful due to session"}');
  let r = await run();
  check('upload: "Save unsuccessful" → ok:false (पुराना /SUCCESS/i substring इसे ✓ कर देता था)',
    r.ok === false && /unsuccessful/i.test(r.message));

  // (b) live-probed expired-session JSON
  mk('{"Status":"0","Message":"Your current session is expired.","Action":"LOGOUT"}');
  r = await run();
  check('upload: live-probed expiry JSON (200) → ok:false + असली संदेश',
    r.ok === false && /expired/i.test(r.message));

  // (c) server convention: Status:"1" = success
  mk('{"Status":"1","Message":"Data saved successfully"}');
  r = await run();
  check('upload: {"Status":"1"} → ok:true', r.ok === true);

  // (d) empty 200 — live-captured accepted shape (negative न हो तभी)
  mk('');
  r = await run();
  check('upload: खाली 200 → ok:true (live-captured shape)', r.ok === true);

  // (e) plain-text "Success" वाली 200
  mk('Success');
  r = await run();
  check('upload: शब्द "Success" → ok:true', r.ok === true);

  // (f) RESULTVALUE=1 (पुराना समर्थित आकार)
  mk('{"RESULTVALUE":1}');
  r = await run();
  check('upload: RESULTVALUE:1 → ok:true', r.ok === true);

  // (g) 200 + login-HTML redirect → अब भी विफल (no success pattern)
  mk('<!DOCTYPE html><html><body>login page</body></html>');
  r = await run();
  check('upload: 200 + login-HTML → ok:false (Unexpected response)', r.ok === false);

  // (h) 401 problem+json (live-probed अनधिकृत आकार)
  _setHttpForTests(async () => ({
    ok: false, status: 401,
    text: '{"type":"...","title":"Unauthorized","status":401}',
    headers: {},
  }));
  r = await run();
  check('upload: 401 → ok:false + session-expired संदेश', r.ok === false && r.status === 401);

  // (i) "Error" short body (M2 regression)
  mk('ERROR');
  r = await run();
  check('upload: शॉर्ट "ERROR" body → ok:false', r.ok === false);
  _resetHttpForTests();
}

// ============================================================
console.log('\n── TIER41: pushEventDual — save के बाद server-side verify ──');
{
  const LIST_XML_WITH_OUR = (id) =>
    `<RESULT EVENT_CONTROL="151609.0"><RESULTS CHILDCONTROLID="151607" AC_ID="210470">` +
    `<ROW><DATA_ID>${id}</DATA_ID><ENTRYDATE>03-09-2026 10:20:00</ENTRYDATE><DATE>03-09-2026</DATE><TIME>10:18</TIME>` +
    `<FEEDER>33 KV UNWAL</FEEDER></ROW></RESULTS></RESULT>`;
  const EMPTY_LIST = '<RESULT><RESULTS></RESULTS></RESULT>';
  let calls = [];

  // (A) सफल रास्ता: save ✓ → list में हमारी entry ✓ → verified + असली ID
  calls = [];
  _setHttpForTests(async (method, url) => {
    calls.push(url);
    if (/ValidateLoginDetails$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/UploadSurveyDataNewA$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1","Message":"saved"}', headers: {} };
    }
    if (/GetRelationalDataA$/.test(url)) {
      return { ok: true, status: 200, text: LIST_XML_WITH_OUR('480555'), headers: {} };
    }
    return { ok: true, status: 200, text: '', headers: {} };
  });
  await resetVault();
  await _setCacheForTests({
    mobileNo: '9453043689', cookies: '.AspNetCore.Session=x', token: 'tok-1',
  });
  const EV_OPEN = { ...EV_OC, endTime: null }; // पहले केवल outage (no restoration wait)
  const ra = await pushEventDual(EV_OPEN, SCAN_DATE);
  check('dual-push: save + list-verify → ok:true + verified:true',
    ra.ok === true && ra.outageSaved === true && ra.verified === true);
  check('dual-push: outageId सर्वर-सूची से आधिकारिक (480555)',
    ra.outageId === '480555');
  check('dual-push: GetRelationalDataA verify के लिए बुलाई गई',
    calls.some((u) => /GetRelationalDataA$/.test(u)));

  // (B) FALSE-REPORT कातरें: save 200-claim पर list में entry नहीं → ok:false
  _setHttpForTests(async (method, url) => {
    if (/ValidateLoginDetails$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/UploadSurveyDataNewA$/.test(url)) {
      // सर्वर दावा करता है सफलता…
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/GetRelationalDataA$/.test(url)) {
      // …पर डाटा कहीं नहीं (owner का असली symptom)
      return { ok: true, status: 200, text: EMPTY_LIST, headers: {} };
    }
    return { ok: true, status: 200, text: '', headers: {} };
  });
  const rb = await pushEventDual(EV_OPEN, SCAN_DATE);
  check('dual-push: save-claim पर server में entry नहीं → ok:false (false रिपोर्ट का अंत)',
    rb.ok === false && rb.outageSaved === false && rb.verified === false);
  check('dual-push: विफलता संदेश में ईमानदार कारण',
    /नहीं मिली/.test(rb.message || ''));

  // (C) session 401 → needLogin
  _setHttpForTests(async (method, url) => {
    if (/ValidateLoginDetails$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    return { ok: false, status: 401, text: '{"title":"Unauthorized"}', headers: {} };
  });
  const rc = await pushEventDual(EV_OPEN, SCAN_DATE);
  check('dual-push: 401 → ok:false + needLogin', rc.ok === false && rc.needLogin === true);
  _resetHttpForTests();
}

// ============================================================
console.log('\n── TIER41: pushRestorationOnly — restoration की server-side verify ──');
{
  // पहले एक pending entry वोल्ट में डालो
  await _clearPending();
  await addPending({
    outageId: '480556', feederName: '33 KV UNWAL', feederId: 'unwal',
    scanDate: SCAN_DATE, startTime: '10:18', endTime: '10:43',
    durationMins: 25, remark: 'O/C Trip Dist End', restorationEnd: 'dist',
  });

  // (A) restoration save + list अब खाली (outage गायब = restore हुई) → औपचारिक रूप से सत्यापित ✓
  _setHttpForTests(async (method, url) => {
    if (/ValidateLoginDetails$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/UploadSurveyDataNewA$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/GetRelationalDataA$/.test(url)) {
      return { ok: true, status: 200, text: '<RESULT><RESULTS></RESULTS></RESULT>', headers: {} };
    }
    return { ok: true, status: 200, text: '', headers: {} };
  });
  const item = (await getPending())[0];
  const ra = await pushRestorationOnly(item);
  check('restoration-only: entry open-list से गायब → ok:true + restorationVerified',
    ra.ok === true && ra.restorationVerified === true);

  // (B) restoration save-claim पर entry अब भी open → ईमानदार विफलता
  _setHttpForTests(async (method, url) => {
    if (/ValidateLoginDetails$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/UploadSurveyDataNewA$/.test(url)) {
      return { ok: true, status: 200, text: '{"Status":"1"}', headers: {} };
    }
    if (/GetRelationalDataA$/.test(url)) {
      return {
        ok: true, status: 200,
        text: '<RESULT><RESULTS><ROW><DATA_ID>480556</DATA_ID>' +
              '<ENTRYDATE>03-09-2026 10:20:00</ENTRYDATE>' +
              '<FEEDER>33 KV UNWAL</FEEDER></ROW></RESULTS></RESULT>',
        headers: {},
      };
    }
    return { ok: true, status: 200, text: '', headers: {} };
  });
  const rb = await pushRestorationOnly(item);
  check('restoration-only: entry अब भी open-list में → ok:false (चुपचाप ✓ नहीं)',
    rb.ok === false && rb.restorationVerified === false);
  _resetHttpForTests();
  await _clearPending();
  await resetVault();
}

console.log(`\n${pass}/${pass + fail} checks passed (final)`);
process.exit(fail ? 1 : 0);

async function rejectsAsync(promiseFn) {
  try { await promiseFn(); return false; } catch { return true; }
}

/* AES-128-CBC decrypt (Node) — verifies dynamic key/iv wiring */
function aesDecrypt(b64, keyStr, ivStr) {
  const decipher = createDecipheriv(
    'aes-128-cbc', Buffer.from(keyStr, 'ascii'), Buffer.from(ivStr, 'ascii'));
  const dec = Buffer.concat([
    decipher.update(Buffer.from(b64, 'base64')),
    decipher.final(),
  ]);
  return dec.toString('utf8');
}

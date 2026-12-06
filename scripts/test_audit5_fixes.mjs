// AUDIT-5 FIX VERIFICATION (05-Sep-2026 full audit → fix round)
// Covers: H1 feeder map, M2 upload heuristic, M3 restoration fallback +
// heartbeat, M1 seed-push/honest updated_at, M4 duration display, L1 full-text
// cause detection, L2 prompt guess removal, L3 Bansgaon swap re-target,
// L4 doc-block sync, L5 honest mirror status, L6 unlinked pending,
// L7 date-keyed handoff, L8 allowMixedContent.
//
// Run with BOTH loaders (localforage mock + extensionless):
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_audit5_fixes.mjs
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

/* ── Environment mocks (BEFORE any src import) ───────────── */
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

// PostgREST-ish cloud mock (supabase-js uses global fetch).
const CLOUD = {
  energy_days: new Map(),
  energy_meta: new Map(),
  supply_days: new Map(),
  tripping_records: new Map(),
  offline: false,
};
async function mockFetch(url, init = {}) {
  if (CLOUD.offline) throw new TypeError('Failed to fetch');
  const u = String(url);
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;
  const table = u.match(/\/rest\/v1\/([a-z_]+)/)?.[1];
  if (!table) throw new TypeError('unexpected url ' + u);
  if (method === 'POST' || method === 'PATCH' || method === 'PUT') {
    const rows = Array.isArray(body) ? body : [body];
    const t = CLOUD[table];
    for (const r of rows) {
      const key = r.log_date || r.month_key || 'single';
      t.set(key, { ...r });
    }
    return new Response(null, { status: 201 });
  }
  if (method === 'GET') {
    const rows = [...(CLOUD[table]?.values?.() || [])];
    return new Response(JSON.stringify(rows), {
      status: 200, headers: { 'content-type': 'application/json' },
    });
  }
  return new Response(null, { status: 400 });
}
globalThis.fetch = mockFetch;
// ★ TIER42: supabase.js के test-guard को बताओ कि PostgREST fetch-mock लगा है —
// cloud-behavior tests को offline client (mock के रास्ते) चाहिए, production
// vault का isolation बना रहे।
globalThis.__SUPABASE_TEST_MOCK__ = true;

const push = await import('../src/lib/appsavyPush.js');
const vault = await import('../src/lib/appsavySessionVault.js');
const pendingStore = await import('../src/lib/appsavyPendingStore.js');

const SESSION = {
  mobileNo: '9453043689',
  cookies: '.AspNetCore.Session=test; XSRF-TOKEN=test',
  token: 'e9b3050a-515f-46ce-8f28-146e955fe733',
};
const SCAN_DATE = '03-09-2026';

/* ══ F1 — H1: canonical feeder mapping ═════════════════════ */
console.log('\n── F1: H1 resolveFeederId canonical map (real UI names) ──');
const REAL_UI = [
  ['Goyal Edibles', 'goyal_edibles', '154'],
  ['Bansgaon Tehsil', 'bansgaon_tehsil', '346'],
  ['Bansgaon Grameen', 'bansgaon_1st', '343'],
  ['Gajpur', 'gajpur', '348'],
  ['Unwal', 'unwal', '352'],
  ['10MVA T/F 1st', '10mva_1st', '350'],
  ['10MVA T/F 2nd', '10mva_2nd', '1013'],
];
for (const [name, id, appsavyId] of REAL_UI) {
  check(`display "${name}" (event-shaped) → ${appsavyId}`,
    push.resolveFeederId(name, id) === appsavyId);
  check(`display "${name}" (name-only) → ${appsavyId}`,
    push.resolveFeederId(name) === appsavyId);
}
check('unknown name → null', push.resolveFeederId('NONEXISTENT') === null);
check('numeric passthrough intact', push.resolveFeederId('343') === '343');
check('feederKey: display Bansgaon Grameen = AppSavy BASGAO RURAL',
  push.feederKey('Bansgaon Grameen') === push.feederKey('33 KV BASGAO RURAL'));
check('feederKey: display 10MVA T/F 1st = AppSavy 33 KV 10MVA-1',
  push.feederKey('10MVA T/F 1st') === push.feederKey('33 KV 10MVA-1'));
check('feederKey: internal id direct', push.feederKey('goyal_edibles') === 'goyal_edibles');
check('FEEDER_ID_MAP covers all 7 internal ids',
  Object.keys(push.FEEDER_ID_MAP).length === 7);

/* ══ F2 — H1: buildOutageEntryXml with real display names ═══ */
console.log('\n── F2: H1 buildOutageEntryXml — 7/7 feeders build ──');
const APPSAVY_NAME_BY_ID = {
  '154': 'GOYAL EDIBLE', '346': '33 KV BASGAO TEHSIL',
  '343': '33 KV BASGAO RURAL', '348': '33 KV GAJPUR',
  '352': '33 KV UNWAL', '350': '33 KV 10MVA-1', '1013': '33 KV 10MVA-2',
};
for (const [name, id, appsavyId] of REAL_UI) {
  const ev = { faultType: 'oc', feederName: name, feederId: id,
    startTime: '10:18', endTime: '10:43', durationMins: 25, remark: 'test' };
  const built = await push.buildOutageEntryXml(ev, SCAN_DATE, SESSION);
  const activeRow =
    `<Child_Control ID="31760" VALUE="${APPSAVY_NAME_BY_ID[appsavyId]}"/>` +
    `<Child_Control ID="31761" VALUE="Y"/>`;
  check(`XML: "${name}" → IS_ACTIVE Y on ${APPSAVY_NAME_BY_ID[appsavyId]}`,
    built.xml.includes(activeRow));
}
{
  // name-only event (no feederId) — the canonical alias table resolves it
  const ev = { faultType: 'sd', feederName: 'Bansgaon Grameen',
    startTime: '16:20', endTime: '17:40', durationMins: 80, remark: 'S/D' };
  const built = await push.buildOutageEntryXml(ev, SCAN_DATE, SESSION);
  check('XML: name-only "Bansgaon Grameen" → IS_ACTIVE Y on BASGAO RURAL',
    built.xml.includes(
      `<Child_Control ID="31760" VALUE="33 KV BASGAO RURAL"/>` +
      `<Child_Control ID="31761" VALUE="Y"/>`));
}

/* ══ F3 — H1: matchOpenOutage canonical feeder compare ═════ */
console.log('\n── F3: H1 matchOpenOutage — spelling-proof feeder score ──');
{
  const rows = [
    { id: '465100', date: '03-Sep-2026', feeder: '33 KV BASGAO TEHSIL', time: '16:20' },
    { id: '465101', date: '03-Sep-2026', feeder: '33 KV BASGAO RURAL', time: '16:20' },
  ];
  check('Bansgaon Tehsil event → tehsil row (not gramin)',
    push.matchOpenOutage(rows, { feederName: 'Bansgaon Tehsil', startTime: '16:20' }, SCAN_DATE)?.id === '465100');
  check('Bansgaon Grameen event → rural row (not tehsil)',
    push.matchOpenOutage(rows, { feederName: 'Bansgaon Grameen', startTime: '16:20' }, SCAN_DATE)?.id === '465101');
  check('10MVA T/F 1st event → 33 KV 10MVA-1 row',
    push.matchOpenOutage(
      [{ id: '465102', date: '03-Sep-2026', feeder: '33 KV 10MVA-1', time: '09:00' }],
      { feederName: '10MVA T/F 1st', startTime: '09:00' }, SCAN_DATE)?.id === '465102');
  check('no credible match → null (unchanged)',
    push.matchOpenOutage(
      [{ id: '999999', date: '01-Jan-2020', feeder: 'X', time: '00:00' }],
      { feederName: 'Unwal', startTime: '10:00' }, SCAN_DATE) === null);
}

/* ══ F4 — M2: uploadSurveyData honest response heuristic ════ */
console.log('\n── F4: M2 uploadSurveyData — loose <10 heuristic closed ──');
async function uploadWith(text, status = 200) {
  push._setHttpForTests(async () => ({ ok: status < 400, status, text, headers: {} }));
  try {
    return await push.uploadSurveyData('<xml/>', '151606', SESSION, '13923');
  } finally { push._resetHttpForTests(); }
}
check('200 "ERROR" body → NOT success',
  (await uploadWith('ERROR')).ok === false);
check('200 "Fail" body → NOT success',
  (await uploadWith('Fail')).ok === false);
check('200 "ERROR" message names the rejection',
  (await uploadWith('ERROR')).message.startsWith('Server rejected'));
check('truly empty 200 → success (accepted)',
  (await uploadWith('')).ok === true);
check('RESULTVALUE=1 → success',
  (await uploadWith('RESULTVALUE=1')).ok === true);
check('<STATUS>1</STATUS> → success',
  (await uploadWith('<STATUS>1</STATUS>')).ok === true);
check('SUCCESS → success + outageId extracted',
  (await uploadWith('SUCCESS <OUTAGE_ID>465081</OUTAGE_ID>')).outageId === '465081');
check('unrecognised short body → honest failure',
  (await uploadWith('xyz')).ok === false);

/* ══ F5 — M3: pushRestorationOnly heartbeat + list fallback ═ */
console.log('\n── F5: M3 pushRestorationOnly — heartbeat + outage-id resolve ──');
await vault._clearLocalForTests();
vault._setCacheForTests(SESSION);
async function restoreFlow(pendingItem, handler) {
  const calls = [];
  push._setHttpForTests(async (method, url, opts) => {
    calls.push({ url: String(url), body: opts?.body });
    return handler(method, String(url), opts);
  });
  try {
    const r = await push.pushRestorationOnly(pendingItem);
    return { r, calls };
  } finally { push._resetHttpForTests(); }
}
const PENDING_STORED = {
  outageId: '465081', feederName: 'Unwal', feederId: 'unwal',
  scanDate: SCAN_DATE, startTime: '10:18', endTime: '10:43',
  durationMins: 25, remark: 'restored',
};
{
  // a) stored id — TIER41: restore के बाद list-scan से पुष्टि (outage गायब =
  //    verified)। पुराना "no GetRelationalDataA lookup" अनुबंध अब intentional
  //    बदल गया है — false-रिपोर्ट रोकने के लिए verify हमेशा होता है।
  const { r, calls } = await restoreFlow(PENDING_STORED, () =>
    ({ ok: true, status: 200, text: '', headers: {} }));
  const xml = Buffer.from(
    calls.find(c => c.url.includes('UploadSurveyDataNewA')).body.xmlString,
    'base64').toString('utf8');
  check('a) stored outageId → ok + server-verify (हल्का list-scan, TIER41)',
    r.ok === true && r.restorationVerified === true);
  check('a) XML control 151616 carries the stored id',
    xml.includes('ID="151616" VALUE="465081"'));
}
{
  // b) unlinked — pre-save list-lookup resolves the id; TIER41 post-save
  //    verify: restore होने के बाद list से entry गायब → ok + verified
  const LIST_XML = '<RESULT EVENT_CONTROL="151609.0"><RESULTS CHILDCONTROLID="151607">' +
    '<ROW><ID>465100</ID><DATE>03-Sep-2026</DATE><FEEDER>33 KV BASGAO TEHSIL</FEEDER><TIME>16:20</TIME></ROW>' +
    '</RESULTS></RESULT>';
  let restoreSaved = false;
  const { r, calls } = await restoreFlow(
    { ...PENDING_STORED, outageId: null, feederName: 'Bansgaon Tehsil', startTime: '16:20' },
    (m, url) => {
      if (url.includes('ValidateLoginDetails')) return { ok: true, status: 200, text: '', headers: {} };
      if (url.includes('UploadSurveyDataNewA')) { restoreSaved = true; return { ok: true, status: 200, text: '', headers: {} }; }
      if (url.includes('GetRelationalDataA')) {
        // restore से पहले entry दिखे (id resolve), restore के बाद गायब (verify)
        return { ok: true, status: 200, text: restoreSaved ? '<RESULT><RESULTS></RESULTS></RESULT>' : LIST_XML, headers: {} };
      }
      return { ok: true, status: 200, text: '', headers: {} };
    });
  const xml = Buffer.from(
    calls.find(c => c.url.includes('UploadSurveyDataNewA')).body.xmlString,
    'base64').toString('utf8');
  check('b) unlinked → list lookup fired + resolved id in XML + TIER41 verify',
    r.ok === true && r.restorationVerified === true &&
    xml.includes('ID="151616" VALUE="465100"'));
}
{
  // c) unlinked + no match → REFUSE, no upload at all
  const EMPTY_LIST = '<RESULT><RESULTS></RESULTS></RESULT>';
  const { r, calls } = await restoreFlow(
    { ...PENDING_STORED, outageId: null },
    (m, url) => {
      if (url.includes('ValidateLoginDetails')) return { ok: true, status: 200, text: '', headers: {} };
      if (url.includes('GetRelationalDataA')) return { ok: true, status: 200, text: EMPTY_LIST, headers: {} };
      return { ok: true, status: 200, text: '', headers: {} };
    });
  check('c) no id resolved → refused, noOutageId, ZERO uploads',
    r.ok === false && r.noOutageId === true &&
    !calls.some(c => c.url.includes('UploadSurveyDataNewA')));
}
{
  // d) heartbeat 401 → fail-fast, needLogin, no upload
  const { r, calls } = await restoreFlow(PENDING_STORED, (m, url) => {
    if (url.includes('ValidateLoginDetails')) return { ok: false, status: 401, text: '', headers: {} };
    return { ok: true, status: 200, text: '', headers: {} };
  });
  check('d) heartbeat 401 → needLogin, no upload',
    r.needLogin === true && !calls.some(c => c.url.includes('UploadSurveyDataNewA')));
}
{
  // e) heartbeat 200-with-login-page HTML → expired (redirect follow trap)
  const { r, calls } = await restoreFlow(PENDING_STORED, (m, url) => {
    if (url.includes('ValidateLoginDetails')) return { ok: true, status: 200, text: '<html><body>Login Page</body></html>', headers: {} };
    return { ok: true, status: 200, text: '', headers: {} };
  });
  check('e) 200 login-page body → treated expired, needLogin',
    r.needLogin === true && !calls.some(c => c.url.includes('UploadSurveyDataNewA')));
}
{
  // f) heartbeat network error → UNKNOWN, push still proceeds
  const { r, calls } = await restoreFlow(PENDING_STORED, (m, url) => {
    if (url.includes('ValidateLoginDetails')) throw new TypeError('Failed to fetch');
    return { ok: true, status: 200, text: '', headers: {} };
  });
  check('f) heartbeat network-unknown → push proceeds',
    r.ok === true && calls.some(c => c.url.includes('UploadSurveyDataNewA')));
}

/* ══ F6 — L6: addPending keeps unlinked entries ════════════ */
console.log('\n── F6: L6 addPending — unlinked entries + composite dedupe ──');
await pendingStore._clearForTests();
await pendingStore.addPending({
  outageId: null, feederName: 'Bansgaon Tehsil', scanDate: SCAN_DATE,
  startTime: '16:20', endTime: null, durationMins: 80, remark: 'S/D',
});
let list = await pendingStore.getPending();
check('unlinked entry is KEPT (was silently dropped before)',
  list.length === 1 && list[0].unlinked === true && list[0].outageId === null);
await pendingStore.addPending({
  outageId: null, feederName: 'Bansgaon Tehsil', scanDate: SCAN_DATE,
  startTime: '16:20', endTime: null, durationMins: 80, remark: 'S/D',
});
list = await pendingStore.getPending();
check('same date+feeder+startTime unlinked → deduped',
  list.length === 1);
await pendingStore.addPending({
  outageId: null, feederName: 'Unwal', scanDate: '04-09-2026',
  startTime: '09:00', endTime: null, durationMins: 30, remark: 'BD',
});
list = await pendingStore.getPending();
check('different date unlinked → separate entry',
  list.length === 2);
await pendingStore.addPending({
  outageId: '465081', feederName: 'Unwal', scanDate: SCAN_DATE,
  startTime: '10:18', endTime: '10:43', durationMins: 25, remark: 'x',
});
await pendingStore.addPending({
  outageId: '465081', feederName: 'Unwal', scanDate: SCAN_DATE,
  startTime: '10:18', endTime: '10:43', durationMins: 25, remark: 'x',
});
list = await pendingStore.getPending();
check('linked entries still dedupe by outageId',
  list.filter(p => p.outageId === '465081').length === 1);
check('linked entry is NOT flagged unlinked',
  list.find(p => p.outageId === '465081').unlinked === false);

/* ══ F7 — M1: seed push skip + honest updated_at ═══════════ */
console.log('\n── F7: M1 sync — seed skip + honest updated_at stamps ──');
const db = await import('../src/lib/db.js');
const syncMod = await import('../src/lib/sync.js');
CLOUD.energy_days.clear();
{
  const real = db.emptyDayRecord('05-09-2026');
  real.savedAt = '2026-09-05T10:00:00.000Z';
  await db.daysStore.setItem('05-09-2026', real);
  const seed = db.emptyDayRecord('06-09-2026'); // savedAt null
  await db.daysStore.setItem('06-09-2026', seed);
  const r = await syncMod.autoPushPending();
  check('autoPushPending: seed NOT pushed (savedAt null skipped)',
    !CLOUD.energy_days.has('06-09-2026'));
  check('autoPushPending: real record pushed',
    CLOUD.energy_days.has('05-09-2026'));
  check('autoPushPending: count excludes seed',
    r.count === 1);
  check('autoPushPending: updated_at = data savedAt (not push wall-clock)',
    CLOUD.energy_days.get('05-09-2026').updated_at === '2026-09-05T10:00:00.000Z');
}
{
  const r = await syncMod.pushAll();
  check('pushAll: seed skipped + note in message',
    !CLOUD.energy_days.has('06-09-2026') && /unsaved seed/.test(r.message));
  check('pushAll: honest updated_at on real record',
    CLOUD.energy_days.get('05-09-2026').updated_at === '2026-09-05T10:00:00.000Z');
}
{
  const rec = db.emptyDayRecord('07-09-2026');
  rec.savedAt = '2026-09-07T09:00:00.000Z';
  await syncMod.pushDay(rec);
  check('pushDay: honest updated_at = record.savedAt',
    CLOUD.energy_days.get('07-09-2026').updated_at === '2026-09-07T09:00:00.000Z');
}
{
  // pull compare with honest stamps — stale push can NOT clobber newer local
  const newer = db.emptyDayRecord('05-09-2026');
  newer.savedAt = '2026-09-05T11:00:00.000Z'; // local newer than cloud 10:00
  newer.remarks = 'LOCAL-NEWER';
  await db.daysStore.setItem('05-09-2026', newer);
  await syncMod.pullAll();
  const after = await db.getDay('05-09-2026');
  check('pull: older cloud record does NOT clobber newer local',
    after.savedAt === '2026-09-05T11:00:00.000Z');
}
{
  // and newer cloud still wins (restore path intact)
  CLOUD.energy_days.get('05-09-2026').updated_at = '2026-09-05T12:00:00.000Z';
  CLOUD.energy_days.get('05-09-2026').payload = { date: '05-09-2026', rows: {}, remarks: 'CLOUD-NEWER', savedAt: '2026-09-05T12:00:00.000Z' };
  await syncMod.pullAll();
  const after = await db.getDay('05-09-2026');
  check('pull: newer cloud record still wins (restore intact)',
    after.remarks === 'CLOUD-NEWER');
}

/* ══ F8 — M1: sampleData tomorrow-seed unsaved ═════════════ */
console.log('\n── F8: M1 sampleData — tomorrow seed savedAt null ──');
const sample = await import('../src/lib/sampleData.js');
globalThis.localStorage.removeItem('sampleSeeded_v5');
await db.daysStore.removeItem('01-08-2026');
await db.daysStore.removeItem('31-07-2026');
await db.daysStore.removeItem('02-08-2026');
{
  const seeded = await sample.seedSampleIfEmpty();
  check('seedSampleIfEmpty ran', seeded === true);
  const tom = await db.getDay('02-08-2026');
  check('tomorrow seed: savedAt is null (never cloud-pushed)',
    tom?.savedAt === null || tom?.savedAt === undefined);
  check('tomorrow seed: auto-fill prev values present',
    Object.values(tom.rows).some(r => r.prev !== '' && r.prev != null));
  const today = await db.getDay('01-08-2026');
  check('real log-sheet day: still properly saved (savedAt set)',
    !!today?.savedAt);
  const before = CLOUD.energy_days.size;
  await syncMod.autoPushPending();
  check('autoPushPending: tomorrow seed not pushed to cloud',
    !CLOUD.energy_days.has('02-08-2026') && CLOUD.energy_days.size >= before);
}

/* ══ F9 — L5: autoPushSupplyTripping honest status ═════════ */
console.log('\n── F9: L5 autoPushSupplyTripping — honest ok ──');
// Seed real supply + tripping records so the mirror pushes actually
// touch the network (empty stores early-return ok:true without calls).
const supplyDb = await import('../src/lib/supplyDb.js');
{
  const sup = supplyDb.emptySupplyRecord('05-09-2026');
  sup.feeders.gajpur.oc = '1';
  await supplyDb.saveSupplyDay(sup);
}
CLOUD.offline = true;
{
  const r = await syncMod.autoPushSupplyTripping();
  check('both mirrors offline → ok:false (was always true)',
    r.ok === false);
}
CLOUD.offline = false;
{
  const r = await syncMod.autoPushSupplyTripping();
  check('cloud reachable → ok:true',
    r.ok === true);
}

/* ══ F10 — L3: Bansgaon swap detector re-targeted ══════════ */
console.log('\n── F10: L3 ocr Bansgaon swap — live pair detection ──');
const ocr = await import('../src/lib/ocr.js');
const { DEFAULT_FEEDERS } = await import('../src/config/feeders.js');
{
  // swapped rows: each prev matches the OTHER feeder's yesterday-curr
  const res = {
    'f_33_bansgaon_tehsil::export': { prev: 124877.8, curr: 124950 },
    'f_33_bansgaon_gramin::export': { prev: 116317.9, curr: 116400 },
  };
  const ctx = { prevDayReadings: {
    'f_33_bansgaon_tehsil::export': { prev: 116291.5, curr: 116317.9 },
    'f_33_bansgaon_gramin::export': { prev: 124792.9, curr: 124877.8 },
  }};
  const { warnings } = ocr.sanityCheckOcrResult(res, DEFAULT_FEEDERS, {}, ctx);
  check('swapped rows → BANSGAON SWAP SUSPECT warning (cross-match)',
    warnings.some(w => /BANSGAON SWAP SUSPECT/.test(w) && /≈ yesterday's gramin/.test(w)));
}
{
  // correct rows: no swap warning
  const res = {
    'f_33_bansgaon_tehsil::export': { prev: 116317.9, curr: 116370.7 },
    'f_33_bansgaon_gramin::export': { prev: 124877.8, curr: 125047.6 },
  };
  const ctx = { prevDayReadings: {
    'f_33_bansgaon_tehsil::export': { prev: 116291.5, curr: 116317.9 },
    'f_33_bansgaon_gramin::export': { prev: 124792.9, curr: 124877.8 },
  }};
  const { warnings } = ocr.sanityCheckOcrResult(res, DEFAULT_FEEDERS, {}, ctx);
  check('correct rows → no swap warning',
    !warnings.some(w => /BANSGAON SWAP/.test(w)));
}
{
  // mirrored deltas: tehsil jumps +1000 while gramin goes backwards
  const res = {
    'f_33_bansgaon_tehsil::export': { prev: 116317.9, curr: 117317.9 },
    'f_33_bansgaon_gramin::export': { prev: 124877.8, curr: 124800 },
  };
  const { warnings } = ocr.sanityCheckOcrResult(res, DEFAULT_FEEDERS, {}, { prevDayReadings: {} });
  check('mirrored deltas → swap warning fires',
    warnings.some(w => /BANSGAON SWAP SUSPECT/.test(w) && /tehsil raw delta/.test(w)));
}
{
  // dead old key present in result → ignored, no crash
  const res = {
    'f_33_bansgaon1::export': { prev: 1, curr: 999 },
    'f_33_bansgaon_tehsil::export': { prev: 116317.9, curr: 116370.7 },
  };
  const { warnings } = ocr.sanityCheckOcrResult(res, DEFAULT_FEEDERS, {}, { prevDayReadings: {} });
  check('removed f_33_bansgaon1 rows ignored (no crash)',
    Array.isArray(warnings));
}

/* ══ F11 — L1: full-text outage-cause detection ════════════ */
console.log('\n── F11: L1 normalizeRemarkEvent — full-text cause detection ──');
const rp = await import('../src/lib/remarksParser.js');
{
  const longPrefix = 'S/D taken by JE Amrendar Kr Yadav for CT PT meter clearing and bay maintenance ' +
    'work with full testing and inspection at 132/33KV substation Kauriram and supply given back ';
  const remark = longPrefix + 'तेज हवा व वर्षा के कारण'; // weather words BEYOND 120 chars
  check('fixture: weather words are past the 120-char truncation',
    remark.indexOf('तेज हवा') > 120);
  const ev = rp.normalizeRemarkEvent({
    feederId: 'gajpur', faultType: 'sd', startTime: '16:20', endTime: '17:40',
    durationMins: 80, remark,
  });
  check('weather cause detected from FULL text (was missed after truncation)',
    ev?.outageType === 'Emergency Rostering');
  check('stored remark still truncated to 120 chars',
    ev?.remark?.length === 120);
}

/* ══ F12 — L2: prompt guess-instruction removed ════════════ */
console.log('\n── F12: L2 buildRemarksPrompt — no silent guessing ──');
{
  const prompt = rp.buildRemarksPrompt();
  check('guess instruction ("pick by best context") removed',
    !prompt.includes('pick by best context'));
  check('never-guess instruction present',
    prompt.includes('NEVER pick a variant'));
}

/* ══ F13 — L4/L7/L8/M4/L6-source contract checks ═══════════ */
console.log('\n── F13: source contracts (L4, L7, L8, M4) ──');
const readSrc = (p) => readFileSync(p, 'utf-8');
const pushSrc = readSrc('src/lib/appsavyPush.js');
/* ★ 07-Sep-2026 owner-incident flip: VALUE="25" अब stale नहीं है —
   duration-computation fix के बाद doc-block का template-example
   (start 10:18 → 25 min) जान-बूझकर 25 दिखाता है, annotation के साथ।
   पुराना L4 उस समय का guard था जब code hardcoded 0/15 भेजता था। */
check('L4: doc-block duration template = computed example + literal-range annotation',
  pushSrc.includes('literal 0-60 — computed') &&
  pushSrc.includes('VALUE="25"'));
check('L4: doc-block says hex-random-40',
  pushSrc.includes('hex-random-40'));
const syncSrc = readSrc('src/lib/sync.js');
check('M1: autoPushPending skips savedAt-null seeds',
  syncSrc.includes('if (!rec.savedAt) continue'));
check('L5: autoPushSupplyTripping has honest failure return',
  syncSrc.includes('Supply & tripping mirror push FAILED'));
const capSrc = readSrc('capacitor.config.json');
check('L8: allowMixedContent removed from capacitor config',
  !capSrc.includes('allowMixedContent'));
const verifySrc = readSrc('src/components/AppSavyVerifyModal.jsx');
/* ★ 07-Sep-2026 owner-incident flip: modal अब computed duration
   दिखाता/भेजता है (resolveDurationOptions) — "portal fixed
   option-id 0/15" वाली ग़लत धारणा हट चुकी है (00:05 वाली entry
   पोर्टल पर 00:15 दिखने वाली incident की जड़)। */
check('M4: modal shows the SENT duration (computed — resolveDurationOptions)',
  verifySrc.includes('resolveDurationOptions') && verifySrc.includes('sentDur') &&
  !verifySrc.includes('DURATION_OPTION_HOUR'));
check('M4: duration unknown → honest fallback warning (0/15 पर)',
  verifySrc.includes('Duration अनजान') || verifySrc.includes('Logsheet में अवधि लिखी नहीं'));
check('L6-chain: addPending saved without outageId gate',
  verifySrc.includes('r.outageSaved && (r.pendingRestoration || r.cancelled))') &&
  !verifySrc.includes('r.cancelled) && r.outageId'));
const spSrc = readSrc('src/components/SupplyPosition.jsx');
check('L7: date-keyed pending map merge (not remove+replace)',
  spSrc.includes('pendingMap[scanDate]') && spSrc.includes('map?.[forDate]'));
const pendSrc = readSrc('src/lib/appsavyPendingStore.js');
check('L6: unlinked entries retained with composite dedupe',
  pendSrc.includes('unlinked') && pendSrc.includes('sameKey'));
const sampleSrc = readSrc('src/lib/sampleData.js');
check('M1: sampleData tomorrow-seed written raw with savedAt null',
  sampleSrc.includes('tomRec.savedAt = null') && sampleSrc.includes('daysStore.setItem(tom'));
const ocrSrc = readSrc('src/lib/ocr.js');
check('L3: swap detector targets the live pair',
  ocrSrc.includes("const tKey = 'f_33_bansgaon_tehsil::export'"));
check('L3: dead f_33_bansgaon1 watch removed',
  !ocrSrc.includes("result['f_33_bansgaon1::export']"));

/* ══ RESULT ════════════════════════════════════════════════ */
console.log('\n════════════════════════════════════════════');
console.log(fail === 0
  ? `✅ ${pass}/${pass + fail} checks passed`
  : `❌ ${pass}/${pass + fail} checks passed — ${fail} FAILED`);
process.exit(fail === 0 ? 0 : 1);

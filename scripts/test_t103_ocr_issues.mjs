#!/usr/bin/env node
/* ============================================================
   ★ T103 — OCR इश्यू: ऑनलाइन + ऐप पर दिखे (13-Oct-2026)
   ------------------------------------------------------------
   Owner directive: "ocr में जो भी इश्यू आये वो ऑनलाइन भी दिखे
   और एप पर भी — इससे आपको डायग्नोस्टिक करने में इशू नहीं होगा।"

   इस suite के pins:
     1. ocrIssues.js — record/read/cap/format + deviceId + meta +
        flush (injected client के साथ upsert-shape) + pending गणित
     2. undefined-बग फ़िक्स — timedOut फ़्लैग (ocr.js व remarksParser.js),
        डेड allTimedOut चेक अब जीवित (12-Oct स्क्रीनशॉट वाली गड़बड़ी)
     3. वायरिंग — तीनों libs + तीनों components + RemarksEventsPanel
        truncate-फ़िक्स + OcrIssuesPanel चारों जगह mount
     4. version pins — 1.3.44/vc51
     5. सुरक्षा — ocrIssues.js में service key नहीं (anon client ही)
   ============================================================ */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, p), 'utf8');

let PASS = 0, FAIL = 0;
const check = async (name, fn) => {
  try {
    const r = await fn();
    if (r === false) throw new Error('returned false');
    PASS++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    FAIL++;
    console.error(`  ✗ ${name}\n    ${String(e?.message || e).split('\n')[0]}`);
  }
};
const eq = (a, b, m) => assert.strictEqual(a, b, m);

/* ────────────────────────────────────────────────────────────
   1. ocrIssues.js module lifecycle
   ──────────────────────────────────────────────────────────── */
console.log('\n1. ocrIssues.js module:');
/* no-localStorage पहले (module import के बाद भी call-time resolve) */
const issues = await import('../src/lib/ocrIssues.js');
delete globalThis.localStorage;
await check('no-localStorage: record → false-safe, read → [] (कभी throw नहीं)', () => {
  eq(issues.recordOcrIssue({ level: 'error', flow: 'erp', message: 'x' }), false);
  assert.deepStrictEqual(issues.readOcrIssues(), []);
  eq(issues.ocrIssueCounts().total, 0);
  eq(typeof issues.getDeviceId(), 'string'); /* 'dunknown' fallback */
});

/* localStorage mock */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const fired = [];
globalThis.window = { dispatchEvent: (e) => fired.push(e.type), addEventListener: () => {} };
globalThis.document = { addEventListener: () => {}, visibilityState: 'visible' };

await check('record → true + kauriram-ocrissues-updated event', () => {
  fired.length = 0;
  eq(issues.recordOcrIssue({
    level: 'error', flow: 'readings', stage: '4-key race (सारे fail)',
    message: 'दैनिक ऊर्जा readings का OCR नहीं हो सका — 4 key-workers fail',
    detail: 'key-worker #1 (AQ.Ab8RN6L7f): समय-सीमा 90s पार — टाइम-आउट (नेट धीमा/AI व्यस्त)',
    ms: 92000, extra: { workers: '4', model: 'gemini-3.8-flash' }, appVersion: '1.3.44',
  }), true);
  assert.ok(fired.includes(issues.OCR_ISSUE_EVENT), 'window event नहीं गया');
});

await check('normalize: whitelist + caps (unknown level → error, बड़ा detail कटता है)', () => {
  const list = issues.readOcrIssues();
  eq(list.length, 1);
  const e = list[0];
  eq(e.level, 'error');
  eq(e.flow, 'readings');
  eq(e.appVersion, '1.3.44');
  eq(e.extra.workers, '4');
  assert.ok(e.id && e.at, 'id/at स्वतः');
  const big = issues.normalizeOcrIssue({ level: 'warn', flow: 'erp', message: 'x'.repeat(2000) });
  eq(big.message.length, 600, 'message 600 पर capped');
  eq(issues.normalizeOcrIssue({ level: 'weird', flow: 'nope' }).level, 'error', 'unknown level → error');
  eq(issues.normalizeOcrIssue(null), null);
});

await check('cap 80 — 100 entries डालो, 80 रहेंगी (नई सबसे ऊपर)', () => {
  issues.clearOcrIssues();
  for (let i = 0; i < 100; i++) {
    issues.recordOcrIssue({ level: 'error', flow: 'erp', message: `m${i}` });
  }
  const list = issues.readOcrIssues();
  eq(list.length, issues.OCR_ISSUES_CAP);
  eq(list[0].message, 'm99', 'newest first');
});

await check('deviceId: persistent + ढाँचा (सुपाबेस row इसी पर बनती है)', () => {
  const d1 = issues.getDeviceId();
  const d2 = issues.getDeviceId();
  eq(d1, d2, 'दो call में same');
  assert.match(d1, /^d[a-z0-9]{4,6}$/);
});

await check('counts + format + clear', () => {
  issues.clearOcrIssues();
  issues.recordOcrIssue({ level: 'error', flow: 'erp', message: 'एक' });
  issues.recordOcrIssue({ level: 'warn', flow: 'remarks', message: 'दो', ms: 40000 });
  const c = issues.ocrIssueCounts();
  eq(c.total, 2); eq(c.error, 1); eq(c.warn, 1);
  const f = issues.formatOcrIssue(issues.readOcrIssues()[0]);
  assert.ok(f.includes('🟡') && f.includes('सप्लाई पोजीशन'), 'flow label + level icon');
  assert.ok(f.includes('40s'), 'अवधि');
  const t = issues.buildOcrIssuesText(issues.readOcrIssues());
  assert.ok(t.includes('OCR इश्यू रिपोर्ट') && t.includes('कुल 2 entries'), 'export header');
  issues.clearOcrIssues();
  eq(issues.readOcrIssues().length, 0);
});

/* ── flush: injected client से upsert shape ── */
await check('flush: client नहीं (test-run) → {ok:false, reason:"no-client"}', async () => {
  issues._setIssueClientForTests(null);
  const r = await issues.flushOcrIssues();
  eq(r.ok, false);
  eq(r.reason, 'no-client');
});

await check('flush: upsert shape — key ocr_issues_<deviceId> + payload.issues सारी', async () => {
  issues.clearOcrIssues();
  issues.recordOcrIssue({ level: 'error', flow: 'erp', message: 'पहला', appVersion: '1.3.44' });
  issues.recordOcrIssue({ level: 'warn', flow: 'readings', message: 'दूसरा', appVersion: '1.3.44' });
  let captured = null;
  const mockClient = {
    from: (table) => {
      eq(table, 'system_config', 'टेबल system_config ही');
      return {
        upsert: (row, opts) => {
          captured = { row, opts };
          return Promise.resolve({});
        },
      };
    },
  };
  issues._setIssueClientForTests(mockClient);
  const r = await issues.flushOcrIssues();
  eq(r.ok, true);
  eq(r.count, 2);
  eq(captured.opts.onConflict, 'key');
  eq(captured.row.key, issues.OCR_ISSUES_ROW_PREFIX + issues.getDeviceId());
  const p = captured.row.payload;
  eq(p.device, issues.getDeviceId());
  eq(p.station, 'kaudiram-132kv');
  eq(p.appVersion, '1.3.44');
  eq(p.issues.length, 2);
  eq(p.issues[0].message, 'दूसरा', 'newest first ऑनलाइन भी');
  assert.ok(p.updatedAt, 'updatedAt दर्ज');
});

await check('flush: upsert error → meta में ईमानदार जाए, दुबारा schedule — कोई throw नहीं', async () => {
  const badClient = {
    from: () => ({
      upsert: () => Promise.resolve({ error: { message: 'network gone' } }),
    }),
  };
  issues._setIssueClientForTests(badClient);
  const r = await issues.flushOcrIssues();
  eq(r.ok, false);
  eq(r.reason, 'upsert');
  const meta = issues.readOcrIssueMeta();
  eq(meta.lastSyncOk, false);
  eq(meta.lastSyncError, 'network gone');
});

await check('pending गणित: sync के बाद 0, नई entry के बाद 1', async () => {
  issues.clearOcrIssues();
  issues.recordOcrIssue({ level: 'warn', flow: 'erp', message: 'x' });
  const goodClient = { from: () => ({ upsert: () => Promise.resolve({}) }) };
  issues._setIssueClientForTests(goodClient);
  const r = await issues.flushOcrIssues();
  eq(r.ok, true);
  eq(issues.ocrIssuesPending(), 0, 'sync के बाद कुछ बाक़ी नहीं');
  await new Promise((res) => setTimeout(res, 5)); /* ms-boundary — नई entry बाद में */
  issues.recordOcrIssue({ level: 'error', flow: 'erp', message: 'नई गड़बड़' });
  eq(issues.ocrIssuesPending(), 1, 'नई entry बाक़ी');
  issues._setIssueClientForTests(null);
});

await check('सुरक्षा: module में service-key JWT नहीं (anon client ही)', () => {
  const s = src('src/lib/ocrIssues.js');
  assert.ok(!s.includes('eyJhbGciOiJIUzI1NiIs'), 'service key लीक नहीं');
  assert.ok(!s.includes('SUPABASE_SERVICE'), 'service-role reference नहीं');
});

/* ────────────────────────────────────────────────────────────
   2. undefined-बग फ़िक्स (12-Oct स्क्रीनशॉट की जड़)
   ──────────────────────────────────────────────────────────── */
console.log('\n2. undefined-बग फ़िक्स:');
const ocrSrc = src('src/lib/ocr.js');
const remSrc = src('src/lib/remarksParser.js');

await check('ocr.js + remarksParser: timedOut फ़्लैग सेट (withTimeout null-resolve सच्चाई)', () => {
  assert.ok(ocrSrc.includes('timedOut: !value'), 'ocr.js में फ़्लैग');
  assert.ok(remSrc.includes('timedOut: !value'), 'remarksParser.js में फ़्लैग');
});

await check('डेड चेक गया — पुराना (w.ok && !w.value) कहीं नहीं', () => {
  assert.ok(!ocrSrc.includes('w && w.ok && !w.value'), 'ocr.js साफ़');
  assert.ok(!remSrc.includes('w && w.ok && !w.value'), 'remarksParser.js साफ़');
});

await check('टाइम-आउट वाला worker अब "समय-सीमा Ns पार — टाइम-आउट" कहता है ("undefined" नहीं)', () => {
  assert.ok(ocrSrc.includes('समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार — टाइम-आउट'), 'ocr.js failures line');
  assert.ok(remSrc.includes('समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार — टाइम-आउट'), 'remarks failures line');
});

await check('rescue अब जीवित: allTimedOut = timedOut फ़्लैग से (पहले कभी true ही नहीं होता था)', () => {
  assert.ok(ocrSrc.includes('const allTimedOut = wSettled.every(w => w && w.timedOut)'), 'ocr.js');
  assert.ok(remSrc.includes('const allTimedOut = wSettled.every(w => w && w.timedOut)'), 'remarksParser.js');
});

await check('winner-path scorecard: टाइम-आउट worker "timeout" status पाता है (error नहीं)', () => {
  assert.ok(ocrSrc.includes('if (w.timedOut) {\n          return { tag: anchorTag, role: \'key-worker\', status: \'timeout\''), 'ocr.js winner-path');
  assert.ok(remSrc.includes('if (w.timedOut) {\n          return { tag: anchorR.tag, role: \'key-worker\', status: \'timeout\''), 'remarks winner-path');
});

/* ────────────────────────────────────────────────────────────
   3. वायरिंग — तीनों modules में recordOcrIssue
   ──────────────────────────────────────────────────────────── */
console.log('\n3. recordOcrIssue वायरिंग:');
const erpSrc = src('src/lib/erpOcr.js');
const deSrc = src('src/components/DailyEntry.jsx');
const spSrc = src('src/components/SupplyPosition.jsx');
const euSrc = src('src/components/ErpUpload.jsx');
const repSrc = src('src/components/RemarksEventsPanel.jsx');
const panelSrc = src('src/components/OcrIssuesPanel.jsx');

await check('ocr.js: फटी readings → error + rescue/Tier-2/WebView/relay → warn (5 record sites)', () => {
  assert.ok(ocrSrc.includes("import { recordOcrIssue } from './ocrIssues.js'"), 'import');
  assert.ok(ocrSrc.includes("level: 'error', flow: 'readings', stage: '4-key race (सारे fail)'"), 'error site');
  /* ★ T104: rescue warn अब हल्की photo वाला + WebView rescue warn भी */
  assert.ok(ocrSrc.includes("level: 'warn', flow: 'readings', stage: 'rescue (हल्की photo — T104)'"), 'diet-rescue warn');
  assert.ok(ocrSrc.includes("level: 'warn', flow: 'readings', stage: `Tier-2 (${fbModel})`"), 'Tier-2 warn');
  assert.ok(ocrSrc.includes("level: 'warn', flow: 'readings', stage: 'WebView rescue (Chromium — T104)'"), 'webview warn');
  assert.ok(ocrSrc.includes("level: 'warn', flow: 'readings', stage: 'सुपाबेस रिले (rescue)'"), 'relay warn');
});

await check('remarksParser: finish() single-hook — error + degraded warn दोनों', () => {
  assert.ok(remSrc.includes("import { recordOcrIssue } from './ocrIssues.js'"), 'import');
  assert.ok(remSrc.includes("level: 'error', flow: 'remarks', stage: 'टिप्पणी OCR'"), 'error');
  assert.ok(remSrc.includes('race.degraded'), 'degraded warn शर्त');
  assert.ok(remSrc.includes("stage: race.relayRescue ? 'सुपाबेस रिले'"), 'stage वर्गीकरण');
});

await check('erpOcr: all-readers-fail throw से पहले पूरी diagnosis दर्ज', () => {
  assert.ok(erpSrc.includes("import { recordOcrIssue } from './ocrIssues.js'"), 'import');
  assert.ok(erpSrc.includes("level: 'error', flow: 'erp', stage: 'ERP लॉगशीट (सारे readers fail)'"), 'error site');
  assert.ok(erpSrc.includes('racerState.map(rs => `• ${brief(rs)}`).join'), 'per-racer कारण detail में');
});

await check('DailyEntry + SupplyPosition: camera catch → error', () => {
  assert.ok(deSrc.includes("import { recordOcrIssue } from '../lib/ocrIssues.js'"), 'DailyEntry import');
  assert.ok(deSrc.includes("level: 'error', flow: 'readings', stage: 'camera-scan'"), 'DailyEntry site');
  assert.ok(spSrc.includes("import { recordOcrIssue } from '../lib/ocrIssues.js'"), 'SupplyPosition import');
  assert.ok(spSrc.includes("level: 'error', flow: 'remarks', stage: 'camera-scan'"), 'SupplyPosition site');
});

await check('ErpUpload: फटे भाग error + खाली घंटे warn + prep catch', () => {
  assert.ok(euSrc.includes("import { recordOcrIssue } from '../lib/ocrIssues.js'"), 'import');
  assert.ok(euSrc.includes("level: 'error', flow: 'erp', stage: 'भाग fail (partial)'"), 'partial-fail');
  assert.ok(euSrc.includes("level: 'warn', flow: 'erp', stage: 'खाली घंटे'"), 'empty-hours warn');
  assert.ok(euSrc.includes("level: 'error', flow: 'erp', stage: 'scan (prep)'"), 'prep catch');
});

await check('RemarksEventsPanel: पूरा कारण दिखता है (80 → 320 chars, multiline)', () => {
  assert.ok(repSrc.includes('String(parseError).slice(0, 320)'), '320 cap');
  assert.ok(!repSrc.includes('String(parseError).slice(0, 80)'), 'पुराना 80-cap गया');
  assert.ok(repSrc.includes('whitespace-pre-wrap'), 'multiline block');
});

/* ────────────────────────────────────────────────────────────
   4. OcrIssuesPanel — ऐप में दिखे (चारों जगह)
   ──────────────────────────────────────────────────────────── */
console.log('\n4. OcrIssuesPanel (ऐप में दिखे):');
await check('panel मौजूद + हर action wired', () => {
  assert.ok(panelSrc.includes('OCR इश्यू'), 'शीर्षक');
  assert.ok(panelSrc.includes('🔄 ऑनलाइन भेजें'), 'manual flush बटन');
  assert.ok(panelSrc.includes('📤 पूरी रिपोर्ट'), 'पूरी रिपोर्ट share');
  assert.ok(panelSrc.includes('initOcrIssueSync'), 'ऑनलाइन-लौटने listeners');
  assert.ok(panelSrc.includes('OCR_ISSUE_EVENT'), 'event refresh wired');
  assert.ok(panelSrc.includes('flushOcrIssues'), 'sendNow flush करता है');
});

await check('चारों जगह mount: DailyEntry + SupplyPosition + ErpUpload + DeveloperProfile', () => {
  assert.ok(deSrc.includes('OcrIssuesPanel compact'), 'DailyEntry');
  assert.ok(spSrc.includes('OcrIssuesPanel compact'), 'SupplyPosition');
  assert.ok(euSrc.includes('<OcrIssuesPanel />'), 'ErpUpload');
  assert.ok(src('src/components/DeveloperProfile.jsx').includes('<OcrIssuesPanel compact />'), 'DeveloperProfile');
});

await check('online reader script मौजूद (AI-developer निदान)', () => {
  const r = src('scripts/read_ocr_issues.mjs');
  assert.ok(r.includes('ocr_issues_'), 'row prefix ढूँढता है');
  assert.ok(r.includes('system_config'), 'टेबल');
});

/* ────────────────────────────────────────────────────────────
   5. version pins
   ──────────────────────────────────────────────────────────── */
console.log('\n5. version pins:');
await check('package.json 1.3.44 + build.gradle vc51/1.3.44 + APP_VERSION', async () => {
  eq(JSON.parse(src('package.json')).version, '1.3.44');
  const g = src('android/app/build.gradle');
  assert.ok(g.includes('versionCode 51'), 'vc51');
  assert.ok(g.includes('versionName "1.3.44"'), '1.3.44');
  const ocrMod = await import('../src/lib/ocr.js');
  eq(ocrMod.APP_VERSION, '1.3.44');
});

/* ── functional: record→flush की पूरी shape वही जो ocr.js failure-path भेजता है ── */
await check('functional: ocr.js failure-path जैसी entry → format + upsert payload', async () => {
  issues.clearOcrIssues();
  /* यह बिल्कुल वही shape है जो ocr.js का T103 error-site भेजता है */
  issues.recordOcrIssue({
    level: 'error', flow: 'readings', stage: '4-key race (सारे fail)',
    message: 'दैनिक ऊर्जा readings का OCR नहीं हो सका — 4 key-workers fail',
    detail: 'key-worker #1 (AQ.Ab8RN6L7f...): समय-सीमा 90s पार — टाइम-आउट (नेट धीमा/AI व्यस्त)\nkey-worker #2 (AQ.Ab8RNdR...): समय-सीमा 90s पार — टाइम-आउट (नेट धीमा/AI व्यस्त)',
    ms: 95000, extra: { workers: '4', model: 'gemini-3.8-flash' }, appVersion: '1.3.44',
  });
  const e = issues.readOcrIssues()[0];
  assert.ok(issues.formatOcrIssue(e).includes('कारण:'), 'formatter कारण दिखाता है');
  assert.ok(issues.formatOcrIssue(e).includes('workers: 4 · model: gemini-3.8-flash'), 'extra दिखता है');
  let cap2 = null;
  issues._setIssueClientForTests({ from: () => ({ upsert: (row) => { cap2 = row; return Promise.resolve({}); } }) });
  const r = await issues.flushOcrIssues();
  eq(r.ok, true);
  assert.ok(cap2.payload.issues[0].detail.includes('टाइम-आउट (नेट धीमा/AI व्यस्त)'), 'असली कारण ऑनलाइन जाता है (undefined नहीं)');
  issues._setIssueClientForTests(null);
});

/* ── नतीजा ── */
console.log(`\n══ T103: ${PASS} pass, ${FAIL} fail / ${PASS + FAIL} total ══`);
if (FAIL > 0) process.exit(1);

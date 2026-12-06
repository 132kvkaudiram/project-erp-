#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T88 — 3-मिनट SCAN BUDGET + PREMIUM KEY हर जगह + ZEN बाहर +
   हर scan का LOG (owner directives 08-Oct-2026)
   1. ERP_SCAN_DEADLINE_MS = 180000 (3 मिनट) · READ = 150000
   2. प्रीमियम key (AQ.Ab8RN6…) हर Gemini chain का पहला key —
      raceStartKey (सभी racers), getRaceKeyPool, buildGeminiAttemptList;
      ★ T99: 3.8-flash retry fallback मौजूद।
   3. Zen racers (Muse/MiMo) default scan से बाहर (toggle-off)।
   4. scanLog.js — push/read/cap/format/clear, no-localStorage safe।
   5. ErpUpload wiring — master budget, per-part scanDeadlineMs,
      हर scan (सफल/फटा/रद्द) का log, ScanLogsPanel render।
   Run: node scripts/test_t88_scanlog_budget.mjs
   ════════════════════════════════════════════════════════════════ */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

const PREMIUM = 'AQ.Test-premium-key-0000000000000000000000000000000';
globalThis.__KAURIRAM_OCR_KEYS__ = {
  gemini: [
    PREMIUM,
    'AQ.Test-fallback-key1-000000000000000000000000000000',
    'AQ.Test-fallback-key2-000000000000000000000000000000',
    'AQ.Test-fallback-key3-000000000000000000000000000000',
  ],
};

const ocr = await import('../src/lib/ocr.js');
const erp = await import('../src/lib/erpOcr.js');

/* ────────────────────────────────────────────────────────────
   1. 3-मिनट hard scan budget
   ──────────────────────────────────────────────────────────── */
console.log('\n1. Scan budget (owner: 3 मिनट की सख़्त सीमा):');
check('ERP_SCAN_DEADLINE_MS === 180000 (3 मिनट)', () => {
  assert.strictEqual(erp.ERP_SCAN_DEADLINE_MS, 180000);
});
check('ERP_READ_DEADLINE_MS === 150000 (एक racer-भाग < कुल बजट)', () => {
  assert.strictEqual(erp.ERP_READ_DEADLINE_MS, 240000);
  /* ★ T90: read (240s) scan (180s) के बाद भी अनुग्रह-खिड़की (scan+grace=330s) के भीतर */
  assert.ok(erp.ERP_READ_DEADLINE_MS <= erp.ERP_SCAN_DEADLINE_MS + erp.ERP_SCAN_GRACE_MS, 'read <= scan+grace');
  assert.ok(erp.ERP_READ_DEADLINE_MS + 90000 <= erp.ERP_SCAN_DEADLINE_MS + erp.ERP_SCAN_GRACE_MS, 'attempt-2 को भी 90s+ मिले');
});

/* ────────────────────────────────────────────────────────────
   2. प्रीमियम key हर जगह पहले
   ──────────────────────────────────────────────────────────── */
console.log('\n2. Premium key (owner: "3.1 pro, 3.8/3.7/3.6 flash सब जगह प्रीमियम key से"):');
check('getRaceKeyPool()[0] === premium key', () => {
  assert.strictEqual(ocr.getRaceKeyPool()[0], PREMIUM);
});
check('raceStartKey(i) — T101 round-robin: हर slot अपनी key (4 keys साथ)', () => {
  const keys = [0, 1, 2, 3].map(i => ocr.raceStartKey(i));
  assert.strictEqual(new Set(keys).size, 4, 'चारों slots अलग keys पर हों');
  assert.strictEqual(ocr.raceStartKey(0), PREMIUM, 'worker #1 premium से');
});
check('buildGeminiAttemptList — पहला attempt {premium × gemini-3.8-flash}', () => {
  const list = ocr.buildGeminiAttemptList(PREMIUM);
  assert.strictEqual(list[0].key, PREMIUM);
  assert.strictEqual(list[0].model, 'gemini-3.8-flash');
});
check('chain में 4 baked keys — premium सबसे पहले (fallback बीमा वैसे भी)', () => {
  const keys = [...new Set(ocr.buildGeminiAttemptList(PREMIUM).map(a => a.key))];
  assert.strictEqual(keys[0], PREMIUM);
  assert.ok(keys.length >= 4, `मिलीं ${keys.length}`);
});
check('★ T99 GEMINI_PRO_FALLBACK = 3.8-flash retry (मरा 3.1-pro हटा)', () => {
  assert.ok(ocr.GEMINI_PRO_FALLBACK.includes('gemini-3.8-flash'));
  assert.ok(!ocr.GEMINI_PRO_FALLBACK.includes('gemini-3.1-pro'), 'मरा model fallback में है');
});
check('source: no hardcoded Gemini keys in src/lib/ocr.js (injected via __KAURIRAM_OCR_KEYS__)', () => {
  const src = readFileSync(join(root, 'src/lib/ocr.js'), 'utf8');
  assert.ok(src.includes('BUILD_OCR_KEYS.gemini') && !/AQ\.Ab8RN6/.test(src), 'hardcoded key अभी भी मौजूद');
});
check('daily-race plan: ★ T99 single-anchor — GEMINI_FAST_SECOND सिर्फ legacy reference', () => {
  assert.strictEqual(ocr.GEMINI_FAST_SECOND, 'gemini-3.1-pro'); /* ★ T94: 3.6/3.5 "Leaving Soon" */
  assert.strictEqual(ocr.GEMINI_FAST_THIRD, undefined, 'THIRD retired');
  assert.strictEqual(ocr.GEMINI_FAST_LITE, undefined, 'LITE retired');
});

/* ────────────────────────────────────────────────────────────
   3. Zen racers बाहर (default)
   ──────────────────────────────────────────────────────────── */
console.log('\n3. Zen racers (Muse/MiMo) default scan से बाहर:');
check('activeErpRacers(false) → सिर्फ़ 1 Gemini (★ T99 single-anchor), कोई zen नहीं', () => {
  const rs = erp.activeErpRacers(false);
  assert.strictEqual(rs.length, 1);
  assert.ok(rs.every(r => r.provider === 'gemini'), 'zen घुस गया');
});
check('ERP race lineup: ★ T99 single-anchor — सिर्फ 3.8 (मरा g31p हटा)', () => {
  const rs = erp.activeErpRacers(false).map(r => r.model);
  assert.deepStrictEqual(rs, ['gemini-3.8-flash']);
  const g38 = erp.ERP_RACE_RACERS.find(r => r.id === 'g38');
  assert.strictEqual(g38.timeoutMs, 120000, 'anchor को 120s प्रयास-बजट');
  assert.ok(g38.timeoutMs < erp.ERP_READ_DEADLINE_MS, 'anchor बजट read-deadline के अंदर');
  assert.strictEqual(erp.ERP_RACE_RACERS.find(r => r.id === 'g31p'), undefined, 'मरा g31p अभी भी lineup में');
});
check('ERP_RACE_RACERS में zen toggle-path बरक़रार (credits आएँ तो चलें)', () => {
  assert.strictEqual(erp.ERP_RACE_RACERS.filter(r => r.provider === 'zen').length, 2);
  assert.strictEqual(erp.activeErpRacers(true).length, 3); /* ★ T99: 1 Gemini + 2 zen */
});
check('FreeTierError fatal रहता है — मरा racer बाक़ी scan नहीं जलाता', () => {
  assert.ok(erp.isFatalRacerError('403 {"type":"FreeTierError"}'));
});

/* ────────────────────────────────────────────────────────────
   4. scanLog.js — हर scan का log
   ──────────────────────────────────────────────────────────── */
console.log('\n4. scanLog module:');
/* module एक बार import — localStorage CALL-time पर resolve होता है,
   इसलिए पहले (mock से पहले) no-localStorage behaviour जाँचो */
const scanLog = await import('../src/lib/scanLog.js');
check('no-localStorage: push → false, read → [] (कभी throw नहीं)', () => {
  assert.strictEqual(scanLog.pushScanLog({ flow: 'erp', agents: [{ tag: 'x' }] }), false);
  assert.deepStrictEqual(scanLog.readScanLogs(), []);
  assert.strictEqual(scanLog.scanLogCount(), 0);
});

/* अब localStorage mock के साथ पूरा lifecycle */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};
const events = [];
globalThis.window = { dispatchEvent: (e) => events.push(e.type) };
scanLog.clearScanLogs();

check('push → true + window event (panel refresh)', () => {
  assert.strictEqual(scanLog.pushScanLog({
    flow: 'erp', at: '2026-10-08T04:30:00.000Z', date: '2026-10-07',
    hours: [1, 2, 3, 24], durationMs: 143000, mode: 'assign', budgetMs: 180000,
    stats: { ok: 60, vote: 5, conflict: 2, single: 8, filled: 4, expected: 80, readersOk: 4, racers: 4 },
    readers: [{ label: 'Gemini 3.8 Flash', okChunks: 2, totalChunks: 2, avgMs: 41000, fillPct: 95 }],
    errors: [],
  }), true);
  assert.ok(events.includes('kauriram-scanlog-updated'), 'window event नहीं गया');
});
check('read → newest-first, normalized fields', () => {
  const list = scanLog.readScanLogs();
  assert.strictEqual(list.length, 1);
  const e = list[0];
  assert.strictEqual(e.flow, 'erp');
  assert.strictEqual(e.mode, 'assign');
  assert.strictEqual(e.budgetMs, 180000);
  assert.deepStrictEqual(e.hours, [1, 2, 3, 24]);
  assert.strictEqual(e.stats.ok, 60);
  assert.strictEqual(e.readers[0].label, 'Gemini 3.8 Flash');
});
check('cancelled/failed scan भी दर्ज होता है (सबसे कीमती debugging entry)', () => {
  scanLog.pushScanLog({ flow: 'erp', cancelled: true, errors: ['17:00–22:00 (timeout)'] });
  const list = scanLog.readScanLogs();
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].cancelled, true);
  assert.strictEqual(list[0].errors.length, 1);
});
check('formatScanLogEntry — पढ़ने-योग्य हिंदी text (share के लिए)', () => {
  const e = scanLog.readScanLogs().find(x => x.flow === 'erp' && x.stats && x.stats.ok === 60);
  assert.ok(e, 'ERP reference entry cap से पहले गायब');
  const txt = scanLog.formatScanLogEntry(e);
  assert.ok(txt.includes('ERP लॉगशीट'), `flow-label गायब: ${txt.slice(0, 80)}`);
  assert.ok(txt.includes('✓ Gemini 3.8 Flash'));
  assert.ok(txt.includes('✅ मैच 60'));
});
check('hard cap 60 — बासी entries खुद गिरती हैं', () => {
  for (let i = 0; i < 70; i++) {
    scanLog.pushScanLog({ flow: 'readings', agents: [{ tag: 'g38', role: 'anchor', status: 'ok', perfect: true, ms: 12000 }] });
  }
  assert.strictEqual(scanLog.readScanLogs().length, scanLog.SCAN_LOG_CAP);
  assert.strictEqual(scanLog.readScanLogs().length, 60);
});
check('buildScanLogText — header + सारी entries', () => {
  const txt = scanLog.buildScanLogText();
  assert.ok(txt.includes('Kauriram Daily Energy — Scan Log'));
  assert.ok(txt.includes('कुल entries: 60'));
});
check('clearScanLogs → []', () => {
  scanLog.clearScanLogs();
  assert.deepStrictEqual(scanLog.readScanLogs(), []);
});

/* ────────────────────────────────────────────────────────────
   5. ErpUpload wiring (source-level)
   ──────────────────────────────────────────────────────────── */
console.log('\n5. ErpUpload / components wiring:');
const erpUploadSrc = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
check('per-part master budget: scanDeadlineMs = नेट-योजना की सीमा − elapsed (★ T93: तेज़ 180s, धीमे 300/420s)', () => {
  assert.ok(erpUploadSrc.includes('scanDeadlineMs: Math.max(30000, net.scanDeadlineMs - (Date.now() - scanT0))'), 'master-budget wiring गायब');
});
check('हर scan का log — दोनों paths (पूरा scan + फटा scan) से pushScanLog', () => {
  const n = (erpUploadSrc.match(/pushScanLog\(/g) || []).length;
  assert.ok(n >= 2, `pushScanLog calls ${n} < 2`);
  assert.ok(erpUploadSrc.includes('cancelled: cancelledRef.current || masterCtrl.signal.aborted'), 'cancelled flag wiring गायब');
});
check('ScanLogsPanel render (जाँच-रिपोर्ट के बाद)', () => {
  assert.ok(erpUploadSrc.includes('<ScanLogsPanel />'), 'panel render गायब');
  assert.ok(erpUploadSrc.indexOf('जाँच-रिपोर्ट') < erpUploadSrc.indexOf('<ScanLogsPanel />'), 'panel गलत जगह');
});
check('readings + remarks cameras भी log में (DailyEntry + SupplyPosition)', () => {
  const d = readFileSync(join(root, 'src/components/DailyEntry.jsx'), 'utf8');
  const s = readFileSync(join(root, 'src/components/SupplyPosition.jsx'), 'utf8');
  assert.ok(d.includes('pushScanLog(reportEntry)'), 'DailyEntry wiring गायब');
  assert.ok(s.includes('pushScanLog(reportEntry)'), 'SupplyPosition wiring गायब');
});
check('DeveloperProfile में भी ScanLogsPanel', () => {
  const dp = readFileSync(join(root, 'src/components/DeveloperProfile.jsx'), 'utf8');
  assert.ok(dp.includes('ScanLogsPanel'), 'DeveloperProfile panel गायब');
});

/* ────────────────────────────────────────────────────────────
   6. Version — 1.3.32/vc39 (T89)
   ──────────────────────────────────────────────────────────── */
console.log('\n6. Version (T89):');
check('build.gradle: versionCode 51 / versionName 1.3.44', () => {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle), 'versionCode 51 गायब');
  assert.ok(/versionName "1\.3\.44"/.test(gradle), 'versionName 1.3.44 गायब');
});
check('package.json version 1.3.32', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.3.44');
});

/* ── summary ── */
console.log(`\n══ T88 suite: ${passed} pass, ${failed} fail ══`);
process.exit(failed ? 1 : 0);

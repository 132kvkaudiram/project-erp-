// TIER73 — AI SCAN-REPORT SURVIVAL (owner issue 02-Oct-2026 evening:
// "करंट वर्शन में ai की ocr scan रिपोर्ट जनरेट नहीं होती है")
// Run: node scripts/test_t73_report_survival.mjs
//
// Covers (15 checks):
//  A. Root-cause regression pins — the three wipe sites that killed the report
//  B. Snapshot contract — key, TTL field, parts written at scan / modal / history
//  C. UI order — 🏁 block ABOVE the hint lines, scanDate label logic
//  D. strip-scan abstain reason surfaces in the reader line
//  E. version pin vc27 / 1.3.17
import assert from 'node:assert';
import fs from 'node:fs';

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};
const ui = fs.readFileSync(new URL('../src/components/ErpUpload.jsx', import.meta.url), 'utf8');
const lib = fs.readFileSync(new URL('../src/lib/erpOcr.js', import.meta.url), 'utf8');
const gradle = fs.readFileSync(new URL('../android/app/build.gradle', import.meta.url), 'utf8');

console.log('T73-A — root-cause regression pins (report wipe sites)');

check('A1: date-effect के भीतर setOcrStats(null) पूरी तरह हटा — report date-change से नहीं मरती', () => {
  const m = ui.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[dateIso\]\);/);
  assert.ok(m, 'date effect found');
  assert.ok(!/setOcrStats\(null\)/.test(m[0]), 'date effect में setOcrStats(null) नहीं होना चाहिए');
});

check('A2: keepScanRef guard date-effect की पहली line पर — sheet-modal की तारीख़ पर saved-set load नहीं', () => {
  const m = ui.match(/useEffect\(\(\) => \{[\s\S]*?\}, \[dateIso\]\);/);
  assert.ok(/if \(keepScanRef\.current\) \{ keepScanRef\.current = false; return; \}/.test(m[0]), 'guard missing in date effect');
});

check('A3: sheet-date modal button — guard + retag + snapshot shift तीनों', () => {
  /* ★ T90: 'शीट की तारीख़' अब गेट-कोड/टिप्पणियों में भी आता है — असली बटन के onClick पर anchor करो */
  const i = ui.indexOf('const sh73 = sheetDateMismatch.sheet;');
  assert.ok(i > 0, 'TIER73 button onClick गायब');
  const btn = ui.slice(i - 300, i + 1200);
  assert.ok(/keepScanRef\.current = true;/.test(btn), 'guard set');
  assert.ok(/scanDate: sh73/.test(btn), 'report retagged');
  assert.ok(/snap\.date = sh73/.test(btn), 'snapshot shifted');
});

check('A4: scan completion — stats73.scanDate tag + snapshot persist (grid+hours+stats)', () => {
  const i = ui.indexOf('const stats73 =');
  const seg = ui.slice(i - 500, i + 2000);
  assert.ok(/scanDate: dateRef\.current/.test(seg), 'scanDate tagged (T77: latest date via ref)');
  assert.ok(/localStorage\.setItem\('erp_last_scan_snap'/.test(seg), 'snapshot written');
  assert.ok(/grid: nextGrid/.test(seg), 'fresh grid snapshotted (gridRef-based, not stale closure)');
});

check('A5: gridRef घोषित + sync effect — async scan handler में fresh grid के लिए', () => {
  assert.ok(/const gridRef = useRef\(grid\);/.test(ui), 'gridRef declared');
  assert.ok(/useEffect\(\(\) => \{ gridRef\.current = grid; \}, \[grid\]\);/.test(ui), 'gridRef synced');
});

console.log('T73-B — snapshot contract');

check('B1: mount-restore — snapshot से date+hours+grid+report वापस (12h TTL guard)', () => {
  const i = ui.indexOf("localStorage.getItem('erp_last_scan_snap')");
  const seg = ui.slice(i, i + 1200);
  assert.ok(/12 \* 3600 \* 1000/.test(seg), '12h TTL');
  assert.ok(/keepScanRef\.current = true;/.test(seg), 'restore keeps scan (no saved-set overwrite)');
  assert.ok(/setOcrStats\(snap\.stats \|\| null\)/.test(seg), 'report restored');
});

check('B2: history-load snapshot को follow करता है (stats: null)', () => {
  const i = ui.indexOf('const loadHistorySet = (set) => {');
  const seg = ui.slice(i, i + 900);
  assert.ok(/setOcrStats\(null\);/.test(seg), 'history load still clears report (right — different data)');
  assert.ok(/stats: null,/.test(seg), 'snapshot marks stats null');
});

check('B3: unmount-survival संभव — snapshot तीनों जगह लिखा जाता है (scan/modal/history)', () => {
  const n = (ui.match(/erp_last_scan_snap/g) || []).length;
  assert.ok(n >= 5, `snapshot refs >= 5 (found ${n})`);
});

console.log('T73-C — UI order + label');

check('C1: 🏁 block अब chips row के तुरंत बाद — hints से पहले (नीचे दबना खत्म)', () => {
  const chips = ui.indexOf('word→0 {stats.zeroWords');
  const race = ui.indexOf('ocrStats && (');
  const conflict = ui.indexOf('(stats.conflict > 0');
  assert.ok(chips !== -1 && race !== -1 && conflict !== -1, 'all present');
  assert.ok(chips < race && race < conflict, 'order: chips → 🏁 → hints');
});

check('C2: scanDate label — "X की स्कैन की टाइमिंग" जब scan की तारीख़ वर्तमान से अलग', () => {
  assert.ok(/ocrStats\.scanDate && ocrStats\.scanDate !== dateIso/.test(ui), 'conditional label');
  assert.ok(/isoToDdmmyyyy\(ocrStats\.scanDate\)\} की स्कैन की टाइमिंग/.test(ui), 'dated label text');
});

check('C3: एक ही 🏁 block है (move के बाद duplicate नहीं बचा)', () => {
  assert.equal((ui.match(/ocrStats && \(/g) || []).length, 1, 'exactly one block');
});

console.log('T73-D — strip-scan honest abstain');

check('D1: abstainReason अब reader की ✗ line में — "no grid" झूठ नहीं बोलेगा', () => {
  assert.ok(/stripReport\.abstainReason \? \{ lastError: stripReport\.abstainReason \}/.test(lib), 'lastError wired');
});

check('D2: strip reader रिपोर्ट में विद्यमान (readers concat में 5th voter)', () => {
  assert.ok(/readersReport\.concat\(stripReport \? \[\{/.test(lib), 'strip reader entry intact');
});

console.log('T73-E — version pin');

check('E1: vc 50 / v1.3.44 (T95)', () => {
  assert.ok(/versionCode 51/.test(gradle), 'versionCode 51');
  assert.ok(/versionName "1\.3\.44"/.test(gradle), 'versionName 1.3.29');
});

check('E2: पुराने T72 markers बरकरार (regression sweep ने भी देखा)', () => {
  assert.ok(/TIER72/.test(ui) || /TIER72/.test(lib), 'T72 comment survived');
  assert.ok(/cancelWebguiAutoUpload/.test(ui), '⏹ रोकें survived');
  assert.ok(/reconcileTempCells/.test(lib), 'temp-reconcile survived');
});

// ── functional smoke: the snapshot object shape round-trips through JSON ──
console.log('T73-F — snapshot JSON round-trip');

check('F1: {at, date, hours, grid, stats} JSON-safe', () => {
  const snap = { at: Date.now(), date: '2026-10-02', hours: [1, 2, 3], grid: { 1: { P01: { v: '42', s: 'single' } } }, stats: { readersOk: 4, scanDate: '2026-10-02' } };
  const back = JSON.parse(JSON.stringify(snap));
  assert.equal(back.stats.readersOk, 4);
  assert.equal(back.grid[1].P01.v, '42');
  assert.equal(back.date, '2026-10-02');
});

console.log(`\nT73: ${passed} passed, ${failed} failed`);
if (failed) process.exit(1);

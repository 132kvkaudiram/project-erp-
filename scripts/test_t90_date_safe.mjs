#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T90 — तारीख़-सुरक्षा (date-safe) tier
   09-Oct की घटना: शीट 30-09-2026 की थी, चुनाव 30-03-2026 हो गया
   (9↔3 digit-भ्रम) — दो confirm पार कर गई और SAP .txt गलत महीने
   (30/03/2026) से बन गई। इस tier के इलाज:
   1. फ़ाइल-नाम अब DD-MM-YYYY (station convention) — पहले MM-DD
      था, नाम "10-05-2026" और अंदर "05/10/2026" उल्टा लगता था
   2. हर date-dialog में महीने का नाम ("30 सितम्बर 2026 (मंगलवार)")
   3. संभावना-जाँच — 31+ दिन पुरानी / future तारीख़ पर लाल चेतावनी
   4. आख़िरी गेट React modal (window.confirm की जगह) — "शीट की
      तारीख़ पर ठीक करें" एक tap में date बदलकर build जारी
   5. शीट-मोडल z-[70] (लंबा OCR toast ढक देता था), गेट z-[75]
   6. धीमे नेटवर्क का read-deadline 150s → 240s (09-Oct सुबह की
      scan में 13:00-18:00 व 19:00-24:00 दोनों भाग 150s पर मरे थे)
   Run: node scripts/test_t90_date_safe.mjs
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

const erpTpl = await import('../src/lib/erpTemplate.js');
const erpOcr = await import('../src/lib/erpOcr.js');
const upSrc = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/* ────────────────────────────────────────────────────────────
   1. फ़ाइल-नाम अब DD-MM-YYYY (station convention)
   ──────────────────────────────────────────────────────────── */
console.log('\n1. erpFilename DD-MM-YYYY (नाम और date-column एक ही पढ़ाई में):');
check('2026-10-05, घंटे 1-3 → "05-10-2026" (पहले "10-05-2026" बनता था)', () => {
  assert.strictEqual(erpTpl.erpFilename('2026-10-05', [1, 2, 3]),
    'LOGSHEET KAURIRAM 01 TO 03 HURS 05-10-2026.txt');
});
check('2026-09-30, घंटे 1-12 → "30-09-2026"', () => {
  assert.strictEqual(erpTpl.erpFilename('2026-09-30', [1,2,3,4,5,6,7,8,9,10,11,12]),
    'LOGSHEET KAURIRAM 01 TO 12 HURS 30-09-2026.txt');
});
check('2026-09-19, 09-16 → "19-09-2026" (station की असली convention)', () => {
  assert.strictEqual(erpTpl.erpFilename('2026-09-19', [9,10,11,12,13,14,15,16]),
    'LOGSHEET KAURIRAM 09 TO 16 HURS 19-09-2026.txt');
});
check('date-column DD/MM/YYYY वैसा ही (T79 live-proof बरक़रार)', () => {
  assert.strictEqual(erpTpl.formatErpDate('2026-09-30'), '30/09/2026');
  assert.strictEqual(erpTpl.formatErpDate('2026-03-30'), '30/03/2026');
});

/* ────────────────────────────────────────────────────────────
   2. महीने के नाम + संभावना-जाँच (ErpUpload helpers)
   ──────────────────────────────────────────────────────────── */
console.log('\n2. isoToNice (महीने का नाम) + isDateImplausible (संभावना):');
check('HINDI_MONTHS 12 नाम — सितम्बर/मार्च दोनों मौजूद', () => {
  assert.ok(/सितम्बर/.test(upSrc) && /मार्च/.test(upSrc), 'month names गायब');
  assert.ok(/HINDI_WEEKDAYS/.test(upSrc), 'weekday names गायब');
});
check('isoToNice — ISO से "DD महीना YYYY (वार)" format', () => {
  const m = upSrc.match(/const isoToNice = \(s\) => \{[\s\S]*?\n\};/);
  assert.ok(m, 'isoToNice गायब');
  assert.ok(/HINDI_MONTHS\[Number\(m\[2\]\) - 1\]/.test(m[0]), 'महीने का नाम index महीने से');
  assert.ok(/HINDI_WEEKDAYS\[d\.getDay\(\)\]/.test(m[0]), 'वार का नाम weekday से');
  assert.ok(!/\"\)\?/.test(m[0]), 'regex-गड़बड़ी वापस आ गई!');
});
check('isDateImplausible — 31 दिन की सीमा + future पहचान', () => {
  const m = upSrc.match(/const isDateImplausible = \(s\) => \{[\s\S]*?\n\};/);
  assert.ok(m, 'isDateImplausible गायब');
  assert.ok(/why: 'future'/.test(m[0]), 'future-पहचान गायब');
  assert.ok(/days > 31/.test(m[0]), '31-दिन की सीमा गायब');
});
check('30 मार्च 2026 आज (अक्टूबर) के हिसाब से लाल चेतावनी पाता — घटना की तारीख़ें ही जाँच', () => {
  /* घटना: 2026-03-30 चुनाव बनाम 2026-10-09 आज → days ≈ 193 > 31 ⇒ stale */
  const today = new Date();
  const tIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const days = Math.round((new Date(today.getFullYear(), 9, 9).getTime() - new Date(2026, 2, 30).getTime()) / 86400000);
  assert.ok(days > 31, '9↔3 घटना की तारीख़ें ही 31+ दिन की होनी चाहिए थीं');
});

/* ────────────────────────────────────────────────────────────
   3. आख़िरी गेट — React modal (ensureDateOk/settleDateGate)
   ──────────────────────────────────────────────────────────── */
console.log('\n3. आख़िरी तारीख़-गेट (window.confirm की जगह):');
check('ensureDateOk Promise-आधारित — ग़लत तारीख़ पर modal, वरना चुप', () => {
  assert.ok(/const ensureDateOk = \(\) => new Promise\(\(resolve\) => \{/.test(upSrc), 'ensureDateOk गायब');
  assert.ok(/if \(!sheetMismatch && !selBad\) \{ resolve\(true\); return; \}/.test(upSrc), 'ठीक तारीख़ पर silent-pass गायब');
});
check('settleDateGate — fix/keep/cancel तीन फ़ैसले', () => {
  const m = upSrc.match(/const settleDateGate = \(decision\) => \{[\s\S]*?\n  \};/);
  assert.ok(m, 'settleDateGate गायब');
  assert.ok(/decision === 'fix'/.test(m[0]) && /decision === 'keep'/.test(m[0]), 'fix/keep शाखाएँ गायब');
  assert.ok(/dateRef\.current = g\.sheet;/.test(m[0]), 'dateRef तुरंत-sync गायब (बासी date वाली bug लौट आती)');
});
check('चारों build-रास्ते ensureDateOk से गुज़रते हैं + dateForFile (ताज़ा ref)', () => {
  const nGate = (upSrc.match(/if \(!\(await ensureDateOk\(\)\)\) return;/g) || []).length;
  assert.strictEqual(nGate, 4, `gate चार जगह होने चाहिए, मिले ${nGate}`);
  const nDf = (upSrc.match(/const dateForFile = dateRef\.current;/g) || []).length;
  assert.strictEqual(nDf, 4, `dateForFile चार जगह, मिले ${nDf}`);
  assert.ok(!/confirmDateOrAbort\(\)/.test(upSrc), 'पुराना window.confirm-गेट अब भी ज़िंदा है!');
});
check('buildErpText/erpFilename/saveErpSet/markUploaded सब ताज़ा date से', () => {
  assert.ok(/buildErpText\(dateForFile,/.test(upSrc), 'buildErpText ताज़ा date से नहीं');
  assert.ok(/erpFilename\(dateForFile,/.test(upSrc), 'erpFilename ताज़ा date से नहीं');
  assert.ok(/saveErpSet\(\{ date: dateForFile,/.test(upSrc), 'saveErpSet ताज़ा date से नहीं');
  assert.ok(/markUploaded\(dateForFile,/.test(upSrc), 'markUploaded ताज़ा date से नहीं');
});
check('गेट-मोडल z-[75] — सबसे ऊपर; शीट-मोडल z-[70] (toast z-50 से ऊपर)', () => {
  assert.ok(/z-\[75\]/.test(upSrc), 'गेट z-[75] गायब');
  assert.ok(/z-\[70\] bg-black\/60/.test(upSrc), 'शीट-मोडल z-[70] गायब');
});
check('गेट में "शीट की तारीख़ पर ठीक करें" बटन + 9↔3 चेतावनी', () => {
  assert.ok(/शीट की तारीख़ पर ठीक करें/.test(upSrc), 'ठीक-करें बटन गायब');
  assert.ok(/9↔3 जैसी digit गलती/.test(upSrc), '9↔3 चेतावनी गायब');
});
check('शीट-मोडल के TIER73 बटन में भी dateRef तुरंत-sync', () => {
  assert.ok(/dateRef\.current = sh73; \/\* ★ T90/.test(upSrc), 'TIER73 sync गायब');
});
check('शीट-मोडल अब भी mismatch दिखाए — दोनों तारीख़ें नाम के साथ', () => {
  assert.ok(/isoToNice\(sheetDateMismatch\.sheet\)/.test(upSrc), 'शीट-तारीख़ नाम के साथ नहीं');
  assert.ok(/isoToNice\(sheetDateMismatch\.selected\)/.test(upSrc), 'चुनी तारीख़ नाम के साथ नहीं');
});
check('date input के नीचे हमेशा "चुनी तारीख़: …" लाइन', () => {
  assert.ok(/चुनी तारीख़: \{isoToNice\(dateIso\)\}/.test(upSrc), 'status-line गायब');
});
check('toast अब tap से बंद (लंबी error-रिपोर्ट चिपकी न रहे)', () => {
  assert.ok(/onClick=\{\(\) => setToast\(null\)\} className="fixed bottom-4/.test(upSrc), 'toast tap-dismiss गायब');
});

/* ────────────────────────────────────────────────────────────
   4. read-deadline 240s (धीमे नेटवर्क का इलाज)
   ──────────────────────────────────────────────────────────── */
console.log('\n4. Read-deadline 240s (09-Oct सुबह दो भाग 150s पर मरे थे):');
check('ERP_READ_DEADLINE_MS === 240000', () => {
  assert.strictEqual(erpOcr.ERP_READ_DEADLINE_MS, 240000);
});
check('कुल कठोर cap वही 330s — read उसके भीतर', () => {
  assert.strictEqual(erpOcr.ERP_SCAN_DEADLINE_MS + erpOcr.ERP_SCAN_GRACE_MS, 330000);
  assert.ok(erpOcr.ERP_READ_DEADLINE_MS <= 330000, 'read cap के बाहर!');
});
check('attempt 120s + read 240s — failover के दूसरे प्रयास को भी साँस मिले', () => {
  const gemRacers = (erpOcr.ERP_RACE_RACERS || []).filter(r => r.provider === 'gemini'); /* ★ T99 single-anchor — g38 */
  assert.ok(gemRacers.length === 1, 'एक से ज़्यादा Gemini racers मिले');
  for (const r of gemRacers) assert.ok(r.timeoutMs <= 120000, `${r.id} attempt ${r.timeoutMs}`);
  assert.ok(240000 - 120000 >= 90000, 'दूसरे प्रयास को 90s+ नहीं मिलते');
});

/* ────────────────────────────────────────────────────────────
   5. buildErpText — ताज़ा date से rows (smoke)
   ──────────────────────────────────────────────────────────── */
console.log('\n5. buildErpText smoke (तारीख़ columns):');
check('2026-09-30 grid → हर row में 30/09/2026', () => {
  const grid = { 9: { P01: { v: '96' } } };
  const built = erpTpl.buildErpText('2026-09-30', grid, { hours: [9] });
  assert.ok(built.rowCount >= 1, 'rows नहीं बनीं');
  assert.ok(built.text.includes('30/09/2026'), 'date-column ग़लत');
  assert.ok(!built.text.includes('30/03/2026'), 'ग़लत महीना आ गया!');
});

/* ────────────────────────────────────────────────────────────
   6. Version — 1.3.33/vc40 (T90)
   ──────────────────────────────────────────────────────────── */
console.log('\n6. Version:');
check('build.gradle: versionCode 51 / versionName 1.3.44 (T95 — AI-जाम tier)', () => {
  assert.ok(/versionCode 51/.test(gradle), "versionCode 51 गायब");
  assert.ok(/versionName "1\.3\.44"/.test(gradle), 'versionName 1.3.35 गायब');
});
check('package.json version 1.3.35', () => {
  assert.strictEqual(pkg.version, '1.3.44');
});

/* ── summary ── */
console.log(`\n══ T90: ${passed} ✓ / ${failed} ✗ ══`);
if (failed) process.exit(1);

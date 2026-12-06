// TIER67 OWNER-LOGIC TEST — B-फेज प्राथमिकता + तापमान अंतर (63MVA 2–3 /
// 40MVA 4–5) + मौसमी day-trend (मार्च–नवंबर: 3→7 गिरता, 9→19 बढ़ता;
// दिसंबर–फरवरी: कोई trend-check नहीं)
// Run: node scripts/test_t67_owner_logic.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Mock localStorage for Node (ocr.js reads provider settings lazily)
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const {
  buildErpPrompt, tempDiffValidate, tempTrendValidate, tempSeasonFor,
  resolveTempTrio,
} = await import(join(root, 'src/lib/erpOcr.js'));
const {
  ERP_CANONICAL_READINGS, enforceCloneRules,
} = await import(join(root, 'src/lib/erpTemplate.js'));
const { ERP_BLOCKS, buildStripPrompt } = await import(join(root, 'src/lib/erpStripScan.js'));

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; console.log(`  ✗ FAIL: ${name}: ${e.message}`); }
};
const c = (v) => ({ v: String(v), s: 'ok' });

/* ────────────────────────────────────────────────────────────
   1. PROMPT — Y-PHASE FIRST + DAY-PATTERN + SELF-CHECK bands
   ──────────────────────────────────────────────────────────── */
console.log('== 1. prompt: Y-phase first + day-pattern ==');

t('RULE 2 Y-PHASE FIRST: Y पहले, संदेह पर R/Y/B', () => {
  const p = buildErpPrompt([9]);
  assert.ok(/Y-PHASE FIRST/.test(p), 'RULE 2 heading carries Y-PHASE FIRST');
  assert.ok(p.includes('read Y for each phased'), 'Y-phase read instruction');
  assert.ok(p.includes('all R/Y/B in the same equipment and hour'));
  assert.ok(p.includes('null if unresolved'));
  assert.ok(!p.includes('pick the ONE written most clearly'), 'पुराना clearest-one wording हटा');
});

t('RULE 2b day-pattern: 3–7 गिरता · 9–19 बढ़ता · ठंड में flat', () => {
  const p = buildErpPrompt([9]);
  assert.ok(/RULE 2b — TRANSFORMER TEMPERATURE DAY-PATTERN/.test(p), 'RULE 2b present');
  assert.ok(p.includes('FALL slowly from the 3:00 row through the 7:00 row'), 'fall window 3→7');
  assert.ok(p.includes('RISE slowly from the 9:00 row through the 19:00 row'), 'rise window 9→19');
  assert.ok(p.includes('March–November'), 'warm-season months');
  assert.ok(p.includes('December–February'), 'winter months');
  assert.ok(p.includes('nearly FLAT'), 'winter flat note');
  assert.ok(p.includes('(e.g. 33 read for 53)'), 'misread example');
});

t('TEMP-AREA SELF-CHECK: owner के नए अंतर — 63MVA 3 · 40MVA 5', () => {
  const p = buildErpPrompt([9]);
  assert.ok(p.includes('63MVA ≤3'), '63MVA band 3');
  assert.ok(p.includes('40MVA ≤5'), '40MVA band 5');
  assert.ok(!p.includes('within 1–8 of the smaller'), 'पुराना 1–8 band हटा');
});

t('canonical hints: सभी 11 current readings में पहले Y प्राथमिकता', () => {
  const curHints = ERP_CANONICAL_READINGS.filter(r => r.key.startsWith('CUR_'));
  assert.strictEqual(curHints.length, 11, '11 canonical current readings');
  for (const r of curHints) {
    assert.ok(r.hint.includes('पहले Y'), `${r.key} hint में पहले Y निर्देश नहीं`);
  }
  assert.ok(!ERP_CANONICAL_READINGS.some(r => r.hint.includes('R/Y/B में सबसे साफ')), 'पुराना साफ-wording कहीं नहीं');
  assert.ok(!ERP_CANONICAL_READINGS.some(r => r.hint.includes('R/Y/B तीन sub-cells में से')), 'पुराना GOLA wording हटा');
});

t('strip prompt: Y-phase first + day-pattern rule', () => {
  const tf1 = ERP_BLOCKS.find(b => b.id === 'TF1');
  const feeder = ERP_BLOCKS.find(b => b.id !== 'TF1' && b.id !== 'TF2' && b.keys.some(k => k.startsWith('CUR_')));
  const pTf = buildStripPrompt(tf1, [9]);
  const pFd = buildStripPrompt(feeder, [9]);
  for (const p of [pTf, pFd]) {
    assert.ok(/y-phase first/i.test(p), 'strip: Y-phase first (GOLA uppercase variant भी)');
    assert.ok(p.includes('if smudged'), 'strip: fallback wording');
  }
  assert.ok(pTf.includes('TIER67 transformer-temperature day-pattern'), 'TF strip: day-pattern rule');
  assert.ok(pTf.includes('FALL slowly across the 3:00→7:00 rows'), 'TF strip: fall window');
  assert.ok(pTf.includes('RISE slowly across the 9:00→19:00 rows'), 'TF strip: rise window');
});

/* ────────────────────────────────────────────────────────────
   2. tempSeasonFor — मौसम की पहचान
   ──────────────────────────────────────────────────────────── */
console.log('== 2. tempSeasonFor ==');

t('मार्च–नवंबर = warm, दिसंबर–फरवरी = winter, अज्ञात = null', () => {
  assert.strictEqual(tempSeasonFor('2026-09-19'), 'warm', 'सितंबर warm');
  assert.strictEqual(tempSeasonFor('2026-03-01'), 'warm', '1 मार्च warm (boundary)');
  assert.strictEqual(tempSeasonFor('2026-11-30'), 'warm', '30 नवंबर warm (boundary)');
  assert.strictEqual(tempSeasonFor('2026-12-01'), 'winter', '1 दिसंबर winter (boundary)');
  assert.strictEqual(tempSeasonFor('2027-02-28'), 'winter', 'फरवरी winter');
  assert.strictEqual(tempSeasonFor('2027-01-15'), 'winter', 'जनवरी winter');
  assert.strictEqual(tempSeasonFor(null), null, 'null date → null');
  assert.strictEqual(tempSeasonFor(''), null, 'खाली date → null');
  assert.strictEqual(tempSeasonFor('19-09-2026'), null, 'गैर-ISO date → null (trend check off)');
});

/* ────────────────────────────────────────────────────────────
   3. tempTrendValidate — मौसमी day-trend
   ──────────────────────────────────────────────────────────── */
console.log('== 3. tempTrendValidate ==');

const dayGrid = (seq, key = 'OIL_TF1') => {
  const g = {};
  for (const [hour, val] of Object.entries(seq)) {
    g[hour] = { [key]: c(val), OIL_TF2: c(val), WIND_TF1: c(val - 2), WIND_TF2: c(val - 4) };
  }
  return g;
};

t('warm sheet: 3→7 में +4 की चढ़ाई → flag (kind trend, dir fall)', () => {
  const seq = { 3: 50, 4: 54, 5: 54, 6: 53, 7: 52 };
  const g = dayGrid(seq);
  const r = tempTrendValidate(g, '2026-09-19');
  assert.strictEqual(r.season, 'warm');
  const n = r.notes.find(x => x.key === 'OIL_TF1' && x.hour === 4);
  assert.ok(n, 'hour-4 का note मिले');
  assert.strictEqual(n.kind, 'trend');
  assert.strictEqual(n.dir, 'fall');
  assert.strictEqual(n.delta, 4);
  assert.strictEqual(g[4].OIL_TF1.s, 'temp', 'cell पर temp status लगे');
});

t('warm sheet: 9→19 में −6 की गिरावट → flag (dir rise)', () => {
  const seq = { 12: 52, 13: 46, 14: 46 };
  const g = dayGrid(seq);
  const r = tempTrendValidate(g, '2026-04-10');
  const n = r.notes.find(x => x.key === 'OIL_TF1' && x.hour === 13);
  assert.ok(n, 'hour-13 note');
  assert.strictEqual(n.dir, 'rise');
  assert.strictEqual(n.delta, -6);
});

t('warm sheet: smooth दिन (3→7 गिरता, 9→19 बढ़ता) → zero notes', () => {
  const seq = { 3: 51, 4: 50, 5: 50, 6: 49, 7: 49, 9: 50, 11: 51, 13: 52, 15: 52, 17: 53, 19: 53 };
  const g = dayGrid(seq);
  const r = tempTrendValidate(g, '2026-09-19');
  assert.strictEqual(r.notes.length, 0, 'कोई false-alarm नहीं');
});

t('winter sheet: वही उलट चालें → कोई flag नहीं (owner: ठंड में flat)', () => {
  const seq = { 3: 30, 4: 36, 5: 36, 12: 32, 13: 26 };
  const g = dayGrid(seq);
  const r = tempTrendValidate(g, '2026-12-21');
  assert.strictEqual(r.season, 'winter');
  assert.strictEqual(r.notes.length, 0, 'winter में trend-check बंद');
});

t('अज्ञात तारीख → trend-check बंद', () => {
  const seq = { 3: 50, 4: 56 };
  const g = dayGrid(seq);
  const r1 = tempTrendValidate(g, null);
  const r2 = tempTrendValidate(g, '19-09-2026'); // गैर-ISO — parse नहीं हुआ
  assert.strictEqual(r1.season, null);
  assert.strictEqual(r2.season, null);
  assert.strictEqual(r1.notes.length + r2.notes.length, 0);
});

t('windows के बाहर (शाम 20→21 गिरावट, रात 1→2, 7→8 सुबह) → कोई flag नहीं', () => {
  const seq = { 1: 52, 2: 60, 7: 50, 8: 44, 20: 53, 21: 40 };
  const g = dayGrid(seq);
  const r = tempTrendValidate(g, '2026-09-19');
  assert.strictEqual(r.notes.length, 0, 'owner के घंटों के बाहर check ही नहीं');
});

t('पहले से conflict/temp वाले cells छोड़े जाते हैं', () => {
  const g = { 3: { OIL_TF1: { v: '50', s: 'ok' } }, 4: { OIL_TF1: { v: '56', s: 'conflict' } } };
  const r = tempTrendValidate(g, '2026-09-19');
  assert.strictEqual(r.notes.length, 0, 'conflict cell flag नहीं हुआ');
  assert.strictEqual(g[4].OIL_TF1.s, 'conflict', 'conflict status बना रहा');
});

t('सिर्फ़ लगातार slots देखे जाते हैं (gap वाला pair skip)', () => {
  const g = { 3: { OIL_TF1: c(50) }, 5: { OIL_TF1: c(60) } };
  const r = tempTrendValidate(g, '2026-09-19');
  assert.strictEqual(r.notes.length, 0, '3→5 pair लगातार नहीं है');
});

/* ────────────────────────────────────────────────────────────
   4. tempDiffValidate — symmetric owner bands (यहाँ quick pins;
   पूरा भीड़-test test_erp_upload.mjs में है)
   ──────────────────────────────────────────────────────────── */
console.log('== 4. tempDiffValidate symmetric bands ==');

t('63MVA: |Δ|=4 साफ़, |Δ|=5 flag — दोनों दिशाओं में (★ T72 band: derived base+1=4 तक सामान्य)', () => {
  const g = {
    9:  { OIL_TF1: c(52), WIND_TF1: c(56) },  // Δ+4 साफ़ (T72)
    10: { OIL_TF1: c(52), WIND_TF1: c(48) },  // Δ−4 साफ़ (T72)
    11: { OIL_TF1: c(52), WIND_TF1: c(57) },  // Δ+5 flag
    12: { OIL_TF1: c(52), WIND_TF1: c(47) },  // Δ−5 flag
  };
  const v = tempDiffValidate(g);
  assert.strictEqual(g[9].WIND_TF1.s, 'ok');
  assert.strictEqual(g[10].WIND_TF1.s, 'ok');
  assert.strictEqual(g[11].WIND_TF1.s, 'temp');
  assert.strictEqual(g[12].WIND_TF1.s, 'temp');
  assert.strictEqual(v.length, 2);
});

t('40MVA: |Δ|=5 साफ़, |Δ|=6 flag — दोनों दिशाओं में', () => {
  const g = {
    9:  { OIL_TF2: c(54), WIND_TF2: c(59) },  // Δ+5 साफ़
    10: { OIL_TF2: c(54), WIND_TF2: c(49) },  // Δ−5 साफ़
    11: { OIL_TF2: c(54), WIND_TF2: c(60) },  // Δ+6 flag
    12: { OIL_TF2: c(54), WIND_TF2: c(48) },  // Δ−6 flag
  };
  const v = tempDiffValidate(g);
  assert.strictEqual(g[9].WIND_TF2.s, 'ok');
  assert.strictEqual(g[10].WIND_TF2.s, 'ok');
  assert.strictEqual(g[11].WIND_TF2.s, 'temp');
  assert.strictEqual(g[12].WIND_TF2.s, 'temp');
  assert.strictEqual(v.length, 2);
});

t('★ 19-09-26 AI-OCR regression: 40MVA oil 52 / wind 33 (Δ−19) → दोनों cells flag', () => {
  const g = { 18: { OIL_TF2: c(52), WIND_TF2: c(33) }, 21: { OIL_TF2: c(52), WIND_TF2: c(33) } };
  const v = tempDiffValidate(g);
  assert.strictEqual(v.length, 2, 'दोनों slots (6PM + 9PM) पकड़े गए');
  assert.ok(v.every(x => x.delta === -19), 'delta −19 रिपोर्ट में');
  assert.strictEqual(g[18].OIL_TF2.s, 'temp');
  assert.strictEqual(g[18].WIND_TF2.s, 'temp');
});

/* ────────────────────────────────────────────────────────────
   5. resolveTempTrio — winter median (Δ=0) अब असली median है
   ──────────────────────────────────────────────────────────── */
console.log('== 5. winter median (TIER67) ==');

t('ठंड का दिन: बराबर-बराकर temps का median 0 → survivor fix भी Δ0', () => {
  // ठंड में oil≈wind — तीन अच्छे घंटे Δ0 के साथ (46 V33-zone से दूर)
  const g = {
    9:  { OIL_TF1: c(46), WIND_TF1: c(46) },
    10: { OIL_TF1: c(47), WIND_TF1: c(47) },
    11: { OIL_TF1: c(45), WIND_TF1: c(45) },
    // leak slot: WIND में असली 46, OIL में garbage 12 (range-बाहर)
    5:  { WIND_TF1: c(46), OIL_TF1: c(12) },
  };
  resolveTempTrio(g);
  // hour 5: survivor 46 (WIND), OIL = 46 + median(0) = 46 (पहले fallback 2 से 48 बनता)
  assert.strictEqual(Number(g[5].OIL_TF1.v), 46, 'OIL = survivor + 0 (पहले +2 होता)');
  assert.strictEqual(Number(g[5].WIND_TF1.v), 46);
  assert.strictEqual(g[5].OIL_TF1.s, 'fix');
});

t('ठंड का दिन winding ऊपर (Δ−2) भी valid median sample है', () => {
  const g = {
    9:  { OIL_TF1: c(45), WIND_TF1: c(46) },  // Δ = −1
    10: { OIL_TF1: c(46), WIND_TF1: c(48) },  // Δ = −2
    11: { OIL_TF1: c(44), WIND_TF1: c(45) },  // Δ = −1 → median −1
    5:  { WIND_TF1: c(46), OIL_TF1: c(13) }, // survivor 46 → OIL = 46 + (−1) = 45
  };
  resolveTempTrio(g);
  assert.strictEqual(Number(g[5].OIL_TF1.v), 45, 'OIL = survivor + median(−1)');
});

t('गर्मी का दिन: पुराना behaviour बरकरार (Δ+2 median)', () => {
  const g = {
    9:  { OIL_TF1: c(52), WIND_TF1: c(50) },
    10: { OIL_TF1: c(53), WIND_TF1: c(51) },
    5:  { WIND_TF1: c(49), OIL_TF1: c(14) }, // survivor 49 → OIL = 51
  };
  resolveTempTrio(g);
  assert.strictEqual(Number(g[5].OIL_TF1.v), 51);
});

/* ────────────────────────────────────────────────────────────
   6. wiring — orchestrator में trend-check + warnings + stats
   ──────────────────────────────────────────────────────────── */
console.log('== 6. orchestrator wiring ==');

t('source: tempTrendValidate को sheetDate के साथ validations के बीच call किया गया', () => {
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  const iTrio = src.indexOf('const trioNotes = resolveTempTrio(canonGrid)');
  const iTrend = src.indexOf('tempTrendValidate(canonGrid, sheetDate)');
  const iExpand = src.indexOf("const expandedGrid = expandCanonicalGrid(canonGrid,{referencePhase:'Y'})");
  const iDiff = src.indexOf('const tempViolations = tempDiffValidate(canonGrid)');
  const iDate = src.indexOf('let sheetDate = null');
  assert.ok(iTrio > 0 && iTrend > 0 && iExpand > 0 && iDiff > 0 && iDate > 0, 'सभी anchors मिले');
  assert.ok(iDate < iTrio, 'sheetDate सबसे पहले compute होता है');
  assert.ok(iDiff < iTrend && iTrend < iExpand, 'trend-check diff के बाद, expand से पहले');
  assert.ok(src.includes('trendViolations: trendNotes,'), 'stats में trendViolations');
  assert.ok(src.includes('trendNotes.length + swapIssues.length'), 'stats.temp में trend गिनती');
  assert.ok(src.includes('3–7 बजे तक गिरता'), 'warnings में trend line');
  // पुराना दोबारा-compute वाला block हटा
  const first = src.indexOf('let sheetDate = null');
  const second = src.indexOf('let sheetDate = null', first + 10);
  assert.strictEqual(second, -1, 'sheetDate सिर्फ़ एक बार declare होता है');
});

t('Legacy saved B anchor stays exact; 132 kV current companions stay within 3 A', () => {
  // simulate: AI ने सिर्फ़ B (P01) भरा — expand के बाद तीनों same आती थीं;
  // T85 (owner rule 07-Oct) से सामाम तिकड़ी फैल जाती है — anchor बरक़रार
  const row = {
    P01: { v: '121', s: 'ok' },
    P02: { v: '121', s: 'ok' },
    P04: { v: '121', s: 'ok' },
    P03: { v: '134', s: 'ok' },
  };
  const { grid, syncedCells } = enforceCloneRules({ 9: row });
  assert.strictEqual(grid[9].P01.v, '121', 'anchor exact');
  for (const pk of ['P02', 'P04']) {
    const n = Number(grid[9][pk].v);
    assert.ok(n !== 121 && Math.abs(n-121) <= 3, `${pk} outside station tolerance: ${n}`);
  }
  assert.strictEqual(syncedCells, 0, 'pure-numeric group — loop-1 कुछ नहीं छेड़ता');
});

console.log(`\n══ RESULT: ${pass} passed, ${fail} failed ══`);
process.exit(fail ? 1 : 0);

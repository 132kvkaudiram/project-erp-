// TIER69 ZERO-WORD TEST — owner directive 30-Sep-2026:
// "R Y या B फिल्ड में कोई भी word जैसे B/D, S/D या TRIP लिखा हो तो वह
//  जीरो लिखा जाए" + upload-report data (conversions / perHour / wordWarn)
// Run: node scripts/test_t69_zero_words.mjs
import assert from 'node:assert';
import { fileURLToPath, pathToFileURL } from 'node:url';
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

const { buildErpPrompt, extractErpGrid } = await import(pathToFileURL(join(root, 'src/lib/erpOcr.js')).href);
const {
  ERP_POINTS, ERP_CANONICAL_READINGS, buildErpText, parseErpText,
  isErpZeroWord, sanitizeGridZeroWords, ERP_CURRENT_POINT_KEYS,
  enforceCloneRules, withErpConstants,
} = await import(pathToFileURL(join(root, 'src/lib/erpTemplate.js')).href);
const { buildStripPrompt, enforceZeroRules } = await import(pathToFileURL(join(root, 'src/lib/erpStripScan.js')).href);

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; console.log(`  ✗ FAIL: ${name}: ${e.message}`); }
};

/* ────────────────────────────────────────────────────────────
   1. isErpZeroWord — the word detector
   ──────────────────────────────────────────────────────────── */
console.log('== 1. isErpZeroWord: B/D, S/D, TRIP पहचान ==');

t('positive words → zero', () => {
  for (const w of [
    'B/D', 'S/D', 'TRIP', 'TRIPPED', 'TRIPED', 'bd', 's/d', 'B / D', 'b-d',
    'B.D', 'TR', 'NIL', 'OFF', 'DOWN', 'BREAKDOWN', 'SHUTDOWN', 'ट्रिप',
    'ब्रेकडाउन', 'शटडाउन', 'बंद', 'trip ', ' b/d ', 'TRIP-', '-TRIP-',
  ]) {
    assert.ok(isErpZeroWord(w), `should be zero-word: ${JSON.stringify(w)}`);
  }
});

t('ON / dash markers → zero (RULE 1)', () => {
  for (const w of ['ON', '-ON-', 'ON-', '- ON -', '-', '—', '–', '−', '﹣', '－', '- -']) {
    assert.ok(isErpZeroWord(w), `marker should be zero-word: ${JSON.stringify(w)}`);
  }
});

t('अंक / garbage → NOT zero-word (चुपचाप 0 नहीं)', () => {
  for (const w of ['48', '0', '137.5', '1,200', '-3', '४८', '०', '8D', 'TR1P', 'B20', 'BD1', '', '   ', '/', '.']) {
    assert.ok(!isErpZeroWord(w), `should NOT be zero-word: ${JSON.stringify(w)}`);
  }
});

t('current P-keys cover every R|Y|B phase of every bay', () => {
  const cur = ERP_POINTS.filter(p => p.kind === 'cur132' || p.kind === 'cur33');
  assert.equal(ERP_CURRENT_POINT_KEYS.size, cur.length, 'set size = all current points');
  for (const p of cur) assert.ok(ERP_CURRENT_POINT_KEYS.has(p.key), `${p.key} in set`);
  // voltage/temp/load keys are NOT in the set
  assert.ok(!ERP_CURRENT_POINT_KEYS.has('P03'), 'voltage not in set');
  assert.ok(!ERP_CURRENT_POINT_KEYS.has('P24'), 'oil temp not in set');
  assert.ok(!ERP_CURRENT_POINT_KEYS.has('P17'), 'load not in set');
});

/* ────────────────────────────────────────────────────────────
   2. PROMPT — RULE 1b + hints
   ──────────────────────────────────────────────────────────── */
console.log('== 2. prompt: RULE 1b + hint नोट ==');

t('RULE 1b BREAKDOWN WORDS MEAN ZERO present', () => {
  const p = buildErpPrompt([9]);
  assert.ok(/RULE 1b — BREAKDOWN WORDS MEAN ZERO/.test(p), 'RULE 1b heading');
  assert.ok(p.includes('"B/D" (break-down)'), 'B/D named');
  assert.ok(p.includes('"S/D" (shut-down)'), 'S/D named');
  assert.ok(p.includes('"TRIP"/"TRIPPED"'), 'TRIP named');
  assert.ok(p.includes('NEVER echo the word itself'), 'no echo instruction');
});

t('सभी 11 करंट hints में word→0 नोट', () => {
  const curKeys = ERP_CANONICAL_READINGS.filter(r => r.kind === 'cur132' || r.kind === 'cur33');
  assert.equal(curKeys.length, 11, '11 canonical current keys');
  for (const r of curKeys) {
    assert.ok(r.hint.includes('B/D, S/D, TRIP'), `${r.key} hint carries the word note`);
  }
});

t('strip prompt भी word rule बोलता है', () => {
  const p = buildStripPrompt({ id: 'GOLA', keys: ['CUR_GOLA'], label: 'GOLA' }, [9]);
  assert.ok(p.includes('A WORD in a current cell'), 'strip rule present');
  assert.ok(p.includes('"B/D" (break-down)'), 'strip B/D note');
});

/* ────────────────────────────────────────────────────────────
   3. extractErpGrid — OCR-level word → 0
   ──────────────────────────────────────────────────────────── */
console.log('== 3. extractErpGrid: reader का word → 0 ==');

t('B/D, S/D, TRIP currents → 0 + wordZeros count', () => {
  const r = extractErpGrid({
    SHEET_DATE: '30-09-2026',
    9: { CUR_GOLA: 'B/D', CUR_GOEL: 'TRIP', CUR_TF2: 'S/D', V132: 134, CUR_TF1: 64 },
    10: { CUR_BASGAON: 'b/d', CUR_CAP: 185, V33: 33 },
  });
  assert.equal(r.grid[9].CUR_GOLA, 0, 'B/D → 0');
  assert.equal(r.grid[9].CUR_GOEL, 0, 'TRIP → 0');
  assert.equal(r.grid[9].CUR_TF2, 0, 'S/D → 0');
  assert.equal(r.grid[9].V132, 134, 'numbers untouched');
  assert.equal(r.grid[10].CUR_BASGAON, 0, 'lowercase b/d → 0');
  assert.equal(r.grid[10].CUR_CAP, 185, 'real current untouched');
  assert.equal(r.wordZeros, 4, '4 word→0 conversions counted');
});

t('temperature पर word → 0 नहीं (silent drop ही सही)', () => {
  const r = extractErpGrid({ 9: { OIL_TF1: 'B/D', CUR_GOLA: 96 } });
  assert.equal(r.grid[9].OIL_TF1, undefined, 'temp word NOT zeroed');
  assert.equal(r.grid[9].CUR_GOLA, 96, 'current kept');
  assert.equal(r.wordZeros, 0, 'no conversion outside currents');
});

/* ────────────────────────────────────────────────────────────
   4. buildErpText — upload file में 0 + report data
   ──────────────────────────────────────────────────────────── */
console.log('== 4. buildErpText: फ़ाइल में 0 + conversions ==');

t('word cells → file rows carry 0, conversions listed', () => {
  const g = {
    9: { P01: 'B/D', P02: 'B/D', P04: 'B/D', P03: 134, P39: 'TRIP', P40: 'TRIP', P41: 'TRIP', P24: 50, P25: 47 },
  };
  const b = buildErpText('2026-09-30', withErpConstants(g), { hours: [9] });
  assert.equal(b.conversions.length, 6, '6 conversions (3 GOLA + 3 GOEL)');
  assert.ok(b.conversions.every(c => c.word === 'B/D' || c.word === 'TRIP'), 'words recorded');
  assert.ok(b.conversions.some(c => c.key === 'P39'), 'GOEL Current B conversion');
  const rowOf = (mp) => b.text.split(/\r?\n/).find(l => l.includes('\t' + mp + '\t'));
  assert.equal(rowOf('51272668').split('\t')[7], '0.00', 'GOLA Current B row = 0 (T79 2-decimals)');
  assert.equal(rowOf('51272928').split('\t')[7], '0.00', 'GOEL Current B row = 0');
  assert.equal(rowOf('51272661').split('\t')[7], '134.00', 'voltage row untouched (T79)');
  assert.equal(rowOf('51517107').split('\t')[7], '50.00', 'oil temp untouched (T79)');
  assert.ok(!b.text.includes('B/D') && !b.text.includes('TRIP'), 'कोई word फ़ाइल में नहीं');
});

t('non-current word (Load पर) → wordWarn, value वैसी ही रहती है', () => {
  const g = { 13: { P17: 'TRIP', P14: 64, P01: 121 } };
  const b = buildErpText('2026-09-30', g, { hours: [13] });
  assert.equal(b.conversions.length, 0, 'load not converted');
  assert.equal(b.wordWarn.length, 1, 'load flagged as warn');
  assert.equal(b.wordWarn[0].key, 'P17');
  assert.equal(b.wordWarn[0].val, 'TRIP');
});

t('perHour filled counts', () => {
  const g = {
    9: { P01: 121, P02: 121, P03: 134 },
    10: { P01: 'B/D' },
  };
  const b = buildErpText('2026-09-30', withErpConstants(g), { hours: [9, 10] });
  assert.equal(b.perHour[9], 3 + 9, 'hour 9: 3 real + 9 constants (T79)');
  assert.ok(b.perHour[10] >= 1, 'hour 10: word→0 counted as filled');
});

t('ON/dash cells भी करंट में 0 (RULE 1 belt-and-braces)', () => {
  const g = { 9: { P01: '-ON-', P32: '—' } };
  const b = buildErpText('2026-09-30', g, { hours: [9] });
  assert.equal(b.conversions.length, 2, 'ON + dash → 0');
  const rowOf = (mp) => b.text.split(/\r?\n/).find(l => l.includes('\t' + mp + '\t'));
  assert.equal(rowOf('51272668').split('\t')[7], '0.00', 'GOLA Current B = 0 (T79)');
  assert.equal(rowOf('51272848').split('\t')[7], '0.00', 'GAJPUR Current B = 0');
});

t('parseErpText round-trip: 0 values वापस मिलती हैं', () => {
  const g = { 9: { P01: 'B/D', P03: 134, P24: 50 } };
  const b = buildErpText('2026-09-30', withErpConstants(g), { hours: [9] });
  const back = parseErpText(b.text);
  assert.equal(back.grid[9].P01, '0.00', 'round-trip keeps the 0 (T79 2-decimals)');
  assert.equal(back.grid[9].P03, '134.00', 'round-trip keeps voltage (T79)');
});

/* ────────────────────────────────────────────────────────────
   5. sanitizeGridZeroWords — review-grid sanitizer
   ──────────────────────────────────────────────────────────── */
console.log('== 5. sanitizeGridZeroWords: grid cells ==');

t('word cell → {0, fix, alt=word}; ⭕ वापस लौटा सकते हैं', () => {
  const g = { 9: { P01: { v: 'B/D', s: 'ok' }, P03: { v: '134', s: 'ok' } } };
  const { grid, conversions } = sanitizeGridZeroWords(g);
  assert.equal(grid[9].P01.v, '0', 'value 0');
  assert.equal(grid[9].P01.s, 'fix', 'status fix');
  assert.equal(grid[9].P01.alt, 'B/D', 'alt keeps the word');
  assert.equal(grid[9].P03.v, '134', 'voltage untouched');
  assert.equal(conversions.length, 1);
  assert.equal(conversions[0].hour, 9);
  assert.ok(conversions[0].label.includes('GOLA'), 'label carries equipment');
  assert.ok(conversions[0].label.includes('Current B'), 'label carries point');
});

t('enforceCloneRules + sanitize: तीनों phases पर word → सब 0', () => {
  const g = { 9: {
    P01: { v: 'B/D', s: 'ok' }, P02: { v: 'B/D', s: 'ok' }, P04: { v: 'B/D', s: 'ok' },
    P17: { v: '17', s: 'ok' },
  } };
  const cloned = enforceCloneRules(g).grid;
  const { grid, conversions } = sanitizeGridZeroWords(cloned);
  assert.equal(grid[9].P01.v, '0');
  assert.equal(grid[9].P02.v, '0');
  assert.equal(grid[9].P04.v, '0');
  assert.equal(grid[9].P17.v, '17', 'load untouched');
  assert.equal(conversions.length, 3, 'all three phases converted');
});

t('mixed current box: explicit B/D zeroes all three phases', () => {
  const g = { 9: {
    P01: { v: 'B/D', s: 'ok' }, P02: { v: '96', s: 'ok' }, P04: { v: '96', s: 'ok' },
  } };
  const cloned = enforceCloneRules(g).grid;
  for(const key of ['P01','P02','P04'])assert.equal(cloned[9][key].v, '0');
});

/* ────────────────────────────────────────────────────────────
   6. strip-scan path — enforceZeroRules
   ──────────────────────────────────────────────────────────── */
console.log('== 6. enforceZeroRules (strip): word → 0 ==');

t('current keys के words → 0; temp keys के words नहीं', () => {
  const g = { 9: { CUR_GOLA: 'B/D', OIL_TF1: 'TRIP', V132: 134 }, 10: { CUR_GOEL: 'S/D' } };
  const r = enforceZeroRules(g);
  assert.equal(r.grid[9].CUR_GOLA, 0, 'strip current word → 0');
  assert.equal(r.grid[10].CUR_GOEL, 0, 'second strip too');
  assert.equal(r.grid[9].OIL_TF1, 'TRIP', 'temp word NOT zeroed in strip path');
  assert.equal(r.grid[9].V132, 134, 'voltage untouched');
  assert.equal(r.zerosApplied, 2, 'counted');
});

/* ────────────────────────────────────────────────────────────
   7. full-file scenario — एक पूरा slot, words + numbers मिलाकर
   ──────────────────────────────────────────────────────────── */
console.log('== 7. पूरा slot scenario ==');

t('GOEL tripped + बाकी सब सलामत — फ़ाइल में सिर्फ़ अंक', () => {
  const g = {};
  const vals = {
    P01: 121, P03: 134, P14: 64, P17: 17, P19: 32, P22: 8,
    P24: 50, P25: 47, P26: 53, P27: 49, P28: 33,
    P29: 88, P32: 58, P35: 185, P39: 'TRIP', P40: 'TRIP', P41: 'TRIP', P42: 40, P48: 80, P51: 94, P54: 129, P58: 61,
  };
  const row = {};
  for (const [k, v] of Object.entries(vals)) row[k] = { v: String(v), s: 'ok' };
  g[9] = row;
  const sz = sanitizeGridZeroWords(enforceCloneRules(g).grid);
  const b = buildErpText('2026-09-30', withErpConstants(gridToValuesLocal(sz.grid)), { hours: [9] });
  assert.equal(sz.conversions.length, 3, 'GOEL के तीनों phase words → 0');
  assert.ok(b.text.split(/\r?\n/).every(l => {
    if (l.includes('Equipment Number')) return true; // header
    const c = l.split('\t');
    return c.length < 8 || /^-?[\d.]+$/.test(c[7]) || c[7] === '';
  }), 'हर data row की reading column सिर्फ़ अंक');
  assert.equal(b.wordWarn.length, 0, 'कोई non-numeric survivor नहीं');
  assert.ok(b.rowCount >= 30, 'भरपूर file — 22 values + 13 constants');
});

function gridToValuesLocal(grid) {
  const out = {};
  for (const [h, row] of Object.entries(grid || {})) {
    out[h] = {};
    for (const [key, cell] of Object.entries(row || {})) {
      if (cell && cell.v !== '' && cell.v !== null && cell.v !== undefined) out[h][key] = cell.v;
    }
  }
  return out;
}

/* ──────────────────────────────────────────────────────────── */
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

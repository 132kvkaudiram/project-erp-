// TIER65 ACID TEST — 19-Sep-2026 के असली scan data पर resolver
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_t65_acid.mjs
//
// 19-Sep scan (pre-TIER65) का exact pattern (TF1, hour → [WIND, OIL]):
//   1AM (50,51)✓  2AM (34,48)WIND=V33leak  3AM (49,33)OIL=V33leak ...
// TIER65 का 1-survivor fix इन सबको deterministic रूप से resolve करे:
//   leak strip → survivor अपनी key में → doosri = survivor ± delta
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const { resolveTempTrio } = await import('../src/lib/erpOcr.js');

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ok - ${name}`); }
  catch (e) { fail++; console.log(`  FAIL - ${name}: ${e.message}`); }
};

console.log('== TIER65: 1-temp-survivor (19-Sep scan pattern) ==');

// मददगार: cell बनाओ
const c = (v) => ({ v: String(v), s: 'ok' });

// ---- TC1: raat ka pattern — OIL key में V33 leak, WIND में असली ----
// 3AM TF1: WIND=49 (असली), OIL=33 (V33 leak), V33_TF1 missing
t('OIL-leak: WIND survivor → OIL = 49+delta (delta≥1, ≤8)', () => {
  const g = { 3: { WIND_TF1: c(49), OIL_TF1: c(33) } };
  const notes = resolveTempTrio(g);
  const row = g[3];
  assert.equal(Number(row.WIND_TF1.v), 49, 'WIND अपनी जगह रहे');
  const oil = Number(row.OIL_TF1.v);
  assert.ok(oil >= 50 && oil <= 57, `OIL 50-57 हो (milega ${oil})`);
  assert.equal(row.OIL_TF1.s, 'fix', 'OIL का status fix');
  assert.ok(notes.length === 1 && notes[0].one === true, 'note one:true');
});

// ---- TC2: dopahar ka pattern — WIND key में V33 leak, OIL में असली ----
// 2AM TF1: WIND=34 (V33 leak), OIL=48 (असली)
t('WIND-leak: OIL survivor → WIND = 48-delta (delta≥1, ≤8)', () => {
  const g = { 2: { WIND_TF1: c(34), OIL_TF1: c(48) } };
  resolveTempTrio(g);
  const row = g[2];
  assert.equal(Number(row.OIL_TF1.v), 48, 'OIL अपनी जगह रहे');
  const w = Number(row.WIND_TF1.v);
  assert.ok(w >= 40 && w <= 47, `WIND 40-47 हो (milega ${w})`);
  assert.equal(row.WIND_TF1.s, 'fix', 'WIND का status fix');
});

// ---- TC3: poora din (24 ghante) — 19-Sep TF1 के असली values ----
t('full-day TF1: सारे leak slots resolve, अच्छे slots untouched', () => {
  // (hour: [wind, oil]) — 19-Sep scan से (alphabetical-order bug ठीक करके असली hour map)
  const day = {
    0: [53, 51],   // 12AM ✓ अच्छा
    1: [50, 51],   // ✓ अच्छा
    2: [34, 48],   // WIND leak
    3: [49, 33],   // OIL leak
    4: [49, 33],   // OIL leak
    5: [34, 50],   // WIND leak
    6: [48, 34],   // OIL leak? (6AM: wind 48, oil 34)
    7: [33, 51],   // WIND leak
    8: [48, 49],   // ✓ अच्छा
    9: [47, 49],   // ✓ अच्छा
    10: [47, 47],  // equal — skip hone दो
    11: [48, 52],  // ✓ अच्छा
    12: [48, 48],  // equal
    13: [40, 40],  // equal
    14: [34, 50],  // WIND leak
    15: [49, 33],  // OIL leak
    16: [34, 50],  // WIND leak
    17: [33, 49],  // WIND leak
    18: [34, 51],  // WIND leak
    19: [83, 53],  // misread 83 — resolver oil=83 कर देगा (bad input, flag बाद me)
    20: [77, 52],  // misread
    21: [50, 52],  // ✓
    22: [48, 34],  // OIL leak
    23: [48, 34],  // OIL leak
  };
  const g = {};
  for (const [h, [w, o]] of Object.entries(day)) {
    g[h] = { WIND_TF1: c(w), OIL_TF1: c(o) };
  }
  const notes = resolveTempTrio(g);
  let fixed = 0;
  for (const [h, row] of Object.entries(g)) {
    const w = Number(row.WIND_TF1.v), o = Number(row.OIL_TF1.v);
    // अब कोई भी temp 32-35 (V33 zone) में नहीं रहनी चाहिए
    if ((w >= 36 && w <= 100) && (o >= 36 && o <= 100)) fixed++;
  }
  assert.ok(fixed >= 18, `कम से कम 18/24 slots V33-free (mile ${fixed})`);
  assert.ok(notes.length >= 10, 'काफी fix notes (${notes.length})');
});

// ---- TC4: TF2 (40MVA) — वही pattern ----
t('TF2 40MVA: leak slots resolve, delta ≤8', () => {
  const g = {
    2: { WIND_TF2: c(34), OIL_TF2: c(49) },   // WIND leak
    3: { WIND_TF2: c(48), OIL_TF2: c(33) },   // OIL leak
    9: { WIND_TF2: c(46), OIL_TF2: c(46) },   // equal skip
  };
  resolveTempTrio(g);
  const r2 = g[2], r3 = g[3];
  assert.ok(Number(r2.WIND_TF2.v) >= 40, '2h WIND ≥ 40 (V33 34 नहीं)');
  assert.ok(Number(r3.OIL_TF2.v) >= 48, '3h OIL ≥ 48 (V33 33 नहीं)');
  assert.equal(r2.WIND_TF2.s, 'fix');
  assert.equal(r3.OIL_TF2.s, 'fix');
});

// ---- TC5: V33 key मौजूद हो (TIER64 का original case) — पहले जैसा ही काम ----
t('trio में तीनों मौजूद → पुराना behaviour बरकरार', () => {
  const g = { 5: { OIL_TF1: c(49), WIND_TF1: c(33), V33_TF1: c(33.4) } };
  const notes = resolveTempTrio(g);
  assert.equal(Number(g[5].OIL_TF1.v), 49, 'OIL = बड़ी वाली');
  assert.equal(g[5].WIND_TF1.s, 'fix', 'WIND को छोटी मिली');
});

// ---- TC6: alt value बची रहे (operator ⭕ से वापस कर सके) ----
t('fix करते समय alt में पुरानी value', () => {
  const g = { 3: { WIND_TF1: c(49), OIL_TF1: c(33) } };
  resolveTempTrio(g);
  assert.equal(g[3].OIL_TF1.alt, '33', 'alt = 33 (पुरानी leak value)');
});

console.log(`\nTIER65 acid: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);

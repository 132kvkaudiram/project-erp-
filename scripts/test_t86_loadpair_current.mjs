#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T86 — TF LOAD DOUBLING + CURRENT ±3-4 (owner rule 07-Oct-2026)
   "ट्रांसफार्मर 2nd (40mva) का MW और MVA लिखते हम दशमलव में और ठीक
   उसी का दोगुना हम ट्रांसफार्म 1st (63MVA) के mw और mva के लिए
   लिखते हैं" → P17 (63MVA MW) = ठीक 2 × P22 (40MVA MW), हर घंटे।
   गोला-data से गवाही: 04/05/07/09 बजे exact double; mismatch = OCR
   error → status-aware fix ('fix' + ⭕ alt)।
   Run: node --experimental-loader ./scripts/capgo-mock-loader.mjs scripts/test_t86_loadpair_current.mjs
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

const tmpl = await import('../src/lib/erpTemplate.js');
const ocr = await import('../src/lib/erpOcr.js');

/* ────────────────────────────────────────────────────────────
   1. withinPhaseSpread — kind-aware window
   ──────────────────────────────────────────────────────────── */
console.log('\n1. withinPhaseSpread (kind-aware):');
check('currents ±4 window: (131,127) true; (131,126) false; (131,135) true', () => {
  assert.strictEqual(tmpl.withinPhaseSpread('131', '127', 'cur132'), true);
  assert.strictEqual(tmpl.withinPhaseSpread('131', '126', 'cur132'), false);
  assert.strictEqual(tmpl.withinPhaseSpread('131', '135', 'cur132'), true);
  assert.strictEqual(tmpl.withinPhaseSpread('131', '136', 'cur33'), false);
});
check('voltages ±1 window बरक़रार: (134,133) true; (134,132) false', () => {
  assert.strictEqual(tmpl.withinPhaseSpread('134', '133', 'volt132'), true);
  assert.strictEqual(tmpl.withinPhaseSpread('134', '132', 'volt132'), false);
  assert.strictEqual(tmpl.withinPhaseSpread('134', '135'), true);   /* default kind */
  assert.strictEqual(tmpl.withinPhaseSpread('134', '136'), false);
});

/* ────────────────────────────────────────────────────────────
   2. enforceCloneRules — TF load doubling pass
   ──────────────────────────────────────────────────────────── */
console.log('\n2. TF load doubling (enforceCloneRules):');
check('owner का असली 5.10 case: TF1=20.00, TF2=9.20 (दोनों ok) → TF1=18.4 fix, alt=20', () => {
  const r = tmpl.enforceCloneRules({
    1: { P17: { v: '20', s: 'ok' }, P22: { v: '9.2', s: 'ok' } },
  });
  const g = r.grid[1];
  assert.strictEqual(g.P17.v, '18.4', `मिला ${g.P17.v}`);
  assert.strictEqual(g.P17.s, 'fix');
  assert.strictEqual(g.P17.alt, '20');
  assert.strictEqual(g.P22.v, '9.2');           /* TF2 (primary) untouched */
  assert.strictEqual(g.P22.s, 'ok');
  assert.strictEqual(r.pairSynced, 1);
});
check('बरक़रार pair (16/8) → कुछ नहीं छेड़ा (idempotent)', () => {
  const r = tmpl.enforceCloneRules({
    4: { P17: { v: '16', s: 'ok' }, P22: { v: '8', s: 'ok' } },
  });
  assert.strictEqual(r.grid[4].P17.v, '16');
  assert.strictEqual(r.grid[4].P22.v, '8');
  assert.strictEqual(r.pairSynced, 0);
});
check('TF2 कम-सहमति (single) + TF1 ok → TF2 := TF1/2 (17.8 → 8.9)', () => {
  const r = tmpl.enforceCloneRules({
    5: { P17: { v: '17.8', s: 'ok' }, P22: { v: '8.4', s: 'single' } },
  });
  const g = r.grid[5];
  assert.strictEqual(g.P22.v, '8.9', `मिला ${g.P22.v}`);
  assert.strictEqual(g.P22.s, 'fix');
  assert.strictEqual(g.P22.alt, '8.4');
  assert.strictEqual(g.P17.v, '17.8');          /* strong cell untouched */
});
check('दूसरी pass में fix बरक़रार — अब pair exact, no churn', () => {
  const first = tmpl.enforceCloneRules({
    5: { P17: { v: '17.8', s: 'ok' }, P22: { v: '8.4', s: 'single' } },
  }).grid;
  const second = tmpl.enforceCloneRules(first);
  assert.strictEqual(second.grid[5].P22.v, '8.9');
  assert.strictEqual(second.grid[5].P17.v, '17.8');
  assert.strictEqual(second.pairSynced, 0);
});
check("operator का manual TF1 कभी नहीं छेड़ा — TF2 ही ठीक होता है (manual 15 → 7.5)", () => {
  const r = tmpl.enforceCloneRules({
    6: { P17: { v: '15', s: 'manual' }, P22: { v: '8.9', s: 'ok' } },
  });
  const g = r.grid[6];
  assert.strictEqual(g.P17.v, '15');
  assert.strictEqual(g.P17.s, 'manual');
  assert.strictEqual(g.P22.v, '7.5', `मिला ${g.P22.v}`);
  assert.strictEqual(g.P22.s, 'fix');
});
check('दोनों manual → कुछ नहीं (operator की मर्ज़ी पर ही दोगुना नहीं)', () => {
  const r = tmpl.enforceCloneRules({
    7: { P17: { v: '20', s: 'manual' }, P22: { v: '9.2', s: 'manual' } },
  });
  assert.strictEqual(r.grid[7].P17.v, '20');
  assert.strictEqual(r.grid[7].P22.v, '9.2');
  assert.strictEqual(r.pairSynced, 0);
});
check('TF2 = 0 (dead) + TF1 > 0 → skip (T/F बंद — doubling लागू नहीं)', () => {
  const r = tmpl.enforceCloneRules({
    8: { P17: { v: '15.8', s: 'ok' }, P22: { v: '0', s: 'ok' } },
  });
  assert.strictEqual(r.grid[8].P17.v, '15.8');
  assert.strictEqual(r.grid[8].P22.v, '0');
  assert.strictEqual(r.pairSynced, 0);
});
check("TF2 = 'B/D' (dead-word) + TF1 > 0 → skip", () => {
  const r = tmpl.enforceCloneRules({
    9: { P17: { v: '15.8', s: 'ok' }, P22: { v: 'B/D', s: 'ok' } },
  });
  assert.strictEqual(r.grid[9].P22.v, 'B/D');
  assert.strictEqual(r.pairSynced, 0);
});
check('TF1 ख़ाली + TF2 = 8.9 → TF1 भरा 17.8 (fix, alt ख़ाली)', () => {
  const r = tmpl.enforceCloneRules({
    10: { P22: { v: '8.9', s: 'ok' } },
  });
  const g = r.grid[10];
  assert.strictEqual(g.P17.v, '17.8');
  assert.strictEqual(g.P17.s, 'fix');
  assert.strictEqual(r.pairSynced, 1);
});
check('TF2 ख़ाली + TF1 = 15.8 → TF2 भरा 7.9', () => {
  const r = tmpl.enforceCloneRules({
    11: { P17: { v: '15.8', s: 'ok' } },
  });
  assert.strictEqual(r.grid[11].P22.v, '7.9');
  assert.strictEqual(r.pairSynced, 1);
});
check('TF1 ग़ोबर-word ("8D") + TF2 = 6.9 → ठीक 13.8 से replace (⭕ alt में "8D")', () => {
  const r = tmpl.enforceCloneRules({
    12: { P17: { v: '8D', s: 'single' }, P22: { v: '6.9', s: 'ok' } },
  });
  const g = r.grid[12];
  assert.strictEqual(g.P17.v, '13.8');
  assert.strictEqual(g.P17.s, 'fix');
  assert.strictEqual(g.P17.alt, '8D');
});
check('पूरा घंटा ख़ाली → कुछ नहीं', () => {
  const r = tmpl.enforceCloneRules({ 13: {} });
  assert.strictEqual(r.pairSynced, 0);
});
check('decimal फ़ॉर्मैट: TF2 "8.90" → TF1 "17.80"; TF1 "17" → TF2 "8.5"', () => {
  const r = tmpl.enforceCloneRules({
    14: { P17: { v: '20', s: 'ok' }, P22: { v: '8.90', s: 'ok' } },
    15: { P17: { v: '17', s: 'ok' }, P22: { v: '9', s: 'single' } },
  });
  assert.strictEqual(r.grid[14].P17.v, '17.80');
  assert.strictEqual(r.grid[15].P22.v, '8.5');
});

/* ────────────────────────────────────────────────────────────
   3. expandCanonicalGrid — scan-time integration (currents)
   ──────────────────────────────────────────────────────────── */
console.log('\n3. scan-time integration:');
check('TF2 5.10 वाला असली hour: currents 28-44 सब ±3-4 में फैलते हैं', () => {
  const g = ocr.expandCanonicalGrid({
    11: { CUR_TF2: { v: '31', s: 'ok' }, CUR_GOEL: { v: '6', s: 'ok' }, CUR_TF1: { v: '62', s: 'ok' } },
  })[11];
  assert.strictEqual(g.P19.v, '31');
  for (const pk of ['P20', 'P23']) {
    const n = Number(g[pk].v);
    assert.ok(n === 27 || n === 28 || n === 34 || n === 35, `TF2 ${pk}: ${g[pk].v}`);
  }
  for (const pk of ['P40', 'P41']) {   /* GOEL 6 → {2,3,9,10} */
    const n = Number(g[pk].v);
    assert.ok(n === 2 || n === 3 || n === 9 || n === 10, `GOEL ${pk}: ${g[pk].v}`);
  }
  for (const pk of ['P15', 'P18']) {   /* TF1 62 → {58,59,65,66} */
    const n = Number(g[pk].v);
    assert.ok(n === 58 || n === 59 || n === 65 || n === 66, `TF1 ${pk}: ${g[pk].v}`);
  }
});
check('LOAD_TF1/LOAD_TF2 expand के बाद enforce → हर घंटे exact दोगुना', () => {
  const hours = { 1: '9.2', 2: '8.1', 3: '8.4', 4: '8.0', 5: '8.9', 6: '9.1', 7: '7.9', 8: '6.9', 9: '6.9', 10: '6.2', 11: '6.0', 12: '5.5' };
  const cgrid = {};
  for (const [h, mw] of Object.entries(hours)) {
    cgrid[h] = { LOAD_TF2: { v: mw, s: 'ok' }, LOAD_TF1: { v: String(Math.round(Number(mw) * 2)), s: 'ok' } };
  }
  const pgrid = ocr.expandCanonicalGrid(cgrid);          /* canonical → P-keys */
  const out = tmpl.enforceCloneRules(pgrid).grid;
  for (const [h, mw] of Object.entries(hours)) {
    const t1 = Number(out[h].P17.v), t2 = Number(out[h].P22.v);
    assert.ok(Math.abs(t1 - 2 * t2) < 1e-9, `घंटा ${h}: ${t1} ≠ 2×${t2}`);
  }
});

/* ────────────────────────────────────────────────────────────
   4. Source pins — bundle-corruption से बचाव
   ──────────────────────────────────────────────────────────── */
console.log('\n4. Source pins:');
check('erpTemplate.js: T86 markers मौजूद', () => {
  const t = readFileSync(join(root, 'src/lib/erpTemplate.js'), 'utf8');
  assert.ok(/CURRENT_SPREAD_OFFSETS = \[-4, -3, 3, 4\]/.test(t), 'offsets const');
  assert.ok(/pairSynced/.test(t), 'pair counter');
  assert.ok(/tfDoubleOf/.test(t) && /tfHalfOf/.test(t), 'pair arithmetic');
  assert.ok(/TF2-primary|TF2 primary/.test(t), 'direction टिप्पणी');
  assert.ok(/ठीक दोगुना/.test(t), 'owner rule quote');
  assert.ok(/withinPhaseSpread\(anchor, c\.v, def\.kind\)/.test(t), 'repair kind-pass');
});
check('hints: TF doubling + दशमलव OCR hints गए', () => {
  const t = readFileSync(join(root, 'src/lib/erpTemplate.js'), 'utf8');
  assert.ok(/ठीक दोगुना लिखा जाता है/.test(t));
  assert.ok(/गोल न करें/.test(t));
});
check('ErpUpload.jsx: fix-status hint में TF-दोगुना', () => {
  const e = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(/TF-दोगुना/.test(e));
});

console.log(`\n══ RESULT: ${passed} passed, ${failed} failed ══`);
if (failed) process.exit(1);

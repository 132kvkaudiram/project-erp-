// TIER64 — TEMP-TRIO IDENTITY RESOLVER tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs \
//          scripts/test_t64_temp_trio.mjs
//
// Root cause of the 19/25-Sep-2026 scans: the TF block's three
// sub-columns (winding | 33kV V | oil — order differs between form
// printings) get read positionally, so the AI stuffs the WINDING
// value into OIL, the V33 into WIND, and the real OIL is lost.
// TIER64: the prompt reads all three BY POSITION; this resolver then
// fixes identity from the SET (V33-like discarded, larger = oil,
// smaller = winding).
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

const { resolveTempTrio, tempSanityPass, tempDiffValidate } = await import('../src/lib/erpOcr.js');
const { ERP_CANONICAL_READINGS } = await import('../src/lib/erpTemplate.js');

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ok - ${name}`); }
  catch (e) { fail++; console.log(`  FAIL - ${name}: ${e.message}`); }
};

console.log('== TIER64: canonical keys ==');
t('V33_TF1/V33_TF2 canonical keys exist with empty fill (helpers, not P-points)', () => {
  const k1 = ERP_CANONICAL_READINGS.find(r => r.key === 'V33_TF1');
  const k2 = ERP_CANONICAL_READINGS.find(r => r.key === 'V33_TF2');
  assert.ok(k1 && k2, 'both keys present');
  assert.deepStrictEqual(k1.fill, []);
  assert.deepStrictEqual(k2.fill, []);
  assert.strictEqual(k1.kind, 'volt33');
});

console.log('== TIER64: resolveTempTrio — observed 19/25-Sep patterns ==');
// Pattern A (the 19-Sep full-day sheet, day sections): models returned
// OIL = real winding, WIND = V33. With the trio read the real oil joins.
t('A: {OIL:wind, WIND:33, V33_TF:oil} -> oil/wind correctly (re)assigned', () => {
  const g = { 14: {
    OIL_TF1: { v: '47', s: 'ok' }, WIND_TF1: { v: '33', s: 'ok' }, V33_TF1: { v: '50', s: 'ok' },
    OIL_TF2: { v: '49', s: 'ok' }, WIND_TF2: { v: '34', s: 'ok' }, V33_TF2: { v: '53', s: 'ok' },
    V33: { v: '33', s: 'ok' }, CUR_TF1: { v: '64', s: 'ok' }, CUR_TF2: { v: '32', s: 'ok' },
  } };
  const notes = resolveTempTrio(g);
  assert.strictEqual(g[14].OIL_TF1.v, '50', 'oil = the larger temp');
  assert.strictEqual(g[14].WIND_TF1.v, '47', 'wind = the smaller temp');
  assert.strictEqual(g[14].OIL_TF1.s, 'fix', 'changed cell marked fix');
  assert.strictEqual(g[14].OIL_TF1.alt, '47', 'alt keeps the original');
  assert.strictEqual(g[14].OIL_TF2.v, '53');
  assert.strictEqual(g[14].WIND_TF2.v, '49');
  assert.strictEqual(notes.length, 2, 'one note per TF');
});

// Pattern B (night sections, column offset shifts by one): models
// returned OIL = V33, WIND = real winding — resolver uses V33_TF.
t('B: {OIL:33, WIND:wind, V33_TF:oil} -> swapped back', () => {
  const g = { 3: {
    OIL_TF1: { v: '33', s: 'ok' }, WIND_TF1: { v: '47', s: 'ok' }, V33_TF1: { v: '50', s: 'ok' },
    V33: { v: '33', s: 'ok' }, CUR_TF1: { v: '64', s: 'ok' },
  } };
  resolveTempTrio(g);
  assert.strictEqual(g[3].OIL_TF1.v, '50');
  assert.strictEqual(g[3].WIND_TF1.v, '47');
});

// Pattern C: the OTHER form printing — TAP|OIL|WIND|V33 order. The
// models read correctly; resolver must NOT touch correct values.
t('C: already-correct trio stays untouched (no fix marks)', () => {
  const g = { 14: {
    OIL_TF1: { v: '50', s: 'ok' }, WIND_TF1: { v: '47', s: 'ok' }, V33_TF1: { v: '33', s: 'ok' },
    V33: { v: '33', s: 'ok' }, CUR_TF1: { v: '64', s: 'ok' },
  } };
  const notes = resolveTempTrio(g);
  assert.strictEqual(g[14].OIL_TF1.v, '50');
  assert.strictEqual(g[14].WIND_TF1.v, '47');
  assert.strictEqual(g[14].OIL_TF1.s, 'ok', 'status preserved');
  assert.strictEqual(notes.length, 0);
});

// Pattern D (report2 morning): model duplicated one temp into both keys.
t('D: equal pair + V33_TF real oil -> oil gets the V33_TF value', () => {
  const g = { 10: {
    OIL_TF1: { v: '48', s: 'ok' }, WIND_TF1: { v: '48', s: 'ok' }, V33_TF1: { v: '50', s: 'ok' },
    V33: { v: '34', s: 'ok' }, CUR_TF1: { v: '62', s: 'ok' },
  } };
  resolveTempTrio(g);
  assert.strictEqual(g[10].OIL_TF1.v, '50');
  assert.strictEqual(g[10].WIND_TF1.v, '48');
});

t('V33 reference comes from the row (34) not just 33', () => {
  const g = { 6: {
    OIL_TF1: { v: '50', s: 'ok' }, WIND_TF1: { v: '34', s: 'ok' }, V33_TF1: { v: '47', s: 'ok' },
    V33: { v: '34', s: 'ok' }, CUR_TF1: { v: '64', s: 'ok' },
  } };
  resolveTempTrio(g);
  assert.strictEqual(g[6].OIL_TF1.v, '50');
  assert.strictEqual(g[6].WIND_TF1.v, '47');
});

t('a temp duplicating the TF current is treated as a column slip (TIER65: 1-survivor fix applies, flagged)', () => {
  const g = { 9: {
    OIL_TF1: { v: '64', s: 'ok' }, WIND_TF1: { v: '33', s: 'ok' }, V33_TF1: { v: '50', s: 'ok' },
    V33: { v: '33', s: 'ok' }, CUR_TF1: { v: '64', s: 'ok' },
  } };
  // trio = {64 (current-dup -> filtered), 33 (V33-like), 50} -> only
  // one temp (50) remains. TIER64 skipped the row (V33-leak output
  // me reh jati thi). TIER65: survivor (50, V33_TF1 key me) se
  // doosri temp estimate hoti hai — current-dup 64 OIL_TF1 se hat
  // ke 50 aa jata hai, WIND = 50 - delta.
  const notes = resolveTempTrio(g);
  assert.strictEqual(g[9].OIL_TF1.v, '50', 'current-dup replaced by real temp');
  const w = Number(g[9].WIND_TF1.v);
  assert.ok(w >= 42 && w <= 49, `WIND = 50-delta (mile ${w})`);
  assert.strictEqual(g[9].OIL_TF1.s, 'fix', 'flagged as fix');
  assert.ok(notes.length === 1, 'one fix note');
});

console.log('== TIER64: tempSanityPass ==');
t('x10: oil 5 between 47s -> 50 (report1 10AM-12PM bug)', () => {
  const g = {
    9:  { OIL_TF1: { v: '47', s: 'ok' } },
    10: { OIL_TF1: { v: '5',  s: 'ok' } },
    11: { OIL_TF1: { v: '47', s: 'ok' } },
  };
  const notes = tempSanityPass(g);
  assert.strictEqual(g[10].OIL_TF1.v, '50');
  assert.strictEqual(g[10].OIL_TF1.s, 'fix');
  assert.strictEqual(g[10].OIL_TF1.alt, '5');
  assert.ok(notes.some(n => n.kind === 'x10' && n.hour === 10));
});

t('jump: oil 40 between 48s flagged temp (report2 12PM pattern)', () => {
  const g = {
    11: { OIL_TF1: { v: '48', s: 'ok' } },
    12: { OIL_TF1: { v: '40', s: 'ok' } },
    13: { OIL_TF1: { v: '48', s: 'ok' } },
  };
  const notes = tempSanityPass(g);
  assert.strictEqual(g[12].OIL_TF1.v, '40', 'value kept');
  assert.strictEqual(g[12].OIL_TF1.s, 'temp', 'flagged');
  assert.ok(notes.some(n => n.kind === 'jump' && n.hour === 12));
});

t('slow drift (49,50,51) is NOT flagged', () => {
  const g = {
    1: { WIND_TF1: { v: '49', s: 'ok' } },
    2: { WIND_TF1: { v: '50', s: 'ok' } },
    3: { WIND_TF1: { v: '51', s: 'ok' } },
  };
  const notes = tempSanityPass(g);
  assert.strictEqual(g[2].WIND_TF1.s, 'ok');
  assert.strictEqual(notes.length, 0);
});

console.log('== TIER64: pipeline wiring ==');
{
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  t('resolver runs AFTER the vote and BEFORE tempDiffValidate', () => {
    const iVote = src.indexOf('merge: vote every cell');
    const iResolve = src.indexOf('const trioNotes = resolveTempTrio(canonGrid)');
    const iTempDiff = src.indexOf('const tempViolations = tempDiffValidate(canonGrid)');
    assert.ok(iVote > -1 && iResolve > -1 && iTempDiff > -1);
    assert.ok(iVote < iResolve && iResolve < iTempDiff);
  });
  t('prompt: position rule present, sub-header rule retired', () => {
    assert.ok(src.includes('TF SELF-CHECK'), 'T76 TF self-check (position rule retired)');
    assert.ok(!src.includes('ONLY BY THE PRINTED HINDI SUB-HEADER'), 'old sub-header rule gone');
    assert.ok(src.includes('V33_TF1'), 'trio key in prompt');
  });
  t('stats expose trioFixes + sanity', () => {
    assert.ok(src.includes('trioFixes: trioNotes'));
    assert.ok(src.includes('sanity: sanityNotes'));
  });
}
{
  const up = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf-8');
  t('ErpUpload: generation-time health gate wired in build + push', () => {
    const n = (up.match(/gridHealthGate/g) || []).length;
    assert.ok(n >= 3, `gate definition + 2 call sites (got ${n})`);
    assert.ok(up.includes('repairDcvPackValue(cell.v)'), 'DCV repair at generation time');
    assert.ok(up.includes('fix:'), "'fix' status styled");
  });
}
{
  const strip = readFileSync(join(root, 'src/lib/erpStripScan.js'), 'utf-8');
  t('strip scanner: TF blocks carry V33_TF keys + position note', () => {
    assert.ok(strip.includes("'V33_TF1'"));
    assert.ok(strip.includes('TIER76 layout'));
    assert.ok(!strip.includes('Winding temp | 33kV V | Current R | Current Y | Current B | Oil temp'), 'old physical-order note retired');
  });
}

// Pattern D revisit: TIER65 contract — with only one temp left after
// the filters, the survivor anchors its own key and the sibling temp
// is estimated (survivor ± median delta). Old TIER64 behavior (leave
// V33-leak in output) is retired — that leak WAS the 19-Sep bug.
t('single remaining temp after slip-filter -> TIER65 fixes from survivor', () => {
  const g = { 9: {
    OIL_TF1: { v: '64', s: 'ok' }, WIND_TF1: { v: '33', s: 'ok' }, V33_TF1: { v: '50', s: 'ok' },
    V33: { v: '33', s: 'ok' }, CUR_TF1: { v: '64', s: 'ok' },
  } };
  // temps after filters = [50] -> OIL_TF1 = 50 (current-dup 64 hataya),
  // WIND_TF1 = 50 - delta, dono 'fix' + alt ke saath.
  resolveTempTrio(g);
  assert.strictEqual(g[9].OIL_TF1.v, '50');
  assert.ok(Number(g[9].WIND_TF1.v) < 50, 'WIND below OIL');
  assert.strictEqual(g[9].WIND_TF1.s, 'fix');
});

console.log(`\n== RESULT: ${pass} passed, ${fail} failed ==`);
process.exit(fail ? 1 : 0);

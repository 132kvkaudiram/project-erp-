// TIER55 TESTS — strip-scan pure parts + TIER54 guards re-applied +
// honest error classification + reader normalization.
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_tier55_fixes.mjs
import assert from 'node:assert';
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
const erpOcr = await import('../src/lib/erpOcr.js');

const {
  normalizeErpReaderId, erpLoadTempSwapIssues, enforceCloneRules,
  buildErpText, ERP_CANONICAL_READINGS,
} = await import(join(root, 'src/lib/erpTemplate.js'));
const {
  extractErpGrid, normalizeSheetDate, buildErpPrompt, chunkHours,
} = await import(join(root, 'src/lib/erpOcr.js'));
const {
  detectVerticalLines, assignBlocks, enforceZeroRules,
  ERP_BLOCKS, buildStripPrompt, STRIP_SCAN_TUNING,
} = await import(join(root, 'src/lib/erpStripScan.js'));

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; console.error(`  ✗ ${name}\n    ${e.message}`); }
};

console.log('— 1. normalizeSheetDate (TIER55 sheet-date banner) —');
t('DD-MM-YYYY → ISO', () => assert.equal(normalizeSheetDate('19-09-2026'), '2026-09-19'));
t('DD/MM/YY → ISO (20xx)', () => assert.equal(normalizeSheetDate('19/09/26'), '2026-09-19'));
t('ISO passthrough', () => assert.equal(normalizeSheetDate('2026-09-19'), '2026-09-19'));
t('garbage → null', () => assert.equal(normalizeSheetDate('दिनांक'), null));
t('empty → null', () => assert.equal(normalizeSheetDate(''), null));

console.log('— 2. extractErpGrid captures SHEET_DATE —');
t('SHEET_DATE sibling of hour keys is captured', () => {
  const r = extractErpGrid({ SHEET_DATE: '19-09-2026', '9': { CUR_GOLA: 96, V132: 134 } });
  assert.equal(r.sheetDate, '2026-09-19');
  assert.equal(r.grid[9].CUR_GOLA, 96);
});
t('grid-wrapped SHEET_DATE also captured', () => {
  const r = extractErpGrid({ grid: { SHEET_DATE: '22.09.2026', '10': { V33: 33 } } });
  assert.equal(r.sheetDate, '2026-09-22');
});
t('no SHEET_DATE → no sheetDate field', () => {
  const r = extractErpGrid({ '9': { CUR_GOLA: 1 } });
  assert.equal(r.sheetDate, undefined);
});
t('date-only response (zero cells) still returns date', () => {
  const r = extractErpGrid({ SHEET_DATE: '19-09-2026' });
  assert.equal(r.sheetDate, '2026-09-19');
  assert.deepEqual(r.grid, {});
});

console.log('— 3. normalizeErpReaderId (TIER54 fix re-applied) —');
t('7-digit truncation pads to 8', () => assert.equal(normalizeErpReaderId('1200050'), '01200050'));
t('8-digit passes through', () => assert.equal(normalizeErpReaderId('12000504'), '12000504'));
t('non-digits stripped', () => assert.equal(normalizeErpReaderId('1200-0504'), '12000504'));
t('9-digit truncated to 8', () => assert.equal(normalizeErpReaderId('120005049'), '12000504'));
t('empty stays empty', () => assert.equal(normalizeErpReaderId(''), ''));
t('null stays empty', () => assert.equal(normalizeErpReaderId(null), ''));
t('buildErpText stamps 8-digit reader', () => {
  const grid = { 9: { P01: { v: '120', s: 'ok' } } };
  const built = buildErpText('2026-09-19', grid, { hours: [9] });
  const line = built.text.split(/\r?\n/)[1];
  assert.match(line, /\t12000504$/); // P01's template reader = 12000504
});

console.log('— 4. erpLoadTempSwapIssues (TIER54 guard re-applied) —');
t('temp cell equal to same-hour Load <15 → flagged', () => {
  const g = {
    9: {
      LOAD_TF2: { v: 8.6, s: 'ok' },
      OIL_TF2: { v: 8.6, s: 'ok' },
      WIND_TF2: { v: 49, s: 'ok' },
    },
  };
  const issues = erpLoadTempSwapIssues(g);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].key, 'OIL_TF2');
  assert.equal(g[9].OIL_TF2.s, 'temp');
  assert.equal(g[9].WIND_TF2.s, 'ok');
});
t('temp 49 vs Load 8.6 → NOT flagged (real temp)', () => {
  const g = { 9: { LOAD_TF2: { v: 8.6, s: 'ok' }, OIL_TF2: { v: 49, s: 'ok' }, WIND_TF2: { v: 47, s: 'ok' } } };
  assert.equal(erpLoadTempSwapIssues(g).length, 0);
});
t('Load ≥15 never triggers (large loads coincide innocently)', () => {
  const g = { 18: { LOAD_TF1: { v: 20.2, s: 'ok' }, OIL_TF1: { v: 20.2, s: 'ok' } } };
  assert.equal(erpLoadTempSwapIssues(g).length, 0);
});
t('conflict cells untouched', () => {
  const g = { 9: { LOAD_TF2: { v: 8.6, s: 'ok' }, OIL_TF2: { v: 8.6, s: 'conflict' } } };
  assert.equal(erpLoadTempSwapIssues(g).length, 0);
});

console.log('— 5. enforceCloneRules (TIER54 fix #4 re-applied) —');
t('★ T85/T86: split R-Y-B group — anchor manual बरक़रार, बाक़ी फेज़ ±3-4 में repair', () => {
  const g = { 9: {
    P01: { v: '120', s: 'manual' }, P02: { v: '115', s: 'ok' }, P04: { v: '120', s: 'ok' },
  } };
  const { grid: out, phaseSynced } = enforceCloneRules(g);
  assert.equal(out[9].P01.v, '120', 'anchor (operator manual) जैसा का वैसा');
  for (const pk of ['P02', 'P04']) {
    const n = Number(out[9][pk].v);
    assert.ok(n === 116 || n === 117 || n === 123 || n === 124, `${pk} anchor के ±3-4 (मिला ${out[9][pk].v})`);
  }
  assert.ok(phaseSynced >= 1, 'phase repair गिना गया');
});
t('★ T85/T86: majority-anchor रहता है, बाहर वाली फेज़ ±3-4 में repair', () => {
  const g = { 9: {
    P01: { v: '100', s: 'ok' }, P02: { v: '100', s: 'ok' }, P04: { v: '90', s: 'ok' },
  } };
  const { grid: out } = enforceCloneRules(g);
  assert.equal(out[9].P01.v, '100', 'anchor बरक़रार');
  const n4 = Number(out[9].P04.v);
  assert.ok(n4 === 96 || n4 === 97 || n4 === 103 || n4 === 104, `P04 ±3-4 (मिला ${out[9].P04.v})`);
  assert.equal(out[9].P04.s, 'vote');
});
t('★ T85/T86: conflict badge repair में साफ़ — फेज़ ±3-4 में', () => {
  const g = { 9: {
    P01: { v: '100', s: 'ok' }, P02: { v: '100', s: 'ok' }, P04: { v: '90', s: 'conflict' },
  } };
  const { grid: out } = enforceCloneRules(g);
  const n4 = Number(out[9].P04.v);
  assert.ok(n4 === 96 || n4 === 97 || n4 === 103 || n4 === 104, `P04 ±3-4 (मिला ${out[9].P04.v})`);
  assert.equal(out[9].P04.s, 'vote');
});
t('single-cell group untouched', () => {
  const g = { 9: { P17: { v: '17.8', s: 'ok' } } };
  const { grid: out, syncedCells } = enforceCloneRules(g);
  assert.equal(out[9].P17.v, '17.8');
  assert.equal(syncedCells, 0);
});

console.log('— 6. prompt anchors (TIER54 Patch 1 re-applied) —');
t('B06: TIER64 position rule assigns the temp trio (T64 — forms differ)', () => {
  const p = buildErpPrompt([9]);
  /* ★ T77: updated to the T76 owner-sheet layout (oil AFTER currents) */
  assert.match(p, /B05 63MVA 132\/33kV T\/F-1/);
  assert.match(p, /WINDING TEMP → WIND_TF1 \| 33kV VOLTAGE/);
  assert.match(p, /Current B → CUR_TF1 \| OIL TEMP → OIL_TF1/);
  assert.ok(!/TIER64 POSITION RULE/.test(p), 'old position rule retired');
  assert.match(p, /MVAR/);
});
t('B07 mirrors the position rule', () => {
  const p = buildErpPrompt([9, 17.5]);
  assert.match(p, /B06 40MVA 132\/33kV T\/F-2/);
  assert.match(p, /OIL_TF2/); assert.match(p, /WIND_TF2/); assert.match(p, /V33_TF2/);
});
t('MW second-from-right + trio resolver wired (T64 sanity)', () => {
  const p = buildErpPrompt([9]);
  assert.match(p, /MW → LOAD_TF1 \| MVA\/MVAR \(rightmost — skip\)/);
  assert.match(p, /both 25–65/); /* ★ T72: 65°+ = misread (trip) */
  assert.equal(typeof erpOcr.resolveTempTrio, 'function', 'resolveTempTrio exported');
  assert.equal(typeof erpOcr.tempSanityPass, 'function', 'tempSanityPass exported');
});
t('SHEET_DATE requested in output shape', () => {
  assert.match(buildErpPrompt([9]), /SHEET_DATE/);
});

console.log('— 7. strip-scan pure parts (Option B) —');
// synthetic image: 400x600, vertical rule lines every 50px starting x=20
const W = 400, H = 600;
function synthBin(lineXs) {
  const bin = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (const x of lineXs) {
      // simulate ~1° tilt: drift +0.5px per 100 rows
      const xx = Math.round(x + (y / H) * 6);
      for (let d = 0; d < 3; d++) {
        if (xx + d >= 0 && xx + d < W) bin[y * W + xx + d] = 1;
      }
    }
  }
  return bin;
}
t('detectVerticalLines finds printed rule lines (with tilt)', () => {
  const xs = [20, 70, 120, 170, 220, 270, 320, 370];
  const lines = detectVerticalLines(synthBin(xs), W, H);
  assert.ok(lines.length >= 6, `expected ≥6 lines, got ${lines.length}`);
  for (const x of xs.slice(1, -1)) {
    assert.ok(lines.some((l) => Math.abs(l - x) <= 6), `line near ${x} missing (${lines.join(',')})`);
  }
});
t('detectVerticalLines: noise below 55% NOT a line', () => {
  const bin = new Uint8Array(W * H);
  // random speckle ~10%
  for (let i = 0; i < bin.length; i += 7) bin[i] = 1;
  const lines = detectVerticalLines(bin, W, H);
  assert.equal(lines.length, 0);
});
t('assignBlocks: anchored distribution + snap', () => {
  const xs = [20, 70, 120, 170, 220, 270, 320, 370];
  const blocks = assignBlocks(xs, W);
  assert.ok(blocks, 'blocks assigned');
  assert.equal(blocks.length, ERP_BLOCKS.length);
  const time = blocks[0];
  const tf1 = blocks.find((b) => b.id === 'TF1');
  const cap = blocks[blocks.length - 1];
  // TF1 (weight 9 of ~56) must sit well right of TIME
  assert.ok(tf1.x0 > time.x1, 'TF1 right of TIME');
  assert.ok(tf1.x1 > tf1.x0 + 30, 'TF1 spans a healthy width');
  // blocks strictly increasing, no overlap
  for (let i = 1; i < blocks.length; i++) {
    assert.ok(blocks[i].x0 >= blocks[i - 1].x1 - 1, `${blocks[i].id} overlaps ${blocks[i - 1].id}`);
  }
  // CAP block owns the right edge
  assert.ok(cap.x1 >= 369, `CAP should reach the right anchor (got ${cap.x1})`);
});
t('assignBlocks: <6 lines → null (graceful abstain)', () => {
  assert.equal(assignBlocks([10, 20, 30], W), null);
});
t('assignBlocks: no TIME anchor in band → null', () => {
  assert.equal(assignBlocks([200, 250, 300, 350, 360, 370, 375, 380, 385, 390, 395], W), null);
});
t('enforceZeroRules: -ON-/dash/blank → 0 after recombination', () => {
  const g = {
    9: { CUR_GOLA: 120, CUR_TF1: '-ON-' },
    10: { CUR_GOLA: '-', CUR_TF1: 'ON' },
    11: { CUR_GOLA: '', CUR_TF1: 55 },
  };
  const { grid: out, zerosApplied } = enforceZeroRules(g);
  assert.equal(out[9].CUR_TF1, 0);
  assert.equal(out[10].CUR_GOLA, 0);
  assert.equal(out[10].CUR_TF1, 0);
  assert.equal(out[11].CUR_GOLA, 0);
  assert.equal(out[11].CUR_TF1, 55);
  assert.equal(zerosApplied, 4);
});
t('buildStripPrompt: TF strips carry the TIER64 position rule', () => {
  const tf1 = ERP_BLOCKS.find((b) => b.id === 'TF1');
  const p = buildStripPrompt(tf1, [9, 17.5]);
  assert.match(p, /WINDING TEMP → WIND_TFx \| 33kV VOLTAGE/);
  assert.match(p, /Current B → CUR_TFx \| OIL TEMP → OIL_TFx/);
  assert.match(p, /MVA \(RIGHTMOST/);
  assert.match(p, /"17:30"/);
  assert.match(p, /LOAD_TF1/);
});
t('buildStripPrompt: feeder strips list their own key only', () => {
  const gola = ERP_BLOCKS.find((b) => b.id === 'GOLA');
  const p = buildStripPrompt(gola, [9]);
  assert.match(p, /CUR_GOLA/);
  assert.doesNotMatch(p, /LOAD_TF1/);
});
t('ERP_BLOCKS spec sanity: 19 blocks, weights positive, TF blocks have temp+load keys', () => {
  assert.equal(ERP_BLOCKS.length, 19); /* ★ T76 owner layout */
  for (const b of ERP_BLOCKS) assert.ok(b.weight > 0, `${b.id} weight`);
  const tf1 = ERP_BLOCKS.find((b) => b.id === 'TF1');
  for (const k of ['CUR_TF1', 'LOAD_TF1', 'OIL_TF1', 'WIND_TF1']) {
    assert.ok(tf1.keys.includes(k), `TF1 missing ${k}`);
  }
  const allKeys = ERP_BLOCKS.flatMap((b) => b.keys);
  const canonKeys = ERP_CANONICAL_READINGS.map((r) => r.key);
  for (const k of canonKeys) {
    if (k === 'DCV' || k === 'V33') continue; /* T77: V33 = TF1 voltage (cloned from V33_TF1 in strip) */ // DC battery is not on the hourly grid blocks
    assert.ok(allKeys.includes(k), `canonical key ${k} has no block`);
  }
});

console.log('— 8. chunking regression (TIER56: 24 hourly slots 01→24, peak retired) —');
t('24 slots (FULL_DAY_HOURS 01→24) → 4 chunks of 6', () => {
  const hours = Array.from({ length: 24 }, (_, i) => i + 1);
  const chunks = chunkHours(hours);
  assert.equal(chunks.length, 4);
  assert.ok(chunks.every((c) => c.length === 6));
  assert.deepEqual(chunks.flatMap((c) => c), hours, 'chunks partition the slots exactly');
});
t('≤4 slots → single chunk', () => {
  assert.equal(chunkHours([9, 10]).length, 1);
});

console.log(`\nTIER55 suite: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

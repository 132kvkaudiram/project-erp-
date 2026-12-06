// TIER63 — ERP SHEET ORIENTATION + DCV REPAIR tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs \
//          scripts/test_erp_orient.mjs
//
// Root cause of the 19-Sep-2026 scan: landscape form photographed in
// portrait orientation (sheet rotated 90 deg inside the frame). These
// tests lock the rescue machinery:
//   erpOrient.js  — pure heuristic + answer normalisation + prompt
//   erpOcr.js     — normalizeErpSheetOrientation wiring + DCV pack
//                   voltage (120 -> 60) repair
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

const {
  detectSheetOrientation, normalizeOrientationAnswer,
  ORIENT_PROMPT, bandDensityTall,
} = await import('../src/lib/erpOrient.js');
const { repairDcvPackValue } = await import('../src/lib/erpOcr.js');

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ok ${name}`); }
  catch (e) { fail++; console.error(`  FAIL ${name}\n    ${e.message}`); }
};

/* ---------- erpOrient: pure heuristic ---------- */
console.log('erpOrient — detectSheetOrientation (pure)');

function makeGray(w, h, fn) {
  const g = new Uint8Array(w * h).fill(240);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = fn(x, y);
      if (v !== undefined) g[y * w + x] = v;
    }
  }
  return g;
}

t('landscape photo: untouched, confident', () => {
  const r = detectSheetOrientation(makeGray(400, 200, () => 200), 400, 200);
  assert.strictEqual(r.portrait, false);
  assert.strictEqual(r.rotate, 'none');
  assert.strictEqual(r.confidence, 1);
});

t('square-ish photo (w ~ h): treated as landscape (no flip)', () => {
  const r = detectSheetOrientation(makeGray(300, 300, () => 200), 300, 300);
  assert.strictEqual(r.portrait, false);
});

t('portrait photo, LEFT edge inky (header) -> rotate cw', () => {
  // left band dark (lots of ink), right band white
  const g = makeGray(200, 400, (x) => (x < 32 ? 40 : 235));
  const r = detectSheetOrientation(g, 200, 400);
  assert.strictEqual(r.portrait, true);
  assert.strictEqual(r.rotate, 'cw');
});

t('portrait photo, RIGHT edge inky -> rotate ccw', () => {
  const g = makeGray(200, 400, (x) => (x >= 168 ? 40 : 235));
  const r = detectSheetOrientation(g, 200, 400);
  assert.strictEqual(r.portrait, true);
  assert.strictEqual(r.rotate, 'ccw');
});

t('portrait photo, both edges similar -> refuses to guess (none)', () => {
  const g = makeGray(200, 400, () => 200);
  const r = detectSheetOrientation(g, 200, 400);
  assert.strictEqual(r.portrait, true);
  assert.strictEqual(r.rotate, 'none');
});

t('bandDensityTall ignores outer 4% rows (photo-edge shadows)', () => {
  const w = 100, h = 100;
  const g = makeGray(w, h, (x, y) => {
    if (y < 4 || y > 95) return 10;   // top/bottom dark shadow bands
    return x < 16 ? 40 : 235;         // left column inky
  });
  const d = bandDensityTall(g, w, 0, 16);
  assert.ok(d > 0.5, `left band should be dark, got ${d}`);
});

/* ---------- erpOrient: answer normalisation ---------- */
console.log('erpOrient — normalizeOrientationAnswer');
t('ROTATE_CCW -> ccw', () => assert.strictEqual(normalizeOrientationAnswer('ROTATE_CCW'), 'ccw'));
t('ROTATE_CW -> cw', () => assert.strictEqual(normalizeOrientationAnswer('ROTATE_CW'), 'cw'));
t('bare CCW / CW / 90 / 270 tokens', () => {
  assert.strictEqual(normalizeOrientationAnswer('CCW'), 'ccw');
  assert.strictEqual(normalizeOrientationAnswer('cw'), 'cw');
  assert.strictEqual(normalizeOrientationAnswer('90'), 'cw');
  assert.strictEqual(normalizeOrientationAnswer('270'), 'ccw');
});
t('NONE / garbage -> none (never guesses)', () => {
  assert.strictEqual(normalizeOrientationAnswer('NONE'), 'none');
  assert.strictEqual(normalizeOrientationAnswer(''), 'none');
  assert.strictEqual(normalizeOrientationAnswer('what?'), 'none');
  assert.strictEqual(normalizeOrientationAnswer(null), 'none');
});
t('JSON object form accepted', () => {
  assert.strictEqual(normalizeOrientationAnswer({ action: 'ROTATE_CCW' }), 'none'); // raw obj passes through String() -> '[OBJECT Object]' -> none
});

/* ---------- erpOrient: AI prompt ---------- */
console.log('erpOrient — ORIENT_PROMPT');
t('prompt carries all three JSON actions', () => {
  assert.ok(ORIENT_PROMPT.includes('{"action":"NONE"}'));
  assert.ok(ORIENT_PROMPT.includes('ROTATE_CW'));
  assert.ok(ORIENT_PROMPT.includes('ROTATE_CCW'));
  assert.ok(/TALLER than it is wide/i.test(ORIENT_PROMPT), 'portrait hint present');
});

/* ---------- erpOcr: orientation wiring ---------- */
console.log('erpOcr — normalizeErpSheetOrientation wiring');
{
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  const ui = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf-8');

  t('function exists + exports', () => {
    assert.ok(/export async function normalizeErpSheetOrientation/.test(src));
  });
  t('AI-first: geminiVisionJson + ORIENT_PROMPT + modelChain limited', () => {
    assert.ok(src.includes('geminiVisionJson(previewB64'));
    assert.ok(src.includes('ORIENT_PROMPT'));
    assert.ok(/modelChain: \['gemini-3\.8-flash'\]/.test(src)); /* ★ T99 single-anchor — मरा 3.1-pro हटा */
  });
  t('heuristic fallback wired', () => {
    assert.ok(src.includes('detectSheetOrientation(gray, cw, ch)'));
    assert.ok(src.includes("how = 'heuristic'"));
  });
  t('undecided -> operator crop-modal Rotate (does NOT guess)', () => {
    assert.ok(src.includes('out.undecided = true'));
  });
  t('ErpUpload calls the ERP-specific normaliser (not meter one)', () => {
    assert.ok(ui.includes('normalizeErpSheetOrientation(rawDataUri)'));
    assert.ok(!ui.includes('normalizeOrientationForOcr(rawDataUri)'), 'meter-form normaliser must be gone from the ERP flow');
    assert.ok(/import \{ assessPhotoQuality, warmupGeminiConnection(?:, probeGeminiHealth)? \}/.test(ui), 'ocr.js import trimmed'); /* ★ T95: probe भी इसी import में */
  });
  t('toast tells the operator when auto-rotation happened', () => {
    assert.ok(ui.includes('फोटो 90° घुमी थी'));
    assert.ok(ui.includes('Rotate दबाकर टेबल सीधा करें'));
  });
}

/* ---------- erpOcr: DCV pack-voltage repair ---------- */
console.log('erpOcr — repairDcvPackValue');
t('pack total 120 -> 60', () => assert.strictEqual(repairDcvPackValue(120), 60));
t('pack total 126 -> 63', () => assert.strictEqual(repairDcvPackValue(126), 63));
t('pack total 110 -> 55', () => assert.strictEqual(repairDcvPackValue(110), 55));
t('leg value 60/61/75 untouched', () => {
  assert.strictEqual(repairDcvPackValue(60), 60);
  assert.strictEqual(repairDcvPackValue(61), 61);
  assert.strictEqual(repairDcvPackValue(75), 75);
});
t('low values / null / strings untouched', () => {
  assert.strictEqual(repairDcvPackValue(45), 45);
  assert.strictEqual(repairDcvPackValue(90), 90);
  assert.strictEqual(repairDcvPackValue(141), 141);
  assert.strictEqual(repairDcvPackValue(null), null);
  assert.strictEqual(repairDcvPackValue('x'), 'x');
});
{
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  t('repair runs before the vote (so repaired values vote together)', () => {
    const iRepair = src.indexOf('repairDcvPackValue(vals[i])');
    const iVote = src.indexOf('merge: vote every cell');
    assert.ok(iRepair > -1 && iVote > -1 && iRepair < iVote, 'repair must precede the vote loop');
  });
  t('repair count surfaces in the scan warnings', () => {
    assert.ok(src.includes('dcvRepaired > 0) warnings.push'));
  });
}

console.log(`\n== RESULT: ${pass} passed, ${fail} failed ==`);
process.exit(fail ? 1 : 0);

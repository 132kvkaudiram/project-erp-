// TIER34 OCR speed/accuracy round — contract guards.
// Run from the extracted project root with BOTH loaders (same as the
// audit5 / TIER33 suites):
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_tier34_ocr_speed.mjs
//
// Covers (05-Sep-2026 owner "super OCR" roadmap, safe batch):
//   S1  thinkingBudget:0 on every racing model + 400-retry-without-thinking
//   S2  MAX_TOKENS 1024 + deterministic-truncation key-rotation skip
//   S3  WebP encode sniff + stateless mime detect (Gemini + Zen bodies)
//   S4  TLS pre-warm one-shot
//   S5  Unanimous early-exit (3 identical reads → 4th aborted)
//   C1  Photo quality gate (blur/glare/dark) wired in BOTH cameras
//   C2  Capture 2560 + crop-modal tight-crop tip
//   C3  Color racer #3 via context.colorBase64
//   B1  7-day adaptive baselines (median ± 4×MAD) in sanity check
// Model ORDER / vote semantics / review-first flow: UNTOUCHED (pinned).

import assert from 'node:assert';
import fs from 'node:fs';

let pass = 0, fail = 0;
const check = (name, cond) => {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { fail++; console.error(`  ✗ ${name}`); }
};
const readSrc = (p) => fs.readFileSync(p, 'utf8');

const ocrSrc = readSrc('src/lib/ocr.js');
const deSrc = readSrc('src/components/DailyEntry.jsx');
const spSrc = readSrc('src/components/SupplyPosition.jsx');
const cropSrc = readSrc('src/components/ImageCropModal.jsx');

console.log('\n── S1: thinkingBudget 0 everywhere + 400-retry guard ──');
check('thinkingConfig: {thinkingBudget: 0} present in generation config',
  /thinkingConfig: \{ thinkingBudget: 0 \}/.test(ocrSrc));
check('legacy 2.5-pro-only matcher REMOVED (no isThinkingModel branch)',
  !/isThinkingModel/.test(ocrSrc));
check('geminiVisionJson retries once WITHOUT thinkingConfig on 400',
  /noThinkingRetryDone\.has\(model\)/.test(ocrSrc) &&
  /const \{ thinkingConfig, \.\.\.gcNoThinking \} = genConfig;/.test(ocrSrc));
check('400-retry marks the model so it never ping-pongs',
  /noThinkingRetryDone\.add\(model\)/.test(ocrSrc));

console.log('\n── S2: token budget + truncation skip ──');
check('flash/flash-lite both get 1024, pro keeps 8192',
  /maxOutputTokens: isProTier \? 8192 : 1024,/.test(ocrSrc));
check('truncatedModels set exists (deterministic truncation marker)',
  /const truncatedModels = new Set\(\);/.test(ocrSrc));
check('loop-head skip: a truncated model is never re-run on other keys',
  /if \(truncatedModels\.has\(model\)\) continue;/.test(ocrSrc));
check('MAX_TOKENS branch records the model before continuing',
  /truncatedModels\.add\(model\);/.test(ocrSrc));

console.log('\n── S3: WebP + stateless mime ──');
check('detectImageMime exported — RIFF header sniffs WebP, else JPEG',
  /export function detectImageMime\(b64\) \{/.test(ocrSrc) &&
  /b64\.startsWith\('UklGR'\) \? 'image\/webp' : 'image\/jpeg'/.test(ocrSrc));
check('canvas encode sniffs WebP support once, falls back to JPEG',
  /__webpEncodeOk !== false/.test(ocrSrc) &&
  /webpUrl\.startsWith\('data:image\/webp'\)/.test(ocrSrc));
check('Gemini body declares the DETECTED mime (not hardcoded jpeg)',
  /mime_type: detectImageMime\(base64jpeg\)/.test(ocrSrc));
check('Zen body data-URI uses the detected mime too',
  /data:\$\{detectImageMime\(base64jpeg\)\};base64,/.test(ocrSrc));
check('resizeImageToBase64 gains the optional enhance:false variant',
  /opts = \{\}/.test(ocrSrc) &&
  /opts\.enhance !== false/.test(ocrSrc));

console.log('\n── S4: TLS pre-warm ──');
check('warmupGeminiConnection exported, one-shot, no-cors HEAD',
  /export function warmupGeminiConnection\(\)/.test(ocrSrc) &&
  /__geminiPrewarmed/.test(ocrSrc) &&
  /mode: 'no-cors'/.test(ocrSrc));
check('DailyEntry camera click pre-warms',
  /warmupGeminiConnection\(\);/.test(deSrc));
check('SupplyPosition remarks camera click pre-warms too',
  spSrc.includes('warmupGeminiConnection();'));

console.log('\n── S5: unanimous early-exit ──');
check('identicalReadingMaps exported for the trio check',
  /export function identicalReadingMaps\(a, b\) \{/.test(ocrSrc));
check('settlement watcher aborts the pending 4th racer when 3 reads are identical',
  /earlyExitInfo = \{ jobIndex: pending, atMs: nowMs\(\) - t0 \};/.test(ocrSrc) &&
  /controllers\[pending\]\.abort\(\)/.test(ocrSrc));
check('distinct agent status "aborted" (not error/timeout)',
  ocrSrc.includes("statusByJob[i] = 'aborted'"));
check('agentReportLine renders the ABORTED line honestly',
  /case 'aborted':/.test(ocrSrc) &&
  /unanimous early-exit/.test(ocrSrc));
check('aborted racer is excluded from readers (never voted)',
  /readers\.push/.test(ocrSrc) && !/statusByJob\[i\] = 'aborted';[\s\S]{0,80}?readers\.push/.test(ocrSrc));

console.log('\n── C1: photo quality gate ──');
check('assessPhotoQuality exported with thresholds',
  /export async function assessPhotoQuality\(dataUri\)/.test(ocrSrc) &&
  /export const PHOTO_QUALITY_THRESHOLDS/.test(ocrSrc));
check('Laplacian variance (blur) + blown-fraction (glare) + mean-lum (dark) all measured',
  /laplacianVariance/.test(ocrSrc) && /blown \/ lum\.length/.test(ocrSrc) && /meanLum < T\.darkMeanLum/.test(ocrSrc));
check('DailyEntry gates BEFORE the crop modal, non-blocking try/catch',
  /assessPhotoQuality\(dataUri\)/.test(deSrc) && /quality gate must never block the scan/.test(deSrc));
check('SupplyPosition remarks pipeline has the SAME gate',
  /assessPhotoQuality\(dataUri\)/.test(spSrc));
check('warning is Hindi + explicit (operator can still continue)',
  /फोटो \$\{parts\.join/.test(deSrc) && /फोटो \$\{parts\.join/.test(spSrc));

console.log('\n── C2: capture resolution + crop tip ──');
check('DailyEntry native camera captures at 2560px',
  /width: 2560,/.test(deSrc) && !/width: 2048,/.test(deSrc));
check('SupplyPosition remarks camera captures at 2560px',
  /width: 2560,/.test(spSrc) && !/width: 2048,/.test(spSrc));
check('crop modal footer carries the tight-crop tip (Hindi)',
  /सिर्फ़ पढ़ने वाली टेबल पर crop करें/.test(cropSrc));
check('crop surface stays QUIET (header bar still removed — comments may mention it, render must not)',
  /Direction bar REMOVED/.test(cropSrc) && !/>\s*✂️ Crop Photo</.test(cropSrc));

console.log('\n── C3: color racer ──');
check('★ T94 racer #2 (pro) uses context.colorBase64 when supplied (TIER34 decorrelation)',
  /const proImage = \(context && context\.colorBase64\) \|\| base64jpeg;/.test(ocrSrc));
check('★ T94 pro racer job runs on proImage',
  /ocrWithGemini\(proImage, feeders, existingReadings, context, proP\.tag, k2, ac2\.signal\)/.test(ocrSrc));
check('DailyEntry computes BOTH variants in parallel (color best-effort)',
  /resizeImageToBase64\(croppedDataUri, 1024, \{ enhance: false \}\)\.catch\(\(\) => null\)/.test(deSrc));
check('color variant rides inside the ocrLogSheet context',
  /colorBase64,/.test(deSrc));

console.log('\n── B1: adaptive baselines ──');
check('buildAdaptiveBaselines exported (pure, sync)',
  /export function buildAdaptiveBaselines\(dayRecords, feeders\)/.test(ocrSrc));
check('sanityCheckOcrResult consults context.adaptiveBaselines BEFORE the ratio rule',
  /context\?\.adaptiveBaselines\?\.\[key\]/.test(ocrSrc) &&
  /meterDelta > base\.median \+ band/.test(ocrSrc));
check('ratio>5 fallback survives for sparse history (first week)',
  /ratio > 5 && curr > 100/.test(ocrSrc));
check('DailyEntry loads the last 7 stored days and builds baselines',
  /for \(let i = 0; i < 7; i\+\+\)/.test(deSrc) &&
  /buildAdaptiveBaselines\(sevenDays, feeders\)/.test(deSrc));
check('baseline build is non-fatal (try/catch, null on sparse)',
  /7-day baseline load failed \(non-fatal\)/.test(deSrc));

console.log('\n── INVARIANTS (unchanged by design) ──');
check('★ T99 single-anchor plan pinned: 3.8 only (GEMINI_FAST_SECOND = legacy reference)',
  /'gemini-3\.8-flash'/.test(ocrSrc) && /GEMINI_FAST_SECOND = 'gemini-3\.1-pro'/.test(ocrSrc) &&
  !/GEMINI_FAST_THIRD/.test(ocrSrc) && !/GEMINI_FAST_LITE/.test(ocrSrc));
check('vote threshold semantics untouched (≥75% verified)',
  /agreeFrac >= 0\.75/.test(ocrSrc));
check('voteReadings signature unchanged (no new required params)',
  /export function voteReadings\(readers, existingReadings, context\) \{/.test(ocrSrc));
check('sanityCheckOcrResult signature unchanged (optional context only)',
  /export function sanityCheckOcrResult\(result, feeders, existingReadings, context\) \{/.test(ocrSrc));
check('★ T99 Tier-2/3/4 fallback ladder (3.8-retry → Muse → MiMo)',
  /GEMINI_PRO_FALLBACK = \['gemini-3\.8-flash'\]/.test(ocrSrc) &&
  /MIMO_LAST_RESORT = 'mimo-v2\.5-free'/.test(ocrSrc));
check('remarks race still passes its own prompt (no readings prompt leak)',
  /buildMiMoPrompt/.test(ocrSrc));

console.log('\n── BEHAVIOR: pure-function checks ──');
const {
  detectImageMime, identicalReadingMaps, buildAdaptiveBaselines,
  sanityCheckOcrResult, agentReportLine, PHOTO_QUALITY_THRESHOLDS,
} = await import('../src/lib/ocr.js');

check('mime detect: WebP RIFF vs JPEG SOI',
  detectImageMime('UklGRh4AAABC') === 'image/webp' &&
  detectImageMime('/9j/4AAQ') === 'image/jpeg' &&
  detectImageMime('') === 'image/jpeg');

const mk = (o) => o; // readability
check('identicalReadingMaps: equal maps (incl. nulls) → true',
  identicalReadingMaps(
    mk({ a: { prev: 1, curr: 2 }, b: { prev: null, curr: null } }),
    mk({ a: { prev: 1, curr: 2 }, b: { prev: null, curr: null } })) === true);
check('identicalReadingMaps: one differing row → false',
  identicalReadingMaps(
    mk({ a: { prev: 1, curr: 2 } }),
    mk({ a: { prev: 1, curr: 3 } })) === false);
check('identicalReadingMaps: string "2" ≡ number 2 (normalized)',
  identicalReadingMaps(
    mk({ a: { prev: 1, curr: '2' } }),
    mk({ a: { prev: 1, curr: 2 } })) === true);
check('identicalReadingMaps: __metadata keys ignored',
  identicalReadingMaps(
    mk({ a: { prev: 1, curr: 2 }, __model: 'x' }),
    mk({ a: { prev: 1, curr: 2 }, __model: 'y' })) === true);
check('identicalReadingMaps: different row sets → false',
  identicalReadingMaps(mk({ a: { prev: 1, curr: 2 } }), mk({})) === false);

const feeders = [
  { id: 'f_x', lines: [{ dir: 'import', mf: 100, bucket: null }] },
  { id: 'f_y', lines: [{ dir: 'export', mf: 1, bucket: null }] },
];
const recs = [
  { rows: { 'f_x::import': { prev: 10, curr: 12 }, 'f_y::export': { prev: 1000, curr: 1010 } } },
  { rows: { 'f_x::import': { prev: 12, curr: 14 }, 'f_y::export': { prev: 1010, curr: 1021 } } },
  { rows: { 'f_x::import': { prev: 14, curr: 15 } } }, // f_y missing — fine
];
const bases = buildAdaptiveBaselines(recs, feeders);
// f_x raw deltas: (12-10), (14-12) → ×MF100 = [200, 200] → median 200, MAD 0
check('baseline: f_x median 200 units (raw 2 × MF 100), MAD 0 (stable feeder)',
  bases['f_x::import'].median === 200 && bases['f_x::import'].mad === 0);
// f_y raw deltas: [10, 11] ×MF1 → median 10.5, MAD 0.5
check('baseline: f_y median 10.5 units (MF 1), MAD 0.5',
  bases['f_y::export'].median === 10.5 && bases['f_y::export'].mad === 0.5);
check('baseline: needs ≥2 usable days — single-day row yields nothing',
  buildAdaptiveBaselines([{ rows: { 'f_x::import': { prev: 1, curr: 2 } } }], feeders)['f_x::import'] === undefined);
check('baseline: backward/zero deltas carry no signal',
  buildAdaptiveBaselines([{ rows: { 'f_x::import': { prev: 10, curr: 5 } } }, { rows: { 'f_x::import': { prev: 5, curr: 5 } } }], feeders)['f_x::import'] === undefined);

// 2→9 misread class: raw 2000→2900, MF 1 — ratio 1.45 (blunt rule
// blind), baseline median 908 units → 900 delta inside band? No:
// median 908, MAD 12 → band max(48, 454)=484 → 900 > 908-… wait:
// threshold = median + band = 908 + 484 = 1392. 900 < 1392 — the
// delta itself is NOT anomalous (it's the READ that's wrong).
// Construct the real case: prev correctly 2000 (stored), curr
// misread 2900 vs true 2050 → delta 900 vs median ~50.
const dayRecs = [
  { rows: { 'f_m::export': { prev: 100, curr: 150 } } },
  { rows: { 'f_m::export': { prev: 150, curr: 200 } } },
  { rows: { 'f_m::export': { prev: 200, curr: 255 } } },
];
const mf1 = [{ id: 'f_m', lines: [{ dir: 'export', mf: 1, bucket: null }] }];
const b2 = buildAdaptiveBaselines(dayRecs, mf1);
const sc = sanityCheckOcrResult(
  { 'f_m::export': { prev: 200, curr: 2900 } }, mf1, {}, { adaptiveBaselines: b2 });
check('2→9 misread caught by the adaptive band (legacy ratio>5 was blind)',
  sc.warnings.some(w => w.includes('f_m::export')) === true);
const scLegacy = sanityCheckOcrResult(
  { 'f_m::export': { prev: 200, curr: 2900 } }, mf1, {}, {});
check('sparse history: legacy ratio rule still flags >5x jumps',
  scLegacy.warnings.some(w => w.includes('jumped')) === true);
const scOK = sanityCheckOcrResult(
  { 'f_m::export': { prev: 250, curr: 305 } }, mf1, {}, { adaptiveBaselines: b2 });
check('normal day inside the band → no jump warning',
  scOK.warnings.some(w => w.includes('f_m::export') && /median|jumped/.test(w)) === false);

check('agentReportLine: aborted line rendered',
  /ABORTED — unanimous early-exit/.test(agentReportLine({ tag: 'racer-4', status: 'aborted', ms: 6500 })));
check('quality thresholds conservative (no false-alarm storm)',
  PHOTO_QUALITY_THRESHOLDS.blurLaplacianVar === 60 &&
  PHOTO_QUALITY_THRESHOLDS.glareFraction === 0.45 &&
  PHOTO_QUALITY_THRESHOLDS.darkMeanLum === 70);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
assert.strictEqual(fail, 0);

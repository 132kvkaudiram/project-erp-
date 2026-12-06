// Dedicated-camera restructure + 3-key spread + Muse Tier-3 contracts
// (owner directives, 04-Sep-2026 night + 05-Sep-2026 follow-up: Muse
// Spark re-engaged as the Tier-3 LAST RESORT in both races — never a
// parallel racer. Same-day late follow-up: crop direction bar removed
// per operator feedback — quiet crop surface). Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_camera_split.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const here = dirname(fileURLToPath(import.meta.url));

if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

const P0 = 'AQ.Test-premium-key-0000000000000000000000000000000';
const K1 = 'AQ.Test-fallback-key1-000000000000000000000000000000';
const K2 = 'AQ.Test-fallback-key2-000000000000000000000000000000';
const K3 = 'AQ.Test-fallback-key3-000000000000000000000000000000';
globalThis.__KAURIRAM_OCR_KEYS__ = { gemini: [P0, K1, K2, K3] };

const {
  getRaceKeyPool,
  raceStartKey,
  MUSE_SPARK_IN_OCR_FLOW,
  buildGeminiAttemptList,
  getFastQuadPlan,
} = await import('../src/lib/ocr.js');

const ocrSrc = readFileSync(join(here, '../src/lib/ocr.js'), 'utf8');
const parserSrc = readFileSync(join(here, '../src/lib/remarksParser.js'), 'utf8');
const cropSrc = readFileSync(join(here, '../src/components/ImageCropModal.jsx'), 'utf8');
const dailySrc = readFileSync(join(here, '../src/components/DailyEntry.jsx'), 'utf8');
const supplySrc = readFileSync(join(here, '../src/components/SupplyPosition.jsx'), 'utf8');

console.log('\n── D1: 4-key race spread (premium + तीनों legacy keys एक साथ, TIER59) ──');

const pool = getRaceKeyPool();
check('pool = all 4 bundled keys, PREMIUM primary first (no override)',
  pool.length === 4 && pool[0] === P0 && pool[1] === K1 && pool[2] === K2 && pool[3] === K3);
check('T101: raceStartKey round-robin — हर slot अपनी key (4 keys एक साथ)',
  [0, 1, 2, 3].map(raceStartKey).join('|') === [P0, K1, K2, K3].join('|'));
check('T101: 4 slots = 4 distinct keys — किसी एक key पर भीड़ नहीं',
  new Set([0, 1, 2, 3].map(raceStartKey)).size === 4);

localStorage.setItem('gemini_api_key', 'AIza-custom');
const customPool = getRaceKeyPool();
check('T101: custom Settings key: pool[0] = active — worker #1 वही से, बाक़ी pool से round-robin',
  customPool.length === 5 && customPool[0] === 'AIza-custom' &&
  [0, 1, 2, 3].map(raceStartKey).join('|') === [customPool[0], customPool[1], customPool[2], customPool[3]].join('|'));
localStorage.removeItem('gemini_api_key');

const fromK2 = buildGeminiAttemptList(K2);
check('racer starting on K2 still rotates the FULL key chain (quota resilience intact)',
  fromK2.length === 4 && [fromK2[0].key, fromK2[1].key, fromK2[2].key, fromK2[3].key].join('|') === [K2, P0, K1, K3].join('|')); /* ★ T99 single-anchor — 1 model, preferKey + 4 keys = 5 attempts */

check('ocr.js: race passes per-racer keys (k1/k2 + raceStartKey) — restore पर duo',
  /const k1 = raceStartKey\(0\);/.test(ocrSrc) && /const k2 = raceStartKey\(1\);/.test(ocrSrc) &&
  ocrSrc.includes('context, undefined, k1') && ocrSrc.includes('proP.tag, k2'));
check('ocr.js: duo race console announces premium-key start',
  ocrSrc.includes('premium-key start'));
check('remarksParser: race jobs carry preferKey: raceStartKey(i)',
  /preferKey: raceStartKey\(i\)/.test(parserSrc));
check('geminiVisionJson accepts preferKey (starting key per call)',
  /preferKey, extract = normalizeReadings/.test(ocrSrc) &&
  /const apiKey = preferKey \|\| getGeminiKey\(\)/.test(ocrSrc));
check('ocrWithGemini threads preferKey through (6th param)',
  /forceModel, preferKey,\n    extract/.test(ocrSrc));

console.log('\n── D2: Muse Spark — Tier-3 LAST RESORT only (never a racer) ──');
check('MUSE_SPARK_IN_OCR_FLOW exported flag is true (Tier-3 re-engaged, 05-Sep spec)',
  MUSE_SPARK_IN_OCR_FLOW === true);
const musePlan = getFastQuadPlan();
check('ocr.js: ★ T99 सारे parallel racers Gemini ही (Muse race में नहीं)',
  musePlan.readers.length >= 1 &&
  musePlan.readers.every(r => r.tag.startsWith('gemini-')));
check('ocr.js: plan tiers = ★ T99 3.8-retry (T2) → Muse Spark (T3) → MiMo (T4)',
  musePlan.fallback.tag === 'gemini-3.8-flash' &&
  musePlan.lastResort.tag === 'muse-spark-1.3-contributor-free' &&
  musePlan.emergency.tag === 'mimo-v2.5-free');
check('ocr.js: readings-race Zen tiers gate Muse on the flag',
  /MUSE_SPARK_IN_OCR_FLOW && \{\s*\n\s*model: plan\.lastResort\.tag/.test(ocrSrc) &&
  /\.filter\(Boolean\);/.test(ocrSrc));
check('ocr.js: race banner lists pro + Muse Spark + MiMo standing by',
  ocrSrc.includes('Muse Spark last-resort + MiMo emergency stand by'));
check('remarksParser: imports the flag + gates its Muse tier the same way',
  parserSrc.includes('MUSE_SPARK_IN_OCR_FLOW,') &&
  /MUSE_SPARK_IN_OCR_FLOW && \{/.test(parserSrc));
check('remarksParser: race banner lists the full standby chain',
  parserSrc.includes('Muse Spark last-resort + MiMo emergency stand by'));
check('MiMo 2.5 absolute emergency remains the final tier (both races)',
  ocrSrc.includes("plan.emergency.tag, role: 'emergency'") &&
  parserSrc.includes("plan.emergency.tag, role: 'emergency'"));

console.log('\n── D3: crop fixes (portrait borders + photo retention + quiet surface) ──');
// ★ 07-Sep-2026: D3 pins re-aligned to the MEASURED-fit architecture —
// the old “window.innerHeight − 190” heuristic is exactly what made
// portrait photos overflow the visible area on narrow phones (real
// footer ≈ 200-260px), hiding the top/bottom crop borders.
check('crop: fitted to MEASURED space — footer read from live DOM, no magic 190',
  /footerRef\.current\.getBoundingClientRect\(\)\.height/.test(cropSrc) &&
  /window\.innerHeight \* 0\.95/.test(cropSrc) &&
  !cropSrc.includes('window.innerHeight - 190'));
check('crop: scale fits BOTH measured width AND height, capped at 1',
  /Math\.min\(avail\.w \/ natW, avail\.h \/ natH, 1\)/.test(cropSrc));
check('crop: re-fits on window resize / orientation change (selection rescaled)',
  /window\.addEventListener\('resize', onResize\)/.test(cropSrc) &&
  /removeEventListener\('resize', onResize\)/.test(cropSrc));
check('crop: direction bar REMOVED — quiet surface (no heading / instructions / violet header)',
  !cropSrc.includes('✂️ Crop Photo</div>') &&
  !cropSrc.includes('Drag to draw') &&
  !cropSrc.includes('rounded-t-2xl'));
check('crop: cancel still available in the footer (photo retention)',
  cropSrc.includes('✕ बंद करें (फोटो सेव रहेगी)'));
check('DailyEntry: cancel keeps pendingPhoto (no re-shoot)',
  dailySrc.includes('const [pendingPhoto, setPendingPhoto] = useState(null)') &&
  dailySrc.includes('onCancel={() => setCropOpen(false)}'));
check('SupplyPosition: remarks crop cancel keeps the photo too',
  supplySrc.includes('const [pendingRemarksPhoto, setPendingRemarksPhoto] = useState(null)') &&
  supplySrc.includes('onCancel={() => setRemarksCropOpen(false)}'));

console.log('\n── D4: dedicated Supply Position camera / readings-only DailyEntry ──');
check('SupplyPosition: dedicated OCR button in toolbar',
  supplySrc.includes('📷 OCR Trip/B-D/S-D'));
check('SupplyPosition: full pipeline — capture → crop → parse → modal → apply',
  supplySrc.includes('handleRemarksOcrClick') && supplySrc.includes('runRemarksCamera') &&
  supplySrc.includes('handleRemarksCroppedPhoto') && supplySrc.includes('applyRemarksOcrEvents') &&
  supplySrc.includes('parseLogsheetRemarks(base64, { date: scanDate })'));
check('SupplyPosition: loading overlay + source sheet + confirm modal rendered',
  supplySrc.includes('AI टिप्पणी पढ़ रहा है…') &&
  supplySrc.includes('टिप्पणी (Trip/B-D/S-D) फोटो कहाँ से लें?') &&
  supplySrc.includes('<RemarksOcrModal'));
check('SupplyPosition: apply reuses the durable handoff (localStorage + window event)',
  /localStorage\.setItem\(\s*PENDING_REMARKS_EVENTS_KEY/.test(supplySrc) &&
  supplySrc.includes('new CustomEvent(REMARKS_EVENTS_EVENT'));
check('SupplyPosition: live listener + exactly-once pickup still wired (unchanged)',
  supplySrc.includes('window.addEventListener(REMARKS_EVENTS_EVENT') &&
  supplySrc.includes('consumePendingRemarks'));
check('DailyEntry: readings-only — no parser import, no parallel race',
  !/import\s*\{\s*parseLogsheetRemarks/.test(dailySrc) &&
  !/parseLogsheetRemarks\(base64/.test(dailySrc) &&
  /const readings = await ocrLogSheet\(/.test(dailySrc));
check('DailyEntry: toast reflects the split (points operators to Supply Position camera)',
  dailySrc.includes('Supply Position का OCR camera इस्तेमाल करें') &&
  dailySrc.includes('अपनी-अपनी keys पर बँटकर'));
check('remarks prompt: dedicated-camera context line injected (T79 rename)',
  parserSrc.includes('This photo is captured SPECIFICALLY from the TRIP / BREAKDOWN (B/D) / SHUTDOWN (S/D) / ROSTERING (roasting) remarks section'));
check('panel shared component exists for the Supply Position modal',
  supplySrc.includes("import RemarksEventsPanel from './RemarksEventsPanel.jsx'"));

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);

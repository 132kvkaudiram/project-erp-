// TIER37 — PORTRAIT CROP BORDER FIX + ROUTE/ENTRY-POINT AUDIT
// (owner directive 07-Sep-2026: “portrait फोटो में ऊपर/नीचे से crop करने
// के लिए बॉर्डर नहीं दिखता, सिर्फ बग़ाल से manage होता है — सारे routes
// और entry points verify करके deep audit करो, सारी bugs fix करो”).
//
// Root cause this suite pins DEAD:
//   ImageCropModal budgeted the photo against a HARDCODED 190px chrome
//   guess. Real phones: footer wraps to 2-3 rows (≈200-260px) → tall
//   portrait photo rendered taller than the visible area → centered
//   clipping hid the top AND bottom edges, and touch-action:none made
//   them unreachable. Landscape photos are width-limited → always fit
//   → cropped “fine”. Fix = MEASURED fit (live footer height), dim via
//   4 rects (nothing clips the handles), resize re-fit, img onError.
//
// Run from codebase root:
//   node scripts/test_crop_portrait.mjs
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
const read = (p) => readFileSync(join(here, p), 'utf8');

const cropSrc   = read('../src/components/ImageCropModal.jsx');
const dailySrc  = read('../src/components/DailyEntry.jsx');
const supplySrc = read('../src/components/SupplyPosition.jsx');
const appSrc    = read('../src/App.jsx');
const ocrSrc    = read('../src/lib/ocr.js');

console.log('\n── P1: MEASURED fit — root cause of the portrait bug killed ──');
check('footer height read from the LIVE DOM (footerRef) — no hardcoded chrome guess',
  /footerRef\.current\.getBoundingClientRect\(\)\.height/.test(cropSrc));
check('vertical budget uses the modal’s real 95vh cap',
  /window\.innerHeight \* 0\.95/.test(cropSrc));
check('the old buggy “window.innerHeight − 190” heuristic is GONE',
  !cropSrc.includes('window.innerHeight - 190'));
check('photo fits BOTH measured width and measured height, scale capped at 1',
  /Math\.min\(avail\.w \/ natW, avail\.h \/ natH, 1\)/.test(cropSrc));
check('width budget preserved (max 700, phone inset) + degenerate floors guard',
  /Math\.min\(700, window\.innerWidth - 60\)/.test(cropSrc) &&
  (cropSrc.match(/Math\.max\(150,/g) || []).length === 2);
check('default selection still = full photo after a fresh fit',
  /setCrop\(\{ x: 0, y: 0, w: disp\.w, h: disp\.h \}\)/.test(cropSrc));

console.log('\n── P2: all 4 borders + 8 handles ALWAYS visible ──');
check('dim outside selection = FOUR rect divs (same rgba as the old dim)',
  (cropSrc.match(/background: 'rgba\(0,0,0,0\.55\)'/g) || []).length === 4);
// Comment-free source — the fix docs deliberately MENTION the old
// "9999px box-shadow" trick; the guard must assert the RENDER code
// no longer uses it.
const cropRender = cropSrc
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/\/\/.*$/gm, '');
check('old 9999px box-shadow dim trick REMOVED (it forced container clipping)',
  !cropRender.includes('9999px') && !cropRender.includes('boxShadow'));
check('photo container no longer clips — overhanging handles survive on all sides',
  !cropSrc.includes('overflow-hidden'));
check('4 edge pill handles present (top / bottom / left / right)',
  (cropSrc.match(/w-8 h-2 rounded-full bg-violet-400/g) || []).length === 2 &&
  (cropSrc.match(/h-8 w-2 rounded-full bg-violet-400/g) || []).length === 2);
check('4 corner square handles present (tl / tr / bl / br)',
  (cropSrc.match(/w-3 h-3 bg-white border-2 border-violet-500/g) || []).length === 4);
check('crop surface still owns every touch (unified pointer math untouched)',
  cropSrc.includes("touchAction: 'none'"));
check('selection border still drawn (violet, purely visual)',
  /border-2 border-violet-400 pointer-events-none/.test(cropSrc));

console.log('\n── P3: resize / orientation robustness ──');
check('window resize listener registered AND cleaned up',
  /window\.addEventListener\('resize', onResize\)/.test(cropSrc) &&
  /removeEventListener\('resize', onResize\)/.test(cropSrc));
check('on resize the photo re-fits from the re-measured chrome',
  /const disp = fitDisplay\(img\.naturalWidth, img\.naturalHeight\);/.test(cropSrc));
check('the operator’s selection rescales PROPORTIONALLY (not lost, not inverted)',
  /prev\.w \* kx/.test(cropSrc) && /prev\.h \* ky/.test(cropSrc) &&
  /Math\.min\(prev\.x \* kx, disp\.w - w\)/.test(cropSrc) &&
  /Math\.min\(prev\.y \* ky, disp\.h - h\)/.test(cropSrc));
check('resize path guards a degenerate (0-size) prior display size',
  /displaySize\.w > 0 \? disp\.w \/ displaySize\.w : 1/.test(cropSrc));

console.log('\n── P4: broken photo no longer bricks the modal ──');
check('<img onError> wired → loadError state',
  /onError=\{\(\) => setLoadError\(true\)\}/.test(cropSrc));
check('friendly Hindi fallback replaces the dead 0×0 crop surface',
  cropSrc.includes('यह फोटो खुल नहीं पाई'));
check('Use-Cropped button disabled until the photo is usable',
  cropSrc.includes('disabled={!imgLoaded || loadError}') &&
  /disabled:opacity-40/.test(cropSrc));
check('rotate + fresh load both clear a stale error state',
  (cropSrc.match(/setLoadError\(false\)/g) || []).length >= 2);

console.log('\n── P5: interaction model + OCR handoff — regression guards ──');
check('hit-testing: corners beat edges, sides beat move, else draw',
  /if \(nearL && nearT\) return 'tl';/.test(cropSrc) &&
  /if \(nearL && inY\) return 'left';/.test(cropSrc) &&
  /return 'move';/.test(cropSrc));
check('pointer position clamped to the photo bounds (display coords)',
  /Math\.max\(0, Math\.min\(e\.clientX - rect\.left, displaySize\.w\)\)/.test(cropSrc) &&
  /Math\.max\(0, Math\.min\(e\.clientY - rect\.top, displaySize\.h\)\)/.test(cropSrc));
check('side/corner resize moves only the grabbed edges + MIN_CROP floor',
  /RESIZE_L\.includes\(d\.mode\)/.test(cropSrc) &&
  /x2 - x1 < MIN_CROP/.test(cropSrc) && /y2 - y1 < MIN_CROP/.test(cropSrc));
check('stray tap can never leave an invisible 0×0 selection',
  /prev\.w < 5 && prev\.h < 5/.test(cropSrc));
check('double-tap still resets to the full photo',
  /onDoubleClick=\{handleDoubleClick\}/.test(cropSrc));
check('rotate 90° COUNTER-CLOCKWISE (TIER47 owner directive) at natural resolution, fresh re-measure on the new src',
  /ctx\.rotate\(-Math\.PI \/ 2\)/.test(cropSrc) &&
  /setImgLoaded\(false\);[\s\S]*setSrc\(rotated\)/.test(cropSrc));
check('near-full-photo crop fast-path passthrough survives (no needless re-encode)',
  /cropArea >= fullArea \* 0\.98/.test(cropSrc));
check('display→natural pixel conversion math unchanged',
  /const scaleX = imgSize\.w \/ displaySize\.w;/.test(cropSrc) &&
  /const sx = Math\.round\(crop\.x \* scaleX\);/.test(cropSrc));
check('footer buttons intact: rotate / reset / cancel-retain / use-cropped',
  cropSrc.includes('↺ Rotate 90°') && cropSrc.includes('↺ Full Photo') &&
  cropSrc.includes('✕ बंद करें (फोटो सेव रहेगी)') &&
  cropSrc.includes('✂️ Use Cropped → OCR'));
check('quiet surface + tight-crop tip preserved (05-Sep operator directive)',
  cropSrc.includes('सिर्फ़ पढ़ने वाली टेबल पर crop करें') &&
  !/>\s*✂️ Crop Photo</.test(cropSrc));
check('live selection readout in natural pixels still rendered',
  cropSrc.includes('Selected: ${selPx.w} × ${selPx.h} px'));

console.log('\n── P6: routes + ALL 8 crop entry points verified ──');
check('App routes: all 5 tabs wired (daily / supply / tripping / monthly / settings)',
  appSrc.includes("tab === 'daily'") && appSrc.includes("tab === 'supply'") &&
  appSrc.includes("tab === 'tripping'") && appSrc.includes("tab === 'monthly'") &&
  appSrc.includes("tab === 'settings'"));
check('DailyEntry entry 1+2: native camera AND gallery → startOcrPipeline',
  /await takeSheetPhoto\(source,/.test(dailySrc) &&
  dailySrc.includes('await startOcrPipeline(photo.dataUrl)'));
check('DailyEntry entry 3: WebView file-input fallback → same pipeline',
  dailySrc.includes('await startOcrPipeline(dataUri)') &&
  /cameraRef\.current\?\.click\(\)/.test(dailySrc));
check('DailyEntry entry 4: retained-photo re-crop strip reopens the modal',
  /onClick=\{\(\) => setCropOpen\(true\)\}/.test(dailySrc));
check('DailyEntry modal wired with retention semantics (onCrop + onCancel)',
  /cropOpen && pendingPhoto/.test(dailySrc) &&
  /onCancel=\{\(\) => setCropOpen\(false\)\}/.test(dailySrc));
check('SupplyPosition entry 1+2: remarks native camera AND gallery',
  /await takeSheetPhoto\(source,/.test(supplySrc) &&
  supplySrc.includes('await startRemarksPipeline(photo.dataUrl)'));
check('SupplyPosition entry 3: WebView file-input fallback → same pipeline',
  supplySrc.includes('await startRemarksPipeline(dataUri)') &&
  /remarksCamRef\.current\?\.click\(\)/.test(supplySrc));
check('SupplyPosition entry 4: retained-photo re-crop strip reopens the modal',
  /onClick=\{\(\) => setRemarksCropOpen\(true\)\}/.test(supplySrc));
check('SupplyPosition modal wired with retention semantics',
  /remarksCropOpen && pendingRemarksPhoto/.test(supplySrc) &&
  /onCancel=\{\(\) => setRemarksCropOpen\(false\)\}/.test(supplySrc));
check('both pipelines normalise orientation BEFORE the crop modal (portrait-first)',
  /await normalizeOrientationForOcr\(rawDataUri\)/.test(dailySrc) &&
  /await normalizeOrientationForOcr\(rawDataUri\)/.test(supplySrc) &&
  ocrSrc.includes('export async function normalizeOrientationForOcr'));
// ★ 13-Nov-2026: every OCR photo goes through takeSheetPhoto — in-app HD
// camera at the sensor's max still size, system-camera fallback at 4096 px
// with the EXIF bake kept.
const sheetCamSrc = read('../src/lib/sheetCamera.js');
check('capture flows shoot at max resolution (HD camera, 4096px fallback) + EXIF bake',
  sheetCamSrc.includes('captureHdPhoto') &&
  /source === 'camera' \? CameraSource\.Camera : CameraSource\.Photos/.test(sheetCamSrc) &&
  /width: 4096,/.test(sheetCamSrc) && /correctOrientation: true/.test(sheetCamSrc));

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);

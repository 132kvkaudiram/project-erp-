#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T91 — करंट-डेट डिफ़ॉल्ट + खाली-घंटे ईमानदारी tier
   09-Oct की शाम की घटनाएँ:
   (a) Owner: "अपलोड to ERP में डेट सेलेक्ट करने पर डिफ़ॉल्ट 30-03-2026
       आ रही है जबकि करंट डेट लोड होनी चाहिए" — जड़: 12-घंटे वाला
       scan-snapshot अपनी (ग़लत महीने की) तारीख़ mount पर बैठा देता था।
   (b) 24-घंटे की scan में 6 slots (07-09, 19-21) चुपचाप गायब —
       label "24 घंटे" झूठ बोलता था, ऑटो-upload ने 1008-rows की
       अधूरी फ़ाइल SAP पर भेज दी।
   इलाज:
   1. dateIso का default हमेशा आज (todayIso)
   2. snapshot सिर्फ़ आज का ही restore — बासी/ग़लत-महीना हटा दिया जाता है
   3. emptyScanHours + per-part stats.emptyHours + चेतावनी
   4. Scan-label सच बोलता है: "18/24 घंटे भरे" + खाली घंटों की सूची
   5. Auto-upload सिर्फ़ पूरी scan पर (खाली घंटे = रोक)
   6. गुलाबी banner + one-tap 🔁 "सिर्फ़ ये घंटे दोबारा पढ़ें" (वही फ़ोटो)
   7. शीट की तारीख़ संदिग्ध हो तो PRIMARY बटन "मेरी चुनी तारीख़"
   8. Overlay failsafe (deadline+grace+30s) + चालू-scan के दौरान दूसरी scan रोक
   9. settleDateGate('fix') में keepScanRef — T90 गेट पर scanned-grid मिटने का race
   Run: node scripts/test_t91_today_default.mjs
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

const erpOcr = await import('../src/lib/erpOcr.js');
const upSrc = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/* ────────────────────────────────────────────────────────────
   1. करंट-डेट डिफ़ॉल्ट (owner का मुख्य अनुरोध)
   ──────────────────────────────────────────────────────────── */
console.log('\n1. तारीख़ का डिफ़ॉल्ट = आज:');
check('dateIso की init todayIso() से (पुरानी snapshot की तारीख़ नहीं)', () => {
  assert.ok(upSrc.includes("useState(() => todayIso())"),
    'ErpUpload में useState(() => todayIso()) नहीं मिला');
});
check('snapshot सिर्फ़ आज का ही restore — बासी/ग़लत-महीना हटता है', () => {
  assert.ok(upSrc.includes('snap.date !== todayIso()'),
    'same-day guard (snap.date !== todayIso()) नहीं मिला');
  assert.ok(/removeItem\('erp_last_scan_snap'\)/.test(upSrc),
    'बासी snapshot का removeItem नहीं मिला');
});

/* ────────────────────────────────────────────────────────────
   2. emptyScanHours — lib function
   ──────────────────────────────────────────────────────────── */
console.log('\n2. emptyScanHours (चुने में से खाली):');
check('भरा grid → कोई खाली नहीं', () => {
  const g = { 1: { P1: { v: '1' } }, 2: { P1: { v: '2' } } };
  assert.deepStrictEqual(erpOcr.emptyScanHours([1, 2], g), []);
});
check('6 में से 1 खाली (row गायब) + string-key rows भी पहचाने', () => {
  const g = { 1: { P1: { v: '1' } }, '2': { P1: { v: '2' } }, 4: { P1: { v: '4' } }, 6: { P1: { v: '6' } } };
  assert.deepStrictEqual(erpOcr.emptyScanHours([1, 2, 3, 4, 5, 6], g), [3, 5]);
});
check('खाली row ({} — merge ने हटाया) भी खाली ही है', () => {
  assert.deepStrictEqual(erpOcr.emptyScanHours([7, 8], { 7: {} }), [7, 8]);
});
check('null/खाली inputs → खाली सूची, कोई crash नहीं', () => {
  assert.deepStrictEqual(erpOcr.emptyScanHours(null, null), []);
  assert.deepStrictEqual(erpOcr.emptyScanHours([], { 1: {} }), []);
});

/* ────────────────────────────────────────────────────────────
   3. OCR-side honesty — stats + चेतावनी
   ──────────────────────────────────────────────────────────── */
console.log('\n3. OCR-side ईमानदारी (erpOcr.js):');
check('stats में emptyHours जाता है', () => {
  assert.ok(erpOcrSrc().includes('emptyHours: emptyScanHours(hours, expandCanonicalGrid(canonGrid))'),
    'stats.emptyHours assignment नहीं मिला');
});
check('खाली slots पर चेतावनी बनती है (SAP फ़ाइल में नहीं जाएँगे)', () => {
  const src = erpOcrSrc();
  assert.ok(src.includes('समय-स्लॉट खाली आए'),
    '"समय-स्लॉट खाली आए" चेतावनी नहीं मिली');
  assert.ok(src.includes('emptyScanHours(hours, grid)'),
    'warnings में emptyScanHours check नहीं मिला');
});
function erpOcrSrc() { return readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf8'); }

/* ────────────────────────────────────────────────────────────
   4. UI honesty — label, ऑटो-upload रोक, banner
   ──────────────────────────────────────────────────────────── */
console.log('\n4. UI-side ईमानदारी (ErpUpload.jsx):');
check('label अब "N/M घंटे भरे" (doneHours की जगह filled-count)', () => {
  assert.ok(upSrc.includes('घंटे भरे ('), '"घंटे भरे" label नहीं मिला');
  assert.ok(upSrc.includes('const filledCount = scanHours.length - emptyNow.length'),
    'filledCount computation नहीं मिला');
});
check('ऑटो-upload सिर्फ़ पूरी scan पर — emptyNow.length === 0 guard', () => {
  assert.ok(upSrc.includes('emptyNow.length === 0;'),
    'scanAllOk में emptyNow guard नहीं मिला');
});
check('toast में खाली घंटों की सूची + "SAP फ़ाइल में नहीं जाएँगे" चेतावनी', () => {
  assert.ok(upSrc.includes('खाली रह गए'), 'toast चेतावनी नहीं मिली');
  assert.ok(upSrc.includes('नहीं जाएँगे'), 'SAP-file warning text नहीं मिला');
});
check('गुलाबी banner + one-tap 🔁 दोबारा पढ़ें (वही फ़ोटो lastPhotoRef से)', () => {
  assert.ok(upSrc.includes('rescanEmptySlots'), 'rescanEmptySlots handler नहीं मिला');
  assert.ok(upSrc.includes('lastPhotoRef.current = croppedDataUri'), 'lastPhotoRef save नहीं मिला');
  assert.ok(upSrc.includes('घंटे दोबारा पढ़ें'), '🔁 बटन text नहीं मिला');
});
check('hoursOverride — दोबारा scan सिर्फ़ खाली घंटों पर (closure-race इलाज)', () => {
  assert.ok(upSrc.includes('handleCroppedPhoto = async (croppedDataUri, hoursOverride)'),
    'hoursOverride param नहीं मिला');
  assert.ok(upSrc.includes('const hoursNow = (hoursOverride && hoursOverride.length) ? hoursOverride : hours'),
    'hoursNow गिरावट नहीं मिला');
});

/* ────────────────────────────────────────────────────────────
   5. संदिग्ध शीट-तारीख़ पर primary-button उलटाव
   ──────────────────────────────────────────────────────────── */
console.log('\n5. संदिग्ध शीट-तारीख़ पर बटन-क्रम:');
check('scan-time मोडल: implausible पर "मेरी चुनी तारीख़" primary', () => {
  assert.ok(upSrc.includes('sheetImpl91'), 'sheetImpl91 swap नहीं मिला');
});
check('dateGate: implausible पर "मेरी चुनी से ही बनाएँ" primary', () => {
  assert.ok(upSrc.includes('gateImpl91'), 'gateImpl91 swap नहीं मिला');
});

/* ────────────────────────────────────────────────────────────
   6. Race इलाज + failsafe
   ──────────────────────────────────────────────────────────── */
console.log('\n6. race/failsafe इलाज:');
check('settleDateGate(fix) में keepScanRef — गेट से date-बदलाव पर scan बचा', () => {
  assert.ok(/settleDateGate[\s\S]{0,600}keepScanRef\.current = true;/.test(upSrc),
    'settleDateGate में keepScanRef guard नहीं मिला');
});
check('date-effect के async continuation में keepScanRef दोबारा जाँच (mount race)', () => {
  assert.ok(/await getErpSet\(dateIso\);[\s\S]{0,400}if \(keepScanRef\.current\) \{ keepScanRef\.current = false; return; \}/.test(upSrc),
    'post-await keepScanRef re-check नहीं मिला');
});
check('overlay failsafe — deadline+grace+30s पर overlay उतरता है (★ T93: नेट-योजना की सीमा से)', () => {
  assert.ok(upSrc.includes('netPlan(collectNetInfo()).scanDeadlineMs + ERP_SCAN_GRACE_MS + 30000'),
    'failsafe timer नहीं मिला');
});
check('चालू scan के दौरान दूसरी scan रुकती है (masterOcrCtrlRef guard)', () => {
  assert.ok(/handlePhotoClick[\s\S]{0,300}masterOcrCtrlRef\.current/.test(upSrc),
    'handlePhotoClick में masterOcrCtrlRef guard नहीं मिला');
});

/* ────────────────────────────────────────────────────────────
   7. Version
   ──────────────────────────────────────────────────────────── */
console.log('\n7. Version:');
check('build.gradle: versionCode 51 / versionName 1.3.36', () => {
  assert.ok(gradle.includes('versionCode 51'));
  assert.ok(gradle.includes('versionName "1.3.44"'));
});
check('package.json version 1.3.41', () => {
  assert.strictEqual(pkg.version, '1.3.44');
});

console.log(`\n══ T91: ${passed} ✓ / ${failed} ✗ ══`);
process.exit(failed ? 1 : 0);

// TIER83 — OCR समाधान: parallel parts + Cancel + all-quota early-stop +
// "OCR पूरा होते ही Auto-Upload" chain
// Run: node scripts/test_t83_ocr_upload_chain.mjs
//
// Owner report (06-Oct-2026, 05-Oct scan के screenshots के साथ):
//   (1) OCR 1028 सेकंड (17 मिनट) से खिंचा — overlay पर सिर्फ़ spinner,
//       कोई रद्द करने का रास्ता नहीं।
//   (2) "भाग 1 (01:00–06:00) नहीं पढ़ा गया" — readings grid खाली रह गया।
//   (3) "OCR की समस्या का समाधान होना चाहिए — logsheet का OCR हो और उसके
//       सहित OCR का रिजल्ट भी upload हो।"
//
// Root causes fixed here:
//   (a) भाग SEQUENTIAL थे — हर भाग अपनी 10-मिनट सीमा लेता था (2 भाग =
//       20 मिनट तक अटकन)। अब सारे भाग साथ-साथ — कुल समय लगभग आधा।
//   (b) सारी Gemini keys का quota मरा हो तो बाकी भाग बेकार जलते थे —
//       अब all-quota-dead detect होते ही masterAbort पूरा scan रोकता है।
//   (c) Cancel का कोई रास्ता नहीं था — अब overlay पर ⏹ रद्द करें बटन।
//   (d) OCR → upload कोई सीधी chain नहीं — अब toggle चालू करने पर सारे
//       भाग पढ़े जाते ही app खुद Auto-Upload चला देती है।
//   (e) Modal का "20–90 सेकंड" वादा झूठा था — ईमानदार अपेक्षा अब लिखी है।
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

console.log('T83 — OCR parallel parts + cancel + auto-upload chain');

/* ── 1. erpOcr.js — all-quota-death export ─────────────────── */
console.log('\n1. erpOcr.js — isAllKeysQuotaDeathMsg export');

const erpOcrMod = await import('../src/lib/erpOcr.js');
check('isAllKeysQuotaDeathMsg exported from erpOcr.js', () => {
  assert.strictEqual(typeof erpOcrMod.isAllKeysQuotaDeathMsg, 'function');
});
check('all-keys quota death message detected', () => {
  assert.ok(erpOcrMod.isAllKeysQuotaDeathMsg('सभी Gemini keys का free-tier quota ख़त्म है (429)'));
  assert.ok(erpOcrMod.isAllKeysQuotaDeathMsg('सभी Gemini keys का free-tier quota खत्म है (429)'));
});
check('non-quota errors NOT flagged as all-keys death', () => {
  assert.ok(!erpOcrMod.isAllKeysQuotaDeathMsg('invalid JSON response'));
  assert.ok(!erpOcrMod.isAllKeysQuotaDeathMsg('Gemini 3.8 Flash: समय-सीमा 240s पार — रोका गया'));
  assert.ok(!erpOcrMod.isAllKeysQuotaDeathMsg(''));
  assert.ok(!erpOcrMod.isAllKeysQuotaDeathMsg(null));
});

/* ── 2. ErpUpload.jsx — parallel parts loop ─────────────────── */
console.log('\n2. ErpUpload.jsx — parts साथ-साथ (parallel)');

const up = fs.readFileSync(path.join(root, 'src/components/ErpUpload.jsx'), 'utf8');
check('sequential for-loop over parts गायब', () => {
  assert.ok(!/for \(let p = 0; p < parts\.length; p\+\+\)/.test(up), 'sequential loop मौजूद है अभी भी');
});
check('Promise.all(parts.map( — सारे भाग parallel', () => {
  assert.ok(/await Promise\.all\(parts\.map\(async \(part, p\) =>/.test(up));
});
check('हर भाग को masterCtrl.signal मिलता है (master abort = पूरा scan रुके)', () => {
  assert.ok(/signal: masterCtrl\.signal/.test(up));
});
check('masterCtrl = new AbortController() बनता है', () => {
  assert.ok(/const masterCtrl = new AbortController\(\)/.test(up));
});
check('all-quota-death → masterCtrl.abort() (early stop, बाकी भाग बचाओ)', () => {
  assert.ok(/isAllKeysQuotaDeathMsg\(pmsg\)/.test(up));
  assert.ok(/masterCtrl\.abort\(\)/.test(up));
});
check('fail के समय कारण toast में दिखे — नियम: पहला fail संदेश में कारण', () => {
  // failedParts में कारण जुड़ता है — "(...)" के अंदर pmsg
  assert.ok(/failedParts\.push\(`\$\{partLabel\(part\)\} \(\$\{pmsg\.slice\(0, 220\)\}\)`\)/.test(up));
});

/* ── 3. Cancel बटन ─────────────────────────────────────────── */
console.log('\n3. Cancel बटन — operator का नियंत्रण');

check('cancelOcrScan function परिभाषित', () => {
  assert.ok(/const cancelOcrScan = \(\) => \{/.test(up));
});
check('cancel → masterAbort + साफ़ UI + ईमानदार toast', () => {
  const m = up.match(/const cancelOcrScan = \(\) => \{[\s\S]{0,700}?\};/);
  assert.ok(m, 'function body नहीं मिला');
  assert.ok(/masterOcrCtrlRef\.current\?\.abort\(\)/.test(m[0]));
  assert.ok(/setOcrLoading\(false\)/.test(m[0]));
  assert.ok(/जो भाग पढ़े जा चुके हैं वो grid में सुरक्षित/.test(m[0]));
});
check('modal में ⏹ रद्द करें बटन render होता है', () => {
  assert.ok(/onClick=\{cancelOcrScan\}/.test(up));
  assert.ok(/⏹ रद्द करें/.test(up));
});
check('"App बंद मत करें" वाला धमकी-भरा निर्देश हटा', () => {
  assert.ok(!/App बंद मत करें/.test(up), 'अभी भी मौजूद है');
});

/* ── 4. OCR → Auto-Upload chain ─────────────────────────────── */
console.log('\n4. OCR का रिजल्ट भी upload — auto-upload-after-scan');

check('autoUploadAfterScan state + localStorage persist', () => {
  assert.ok(/erp_auto_upload_after_scan/.test(up));
  assert.ok(/const \[autoUploadAfterScan, setAutoUploadAfterScan\] = useState/.test(up));
});
check('toggle UI — "OCR पूरा होते ही खुद Auto-Upload चलाएँ"', () => {
  assert.ok(/OCR पूरा होते ही खुद Auto-Upload चलाएँ/.test(up));
  assert.ok(/toggleAutoUploadAfterScan/.test(up));
});
check('सब भाग पढ़े + toggle on → autoUploadRef.current({fromScan:true}) call', () => {
  const m = up.match(/if \(scanAllOk && autoUploadAfterScan[\s\S]{0,500}?\}, 800\);\s*\}/);
  assert.ok(m, 'auto-call block नहीं मिला');
  assert.ok(/autoUploadRef\.current && autoUploadRef\.current\(\{ fromScan: true \}\)/.test(m[0]));
  assert.ok(/setTimeout/.test(m[0]));
});
check('fail/खाली घंटे हों तो auto-upload नहीं चलेगा — scanAllOk में !failedParts.length + T91 का emptyNow guard', () => {
  assert.ok(/const scanAllOk = !failedParts\.length && doneHours\.length > 0 && emptyNow\.length === 0;/.test(up));
});
check('autoUploadRef हर render पर ताज़ा (बासी grid कभी नहीं)', () => {
  assert.ok(/useEffect\(\(\) => \{ autoUploadRef\.current = handleAutoUpload; \}\);/.test(up));
});
check('handleAutoUpload(fromScan) — gridRef से filled check (state race से बचना)', () => {
  const m = up.match(/const filledNow = opts\.fromScan[\s\S]{0,300}?stats\.filled;/);
  assert.ok(m, 'fromScan guard नहीं मिला');
  assert.ok(/gridRef\.current/.test(m[0]));
});

/* ── 5. Modal ईमानदारी ─────────────────────────────────────── */
console.log('\n5. Modal की ईमानदार अपेक्षा');

check('"20–90 सेकंड" का झूठा वादा हटा', () => {
  assert.ok(!/20–90 सेकंड/.test(up), 'अभी भी मौजूद है');
});
check('ईमानदार अपेक्षा — "पहला भाग आमतौर पर 1–4 मिनट में"', () => {
  assert.ok(/पहला भाग आमतौर पर 1–4 मिनट में/.test(up));
});
check('slowHint > 150s पर रद्द करने का रास्ता सुझाता है', () => {
  assert.ok(/⏹ रद्द करके बाकी घंटे बाद में scan कर सकते हैं/.test(up));
});

/* ── 6. version pin ────────────────────────────────────────── */
console.log('\n6. version pin');

check('versionCode 51 / versionName 1.3.44 (T95 — AI-जाम tier)', () => {
  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle));
  assert.ok(/versionName "1\.3\.44"/.test(gradle));
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.3.44');
});

/* ── 7. T82 की WebGUI fix अब भी बरकरार ─────────────────────── */
console.log('\n7. T82 WebGUI fix बरकरार');

const wg = fs.readFileSync(path.join(root, 'src/lib/sapWebgui.js'), 'utf8');
check('ignoreUntrustedSSLError: true (T82 cert fix यथावत)', () => {
  assert.ok(/ignoreUntrustedSSLError: true/.test(wg));
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);

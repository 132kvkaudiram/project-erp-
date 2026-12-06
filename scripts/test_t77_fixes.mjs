/* TIER77 — fixes from the T76 verification report */
import fs from 'node:fs';
import * as T from '../src/lib/erpTemplate.js';
const rd = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const ui = rd('../src/components/ErpUpload.jsx'), ocr = rd('../src/lib/erpOcr.js');
const strip = rd('../src/lib/erpStripScan.js'), gradle = rd('../android/app/build.gradle');
ok(/versionCode 51/.test(gradle) && /versionName "1\.3\.44"/.test(gradle), 'Android versionCode 51 / 1.3.29 (T85 — phase-spread + WebGUI-custom-tabs tier)');
for (const k of ['CUR_GOEL', 'CUR_BASGAON']) {
  const r = T.ERP_CANONICAL_READINGS.find(x => x.key === k);
  ok(r && /B फेज/.test(r.hint) && /TRIP/.test(r.hint), k + ' hint: B-phase + word→0 restored');
}
const g = {}; g[9] = {}; g[10] = {};
for (const p of T.ERP_POINTS) { g[9][p.key] = '1'; }
const out = T.buildErpText('2026-09-19', g, { hours: [9, 10] });
ok(out.incompleteHours.some(x => x.time === '10:00:00' && x.rows === 0), 'fully missing hour flagged (rows 0, T79 format)');
ok(!out.incompleteHours.some(x => x.time === '09:00:00'), 'complete hour not flagged');
ok((ui.match(/confirmIncomplete\(built\)/g) || []).length >= 4, 'incompleteHours warning wired at preview/push/auto/webgui');
ok(/dateRef\.current = dateIso/.test(ui) && /scanDate: dateRef\.current/.test(ui) && /!dateAsked/.test(ui), 'stale dateIso fixed + date popup once per photo');
ok(/ok: agg\.ok, vote: agg\.vote/.test(ui), '🏁 stats summed across parts');
/* ★ T90: गेट के बाद ताज़ा dateForFile (ref) इस्तेमाल होता है */
ok(/pickUploadHours\(\)/.test(ui) && /markUploaded\(dateForFile, hrs\)/.test(ui) && /erp_uploaded_/.test(ui), 'double-upload guard');
ok(/stripCache/.test(ocr) && /stripHours: scanHours, stripCache/.test(ui), 'strip-scan once per photo (not per part)');
ok(/row\.V33 = row\.V33_TF1/.test(strip), 'V33 back as strip voter');
console.log(`T77: ${pass} pass, ${fail} fail`);
if (fail) process.exitCode = 1;

// T84 — owner की 24-hour Excel template से ERP structure मिलान
// Run: node scripts/test_t84_excel_template.mjs
//
// Owner request (07-Oct-2026): "24 घंटो की एक्सेल फाइल बनायीं है जिसमें
// readings भर के अपलोड करना है — आप देखें कि अपना अपलोड तो erp में
// reading भरने के सारे कालम इसी तरह बने हुए हैं"
//
// Comparison done (scripts/compare_owner_excel.mjs): 60/61 pass —
// केवल एक structural फ़र्क़ मिला:
//   • Excel में YPH/BPH (P61/P62) हर घंटे जाते हैं; app उन्हें दिन में
//     एक बार 00:00:00 पर भेजती थी (T79 dayStart)
// साथ में दो row-ORDER के फ़र्क़:
//   • TF temps: Excel में Winding पहले, Oil बाद में
//   • CAP BNK: Excel में Voltage, Cur-Y से पहले
// T84 तीनों को ठीक करके app के output को owner की template के
// BYTE-EXACT बनाता है (56 points × 24 hours = 1344 rows)।

import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ERP_POINTS, ERP_HOURLY_POINT_COUNT, ERP_DAY_START_POINTS,
  ERP_POINT_BY_KEY, buildErpText, ERP_HEADER,
} from '../src/lib/erpTemplate.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log('  ✓ ' + m); };
const bad = (m) => { fail++; console.log('  ✗ ' + m); };
const check = (name, fn) => { try { fn(); ok(name); } catch (e) { bad(name + ' — ' + e.message.split('\n')[0]); } };

console.log('T84 — owner 24-hour Excel template से ERP structure मिलान\n');

console.log('1. Points की hourly बनाम dayStart जगह:');
check('सभी 56 points hourly (ERP_HOURLY_POINT_COUNT === 56)', () => {
  assert.strictEqual(ERP_HOURLY_POINT_COUNT, 56);
});
check('ERP_DAY_START_POINTS अब खाली (T79 dayStart retired)', () => {
  assert.strictEqual(ERP_DAY_START_POINTS.length, 0);
});
check('P61/P62 में dayStart flag नहीं बचा', () => {
  assert.ok(!ERP_POINT_BY_KEY.P61.dayStart);
  assert.ok(!ERP_POINT_BY_KEY.P62.dayStart);
});

console.log('\n2. Row-ORDER — owner template के मुताबिक:');
check('P13 के ठीक बाद P61, फिर P62 (तीनों फेज़ साथ)', () => {
  const keys = ERP_POINTS.map(p => p.key);
  assert.strictEqual(keys.indexOf('P61'), keys.indexOf('P13') + 1);
  assert.strictEqual(keys.indexOf('P62'), keys.indexOf('P13') + 2);
});
check('63MVA: Winding (P25) पहले, Oil (P24) बाद में', () => {
  const keys = ERP_POINTS.map(p => p.key);
  assert.ok(keys.indexOf('P25') < keys.indexOf('P24'));
});
check('40MVA: Winding (P27) पहले, Oil (P26) बाद में', () => {
  const keys = ERP_POINTS.map(p => p.key);
  assert.ok(keys.indexOf('P27') < keys.indexOf('P26'));
});
check('CAP BNK: Voltage (P38), Cur-Y (P37) से पहले', () => {
  const keys = ERP_POINTS.map(p => p.key);
  assert.ok(keys.indexOf('P38') < keys.indexOf('P37'));
});

console.log('\n3. पूरे दिन का export:');
check('24 घंटे × 56 points = 1344 rows, हर bucket में 56', () => {
  const grid = {};
  for (let h = 1; h <= 24; h++) {
    grid[h] = {};
    for (const p of ERP_POINTS) grid[h][p.key] = '50';
  }
  const out = buildErpText('2026-10-02', grid, { hours: Array.from({ length: 24 }, (_, i) => i + 1) });
  assert.strictEqual(out.rowCount, 1344);
  const dataRows = out.text.split('\n').filter(l => /^\d{8}\t/.test(l));
  assert.strictEqual(dataRows.length, 1344);
  const buckets = {};
  for (const l of dataRows) { const c = l.split('\t'); buckets[c[6]] = (buckets[c[6]] || 0) + 1; }
  for (const [t, n] of Object.entries(buckets)) assert.strictEqual(n, 56, `bucket ${t} में ${n}`);
});
check('hour-order: 01:00 → 23:00 → 00:00 आख़िर में (owner template जैसा)', () => {
  const grid = { 1: { P01: '1' }, 23: { P01: '2' }, 24: { P01: '3' } };
  const out = buildErpText('2026-10-02', grid, { hours: [1, 23, 24] });
  const times = out.text.split('\n').filter(l => /^\d{8}\t/.test(l)).map(l => l.split('\t')[6]);
  assert.deepStrictEqual(times, ['01:00:00', '23:00:00', '00:00:00']);
});
check('YPH/BPH हर घंटे अपनी value के साथ (T80 spread values ज्यों-के-त्यों)', () => {
  const grid = { 9: { P13: '137', P61: '136', P62: '138' } };
  const out = buildErpText('2026-10-02', grid, { hours: [9] });
  const yph = out.text.split('\n').find(l => l.startsWith('11138116'));
  const bph = out.text.split('\n').find(l => l.startsWith('11138117'));
  assert.ok(yph.includes('136.00') && yph.includes('09:00:00'));
  assert.ok(bph.includes('138.00') && bph.includes('09:00:00'));
});
check('ख़ाली P61/P62 → कोई YPH/BPH row नहीं (anchor-fallback retired)', () => {
  const out = buildErpText('2026-10-02', { 9: { P13: '137' } }, { hours: [9] });
  assert.ok(!out.text.split('\n').some(l => l.startsWith('11138116') || l.startsWith('11138117')));
});

console.log('\n4. Owner template की संरचना से byte-मिलान (in-file snapshot):');
/* owner Excel के 01:00 block का point-order (mp sequence) — 07-Oct निकाला */
const OWNER_H1_ORDER = [
  '51272668','51272666','51272661','51272667',            // GOLA B,R,V,Y
  '51272688','51272686','51272681','51272687',            // BARAHUWA
  '51272701',                                              // TBC V
  '51452538','51452564','51452589',                        // RPH, YPH, BPH
  '51272728','51272726','51272731','51272729','51272727',  // TF1 B,R,F,L,Y
  '51272748','51272746','51272751','51272749','51272747',  // TF2
  '51517101','51517107',                                   // 63MVA WINDING,OIL
  '51517250','51517256',                                   // 40MVA WINDING,OIL
  '51452830',                                              // 33kV BUS PT
  '51272808','51272806','51272807',                        // 10MVA B,R,Y
  '51272848','51272846','51272847',                        // GAJPUR
  '51119353','51119351','51119346','51119352',             // CAP B,R,V,Y
  '51272928','51272926','51272927',                        // GOEL
  '51272948','51272946','51272947',                        // TEHSIL
  '51273008','51273006','51273007',                        // JACK
  '51273028','51273026','51273027',                        // 8MVA
  '51273068','51273066','51273067',                        // UNVAL
  '51273088','51273086','51273087',                        // BASGAON
  '52343784',                                              // SG (आख़िर में)
];
check('app का point-order owner के 01:00 block के order से हूबहू मेल', () => {
  const appOrder = ERP_POINTS.map(p => p.mp);
  assert.strictEqual(appOrder.length, OWNER_H1_ORDER.length);
  for (let i = 0; i < appOrder.length; i++) {
    assert.strictEqual(appOrder[i], OWNER_H1_ORDER[i], `position ${i + 1}: ${appOrder[i]} vs ${OWNER_H1_ORDER[i]}`);
  }
});
check('12-column header byte-exact (owner Excel के columns)', () => {
  const cols = ERP_HEADER.split('\t');
  assert.strictEqual(cols.length, 12);
  assert.deepStrictEqual(cols, [
    'Equipment Number', 'Description of technical object',
    'Installed Functional Location Desc.', 'Measuring Point',
    'Description of Measuring Point',
    'Date of Measurement Format : (MM/DD/YYYY',
    'Time of Measurement: (HH:MM:SS) AM/PM',
    'Measurement Reading', 'Measurement Range Unit',
    'Reading in Text (Eg: Silica Gel Reading)',
    'Remarks ( If any)', 'Reading taken by',
  ]);
});

console.log('\n5. version pin:');
check('versionCode 51 / versionName 1.3.44 (T95)', () => {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle));
  assert.ok(/versionName "1\.3\.44"/.test(gradle));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.3.44');
});

console.log('\n6. T82/T83 की fixes बरकरार:');
check('WebGUI cert-fix अब भी in place (ignoreUntrustedSSLError: true)', () => {
  const sw = readFileSync(join(root, 'src/lib/sapWebgui.js'), 'utf8');
  assert.ok(/ignoreUntrustedSSLError:\s*true/.test(sw));
});
check('parallel parts + Cancel अब भी in place (T83)', () => {
  const erp = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(/Promise\.all\(parts\.map/.test(erp));
  assert.ok(/cancelOcrScan/.test(erp));
});

console.log(`\n══ RESULT: ${pass} passed, ${fail} failed ══`);
process.exit(fail ? 1 : 0);

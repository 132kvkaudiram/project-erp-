#!/usr/bin/env node
/* Owner की नई 24-hour Google-Sheet Excel vs app के erpTemplate.js का
   point-by-point मिलान (07-Oct-2026, T84 analysis)।
   Excel को पहले python से JSON में बदला गया: /tmp/owner_sheet.json */
import { readFileSync } from 'node:fs';
import { ERP_POINTS, ERP_EQUIPMENTS, ERP_HEADER } from '../src/lib/erpTemplate.js';

const excel = JSON.parse(readFileSync('/tmp/owner_sheet.json', 'utf8'));
const exHeaders = excel.headers;          // 12 columns
const exPoints = excel.points;            // {mp: {eq, eqDesc, floc, mpDesc, unit, readers:Set, hours:[], sampleVal}}
const exRows = excel.rowCount;

let pass = 0, fail = 0;
const ok = (m) => { pass++; console.log('  ✓ ' + m); };
const bad = (m) => { fail++; console.log('  ✗ ' + m); };

/* 1. headers */
console.log('1) HEADER मिलान (12 columns):');
const appHeaderCols = ERP_HEADER.split('\t');
if (appHeaderCols.length === exHeaders.length && appHeaderCols.every((c, i) => c === exHeaders[i])) {
  ok(`सभी ${exHeaders.length} columns byte-exact मैच`);
} else {
  appHeaderCols.forEach((c, i) => { if (c !== exHeaders[i]) bad(`col${i + 1}: app="${c}" vs excel="${exHeaders[i]}"`); });
}

/* 2. point set */
console.log('\n2) MEASURING POINTS मिलान:');
const appMPs = new Map(ERP_POINTS.map(p => [String(p.mp), p]));
const exMPs = new Map(Object.entries(exPoints));
const onlyApp = [...appMPs.keys()].filter(m => !exMPs.has(m));
const onlyEx = [...exMPs.keys()].filter(m => !appMPs.has(m));
onlyApp.length === 0 ? ok(`app के सभी ${appMPs.size} points Excel में मौजूद`) : bad(`app-only MPs: ${onlyApp.join(', ')}`);
onlyEx.length === 0 ? ok(`Excel के सभी ${exMPs.size} points app में मौजूद`) : bad(`excel-only MPs: ${onlyEx.join(', ')}`);

/* 3. per-point detail */
console.log('\n3) हर point का detail (eq/desc/floc/mp-desc/unit/reader):');
let readerMismatch = 0;
for (const [mp, ex] of exMPs) {
  const ap = appMPs.get(String(mp));
  if (!ap) continue;
  const eq = ERP_EQUIPMENTS.find(e => e.num === ap.eq);
  if (String(ex.eq) !== ap.eq) bad(`MP ${mp}: eq app=${ap.eq} vs ex=${ex.eq}`);
  else if (ex.eqDesc !== eq.desc) bad(`MP ${mp}: desc app="${eq.desc}" vs ex="${ex.eqDesc}"`);
  else if (ex.floc !== eq.floc) bad(`MP ${mp}: floc app="${eq.floc}" vs ex="${ex.floc}"`);
  else if (ex.mpDesc !== ap.desc) bad(`MP ${mp}: mp-desc app="${ap.desc}" vs ex="${ex.mpDesc}"`);
  else if (ex.unit !== (ap.unit || '')) bad(`MP ${mp}: unit app="${ap.unit}" vs ex="${ex.unit}"`);
  else pass++;
  /* reader: excel में जो reader IDs मिले, app default उनमें से एक होना चाहिए */
  const readers = Object.keys(ex.readers);
  if (!readers.includes(ap.reader)) { readerMismatch++; bad(`MP ${mp} (${ap.desc}): reader app="${ap.reader}" vs excel={${readers.join(',')}}`); }
}
if (pass === exMPs.size) console.log(`  ✓ सभी ${exMPs.size} points का eq/desc/floc/mp-desc/unit मैच`);
readerMismatch === 0 && ok('सभी reader IDs मैच');

/* 4. hourly coverage pattern */
console.log('\n4) HOURLY PATTERN मिलान:');
const hourly = ERP_POINTS.filter(p => !p.dayStart);
const dayStart = ERP_POINTS.filter(p => p.dayStart);
console.log(`  app: ${hourly.length} hourly points + ${dayStart.length} dayStart-only (${dayStart.map(p => p.key).join(',')})`);
const exAll24 = Object.values(exPoints).filter(p => p.hours === 24).length;
console.log(`  excel: ${exAll24} points सभी 24 घंटों पर (कुल ${exMPs.size})`);
if (exAll24 === exMPs.size) {
  dayStart.length > 0
    ? bad(`Excel में P61/P62 (YPH/BPH) भी हर घंटे हैं — app उन्हें सिर्फ़ 00:00:00 पर भेजती है (T79 dayStart)`)
    : ok('hourly pattern मैच');
}

/* 5. row count math */
console.log('\n5) ROW COUNT:');
console.log(`  Excel: ${exRows} data rows = ${exMPs.size} points × 24 घंटे`);
console.log(`  app एक पूरे दिन पर: ${hourly.length} × 24 + ${dayStart.length} × 1 = ${hourly.length * 24 + dayStart.length} rows`);
console.log(`  → फर्क: ${exRows - (hourly.length * 24 + dayStart.length)} rows`);

/* 6. value patterns — excel-side checks */
console.log('\n6) VALUE PATTERNS (Excel में):');
const byEq = {};
for (const [mp, p] of exMPs) (byEq[p.eq] = byEq[p.eq] || []).push(p);
const eq11138115 = byEq['11138115']?.[0], yph = byEq['11138116']?.[0], bph = byEq['11138117']?.[0];
if (eq11138115 && yph && bph) {
  const same = eq11138115.vals.every((v, i) => v === yph.vals[i] && v === bph.vals[i]);
  console.log(`  RPH=YPH=BPH हर घंटे: ${same ? 'हाँ — तीनों EXACT बराबर' : 'नहीं (फर्क है)'}`);
  if (!same) eq11138115.vals.forEach((v, i) => { if (v !== yph.vals[i] || v !== bph.vals[i]) console.log(`    hour ${i}: R=${v} Y=${yph.vals[i]} B=${bph.vals[i]}`); });
}
const sg = byEq['11138152']?.[0];
if (sg) console.log(`  SG values: ${[...new Set(sg.vals)].join(', ')} (${sg.vals.length} rows)`);
const v132s = ['11138112', '11138113', '11138114', '11138115'].map(e => byEq[e]?.find(p => /Volt/i.test(p.mpDesc))).filter(Boolean);
if (v132s.length === 4) {
  const allSame = v132s[0].vals.every((v, i) => v132s.every(p => p.vals[i] === v));
  console.log(`  V132 clones (GOLA/BARAHUWA/TBC/RPH) सब बराबर: ${allSame ? 'हाँ' : 'नहीं'}`);
}

console.log(`\n===== PASS ${pass} / FAIL ${fail} =====`);

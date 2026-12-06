// TIER76 golden test — owner's 19-09 SAP file (manual, correct) vs app.
// Run: node scripts/test_t76_reference.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const T = await import('../src/lib/erpTemplate.js');
const ref = fs.readFileSync(path.join(here, 'fixtures/ref_1909_09-16.txt'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  PASS', m); } else { fail++; console.log('  FAIL', m); } };

const parsed = T.parseErpText(ref);
const hours = Object.keys(parsed.grid).map(Number).filter(Number.isFinite);
const out = T.buildErpText('2026-09-19', parsed.grid, { hours });
const text = out.text;

// 1. CRLF like the owner file
ok(text.includes('\r\n') && !/[^\r]\n/.test(text) && text.endsWith('\r\n'), 'output uses CRLF everywhere');

/* ★ T79: नया format (12-col, 2-decimals) — comparison अब VALUE-based,
   (mp, hour-slot) key पर — पुरानी stamp strings अलग हैं, values नहीं */
const slotOf = (t) => { const p = T.parseErpText('x'); return null; };
const gridOf = (txt) => {
  const g = T.parseErpText(txt).grid;
  const m = new Map();
  for (const [h, row] of Object.entries(g)) {
    for (const [pk, v] of Object.entries(row)) {
      const pt = T.ERP_POINT_BY_KEY[pk];
      if (pt && v !== '') m.set(pt.mp + '|' + h, String(Number(v)));
    }
  }
  return m;
};
const R = gridOf(ref), A = gridOf(text);
let same = 0, diff = [];
for (const [k, v] of R) { if (A.get(k) === v) same++; else if (diff.length < 3) diff.push(k + ' ref=' + v + ' app=' + A.get(k)); }
ok(diff.length === 0, `readings equal ${same}/${R.size}` + (diff.length ? ' e.g. ' + diff.join('; ') : ''));

/* ★ T79: Load-MW truncation RETIRED — नए format में reading हमेशा
   2 decimals ("13.10") — owner की नई sheet के लिए */
const g2 = JSON.parse(JSON.stringify(parsed.grid));
g2[9].P17 = '13.1'; g2[9].P22 = '6.9';
const t2 = T.buildErpText('2026-09-19', g2, { hours }).text;
const m2rows = t2.split(/\r?\n/).filter(l => l.startsWith('11138124\t') || l.startsWith('11138125\t'));
const loadRow = m2rows.find(l => l.split('\t')[3] === '51272729');
const loadRow2 = m2rows.find(l => l.split('\t')[3] === '51272749');
ok(loadRow && loadRow.split('\t')[7] === '13.10' && loadRow2 && loadRow2.split('\t')[7] === '6.90', 'T79: Load 13.1→13.10, 6.9→6.90 (2-decimals)');

// 4. 60-rows-per-hour check catches the owner file's own slip (12PM 59, 1PM 61)
const refPer = {};
for (const l of ref.split(/\r?\n/)) { const c = l.split('\t'); if (c.length >= 8 && /^\d+$/.test(c[3])) refPer[c[6]] = (refPer[c[6]] || 0) + 1; }
ok(refPer['12.00.00 PM'] === 59 && refPer['1.00.00 PM'] === 61, 'owner file itself has 59 @12PM / 61 @1PM (human slip)');
/* ★ T79: legacy 60-point file के हर घंटे में अब 53 rows बनती हैं
   (7 हटाए points) — expected 54 → सब flag। नई sheet पर: 54/54 ✓ */
/* ★ T84: expected अब 56 — legacy file के 53 rows फिर भी flag होते हैं */
const legacy = out.incompleteHours.filter(x => x.rows === 53 && x.expected === 56).length;
ok(legacy >= 8, `legacy 60-point ref: हर घंटा 53/56 rows flagged (${legacy} hours)`);
const g4 = {}; g4[12] = {};
for (const p of T.ERP_HOURLY_POINTS) g4[12][p.key] = '50';
ok(T.buildErpText('2026-09-19', g4, { hours: [12] }).incompleteHours.length === 0, 'T84: पूरा 56-point घंटा — कोई flag नहीं');

// 5. prompt column map
const { buildErpPrompt, resolveTempTrio } = await import('../src/lib/erpOcr.js');
const pr = buildErpPrompt([9, 10]);
const i = (s) => pr.indexOf(s);
ok(i('BARHUA') > 0 && i('BARHUA') < i('B03 132kV GOLA'), 'Barhua before Gola');
ok(/GRAMIN feeder[^\n]*CUR_BASGAON/.test(pr), 'Gramin column → CUR_BASGAON');
ok(/Current B \u2192 CUR_TF1 \| OIL TEMP \u2192 OIL_TF1/.test(pr), 'oil temp after the currents');
ok(/TAP \(skip\) \| WINDING TEMP \u2192 WIND_TF1/.test(pr), 'winding right after TAP');
ok(i('ROW-SLOPE RULE') > 0, 'tilt / row-slope rule present');

// 6. trio resolution keeps the photo values (wind 47, V 34, oil 50)
const cg = { 9: { WIND_TF1: { v: '47' }, V33_TF1: { v: '34' }, OIL_TF1: { v: '50' }, CUR_TF1: { v: '64' }, V33: { v: '34' },
                  WIND_TF2: { v: '47' }, V33_TF2: { v: '34' }, OIL_TF2: { v: '52' }, CUR_TF2: { v: '32' } } };
resolveTempTrio(cg);
ok(cg[9].OIL_TF1.v === '50' && cg[9].WIND_TF1.v === '47' && cg[9].OIL_TF2.v === '52' && cg[9].WIND_TF2.v === '47', 'trio: oil/winding unchanged');

console.log(`\nT76 reference: ${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);

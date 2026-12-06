#!/usr/bin/env node
/* T84 verification: owner की 24-hour Excel (2026-10-02) के values से
   app का buildErpText चलाकर — Excel-as-txt से पूरा structure मिलान।
   Excel पहले python से /tmp/owner_grid.json में बदला गया। */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ERP_POINTS, ERP_POINT_BY_KEY, buildErpText, ERP_HEADER } from '../src/lib/erpTemplate.js';

const root = new URL('..', import.meta.url).pathname;
const ex = JSON.parse(readFileSync('/tmp/owner_grid.json', 'utf8'));

/* mp → excel values per hour-key; hour key: '01:00:00' → slot */
const byMp = {};
for (const row of ex.rows) {
  const tm = String(row.time);
  const slot = tm === '00:00:00' ? 24 : Number(tm.slice(0, 2));
  (byMp[row.mp] = byMp[row.mp] || {})[slot] = { v: String(row.reading), reader: String(row.reader || '') };
}

/* fill app grid from Excel values */
const grid = {};
const readers = {};
for (const p of ERP_POINTS) {
  const cells = byMp[p.mp];
  if (!cells) { console.log(`⚠ MP ${p.mp} (${p.key}) Excel में नहीं`); continue; }
  for (const [slot, c] of Object.entries(cells)) {
    (grid[slot] = grid[slot] || {})[p.key] = c.v;
    if (c.reader && c.reader !== p.reader) (readers[p.key] = readers[p.key] || new Set()).add(c.reader);
  }
}
const hours = Object.keys(grid).map(Number).sort((a, b) => a - b);
console.log('grid hours:', hours.length, '(expect 24)');

/* reader overrides: excel में जो reader लिखा है वही भेजना — हर point का
   सबसे common excel-reader लेते हैं (SAP किसी भी valid reader को मानता है) */
const readerOverride = {};
for (const [pk, set] of Object.entries(readers)) readerOverride[pk] = [...set][0];

const out = buildErpText('2026-10-02', grid, { hours, readers: readerOverride });
/* ★ buildErpText CRLF देता है — तुलना के लिए \r हटाते हैं */
const appLines = out.text.split('\n').map(l => l.replace(/\r$/, '')).filter(l => l.trim());

/* Excel-as-txt: वही 12-column layout, DD/MM/YYYY date */
const dateTxt = '02/10/2026';
const exLines = [ERP_HEADER];
const mpToKey = Object.fromEntries(ERP_POINTS.map(p => [String(p.mp), p]));
for (const row of ex.rows) {
  const p = mpToKey[String(row.mp)];
  if (!p) continue;
  exLines.push([row.eq, row.eqDesc, row.floc, row.mp, row.mpDesc, dateTxt, String(row.time),
    String(row.reading), row.unit || '', '', '', String(row.reader || '')].join('\t'));
}

/* compare: app data rows vs excel data rows (header skip) */
const appData = appLines.slice(1);
const exData = exLines.slice(1);
console.log(`app rows: ${appData.length} | excel rows: ${exData.length}`);

let exact = 0, diffs = [], limit = 0;
const n = Math.min(appData.length, exData.length);
for (let i = 0; i < n; i++) {
  if (appData[i] === exData[i]) { exact++; continue; }
  if (limit++ < 5) {
    const a = appData[i].split('\t'), e = exData[i].split('\t');
    const cols = [];
    for (let c = 0; c < 12; c++) if (a[c] !== e[c]) cols.push(`col${c + 1}: app="${a[c]}" ex="${e[c]}"`);
    diffs.push(`row${i + 1}: ${cols.join(' | ')}`);
  }
}
console.log(`byte-exact rows: ${exact}/${n} (${(100 * exact / n).toFixed(1)}%)`);
for (const d of diffs) console.log('  ' + d);

/* structure-only compare (values छोड़कर सिर्फ़ layout): col 1-7,9-12 */
let structOk = 0, structBad = 0;
for (let i = 0; i < n; i++) {
  const a = appData[i].split('\t'), e = exData[i].split('\t');
  let ok = true;
  for (const c of [0, 1, 2, 3, 4, 5, 6, 8, 9, 10, 11]) if (a[c] !== e[c]) ok = false;
  ok ? structOk++ : structBad++;
}
console.log(`structure-identical rows (बिना value): ${structOk}/${n}${structBad ? ` — ${structBad} अलग` : ' ✓'}`);

writeFileSync('/tmp/t84_app_output.txt', out.text.replace(/\r/g, ''));
writeFileSync('/tmp/t84_excel_as_txt.txt', exLines.join('\n'));
console.log('\n(फ़ाइलें /tmp/t84_app_output.txt + /tmp/t84_excel_as_txt.txt — diff के लिए)');

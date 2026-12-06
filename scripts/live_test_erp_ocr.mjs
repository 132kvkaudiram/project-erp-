// LIVE ERP-OCR PROBE — run the real ocrErpLogSheet race over the
// owner's actual log-sheet photo and score it against the readings
// in the owner's own SAP upload file (the Excel-filled .txt).
//
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/live_test_erp_ocr.mjs
import { readFileSync } from 'node:fs';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const { parseErpText, ERP_POINTS, ERP_POINT_BY_KEY, erpFilename, buildErpText } = await import('../src/lib/erpTemplate.js');
const { ocrErpLogSheet } = await import('../src/lib/erpOcr.js');

const PHOTO = '/home/z/my-project/scripts/erp_photo_1600.jpg';
const OWNER = '/home/z/my-project/project/erp-logsheets/Log sheet, excel and text file to upload at ERP portal/LOGSHEET KAURIRAM 09 TO 16 HURS.txt';

const base64 = readFileSync(PHOTO).toString('base64');
console.log('[live] photo:', PHOTO, Math.round(base64.length / 1024), 'KB base64');

const owner = parseErpText(readFileSync(OWNER, 'utf8'));
console.log('[live] owner ground truth:', owner.date, 'hours', owner.hours.join(','));

console.log('[live] starting dual-reader OCR race… (30-90s)');
const t0 = Date.now();
const result = await ocrErpLogSheet(base64, { hours: owner.hours });
console.log(`[live] race finished in ${Math.round((Date.now() - t0) / 1000)}s`);
console.log('[live] stats:', JSON.stringify(result.__stats, null, 1));

/* ── score vs owner's values ── */
let exact = 0, close = 0, wrong = 0, extra = 0, missed = 0;
const wrongList = [];
for (const h of owner.hours) {
  const truth = owner.grid[h] || {};
  const mine = result.grid[h] || {};
  for (const p of ERP_POINTS) {
    const tv = truth[p.key]; // string | undefined
    const mv = mine[p.key] && mine[p.key].v !== '' ? String(mine[p.key].v) : null;
    if (tv === undefined || tv === '' || tv === null) {
      if (mv !== null) { extra++; if (extra <= 5) console.log(`  extra  ${p.key} @${h}: OCR=${mv} (owner blank)`); }
      continue;
    }
    if (mv === null) { missed++; continue; }
    if (Number(mv) === Number(tv)) { exact++; }
    else if (Math.abs(Number(mv) - Number(tv)) <= 1) { close++; }
    else {
      wrong++;
      if (wrong <= 25) wrongList.push(`${p.key} @${h}: owner=${tv} ocr=${mv} [${mine[p.key].s}]`);
    }
  }
}
console.log('\n══ SCORE vs owner SAP file ══');
console.log(`  exact:    ${exact}`);
console.log(`  close±1:  ${close}`);
console.log(`  wrong:    ${wrong}`);
console.log(`  missed:   ${missed}`);
console.log(`  extra:    ${extra}`);
if (wrongList.length) console.log('\n  wrong samples:\n   ' + wrongList.join('\n   '));

/* sanity: build the file from OCR values to prove end-to-end */
const valuesOnly = {};
for (const [h, row] of Object.entries(result.grid)) {
  valuesOnly[h] = {};
  for (const [k, cell] of Object.entries(row)) {
    if (cell && cell.v !== '' && cell.v !== null && cell.v !== undefined) valuesOnly[h][k] = cell.v;
  }
}
const built = buildErpText('2026-09-19', valuesOnly, { hours: owner.hours });
console.log(`\n[live] end-to-end build from OCR: ${built.rowCount} rows, ${built.hourCount} hours — file would be "${erpFilename('2026-09-19', owner.hours)}"`);
console.log('[live] DONE');
process.exit(0);

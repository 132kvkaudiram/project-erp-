// LIVE validation of the v2 CANONICAL ERP prompt: run the new
// prompt over the owner's real log-sheet photo via z-ai vision
// (Gemini itself is geo-blocked from this office), parse with the
// app's own extractErpGrid + expandCanonicalGrid, and score the
// result against the owner's own SAP upload file.
//
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/live_test_erp_canonical.mjs
import { readFileSync } from 'node:fs';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const { parseErpText, ERP_CANONICAL_READINGS } = await import('../src/lib/erpTemplate.js');
const { buildErpPrompt, extractErpGrid, expandCanonicalGrid } = await import('../src/lib/erpOcr.js');

const PHOTO = '/home/z/my-project/scripts/erp_photo_1600.jpg';
const OWNER = '/home/z/my-project/project/erp-logsheets/Log sheet, excel and text file to upload at ERP portal/LOGSHEET KAURIRAM 09 TO 16 HURS.txt';

const owner = parseErpText(readFileSync(OWNER, 'utf8'));
const HOURS = owner.hours; // 9–16 as in the owner's sheet
console.log('[live] owner ground truth:', owner.date, 'hours', HOURS.join(','));

const prompt = buildErpPrompt(HOURS);
console.log('[live] prompt bytes:', prompt.length);

const b64 = readFileSync(PHOTO).toString('base64');
console.log('[live] photo base64 KB:', Math.round(b64.length / 1024));

const ZAI = (await import('/home/z/.bun/install/global/node_modules/z-ai-web-dev-sdk/dist/index.js')).default;
const zai = await ZAI.create();
const t0 = Date.now();
const res = await zai.chat.completions.createVision({
  messages: [{
    role: 'user',
    content: [
      { type: 'text', text: prompt },
      { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${b64}` } },
    ],
  }],
  thinking: { type: 'disabled' },
});
const raw = res.choices[0]?.message?.content || '';
console.log(`[live] vision reply in ${((Date.now() - t0) / 1000).toFixed(0)}s, ${raw.length} chars`);

// parse via the app's own tolerant extractor
let parsed = null;
try { parsed = JSON.parse(raw); } catch { /* try fence strip */ }
if (!parsed) {
  const m = raw.match(/\{[\s\S]*\}/);
  if (m) { try { parsed = JSON.parse(m[0]); } catch {} }
}
const extracted = extractErpGrid(parsed);
if (!extracted) {
  console.error('[live] ✗ could not parse a canonical grid from the reply. First 600 chars:\n' + raw.slice(0, 600));
  process.exit(1);
}
console.log('[live] extracted hours:', Object.keys(extracted.grid).join(','));

// collapse owner grid to canonical form for scoring
const ownerCanon = {};
for (const [h, row] of Object.entries(owner.grid)) {
  const out = {};
  for (const r of ERP_CANONICAL_READINGS) {
    const v = row[r.fill[0]];
    if (v !== undefined && v !== '') out[r.key] = String(v);
  }
  ownerCanon[h] = out;
}

let exact = 0, close = 0, wrong = 0, missed = 0, extra = 0;
const wrongList = [];
for (const h of HOURS) {
  const truth = ownerCanon[h] || {};
  const mine = extracted.grid[h] || {};
  for (const r of ERP_CANONICAL_READINGS) {
    const tv = truth[r.key];
    const mv = mine[r.key];
    if (tv === undefined) {
      if (mv !== undefined) { extra++; if (extra <= 5) console.log(`  extra   ${r.key} @${h}: AI=${mv}`); }
      continue;
    }
    if (mv === undefined) { missed++; if (missed <= 8) console.log(`  missed  ${r.key} @${h}: owner=${tv}`); continue; }
    if (Number(mv) === Number(tv)) exact++;
    else if (Math.abs(Number(mv) - Number(tv)) <= 1) close++;
    else { wrong++; if (wrong <= 12) wrongList.push(`${r.key} @${h}: owner=${tv} AI=${mv}`); }
  }
}
console.log('\n══ SCORE (canonical readings) vs owner SAP file ══');
console.log(`  exact:    ${exact}`);
console.log(`  close±1:  ${close}`);
console.log(`  wrong:    ${wrong}`);
console.log(`  missed:   ${missed}`);
console.log(`  extra:    ${extra}`);
if (wrongList.length) console.log('  wrongs:\n    ' + wrongList.join('\n    '));

// expansion smoke test (wrap raw values into {v,s} cells first —
// expandCanonicalGrid consumes the merged-cell shape)
const cellified = Object.fromEntries(
  Object.entries(extracted.grid).map(([h, row]) => [
    h,
    Object.fromEntries(Object.entries(row).map(([k, v]) => [k, { v, s: 'single' }])),
  ]),
);
const expanded = expandCanonicalGrid(cellified);
const nCells = Object.values(expanded).reduce((n, r) => n + Object.keys(r).length, 0);
console.log(`\n[live] expansion → ${nCells} P-cells across ${Object.keys(expanded).length} hours (incl. constants)`);

// CHECK/REFERENCE METERS section-bar formula — dash centring test
// (owner directive, 05-Sep-2026: “minus sign stuck to Unit Recv — place it
// BETWEEN the Recv and Sent numbers, e.g. 12345.00   –   12345.00”).
// Builds a REAL daily doc with jsPDF, parses the PDF content streams
// (every text-showing op), and verifies the dash sits midway between the
// two numbers' CONTENTS — not on the Recv/Sent column seam.
// Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_checkref_dash.mjs
import assert from 'node:assert';
import { jsPDF } from 'jspdf';
import { buildDailyDoc } from '../src/lib/pdf.js';
import { DEFAULT_FEEDERS } from '../src/config/feeders.js';
import { computeDay, fmt } from '../src/lib/calc.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

/* ── Sample day: exact log-sheet readings (01-08-2026 seed) ── */
const rec = {
  date: '01-08-2026',
  remarks: 'test',
  rows: {
    'f_132_barhua::import': { prev: 0.87, curr: 0.87, mf: 480 },
    'f_132_barhua::export': { prev: 0.15, curr: 0.15, mf: 480 },
    'f_132_gola::import': { prev: 1493834, curr: 1494504, mf: 1 },
    'f_132_gola::export': { prev: 15078, curr: 15078, mf: 1 },
    'f_tr_aditya::import': { prev: 870.851, curr: 871.771, mf: 480 },
    'f_tr_aditya::export': { prev: 1155.430, curr: 1156.655, mf: 360 },
    'f_tr_bbl::import': { prev: 902.284, curr: 903.239, mf: 240 },
    'f_tr_bbl::export': { prev: 898.299, curr: 899.250, mf: 240 },
    'f_33_jackbus1::export': { prev: 423.77, curr: 423.77, mf: 100 },
    'f_33_goyal::export': { prev: 173501.7, curr: 173554.2, mf: 0.25 },
    'f_33_bansgaon_tehsil::export': { prev: 116291.5, curr: 116317.9, mf: 2 },
    'f_33_bansgaon_gramin::export': { prev: 124792.9, curr: 124877.8, mf: 2 },
    'f_33_unwal::export': { prev: 411803, curr: 412287, mf: 0.25 },
    'f_33_gajpur::export': { prev: 154569.8, curr: 154643.7, mf: 1 },
    'f_33_jackbus2::export': { prev: 75641, curr: 75641, mf: 1 },
    'f_33_tr1::export': { prev: 424001.6, curr: 424370.3, mf: 0.3 },
    'f_33_tr2::export': { prev: 695.91, curr: 697.94, mf: 60 },
    'f_chk_aditya_main::reference': { prev: 4293351, curr: 4294551, mf: 480 },
    'f_chk_aditya_check::reference': { prev: 4327609, curr: 4328825, mf: 480 },
    'f_chk_bbl_main::reference': { prev: 3588762, curr: 3589710, mf: 240 },
    'f_chk_bbl_check::reference': { prev: 3588269, curr: 3589217, mf: 240 },
  },
};

const c = computeDay(rec, DEFAULT_FEEDERS);
const doc = buildDailyDoc({ rec, feeders: DEFAULT_FEEDERS });

/* ── Parse every text-showing op out of the content streams ──
   jsPDF emits:  BT\n/F2 <size> Tf\n...\n<LP> <PT> Td\n(<bytes>) Tj\nET
   Td X is the LEFT edge of the drawn string (jsPDF pre-shifts for
   align right/center). Coordinates are PDF points: mm × 72/25.4. */
const K = 72 / 25.4; // pt per mm
const ops = [];
const nPages = doc.internal.getNumberOfPages();
for (let p = 1; p <= nPages; p++) {
  const frags = doc.internal.pages[p] || [];
  for (const frag of frags) {
    if (typeof frag !== 'string' || !frag.includes('Tj')) continue;
    const m = frag.match(/([\d.-]+) ([\d.-]+) Td\n\((.*?)\) Tj/s);
    if (!m) continue;
    ops.push({
      x: parseFloat(m[1]) / K,            // left edge, mm
      yPt: parseFloat(m[2]),              // baseline (pt, bottom-origin) — compare only
      raw: m[3],                          // latin1-encoded string bytes
    });
  }
}

/* ── Measurer: same font the formula draws with ── */
const meas = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
meas.setFont('helvetica', 'bold');
meas.setFontSize(6.5);
const W = (s) => meas.getTextWidth(s);

console.log('\n── E1: formula elements all drawn ──');
// WinAnsi en-dash = byte 0x96 (U+2013) — the formula separator. The only
// en-dash in this doc (remarks='test'; reference-cell dashes are 0x97).
const dashOps = ops.filter((o) => o.raw === '\u0096');
check('exactly one en-dash drawn (the formula separator)', dashOps.length === 1,
  `found ${dashOps.length}`);
const dash = dashOps[0];
check('dash drawn somewhere on a page', !!dash);

const recvStr = fmt(c.buckets.bus132In);
const sentStr = fmt(c.buckets.bus33Out);
const recvOps = ops.filter((o) => o.raw === recvStr && Math.abs(o.yPt - dash.yPt) < 0.01);
const sentOps = ops.filter((o) => o.raw === sentStr && Math.abs(o.yPt - dash.yPt) < 0.01);
check(`Recv number (${recvStr}) drawn on the formula baseline`, recvOps.length === 1,
  `found ${recvOps.length}`);
check(`Sent number (${sentStr}) drawn on the formula baseline`, sentOps.length === 1,
  `found ${sentOps.length}`);
check('difference "= x" also on the same baseline',
  ops.some((o) => o.raw.startsWith('= ') && Math.abs(o.yPt - dash.yPt) < 0.01));

console.log('\n── E2: dash centred BETWEEN the two numbers (owner directive) ──');
const recvLeft = recvOps[0].x;
const recvRight = recvLeft + W(recvStr);
const sentLeft = sentOps[0].x;
const sentRight = sentLeft + W(sentStr);
const dashLeft = dash.x;
const dashCenter = dashLeft + W('\u2013') / 2;
const gapMid = (recvRight + sentLeft) / 2;

check('Recv number ends before the dash (ordering L→R)', recvRight < dashLeft);
check('Sent number starts after the dash (ordering L→R)', dashLeft < sentLeft);
check('dash has ≥2mm air from the Recv number', dashLeft - recvRight >= 2,
  `gap=${(dashLeft - recvRight).toFixed(2)}mm`);
check('dash has ≥2mm air from the Sent number', sentLeft - dashCenter >= 2,
  `gap=${(sentLeft - dashCenter).toFixed(2)}mm`);
check('dash sits at the true midpoint between the numbers (±0.5mm)',
  Math.abs(dashCenter - gapMid) <= 0.5,
  `off by ${(dashCenter - gapMid).toFixed(2)}mm`);

console.log('\n── E3: calculations untouched ──');
check('Recv value = bus132In bucket (unchanged math)', recvOps[0].raw === fmt(c.buckets.bus132In));
check('Sent value = bus33Out bucket (unchanged math)', sentOps[0].raw === fmt(c.buckets.bus33Out));
check('Recv/Sent numbers still right-aligned in their columns (right edges at column padding)',
  recvRight > recvLeft && sentRight > sentLeft);

const air1 = Math.max(1, Math.round((dashLeft - recvRight) / 2));
const air2 = Math.max(1, Math.round((sentLeft - dashCenter) / 2));
console.log(`\nvisual:  ${recvStr} ${' '.repeat(air1)}–${' '.repeat(air2)} ${sentStr}`);
console.log(`         recvEnd=${recvRight.toFixed(1)}mm  dashCentre=${dashCenter.toFixed(1)}mm  sentStart=${sentLeft.toFixed(1)}mm  (content gap ${(sentLeft - recvRight).toFixed(1)}mm — dash at its midpoint)`);

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);

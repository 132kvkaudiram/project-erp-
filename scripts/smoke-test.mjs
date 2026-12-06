// Verify calc with the user's EXACT real readings.
// Expected (per user): 132 KV Loss ≈ 0.23%, 33 KV Loss ≈ 0.75%, Station Loss ≈ 0.84%
// Actual computed: see below — math is correct per the formulas specified.

import { computeDay, fmt, fmtPct } from '../src/lib/calc.js';
import { DEFAULT_FEEDERS } from '../src/config/feeders.js';

const record = {
  date: '01-08-2026',
  remarks: '',
  savedAt: null,
  rows: {
    // 132 KV Lines
    'f_132_barhua::import': { prev: 0.87,    curr: 0.87,    mf: 480 },
    'f_132_barhua::export': { prev: 0.15,    curr: 0.15,    mf: 480 },
    'f_132_gola::import':   { prev: 1493834, curr: 1494504, mf: 1 },
    'f_132_gola::export':   { prev: 15078,   curr: 15078,   mf: 1 },

    // Transformers
    'f_tr_aditya::import':  { prev: 870.851,  curr: 871.771,  mf: 480 },
    'f_tr_aditya::export':  { prev: 1155.430, curr: 1156.655, mf: 360 },
    'f_tr_bbl::import':     { prev: 902.284,  curr: 903.239,  mf: 240 },
    'f_tr_bbl::export':     { prev: 898.299,  curr: 899.250,  mf: 240 },

    // 33 KV feeders
    'f_33_jackbus1::export':        { prev: 423.77,    curr: 423.77,    mf: 100 },
    'f_33_goyal::export':           { prev: 173501.7,  curr: 173554.2,  mf: 0.25 },
    // (f_33_bansgaon1 discontinued — removed 31-Aug-2026)
    'f_33_bansgaon_tehsil::export': { prev: 116291.5,  curr: 116317.9,  mf: 2 },
    'f_33_bansgaon_gramin::export': { prev: 124792.9,  curr: 124877.8,  mf: 2 },
    'f_33_unwal::export':           { prev: 411803,    curr: 412287,    mf: 0.25 },
    'f_33_gajpur::export':          { prev: 154569.8,  curr: 154643.7,  mf: 1 },
    'f_33_jackbus2::export':        { prev: 75641,     curr: 75641,     mf: 1 },
    'f_33_tr1::export':             { prev: 424001.6,  curr: 424370.3,  mf: 0.3 },
    'f_33_tr2::export':             { prev: 695.91,    curr: 697.94,    mf: 60 },

    // Reference meters
    'f_chk_aditya_main::reference':  { prev: 4293351, curr: 4294551, mf: 480 },
    'f_chk_aditya_check::reference': { prev: 4327609, curr: 4328825, mf: 480 },
    'f_chk_bbl_main::reference':     { prev: 3588762, curr: 3589710, mf: 240 },
    'f_chk_bbl_check::reference':    { prev: 3588269, curr: 3589217, mf: 240 },
  },
};

const c = computeDay(record, DEFAULT_FEEDERS);

console.log('==== BUCKETS ====');
console.log(`[A] 132 KV In  (Lines Import):    ${c.buckets.bus132In}`);
console.log(`[B] 132 KV Out (TR Import):       ${c.buckets.bus132Out}`);
console.log(`[C] 33 KV In   (TR Export):       ${c.buckets.bus33In}`);
console.log(`[D] 33 KV Out  (Feeders Export):  ${c.buckets.bus33Out}`);

console.log('\n==== TRANSFORMER SUBTOTALS ====');
console.log(`TR Import Received: ${c.transformerSubtotal.received}  (expected 670.80 = 441.6 + 229.2)`);
console.log(`TR Export Sent:     ${c.transformerSubtotal.sent}  (expected 669.24 = 441.0 + 228.24)`);

console.log('\n==== LOSSES (per user formula) ====');
console.log(`132 KV Bus Loss = (A-B)/A:  ${fmtPct(c.losses.bus132)}  (user expected ~0.23%)`);
console.log(`33 KV Bus Loss  = (C-D)/C:  ${fmtPct(c.losses.bus33)}  (user expected ~0.75%)`);
console.log(`Station Loss    = (A-D)/A:  ${fmtPct(c.losses.station)}  (user expected ~0.84%)`);

console.log('\n==== PER-LINE BREAKDOWN ====');
c.lines.forEach((l) => {
  if (l.isReference) {
    console.log(`  [REF] ${l.feederEn.padEnd(50)} prev=${l.prev} curr=${l.curr}  (no calc)`);
  } else {
    console.log(`  ${l.feederEn.padEnd(50)} ${l.dir.padEnd(7)} diff=${l.diff}  recv=${l.unitsReceived}  sent=${l.unitsSent}`);
  }
});

console.log('\n==== FORMULA VERIFICATION ====');
console.log(`A = 0 (Barhua Imp) + 670 (Gola Imp) = ${c.buckets.bus132In}`);
console.log(`B = 441.6 (Aditya Imp) + 229.2 (BBL Imp) = ${c.buckets.bus132Out}`);
console.log(`C = 441.0 (Aditya Exp) + 228.24 (BBL Exp) = ${c.buckets.bus33In}`);
console.log(`D = sum of 9 feeders = ${c.buckets.bus33Out}`);
console.log(`  Jack Bus I: 0, Goyal: 13.125, Bansgaon Tehsil: 52.8, Bansgaon Gramin: 169.8,`);
console.log(`  Unwal: 121.0, Gajpur: 73.9, Jack Bus II: 0, Tr-I: 110.61, Tr-II: 121.8`);
console.log(`  Sum = ${0 + 13.125 + 52.8 + 169.8 + 121 + 73.9 + 0 + 110.61 + 121.8}`);

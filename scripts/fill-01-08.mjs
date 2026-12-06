// One-off: fill the 01-08-2026 day record with the user's EXACT readings
// and upsert it into Supabase (energy_days, station_id + log_date conflict).
// Run: node scripts/fill-01-08.mjs

import { supabase, DAYS_TABLE, STATION_ID } from '../src/lib/supabase.js';

const DATE = '01-08-2026';

const ROWS = {
  // ---------- 132 KV INCOMING LINES ----------
  'f_132_barhua::import':  { prev: 0.87,    curr: 0.87,    mf: 480 },
  'f_132_barhua::export':  { prev: 0.15,    curr: 0.15,    mf: 480 },
  'f_132_gola::import':    { prev: 1493834, curr: 1494504, mf: 1 },
  'f_132_gola::export':    { prev: 15078,   curr: 15078,   mf: 1 },

  // ---------- 132/33 KV POWER TRANSFORMERS ----------
  'f_tr_aditya::import':   { prev: 870.851,  curr: 871.771,  mf: 480 },
  'f_tr_aditya::export':   { prev: 1155.430, curr: 1156.655, mf: 360 },
  'f_tr_bbl::import':      { prev: 902.284,  curr: 903.239,  mf: 240 },
  'f_tr_bbl::export':      { prev: 898.299,  curr: 899.250,  mf: 240 },

  // ---------- 33 KV OUTGOING FEEDERS ----------
  'f_33_jackbus1::export':        { prev: 423.77,   curr: 423.77,   mf: 100 },
  'f_33_goyal::export':           { prev: 173501.7, curr: 173554.2, mf: 0.25 },
  // (f_33_bansgaon1 discontinued — removed 31-Aug-2026)
  'f_33_bansgaon_tehsil::export': { prev: 116291.5, curr: 116317.9, mf: 2 },
  'f_33_bansgaon_gramin::export': { prev: 124792.9, curr: 124877.8, mf: 2 },
  'f_33_unwal::export':           { prev: 411803,   curr: 412287,   mf: 0.25 },
  'f_33_gajpur::export':          { prev: 154569.8, curr: 154643.7, mf: 1 },
  'f_33_jackbus2::export':        { prev: 75641,    curr: 75641,    mf: 1 },
  'f_33_tr1::export':             { prev: 424001.6, curr: 424370.3, mf: 0.3 },
  'f_33_tr2::export':             { prev: 695.91,   curr: 697.94,   mf: 60 },

  // ---------- CHECK / REFERENCE METERS (display only — NO calc) ----------
  'f_chk_aditya_main::reference':  { prev: 4293351, curr: 4294551, mf: 480 },
  'f_chk_aditya_check::reference': { prev: 4327609, curr: 4328825, mf: 480 },
  'f_chk_bbl_main::reference':     { prev: 3588762, curr: 3589710, mf: 240 },
  'f_chk_bbl_check::reference':    { prev: 3588269, curr: 3589217, mf: 240 },
};

const now = new Date().toISOString();
const payload = { date: DATE, rows: ROWS, remarks: '', savedAt: now };

const { error } = await supabase
  .from(DAYS_TABLE)
  .upsert(
    {
      station_id: STATION_ID,
      log_date: DATE,
      payload,
      updated_at: now,
    },
    { onConflict: 'station_id,log_date' }
  );
if (error) {
  console.error('UPSERT ERROR:', error.message);
  process.exit(1);
}
console.log(`Upserted ${DATE} with ${Object.keys(ROWS).length} rows.`);

const { data, error: selErr } = await supabase
  .from(DAYS_TABLE)
  .select('log_date,payload')
  .eq('station_id', STATION_ID)
  .eq('log_date', DATE);
if (selErr) {
  console.error('VERIFY ERROR:', selErr.message);
  process.exit(1);
}
const rec = data?.[0]?.payload;
if (!rec) {
  console.error('Row not found after upsert!');
  process.exit(1);
}
const filled = Object.values(rec.rows).filter((r) => r.curr !== '' && r.curr != null).length;
console.log(`Verified in cloud: savedAt=${rec.savedAt}, filled rows=${filled}/${Object.keys(rec.rows).length}`);

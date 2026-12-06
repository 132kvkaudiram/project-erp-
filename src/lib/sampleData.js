/* ============================================================
   SEED DATA — runs once on first app launch.
   ------------------------------------------------------------
   Contains the EXACT real readings from the handwritten
    132 KV Kauriram daily energy log sheet for 01-08-2026,
   so the calculation logic can be verified end-to-end.

   Feeders that were not running that day are left blank.
   The record is clearly marked via `remarks`. Users can delete
   it any time with the 🗑 Delete button.
   ============================================================ */

import { getDay, saveDay, emptyDayRecord, daysStore } from './db.js';
import { DEFAULT_FEEDERS } from '../config/feeders.js';
import { prevDay, nextDay } from './dateUtils.js';

/** Exact real readings from the physical log sheet. */
const SAMPLE_READINGS = {
  // ---------- 132 KV INCOMING LINES ----------
  'f_132_barhua::import': { prev: 0.87,    curr: 0.87,    mf: 480 },
  'f_132_barhua::export': { prev: 0.15,    curr: 0.15,    mf: 480 },
  'f_132_gola::import':   { prev: 1493834, curr: 1494504, mf: 1 }, // diff 670
  'f_132_gola::export':   { prev: 15078,   curr: 15078,   mf: 1 },

  // ---------- 132/33 KV POWER TRANSFORMERS ----------
  // 63 MVA Aditya — 132 KV side MF 480, 33 KV side MF 360
  'f_tr_aditya::import':  { prev: 870.851,  curr: 871.771,  mf: 480 }, // units 441.60
  'f_tr_aditya::export':  { prev: 1155.430, curr: 1156.655, mf: 360 }, // units 441.00
  // 40 MVA BBL — both sides MF 240
  'f_tr_bbl::import':     { prev: 902.284,  curr: 903.239,  mf: 240 }, // units 229.20
  'f_tr_bbl::export':     { prev: 898.299,  curr: 899.250,  mf: 240 }, // units 228.24

  // ---------- 33 KV OUTGOING FEEDERS ----------
  'f_33_jackbus1::export':        { prev: 423.77,    curr: 423.77,    mf: 100 },   // 0
  'f_33_goyal::export':           { prev: 173501.7,  curr: 173554.2,  mf: 0.25 },  // 13.125
  // (f_33_bansgaon1 — 33 KV बाँसगाँव फीडर I — DISCONTINUED on the register:
  //  row struck out, no readings. Removed from the app 31-Aug-2026.)
  'f_33_bansgaon_tehsil::export': { prev: 116291.5,  curr: 116317.9,  mf: 2 },     // 52.80
  'f_33_bansgaon_gramin::export': { prev: 124792.9,  curr: 124877.8,  mf: 2 },     // 169.80
  'f_33_unwal::export':           { prev: 411803,    curr: 412287,    mf: 0.25 },  // 121.00
  'f_33_gajpur::export':          { prev: 154569.8,  curr: 154643.7,  mf: 1 },     // 73.90
  'f_33_jackbus2::export':        { prev: 75641,     curr: 75641,     mf: 1 },     // 0
  'f_33_tr1::export':             { prev: 424001.6,  curr: 424370.3,  mf: 0.3 },   // 110.61
  'f_33_tr2::export':             { prev: 695.91,    curr: 697.94,    mf: 60 },    // 121.80

  // ---------- CHECK / REFERENCE METERS (display only — NO calc) ----------
  'f_chk_aditya_main::reference':  { prev: 4293351, curr: 4294551, mf: 480 },
  'f_chk_aditya_check::reference': { prev: 4327609, curr: 4328825, mf: 480 },
  'f_chk_bbl_main::reference':     { prev: 3588762, curr: 3589710, mf: 240 },
  'f_chk_bbl_check::reference':    { prev: 3588269, curr: 3589217, mf: 240 },
};

const SEEDED_FLAG = 'sampleSeeded_v5';

/** The real log-sheet day. Seeding anchors on this date with EXACT readings. */
const SEED_ANCHOR = '01-08-2026';

/**
 * Insert the real log-sheet readings for 01-08-2026 if no record exists yet.
 * Also seeds the previous day (so Monthly Report has 2 days to aggregate) and
 * the next day (to demonstrate the magic auto-fill flow). Feeders that were
 * not running that day stay blank (prev/curr '').
 */
export async function seedSampleIfEmpty() {
  if (typeof localStorage !== 'undefined' && localStorage.getItem(SEEDED_FLAG)) {
    return false;
  }

  const existing = await getDay(SEED_ANCHOR);
  if (existing) return false;

  // ---- 01-08-2026 — real log-sheet readings ----
  const todayRec = emptyDayRecord(SEED_ANCHOR, DEFAULT_FEEDERS);
  Object.keys(SAMPLE_READINGS).forEach((k) => {
    if (todayRec.rows[k]) {
      todayRec.rows[k] = { ...SAMPLE_READINGS[k] };
    }
  });
  todayRec.remarks =
    '✨ REAL READINGS — 01-08-2026, exact values from the physical 132 KV Kauriram log sheet. ' +
    'Rows left empty = feeder not running that day. Press 🗑 Delete to remove.';
  todayRec.savedAt = new Date().toISOString();
  todayRec.demoData=true;
  await saveDay(todayRec);

  // ---- Yesterday (so Monthly Report has 2 days to aggregate) ----
  const yest = prevDay(SEED_ANCHOR);
  const yestRec = emptyDayRecord(yest, DEFAULT_FEEDERS);
  Object.keys(SAMPLE_READINGS).forEach((k) => {
    if (yestRec.rows[k]) {
      const s = SAMPLE_READINGS[k];
      const prevNum = s.prev === '' ? '' : Number(s.prev);
      const currNum = s.curr === '' ? '' : Number(s.curr);
      if (prevNum === '' || currNum === '') {
        yestRec.rows[k] = { prev: '', curr: '', mf: s.mf };
      } else {
        const delta = currNum - prevNum;
        yestRec.rows[k] = {
          prev: prevNum - delta, // yesterday's previous
          curr: prevNum,         // yesterday's current = today's previous
          mf: s.mf,
        };
      }
    }
  });
  yestRec.remarks = '✨ REAL READINGS (previous day) — supports monthly aggregation.';
  // NOTE: saveDay stamps savedAt itself — no need to pre-set one here.
  yestRec.demoData=true;
  await saveDay(yestRec);

  // ---- Tomorrow (auto-fill demo) ----
  // ★ FIX M1 (05-Sep-2026 audit): this seed previously went through
  // saveDay (→ savedAt = now) and even carried a FUTURE savedAt before
  // it — making it cloud-pushable and always-newer-than-anything in the
  // pull compare, so on another device it could clobber the REAL record
  // for that date. It is a pure auto-fill convenience nobody approved,
  // so it is written RAW with savedAt:null — exactly like
  // propagateToNextDay's seeds, which autoPushPending now skips.
  const tom = nextDay(SEED_ANCHOR);
  const tomRec = emptyDayRecord(tom, DEFAULT_FEEDERS);
  Object.keys(SAMPLE_READINGS).forEach((k) => {
    if (tomRec.rows[k]) {
      const s = SAMPLE_READINGS[k];
      tomRec.rows[k] = { prev: s.curr, curr: '', mf: s.mf };
    }
  });
  tomRec.remarks = '✨ REAL READINGS (next day) — demonstrates magic auto-fill from 01-08.';
  tomRec.savedAt = null;
  tomRec.demoData=true;
  await daysStore.setItem(tom, tomRec);

  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(SEEDED_FLAG, '1');
  }
  return true;
}

/** Allow the user to manually re-trigger seeding from Settings (for demos). */
export async function forceSeedSample() {
  if (typeof localStorage !== 'undefined') localStorage.removeItem(SEEDED_FLAG);
  return await seedSampleIfEmpty();
}

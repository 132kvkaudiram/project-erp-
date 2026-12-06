import {canRestoreRecord} from './backupMerge.js';
import {createCloudRecordMirror} from './cloudRecordSync.js';
import { notifyCloudApplied } from './drafts.js';
import { cloudFailure, cloudRequest } from './cloudSyncStatus.js';
import {getRemarkEventsForDate,mergeCloudRemarkEvents,listRemarkEventsDates} from './remarksEventsStore.js';
/* ============================================================
   SUPPLY POSITION — IndexedDB storage layer
   ------------------------------------------------------------
   Stores daily supply position records keyed by DD-MM-YYYY.
   After every save, auto-aggregates that month's data into
   the Tripping store (CRITICAL: this is the auto-sync pipeline).
   ============================================================ */

import localforage from 'localforage';
import { SUPPLY_FEEDERS, SUPPLY_TO_TRIPPING_ID } from '../config/supplyFeeders.js';
import {
  getTrippingRecord,
  saveTrippingRecord,
  emptyTrippingRecord,
  pushTrippingRecord,
} from './tripping.js';
import { supabase, CLOUD_ENABLED, STATION_ID } from './supabase.js';

const SUPPLY_TABLE = 'supply_days';

const STORE = localforage.createInstance({
  name: 'KauriramEnergyLog',
  storeName: 'supply',
  description: 'Daily Supply Position records — keyed DD-MM-YYYY',
});

/* ── Time helpers ───────────────────────────────────────── */

/**
 * "HH:MM" string → total minutes (integer).
 *
 * BUGFIX (27-Aug-2026, audit-3 L2 / M4): previously ANY value without a
 * ':' (e.g. "8", "2400") silently returned 0 — a day typed as "8" summed
 * into the monthly capacitor total as zero. Parsing is now forgiving:
 *
 *   "8"     → 8 hours          (480 min)
 *   "8:30"  → 8 h 30 min       (510 min)
 *   "0830"  → HHMM → 8 h 30 m  (510 min)
 *   "2400"  → HHMM → 24 h      (1440 min)
 *   "" / junk → 0
 *
 * All real stored data is "HH:MM" (from TimeInput / supply selects), so
 * valid values parse exactly as before — only malformed values change
 * behaviour (from silent 0 to the sensible interpretation).
 */
export function hhmToMins(hhmm) {
  if (hhmm === null || hhmm === undefined) return 0;
  const s = String(hhmm).trim();
  if (!s) return 0;
  if (s.includes(':')) {
    const [h, m] = s.split(':').map(Number);
    return (isNaN(h) ? 0 : h) * 60 + (isNaN(m) ? 0 : m);
  }
  // Pure digits — no colon.
  if (/^\d+$/.test(s)) {
    if (s.length <= 2) return Number(s) * 60;         // "8" → 8 hours
    // 3-4 digits → HHMM ("830" → 8:30, "2400" → 24:00)
    const m = Number(s.slice(-2));
    const h = Number(s.slice(0, -2));
    return h * 60 + m;
  }
  return 0;
}

/** Total minutes → "HH:MM" string, clamped to [0, 1440]. */
export function minsToHHMM(totalMins) {
  const t = Math.max(0, Math.min(1440, Math.round(Number(totalMins) || 0)));
  const h = Math.floor(t / 60);
  const m = t % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Total minutes → "HH:MM" duration string — NO clamp at 24h.
 *
 * CRITICAL: Use this for MONTHLY totals or any duration that can
 * legitimately exceed 24h (e.g., monthly capacitor run hours).
 * The `minsToHHMM` variant is clamped at 1440 minutes (one day)
 * because it's used for single-day time-of-day values like the
 * supply position for a single date. Using the clamped version for
 * monthly totals was the root-cause BUG behind "Supply Position
 * values not auto-updating in Monthly Max/Min & Tripping":
 * once the monthly sum exceeded 24h (e.g., 2 days × 22:00 = 44h),
 * the clamped formatter pinned the displayed total at 24:00, making
 * it look as though only one day's value had been aggregated.
 */
export function minsToDurationHHMM(totalMins) {
  const t = Math.max(0, Math.round(Number(totalMins) || 0));
  const h = Math.floor(t / 60);
  const m = t % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Compute net supply from 24:00 minus breakdown minutes (legacy). */
export function computeSupplyFromBD(bdMinutes) {
  const bd = Math.max(0, Number(bdMinutes) || 0);
  return minsToHHMM(1440 - bd);
}

/** Compute net supply from 24:00 minus ALL downtime durations.
 *  ★ T80: ufrMin (UFR trip की duration) भी downtime में गिनती है —
 *  वह अब TRIP family का चौथा box है (पहले bdMinutes/Rostering
 *  में जाती थी)। 5th param appended — पुराने 4-arg callers बिना
 *  ufrMin के भी बरक़रार चलते हैं। */
export function computeSupplyFromDowntime(ocMin, efMin, ocefMin, bdMin, ufrMin) {
  const total = (Number(ocMin) || 0) + (Number(efMin) || 0)
              + (Number(ocefMin) || 0) + (Number(bdMin) || 0)
              + (Number(ufrMin) || 0);
  return minsToHHMM(Math.max(0, 1440 - total));
}

/** MAJOR-DOWNTIME CLASS (owner spec, 05-Sep-2026 — reference photo
 * 2.jpg): the toggle is S/D · B/D+S/D · Rostering (NOT B/D ·
 * B/D+S/D · Rostering). Logic:
 *   • S/D can be taken on ANY running feeder (maintenance etc.) →
 *     plain 'sd' is the primary, most common class.
 *   • A feeder flagged B/D can NOT be tried before an S/D + proper
 *     patrolling + rectifying the fault → B/D always completes via
 *     an S/D, so 'bd' events map to the combined 'bdsd' class.
 * Legacy records saved with bdType 'bd' (the old first option)
 * normalize to 'bdsd' on read; the default pre-selection is 'sd'.
 * Single source of truth — imported by SupplyPosition +
 * supplyImageGen + the remarks patch wiring. */
export function normalizeBdType(t) {
  return (t === 'bd' ? 'bdsd' : t) || 'sd';
}

/* ── Record shape ───────────────────────────────────────── */

/**
 * Empty supply record for a given date (DD-MM-YYYY).
 * Smart defaults: 24:00 for feeders, 00:00 for Capacitor Bank.
 */
export function emptySupplyRecord(date) {
  const feeders = {};
  SUPPLY_FEEDERS.forEach((f) => {
    feeders[f.id] = {
      supply:      f.defaultHrs,  // '24:00' | '00:00'
      ocMin:       '',            // O/C tripping duration (minutes)
      efMin:       '',            // E/F tripping duration (minutes)
      ocefMin:     '',            // O/C & E/F tripping duration (minutes)
      ufrMin:      '',            // ★ T80: UFR trip duration (minutes)
      oc:          '',            // O/C tripping count
      ef:          '',            // E/F tripping count
      ocef:        '',            // O/C & E/F tripping count
      ufr:         '',            // ★ T80: UFR tripping count
      bdMinutes:   '',            // Major downtime duration (minutes)
      bdType:      'sd',          // 'sd' | 'bdsd' | 'roasting' (normalizeBdType)
      location:    'dist',        // Shared location: 'dist' | 'trans'
      remark:      '',            // Optional remark text
    };
  });
  return { date, feeders, savedAt: null };
}

/* ── CRUD ───────────────────────────────────────────────── */

/** Load a supply record; returns null if not found. */
export async function getSupplyDay(date) {
  return (await STORE.getItem(date)) || null;
}

/**
 * Save a supply record AND auto-aggregate the month's tripping
 * totals into the Tripping store (the critical pipeline step).
 */
export async function saveSupplyDay(record) {
  const payload = { ...record, savedAt: new Date().toISOString() };
  await STORE.setItem(record.date, payload);
  // v1.3.99: saveSupplyDay is local-only. The explicit Save action in
  // SupplyPosition performs exactly one awaited cloud push, preventing the
  // former fire-and-forget + awaited duplicate/racing writes.
  // Derive month key from date DD-MM-YYYY → MM-YYYY
  const parts = record.date.split('-');
  if (parts.length === 3) {
    await aggregateMonthTripping(`${parts[1]}-${parts[2]}`);
  }
  return payload;
}

/** Delete a supply record and re-aggregate. */
export async function deleteSupplyDay(date) {
  await STORE.removeItem(date);
  const parts = date.split('-');
  if (parts.length === 3) {
    await aggregateMonthTripping(`${parts[1]}-${parts[2]}`);
  }
}

/** Fetch all saved supply records for a month key (MM-YYYY). */
export async function getSupplyDaysForMonth(monthKey) {
  const [mm, yyyy] = monthKey.split('-');
  const allKeys = await STORE.keys();
  const monthKeys = allKeys.filter((k) => {
    const p = k.split('-');
    return p.length === 3 && p[1] === mm && p[2] === yyyy;
  });
  const records = [];
  for (const k of monthKeys) {
    const r = await STORE.getItem(k);
    if (r) records.push(r);
  }
  return records;
}

/* ── Auto-aggregation pipeline ──────────────────────────── */

/**
 * Reads all supply records for a month and writes aggregated
 * tripping counts + capacitor hours into the Tripping store.
 *
 * Preserves: maxLoad, voltage (manually entered in TrippingReport).
 * Overwrites: tripping counts for supply-mapped feeders (UNLESS the
 *             user manually edited them — see trippingManual flags),
 *             capacitorRunHours (UNLESS capacitorRunHoursManual=true),
 *             dailyCapHours (UNLESS dailyCapHoursManual[date]=true).
 *
 * NEW (26-Aug-2026): Populates dailyCapHours[date] from each supply
 * record's cap_bank.supply field. This enables the per-day breakdown
 * shown in Section D of the Tripping Report.
 */
export async function aggregateMonthTripping(monthKey, { preview = false, records: sourceRecords, base: sourceBase } = {}) {
  const records = sourceRecords ?? await getSupplyDaysForMonth(monthKey);

  // Load (or create) the tripping record for this month
  let base = sourceBase ?? await getTrippingRecord(monthKey);
  if (!base) base = emptyTrippingRecord(monthKey);
  base = structuredClone(base);

  // Ensure base has the new fields (backward-compat with old records)
  if (!base.dailyCapHours) base.dailyCapHours = {};
  if (!base.dailyCapHoursManual) base.dailyCapHoursManual = {};
  if (!base.trippingManual) base.trippingManual = {};
  if (typeof base.capacitorRunHoursManual !== 'boolean') base.capacitorRunHoursManual = false;

  // Deep-clone only the tripping section
  const updatedTripping = {};
  // Start with zeros for all supply-mapped feeders
  for (const supplyId of Object.keys(SUPPLY_TO_TRIPPING_ID)) {
    const tripId = SUPPLY_TO_TRIPPING_ID[supplyId];
    updatedTripping[tripId] = { oc: 0, ef: 0, ocef: 0, ufr: 0 }; // ★ T80: UFR column
  }
  // Preserve manually-entered feeders NOT in the supply list
  for (const [tripId, val] of Object.entries(base.tripping || {})) {
    const isFromSupply = Object.values(SUPPLY_TO_TRIPPING_ID).includes(tripId);
    if (!isFromSupply) updatedTripping[tripId] = val;
  }

  // ── PRE-POPULATE MANUAL VALUES (BUGFIX 27-Aug-2026) ──────────
  // Before scanning supply records, copy manually-edited tripping
  // counts from base into updatedTripping. This ensures manual values
  // persist even when:
  //   (a) no supply records exist for this month yet, OR
  //   (b) supply records exist but lack this specific feeder entry.
  //
  // The previous version only copied manual values INSIDE the supply-
  // record loop, which meant: if no supply record had `feeders[X]`,
  // the manual value was silently zeroed out. This was the root cause
  // of "manual tripping counts disappeared after saving Supply Position
  // for a different feeder".
  for (const [supplyId, tripId] of Object.entries(SUPPLY_TO_TRIPPING_ID)) {
    const manualFlags = base.trippingManual?.[tripId] || {};
    const baseCell   = base.tripping?.[tripId] || {};
    if (!updatedTripping[tripId]) updatedTripping[tripId] = { oc: 0, ef: 0, ocef: 0, ufr: 0 };
    if (manualFlags.oc)   updatedTripping[tripId].oc   = Number(baseCell.oc)   || 0;
    if (manualFlags.ef)   updatedTripping[tripId].ef   = Number(baseCell.ef)   || 0;
    if (manualFlags.ocef) updatedTripping[tripId].ocef = Number(baseCell.ocef) || 0;
    if (manualFlags.ufr)  updatedTripping[tripId].ufr  = Number(baseCell.ufr)  || 0; // ★ T80
  }

  // Daily cap hours — start with existing manual overrides only.
  // Auto-fill the rest from supply records below.
  const updatedDailyCap = {};
  const updatedDailyManual = { ...base.dailyCapHoursManual };

  // ── ACCUMULATE NON-MANUAL VALUES FROM SUPPLY RECORDS ────────
  // Only the cells that are NOT manually overridden get accumulated.
  // Manual cells already have their value set above (pre-populate step).
  for (const rec of records) {
    // ── Tripping counts ──
    for (const [supplyId, tripId] of Object.entries(SUPPLY_TO_TRIPPING_ID)) {
      const fd = rec.feeders?.[supplyId];
      if (!fd) continue;
      if (!updatedTripping[tripId]) updatedTripping[tripId] = { oc: 0, ef: 0, ocef: 0, ufr: 0 };
      const manualFlags = base.trippingManual?.[tripId] || {};
      // Skip manual cells — value is already pre-populated.
      // Only ACCUMULATE for non-manual cells.
      if (!manualFlags.oc) {
        updatedTripping[tripId].oc = (Number(updatedTripping[tripId].oc) || 0) + (Number(fd.oc) || 0);
      }
      if (!manualFlags.ef) {
        updatedTripping[tripId].ef = (Number(updatedTripping[tripId].ef) || 0) + (Number(fd.ef) || 0);
      }
      if (!manualFlags.ocef) {
        updatedTripping[tripId].ocef = (Number(updatedTripping[tripId].ocef) || 0) + (Number(fd.ocef) || 0);
      }
      if (!manualFlags.ufr) { // ★ T80: UFR trip count aggregation
        updatedTripping[tripId].ufr = (Number(updatedTripping[tripId].ufr) || 0) + (Number(fd.ufr) || 0);
      }
    }

    // ── Daily cap bank run hours ──
    // Read cap_bank.supply from this supply record.
    // If user manually overrode this day's value, skip.
    const recDate = rec.date;
    if (recDate && !updatedDailyManual[recDate]) {
      const capFd = rec.feeders?.['cap_bank'];
      if (capFd?.supply) {
        updatedDailyCap[recDate] = capFd.supply;
      }
    }
  }

  // For manually-overridden days, preserve the existing manual value
  for (const [date, isManual] of Object.entries(updatedDailyManual)) {
    if (isManual && base.dailyCapHours?.[date]) {
      updatedDailyCap[date] = base.dailyCapHours[date];
    }
  }

  // ── Monthly capacitor run hours total ──
  // Two modes:
  //   1. If user manually set the total (capacitorRunHoursManual=true),
  //      preserve the manual value.
  //   2. Otherwise, sum all daily cap hours (auto-calculated + manual).
  let totalCapMins = 0;
  if (base.capacitorRunHoursManual && base.capacitorRunHours) {
    // User overrode the monthly total — keep it.
    // (Not summed from daily values; trust the user's manual entry.)
  } else {
    // Auto-aggregate: sum all daily values
    for (const mins of Object.values(updatedDailyCap)) {
      totalCapMins += hhmToMins(mins);
    }
  }

  // Save the updated tripping record (local)
  const derived = {
    ...base,
    tripping: updatedTripping,
    // Preserve manual overrides + add new ones
    trippingManual: base.trippingManual || {},
    capacitorRunHours: base.capacitorRunHoursManual
      ? (base.capacitorRunHours || '')
      : minsToDurationHHMM(totalCapMins),
    capacitorRunHoursManual: base.capacitorRunHoursManual || false,
    dailyCapHours: updatedDailyCap,
    dailyCapHoursManual: updatedDailyManual,
  };
  // Report preparation is read-only: never push an incomplete local month
  // over a remote report or replace unsaved max/min edits while viewing it.
  if (preview) return derived;
  const savedTripping = await saveTrippingRecord(derived);
  // Best-effort cloud push of aggregated tripping data
  pushTrippingRecord(savedTripping).catch(() => {});
  return savedTripping;
}

/* ── Cloud sync — push / pull supply data ──────────────── */

async function supplyLocal(key){
  const record=await STORE.getItem(key),events=await getRemarkEventsForDate(key);
  if(!record&&!events)return null;
  const value=record?{...record}:{date:key,feeders:{},eventsOnly:true,savedAt:events?.savedAt};
  if(events)value.__remarkEvents=events;return value;
}
const supplyMirror=createCloudRecordMirror({client:supabase,table:SUPPLY_TABLE,stationId:STATION_ID,keyColumn:'log_date',keyOf:r=>r.date,
  toRow:r=>({log_date:r.date,payload:r,updated_at:r.savedAt}),fromRow:r=>({...r.payload,savedAt:r.updated_at||r.payload?.savedAt}),loadLocal:supplyLocal,
  saveLocal:async(key,value)=>{if(value.__remarkEvents)await mergeCloudRemarkEvents(value.__remarkEvents);if(!value.eventsOnly)await STORE.setItem(key,value);}});
export async function pushSupplyDay(record){
  if(!CLOUD_ENABLED)return {ok:false,count:0,message:'Cloud off'};
  const events=await getRemarkEventsForDate(record.date);
  return supplyMirror.push({...record,...(events?{__remarkEvents:events}:{})});
}

/**
 * Pull all supply records from Supabase and merge into local storage.
 *
 * BUGFIX (27-Aug-2026, audit-1 #4 / audit-2 #4): after pulling supply
 * records from cloud, we MUST re-run aggregateMonthTripping for every
 * affected month. Without this, the Tripping store becomes stale —
 * the user pulls cloud data on app start and sees old tripping counts
 * until they re-save Supply Position manually. This was the secondary
 * cause of "Supply Position values not auto-updating in Monthly
 * Max/Min & Tripping" — the values DID update in the supply store,
 * but the aggregation pipeline never re-ran.
 */
export async function pullSupplyDays() {
  if (!CLOUD_ENABLED) return { ok: false, message: 'Cloud off', count: 0 };
  try {
    const data = await cloudRequest(supabase
      .from(SUPPLY_TABLE)
      .select('log_date,payload,updated_at')
      .eq('station_id', STATION_ID));
    let count = 0;
    const touchedMonths = new Set();
    const failures = [];
    const appliedDates = []; // ★ v1.3.98 — कौन सी तारीख़ों पर cloud डेटा लगा
    for (const row of data || []) {
      const remote = row.payload;
      if (!remote?.date) continue;
      const result=await supplyMirror.pull(row);
      if(!result.ok){failures.push(cloudFailure('Pull Supply Position', result));continue;}
      count+=result.count||0;
      if(result.count)appliedDates.push(remote.date);
      if(result.count&&!remote.eventsOnly){const parts=remote.date.split('-');if(parts.length===3)touchedMonths.add(`${parts[1]}-${parts[2]}`);}
    }

    notifyCloudApplied('supply', appliedDates); // ★ v1.3.98 "सबके फोन पर सिंक"
    // Re-aggregate every touched month so the Tripping store is fresh.
    for (const mk of touchedMonths) {
      try { await aggregateMonthTripping(mk); } catch (e) {
        console.warn('[supplyDb] re-aggregate failed for', mk, e);
      }
    }
    return {ok:!failures.length,message:failures.length?[...new Set(failures.map((failure)=>failure.message))].join(" · "):`Pulled ${count} supply record(s) from cloud.`,count,failures};
  } catch (e) {
    return { ...cloudFailure('Pull Supply Position', e), ok: false, count: 0 };
  }
}

/**
 * Re-aggregate tripping counts & capacitor hours for ALL months that
 * have supply data. Used after a cloud restore or a schema upgrade.
 * Safe to call multiple times — reads the supply store, derives
 * months, and runs aggregateMonthTripping for each.
 */
export async function reaggregateAllSupplyMonths() {
  const allKeys = await STORE.keys();
  const months = new Set();
  for (const k of allKeys) {
    const parts = String(k).split('-');
    if (parts.length === 3) months.add(`${parts[1]}-${parts[2]}`);
  }
  let count = 0;
  for (const mk of months) {
    try { await aggregateMonthTripping(mk); count++; } catch (e) {
      console.warn('[supplyDb] reaggregateAllSupplyMonths fail', mk, e);
    }
  }
  return count;
}

/** Push all local supply records to Supabase. */
export async function pushAllSupply(){
  if(!CLOUD_ENABLED)return {ok:false,count:0,message:'Cloud off'};
  let count=0;const failures=[];
  const keys=[...new Set([...(await STORE.keys()),...(await listRemarkEventsDates())])];
  for(const key of keys){const rec=await supplyLocal(key);if(!rec?.savedAt)continue;const r=await supplyMirror.push(rec);count+=r.count||0;if(!r.ok)failures.push(cloudFailure('Push Supply Position', r));}
  return {ok:!failures.length,count,message:failures.length?[...new Set(failures.map((failure)=>failure.message))].join(' · '):`Synced ${count} supply record(s).`,failures};
}

/* ── JSON backup / restore (audit-3 H3) ─────────────────── */

/** Export every supply record — { 'DD-MM-YYYY': record, ... }. */
export async function exportSupplyBackup() {
  const keys = await STORE.keys();
  const data = {};
  await Promise.all(keys.map(async (k) => { data[k] = await STORE.getItem(k); }));
  return data;
}

/**
 * Import supply records from a backup object.
 * Returns the number of records written. After importing, re-aggregates
 * every touched month so the Tripping store (counts + capacitor hours)
 * reflects the restored supply data.
 */
export async function importSupplyBackup(data) {
  if (!data || typeof data !== 'object') return 0;
  let count = 0;
  const months = new Set();
  for (const [k, v] of Object.entries(data)) {
    if (!v || typeof v !== 'object' || !v.date) continue;
    if(!canRestoreRecord(await STORE.getItem(v.date),v))continue;
    await STORE.setItem(v.date, v);
    count++;
    const parts = v.date.split('-');
    if (parts.length === 3) months.add(`${parts[1]}-${parts[2]}`);
  }
  // Keep derived tripping data consistent with the restored supply data.
  for (const mk of months) {
    try { await aggregateMonthTripping(mk); } catch (e) {
      console.warn('[supplyDb] backup re-aggregate failed for', mk, e);
    }
  }
  return count;
}

/** Clear ALL supply records (part of Settings → Clear all data). */
export async function clearAllSupplyDays() {
  await STORE.clear();
}

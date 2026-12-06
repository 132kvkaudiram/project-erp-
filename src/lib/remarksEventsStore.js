import {canRestoreRecord} from './backupMerge.js';
/* ============================================================
   REMARKS EVENTS STORE — TIER33 (05-Sep-2026)
   ------------------------------------------------------------
   Owner directive (human-review push flow):

     OCR events → operator ✏️ corrects → Apply → grid boxes
     → grid-level fixes (monthly data) → 🚀 push reads THIS store

   The AI parser's events were previously TRANSIENT — they lived in
   the OCR confirm modal, filled the boxes on Apply, and vanished
   (the localStorage handoff is exactly-once). The 🚀 AppSavy push
   could therefore only ever fire from the modal, on the RAW OCR
   object — before any grid-stage review. That is exactly what the
   owner rejected: sensitive government-server data must never ride
   on an AI read alone.

   This store keeps the OPERATOR-CONFIRMED events per date
   (DD-MM-YYYY keys, localforage/IndexedDB, same KauriramEnergyLog
   database family as supply days). It is the single source of
   truth for the push stage and survives tab switches, app
   restarts and date navigation.

   Merge rule (Apply semantics): a new OCR Apply REPLACES the
   date's OCR-sourced events but PRESERVES source:'manual' events
   (hand-added rows are the operator's own words — a re-scan of
   the same sheet must never delete them).

   Legacy design (replaced in v1.3.78): the events are an
   input-stage artefact of this device's logsheet scan; the
   aggregated feeder-day record (supplyDb) remains the cloud-synced
   payload.
   ============================================================ */

import localforage from 'localforage';
import {newerEventRecord} from './supplyCloudEnvelope.js';

const STORE = localforage.createInstance({
  name: 'KauriramEnergyLog',
  storeName: 'remarks_events',
  description: 'Operator-confirmed टिप्पणी events per date — push source of truth',
});

/* ── CRUD ───────────────────────────────────────────────── */

/** Save the full event list for a date (replaces whatever was there).
 *  @returns the stored record { date, events, savedAt } */
export async function saveRemarkEventsForDate(date, events, meta = {}) {
  const rec = {
    date,
    events: Array.isArray(events) ? events.filter(Boolean) : [],
    savedAt: new Date().toISOString(),
    ...meta,
  };
  await STORE.setItem(date, rec);
  globalThis.window?.dispatchEvent(new CustomEvent('kauriram-remarks-record-changed',{detail:{date}}));
  if(!meta.fromCloud)import('./supplyDb.js').then(async m=>m.pushSupplyDay(await m.getSupplyDay(date)||{...m.emptySupplyRecord(date),savedAt:'1970-01-01T00:00:00.000Z'})).catch(()=>{});
  return rec;
}

/** Load a date's saved events.
 *  @returns {date, events, savedAt} | null */
export async function getRemarkEventsForDate(date) {
  const rec = await STORE.getItem(date);
  if (!rec) return null;
  // Shape guard — legacy/corrupt rows read as "no events".
  if (!Array.isArray(rec.events)) return { ...rec, events: [] };
  return rec;
}

/** Delete a date's event list entirely. */
export async function deleteRemarkEventsForDate(date) {
  await saveRemarkEventsForDate(date,[],{deleted:true});
}

/** All dates that have saved events (DD-MM-YYYY strings). */
export async function listRemarkEventsDates() {
  const keys = await STORE.keys();
  return keys.filter((k) => /^\d{2}-\d{2}-\d{4}$/.test(String(k)));
}

/* ── OCR Apply merge ────────────────────────────────────── */

/**
 * Persist an OCR Apply for a date: the incoming (operator-corrected
 * inside the confirm modal) events replace the previous OCR events,
 * while source:'manual' events added by hand on the grid page are
 * preserved and re-appended.
 *
 * @returns {{ merged: object[], keptManual: number, replacedOcr: number }}
 */
export async function applyOcrEventsForDate(date, ocrEvents) {
  const prev = await getRemarkEventsForDate(date);
  const prevEvents = prev?.events || [];
  const manual = prevEvents.filter((e) => e?.source === 'manual');
  const prevOcr = prevEvents.length - manual.length;
  const incoming = (Array.isArray(ocrEvents) ? ocrEvents : []).filter(Boolean);
  const merged = [...incoming, ...manual];
  await saveRemarkEventsForDate(date, merged, {
    lastApplyAt: new Date().toISOString(),
    source: 'ocr',
  });
  return { merged, keptManual: manual.length, replacedOcr: prevOcr };
}

/* ── Settings data-clear support ────────────────────────── */

/** Clear every saved date (Settings → Clear all data). */
export async function clearAllRemarkEvents() {
  await STORE.clear();
}

/* ── JSON backup / restore (★ A2 FIX, 05-Sep-2026 full-audit) ─
 * Before this fix exportBackup/importBackup (db.js) carried days +
 * supply + tripping but NOT this store — a reinstall + restore lost
 * the operator-confirmed events, i.e. the PUSH SOURCE OF TRUTH: the
 * grid/monthly data survived but the 🚀 AppSavy push list vanished.
 * db.js now wires these two helpers into the v3 backup. */

/** Export every saved date's events — { 'DD-MM-YYYY': rec, ... }. */
export async function exportRemarksEventsBackup() {
  const keys = await STORE.keys();
  const data = {};
  await Promise.all(keys.map(async (k) => { data[k] = await STORE.getItem(k); }));
  return data;
}

/** Import remarks events from a backup object. Returns the number of
 *  date records written. Shape-guarded — corrupt/foreign rows skip.
 *  A restore MERGES per date (like the supply store: latest write
 *  wins) so a partial backup can never wipe newer device data. */
export async function importRemarksEventsBackup(data) {
  if (!data || typeof data !== 'object') return 0;
  let count = 0;
  for (const [k, v] of Object.entries(data)) {
    const dateOk = /^\d{2}-\d{2}-\d{4}$/.test(String(k));
    if (!dateOk) continue;
    if (!v || typeof v !== 'object' || !Array.isArray(v.events)) continue;
    if(!canRestoreRecord(await STORE.getItem(k),v))continue;
    await STORE.setItem(k, v);
    count++;
  }
  return count;
}

export async function mergeCloudRemarkEvents(record){
 if(!record?.date||!Array.isArray(record.events))return false;
 const local=await STORE.getItem(record.date);if(newerEventRecord(local,record)!==record)return false;
 await STORE.setItem(record.date,record);
 globalThis.window?.dispatchEvent(new CustomEvent('kauriram-remarks-record-changed',{detail:{date:record.date}}));return true;
}

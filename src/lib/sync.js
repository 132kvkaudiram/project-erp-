import {createCloudRecordMirror} from './cloudRecordSync.js';
import {mergeDailyEnergyRecord} from './dailyEnergySync.js';
import { cloudFailure, cloudRequest, runCloudSteps } from './cloudSyncStatus.js';
/* ============================================================
   SYNC ENGINE — offline first, cloud second.
   Local IndexedDB always wins for reading; the cloud is a mirror.
   Every function resolves to { ok, message, count } and NEVER throws,
   so a dead network can never block the daily entry workflow.

   IMPORTANT: We DO NOT gate on `navigator.onLine`. The browser's
   online/offline signal is unreliable (often false-negative on
   mobile networks). Instead, we ALWAYS attempt the fetch — if it
   fails, we surface a clear error message. This means a phone in
   airplane mode will try the call, fail in ~50ms, and the user
   sees "Offline — will sync later" — no behavior change for the
   user, but no false skips when the network is actually up.
   ============================================================ */

import { supabase, CLOUD_ENABLED, STATION_ID, DAYS_TABLE, META_TABLE } from './supabase.js';
import {
  daysStore,
  metaStore,
  getDay,
  allDates,
  getFeeders,
  getStation,
  saveFeeders,
  saveStation,
  applyDayRowFixes,
  applyFeederConfigFixes,
} from './db.js';
import { pullSupplyDays, pushAllSupply } from './supplyDb.js';
import { pullTrippingRecords, pushAllTripping } from './tripping.js';
import { notifyCloudApplied } from './drafts.js';

const off = { ok: false, message: 'Cloud backup not configured.', count: 0 };

/**
 * Best-effort online probe. Used only to make the status pill look
 * reasonable — NEVER to gate an actual push/pull. We trust the actual
 * fetch error rather than this heuristic.
 */
export function isOnline() {
  return typeof navigator === 'undefined' ? true : navigator.onLine !== false;
}

function failed(operation, error, count = 0) {
  return { ...cloudFailure(operation, error), ok: false, count };
}

function summarize(operation, count, failures, successMessage) {
  const details = failures.map((error) => cloudFailure(error.operation || operation, error));
  return {
    ok: details.length === 0,
    count,
    failures: details,
    message: details.length ? [...new Set(details.map(({ message }) => message))].join(' · ') : successMessage,
  };
}

const dayMirror=createCloudRecordMirror({client:supabase,table:DAYS_TABLE,stationId:STATION_ID,keyColumn:'log_date',keyOf:r=>r.date,
  toRow:r=>({log_date:r.date,payload:r,updated_at:r.savedAt}),fromRow:r=>({...applyDayRowFixes(r.payload),savedAt:r.updated_at||r.payload?.savedAt}),
  loadLocal:getDay,saveLocal:(key,value)=>daysStore.setItem(key,value),mergeRecord:mergeDailyEnergyRecord});
const loadMaster=async()=>({key:'master',feeders:await getFeeders(),station:await getStation(),savedAt:await metaStore.getItem('master_saved_at')});
const masterMirror=createCloudRecordMirror({client:supabase,table:META_TABLE,stationId:STATION_ID,keyOf:()=> 'master',
  toRow:r=>({feeders:r.feeders,station:r.station,updated_at:r.savedAt}),fromRow:r=>({key:'master',feeders:applyFeederConfigFixes(r.feeders||[]),station:r.station||{},savedAt:r.updated_at}),
  loadLocal:loadMaster,saveLocal:async(key,r)=>{await metaStore.setItem('feeders',r.feeders);await metaStore.setItem('station',r.station);await metaStore.setItem('master_saved_at',r.savedAt)}});
export async function pushDay(record){
  if(!CLOUD_ENABLED)return off;
  if(!record?.savedAt||record.demoData)return {ok:true,count:0,message:'Unsaved/sample record छोड़ी गई।'};
  return dayMirror.push(record);
}
export async function autoPushPending(){
  if(!CLOUD_ENABLED)return off;
  let count=0;const failures=[];
  for(const date of await allDates()){
    const r=await pushDay(await getDay(date));count+=r.count||0;if(!r.ok)failures.push(r);
  }
  return summarize('Push Daily Energy', count, failures, `Synced ${count} record(s)`);
}
export async function pushStationSettings(){
  if(!CLOUD_ENABLED)return off;
  try {
    return await masterMirror.push(await loadMaster());
  } catch (error) {
    return failed('Push station settings', error);
  }
}
export async function pushAll(){
  if(!CLOUD_ENABLED)return off;
  const { results, count } = await runCloudSteps([
    ['Push Daily Energy', autoPushPending],
    ['Push station settings', pushStationSettings],
  ]);
  const failures = results.filter(result => !result.ok)
    .flatMap(result => result.failures?.length ? result.failures : [result]);
  const successMessage = results.map(result => result.message).filter(Boolean).join(' · ');
  return {
    ...summarize('Push cloud records', count, failures, successMessage || 'Cloud updated ✓'),
    steps: results,
  };
}
export async function pullAll(){
  if(!CLOUD_ENABLED)return off;
  let applied = 0;
  const failures = [];
  const appliedDates = []; // ★ v1.3.98 — कौन सी तारीख़ों पर cloud डेटा लगा
  let operation = 'Pull Daily Energy';
  try{
    const data = await cloudRequest(supabase.from(DAYS_TABLE).select('log_date,payload,updated_at').eq('station_id',STATION_ID));
    for(const row of data||[]){if(!row.payload?.date)continue;const result=await dayMirror.pull(row);applied+=result.count||0;if(result.count)appliedDates.push(row.payload.date);if(!result.ok)failures.push({...result, operation});}
    operation = 'Pull station settings';
    const meta = await cloudRequest(supabase.from(META_TABLE).select('feeders,station,updated_at').eq('station_id',STATION_ID).maybeSingle());
    if(meta){const result=await masterMirror.pull(meta);if(!result.ok)failures.push({...result, operation});}
    notifyCloudApplied('days', appliedDates); // ★ v1.3.98 "सबके फोन पर सिंक"
  }catch(e){failures.push(cloudFailure(operation, e));}
  return summarize(operation, applied, failures, `Restored ${applied} day(s) from cloud.`);
}

/** The monitor schedules retries from the actual request result. */
export async function cloudStatus() {
  const operation = 'Cloud connection';
  if (!CLOUD_ENABLED) return failed(operation, 'Cloud backup not configured.');
  try {
    await cloudRequest(supabase.from(DAYS_TABLE).select('log_date').limit(1));
    return { ok: true };
  } catch (error) {
    return failed(operation, error);
  }
}

/* ============================================================
   AUTO-SYNC — wired into App.jsx on startup and on online event
   ============================================================ */

/** Auto-pull on startup — silently merges newer cloud records. */
export async function autoPull() {
  if (!CLOUD_ENABLED) return { ok: false, message: 'Cloud off', count: 0 };
  // NOTE: deliberately does NOT gate on navigator.onLine.
  try {
    return await pullAll();
  } catch (e) {
    return failed('Pull Daily Energy', e);
  }
}

/**
 * Auto-push any pending local records that haven't been mirrored yet.
 * Called on app start (after autoPull) and whenever the device comes
 * back online. Returns { ok, message, count }.
 */
/**
 * Startup push companion — mirrors the Supply Position + Tripping stores
 * to the cloud (best-effort, never throws).
 *
 * BUGFIX (01-Sep-2026 — "daily tripping isn't getting saved"): these
 * pushes previously ran ONLY inside autoSync(), which is wired to the
 * `online` EVENT. A device that is ALREADY online at app launch never
 * fires that event (the same trap audit-3 H2 documented for the pulls),
 * so any supply/tripping push that failed at entry time — offline entry,
 * app killed mid-push, flaky substation WiFi — stayed local-only until
 * some later `online` event happened to fire while the app was open.
 * A reinstall (or another device pulling the cloud) then showed the
 * data as "not saved". App.jsx now calls this on startup right after
 * autoPushPending, so the mirrors catch up on every launch.
 */
export async function autoPushSupplyTripping() {
  if (!CLOUD_ENABLED) return off;
  // ★ FIX L5 (05-Sep-2026 audit): this previously returned ok:true even
  // when BOTH mirror pushes failed (each .catch(() => null) swallowed the
  // error) — startup mirror failures were invisible. Honest status now:
  // ok only when at least one mirror actually succeeded, and the message
  // names which one failed.
  const supplyResult = await pushAllSupply().catch((error) => failed('Push Supply Position', error));
  const trippingResult = await pushAllTripping().catch((error) => failed('Push Tripping', error));
  const supplyOk = !!supplyResult?.ok;
  const trippingOk = !!trippingResult?.ok;
  const count = (supplyResult?.count || 0) + (trippingResult?.count || 0);
  if (supplyOk && trippingOk) {
    return {
      ok: true,
      message: `Supply ${supplyOk ? '✓' : '✗ (offline)'} · Tripping ${trippingOk ? '✓' : '✗ (offline)'} mirrored to cloud.`,
      count,
    };
  }
  return {
    ok: false,
    message: [supplyResult,trippingResult].filter((result) => !result?.ok).map((result) => result.message).filter(Boolean).join(' · '),
    failures: [supplyResult,trippingResult].filter((result) => !result?.ok)
      .flatMap((result) => result.failures?.length ? result.failures : [result]),
    count,
  };
}

/** Convenience: full auto-sync cycle used on app start & online event. */
async function runAutoSync(onStep) {
  const all = [];
  const step = async (operation, run) => {
    const result = await run().catch((error) => failed(operation, error));
    all.push({ operation, ...result });
    onStep?.(operation, result);
    return result;
  };
  await step('Pull Daily Energy', autoPull);
  // BUGFIX (27-Aug-2026, audit-2 HIGH #2): previously pulled supply
  // BEFORE tripping. The supply pull triggers aggregateMonthTripping,
  // which writes a new savedAt timestamp to the local tripping store.
  // Then pullTrippingRecords sees the cloud's updated_at as OLDER than
  // the just-bumped local savedAt — and SILENTLY SKIPS the cloud version.
  // On multi-device sync, this caused the cloud's manual maxLoad,
  // voltage, and trippingManual overrides to be lost on the device
  // that pulled supply first.
  //
  // Fix: pull tripping FIRST (cloud version is fresher-than-local
  // according to its own updated_at), THEN pull supply (which may
  // bump local savedAt via re-aggregation, but that's fine — the
  // cloud tripping record was already merged).
  await step('Pull Tripping', pullTrippingRecords);
  await step('Pull Supply Position', pullSupplyDays);
  await step('Push Daily Energy', autoPushPending);
  await step('Push Supply Position', pushAllSupply);
  await step('Push Tripping', pushAllTripping);
  const failures = all.filter((result) => !result.ok)
    .flatMap((result) => result.failures?.length ? result.failures : [result]);
  return { ...summarize('Cloud sync', all.reduce((n, result) => n + (result.count || 0), 0), failures, 'Cloud updated ✓'), steps: all };
}

let syncFlight=null;
export function autoSync(onStep){
  if(!syncFlight)syncFlight=runAutoSync(onStep).finally(()=>{syncFlight=null});
  return syncFlight;
}

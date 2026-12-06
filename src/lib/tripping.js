import {canRestoreRecord} from './backupMerge.js';
import {createCloudRecordMirror} from './cloudRecordSync.js';
import { cloudFailure, cloudRequest } from './cloudSyncStatus.js';
/* ============================================================
   TRIPPING & MAX LOAD — Data storage layer
   ------------------------------------------------------------
   Stores tripping counts, max load, voltage, and capacitor
   run hours per month, keyed by "MM-YYYY".
   ============================================================ */

import localforage from 'localforage';
import { todayDDMMYYYY, toDDMMYYYY, daysInMonth, monthLabel } from './dateUtils.js';
import { supabase, CLOUD_ENABLED, STATION_ID } from './supabase.js';

const TRIPPING_TABLE = 'tripping_records';

const STORE = localforage.createInstance({
  name: 'KauriramEnergyLog',
  storeName: 'tripping',
  description: 'Tripping, Max Load, Voltage, Capacitor Run Hours — keyed by MM-YYYY',
});

/** Get the current month key (MM-YYYY) from a DD-MM-YYYY date string. */
export function monthKeyFromDDMMYYYY(ddmmyyyy) {
  if (!ddmmyyyy || !/^\d{2}-\d{2}-\d{4}$/.test(ddmmyyyy)) return '';
  const [d, m, y] = ddmmyyyy.split('-');
  return `${m}-${y}`;
}

/** Get the first day of the next month as DD-MM-YYYY. */
export function firstOfNextMonth(ddmmyyyy) {
  if (!ddmmyyyy || !/^\d{2}-\d{2}-\d{4}$/.test(ddmmyyyy)) return '';
  const [d, m, y] = ddmmyyyy.split('-').map(Number);
  let nm = m + 1;
  let ny = y;
  if (nm > 12) { nm = 1; ny++; }
  const pad = (n) => String(n).padStart(2, '0');
  return `01-${pad(nm)}-${ny}`;
}

/** Default empty tripping record for a given month key. */
export function emptyTrippingRecord(key) {
  return {
    key,                                  // "09-2026"
    date: '',                             // auto-set to 01/MM/YYYY
    // Section A: Feeder Tripping
    tripping: {
      'goyal_edibles':  { oc: '', ef: '', ocef: '', ufr: '' },
      'bansgaon_tehsil':  { oc: '', ef: '', ocef: '', ufr: '' },
      'gajpur':           { oc: '', ef: '', ocef: '', ufr: '' },
      'bansgaon_1st':     { oc: '', ef: '', ocef: '', ufr: '' },
      'unwal':            { oc: '', ef: '', ocef: '', ufr: '' },
      '10mva_1st':        { oc: '', ef: '', ocef: '', ufr: '' },
      '10mva_2nd':        { oc: '', ef: '', ocef: '', ufr: '' },
    },
    // Section B: Feeder Max Load
    maxLoad: {
      'goyal_edibles':  { load: '', date: '', time: '' },
      'bansgaon_tehsil':  { load: '', date: '', time: '' },
      'gajpur':           { load: '', date: '', time: '' },
      'bansgaon_1st':     { load: '', date: '', time: '' },
      'unwal':            { load: '', date: '', time: '' },
      '10mva_1st':        { load: '', date: '', time: '' },
      '10mva_2nd':        { load: '', date: '', time: '' },
    },
    // Section C: Voltage & Capacitor (monthly total)
    voltage: {
      kv132_max:   { value: '', date: '', time: '' },
      kv132_min:   { value: '', date: '', time: '' },
      kv33_max:    { value: '', date: '', time: '' },
      kv33_min:    { value: '', date: '', time: '' },
    },
    capacitorRunHours: '',   // "HH:MM" — monthly total
    // Section D (NEW, 26-Aug-2026): Daily Capacitor Bank Run Hours
    // Keyed by DD-MM-YYYY. Populated by aggregateMonthTripping from
    // each supply record's cap_bank.supply field. Editable; manual
    // overrides are preserved via dailyCapHoursManual[date] = true.
    dailyCapHours: {},        // { '01-08-2026': '24:00', '02-08-2026': '22:00', ... }
    dailyCapHoursManual: {},  // { '01-08-2026': false, '02-08-2026': true, ... }
    // Manual override tracking for tripping counts (Section A)
    // When user manually edits a tripping count in this UI, the flag is
    // set to true; aggregateMonthTripping then skips that cell so the
    // manual value persists across supply-position saves.
    trippingManual: {},       // { 'goyal_edibles': { oc: true, ef: false, ocef: false }, ... }
    capacitorRunHoursManual: false,  // true → preserve manual monthly total
    savedAt: null,
  };
}

/** Load a tripping record for a given month key (MM-YYYY). */
export async function getTrippingRecord(key) {
  if (!key) return null;
  return (await STORE.getItem(key)) || null;
}

/** Save a tripping record. */
export async function saveTrippingRecord(record) {
  const payload = { ...record, savedAt: new Date().toISOString() };
  await STORE.setItem(record.key, payload);
  return payload;
}

/** Delete a tripping record. */
export async function deleteTrippingRecord(key) {
  await STORE.removeItem(key);
}

/** List all month keys that have tripping data. */
export async function allTrippingKeys() {
  return await STORE.keys();
}

/** Export all tripping data for backup. */
export async function exportTrippingBackup() {
  const keys = await STORE.keys();
  const data = {};
  await Promise.all(keys.map(async (k) => { data[k] = await STORE.getItem(k); }));
  return data;
}

/** Import tripping data from backup. */
export async function importTrippingBackup(data) {
  if (!data || typeof data !== 'object') return 0;
  let count = 0;
  for (const [k, v] of Object.entries(data)) {
    if(!canRestoreRecord(await STORE.getItem(k),v))continue;
    await STORE.setItem(k, v);
    count++;
  }
  return count;
}

/** Clear ALL tripping records (part of Settings → Clear all data, audit-3 H3). */
export async function clearAllTrippingRecords() {
  await STORE.clear();
}

/** Feeder list for the tripping tables. */
export const TRIPPING_FEEDERS = [
  { id: 'goyal_edibles',  name: '33KV Goyal Edibles' },
  { id: 'bansgaon_tehsil', name: '33KV Bansgaon Tehsil' },
  { id: 'gajpur',          name: '33KV Gajpur' },
  { id: 'bansgaon_1st',    name: '33KV Bansgaon Grameen' },
  { id: 'unwal',           name: '33KV Unwal' },
  { id: '10mva_1st',       name: '10MVA T/F 1st' },
  { id: '10mva_2nd',       name: '10MVA T/F 2nd' },
];

/* ============================================================
   CLOUD SYNC — Push/pull tripping data to/from Supabase
   ============================================================ */

const toCloudRow=record=>({month_key:record.key,record_date:record.date||'',tripping:record.tripping||{},max_load:record.maxLoad||{},voltage:record.voltage||{},capacitor_hours:record.capacitorRunHours||'',daily_cap_hours:record.dailyCapHours||{},daily_cap_hours_manual:record.dailyCapHoursManual||{},tripping_manual:record.trippingManual||{},capacitor_run_hours_manual:record.capacitorRunHoursManual||false,updated_at:record.savedAt});
const fromCloudRow=row=>({key:row.month_key,date:row.record_date||'',tripping:row.tripping||{},maxLoad:row.max_load||{},voltage:row.voltage||{},capacitorRunHours:row.capacitor_hours||'',dailyCapHours:row.daily_cap_hours||{},dailyCapHoursManual:row.daily_cap_hours_manual||{},trippingManual:row.tripping_manual||{},capacitorRunHoursManual:row.capacitor_run_hours_manual||false,savedAt:row.updated_at});
const trippingMirror=createCloudRecordMirror({client:supabase,table:TRIPPING_TABLE,stationId:STATION_ID,keyColumn:'month_key',keyOf:r=>r.key,toRow:toCloudRow,fromRow:fromCloudRow,loadLocal:key=>STORE.getItem(key),saveLocal:(key,r)=>STORE.setItem(key,r)});
export async function pushTrippingRecord(record){
  if(!CLOUD_ENABLED)return {ok:false,count:0,message:'Cloud off'};
  return trippingMirror.push(record);
}
export async function pullTrippingRecords(){
  if(!CLOUD_ENABLED)return {ok:false,count:0,message:'Cloud off'};
  try{
    const data = await cloudRequest(supabase.from(TRIPPING_TABLE).select('*').eq('station_id',STATION_ID));
    let count=0;const failures=[];
    for(const row of data||[]){const r=await trippingMirror.pull(row);count+=r.count||0;if(!r.ok)failures.push(cloudFailure('Pull Tripping', r));}
    return {ok:!failures.length,count,message:failures.length?[...new Set(failures.map((failure)=>failure.message))].join(' · '):`Pulled ${count} tripping record(s).`,failures};
  }catch(e){return {...cloudFailure('Pull Tripping', e),ok:false,count:0};}
}
export async function pushAllTripping(){
  if(!CLOUD_ENABLED)return {ok:false,count:0,message:'Cloud off'};
  let count=0;const failures=[];
  for(const key of await STORE.keys()){const rec=await STORE.getItem(key);if(!rec?.savedAt)continue;const r=await trippingMirror.push(rec);count+=r.count||0;if(!r.ok)failures.push(cloudFailure('Push Tripping', r));}
  return {ok:!failures.length,count,message:failures.length?[...new Set(failures.map((failure)=>failure.message))].join(' · '):`Synced ${count} tripping record(s).`,failures};
}

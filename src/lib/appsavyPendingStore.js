/* ============================================================
   APPSAVY PENDING RESTORATIONS — Local Store
   ------------------------------------------------------------
   When an Outage Entry is pushed but the Restoration is
   skipped (no endTime, operator cancelled, or session expired),
   the outage is stored here so the operator can push the
   restoration later from the "Pending Restorations" list.

   Storage: @capacitor/preferences on Android, localStorage on web.
   No Supabase sync — each device tracks its own pending list
   (the outage is already in AppSavy; this is just a local
   reminder of which ones need restoration).
   ============================================================ */

import {recordRestorationTime} from './appsavyOutagePolicy.js';
const KEY = 'appsavy_pending_restorations';
let revision = 0;
let mutations = Promise.resolve();
const serial = fn => { const next = mutations.then(fn,fn); mutations = next.catch(()=>{}); return next; };
function decode(value) {
  try { const data = typeof value === 'string' ? JSON.parse(value) : value;
    if (Array.isArray(data)) return {revision:0,items:data};
    if (data && Array.isArray(data.items)) return data;
  } catch {}
  return {revision:0,items:[]};
}

async function read() {
  const copies = [];
  try {
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
      const { Preferences } = await import('@capacitor/preferences');
      const { value } = await Preferences.get({ key: KEY });
      copies.push(decode(value));
    }
  } catch { /* fall through */ }
  try {
    const raw = localStorage.getItem(KEY);
    copies.push(decode(raw));
  } catch { /* native may still be available */ }
  revision = Math.max(revision, ...copies.map(c=>Number(c.revision)||0));
  const latest = copies.filter(c=>(Number(c.revision)||0) === revision);
  // Legacy arrays have no revision: migrate their union once. Later revisions
  // include removals and must not resurrect a stale fallback copy.
  return [...new Map(latest.flatMap(c=>c.items).map(p=>[p.id||`${p.scanDate}|${p.feederId||p.feederName}|${p.startTime}`,p])).values()];
}

async function write(list) {
  revision = Math.max(Date.now(), revision + 1);
  const value = JSON.stringify({version:2,revision,items:list});
  let saved = false;
  try {
    if (typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()) {
      const { Preferences } = await import('@capacitor/preferences');
      await Preferences.set({ key: KEY, value });
      saved = true;
    }
  } catch { /* fall through */ }
  try { localStorage.setItem(KEY, value); saved = true; } catch { /* checked below */ }
  if (!saved) throw new Error('Pending restoration फोन पर सहेजी नहीं जा सकी। AppSavy में स्थिति जाँचें।');
}

/**
 * Add a pending restoration entry.
 * ★ FIX L6 (05-Sep-2026 audit): पहले `if (!item?.outageId) return;`
 * — ID capture न होने पर (regex + list fallback दोनों fail) entry silently
 * drop हो जाती थी: AppSavy में outage खुली रह जाती थी, local reminder
 * कभी नहीं बनता था। अब outageId के बिना भी entry रहती है (unlinked:
 * true) — pushRestorationOnly push के समय live open-outage list से ID
 * resolve कर लेता है (FIX M3)। Dedupe अब composite key (date+feeder+
 * startTime) पर, क्योंकि outageId null वाली कई entries हो सकती हैं।
 * @param {{outageId: string|null, feederId?: string, feederName: string, scanDate: string, startTime: string, endTime: string|null, durationMins: number, remark: string}} item
 */
export function addPending(item) { return serial(async () => {
  if (!item) return;
  const list = await read();
  // Don't duplicate — composite key: unlinked entries share no outageId.
  const sameKey = (p) =>
    (item.outageId && p.outageId === item.outageId) ||
    (p.scanDate === item.scanDate &&
      p.startTime === item.startTime &&
      (p.feederId || p.feederName) === (item.feederId || item.feederName));
  const existing = list.find(sameKey);
  if (existing) {
    Object.assign(existing,item,{outageId:item.outageId||existing.outageId||null,unlinked:!(item.outageId||existing.outageId)});
    await write(list); return;
  }
  list.push({
    ...item,
    outageId: item.outageId || null,
    unlinked: !item.outageId,
    addedAt: new Date().toISOString(),
    id: `${item.outageId || 'unlinked'}_${Date.now()}`,
  });
  await write(list);
}); }

/**
 * Get all pending restorations.
 * @returns {Promise<Array>}
 */
export async function getPending() {
  return await read();
}

/**
 * Remove a pending restoration after it's been pushed.
 * @param {string} id — the local item id
 */
export function removePending(id) { return serial(async () => {
  const list = await read();
  const filtered = list.filter(p => p.id !== id);
  await write(filtered);
}); }
export function setPendingRestorationTime(id,time){ return serial(async () => {
 const list=await read(),index=list.findIndex(item=>item.id===id);
 if(index<0)throw Error('Pending outage नहीं मिली।');
 list[index]=recordRestorationTime(list[index],time);await write(list);return list[index];
}); }

/** Test-only: clear all */
export async function _clearForTests() {
  await write([]);
}

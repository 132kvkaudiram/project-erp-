import {createAppSavyBatchEngine,BATCH_JOURNAL_KEY} from './appsavyBatchEngine.js';
import {buildOutageEntryXml,buildRestorationXml,uploadSurveyData,fetchOpenOutages,matchOpenOutage,ensureSessionReady,resolveFeederId,resolveDurationOptions,feederKey,FORM_OUTAGE_ENTRY,FORM_RESTORATION} from './appsavyPush.js';
import {mapOutageType} from './appsavyBridge.js';
import {addPending,getPending,removePending} from './appsavyPendingStore.js';
import {filterAppSavyJobs,pendingOutageFields,hasRecordedRestoration} from './appsavyOutagePolicy.js';
const listeners=new Set();
const engine=createAppSavyBatchEngine({
 load:()=>JSON.parse(localStorage.getItem(BATCH_JOURNAL_KEY)||'null'),
 save:s=>localStorage.setItem(BATCH_JOURNAL_KEY,JSON.stringify(s)),
 onChange:s=>{for(const fn of listeners)try{fn(s)}catch{}},
 session:ensureSessionReady,list:fetchOpenOutages,
 matches:(rows,ev,date)=>rows.filter(o=>matchOpenOutage([o],ev,date)),
 sameFeeder:(row,ev)=>!!feederKey(row.feeder)&&feederKey(row.feeder)===(feederKey(ev.feederId)||feederKey(ev.feederName)),
 feeder:ev=>resolveFeederId(ev.feederName||ev.feederId,ev.feederId),
 groupKey:j=>[j.scanDate,j.ev.startTime,mapOutageType(j.ev),JSON.stringify(resolveDurationOptions(j.ev))].join('|'),
 hasRestoration:hasRecordedRestoration,
 create:async(jobs,session)=>{const j=jobs[0],b=await buildOutageEntryXml(j.ev,j.scanDate,session,jobs.map(j=>j.ev));return uploadSurveyData(b.xml,b.EventControlID,session,FORM_OUTAGE_ENTRY)},
 restore:async(j,id,session)=>{const ev=j.ev||j.item,b=await buildRestorationXml(ev,j.scanDate||ev.scanDate,session,id);return uploadSurveyData(b.xml,b.EventControlID,session,FORM_RESTORATION)},
 addPending:item=>addPending({...item,...pendingOutageFields(item)}),
 removePending:async(id,localId)=>{for(const p of await getPending())if(p.outageId===id||p.id===localId)await removePending(p.id)},
});
export const snapshot=()=>engine.snapshot();
export function subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)}
export function startBatch(jobs,options){return engine.start(filterAppSavyJobs(jobs).map(j=>({...j,label:j.label||defaultLabel(j)})),options)}
export const resumeBatch=()=>engine.resume();
export const drainBatch=()=>engine.drain();
export const cancelBatch=()=>engine.cancel();
export const dismissBatch=()=>engine.dismiss();
export const PHASE_LABELS = {
  login: 'login …',
  outage: 'outage भेज रहे …',
  verify: 'server-verify …',
  wait: 'restoration प्रतीक्षा …',
  restoration: 'restoration भेज रहे …',
  check: 'session जाँच …',
  lookup: 'ID खोज रहे …',
  done: 'पूर्ण',
};

function defaultLabel(job) {
  if (job.kind === 'restoration') {
    const it = job.item || {};
    return `${it.feederName || it.feederId || '?'} ↩`;
  }
  const ev = job.ev || {};
  return `${ev.feederName || ev.feederId || '?'} ${String(ev.faultType || '').toUpperCase()}`;
}

/** अंतिम विवरण का गणित — कुल · ✓ पूरी · ⚠ आंशिक · ✗ विफल। */
export function summarizeResults(results) {
  const rs = results || [];
  let full = 0, partial = 0, failed = 0;
  for (const r of rs) {
    if (r.kind === 'event') {
      if (r.outageSaved) { r.restorationSaved ? full++ : partial++; } else failed++;
    } else {
      r.ok ? full++ : failed++;
    }
  }
  return { total: rs.length, full, partial, failed };
}

export function resultIcon(r) {
  return r.kind === 'event'
    ? (r.outageSaved
        ? (r.restorationSaved ? { icon: '✓', cls: 'text-emerald-600' } : { icon: '⚠', cls: 'text-amber-600' })
        : { icon: '✗', cls: 'text-rose-600' })
    : (r.ok ? { icon: '✓', cls: 'text-emerald-600' } : { icon: '✗', cls: 'text-rose-600' });
}



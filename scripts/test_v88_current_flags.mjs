import assert from 'node:assert/strict';
import {ERP_POINTS,ERP_CANONICAL_BY_KEY,buildErpText,toSapWebguiText,sanitizeGridZeroWords} from '../src/lib/erpTemplate.js';
import {erpGridManifest,safeCloudSample,suspectCurrentJobs,assembleCloudReadings} from '../src/lib/cloudGridOcr.js';
import {tripsFromRemarksTimeline} from '../src/lib/remarksTimeGuard.js';
import {normalizeRemarkEvent} from '../src/lib/remarksParser.js';
import {erpApprovalCandidate} from '../src/lib/erpReadingApproval.js';
for(const [key,max] of Object.entries({CUR_GOEL:30,CUR_TEHSIL:220,CUR_UNVAL:280,CUR_BASGAON:225,CUR_GAJPUR:250})){
 assert.equal(safeCloudSample({raw:String(max),confidence:.99},key).problem,'');
 assert.equal(safeCloudSample({raw:String(max+1),confidence:.99},key).problem,'current-limit-review');
 const jobs=erpGridManifest([7,8]).map(j=>({...j,box:{toDataURL:()=>''}})),primary=jobs.find(j=>j.key===key&&j.hour===7),samples={[primary.id]:{raw:String(max+1),confidence:.99}};
 const retry=suspectCurrentJobs(jobs,samples);assert.equal(retry.length,3);assert(retry.every(j=>j.key===key&&j.hour===7));
 const r=assembleCloudReadings(jobs,samples).find(r=>r.key===key&&r.hour===7);assert.equal(r.value,'');
}
for(const marker of ['B/D','S/D','-','ON','TRIP','OFF']){
 const keys=[...ERP_CANONICAL_BY_KEY.CUR_GAJPUR.fill,...ERP_CANONICAL_BY_KEY.CUR_GAJPUR.phaseSpread];
 const grid={7:Object.fromEntries(keys.map((k,i)=>[k,{v:i===0?marker:'55'}]))};
 const clean=sanitizeGridZeroWords(grid).grid;for(const key of keys)assert.equal(clean[7][key].v,'0');
 const txt=buildErpText('2026-10-12',grid,{hours:[7]}).text;assert(!txt.includes('[object Object]'));
}
const point=ERP_POINTS.find(p=>p.kind==='cur33');assert.throws(()=>buildErpText('2026-10-12',{7:{[point.key]:'401'}},{hours:[7]}),/400 A/);
buildErpText('2026-10-12',{7:{[point.key]:'400'}},{hours:[7]});
const raw=['1111','d','d',point.mp,'Current','10/12/2026','07:00:00','401','','','',''].join('\t');assert.throws(()=>toSapWebguiText(raw),/400 A/);
assert.equal(erpApprovalCandidate({key:'CUR_GAJPUR',value:'',suggested:'401'}),'');
const timeline=[['10:00','trip',.99,['unwal'],null,'Unwal tripped, flag unclear'],['10:15','restore',.99,['unwal'],null,'Unwal restored']];
const out=tripsFromRemarksTimeline(timeline);assert.equal(out.events.length,1);assert.equal(out.events[0].faultType,'unknown');
const ev=normalizeRemarkEvent(out.events[0]);assert(ev.requiresFaultChoice);assert.equal(ev.durationMins,15);
assert.equal(normalizeRemarkEvent({...ev,faultType:'oc'}).requiresFaultChoice,false);
console.log('v88: all feeder limits, same-hour three-phase retry, word-to-zero, hard TXT guard and unclear trip review passed.');

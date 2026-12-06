// Accounting until midnight is not evidence that supply was restored.
export const isCapacitorOutage=ev=>!!ev?.isCapBank||ev?.feederId==='cap_bank'||ev?.faultType==='cap';
export function hasRecordedRestoration(ev){
 const m=/^(\d{1,2}):(\d{2})$/.exec(String(ev?.endTime||''));
 if(!m||Number(m[2])>59||Number(m[1])>24||Number(m[1])===24&&Number(m[2])!==0)return false;
 if(ev.endAssumedDayEnd||ev.stationDayEnd||ev.timeEvidenceRule==='station-open-bd-sd-day-end')return false;
 return Number(m[1])!==24||ev.restorationTimeConfirmed===true;
}
export function pendingOutageFields(ev){
 const actual=hasRecordedRestoration(ev);
 return {endTime:actual?ev.endTime:null,durationMins:actual?ev.durationMins:null,
  endAssumedDayEnd:!actual&&!!ev.endTime,accountingEndTime:ev.endTime||null,accountingDurationMins:ev.durationMins,
  restorationTimeConfirmed:actual&&ev.restorationTimeConfirmed===true};
}
export function recordRestorationTime(item,time){
 const value={...item,endTime:time,endAssumedDayEnd:false,stationDayEnd:false,timeEvidenceRule:undefined,restorationTimeConfirmed:true};
 if(!hasRecordedRestoration(value))throw Error('वास्तविक बहाली का सही समय भरें।');
 return value;
}
export function filterAppSavyJobs(jobs){
 const seen=new Set(),kept=[];
 for(const job of jobs||[]){
  const ev=job?.kind==='restoration'?job.item:job?.ev;
  if(!ev||ev.requiresFaultChoice||ev.faultType==='unknown'||isCapacitorOutage(ev)||job.kind==='restoration'&&!hasRecordedRestoration(ev))continue;
  const key=job.kind==='restoration'?`restore|${ev.outageId||ev.id}`:`event|${job.scanDate}|${ev.feederId||ev.feederName}|${ev.startTime}`;
  if(seen.has(key))continue;seen.add(key);kept.push(job);
 }
 return kept;
}

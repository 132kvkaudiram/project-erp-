const time=r=>Date.parse(r?.savedAt||'')||0;
export function newerEventRecord(local,remote){
 const valid=r=>r&&Array.isArray(r.events)&&time(r)>0;
 if(!valid(local))return valid(remote)?remote:null;
 return !valid(remote)||time(local)>time(remote)?local:remote;
}
export function supplyCloudEnvelope(local,events,remote){
 const base=remote&&time(remote)>time(local)?remote:local;
 const selected=newerEventRecord(events,remote?.__remarkEvents);
 const payload={...base};delete payload.__remarkEvents;
 if(selected)payload.__remarkEvents=selected;
 return {payload,updatedAt:new Date(Math.max(time(base),time(selected))).toISOString()};
}

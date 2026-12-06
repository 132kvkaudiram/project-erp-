// Detect missing lifecycle interpretation from literal OCR, without inventing
// an event locally. Ordinary UFR/OC pairs never trigger this extra request.
export function needsComplexRemarksRepair(timeRows,events){
 const covered=new Set((events||[]).filter(e=>['bd','bdsd','sd','roasting'].includes(e.faultType)).map(e=>e.feederId));
 return (timeRows||[]).some(r=>{
  const quote=Array.isArray(r)?r[5]:r?.quote,ids=Array.isArray(r)?r[3]:r?.feederIds,confidence=Array.isArray(r)?r[2]:r?.confidence;
  return Number(confidence)>=.9&&/\b[bs]\s*\/?\s*d\b|shutdown|breakdown|शट\s*डाउन|रोस्टिंग/i.test(String(quote||''))&&Array.isArray(ids)&&ids.some(id=>id!=='cap_bank'&&!covered.has(id));
 });
}
export function complexRemarksRepairPrompt(feederMap){
 return `Read SAME remarks photo: repair ONLY missing S/D,B/D lifecycles. Station IDs: ${feederMap}. JSON {"events":[{"feederIds":["gajpur"],"faultType":"bd|bdsd|sd|roasting","startTime":"HH:MM","endTime":"HH:MM","restorationEnd":"dist|transco","remark":"literal evidence"}]}. One continuous trip→B/D→S/D→successful close is bdsd from first trip; bd if no S/D; planned no prior trip is sd. Written S/D taken-time starts sd unless a prior same-feeder trip makes bdsd. Direct S/D on already-dead feeder with no opening starts bdsd00:00. Return-only starts00:00(bdsd if fault attended,else sd). End at successful close/return, failed try never restoration. Taken/BD with no return anywhere ends24:00. Never merge later separate episodes. UFR Testing=sd Scheduled Rostering; weather opening=sd Emergency Rostering. (T)/Trans End=transco,else dist. Preserve literal times; do not infer ordinary OC/UFR trips,capacitor or132kV events. Empty events if none. Hindi/English both.`;
}

// Model output must not turn "S/D taken" into a restoration. This applies
// the existing station's open B/D/S/D day-end rule, using the literal timeline.
const sdTaken=q=>/\bs\s*\/?\s*d\b.{0,18}\btaken\b|shutdown\s+taken|शट\s*डाउन.{0,15}लिया/i.test(q);
const sdReturned=q=>/\bs\s*\/?\s*d\b.{0,18}\breturn(?:ed)?\b|shutdown.{0,18}return|शट\s*डाउन.{0,15}वापस/i.test(q);
const failed=q=>/not\s+(?:held|hold|closed)|tripped\s+again|failed/i.test(q);
const returned=r=>!failed(r.quote)&&!sdTaken(r.quote)&&(r.action==='restore'||sdReturned(r.quote)||/\bheld\b|\bhold\b|बहाल/i.test(r.quote));
const minutes=t=>{const m=/^(\d{1,2}):(\d{2})$/.exec(String(t));return m?Number(m[1])*60+Number(m[2]):NaN};
const literalRows=rows=>(rows||[]).map(r=>Array.isArray(r)?{time:r[0],action:r[1],confidence:r[2],ids:r[3],quote:String(r[5]||'')}:{time:r?.time,action:r?.action,confidence:r?.confidence,ids:r?.feederIds,quote:String(r?.quote||'')});
const carryIn=rows=>{
 const first=rows.findIndex(r=>sdReturned(r.quote));
 if(first<0||rows.slice(0,first).some(r=>r.action==='trip'||sdTaken(r.quote)))return null;
 let end=rows[first];
 for(const r of rows.slice(first+1)){if(r.action==='trip'||sdTaken(r.quote))break;if(returned(r))end=r}
 return {first:rows[first],end};
};
export function applyComplexStationRules(events,timeRows){
 const literal=literalRows(timeRows);
 return (events||[]).map(e=>{
  const rows=literal.filter(r=>Array.isArray(r.ids)&&r.ids.includes(e.feederId));
  if(!rows.length||rows.some(r=>Number(r.confidence)<.9)||!['bd','bdsd','sd','roasting'].includes(e.faultType))return e;
  const carry=carryIn(rows);
  if(carry&&minutes(e.startTime)<=minutes(carry.first.time)&&minutes(e.endTime)>=minutes(carry.first.time)){
   return {...e,startTime:'00:00',endTime:carry.end.time,durationMins:undefined,runMins:undefined,stationDayEnd:false,endAssumedDayEnd:false};
  }
  const index=rows.findIndex(r=>r.time===e.startTime);
  if(index<0)return {...e,lowConfidence:true,timeEvidenceMissing:true,timeEvidenceReason:'S/D/B/D की शुरुआत का समय टिप्पणी की समय सूची से नहीं मिला; फोटो से सुधारें।'};
  let previous=-1;for(let i=0;i<index;i++)if(returned(rows[i]))previous=i;
  const active=rows.slice(previous+1),startIndex=active.findIndex(r=>r.action==='trip'||sdTaken(r.quote));
  if(startIndex<0)return e;
  const lifecycle=active.slice(startIndex),start=lifecycle[0],end=lifecycle.slice(1).find(returned),sd=lifecycle.slice(0,end?lifecycle.indexOf(end)+1:undefined).some(r=>sdTaken(r.quote));
  if(end){
   if(start.time===e.startTime&&end.time===e.endTime)return e;
   return {...e,startTime:start.time,endTime:end.time,durationMins:undefined,runMins:undefined,stationDayEnd:false,endAssumedDayEnd:false};
  }
  return {...e,startTime:start.time,faultType:start.action==='trip'?(sd?'bdsd':e.faultType==='bdsd'?'bd':e.faultType):e.faultType,endTime:'24:00',durationMins:undefined,runMins:undefined,stationDayEnd:true};
 });
}
// A clear first S/D return is the operator-approved 00:00 carry-in rule. Add
// it only for a known station feeder, preserving photo quotes and review state.
export function addLiteralReturnOnlyEvents(events,timeRows,knownFeeders){
 const rows=literalRows(timeRows),out=[...(events||[])];
 for(const id of new Set(rows.flatMap(r=>Array.isArray(r.ids)?r.ids:[]))){
  if(!knownFeeders.has(id)||id==='cap_bank')continue;
  const scoped=rows.filter(r=>r.ids?.includes(id)),carry=carryIn(scoped);
  // A fully literal same-feeder planned shutdown needs no extra model call.
  // Keep it a reviewed draft and never replace a preceding trip/BD lifecycle.
  for(let i=0;i<scoped.length;i++){
   const start=scoped[i];if(!sdTaken(start.quote)||Number(start.confidence)<.9)continue;
   const prior=scoped.slice(0,i);let last=-1;prior.forEach((r,j)=>{if(returned(r))last=j});
   if(prior.slice(last+1).some(r=>r.action==='trip'||sdTaken(r.quote)))continue;
   const next=scoped.slice(i+1),stop=next.findIndex(r=>r.action==='trip'||sdTaken(r.quote));
   const end=(stop<0?next:next.slice(0,stop)).find(r=>sdReturned(r.quote)&&!failed(r.quote)&&Number(r.confidence)>=.9);
   if(!end||!Number.isFinite(minutes(start.time))||!Number.isFinite(minutes(end.time)))continue;
   if(out.some(e=>e.feederId===id&&minutes(e.startTime)<=minutes(start.time)&&minutes(e.endTime)>=minutes(end.time)))continue;
   out.push({feederId:id,faultType:'sd',startTime:start.time,endTime:end.time,restorationEnd:'dist',remark:start.quote+' → '+end.quote,lowConfidence:true,stationLiteralShutdown:true});
  }
  if(!carry||scoped.some(r=>Number(r.confidence)<.9)||out.some(e=>e.feederId===id&&e.startTime==='00:00'&&e.endTime===carry.end.time))continue;
  const quote=carry.first.quote;
  out.push({feederId:id,faultType:/\bb\s*\/?\s*d\b|fault|attend|फाल्ट/i.test(quote)?'bdsd':'sd',startTime:'00:00',endTime:carry.end.time,restorationEnd:'dist',remark:quote,lowConfidence:true,stationReturnOnly:true});
 }
 return out;
}

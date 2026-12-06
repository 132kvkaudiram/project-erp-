import {needsNumericZeroReview} from './numericZeroReview.js';

// Revisit suspicious numbers, not all readings. Missing responses already have
// their own bounded recovery and 33 kV current has a mandatory R/Y/B check.
export function reviewErpTemporalReadings(readings){
 return readings.map(reading=>{
  if(!/^(?:OIL|WIND)_TF[12]$/.test(reading.key)||reading.value===''||reading.value==null||reading.operatorApproval||reading.status==='edited'||reading.temperatureEstimate)return reading;
  const nearby=steps=>steps.map(step=>readings.find(r=>r.key===reading.key&&Number(r.hour)===Number(reading.hour)+step&&r.value!==''&&r.value!=null&&!r.temperatureEstimate)).filter(Boolean);
  const value=Number(reading.value),beforeRows=nearby([-1,-2]),afterRows=nearby([1,2]);
  const pair=beforeRows.flatMap(a=>afterRows.map(b=>[Number(a.value),Number(b.value)])).find(([before,after])=>
   [value,before,after].every(Number.isFinite)&&Math.abs(before-after)<=4&&Math.abs(value-before)>=8&&Math.abs(value-after)>=8&&(value-before)*(value-after)>0);
  // A temperature spike is evidence to recheck the photo, never evidence of
  // what the temperature should be. Do not apply this to electrical load.
  if(pair){const [before,after]=pair;
   return {...reading,value:'',suggested:String(reading.value),status:'temperature-time-review',reason:`पिछले/अगले घंटे ${before}/${after}°C हैं; ${value}°C का अचानक अंतर मूल फोटो से जाँचें।`};
  }
  return reading;
 });
}
export function planErpAccuracyReview(jobs,readings,samples,{maxPages=2,pageSize=12,isCurrent=()=>false}={}){
 const issues=new Set(readings.filter(r=>r.value===''&&!r.operatorApproval).map(r=>`${r.hour}:${r.key}`));
 const powerIssues=new Set(readings.filter(r=>/^(MVA|LOAD)_TF[12]$/.test(r.key)&&r.value===''&&r.suggested!=='').map(r=>`${r.hour}:${r.key}`));
 const priority=j=>2*Number(powerIssues.has(`${j.hour}:${j.key}`))+Number(needsNumericZeroReview(samples[j.id]));
 const selected=jobs.filter(j=>{
  const s=samples[j.id];
  return issues.has(`${j.hour}:${j.key}`)&&!isCurrent(j.key)&&s&&!s.accuracyChecked&&!s.currentRecheck&&
   typeof s.raw==='string'&&s.raw.trim()!==''&&!['recheck-conflict','duplicate-id'].includes(s.problem);
 }).sort((a,b)=>priority(b)-priority(a));
 const pages=[];for(let i=0;i<selected.length&&pages.length<Math.max(0,Math.min(2,maxPages));i+=pageSize)pages.push(selected.slice(i,i+pageSize));
 return pages;
}

import {needsNumericZeroReview} from './numericZeroReview.js';

// Revisit suspicious numbers, not all readings. Missing responses already have
// their own bounded recovery and 33 kV current has a mandatory R/Y/B check.
export function reviewErpTemporalReadings(readings){
 return readings.map(reading=>{
  // A dash can be captured as a short 1-like stroke. Do not let repeated
  // weak provider transcription turn an isolated low bank current between
  // two explicit OFF/dash hours into an automatically accepted value.
  if(reading.key==='CUR_CAP'&&Number(reading.value)>0&&Number(reading.value)<=3&&!reading.operatorApproval&&reading.status!=='edited'){
   const off=step=>readings.some(r=>r.key==='CUR_CAP'&&Number(r.hour)===Number(reading.hour)+step&&String(r.value)==='0'&&r.status==='written-zero'&&r.zeroMarker);
   if(off(-1)&&off(1))return {...reading,value:'',suggested:String(reading.value),status:'current-marker-review',reason:'आसपास के दोनों घंटे में स्पष्ट बंद/डैश है। बीच का छोटा अंक मूल फोटो में डैश से मिलाएँ।'};
  }
  // Two transformer-side voltage boxes supply the same station bus. When
  // they disagree and the less confident reading is marginal, ask for a
  // targeted reread rather than deriving or copying a voltage.
  if(/^V33_TF[12]$/.test(reading.key)&&reading.value!==''&&reading.value!=null&&!reading.operatorApproval&&reading.status!=='edited'){
   const other=readings.find(r=>r.hour===reading.hour&&r.key===(reading.key==='V33_TF1'?'V33_TF2':'V33_TF1')&&r.value!==''&&r.value!=null);
   const confidence=r=>r.evidence?.find(e=>e.col===r.anchorCol)?.confidence;
   if(other&&Number(other.value)!==Number(reading.value)&&confidence(reading)<.90&&confidence(other)>=.90)
    return {...reading,value:'',suggested:String(reading.value),status:'voltage-pair-review',reason:'दोनों 33 kV वोल्टेज में अंतर है। कम भरोसे वाले मूल बॉक्स को दोबारा पढ़ें।'};
  }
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
  // A subtle handwritten substitution (46 -> 48) may be well within range.
  // Only immediate, independently photographed matching neighbours and a
  // marginal transcription justify this extra recheck. Never interpolate it.
  const confidence=r=>r.evidence?.find(e=>e.col===r.anchorCol)?.confidence;
  const before=beforeRows[0],after=afterRows[0];
  if(before&&after&&Number(before.hour)===Number(reading.hour)-1&&Number(after.hour)===Number(reading.hour)+1&&
    confidence(reading)<=.90&&confidence(before)>=.90&&confidence(after)>=.90&&
    Number(before.value)===Number(after.value)&&Math.abs(value-Number(before.value))>=2)
   return {...reading,value:'',suggested:String(reading.value),status:'temperature-time-review',reason:'आसपास के दोनों स्पष्ट तापमान समान हैं; कम भरोसे वाला अंक मूल फोटो से जाँचें।'};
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

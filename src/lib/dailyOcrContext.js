import {buildDailyReadingPattern,diagnoseDailyPattern} from './dailyReadingPattern.js';
// Per-meter hints come from saved readings or explicit operator settings.
// They never supply replacement OCR digits.
const numeric=v=>v!==null&&v!==undefined&&String(v).trim()!==''&&/^\d+(\.\d+)?$/.test(String(v));
const decimals=v=>(String(v).split('.')[1]||'').length;
function historyDay(value){
 const m=String(value||'').match(/^(\d{2})-(\d{2})-(\d{4})$/);if(!m)return null;
 const time=Date.UTC(+m[3],+m[2]-1,+m[1]);
 return new Date(time).toISOString().slice(0,10)===`${m[3]}-${m[2]}-${m[1]}`?time:null;
}
export const METER_DP_SETTINGS='kauriram_meter_decimal_places_v1';
export function withDailyFormContext(context={},rows=[],existing={}){
 const out={...context};
 for(const row of rows){const p=existing[row.key]?.prev;out[row.key]={dp:null,...context[row.key],formPrevious:numeric(p)?String(p):null}}
 return out;
}
export function buildDailyMeterContext(rows,records,previousDate,overrides={}){
  const context={};
  const end=historyDay(previousDate),priorRecords=records.filter(record=>{
    const date=historyDay(record?.date);return end!==null&&date!==null&&date<=end;
  });
  for(const row of rows){
    const values=[],dayPrecision=new Map();
    for(const record of priorRecords){
      const observed=[record?.rows?.[row.key]?.prev,record?.rows?.[row.key]?.curr].filter(numeric);
      values.push(...observed);
      if(observed.length)dayPrecision.set(record.date,Math.max(dayPrecision.get(record.date)??0,...observed.map(decimals)));
    }
    // Previous/current and duplicate records from one day are one precision
    // observation. Preserve trailing-zero evidence, but a lone high-precision
    // typo must not override precision supported by other distinct days.
    const support=new Map();for(const dp of dayPrecision.values())support.set(dp,(support.get(dp)||0)+1);
    const supported=[...support].filter(([,days])=>days>=2).map(([dp])=>dp);
    const inferred=supported.length?Math.max(...supported):dayPrecision.size===1?[...dayPrecision.values()][0]:null;
    const override=overrides[row.key];
    const explicit=override!==''&&override!==null&&override!==undefined&&Number.isInteger(Number(override))&&Number(override)>=0&&Number(override)<=6;
    const dp=explicit?Number(override):inferred;
    const anchor=priorRecords.find(r=>r.date===previousDate)?.rows?.[row.key]?.curr;
    context[row.key]={dp,source:explicit?'operator':values.length?'saved-history':'unknown',previous:numeric(anchor)?String(anchor):null,previousDate,observations:values.length,pattern:buildDailyReadingPattern(row.key,priorRecords,previousDate,dp)};
  }
  return context;
}
export async function loadDailyMeterContext(rows,dateIso){
  const {getDay}=await import('./db.js');
  const {inputToDDMMYYYY,prevDay}=await import('./dateUtils.js');
  const date=inputToDDMMYYYY(dateIso);if(!date)return {};
  let d=date;const records=[];
  for(let n=0;n<15;n++){const record=await getDay(d);if(record?.rows)records.push({...record,date:d});d=prevDay(d)}
  let overrides={};try{overrides=JSON.parse(localStorage.getItem(METER_DP_SETTINGS)||'{}')}catch{}
  return buildDailyMeterContext(rows,records,prevDay(date),overrides);
}
export function dailyContextPrompt(rows,context={}){
  return rows.map(row=>{const hint=context[row.key];if(!hint)return '';const form=numeric(hint.formPrevious);return `${row.key}: expected decimal places=${hint.dp??'unknown'} (${hint.source??'unknown'}); ${form?'form previous':"previous day's current"}=${form?hint.formPrevious:hint.previous??'unknown'}.`;}).filter(Boolean).join('\n');
}
export function checkDailyMeterContext(readings,context={}, {literal=false}={}){
  const out=readings.map(r=>({...r}));
  const hold=(r,status,reason)=>{if(r.value==='')return;r.suggested=r.value;r.value='';r.status=status;r.reason=reason};
  for(const r of out){
    const hint=context[r.key];if(!hint||!numeric(r.value))continue;
    if(r.field!=='diff'&&hint.dp!==null){
      const dp=decimals(r.value);
      // A numeric store may omit trailing zeros: 12.3 and 12.300 agree.
      if(literal?dp!==hint.dp:dp>hint.dp||hint.dp>0&&dp===0&&Number(r.value)!==0)hold(r,'meter-decimal-review',`इस मीटर की दशमलव जगह ${hint.dp} (${hint.source==='operator'?'आपकी सेटिंग':'पिछले रिकॉर्ड'}) है। फोटो में बिंदु/अंक जाँचें; अपने-आप बिंदु नहीं लगाया गया।`);
    }
  }
  for(const key of new Set(out.map(r=>r.key))){
    const hint=context[key],p=out.find(r=>r.key===key&&r.field==='prev'),c=out.find(r=>r.key===key&&r.field==='curr');
    // Current-only crops use the form's already-filled previous reading. The
    // baseline is validation context, never an OCR result or replacement digit.
    const base=hint?.formPrevious??hint?.previous;
    if(!numeric(p?.value)&&c&&numeric(c.value)&&numeric(base)){
      if(Number(c.value)<Number(base)||String(base).includes('.')&&!c.value.includes('.')&&Number(c.value)>Number(base)*10)
        hold(c,'check-decimal-or-order',`वर्तमान reading ${c.value}, भरी पिछली reading ${base} से नहीं मिलती। अंक/दशमलव और तारीख जाँचें।`);
    }
    if(!hint||!numeric(base)||!p||!numeric(p.value))continue;
    const tolerance=.5*Math.pow(10,-(hint.dp??decimals(base)));
    if(Math.abs(Number(p.value)-Number(base))>tolerance+1e-9){
      const status=numeric(hint.formPrevious)?'previous-form-mismatch':'previous-day-mismatch';
      const reason=`फोटो की पिछली reading ${p.value}, ${numeric(hint.formPrevious)?'फॉर्म में भरी पिछली':`${hint.previousDate} की सेव वर्तमान`} ${base} से नहीं मिलती। तारीख, मीटर और फोटो जाँचें।`;
      hold(p,status,reason);if(c)hold(c,status,reason);
    }
  }
  for(const r of out){const raw=r.value!==''?r.value:r.suggested,review=diagnoseDailyPattern(raw,r.field,r.key,context,out);if(review)r.patternReview=review;}
  return out;
}

const numeric=v=>v!==null&&v!==undefined&&/^\d+(?:\.\d+)?$/.test(String(v));
function day(value){const m=String(value||'').match(/^(\d{2})-(\d{2})-(\d{4})$/);if(!m)return null;const t=Date.UTC(+m[3],+m[2]-1,+m[1]);return new Date(t).toISOString().slice(0,10)===`${m[3]}-${m[2]}-${m[1]}`?t/86400000:null;}
const median=values=>{const a=[...values].sort((x,y)=>x-y),i=Math.floor(a.length/2);return a.length%2?a[i]:(a[i-1]+a[i])/2;};
// A statistical hint from saved cumulative meters, never a replacement digit.
// Stop at resets/meter replacements and ignore same-day or future records.
export function buildDailyReadingPattern(key,records,previousDate,dp){
 const end=day(previousDate);if(end===null)return null;
 const byDay=new Map();for(const r of records){const d=day(r?.date),v=r?.rows?.[key]?.curr;if(d!==null&&d<=end&&d>=end-14&&numeric(v)&&!byDay.has(d))byDay.set(d,Number(v));}
 const series=[...byDay].sort((a,b)=>a[0]-b[0]);if(series.at(-1)?.[0]!==end)return null;
 let steps=[];for(let i=1;i<series.length;i++){const days=series[i][0]-series[i-1][0],delta=series[i][1]-series[i-1][1];if(days>3||delta<0){steps=[];continue}steps.push(delta/days);}
 if(steps.length<3)return null;
 const center=median(steps),mad=median(steps.map(v=>Math.abs(v-center))),unit=10**-Math.max(0,Math.min(6,Number.isInteger(dp)?dp:3));
 // Broad diagnostic range tolerates real changes in loading; it is not a
 // station limit and must not automatically clear or create a reading.
 const spread=Math.max(center*.75,4*mad,unit*3),min=Math.max(0,center-spread),max=center+spread;
 return {samples:steps.length,median: center,min,max,lastValue:series.at(-1)[1],previousDate,dp:Number.isInteger(dp)?dp:null};
}
export function diagnoseDailyPattern(raw,field,targetKey,context={},rows=[]){
 if(!numeric(raw))return null;
 const value=Number(raw),matches=[];let target=null;
 for(const [key,hint] of Object.entries(context)){
  const p=hint.pattern,base=hint.formPrevious??hint.previous;if(!p||!numeric(base))continue;
  const dp=(String(raw).split('.')[1]||'').length,precision=hint.dp===null||hint.dp===undefined||dp===hint.dp;
  const delta=value-Number(base),unit=10**-(hint.dp??3);
  const fits=precision&&(field==='prev'?Math.abs(delta)<=unit*.51:delta>=p.min-unit*.51&&delta<=p.max+unit*.51);
  const candidate={key,label:rows.find(r=>r.key===key)?.label||key,delta,fit:fits,precision,samples:p.samples,min:p.min,max:p.max};
  if(key===targetKey)target=candidate;if(fits)matches.push(candidate);
 }
 if(!target&&!matches.length)return null;
 const fmt=n=>Number(n.toFixed(6)).toString();
 const range=target?`${target.samples} पुराने अंतर: रोज लगभग ${fmt(target.min)}–${fmt(target.max)} बढ़त। `:'';
 const status=matches.length>1?'ambiguous':target?.fit?'matches':matches.length?'other-meter-match':target?'outside-pattern':'unknown';
 const message=range+(status==='ambiguous'?`यह अंक ${matches.length} मीटरों के पैटर्न से मिलता है (${matches.slice(0,3).map(m=>m.label).join(', ')})। तीर/नाम से पुष्टि करें।`:status==='matches'?'यह अंक इसी मीटर के पिछले रिकॉर्ड से मेल खाता है; फोटो का स्रोत भी जाँचें।':status==='other-meter-match'?`अंक ${matches.map(m=>m.label).join(', ')} के पैटर्न से मिलता है। अपने-आप वहाँ नहीं भेजा गया; सही बॉक्स/तीर जाँचें।`:'अंक इस मीटर की सामान्य बढ़त/दशमलव से अलग है। असामान्य खपत, meter reset या गलत बॉक्स की जाँच करें।');
 return {status,message,matches,target,diagnosticOnly:true};
}

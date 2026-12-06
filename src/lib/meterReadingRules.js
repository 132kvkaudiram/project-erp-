// Shared by offline and cloud energy meters. A mismatch is a review request,
// never permission to move a decimal or invent a missing digit.
export function dailyGridFields(cal){
 // New crops read Previous + Present together. Legacy saved crops remain
 // readable; the UI asks to recrop them before a fresh scan.
 if(cal.xs.length===2)return ['curr'];
 if(cal.xs.length===3)return ['prev','curr'];
 if(cal.xs.length===4)return ['prev','curr','diff'];
 throw Error('पिछली और वर्तमान reading के दोनों कॉलम साथ चुनें।');
}
export function dailyMissingPreviousKeys(rows,existing={}){
 return rows.filter(row=>{const p=existing[row.key]?.prev;return p===null||p===undefined||!/^\d+(\.\d+)?$/.test(String(p).trim())}).map(row=>row.key);
}
export function dailyFieldsForRow(cal,key){
 // The current UI requires an explicit click before Previous is OCR'd.
 // Keep physical column indices intact: current still occupies column 1 in
 // a two-column grid, even when column 0 is excluded from every AI request.
 if(typeof cal.dailyReadPrevious==='boolean')return dailyGridFields(cal).filter(field=>field==='curr'||(field==='prev'&&cal.dailyReadPrevious));
 return dailyGridFields(cal).filter(field=>field!=='prev'||cal.dailyReadBoth||!Array.isArray(cal.dailyPreviousKeys)||cal.dailyPreviousKeys.includes(key));
}
export function withDailyOcrSelection(cal,readPrevious=false,missingPrevious=[]){
 return {...cal,dailyReadPrevious:readPrevious===true,dailyPreviousKeys:readPrevious===true?[...missingPrevious]:[]};
}
export function requireDailyPrevious(readings,keys=[]){
 return readings.map(c=>{
  if(c.field!=='curr'||c.value===''||!keys.includes(c.key))return c;
  const p=readings.find(r=>r.key===c.key&&r.field==='prev');
  return p?.value!==undefined&&p.value!==''?c:{...c,value:'',suggested:c.value,status:'previous-required',reason:'पिछली reading फॉर्म और OCR दोनों में खाली/अस्पष्ट है। सही पिछली reading भी दर्ज करें; अन्तर अभी नहीं निकलेगा।'};
 });
}
export function checkDailyMeterPairs(readings){
 const out=readings.map(c=>({...c}));for(const key of new Set(out.map(c=>c.key))){
  const p=out.find(c=>c.key===key&&c.field==='prev'),c=out.find(c=>c.key===key&&c.field==='curr'),d=out.find(c=>c.key===key&&c.field==='diff');if(!p?.value||!c?.value)continue;
  const decimal=v=>(v.split('.')[1]||'').length;
  const mismatch=d?.value!==''&&d?.value!==undefined&&Math.abs(Number(c.value)-Number(p.value)-Number(d.value))>Math.pow(10,-decimal(d.value));
  if(Number(c.value)<Number(p.value)||p.value.includes('.')&&!c.value.includes('.')&&Number(c.value)>Number(p.value)*10||mismatch)for(const value of [p,c]){value.suggested=value.value;value.value='';value.status=mismatch?'written-difference-mismatch':'check-decimal-or-order';value.reason=mismatch?'फोटो के लिखे अन्तर से पिछली/वर्तमान नहीं मिलते; दोनों के अंक और दशमलव जाँचें।':'पिछली/वर्तमान के अंक और दशमलव फोटो से जाँचें।';}
 }
 return out;
}

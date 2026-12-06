const tripWord=/\b(?:trip(?:p?ed|p?ing)?|trifed)\b|ट्रिप|त्रिप/i;
const restoreWord=/\b(?:held|hold|restor\w*|closed|charged)\b|बहाल|चालू|वापस/i;
const groupWord=/\b(?:above|all)\b|सभी|उपरोक्त/i;
const timeKey=s=>String(s||'').replace('.',':').replace(/^(\d):/,'0$1:');
export function isAlarmTimestamp(quote,time){
 const matches=String(quote||'').matchAll(/alarm(?:(?!\b(?:held|restor\w*|closed|charged)\b)[^\n;]){0,60}?(\d{1,2}[:.]\d{2})/ig);
 return [...matches].some(m=>timeKey(m[1])===timeKey(time));
}
export function normalizeRemarksTimeRows(rows,normalizeFeeder){
 let group=[],groupConfidence=0;
 return (Array.isArray(rows)?rows:[]).map(raw=>{
  const r=Array.isArray(raw)?{time:raw[0],action:raw[1],confidence:raw[2],feeders:raw[3],faultType:raw[4],quote:raw[5]}:{...raw,feeders:raw?.feederIds??raw?.feederId};
  const quote=String(r.quote||''),source=Array.isArray(r.feeders)?r.feeders:r.feeders?[r.feeders]:[];
  let ids=[...new Set(source.map(id=>normalizeFeeder(id)?.id||String(id)))],action=String(r.action||'').toLowerCase(),confidence=Number(r.confidence)||0,faultType=r.faultType??null;
  const referred=groupWord.test(quote);
  if(tripWord.test(action))action='trip';
  if(action==='other'&&tripWord.test(quote)&&!restoreWord.test(quote))action='trip';
  const failed=/not\s+(?:held|hold|closed)|tripped\s+again|failed|नहीं\s*(?:टिका|चला)/i.test(quote);
  const taken=/\bs\s*\/?\s*d\b.{0,18}\btaken\b|shutdown\s+taken|शट\s*डाउन.{0,15}लिया/i.test(quote);
  if(!action.startsWith('cap_')&&!failed&&/\bheld\b|\bhold\s+on\b|close\s+on\s+hold|बहाल/i.test(quote))action='restore';
  if(!action.startsWith('cap_')&&taken&&!/\bheld\b|बहाल/i.test(quote))action='other';
  if(['trip','restore'].includes(action)&&isAlarmTimestamp(quote,r.time))action='other';
  if(action==='restore'&&/alarm/i.test(quote)&&!restoreWord.test(quote))action='other';
  // A literal Cap/Bank identifies the capacitor even if a model tags its
  // 10 MVAR rating as a 10 MVA transformer. Bare ratings are insufficient.
  if(['cap_on','cap_off'].includes(action)&&source.length<=1&&/\bcap(?:acitor)?\s*[/.-]?\s*bank\b|कैपेसिटर|कैपेसिटर\s*बैंक/i.test(quote)){
   ids=['cap_bank'];
   // A model can reverse the action enum while transcribing the operator's
   // words correctly. Literal breaker operation wins; ambiguous/negated text
   // stays for review. Never infer the time from this classification.
   const on=/\bclos(?:e|ed)\b|\bcharged\b|\bON\b|लगाया|चालू/i.test(quote);
   const off=/\bopen(?:ed)?\b|\bOFF\b|खोला|खोलने/i.test(quote);
   if(!failed&&!/\b(?:not|no|never)\b|नहीं/i.test(quote)&&on!==off)action=on?'cap_on':'cap_off';
  }
  if(action==='trip'&&/O\s*\/\s*C\s*(?:[-+&/]|and)\s*E\s*\/\s*F/i.test(quote))faultType='ocef';
  if(!ids.length&&action==='restore'&&referred&&group.length){ids=[...group];confidence=Math.min(confidence,groupConfidence)}
  if(source.length&&!referred&&!action.startsWith('cap_')){
   group=source.map(id=>normalizeFeeder(id)?.id).filter(id=>id&&id!=='cap_bank');
   if(group.length!==source.length)group=[];
   groupConfidence=confidence;
  }else if(action==='trip'&&!ids.length){group=[];groupConfidence=0}
  return [r.time,action,confidence,ids,faultType,quote];
 });
}

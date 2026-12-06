const numeric=value=>value!==null&&value!==undefined&&/^\d{1,12}(?:\.\d{1,6})?$/.test(String(value).trim())&&Number.isFinite(Number(value))?String(value).trim():'';
export function dailyApprovalCandidate(cell){
 if(!['prev','curr'].includes(cell.field))return '';
 const value=numeric(cell.value);
 // An intentional empty/manual edit must never restore a previous suggestion.
 return value||cell.status==='edited'?value:numeric(cell.suggested);
}
export function needsDailyApproval(cell){
 return !!dailyApprovalCandidate(cell)&&!cell.operatorApproval&&!cell.correctionApproval&&cell.status!=='edited'&&(!numeric(cell.value)||/review|conflict|mismatch|check-|weak|suspect/.test(cell.status||''));
}
// Explicit user confirmation accepts only the number already visible in the
// input/placeholder. Never derive a value from raw alternatives or history.
export function approveDailyReadings(readings,{indices,at=Date.now()}={}){
 const chosen=indices?new Set(indices):null;
 return readings.map((cell,index)=>{
  if(chosen&&!chosen.has(index)||!needsDailyApproval(cell))return cell;
  const value=dailyApprovalCandidate(cell),fromSuggestion=!numeric(cell.value);
  return {...cell,value,status:'operator-approved',correctionNeeded:false,
   operatorApproval:{at,value,originalStatus:cell.status,fromSuggestion,kind:cell.correction?'correction':fromSuggestion?'suggestion':'reading',reason:cell.reason||''}};
 });
}

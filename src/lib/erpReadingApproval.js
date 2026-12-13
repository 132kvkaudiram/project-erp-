import {OFFLINE_FIELDS,applyReferencePhaseEstimates,referenceColumn} from './offlineGrid.js';
import {applyStationTemperatureEstimates} from '../config/erpStationRules.js';
import {erpZeroMarker,ERP_CANONICAL_BY_KEY} from './erpTemplate.js';
import {suggestStationMva,transformerPowerReviewLimit,reviewImpossibleMwOverMva} from './transformerPower.js';

const numeric=(cell,value)=>{
 if(value===null||value===undefined)return '';
 if(ERP_CANONICAL_BY_KEY[cell.key]?.kind==='cur33'&&Number(value)>400)return '';
 if(erpZeroMarker(value,cell.key))return '0';
 const text=String(value).trim(),pattern=transformerPowerReviewLimit(cell.key)?/^\d+(?:\.\d+)?$/:/^\d+$/;
 return pattern.test(text)&&Number.isFinite(Number(text))?text:'';
};
export function erpApprovalCandidate(cell){
 const rating=transformerPowerReviewLimit(cell.key);
 if(rating!==null&&Number(cell.suggested)>rating)return '';
 const value=numeric(cell,cell.value);
 // Clearing a value is an intentional edit; do not restore its old suggestion.
 if(value||cell.status==='edited')return value;
 return numeric(cell,cell.suggested);
}
export function needsErpApproval(cell){
 return !!erpApprovalCandidate(cell)&&!cell.operatorApproval&&cell.status!=='edited'&&(
  cell.value===''||cell.value===null||cell.value===undefined||!!cell.temperatureEstimate||!!cell.estimatedCols?.length||
  /review|conflict|range|station-|low-|suspect/.test(cell.status||'')
 );
}
/** Call only from the user's explicit review/accept action. No inference from
 * raw model alternatives: only the numeric suggestion visible in the UI. */
export function approveErpReadings(readings,{indices,at=Date.now()}={}){
 const chosen=indices?new Set(indices):null;
 const physicallyChecked=reviewImpossibleMwOverMva(readings);
 const approved=physicallyChecked.map((cell,index)=>{
  if(chosen&&!chosen.has(index)||!chosen&&cell.status==='station-load-ratio'||!needsErpApproval(cell))return cell;
  const value=erpApprovalCandidate(cell),field=OFFLINE_FIELDS.find(f=>f.key===cell.key);
  const candidates=field?.cols||[],matching=(cell.evidence||[]).find(e=>candidates.includes(e.col)&&numeric(cell,e.text)===value);
  const anchorCol=candidates.includes(cell.anchorCol)?cell.anchorCol:matching?.col??referenceColumn(cell.key);
  const fromSuggestion=cell.value===''||cell.value===null||cell.value===undefined;
  const zeroMarker=erpZeroMarker(fromSuggestion?cell.suggested:cell.value,cell.key)||cell.zeroMarker;
  const reference=fromSuggestion&&cell.phaseReferenceCandidate&&cell.phaseReferenceCandidate.anchorCol===anchorCol&&cell.phaseReferenceCandidate.observedB===value?cell.phaseReferenceCandidate:null;
  return {...cell,value,status:cell.temperatureEstimate?'temperature-estimated':'operator-approved',anchorCol,...(value==='0'&&zeroMarker?{zeroMarker}:{}),
   operatorApproval:{at,value,originalStatus:cell.status,fromSuggestion,kind:cell.temperatureEstimate||cell.mvaEstimate||cell.powerEstimate?'estimate':fromSuggestion?'suggestion':'reading',reason:cell.reason||''},
   ...(field?.cols.length===3?{phaseValues:{...cell.phaseValues,[anchorCol]:value,...(reference?{[reference.unclearCol]:reference.estimatedY}:{})},...(reference?{estimatedCols:[reference.unclearCol]}:{})}:{}),
  };
 });
 // The explicit action also fills absent companions of a manually corrected
 // anchor. Existing real/manual phase values are preserved by the phase rule.
 const phased=approved.map((cell,index)=>(!chosen||chosen.has(index))&&numeric(cell,cell.value)?applyReferencePhaseEstimates([cell])[0]:cell);
 return suggestStationMva(applyStationTemperatureEstimates(phased));
}

export function refreshedApprovalCoverage(result,readings){
 const checked=result?.mode==='erp'?reviewImpossibleMwOverMva(readings):readings;
 return {...result,readings:checked,...(result.coverage?{coverage:{...result.coverage,
  acceptedReadings:checked.filter(c=>c.value!==''&&c.value!==null&&c.value!==undefined).length,
  reviewReadings:checked.filter(c=>c.value===''||c.value===null||c.value===undefined).length,
  estimatedReadings:checked.filter(c=>c.temperatureEstimate||(c.mvaEstimate||c.powerEstimate)&&c.operatorApproval).length,
 }}:{})};
}

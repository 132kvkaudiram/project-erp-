// Owner's station plausibility checks, supplied 14-Oct-2026. These are review
// rules, not universal transformer limits. The separately exported temperature
// estimator implements the owner's explicit rule and labels every derived value.
import {erpCurrentReviewReason} from '../lib/erpCurrentLimits.js';
export const ERP_STATION_RULES=Object.freeze({
 temperatureMin:30,tf1TemperatureMax:60,tf2TemperatureMax:68,
 tf1OilWindingGapMax:3,tf2OilWindingGapMax:5,
 loadRatioExpected:2,loadRatioTolerance:.2,
 currentRatioExpected:2,currentPairDeltaMax:3,
 voltage132Min:123,voltage132Max:146,voltage33Min:31,voltage33NormalMin:32,voltage33Max:36,
 phase132Tolerance:3,phase132VoltageTolerance:1,
 phase33CurrentTolerance:1,
});
const loadRatioLow=ERP_STATION_RULES.loadRatioExpected*(1-ERP_STATION_RULES.loadRatioTolerance);
const loadRatioHigh=ERP_STATION_RULES.loadRatioExpected*(1+ERP_STATION_RULES.loadRatioTolerance);
export function transformerLoadRatioIssue(first,second){
 const tf63=Number(first),tf40=Number(second);
 if(!Number.isFinite(tf63)||!Number.isFinite(tf40)||tf63<=0||tf40<=0)return false;
 const ratio=tf63/tf40;
 return ratio<loadRatioLow-1e-9||ratio>loadRatioHigh+1e-9;
}
export function stationTemperatureBounds(key){
 if(/^(OIL|WIND)_TF1$/.test(key))return [ERP_STATION_RULES.temperatureMin,ERP_STATION_RULES.tf1TemperatureMax];
 if(/^(OIL|WIND)_TF2$/.test(key))return [ERP_STATION_RULES.temperatureMin,ERP_STATION_RULES.tf2TemperatureMax];
 return null;
}
export function stationTemperatureOk(key,value){
 const b=stationTemperatureBounds(key);return !b||(/^\d+$/.test(String(value).trim())&&Number.isFinite(Number(value))&&Number(value)>=b[0]&&Number(value)<=b[1]);
}
/** Fill only a missing counterpart from one actual temperature. Existing
 * estimates are first removed, so edits refresh them and estimates never chain.
 * Pixels, raw text and suggested OCR remain on the derived row for review. */
export function applyStationTemperatureEstimates(readings){
 const estimated=c=>!!c.temperatureEstimate||c.status==='temperature-estimated';
 const empty=v=>v===''||v===null||v===undefined;
 const actual=c=>c&&!estimated(c)&&!empty(c.value)&&stationTemperatureBounds(c.key)&&stationTemperatureOk(c.key,c.value)&&(
  ['single','ok','edited','operator-approved'].includes(c.status)||(c.evidence||[]).some(e=>typeof e.confidence==='number'&&e.confidence>=.9)
 );
 const result=readings.map(c=>{
  if(!stationTemperatureBounds(c.key)||!estimated(c)||c.operatorApproval)return {...c};
  const {temperatureEstimate,...rest}=c;
  return {...rest,value:'',status:'unread',reason:'तापमान का अनुमान हटाया गया; साफ वास्तविक संदर्भ reading चाहिए।'};
 });
 for(const hour of new Set(result.map(c=>c.hour)))for(const tf of [1,2]){
  const oil=result.find(c=>c.hour===hour&&c.key===`OIL_TF${tf}`),wind=result.find(c=>c.hour===hour&&c.key===`WIND_TF${tf}`);
  if(!oil||!wind)continue;
  const oilActual=actual(oil),windActual=actual(wind);
  if(oilActual===windActual)continue;
  const source=oilActual?oil:wind,target=oilActual?wind:oil,gap=tf===1?3:4,delta=oilActual?-gap:gap;
  if(!empty(target.value)||target.status==='transformer-power-column-review')continue;
  const value=Number(source.value)+delta;
  if(!stationTemperatureOk(target.key,value))continue;
  target.value=String(value);target.status='temperature-estimated';
  target.temperatureEstimate={referenceKey:source.key,referenceValue:String(source.value),delta,gap,method:'station-rule'};
  target.reason=`${tf===1?'63':'40'} MVA T/F: ${source.key.startsWith('OIL')?'Oil':'Winding'} की वास्तविक reading ${source.value}°C ${delta<0?'−':'+'} ${gap}°C से ${target.key.startsWith('OIL')?'Oil':'Winding'} ${value}°C अनुमानित है। फोटो से जाँचें।`;
  // Recalculation can resolve an old gap warning retained on the actual
  // reference row. Its message must describe the current pair, not old OCR.
  if(source.status==='temperature-gap-review'){
   source.status='single';source.reason='';
  }
 }
 return result;
}
export function stationVoltageStatus(key,value){
 const n=Number(value),r=ERP_STATION_RULES;
 if(key==='V132')return Number.isFinite(n)&&n>=r.voltage132Min&&n<=r.voltage132Max?'ok':'range';
 if(/^V33(?:_TF[12])?$/.test(key))return !Number.isFinite(n)||n<r.voltage33Min||n>r.voltage33Max?'range':n<r.voltage33NormalMin?'low':'ok';
 return 'ok';
}
export function reviewStationReadings(readings){
 const approved=c=>c?.operatorApproval||c?.status==='edited';
 const result=readings.map(c=>{
  if(approved(c)||c.value===''||c.value===null||c.value===undefined||stationTemperatureOk(c.key,c.value))return {...c};
  const b=stationTemperatureBounds(c.key);
  return {...c,value:'',suggested:String(c.value),status:'station-temperature',reason:/^\d+$/.test(String(c.value).trim())?`स्टेशन की जाँच सीमा ${b[0]}–${b[1]}°C; फोटो से पुष्टि करें।`:'T/F तापमान पूरे अंकों में लिखा जाता है; दशमलव/MW/MVA column slip की फोटो से जाँच करें।'};
 });
 for(const cell of result){
  if(approved(cell)||cell.value===''||cell.value===null||cell.value===undefined)continue;
  const currentReason=erpCurrentReviewReason(cell.key,null,cell.value);
  if(currentReason){cell.suggested=String(cell.value);cell.value='';cell.status='current-limit-review';cell.reason=currentReason;continue;}
  const status=stationVoltageStatus(cell.key,cell.value);
  if(status==='range'){
   cell.suggested=String(cell.value);cell.value='';cell.status='station-voltage';
   cell.reason=cell.key==='V132'?'132 kV जाँच सीमा 123–146; फोटो से पुष्टि करें।':'33 kV सीमा 31–36 (सामान्य 32–36); फोटो से पुष्टि करें।';
  }else if(status==='low'){
   cell.status='low-voltage-review';cell.reason='31 kV वाला विशेष कम-वोल्टेज मामला; फोटो से पुष्टि करें।';
  }
 }
 for(const hour of new Set(result.map(c=>c.hour))){
  for(const tf of [1,2]){const oil=result.find(c=>c.hour===hour&&c.key===`OIL_TF${tf}`),wind=result.find(c=>c.hour===hour&&c.key===`WIND_TF${tf}`);if(!oil||!wind||oil.value===''||wind.value==='')continue;const gap=Math.abs(Number(oil.value)-Number(wind.value)),limit=tf===1?ERP_STATION_RULES.tf1OilWindingGapMax:ERP_STATION_RULES.tf2OilWindingGapMax;if(gap>limit)for(const c of [oil,wind]){c.status='temperature-gap-review';c.reason=`Oil/Winding अंतर ${gap}°C; ${tf===1?'63':'40'} MVA पर लगभग ${limit}°C तक अपेक्षित। फोटो से जाँचें; तापमान अंतर से नया अंक नहीं बनाया गया।`;}}
  // Latest owner instruction: keep each actual 31–36 kV reading, even
  // when the two transformer voltmeters differ. Do not force bus equality.
  for(const [prefix,unit] of [['LOAD','MW'],['MVA','MVA']]){
   const first=result.find(c=>c.hour===hour&&c.key===prefix+'_TF1');
   const second=result.find(c=>c.hour===hour&&c.key===prefix+'_TF2');
   if(!transformerLoadRatioIssue(first?.value,second?.value))continue;
   const reason=`63/40 MVA T/F का ${unit} अनुपात ${(Number(first.value)/Number(second.value)).toFixed(2)}:1 है। सामान्य ${loadRatioLow.toFixed(1)}–${loadRatioHigh.toFixed(1)}:1; दोनों खाने फोटो से जाँचें।`;
   for(const cell of [first,second]){
    if(approved(cell))continue;
    cell.suggested=String(cell.value);cell.value='';cell.status='station-load-ratio';cell.reason=reason;
   }
  }
 }
 for(const hour of new Set(result.map(c=>c.hour))){
  const a=result.find(c=>c.hour===hour&&c.key==='CUR_TF1'),b=result.find(c=>c.hour===hour&&c.key==='CUR_TF2');
  if(!a||!b||a.value===''||b.value==='')continue;
  if(a.zeroMarker&&Number(a.value)===0||b.zeroMarker&&Number(b.value)===0)continue;
  const x=Number(a.value),y=Number(b.value);
  if(!Number.isFinite(x)||!Number.isFinite(y))continue;
  const delta=Math.abs(x-ERP_STATION_RULES.currentRatioExpected*y);
  if(delta>ERP_STATION_RULES.currentPairDeltaMax){
   for(const cell of [a,b]){if(approved(cell))continue;cell.suggested=String(cell.value);cell.value='';cell.status='station-current-ratio';cell.reason=`63 MVA AMP ≈ 2 × 40 MVA AMP (±${ERP_STATION_RULES.currentPairDeltaMax} A); अंतर ${delta.toFixed(1)} A है। दोनों फोटो और घंटे जाँचें।`;}
  }
 }
 return result;
}

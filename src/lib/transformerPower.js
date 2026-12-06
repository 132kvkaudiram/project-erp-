// Three-phase, nearly balanced load check. These estimates never replace a
// photographed MW reading or populate a SAP point whose unit is MW with MVA.
const numeric=value=>value!==''&&value!==null&&value!==undefined&&/^\d+(?:\.\d+)?$/.test(String(value))?Number(value):null;
// A measured real-power value cannot exceed the same transformer's apparent
// power. Keep the photo candidates for review; never silently swap columns.
const columnReview = 'transformer-power-column-review';
const isManual = cell => cell?.status === 'edited' || !!cell?.operatorApproval;

function photoText(cell) {
 if (!cell) return '';
 if (isManual(cell)) return String(cell.value ?? '');
 const observed = cell.evidence?.find(sample => numeric(sample.text) !== null);
 return String(observed?.text ?? cell.photoCandidate ?? cell.value ?? '');
}

export function reviewImpossibleMwOverMva(readings) {
 const result = readings.map(row => ({...row}));
 const byKey = new Map(result.map(row => [`${row.hour}:${row.key}`, row]));
 for (const mw of result) {
  if (!/^LOAD_TF[12]$/.test(mw.key)) continue;
  const tf = mw.key.slice(5);
  const mva = byKey.get(`${mw.hour}:MVA_${tf}`);
  const oil = byKey.get(`${mw.hour}:OIL_${tf}`);
  const oilText = photoText(oil);
  const mwValue = numeric(mw.value), mvaValue = numeric(mva?.value);
  const impossible = mwValue !== null && mvaValue !== null && mwValue > mvaValue;
  // A fractional power-like value in the integer oil column together with a
  // decimal in MW and an unreadable/wrong-end MVA is evidence of a grid shift.
  // Examine original box text even when first-pass validation rejected it.
  const mwText = photoText(mw), mvaText = photoText(mva);
  const powerInOil = !isManual(oil) && /^\d+\.\d+$/.test(oilText)
    && Number(oilText) < 30 && Number(oilText) > 0;
  const shifted = powerInOil && /^\d+\.\d+$/.test(mwText) && !isManual(mva)
    && (numeric(mvaText) === null || !mvaText.includes('.') || Number(mvaText) < Number(mwText));
  if (!impossible && !shifted) continue;
  const reason = shifted
    ? 'कॉलम खिसकने का संकेत है। इसी घंटे की फोटो में Oil, MW और MVA के शीर्षक मिलाकर सही अंक भरें।'
    : `MW (${mwValue}) उसी ट्रांसफॉर्मर के MVA (${mvaValue}) से अधिक है। दोनों बॉक्स की फोटो जाँचें।`;
  for (const cell of shifted ? [oil, mw, mva] : [mw, mva]) {
   if (!cell || isManual(cell)) continue;
   const candidate = photoText(cell);
   delete cell.mvaEstimate;
   delete cell.powerEstimate;
   delete cell.temperatureEstimate;
   Object.assign(cell, {value:'', suggested:'', photoCandidate:candidate, status:columnReview, reason,
    powerMismatch:{hour:mw.hour, transformer:tf, mw:numeric(mwText), mva:numeric(mvaText)}});
  }
 }
 return result;
}
const stationTransformerRatings={LOAD_TF1:63,MVA_TF1:63,P17:63,LOAD_TF2:40,MVA_TF2:40,P22:40};
export const transformerPowerReviewLimit=key=>stationTransformerRatings[key]??null;
const trustedTransformerCurrent=current=>{
 const amps=numeric(current?.value);
 return amps!==null&&Number.isInteger(amps)&&!current.estimated&&!current.temperatureEstimate
  &&(!current.estimatedCols?.length||current.anchorCol!=null&&!current.estimatedCols.includes(current.anchorCol))
  &&['single','agree','phase-tolerance','written-zero','edited','operator-approved'].includes(current.status)?amps:null;
};

// Owner's operational cross-check: MW ~= Amp/5 and MVA ~= Amp/4.89.
// This never rewrites a photographed number. A large mismatch becomes a
// visible, individually approvable formula suggestion with the photo candidate
// retained for comparison.
export function reviewTransformerPowerFromCurrent(readings){
 const result=readings.map(row=>({...row})),byKey=new Map(result.map(r=>[`${r.hour}:${r.key}`,r]));
 for(const hour of new Set(result.map(r=>r.hour)))for(const tf of [1,2]){
  const current=byKey.get(`${hour}:CUR_TF${tf}`),amps=trustedTransformerCurrent(current);
  if(amps===null||amps<=0)continue;
  for(const [prefix,divisor,unit] of [['LOAD',5,'MW'],['MVA',4.89,'MVA']]){
   const row=byKey.get(`${hour}:${prefix}_TF${tf}`),actual=numeric(row?.value);
   if(!row||actual===null||actual<=0||row.operatorApproval||row.status==='edited')continue;
   const expected=amps/divisor,tolerance=Math.max(1.5,expected*.25);
   if(Math.abs(actual-expected)<=tolerance)continue;
   const photoCandidate=String(row.value),suggested=expected.toFixed(1);
   row.value='';row.suggested=suggested;row.status='transformer-power-current-review';row.photoCandidate=photoCandidate;
   row.powerEstimate={key:current.key,hour,amps,divisor,unit};
   if(prefix==='MVA')row.mvaEstimate={key:current.key,hour,amps,divisor};
   row.reason=`फोटो में ${photoCandidate} ${unit} पढ़ा गया, लेकिन उसी T/F का ${amps} A ÷ ${divisor} ≈ ${suggested} ${unit} है। दशमलव और दोनों बॉक्स जाँचें; अंक अपने-आप नहीं बदला गया।`;
  }
 }
 return result;
}
// Kaudiram operator's empirical fallback. The printed transformer Amp is one
// measured load reference. Estimated companions and other hours are never inputs.
export function suggestStationMva(readings){
 const indexes=new Map(readings.map(r=>[`${r.hour}:${r.key}`,r]));
 return readings.map(row=>{
  if(!/^MVA_TF[12]$/.test(row.key)||row.status==='edited'||row.status===columnReview)return row;
  // Recompute a pending suggestion after an Amp edit. If an accepted estimate's
  // input changed, it needs fresh approval too.
  const currentKey=row.key.replace('MVA_','CUR_');
  const current=indexes.get(`${row.hour}:${currentKey}`);
  const amps=trustedTransformerCurrent(current),trusted=amps!==null;
  if(row.status==='transformer-power-current-review'&&row.mvaEstimate?.amps===amps)return row;
  if(row.mvaEstimate&&row.operatorApproval&&trusted&&row.mvaEstimate.amps===amps)return row;
  if(!row.mvaEstimate&&(row.value!==''||row.status!=='unread'&&!row.recheckedWholeMva))return row;
  // No response for this box yet (interrupted scan) is different from an
  // attempted but unreadable box. Let the pending OCR finish first.
  if(!row.mvaEstimate&&!row.recheckedWholeMva&&!row.evidence?.some(e=>e.problem==='unread'))return row;
  const {mvaEstimate,operatorApproval,...rest}=row;
  if(!trusted)return mvaEstimate?{...rest,value:'',suggested:'',status:'unread',reason:''}:row;
  const suggested=(amps/4.89).toFixed(1);
  if(amps/4.89>transformerPowerReviewLimit(row.key))return {...rest,value:'',suggested:'',status:'mva-estimate-range',
   mvaEstimate:{key:currentKey,hour:row.hour,amps,divisor:4.89},
   reason:`${amps} A ÷ 4.89 ≈ ${suggested} MVA, ट्रांसफॉर्मर की रेटिंग से ऊपर। Amp और MVA की फोटो जाँचें।`};
  return {...rest,value:'',suggested,status:'mva-estimate-review',
   mvaEstimate:{key:currentKey,hour:row.hour,amps,divisor:4.89},
   reason:`फोटो का MVA अस्पष्ट है। इसी ट्रांसफॉर्मर का ${amps} A ÷ 4.89 ≈ ${suggested} MVA। अनुमान जाँचकर स्वीकार करें।`};
 });
}
export function threePhasePower({kv,amps,pf=null}){
 const voltage=numeric(kv),current=numeric(amps),factor=numeric(pf);
 if(voltage===null||voltage<=0||current===null||current<0)return null;
 if(pf!==null&&pf!==''&&(factor===null||factor<=0||factor>1))return null;
 const mva=Math.sqrt(3)*voltage*current/1000;
 return {mva,mw:factor===null?null:mva*factor,pf:factor};
}
export function transformerPowerChecks(readings,{side='33',pf=''}={}){
 if(!['33','132'].includes(side))throw Error('Choose the current measurement side: 33 or 132 kV');
 return [...new Set(readings.map(r=>r.hour))].sort((a,b)=>a-b).flatMap(hour=>[1,2].map(tf=>{
  const get=key=>readings.find(r=>r.hour===hour&&r.key===key),cur=get(`CUR_TF${tf}`),voltage=get(side==='132'?'V132':`V33_TF${tf}`),load=get(`LOAD_TF${tf}`);
  const phases=Object.values(cur?.phaseValues||{}).map(numeric);
  const reference=cur?.phaseMode==='reference',valid=cur?.value!==''&&phases.length===3&&phases.every(v=>v!==null)&&Math.max(...phases)-Math.min(...phases)<=3;
  const amps=valid?(reference?numeric(cur.value):phases.reduce((a,b)=>a+b,0)/3):null;
  const kv=numeric(voltage?.value),mw=numeric(load?.value),power=amps===null?null:threePhasePower({kv,amps,pf});
  const stationMw=amps===null?null:amps/5;
  const sheet=get(`MVA_TF${tf}`);
  const decimalCandidates=[];
  if(mw===null&&stationMw!==null&&stationMw>0){
   const raw=[load?.suggested,...(load?.evidence||[]).map(e=>e.text)].find(v=>/^\d{2,5}$/.test(String(v||'')));
   if(raw){const digits=String(raw);for(let p=1;p<digits.length;p++){const value=Number(digits.slice(0,p)+'.'+digits.slice(p));if(value>0&&value<=65&&Math.abs(value-stationMw)/stationMw<=.25)decimalCandidates.push({value,raw:digits})}}
  }
  return {hour,tf,side,amps,kv,mw,power,stationMw,sheetMva:sheet?.value??'',estimatedMva:!!sheet?.mvaEstimate&&!!sheet?.operatorApproval,decimalCandidates,currentBasis:reference?'single-phase balanced-load estimate':'average of observed R/Y/B',
   warning:power&&mw!==null&&mw>power.mva?'फोटो का MW गणना वाले MVA से अधिक है। Amp की 33/132 kV तरफ, वोल्टेज और दशमलव जाँचें।':!valid?'MVA के लिए तीनों साफ R/Y/B Amp चाहिए।':kv===null?'उसी तरफ का सही kV भरें।':''};
 }));
}

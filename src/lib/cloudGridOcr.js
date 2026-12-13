import {assertOcrScanProvider} from './ocrProviderSelection.js';
import {needsNumericZeroReview} from './numericZeroReview.js';
import {planErpAccuracyReview,reviewErpTemporalReadings} from './erpAccuracyReview.js';
import {assessErpShift} from './erpShiftGate.js';
import {erpCurrentReviewReason} from './erpCurrentLimits.js';
import {compactGridPrompt} from './ocrCompactPrompts.js';
import {normalizeGridRaw,runGridPages,gridCoverage,incompleteGridResponse,GRID_SCAN_TIMEOUT_MS} from './ocrGridRecovery.js';
// Calibrated ERP boxes for cloud readers. Identity and mapping are assigned
// locally; a model transcribes pixels, never chooses the feeder/hour.
import {cloudVision} from './cloudVision.js';
import {OCR_LABELS,CLOUD_OCR_PROVIDERS} from './ocrProviderPolicy.js';
import {SHEET_ROWS,OFFLINE_FIELDS,cropCloudGridBox,chooseBoxReading,observedPhaseValues,phaseNameForColumn,applyReferencePhaseEstimates} from './offlineGrid.js';
import {enhanceOcrCanvas} from './ocrImageQuality.js';
import {renderHandwritingBoxes,renderTripletDisambiguation} from './handwritingViews.js';
import {ERP_CANONICAL_BY_KEY,erpValueInRange,erpZeroMarker} from './erpTemplate.js';
import {ERP_STATION_RULES,reviewStationReadings,applyStationTemperatureEstimates,stationVoltageStatus} from '../config/erpStationRules.js';
import {suggestStationMva,transformerPowerReviewLimit,reviewTransformerPowerFromCurrent,reviewImpossibleMwOverMva} from './transformerPower.js';

export const CLOUD_GRID_BATCH=48;
export const CLOUD_FOCUSED_BATCH=12;
export const CLOUD_MIN_CONFIDENCE=.9;
// Confidence is provider-calibration, not a physical reading. Requiring .90
// for every plausible current made one reference phase trigger three-phase
// rereads across the whole page. Keep decimal power strict; accept clear,
// in-range whole-number electrical/temperature boxes at a conservative .84.
export function cloudConfidenceFloor(key){
 if(transformerPowerReviewLimit(key)!==null)return .92;
 const kind=ERP_CANONICAL_BY_KEY[key]?.kind||'';
 if(/^cur|^volt/.test(kind)||/^(?:OIL|WIND)_TF[12]$/.test(key))return .84;
 return .88;
}
export function grayContrastPixels(pixels,contrast=20){
  const amount=1+Math.max(0,Math.min(40,Number(contrast)||0))/100;
  const out=new Uint8ClampedArray(pixels.length);
  for(let i=0;i<pixels.length;i+=4){
    const gray=.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2];
    const value=Math.max(0,Math.min(255,128+(gray-128)*amount));
    out[i]=out[i+1]=out[i+2]=value;out[i+3]=pixels[i+3];
  }
  return out;
}
export function prepareCloudBox(box,{original=false,contrast=20}={}){
  const el=document.createElement('canvas');el.width=box.width;el.height=box.height;
  const ctx=el.getContext('2d',{willReadFrequently:true});ctx.drawImage(box,0,0);
  if(!original)enhanceOcrCanvas(el,{contrast});
  return el;
}
export function erpGridManifest(hours,{phaseMode='all',preferredPhase='Y',temperatureAnchor='both'}={}){
  const unique=[...new Set(hours)].sort((a,b)=>a-b);
  if(!unique.length||unique.length>8||unique.some(h=>!SHEET_ROWS.includes(h)))throw Error('Grid OCR: 1–8 सही समय चुनें।');
  return OFFLINE_FIELDS.filter(f=>temperatureAnchor==='oil'?!/^WIND_TF/.test(f.key):temperatureAnchor==='winding'?!/^OIL_TF/.test(f.key):true).flatMap(f=>(phaseMode==='reference'&&f.cols.length===3?[f.cols.find(col=>phaseNameForColumn(f.key,col)===preferredPhase)??f.cols[0]]:f.cols).map(col=>({key:f.key,col}))).sort((a,b)=>a.col-b.col).flatMap(f=>unique.map(hour=>({id:`h${String(hour).replace('.','p')}_c${f.col}`,hour,...f,row:SHEET_ROWS.indexOf(hour)})));
}
export function makeCloudGridJobs(cal,hours,options){
  if(cal.xs.length!==65||cal.ys.length!==29)throw Error('Logsheet grid में 64 कॉलम और 28 पंक्तियाँ चाहिए।');
  const width=new Set(hours).size>1?240:290;
  return erpGridManifest(hours,options).map(job=>{
    // Page selection only needs coordinates. Sample the original pixels when
    // this box is first drawn, so the first request can leave immediately.
    let box,photo;
    return {...job,
      get box(){return box??=cropCloudGridBox(cal,job.col,job.row,{width})},
      // Checkpoints, accuracy checks and final review use the same immutable
      // colour evidence. Re-encoding it after each page blocks the WebView.
      get evidencePhoto(){return photo??=this.box.toDataURL('image/jpeg',.9)},
    };
  });
}
export function paginateCloudGridJobs(jobs,{focused=false,separateHours=false}={}){
  if(focused){const pages=[];for(let i=0;i<jobs.length;i+=CLOUD_FOCUSED_BATCH)pages.push(jobs.slice(i,i+CLOUD_FOCUSED_BATCH));return pages}
  const hours=[...new Set(jobs.map(j=>j.hour))];
  // A reference-hour scan has only 20-22 tiles. Keep each whole hour in one
  // compact labelled page rather than mixing look-alike digits from 5-8
  // adjacent rows. All selected hours remain in the same resume/checkpoint.
  if(separateHours&&hours.length>1)return hours.sort((a,b)=>a-b).flatMap(hour=>paginateCloudGridJobs(jobs.filter(j=>j.hour===hour)));
  if(hours.length<=1){const pages=[];for(let i=0;i<jobs.length;i+=CLOUD_GRID_BATCH)pages.push(jobs.slice(i,i+CLOUD_GRID_BATCH));return pages}
  // Keep every physical column together, with time increasing DOWN the lane.
  // Four hours use 12 lanes; eight hours use six. Neither exceeds 48 boxes.
  const lanes=Math.min(12,Math.floor(CLOUD_GRID_BATCH/hours.length));
  const cols=[...new Set(jobs.map(j=>j.col))].sort((a,b)=>a-b),pages=[];
  for(let i=0;i<cols.length;i+=lanes){const selected=new Set(cols.slice(i,i+lanes));pages.push(jobs.filter(j=>selected.has(j.col)))}
  return pages;
}
export function cloudColumnLayout(jobs){
  const columns=[...new Set(jobs.map(j=>j.col))].sort((a,b)=>a-b),hours=[...new Set(jobs.map(j=>j.hour))].sort((a,b)=>a-b);
  return {columns,hours,positions:jobs.map(j=>({id:j.id,x:columns.indexOf(j.col),y:hours.indexOf(j.hour)}))};
}
function drawCloudTile(ctx,box,x,y,laneWidth,options){
  const prepared=prepareCloudBox(box,options);
  // A partial retry can leave one hour from a multi-hour scan. Its tile is
  // already sampled at 240px; centering it in the 300px lane avoids enlarging
  // and interpolating thin digits/decimal dots for a second time.
  ctx.drawImage(prepared,x+Math.round((laneWidth-prepared.width)/2),y+30);
}
export function renderCloudGridPage(jobs,options={}){
  const layout=cloudColumnLayout(jobs);
  if(layout.hours.length>1&&!options.focused){
    const width=250,height=182,header=42;
    const el=document.createElement('canvas');el.width=width*layout.columns.length;el.height=header+height*layout.hours.length;
    const ctx=el.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,el.width,el.height);
    layout.columns.forEach((col,i)=>{const j=jobs.find(j=>j.col===col);ctx.fillStyle='#111';ctx.font='bold 15px monospace';ctx.fillText(`c${col} ${j.key}`,i*width+6,24);ctx.strokeStyle='#16a34a';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(i*width+1,0);ctx.lineTo(i*width+1,el.height);ctx.stroke()});
    jobs.forEach((j,i)=>{const p=layout.positions[i],x=p.x*width,y=header+p.y*height;ctx.strokeStyle='#aaa';ctx.lineWidth=1;ctx.strokeRect(x+.5,y+.5,width-1,height-1);ctx.fillStyle='#111';ctx.font='bold 18px monospace';ctx.fillText(j.id,x+8,y+23);drawCloudTile(ctx,j.box,x,y,width,options)});
    return el;
  }
  const width=300,height=182,cols=Math.max(1,Math.min(options.focused?3:6,jobs.length));
  const el=document.createElement('canvas');el.width=width*cols;el.height=height*Math.ceil(jobs.length/cols);
  const ctx=el.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,el.width,el.height);
  jobs.forEach((j,i)=>{const x=(i%cols)*width,y=Math.floor(i/cols)*height;
    ctx.strokeStyle='#a3a3a3';ctx.strokeRect(x+.5,y+.5,width-1,height-1);
    ctx.fillStyle='#111';ctx.font='bold 18px monospace';ctx.fillText(j.id,x+9,y+23);
    drawCloudTile(ctx,j.box,x,y,width,options);
  });
  return el;
}
export function buildCloudGridPrompt(jobs,options){return compactGridPrompt(jobs,options);}
// Unknown/duplicate IDs and invalid number syntax cannot silently shift values.
export function parseCloudGridAnswer(answer,jobs){
  if(!answer||!Array.isArray(answer.cells))throw Error('Grid OCR: labelled cells वाला JSON नहीं मिला।');
  const validIds=new Set(jobs.map(j=>j.id)),seen=new Map(),duplicates=new Set();
  for(const item of answer.cells){
    const c=Array.isArray(item)?{id:item[0],raw:item[1],confidence:item[2]}:item;
    if(!c||!validIds.has(c.id))continue;
    if(seen.has(c.id)){duplicates.add(c.id);continue}
    const normalized=normalizeGridRaw(c.raw);
    const confidence=typeof c.confidence==='number'&&Number.isFinite(c.confidence)&&c.confidence>=0&&c.confidence<=1?c.confidence:0;
    seen.set(c.id,{id:c.id,...normalized,confidence});
  }
  if(!seen.size)throw Error('Grid OCR: किसी अपेक्षित बॉक्स ID का जवाब नहीं मिला।');
  return {cells:jobs.map(j=>duplicates.has(j.id)?{id:j.id,raw:null,confidence:0,problem:'duplicate-id'}:seen.get(j.id)||{id:j.id,raw:null,confidence:0,problem:'missing-id'})};
}
export function safeCloudSample(cell,key){
  const kind=ERP_CANONICAL_BY_KEY[key]?.kind||'',current=/^cur/.test(kind);
  const text=typeof cell?.raw==='string'?cell.raw.trim().replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d)):'';
  const marker=erpZeroMarker(text,key);
  const numeric=/^\d{1,5}(?:[.,]\d{1,3})?$/.test(text);
  const value=marker?0:numeric?Number(text.replace(',','.')):null;
  const confidence=cell?.confidence||0;
  const rating=transformerPowerReviewLimit(key);
  const hasPoint=/[.,]/.test(text);
  const integerOnly=!rating&&numeric&&hasPoint;
  const overRating=rating!==null&&value>rating;
  const missingPoint=!!rating&&numeric&&value>0&&!hasPoint;
  const inRange=value!==null&&!integerOnly&&erpValueInRange(kind,value)&&(!current||/^\d{1,3}$/.test(String(value)));
  const zeroReview=!marker&&needsNumericZeroReview(cell);
  // The sheet writes 00 for zero. A current read as 06 may be 00 with
  // a stray stroke on the second loop. Keep the literal candidate visible.
  const paddedCurrent=current&&value>0&&/^0\d+$/.test(text);
  const problem=!cell?'not-attempted':cell.phasePending?'phase-recheck-pending':cell.problem||(cell.retryProblem?'recheck-unread':'')||(value===null?'unread':!inRange?'range':overRating?'transformer-rating-review':missingPoint?'load-decimal-review':zeroReview||paddedCurrent?'numeric-zero-review':erpCurrentReviewReason(key,kind,value)?'current-limit-review':confidence<cloudConfidenceFloor(key)?'weak':'');
  return {text:!problem?text:'',raw:text,confidence,problem,suggested:value===null?'':String(value),...(marker?{zeroMarker:marker}:{})};
}
export function mergeCloudSamples(first,second){
  if(!first)return second;
  const hasText=s=>s?.raw!==null&&s?.raw!==undefined&&String(s.raw).trim()!==''&&!['invalid-format','missing-id','duplicate-id'].includes(s.problem);
  // An omitted/unclear retry is not evidence against a prior transcription.
  // Keep both sides of an existing disagreement even if a later call is blank.
  const retry={retryRaw:second.raw,retryProblem:second.problem||(!hasText(second)?'unread':''),retryModel:second.model,retryProvider:second.provider};
  if(!hasText(second)&&(hasText(first)||first.problem==='recheck-conflict'))return {...first,...retry};
  if(first.problem==='recheck-conflict')return {...first,...retry,confidence:0};
  // A second view is a consistency check, not an independent majority vote.
  if(first.raw!==null&&first.raw!==undefined&&String(first.raw).trim()!==''&&second.raw!==null&&second.raw!==undefined&&String(second.raw).trim()!==''){
    const a=String(first.raw).trim().replace(',','.'),b=String(second.raw).trim().replace(',','.');
    if(a!==b)return {...second,raw:null,confidence:0,problem:'recheck-conflict',previousRaw:first.raw,latestRaw:second.raw,previousModel:first.model,latestModel:second.model,previousProvider:first.provider,latestProvider:second.provider};
  }
  // Repeated model agreement cannot distinguish a consistently misread 8 from 0.
  // Leave numeric zero for the photo-review step, even when both views agree.
  if(hasText(first)&&hasText(second))return {...second,sameLiteralRechecked:true};
  return second;
}
const phaseKeys=new Set(OFFLINE_FIELDS.filter(field=>field.cols.length===3).map(field=>field.key));
const fieldId=({hour,key})=>`${hour}:${key}`;
function phaseSpreadIssue(key,checked){
 const tolerance=key==='V132'?ERP_STATION_RULES.phase132VoltageTolerance:
  ERP_CANONICAL_BY_KEY[key]?.kind==='cur33'?ERP_STATION_RULES.phase33CurrentTolerance:ERP_STATION_RULES.phase132Tolerance;
 const values=checked.filter(s=>s.text&&!s.zeroMarker).map(s=>Number(s.suggested));
 return values.length>1&&Math.max(...values)-Math.min(...values)>tolerance;
}
function phaseGroups(jobs){
 const groups=new Map();
 for(const job of jobs){
  if(!phaseKeys.has(job.key))continue;
  const id=fieldId(job);
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(job);
 }
 return groups;
}
// A faint or clipped leading numeral can produce a perfectly plausible small
// current (38 → 8). Only actual nearby observations and local printed-rule
// evidence can request another photograph transcription; they cannot supply
// the missing digit. Stable small loads do not trigger extra requests.
function cellHasWeakBoundary(cal,{col,row}){
 const mesh=cal?.alignment?.mesh;
 if(!mesh||!Number.isInteger(row))return false;
 const weak=(axis,index)=>mesh.weakLines?.some(l=>l.axis===axis&&l.index===index);
 const interrupted=(axis,index,lo,hi)=>{
  const line=(axis==='xs'?mesh.columns:mesh.rows)?.[index];
  const spans=[...(line?.unsupportedRanges||[]),...(mesh.uncertainSegments||[]).filter(l=>l.axis===axis&&l.index===index)];
  return spans.some(s=>Math.min(hi,s.to)-Math.max(lo,s.from)>.25*(hi-lo));
 };
 return [col,col+1].some(i=>i>0&&i<cal.xs.length-1&&(weak('xs',i)||interrupted('xs',i,cal.ys[row],cal.ys[row+1])))||
  [row,row+1].some(i=>i>0&&i<cal.ys.length-1&&(weak('ys',i)||interrupted('ys',i,cal.xs[col],cal.xs[col+1])));
}
export function leadingDigitCandidates(jobs,samples,readings=[],cal){
 const groups=phaseGroups(jobs),approved=new Set(readings.filter(r=>r.operatorApproval||r.status==='edited').map(fieldId)),observations=[];
 for(const [id,group] of groups){
  if(!/^cur/.test(ERP_CANONICAL_BY_KEY[group[0].key]?.kind||''))continue;
  const observed=group.map(job=>({job,...safeCloudSample(samples[job.id],job.key)})).filter(s=>/^\d{1,3}$/.test(s.text)&&!s.zeroMarker&&Number(s.text)>0);
  if(!observed.length||phaseSpreadIssue(group[0].key,observed))continue;
  observations.push({id,group,observed,key:group[0].key,hour:group[0].hour,value:Math.min(...observed.map(s=>Number(s.text)))});
 }
 const suspects=new Set();
 for(const {id,group,observed,key,hour} of observations){
  if(approved.has(id)||group.every(j=>samples[j.id]?.currentRecheck&&!samples[j.id]?.phasePending&&/^\d+$/.test(safeCloudSample(samples[j.id],key).text)))continue;
  for(const sample of observed){
   const candidate=Number(sample.text);
   // Two nearby readings on either side (or both on the same side for the
   // first/last requested hour) must be multi-digit observations of this bay.
   const nearby=observations.filter(n=>n.key===key&&n.hour!==hour&&Math.abs(n.hour-hour)<=2);
   const neighbors=nearby.filter(n=>String(n.value).length>sample.text.length&&n.value>=30&&candidate<.4*n.value);
   const stableLow=nearby.filter(n=>n.value<10).length>=2;
   // Single-hour scans lack temporal evidence. A marginal one-digit reading
   // on the 132 kV bay or a transformer merits the same physical triplet
   // check even when its lines are strong. A real low current can still pass
   // that check, and two nearby low readings avoid a redundant request.
   const mainEquipment=/^CUR_(?:GOLA|TF1|TF2|TFI|TFII)$/.test(key);
   const weakCell=sample.text.length===1&&sample.confidence<.90&&
    (cellHasWeakBoundary(cal,sample.job)||mainEquipment&&!stableLow);
   // A misread digit can also leave the number the same length. Check only
   // main equipment with marginal confidence or an outlier against TWO
   // nearby consistent literal observations, not normal low-current feeders.
   const multiDigit=sample.text.length>=2;
   const marginal=mainEquipment&&multiDigit&&sample.confidence<.88;
   const multiNeighbors=nearby.filter(n=>n.value>=10&&
    Math.abs(candidate-n.value)>=Math.max(12,.25*n.value));
   const temporalOutlier=mainEquipment&&sample.text.length===2&&multiNeighbors.some((a,i)=>
    multiNeighbors.slice(i+1).some(b=>Math.sign(candidate-a.value)===Math.sign(candidate-b.value)&&
     Math.abs(a.value-b.value)<=Math.max(4,.10*Math.min(a.value,b.value))));
   // Only the first of an abrupt, repeated whole-hour plateau is suspect:
   // the model may have transcribed the next row twice. A genuine load
   // change is still valid if its own physical R/Y/B boxes confirm it.
   const prior=nearby.find(n=>n.hour===hour-1);
   const next=nearby.find(n=>n.hour===hour+1);
   const plateau=ERP_CANONICAL_BY_KEY[key]?.kind==='cur33'&&Number.isInteger(hour)&&candidate>=10&&
    next?.value===candidate&&prior?.value>=10&&Math.abs(candidate-prior.value)>=Math.max(10,.25*prior.value);
   // A clipped leading stroke can have a high model score. An unrelated
   // adjacent value (e.g. 59 followed by 8) is not supporting evidence.
   // Nearby readings only control the retry. They never set the answer.
   const nearbySupport=nearby.some(n=>Math.abs(n.value-candidate)<=Math.max(2,.12*candidate));
   const isolatedGlyphRisk=mainEquipment&&!nearbySupport&&observed.length===1&&/^(?:[17]8|8)$/.test(sample.text);
   if(neighbors.length>=2||weakCell||marginal||temporalOutlier||plateau||isolatedGlyphRisk)suspects.add(sample.job.id);
  }
 }
 return suspects;
}
function holdLeadingDigitReadings(readings,jobs,samples,cal){
 const suspects=leadingDigitCandidates(jobs,samples,readings,cal);
 const fields=new Set(jobs.filter(j=>suspects.has(j.id)).map(fieldId));
 return readings.map(r=>fields.has(fieldId(r))&&r.value!==''?{...r,value:'',suggested:r.value,status:'current-leading-digit-review',reason:'करंट का अंक गलत या कटने की आशंका है। इसी घंटे और उपकरण के तीनों फेज़ मूल फोटो से दोबारा जाँचें।'}:r);
}
function prepareCurrentRetry(job,samples,leading){
 const cell=samples[job.id];
 samples[job.id]={...cell,currentRecheck:true,phasePending:true,...(leading.has(job.id)?{leadingDigitOriginal:cell.raw}:{})};
}
export function mergeCurrentRecheckSamples(first,second){
 const merged=mergeCloudSamples(first,second);
 return {...merged,currentRecheck:true,phasePending:false,...(first?.leadingDigitOriginal!==undefined?{leadingDigitOriginal:first.leadingDigitOriginal}:{}),
  phaseRecheckRaw:second.raw,phaseRecheckConfidence:second.confidence,phaseRecheckProblem:second.problem||'',phaseRecheckProvider:second.provider,phaseRecheckModel:second.model};
}
// A narrowly scoped correction: the original suspect suffix is still visible
// or exactly one digit differs in the new same-length literal. All 3 freshly
// observed phases must corroborate it. The second reader's own complete
// string wins, with old evidence retained; no digit is inferred from history.
export function resolveLeadingDigitRechecks(jobs,samples){
 for(const group of phaseGroups(jobs).values()){
  const conflicts=group.filter(j=>samples[j.id]?.problem==='recheck-conflict');
  if(group.length!==3||conflicts.length!==1)continue;
  const job=conflicts[0],cell=samples[job.id],original=cell.leadingDigitOriginal??(cell.currentRecheck&&Number(cell.previousRaw)>0?cell.previousRaw:undefined);
  if(typeof original!=='string'||!/^\d{1,3}$/.test(original))continue;
  const rereads=group.map(j=>{
   const s=samples[j.id];
   return s?.currentRecheck&&!s.phasePending?safeCloudSample({raw:s.phaseRecheckRaw,confidence:s.phaseRecheckConfidence,problem:s.phaseRecheckProblem},j.key):null;
  });
  if(rereads.some(s=>!s||!/^\d{1,3}$/.test(s.text)||s.zeroMarker)||phaseSpreadIssue(job.key,rereads))continue;
  const disputedIndex=group.indexOf(job);
  const {text,confidence}=rereads[disputedIndex];
  const otherPhases=rereads.filter((_,index)=>index!==disputedIndex);
  // A slightly fainter reference digit may still be accepted after a different
  // reader returns the same literal in a second phase and reads both neighboring
  // phases with high confidence. Keep the stricter floor for all other cases.
  const independentlyCorroborated=confidence>=.88&&cell.phaseRecheckProvider&&cell.previousProvider&&
   cell.phaseRecheckProvider!==cell.previousProvider&&/^(?:8|18|78)$/.test(original)&&
   otherPhases.every(s=>s.confidence>=.95)&&otherPhases.some(s=>s.text===text);
  if(rereads.some(s=>s.confidence<.90)&&!independentlyCorroborated)continue;
  const missingLeadingDigit=text.length>original.length&&text.endsWith(original)&&Number(text)>=10+Number(original);
  const singleDigitSubstitution=text.length===original.length&&text.length>=2&&Math.max(Number(text),Number(original))<=2.5*Math.min(Number(text),Number(original))&&
   [...text].filter((digit,i)=>digit!==original[i]).length===1;
  if(!missingLeadingDigit&&!singleDigitSubstitution)continue;
  samples[job.id]={...cell,raw:text,confidence,problem:'',retryProblem:'',leadingDigitCorrected:true,correctionKind:singleDigitSubstitution?'digit-substitution':'leading-digit'};
 }
}
// At most one last independent context crop after the ordinary R/Y/B retry.
// A large, literal conflict cannot be settled by a majority vote: e.g. a
// printed border can look like a 7 in TWO boxes of the same equipment.
export function chooseDisputedTriplet(jobs,samples){
 const eligible=[];
 for(const group of phaseGroups(jobs).values()){
  const cells=group.map(j=>samples[j.id]);
  if(group.length!==3||cells.some(s=>!s?.currentRecheck||s.phasePending||s.phaseDisambiguationAttempted)||
    !/^cur/.test(ERP_CANONICAL_BY_KEY[group[0].key]?.kind||''))continue;
  const raw=cells.map((s,i)=>safeCloudSample({raw:s.phaseRecheckRaw,confidence:s.phaseRecheckConfidence,problem:s.phaseRecheckProblem},group[i].key));
  if(raw.some(s=>!/^[1-9]\d{0,2}$/.test(s.text)||s.confidence<.75))continue;
  const values=raw.map(s=>Number(s.text)),max=Math.max(...values),gap=max-Math.min(...values);
  if(gap<Math.max(8,.20*max))continue;
  // Prioritize a narrow ambiguous glyph when two physical boxes agree and
  // a third diverges. Large unrelated loads still get ordinary review.
  const closePair=values.some((a,i)=>values.slice(i+1).some(b=>Math.abs(a-b)<=3));
  const mainEquipment=/^CUR_(?:GOLA|TF1|TF2|TFI|TFII)$/.test(group[0].key);
  const glyphRisk=(closePair||mainEquipment)&&raw.some(s=>/^(?:[17]8|8)$/.test(s.text));
  eligible.push({group,gap,relativeGap:gap/max,glyphRisk,mainGlyphRisk:mainEquipment&&glyphRisk,leading:cells.some(s=>s.leadingDigitOriginal!==undefined)});
 }
 return eligible.sort((a,b)=>Number(b.mainGlyphRisk)-Number(a.mainGlyphRisk)||Number(b.glyphRisk)-Number(a.glyphRisk)||(a.glyphRisk&&b.glyphRisk?b.relativeGap-a.relativeGap:0)||b.gap-a.gap||Number(b.leading)-Number(a.leading))[0]?.group||[];
}
export function applyDisputedTripletAnswer(jobs,samples,answer,provider,model){
 const old=jobs.map(j=>samples[j.id]),fresh=jobs.map(j=>answer.cells.find(c=>c.id===j.id));
 const prior=old.map(s=>String(s.phaseRecheckRaw??''));
 const literals=fresh.map((s,i)=>safeCloudSample(s,jobs[i].key));
 const simpleChange=(a,b)=>a===b||a.length===b.length&&a.length>=2&&Math.max(Number(a),Number(b))<=2.5*Math.min(Number(a),Number(b))&&[...b].filter((d,i)=>d!==a[i]).length===1||
  b.length>a.length&&b.endsWith(a)&&Number(b)>=10+Number(a);
 const corroborated=jobs.length===3&&literals.every(s=>/^\d{1,3}$/.test(s.text)&&!s.zeroMarker&&s.confidence>=.90)&&
  !phaseSpreadIssue(jobs[0].key,literals)&&literals.some((s,i)=>s.text===prior[i])&&
  literals.every((s,i)=>simpleChange(prior[i],s.text)&&
   (old[i].problem!=='recheck-conflict'||/^\d{1,3}$/.test(String(old[i].previousRaw))&&simpleChange(String(old[i].previousRaw),s.text)));
 for(let i=0;i<jobs.length;i++){
  const c=old[i],f=fresh[i],s=literals[i],changed=s.text!==prior[i];
  const audit={phaseDisambiguationAttempted:true,phaseDisambiguationRaw:f?.raw,phaseDisambiguationConfidence:f?.confidence,
   phaseDisambiguationHistory:[...(c.phaseDisambiguationHistory||[]),{raw:f?.raw,confidence:f?.confidence,provider,model,accepted:corroborated}].slice(-2),
   phaseDisambiguationModel:model,phaseDisambiguationProvider:provider,phaseDisambiguationPreviousRaw:prior[i],phaseDisambiguationPreviousModel:c.model};
  samples[jobs[i].id]=corroborated?{...c,...f,...audit,provider,model,raw:s.text,confidence:s.confidence,problem:'',retryProblem:'',
   phaseRecheckRaw:s.text,phaseRecheckConfidence:s.confidence,phaseRecheckProblem:'',phaseRecheckProvider:provider,phaseRecheckModel:model,
   ...(changed||c.problem==='recheck-conflict'?{previousRaw:c.previousRaw??prior[i],previousModel:c.previousModel??c.model,
    latestRaw:s.text,latestModel:model,leadingDigitCorrected:true,correctionKind:'digit-context-reread'}:{})}:{...c,...audit};
 }
 return corroborated;
}
// Reference mode already permits an operator to use one reliably photographed
// phase and estimate unread companions. If Y has contradictory ink readings
// from distinct providers but the other two photographed phases agree twice,
// offer the literal B-phase value for review. Never mark Y as photographed
// or silently approve the electrically inconsistent raw candidates.
export function suggestCorroboratedPhaseReference(readings,jobs,samples){
 const groups=phaseGroups(jobs);
 return readings.map(row=>{
  if(row.value!==''||row.status!=='current-phase-review'||row.operatorApproval||!/^cur/.test(ERP_CANONICAL_BY_KEY[row.key]?.kind||''))return row;
  const group=groups.get(fieldId(row));if(group?.length!==3)return row;
  const phase=name=>group.find(j=>phaseNameForColumn(row.key,j.col)===name);
  const [r,y,b]=['R','Y','B'].map(phase);if(!r||!y||!b)return row;
  const [rs,ys,bs]=[r,y,b].map(j=>samples[j.id]);if(!rs||!ys||!bs||[rs,ys,bs].some(s=>s.phasePending))return row;
  if(!rs.phaseRecheckProvider||rs.phaseRecheckProvider!==ys.phaseRecheckProvider||rs.phaseRecheckProvider!==bs.phaseRecheckProvider)return row;
  const provider=rs.phaseRecheckProvider;
  const prior=[rs,ys,bs].map(s=>safeCloudSample({raw:s.phaseRecheckRaw,confidence:s.phaseRecheckConfidence,problem:s.phaseRecheckProblem},row.key));
  const [pr,py,pb]=prior;
  if(prior.some(s=>!/^\d{1,3}$/.test(s.text)||s.zeroMarker||s.confidence<.88||Number(s.text)<=0))return row;
  if(!phaseSpreadIssue(row.key,prior))return row;
  const compatible=(a,c)=>a!==c&&(a.length===c.length&&[...a].filter((v,i)=>v!==c[i]).length===1||a.length<c.length&&c.endsWith(a)||c.length<a.length&&a.endsWith(c));
  for(const candidate of ys.phaseDisambiguationHistory||[]){
   if(!candidate.provider||candidate.provider===provider||candidate.accepted)continue;
   const mates=[rs,ys,bs].map(s=>s.phaseDisambiguationHistory?.find(h=>h.provider===candidate.provider));
   if(mates.some(x=>!x))continue;
   const fresh=mates.map((s,i)=>safeCloudSample({raw:s.raw,confidence:s.confidence},row.key)),[fr,fy,fb]=fresh;
   if(fresh.some(s=>!/^\d{1,3}$/.test(s.text)||s.zeroMarker||s.confidence<.90||Number(s.text)<=0))continue;
   const stableB=fb.text===pb.text;
   // If B itself was a confused glyph, the new literal B is a REVIEW
   // alternative only when stable R corroborates the new B physically.
   // Preserve the previous B and Y in the evidence.
   const correctedB=!stableB&&compatible(pb.text,fb.text);
   const yAmbiguous=/^(?:8|18|78)$/.test(py.text)&&py.text===fy.text;
   const yConflict=yAmbiguous||compatible(py.text,fy.text)||compatible(String(ys.previousRaw??''),fy.text)&&!!ys.previousRaw;
   // A fallback may append a stray stroke to the R box (for example 37→377)
   // while preserving the B box. Keep the first provider's valid R literal
   // and require the independent reader to corroborate B before suggesting
   // the reference phase. The malformed R response is retained in evidence.
   const repeatedR=fr.text===pr.text+pr.text.at(-1);
   const rConsistent=fr.text===pr.text||stableB&&repeatedR;
   if(!rConsistent||(!stableB&&!correctedB)||!yConflict||phaseSpreadIssue(row.key,[pr,fb]))continue;
   const anchor=fb.text,estimatedY=String(Math.round((Number(pr.text)+Number(fb.text))/2));
   return {...row,anchorCol:b.col,suggested:anchor,phaseValues:{[r.col]:pr.text,[b.col]:fb.text},status:'current-phase-reference-review',
    phaseReferenceCandidate:{anchorCol:b.col,unclearCol:y.col,estimatedY,observedR:pr.text,observedB:fb.text,readers:[provider,candidate.provider],conflictingY:[py.text,fy.text],priorB:pb.text,corroboratedB:stableB},
    reason:`${repeatedR?`R ${pr.text} पहली फोटो reading है। B ${fb.text} दो स्वतंत्र OCR में समान है।`:stableB?`R ${pr.text} और B ${fb.text} दो स्वतंत्र OCR में समान हैं।`:`R ${pr.text} दो OCR में समान है। B की नई फोटो reading ${fb.text} (पहले ${pb.text}) है।`} Y ${py.text}/${fy.text} अस्पष्ट है। फोटो देखकर B ${anchor} संदर्भ स्वीकारें और Y अनुमान के रूप में दर्ज होगा।`};
  }
  return row;
 });
}
// Group by the printed equipment AND hour, so each focused page contains whole triplets.
export function suspectCurrentJobs(jobs,samples,readings=[],cal){
 const groups=phaseGroups(jobs),suspect=new Set(),leading=leadingDigitCandidates(jobs,samples,readings,cal);
 for(const [id,group] of groups){
  const key=group[0].key;
  const attempted=group.filter(j=>samples[j.id]).map(j=>safeCloudSample(samples[j.id],key));
  if(attempted.some(s=>s.problem||s.text&&stationVoltageStatus(key,s.text)==='range')||
    phaseSpreadIssue(key,attempted)||group.some(j=>leading.has(j.id)))suspect.add(id);
 }
 for(const row of readings){
  if(row.operatorApproval||row.status==='edited'||row.zeroMarker)continue;
  if(!row.evidence?.some(e=>samples[e.id])||row.value!==''&&!/review|conflict|range/.test(row.status))continue;
  if(phaseKeys.has(row.key))suspect.add(fieldId(row));
  const tf=row.key.match(/^(?:LOAD|MVA|V33|OIL|WIND)_(TF[12])$/);
  if(tf)suspect.add(fieldId({hour:row.hour,key:'CUR_'+tf[1]}));
 }
 return [...suspect].flatMap(id=>groups.get(id)||[]);
}
function assembleRawCloudReadings(jobs,samples){
  const readings=[];
  for(const hour of [...new Set(jobs.map(j=>j.hour))])for(const field of OFFLINE_FIELDS){
    const group=jobs.filter(j=>j.hour===hour&&j.key===field.key);
    const checked=group.map(j=>({...safeCloudSample(samples[j.id],field.key),col:j.col,job:j,cell:samples[j.id]}));
    const confidenceFloor=cloudConfidenceFloor(field.key);
    const explicitMarkers=checked.filter(s=>s.zeroMarker&&(!s.problem||s.problem==='weak')&&s.confidence>=.70);
    const corroboratedZero=phaseKeys.has(field.key)&&/^cur/.test(ERP_CANONICAL_BY_KEY[field.key]?.kind||'')&&explicitMarkers.length>=2&&
     !checked.some(s=>s.cell&&(s.cell.phasePending||s.problem==='recheck-conflict'||!s.zeroMarker&&s.raw!==''||
      s.zeroMarker&&s.problem&&s.problem!=='weak'));
    const clearMarker=checked.find(s=>s.zeroMarker&&!s.problem&&s.confidence>=confidenceFloor)||(corroboratedZero?explicitMarkers[0]:null);
    const phaseIssue=phaseKeys.has(field.key)&&(checked.some(s=>s.cell&&s.problem)||
      checked.some(s=>s.cell?.currentRecheck)&&(checked.some(s=>!s.text||stationVoltageStatus(field.key,s.text)==='range')||phaseSpreadIssue(field.key,checked)));
    const candidates=checked.some(s=>s.cell?.currentRecheck)?[...checked].sort((a,b)=>
      Number(phaseNameForColumn(field.key,b.col)==='Y')-Number(phaseNameForColumn(field.key,a.col)==='Y')):checked;
 const pick=clearMarker?{value:0,status:'written-zero',confidence:clearMarker.confidence,anchorCol:clearMarker.col,zeroMarker:clearMarker.zeroMarker}:chooseBoxReading(candidates,field.key);
 const digitCorrected=checked.some(s=>s.cell?.leadingDigitCorrected);
 const yPhase=digitCorrected?checked.find(s=>phaseNameForColumn(field.key,s.col)==='Y'&&s.text&&!s.problem):null;
 if(yPhase&&!phaseIssue){pick.value=Number(yPhase.suggested);pick.anchorCol=yPhase.col;pick.confidence=yPhase.confidence;}
    // Two equal model transcriptions are not proof that the third physical
    // current phase is wrong. Preserve every plausible disagreement for review.
    const blocked=!clearMarker&&(phaseIssue||pick.value===null||pick.status==='range'||pick.status==='conflict'||pick.confidence<confidenceFloor);
    const marker=pick.zeroMarker||(pick.value===null?checked.find(s=>s.zeroMarker&&s.suggested==='0')?.zeroMarker:'');
    const powerLimit=transformerPowerReviewLimit(field.key),unit=field.key.startsWith('MVA_')?'MVA':'MW';
    const powerProblem=powerLimit&&checked.find(s=>s.problem);
    const reason=digitCorrected&&!phaseIssue?'अंक मूल फोटो से दोबारा पढ़ा गया, उसी उपकरण के तीनों फेज़ की नई रीडिंग से मिलान हुआ।':powerProblem?.problem==='load-decimal-review'?'दशमलव नहीं दिखा। फोटो में बिंदु और उसके बाद का अंक जाँचें।':
     powerLimit&&Number(powerProblem?.suggested)>powerLimit?`फोटो का ${powerProblem.suggested} ${unit} इस ट्रांसफॉर्मर की ${powerLimit} MVA रेटिंग से ऊपर है। दशमलव और कॉलम जाँचें।`:'';
    // Number("18.0") is 18. Keep the literal fractional digits for power in
    // both the review grid and the MW text sent to SAP.
    const value=powerLimit&&!marker&&checked[0]?.text?checked[0].text.replace(',','.'):String(pick.value);
    const recheckedWholeMva=unit==='MVA'&&checked[0]?.cell?.sameLiteralRechecked&&/^\d+$/.test(checked[0].raw)&&Number(checked[0].raw)>0;
    readings.push({hour,key:field.key,anchorCol:pick.anchorCol,...(recheckedWholeMva?{recheckedWholeMva:true}:{}),...(reason?{reason}:{}),...(marker?{zeroMarker:marker}:{}),phaseValues:field.cols.length>1?observedPhaseValues(checked,field.key,confidenceFloor):undefined,value:blocked?'':value,suggested:blocked?(pick.value===null?checked.find(s=>s.suggested)?.suggested||'':String(pick.value)):'',status:blocked?(phaseIssue?'current-phase-review':pick.value!==null?pick.status:checked.find(s=>s.problem&&s.problem!=='unread')?.problem||'unread'):pick.status,
      evidence:checked.map(s=>({id:s.job.id,col:s.job.col,text:s.raw,confidence:s.confidence,problem:s.problem,model:s.cell?.model,previousRaw:s.cell?.previousRaw,latestRaw:s.cell?.latestRaw,previousModel:s.cell?.previousModel,latestModel:s.cell?.latestModel,retryRaw:s.cell?.retryRaw,retryModel:s.cell?.retryModel,retryProblem:s.cell?.retryProblem,...(s.cell?.leadingDigitCorrected?{leadingDigitCorrected:true,correctionKind:s.cell.correctionKind}:{}),...(s.cell?.phaseDisambiguationAttempted?{phaseDisambiguationRaw:s.cell.phaseDisambiguationRaw,phaseDisambiguationConfidence:s.cell.phaseDisambiguationConfidence,phaseDisambiguationModel:s.cell.phaseDisambiguationModel,phaseDisambiguationPreviousRaw:s.cell.phaseDisambiguationPreviousRaw,phaseDisambiguationPreviousModel:s.cell.phaseDisambiguationPreviousModel}:{}),photo:s.job.evidencePhoto??s.job.box.toDataURL('image/jpeg',.9)}))});
  }
  return readings.map(r=>r.zeroMarker&&r.value==='0'?{...r,phaseValues:Object.fromEntries((OFFLINE_FIELDS.find(f=>f.key===r.key)?.cols||[]).map(c=>[c,'0']))}:r);
}
function reviewCloudReadings(readings){
  return reviewErpTemporalReadings(reviewStationReadings(reviewTransformerPowerFromCurrent(reviewImpossibleMwOverMva(readings))));
}
export function assembleCloudReadings(jobs,samples,cal){
  return holdLeadingDigitReadings(reviewCloudReadings(assembleRawCloudReadings(jobs,samples)),jobs,samples,cal);
}
export async function readCloudErpGrid(cal,hours,{provider,signal,onProgress=()=>{},onCheckpoint,previous=null,contrast=20,original=false,request,phaseMode='all',preferredPhase='Y',temperatureAnchor='both'}={}){
  assertOcrScanProvider(provider);
  if(previous?.offline)throw Error('Cloud से दोबारा जाँच के लिए पहले cloud scan खोलें।');
  if(previous)previous={...previous,readings:reviewErpTemporalReadings(previous.readings)};
  const jobs=makeCloudGridJobs(cal,hours),allIds=new Set(jobs.map(j=>j.id));
  const samples=Object.fromEntries(Object.entries(previous?.samples||{}).filter(([id])=>allIds.has(id)));
  const oldLeading=leadingDigitCandidates(jobs,samples,previous?.readings||[],cal);
  const reviewFields=new Set([...(previous?.readings||[]).filter(r=>r.value==='').map(r=>`${r.hour}:${r.key}`),...jobs.filter(j=>oldLeading.has(j.id)).map(fieldId)]);
  const initialIds=new Set(erpGridManifest(hours,{phaseMode,preferredPhase,temperatureAnchor}).map(j=>j.id));
  let pending=previous?jobs.filter(j=>reviewFields.has(`${j.hour}:${j.key}`)):jobs.filter(j=>initialIds.has(j.id));
  const phaseRetryIds=new Set();
  if(previous){
   const protectedIds=new Set(previous.readings.filter(r=>r.operatorApproval||r.status==='edited').map(fieldId));
   const companions=suspectCurrentJobs(jobs,samples,previous.readings,cal).filter(j=>!protectedIds.has(fieldId(j))&&
    (reviewFields.has(fieldId(j))||previous.readings.some(r=>r.hour===j.hour&&r.value===''&&/^(?:LOAD|MVA|V33|OIL|WIND)_TF[12]$/.test(r.key)&&j.key==='CUR_'+r.key.split('_')[1])));
   const attemptedGroups=new Set(jobs.filter(j=>samples[j.id]).map(fieldId));
   const triplets=[...new Map([...pending.filter(j=>phaseKeys.has(j.key)&&attemptedGroups.has(fieldId(j))),...companions].map(j=>[j.id,j])).values()]
    .sort((a,b)=>a.hour-b.hour||a.key.localeCompare(b.key)||a.col-b.col);
   for(const j of triplets){phaseRetryIds.add(j.id);prepareCurrentRetry(j,samples,oldLeading);}
   pending=[...triplets,...pending.filter(j=>!phaseKeys.has(j.key)||initialIds.has(j.id)&&!phaseRetryIds.has(j.id))];
  }
  if(!pending.length)return previous;
  let providerMs=0;
  const start=Date.now(),ctrl=new AbortController(),abort=()=>ctrl.abort();
  if(signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
  signal?.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,GRID_SCAN_TIMEOUT_MS);let pass;
  const makeResult=stats=>{
   resolveLeadingDigitRechecks(jobs,samples);
   const raw=assembleRawCloudReadings(jobs,samples);
   // A partial retry can contain earlier operator decisions for other fields.
   const approved=new Map((previous?.readings||[]).filter(r=>r.operatorApproval||r.status==='edited').map(r=>[fieldId(r),r]));
   const shiftGate=assessErpShift(raw.map(r=>approved.get(fieldId(r))||r));
   let readings=reviewCloudReadings(raw);
   if(previous)readings=reviewStationReadings(readings.map(r=>previous.readings.find(p=>p.hour===r.hour&&p.key===r.key&&p.value!==''&&(p.operatorApproval||p.status==='edited'||!r.evidence.some(e=>phaseRetryIds.has(e.id))))||r));
   readings=holdLeadingDigitReadings(readings,jobs,samples,cal);
   if(phaseMode==='reference')readings=suggestCorroboratedPhaseReference(readings,jobs,samples);
   readings=applyStationTemperatureEstimates(readings);
   if(phaseMode==='reference')readings=applyReferencePhaseEstimates(readings);
   readings=suggestStationMva(readings);
   const answeredGroups=new Set(jobs.filter(j=>samples[j.id]).map(j=>`${j.hour}:${j.key}`));
   const requested=jobs.filter(j=>samples[j.id]||stats.attemptedIds.has(j.id)||initialIds.has(j.id)&&(phaseMode!=='reference'||!answeredGroups.has(`${j.hour}:${j.key}`)));
   const coverage=gridCoverage(requested,samples,readings,stats),{attemptedIds,...summary}=stats;
   return {...summary,providerMs,readings,shiftGate,samples:{...samples},coverage,readingsComplete:coverage.reviewReadings===0,hours:[...new Set(hours)].sort((a,b)=>a-b),provider,offline:false,partial:incompleteGridResponse(coverage,stats.errors),layout:'vertical-columns',phaseMode,preferredPhase,temperatureAnchor,preprocessing:original?'original':`grayscale + ${contrast}% contrast`,totalMs:Date.now()-start,rechecked:!!previous};
  };
  const snapshot=stats=>onCheckpoint?.({...makeResult(stats),checkpoint:true,partial:true,readingsComplete:false});
  try{
   const send=async(page,{recovery,index,currentRecheck=false,disambiguate=false,alternateView=false,providerOverride,excludeProviders}={})=>{
     const phaseContext=page.some(j=>phaseRetryIds.has(j.id));
     const focused=!!previous||recovery||currentRecheck;
     const image=(disambiguate&&!alternateView?renderTripletDisambiguation(cal,page):focused?renderHandwritingBoxes(cal,page,{contrast,width:alternateView?480:300,height:alternateView?220:145,phaseContext}):renderCloudGridPage(page,{original,contrast})).toDataURL('image/jpeg',.97).split(',')[1];
     const requestedProvider=providerOverride||provider;
     const options={prompt:buildCloudGridPrompt(page,{focused,dualView:focused,phaseContext,disambiguate,alternateView}),extract:answer=>parseCloudGridAnswer(answer,page),reasoningEffort:disambiguate?'medium':focused?'low':'none',signal:ctrl.signal,timeoutMs:Math.min(disambiguate?42000:65000,Math.max(1,GRID_SCAN_TIMEOUT_MS-(Date.now()-start))),cachePage:true,bypassCache:focused,provider:requestedProvider,excludeProviders,maxTokens:disambiguate?1024:4096};
     const requestedAt=Date.now();
     try{
     const reply=request?await request(image,options):await cloudVision(image,{...options,onProviderStall:(p,b)=>onProgress(0,pending.length,`${OCR_LABELS[p]||p} से जवाब नहीं आ रहा — ${OCR_LABELS[b]||b} भी वही हिस्सा पढ़ रहा है`),onProviderChange:p=>onProgress(0,pending.length,`${p} backup से भाग ${index} पढ़ रहे हैं`),onProviderWait:(p,ms)=>onProgress(0,pending.length,`${p} की मिनट-सीमा; ${Math.ceil(ms/1000)} सेकंड बाद फिर कोशिश`)});
     return {...reply,__source:reply.__source||requestedProvider,__model:reply.__model||requestedProvider};
     }finally{providerMs+=Date.now()-requestedAt}
    };
   pass=await runGridPages({jobs:pending,recoverMissing:j=>!phaseKeys.has(j.key),pages:paginateCloudGridJobs(pending,{focused:!!previous,separateHours:phaseMode==='reference'}),recoveryPageCells:CLOUD_FOCUSED_BATCH,samples,signal:ctrl.signal,onProgress,onCheckpoint:snapshot,previousModels:previous?.models||[],merge:(a,b)=>phaseRetryIds.has(b.id)?mergeCurrentRecheckSamples(a,b):mergeCloudSamples(a,b),send});
   const leading=leadingDigitCandidates(jobs,samples,previous?.readings||[],cal);
   const retry=suspectCurrentJobs(jobs,samples,assembleCloudReadings(jobs,samples,cal),cal)
    .filter(j=>!previous||reviewFields.has(fieldId(j))&&!phaseRetryIds.has(j.id));
   // Mark all required companions before starting: timeout/quota must leave a
   // review item, never fill unread companions using the ±1 estimate.
   for(const j of retry){phaseRetryIds.add(j.id);prepareCurrentRetry(j,samples,leading);}
   if(retry.length&&!ctrl.signal.aborted){
    onProgress(0,retry.length,'संदिग्ध रीडिंग · उसी उपकरण और घंटे के R/Y/B बॉक्स दोबारा');
    const check=await runGridPages({jobs:retry,pages:paginateCloudGridJobs(retry,{focused:true}),samples,signal:ctrl.signal,onProgress,onCheckpoint:snapshot,
     previousModels:pass.models,recoveryPageCells:CLOUD_FOCUSED_BATCH,merge:mergeCurrentRecheckSamples,send:(page,o)=>send(page,{...o,currentRecheck:true})});
    pass={...pass,models:check.models,errors:[...pass.errors,...check.errors],attemptedIds:new Set([...pass.attemptedIds,...check.attemptedIds]),completedPages:pass.completedPages+check.completedPages,attemptedPages:pass.attemptedPages+check.attemptedPages,currentRecheckBoxes:retry.length};
   }
   // At most two independent, differently rendered checks of ONE disputed
   // triplet. A failed or over-limit reader cannot win its own reread.
   if(!pass.errors.length&&!ctrl.signal.aborted&&GRID_SCAN_TIMEOUT_MS-(Date.now()-start)>=20000){
    const disputed=chooseDisputedTriplet(jobs,samples);
    if(disputed.length){
     onProgress(0,3,'अलग-अलग फेज़ में बड़ा अंतर · मूल फोटो की लिखावट का अंतिम मिलान');
     const excluded=new Set(disputed.map(j=>samples[j.id]?.phaseRecheckProvider||samples[j.id]?.provider).filter(Boolean));
     let accepted=false,lastError=null;
     for(let attempt=0;attempt<2&&!accepted&&!ctrl.signal.aborted&&GRID_SCAN_TIMEOUT_MS-(Date.now()-start)>=18000;attempt++){
      const providerOverride=['gemini','groq','openrouter','tokenharbor','euron','coarena'].find(p=>!excluded.has(p));
      if(!providerOverride)break;
      pass.attemptedPages++;
      try{
       // A focused Gemini read of the original and the rule-lightened image
       // correctly transcribed all three difficult glyphs in the phone test.
       // Give this small request its own bounded window instead of cancelling
       // it as soon as a faster weaker reader replies. On failure the next
       // differently rendered attempt can use other independent providers.
       const dedicatedGemini=attempt===0&&providerOverride==='gemini';
       const blocked=dedicatedGemini?CLOUD_OCR_PROVIDERS.filter(p=>p!=='gemini'):[...excluded];
       const reply=await send(disputed,{recovery:true,currentRecheck:true,index:pass.attemptedPages,disambiguate:true,alternateView:attempt>0,providerOverride,excludeProviders:blocked});
       excluded.add(reply.__source);
       accepted=applyDisputedTripletAnswer(disputed,samples,reply,reply.__source,reply.__model);
       pass.completedPages++;pass.disambiguationBoxes=(pass.disambiguationBoxes||0)+3;pass.models=[...new Set([...pass.models,reply.__model])];lastError=null;
      }catch(e){excluded.add(providerOverride);lastError=e}
     }
     if(lastError)pass.errors.push('करंट के अंकों का अंतिम मिलान: '+lastError.message);
     try{await snapshot(pass)}catch(e){onProgress(0,disputed.length,'Checkpoint नहीं सहेजा: '+e.message)}
    }
   }
   if(!previous&&!pass.errors.length&&!ctrl.signal.aborted){
    const pages=planErpAccuracyReview(jobs,assembleCloudReadings(jobs,samples,cal),samples,{maxPages:2-pass.recoveryPages,isCurrent:key=>phaseKeys.has(key)});
    for(const page of pages){
     if(ctrl.signal.aborted||GRID_SCAN_TIMEOUT_MS-(Date.now()-start)<12000)break;
     onProgress(0,page.length,'संदिग्ध अंक: मूल और साफ फोटो से दोबारा मिलान');
     pass.attemptedPages++;for(const j of page)pass.attemptedIds.add(j.id);
     try{
      const reply=await send(page,{recovery:true,index:pass.attemptedPages});
      for(const cell of reply.cells)samples[cell.id]={...mergeCloudSamples(samples[cell.id],{...cell,provider:reply.__source,model:reply.__model}),accuracyChecked:true};
      pass.completedPages++;pass.accuracyPages=(pass.accuracyPages||0)+1;pass.accuracyBoxes=(pass.accuracyBoxes||0)+page.length;
      pass.models=[...new Set([...pass.models,reply.__model])];
     }catch(e){pass.errors.push('संदिग्ध अंक की जाँच: '+e.message);break}
     try{await snapshot(pass)}catch(e){onProgress(0,page.length,'Checkpoint नहीं सहेजा: '+e.message)}
    }
   }
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
  if(!pass.completedPages&&!previous)throw Error(pass.errors.join('\n')||'किसी बॉक्स की OCR पूरी नहीं हुई।');
  return makeResult(pass);
}

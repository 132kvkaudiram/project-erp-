// Station logsheet geometry. OCR only reads pixels inside calibrated boxes.
// Unreadable cells abstain; no range-based digit repair or blank-to-zero inference.
import {makeCanvas,toGray,binarise,detectVerticalLines,columnDarkness} from './erpStripScan.js';
import {randomPhaseCompanion,phaseEstimateTolerance} from './erpPhaseEstimates.js';
import {recognizeBoxDigits} from './digitCnn.js';
import {offlineRecognize} from './alternativeOcr.js';
import {ERP_CANONICAL_BY_KEY,erpValueInRange,isErpZeroWord,erpZeroMarker} from './erpTemplate.js';
import {guardOfflineCandidate} from '../config/offlineOcrRules.js';
import {reviewStationReadings,applyStationTemperatureEstimates,ERP_STATION_RULES,stationVoltageStatus} from '../config/erpStationRules.js';
import {assessErpShift} from './erpShiftGate.js';
import {erpCurrentReviewReason} from './erpCurrentLimits.js';
import {localGridCellRect} from './gridCellGeometry.js';
import {checkDailyMeterPairs,dailyGridFields,dailyFieldsForRow,requireDailyPrevious} from './meterReadingRules.js';
import {checkDailyMeterContext} from './dailyOcrContext.js';
import {highQualityDrawing,enhanceOcrCanvas} from './ocrImageQuality.js';
import {originalGridTile} from './gridSourceCrop.js';

export const SHEET_ROWS=[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,18.5,19,19.5,20,20.5,21,21.5,22,23,24];
// Physical leaf columns: TIME, 3x132kV bays, 9xTF1, 9xTF2,
// ten 33kV triplets, weather, DC, capacitor voltage + R/Y/B.
// On the printed form each transformer has three normal-width phase boxes
// and six narrower boxes. Treating all nine as identical drifts into oil/MW.
const TRANSFORMER_COL_WEIGHTS=[.8,.8,.8,1,1,1,.8,.8,.8];
export const SHEET_COL_WEIGHTS=[
  1,...Array(9).fill(1),...TRANSFORMER_COL_WEIGHTS,...TRANSFORMER_COL_WEIGHTS,
  ...Array(30).fill(1),1.83,2.35,1.42,1,1.05,1.1,
];
export const OFFLINE_FIELDS=[
 {key:'CUR_GOLA',cols:[6,4,5]}, {key:'V132',cols:[7,8,9]},
 {key:'WIND_TF1',cols:[11]}, {key:'V33_TF1',cols:[12]}, {key:'CUR_TF1',cols:[15,13,14]}, {key:'OIL_TF1',cols:[16]}, {key:'LOAD_TF1',cols:[17]}, {key:'MVA_TF1',cols:[18]},
 {key:'WIND_TF2',cols:[20]}, {key:'V33_TF2',cols:[21]}, {key:'CUR_TF2',cols:[24,22,23]}, {key:'OIL_TF2',cols:[25]}, {key:'LOAD_TF2',cols:[26]}, {key:'MVA_TF2',cols:[27]},
 {key:'CUR_GOEL',cols:[33,31,32]}, {key:'CUR_TEHSIL',cols:[39,37,38]}, {key:'CUR_BASGAON',cols:[42,40,41]},
 {key:'CUR_UNVAL',cols:[45,43,44]}, {key:'CUR_GAJPUR',cols:[48,46,47]},
 {key:'CUR_TFI',cols:[54,52,53]}, {key:'CUR_TFII',cols:[57,55,56]}, {key:'CUR_CAP',cols:[63,61,62]},
];
export function phaseNameForColumn(key,col){
 const f=OFFLINE_FIELDS.find(f=>f.key===key);if(!f||f.cols.length!==3)return '';
 const i=f.cols.indexOf(Number(col));return (key==='V132'?['R','Y','B']:['B','R','Y'])[i]||'';
}
export function referenceColumn(key,phase='Y'){
 const field=OFFLINE_FIELDS.find(f=>f.key===key);
 return field?.cols.find(col=>phaseNameForColumn(key,col)===phase)??field?.cols[0];
}
export function canonicalFromGridReadings(readings){
 const grid={};for(const c of readings){
  if(ERP_CANONICAL_BY_KEY[c.key]?.kind==='mva')continue; // MVA stays in local OCR review.
  if(c.value===''||!/^\d+(\.\d+)?$/.test(c.value))continue;
  const phases={};for(const [col,value] of Object.entries(c.phaseValues||{})){
   const phase=phaseNameForColumn(c.key,col);if(phase&&/^\d+(\.\d+)?$/.test(value))phases[phase]=value;
  }
  const estimatedPhases=(c.estimatedCols||[]).map(col=>phaseNameForColumn(c.key,col));
  (grid[c.hour]||={})[c.key]={v:c.value,s:c.operatorApproval||c.status==='edited'?'manual':'single',phases,estimatedPhases,referencePhase:phaseNameForColumn(c.key,c.anchorCol),phaseEstimateTolerance:c.phaseEstimateTolerance,source:c.temperatureEstimate?'station-temperature-estimate':c.operatorApproval?'operator-approved':'grid-reviewed',...(c.zeroMarker&&Number(c.value)===0?{zeroMarker:c.zeroMarker}:{}),...(c.operatorApproval?{operatorApproval:c.operatorApproval}:{}),...(c.temperatureEstimate?{temperatureEstimate:c.temperatureEstimate,estimated:true}:{} )};
 }
 for(const row of Object.values(grid))if(row.V33_TF1)row.V33={...row.V33_TF1};
 return grid;
}
export function applyReferencePhaseEstimates(readings,{random=Math.random}={}){
 return readings.map(c=>{
  const f=OFFLINE_FIELDS.find(f=>f.key===c.key);if(f?.cols.length!==3||c.value===''||!/^\d+$/.test(c.value))return c;
  const anchor=f.cols.includes(c.anchorCol)?c.anchorCol:referenceColumn(c.key),n=Number(c.value),oldEst=new Set(c.estimatedCols||[]);
  const kind=ERP_CANONICAL_BY_KEY[c.key]?.kind,tolerance=phaseEstimateTolerance(kind);
  const reason=erpCurrentReviewReason(c.key,kind,n);
  if(reason){
   // Keep literal phases available for review. Never carry forward companions
   // sampled from an older, now implausible anchor.
   const observed=Object.fromEntries(Object.entries(c.phaseValues||{}).filter(([col])=>!oldEst.has(Number(col))));
   observed[anchor]=c.value;
   const {phaseEstimateAnchor,...rest}=c;
   const keepManual=c.operatorApproval||c.status==='edited';
   return {...rest,anchorCol:anchor,phaseValues:observed,estimatedCols:[],...(keepManual?{}:{value:'',suggested:String(c.value),status:'current-limit-review',reason})};
  }
  const sameAnchor=String(c.phaseValues?.[anchor])===String(c.value)&&(!c.phaseEstimateAnchor||c.phaseEstimateAnchor.col===anchor);
  const phases=Object.fromEntries(Object.entries(c.phaseValues||{}).filter(([col,v])=>!oldEst.has(Number(col))||sameAnchor&&Math.abs(Number(v)-n)<=tolerance));phases[anchor]=c.value;
  const estimatedCols=[...oldEst].filter(col=>col!==anchor&&phases[col]!==undefined);
  for(const col of f.cols){if(phases[col]!==undefined&&phases[col]!=='')continue;
   const value=randomPhaseCompanion(n,kind,random);if(value===null)continue;
   phases[col]=value;estimatedCols.push(col);
  }
  return {...c,anchorCol:anchor,phaseValues:phases,estimatedCols,phaseMode:'reference',phaseEstimateTolerance:tolerance,phaseEstimateAnchor:{col:anchor,value:c.value}};
 });
}
export function fitBoundaries(lines,length,weights){
 const total=weights.reduce((a,b)=>a+b,0);let sum=0;
 const out=[0];
 for(let i=0;i<weights.length-1;i++){
  sum+=weights[i];const ideal=length*sum/total;
  const nearby=lines.filter(n=>n>out.at(-1)+3&&Math.abs(n-ideal)<length*weights[i]/total*.38);
  out.push(nearby.length?nearby.reduce((a,b)=>Math.abs(a-ideal)<Math.abs(b-ideal)?a:b):ideal);
 }
 out.push(length);return out;
}
function rowLines(bin,w,h){
 const raw=[];for(let y=0;y<h;y++){let n=0;for(let x=0;x<w;x++)n+=bin[y*w+x];if(n/w>.5)raw.push(y);}
 const out=[];let a=[];for(const y of raw){if(a.length&&y-a.at(-1)>3){out.push(a.reduce((s,n)=>s+n,0)/a.length);a=[]}a.push(y)}
 if(a.length)out.push(a.reduce((s,n)=>s+n,0)/a.length);return out;
}
export function cleanRuleLines(lines,strength,w){
 const out=[...lines];const gaps=out.slice(1).map((x,i)=>x-out[i]).filter(g=>g>25).sort((a,b)=>a-b),median=gaps[Math.floor(gaps.length/2)]||w/64;
 for(let i=1;i<out.length;i++)if(out[i]-out[i-1]<median*.48){const remove=strength[out[i]]>strength[out[i-1]]?i-1:i;out.splice(remove,1);i=Math.max(0,i-2)}
 if(out.length&&out[0]<median*.5)out[0]=0;
 if(w-out.at(-1)>median*.5)out.push(w);else out[out.length-1]=w;
 // A missing single line in the regular feeder region. Weather/DC are
 // deliberately wide, so never subdivide the last five columns this way.
 for(let i=1;i<out.length-5&&out.length<65;i++)if(out[i]-out[i-1]>median*1.8&&out[i]-out[i-1]<median*2.3){out.splice(i,0,(out[i]+out[i-1])/2);i++;}
 return out;
}
function longVerticalRuleEvidence(binary,w,h,bandY=[.06,.94]){
 const y0=Math.floor(h*bandY[0]),y1=Math.floor(h*bandY[1]),bandH=Math.max(1,y1-y0);
 const minRun=Math.max(10,Math.round(bandH*.07)),maxGap=3,evidence=new Float32Array(w);
 for(let x=0;x<w;x++){
  let covered=0,start=-1,last=-1,gap=0;
  for(let y=y0;y<y1;y++){
   const at=y*w+x,dark=!!(binary[at]||(x>0&&binary[at-1])||(x+1<w&&binary[at+1]));
   if(dark){if(start<0)start=y;last=y;gap=0;}
   else if(start>=0&&++gap>maxGap){if(last-start+1>=minRun)covered+=last-start+1;start=-1;gap=0;}
  }
  if(start>=0&&last-start+1>=minRun)covered+=last-start+1;
  evidence[x]=covered/bandH;
 }
 return evidence;
}
function dilateRuleEvidence(evidence,radius){
 const out=new Float32Array(evidence.length),w=evidence.length;
 for(let x=0;x<w;x++){
  let best=0;
  for(let d=-radius;d<=radius;d++){
   const at=x+d;if(at<0||at>=w)continue;
   const value=evidence[at]*(1-Math.abs(d)/(radius+1));if(value>best)best=value;
  }
  out[x]=best;
 }
 return out;
}
const projectTemplateFraction=(u,q)=>u*(1+q)/(1+q*u);
function registerGridTemplate(template,evidence,w){
 const count=template.length-1,pitch=w/count,radius=Math.max(2,Math.round(pitch*.2));
 const scoreMap=dilateRuleEvidence(evidence,radius),edge=pitch*.25,limit=Math.round(w*.06);
 const fractions=template.map(x=>x/w);
 const score=(left,right,q)=>{
  let value=0,visible=0,supported=0;
  for(let i=1;i<count;i++){
   const x=left+(right-left)*projectTemplateFraction(fractions[i],q);
   if(x<edge||x>w-edge)continue;
   visible++;const strength=Math.min(1,scoreMap[Math.max(0,Math.min(w-1,Math.round(x)))]/.6);
   value+=strength;if(strength>=.5)supported++;
  }
  return {value,visible,supported,support:visible?supported/visible:0};
 };
 const penalty=(left,right,q)=>2*(Math.abs(left)+Math.abs(right-w))/(2*pitch)+.5*Math.abs(q)/.02;
 let best=null;
 const consider=(left,right,q)=>{
  const s=score(left,right,q),total=s.value-penalty(left,right,q)-.35*(count-1-s.visible);
  if(!best||total>best.total)best={...s,total,left,right,q};
 };
 for(let left=-limit;left<=limit;left+=6)for(let right=w-limit;right<=w+limit;right+=6)
  for(let n=-5;n<=5;n++)consider(left,right,n*.02);
 let near={...best};
 for(let left=near.left-6;left<=near.left+6;left+=2)for(let right=near.right-6;right<=near.right+6;right+=2)
  for(let n=-4;n<=4;n++)consider(left,right,near.q+n*.005);
 near={...best};
 for(let left=near.left-2;left<=near.left+2;left++)for(let right=near.right-2;right<=near.right+2;right++)
  for(let n=-2;n<=2;n++)consider(left,right,near.q+n*.0025);
 return best;
}
function refineRegisteredBoundaries(template,evidence,w,registration){
 const count=template.length-1,pitch=w/count,base=template.map((x,i)=>i===0?0:i===count?w:
  registration.left+(registration.right-registration.left)*projectTemplateFraction(x/w,registration.q));
 const raw=dilateRuleEvidence(evidence,Math.max(2,Math.round(pitch*.1))),smooth=new Float32Array(w),k=Math.max(2,Math.round(pitch*.1));
 for(let x=0;x<w;x++){
  let sum=0,weight=0;for(let d=-k;d<=k;d++){const at=x+d;if(at<0||at>=w)continue;const wt=k+1-Math.abs(d);sum+=raw[at]*wt;weight+=wt;}
  smooth[x]=weight?sum/weight:0;
 }
 const visible=[];for(let i=1;i<count;i++)if(base[i]>=pitch*.25&&base[i]<=w-pitch*.25)visible.push(i);
 const unary=x=>Math.min(1,smooth[Math.max(0,Math.min(w-1,Math.round(x)))]/.6);
 const candidates=visible.map(i=>({i,lo:Math.max(1,Math.round(base[i]-pitch*.75)),hi:Math.min(w-2,Math.round(base[i]+pitch*.75))}));
 const result=base.slice();let groupStart=0;
 while(groupStart<candidates.length){
  let groupEnd=groupStart+1;while(groupEnd<candidates.length&&candidates[groupEnd].i===candidates[groupEnd-1].i+1)groupEnd++;
  const dp=[],back=[];
  for(let k0=groupStart;k0<groupEnd;k0++){
   const c=candidates[k0],i=c.i,size=c.hi-c.lo+1;dp[k0]=new Float64Array(size);back[k0]=new Int32Array(size).fill(-1);
   for(let x=c.lo;x<=c.hi;x++){
    const prior=-.4*((x-base[i])/pitch)**2,ink=unary(x);
    if(k0===groupStart){dp[k0][x-c.lo]=ink+prior;continue;}
    const prev=candidates[k0-1],gap=base[i]-base[i-1];let best=-Infinity,at=-1;
    for(let xp=prev.lo;xp<=prev.hi;xp++){
     const ratio=(x-xp)/gap;if(ratio<.55||ratio>1.6)continue;
     const value=dp[k0-1][xp-prev.lo]-6*(ratio-1)**2;if(value>best){best=value;at=xp-prev.lo;}
    }
    dp[k0][x-c.lo]=at<0?-1e9:best+ink+prior;back[k0][x-c.lo]=at;
   }
  }
  const last=groupEnd-1;let at=0,best=-Infinity;
  for(let j=0;j<dp[last].length;j++)if(dp[last][j]>best){best=dp[last][j];at=j;}
  for(let k0=last;k0>=groupStart;k0--){const c=candidates[k0];result[c.i]=c.lo+at;at=back[k0][at];if(at<0)at=0;}
  groupStart=groupEnd;
 }
 result[0]=0;result[count]=w;
 for(let i=1;i<count;i++)if(!Number.isFinite(result[i])||result[i]-result[i-1]<2)return null;
 if(result[count]-result[count-1]<2)return null;
 return result;
}

// A curved sheet can have a complete printed lattice in every short band
// even though a single vertical projection has almost no continuous rules.
// Use a well-supported centre band to identify the column numbers, then
// follow each number into the neighbouring bands inside a bounded corridor.
// A band that would move an entire column into its neighbour is rejected.
function recoverBandedColumns(template,binary,w,h){
 const count=template.length-1,pitch=w/count,half=Math.max(12,Math.round(h*.029));
 if(h<120||pitch<10)return null;
 const bandCount=13,bands=[];
 for(let i=0;i<bandCount;i++){
  const y=(i+.5)*h/bandCount,a=Math.max(0,Math.floor(y-half)),b=Math.min(h,Math.ceil(y+half));
  const evidence=longVerticalRuleEvidence(binary,w,h,[a/h,b/h]);
  const registration=registerGridTemplate(template,evidence,w);
  const xs=registration.support>=.72?refineRegisteredBoundaries(template,evidence,w,registration):null;
  bands.push({y,registration,xs});
 }
 const centre=Math.floor(bands.length/2);
 const anchor=bands.map((band,i)=>({band,i})).filter(({band})=>band.xs&&band.registration.support>=.85)
  .sort((a,b)=>Math.abs(a.i-centre)-Math.abs(b.i-centre)||b.band.registration.support-a.band.registration.support)[0];
 if(!anchor)return null;
 const accepted=new Map([[anchor.i,anchor.band]]);
 for(const direction of [-1,1]){
  let previous=anchor.band;
  for(let i=anchor.i+direction;i>=0&&i<bands.length;i+=direction){
   const band=bands[i];
   if(!band.xs)continue;
   const distance=Math.abs(band.y-previous.y)/(h/bandCount);
   // Independent template registrations may jump by a whole cell where a
   // handwritten stroke resembles a rule. A real printed lattice drifts
   // gradually from one narrow strip to the next.
   const consistent=band.xs.every((x,index)=>{
    if(index===0||index===count)return true;
    const margin=Math.min(previous.xs[index]-previous.xs[index-1],previous.xs[index+1]-previous.xs[index]);
    return Math.abs(x-previous.xs[index])<=Math.max(3,margin*.48*Math.min(1.5,distance));
   });
   if(consistent){accepted.set(i,band);previous=band;}
  }
 }
 const reliable=[...accepted.entries()].sort((a,b)=>a[0]-b[0]);
 if(reliable.length<Math.ceil(bandCount*.8)||reliable[0][0]>1||reliable.at(-1)[0]<bandCount-2||
   reliable.some(([i],n)=>n>0&&i-reliable[n-1][0]>2))return null;
 const support=reliable.reduce((sum,[,b])=>sum+b.registration.support,0)/reliable.length;
 return {xs:anchor.band.xs,bands:reliable.map(([,b])=>({y:b.y,xs:b.xs})),registration:{
  left:anchor.band.registration.left,right:anchor.band.registration.right,q:anchor.band.registration.q,
  support,bandCount,reliableBands:reliable.length,minBandSupport:Math.min(...reliable.map(([,b])=>b.registration.support))}};
}
export function selectInitialGridColumns(vertical,w,weights,columnCounts=null,binary=null){
 const expectedGrid=fitBoundaries([],w,weights);
 const cleaned=weights.length===64&&columnCounts?cleanRuleLines(vertical,columnCounts,w):vertical;
 const complete=cleaned.length===weights.length+1&&
  (weights.length!==64||cleaned.slice(1,-1).every((x,i)=>Math.abs(x-expectedGrid[i+1])<=Math.min(expectedGrid[i+1]-expectedGrid[i],expectedGrid[i+2]-expectedGrid[i+1])*.7));
 if(complete)return {xs:[0,...cleaned.slice(1,-1),w],complete:true,mode:'observed-lattice',cleaned,expectedGrid};
 if(weights.length===64&&binary?.length&&binary.length%w===0){
  const height=binary.length/w,evidence=longVerticalRuleEvidence(binary,w,height),registration=registerGridTemplate(expectedGrid,evidence,w);
  if(registration.support>=.6){
   const refined=refineRegisteredBoundaries(expectedGrid,evidence,w,registration);
   const count=weights.length,global=expectedGrid.map((x,i)=>i===0?0:i===count?w:
    registration.left+(registration.right-registration.left)*projectTemplateFraction(x/w,registration.q));
   const xs=refined||global;
   if(xs.every((x,i)=>Number.isFinite(x)&&(!i||x-xs[i-1]>=2)))return {xs,complete:false,mode:refined?'global-rule-registration':'global-rule-registration-no-local-snap',cleaned,expectedGrid,registration:{left:registration.left,right:registration.right,q:registration.q,support:registration.support}};
  }
  const banded=recoverBandedColumns(expectedGrid,binary,w,height);
  if(banded)return {xs:banded.xs,columnBands:banded.bands,complete:false,mode:'banded-rule-registration',cleaned,expectedGrid,registration:{...banded.registration,initialSupport:registration.support}};
  return {xs:expectedGrid,complete:false,mode:'weighted-template',cleaned,expectedGrid,registration:{left:registration.left,right:registration.right,q:registration.q,support:registration.support,reason:'low-rule-support-or-spacing'}};
 }
 // A one-dimensional projection cannot distinguish a printed rule from a
 // vertical pen stroke, so retain the known template when image evidence is absent.
 const xs=weights.length===64?expectedGrid:fitBoundaries(vertical,w,weights);
 return {xs,complete:false,mode:weights.length===64?'weighted-template':'nearest-line-guide',cleaned,expectedGrid};
}
export async function calibrateOfflineGrid(uri,options={}){
 const canvas=await makeCanvas(uri,options.maxPx||3600);const {ctx,w,h}=canvas;
 const bin=binarise(toGray(ctx.getImageData(0,0,w,h).data,w,h),w,h);
 const vertical=detectVerticalLines(bin,w,h,{lineBandY:[.06,.94],darkRatio:.4});const horizontal=rowLines(bin,w,h);
 // Exact detections are preferred. Missing/skewed lines get a visible guide
 // estimate that the operator must correct and confirm before reading.
 const weights=options.columnWeights||SHEET_COL_WEIGHTS;const nRows=options.rowCount||28;
 const counts=weights.length===64?columnDarkness(bin,w,h,[.06,.94]).counts:null;
 const columnSelection=selectInitialGridColumns(vertical,w,weights,counts,bin);
 const xs=columnSelection.xs;
 const ys=horizontal.length===nRows+1?[0,...horizontal.slice(1,-1),h]:fitBoundaries(horizontal,h,options.rowWeights||Array(nRows).fill(1));
 return {canvas,w,h,xs,ys,binary:bin,verticalCount:vertical.length,horizontalCount:horizontal.length,columnDetection:columnSelection.mode,columnRegistration:columnSelection.registration||null,columnWeights:weights,columnBands:columnSelection.columnBands,...(options.includeUri===false?{}:{uri:canvas.el.toDataURL('image/jpeg',.93)})};
}

export function dailyOfflineRows(feeders){
 return feeders.flatMap(f=>f.lines.map(l=>({key:`${f.id}::${l.dir}`,label:`${f.name} — ${l.dir}`,mf:l.mf})));
}
// This station's printed energy table has spare rows after Jack Bus I,
// the Tehsil reading (arrow points up one printed row), and Unwal. Group
// each spare with its preceding meter instead of shifting every later ID.
export function dailyRowWeights(rows){
 return rows.map(r=>/^(f_33_jackbus1|f_33_bansgaon_tehsil|f_33_unwal)::/.test(r.key)?2:1);
}
export async function readOfflineDailyGrid(cal,rows,onProgress=()=>{}, {meterContext={}}={}){
 const fields=dailyGridFields(cal);
 const jobs=rows.flatMap((row,i)=>dailyFieldsForRow(cal,row.key).map(field=>{const col=fields.indexOf(field);return {hour:i+1,key:row.key,label:row.label,field,box:cropOfflineGridBox(cal,col,i)}}));
 const readings=[];
 for(let start=0;start<jobs.length;start+=48){
  const batch=jobs.slice(start,start+48),el=offlineMosaic(batch);
  const r=await offlineRecognize(el.toDataURL('image/png').split(',')[1],{latinOnly:true});
  for(let i=0;i<batch.length;i++){const j=batch[i];const es=offlineCellElements(r.elements,i);let text=es.map(e=>e.text).join('');j.confidence=es.length?Math.min(...es.map(e=>e.confidence||0)):0;
   if(!/^\d+(?:[.,]\d+)?$/.test(text)){const digit=await recognizeBoxDigits(j.box);text=digit.text;j.confidence=digit.confidence;}
   // Meter readings can contain more than 5 integer digits; keep decimal
   // points as read. No decimal inferred from yesterday's value.
   const normalized=text.replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d));
   const value=/^\d+(?:[.,]\d+)?$/.test(normalized)?normalized.replace(',','.'):'';
   const safe=guardOfflineCandidate({value:value||null,status:'single',confidence:j.confidence});
   readings.push({hour:j.hour,key:j.key,label:j.label,field:j.field,...safe,confidence:j.confidence,evidence:[{text,photo:j.box.toDataURL('image/png')}]});
  }onProgress(Math.min(jobs.length,start+48),jobs.length);await new Promise(r=>setTimeout(r,0));
 }
 return {readings:requireDailyPrevious(checkDailyMeterContext(checkDailyMeterPairs(readings),meterContext,{literal:true}),cal.dailyPreviousKeys),meterContext,offline:true,networkRequests:0};
}
export function parseBoxNumber(raw){
 const text=String(raw||'').trim().replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d)).replace(/\s+/g,'');
 if(/^-?ON-?$/i.test(text)||isErpZeroWord(text))return 0;
 if(!/^\d{1,5}(?:[.,]\d{1,3})?$/.test(text))return null;
 const n=Number(text.replace(',','.'));return Number.isFinite(n)?n:null;
}
export function chooseBoxReading(samples,key){
 const current=/^cur/.test(ERP_CANONICAL_BY_KEY[key]?.kind||'');
 const allowDecimal=['load','mva'].includes(ERP_CANONICAL_BY_KEY[key]?.kind);
 const valid=samples.map(s=>{const zeroMarker=erpZeroMarker(s.text,key);return {...s,zeroMarker,value:zeroMarker?0:isErpZeroWord(s.text)||(!allowDecimal&&/[.,]/.test(s.text||''))?null:parseBoxNumber(s.text)}}).filter(s=>s.value!==null);
 if(!valid.length)return {value:null,status:'unread',confidence:0};
 if(key==='V132'||/^cur/.test(ERP_CANONICAL_BY_KEY[key]?.kind||'')){
  const clear=valid.filter(s=>(s.confidence||0)>=.8),pool=clear.length?clear:valid;
  const anchor=[...pool].sort((a,b)=>(b.confidence||0)-(a.confidence||0))[0];
  const range=erpValueInRange(ERP_CANONICAL_BY_KEY[key]?.kind,anchor.value);
  const tolerance=key==='V132'?ERP_STATION_RULES.phase132VoltageTolerance:ERP_CANONICAL_BY_KEY[key]?.kind==='cur33'?ERP_STATION_RULES.phase33CurrentTolerance:ERP_STATION_RULES.phase132Tolerance;
  const within=pool.every(s=>Math.abs(s.value-anchor.value)<=tolerance);
  return {value:anchor.value,confidence:anchor.confidence||0,anchorCol:anchor.col,...(anchor.zeroMarker?{zeroMarker:anchor.zeroMarker}:{}),status:!range?'range':!within?'conflict':pool.length===1?'single':pool.every(s=>s.value===anchor.value)?'agree':'phase-tolerance'};
 }
 const counts=new Map();for(const s of valid)counts.set(s.value,(counts.get(s.value)||0)+1);
 const winner=[...counts].sort((a,b)=>b[1]-a[1])[0];
 const majority=winner[1]>=2;const chosen=majority?valid.filter(s=>s.value===winner[0]).sort((a,b)=>(b.confidence||0)-(a.confidence||0))[0]:valid[0];
 const range=erpValueInRange(ERP_CANONICAL_BY_KEY[key]?.kind,chosen.value);
 const disagreement=valid.some(s=>s.value!==chosen.value);
 return {value:chosen.value,status:!range?'range':majority?(disagreement?'vote':'agree'):disagreement?'conflict':'single',confidence:chosen.confidence||0,anchorCol:chosen.col,...(chosen.zeroMarker?{zeroMarker:chosen.zeroMarker}:{})};
}
export function observedPhaseValues(samples,key,minConfidence=.8){
 const out={};for(const s of samples){
  if((s.confidence||0)<minConfidence)continue;
  const isCurrent=/^cur/.test(ERP_CANONICAL_BY_KEY[key]?.kind||'');
  const value=!isCurrent&&isErpZeroWord(s.text)?null:parseBoxNumber(s.text);
  if(value!==null&&!/[.,]/.test(s.text||'')&&erpValueInRange(ERP_CANONICAL_BY_KEY[key]?.kind,value)&&stationVoltageStatus(key,value)!=='range'&&s.col!==undefined)out[s.col]=String(value);
 }return out;
}
export function cropGridBox(canvas,x0,y0,x1,y1,{preserveEdges=false}={}){
 const el=document.createElement('canvas');el.width=200;el.height=100;const ctx=highQualityDrawing(el.getContext('2d'));ctx.fillStyle='#fff';ctx.fillRect(0,0,200,100);
 // ERP digits often touch a rule. Keep the whole confirmed box; the white
 // output margin is outside it, not taken out of the photograph's ink.
 const pad=preserveEdges?0:2;const cw=Math.max(1,x1-x0-pad*2),ch=Math.max(1,y1-y0-pad*2);const scale=Math.min(178/cw,78/ch);
 ctx.drawImage(canvas,x0+pad,y0+pad,cw,ch,(200-cw*scale)/2,(100-ch*scale)/2,cw*scale,ch*scale);return el;
}
const tile=cropGridBox;
export function cropCalibratedGridBox(cal,col,row){
 const {x0,y0,x1,y1}=localGridCellRect(cal,col,row);
 return cropGridBox(cal.canvas.el,x0,y0,x1,y1,{preserveEdges:cal.preserveCellEdges||cal.xs.length===65&&cal.ys.length===29});
}
// Cloud output has a different box size from the native offline recognizer.
// Sample it directly; enlarging a 200x100 offline tile blurs narrow decimals.
export function cropCloudGridBox(cal,col,row,{width=240,height=145}={}){
 const {x0,y0,x1,y1}=localGridCellRect(cal,col,row);
 const preserve=cal.preserveCellEdges||cal.xs.length===65&&cal.ys.length===29,pad=preserve?0:2;
 const cw=Math.max(1,x1-x0-2*pad),ch=Math.max(1,y1-y0-2*pad);
 if(height==='auto')height=Math.max(80,Math.min(512,Math.ceil((width-20)*ch/cw)+20));
 const direct=originalGridTile(cal,{x0:x0+pad,y0:y0+pad,x1:x0+pad+cw,y1:y0+pad+ch},{width,height});if(direct)return direct;
 const el=document.createElement('canvas');el.width=width;el.height=height;
 const ctx=highQualityDrawing(el.getContext('2d'));ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);
 const scale=Math.min((width-20)/cw,(height-20)/ch);
 ctx.drawImage(cal.canvas.el,x0+pad,y0+pad,cw,ch,(width-cw*scale)/2,(height-ch*scale)/2,cw*scale,ch*scale);return el;
}
// Long paired meter numbers need taller characters than the old 200x100
// tiles. Four columns keep all digits inside one spatially isolated cell.
const OFFLINE_TILE_W=320,OFFLINE_TILE_H=160,OFFLINE_TILE_COLS=4;
export function cropOfflineGridBox(cal,col,row){
 const box=cropCloudGridBox(cal,col,row,{width:OFFLINE_TILE_W,height:OFFLINE_TILE_H});
 enhanceOcrCanvas(box,{contrast:12,sharpness:.3});return box;
}
function offlineMosaic(batch){
 const el=document.createElement('canvas');el.width=OFFLINE_TILE_W*OFFLINE_TILE_COLS;el.height=Math.ceil(batch.length/OFFLINE_TILE_COLS)*OFFLINE_TILE_H;
 const ctx=highQualityDrawing(el.getContext('2d'));ctx.fillStyle='#fff';ctx.fillRect(0,0,el.width,el.height);
 batch.forEach((job,i)=>ctx.drawImage(job.box,(i%OFFLINE_TILE_COLS)*OFFLINE_TILE_W,Math.floor(i/OFFLINE_TILE_COLS)*OFFLINE_TILE_H));return el;
}
export function offlineCellElements(elements,index){
 const x=index%OFFLINE_TILE_COLS*OFFLINE_TILE_W,y=Math.floor(index/OFFLINE_TILE_COLS)*OFFLINE_TILE_H;
 return (elements||[]).filter(e=>e.x>=x&&e.x+e.w<=x+OFFLINE_TILE_W&&e.y>=y&&e.y+e.h<=y+OFFLINE_TILE_H).sort((a,b)=>a.x-b.x);
}
export async function readOfflineGrid(cal,hours,onProgress=()=>{},options={}){
 const jobs=[];for(const hour of hours){const ri=SHEET_ROWS.indexOf(hour);if(ri<0)continue;
  for(const f of OFFLINE_FIELDS)for(const col of options.phaseMode==='reference'&&f.cols.length===3?[f.cols.find(col=>phaseNameForColumn(f.key,col)===(options.preferredPhase||'Y'))??f.cols[0]]:f.cols)jobs.push({hour,key:f.key,col,box:cropOfflineGridBox(cal,col,ri)});
 }
 // Sparse tiles give recognizer large digits, without neighbouring grid rules.
 // Coordinates are transported back to their ORIGINAL row and column.
 for(let start=0;start<jobs.length;start+=48){
  const batch=jobs.slice(start,start+48);const el=offlineMosaic(batch);
  const r=await offlineRecognize(el.toDataURL('image/png').split(',')[1],{latinOnly:true});
  batch.forEach((j,i)=>{const els=offlineCellElements(r.elements,i);
   j.text=els.map(e=>e.text).join(' ');j.confidence=els.length?Math.min(...els.map(e=>e.confidence||0)):0;
  });
  for(const j of batch)if(parseBoxNumber(j.text)===null){const d=await recognizeBoxDigits(j.box);if(d.text){j.text=d.text;j.confidence=d.confidence;j.method=d.method}}
  onProgress(Math.min(jobs.length,start+48),jobs.length);await new Promise(r=>setTimeout(r,0));
 }
 const readings=[];for(const hour of hours)for(const f of OFFLINE_FIELDS){const samples=jobs.filter(j=>j.hour===hour&&j.key===f.key);if(!samples.length)continue;
  const pick=chooseBoxReading(samples,f.key),safe=guardOfflineCandidate(pick,ERP_CANONICAL_BY_KEY[f.key]?.kind);readings.push({hour,key:f.key,...pick,...safe,phaseValues:f.cols.length>1?observedPhaseValues(samples,f.key):undefined,evidence:samples.map(s=>({text:s.text,photo:s.box.toDataURL('image/png'),col:s.col}))});
 }
 // Bus 33kV uses the transformer voltage; it remains a reviewed copy.
 const shiftGate=assessErpShift(readings);
 const checked=applyStationTemperatureEstimates(reviewStationReadings(readings));
 return {readings:options.phaseMode==='reference'?applyReferencePhaseEstimates(checked):checked,phaseMode:options.phaseMode||'all',offline:true,networkRequests:0,hours,shiftGate};
}

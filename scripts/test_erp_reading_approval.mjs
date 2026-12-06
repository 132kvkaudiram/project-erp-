import assert from 'node:assert/strict';
import {approveErpReadings,erpApprovalCandidate,needsErpApproval,refreshedApprovalCoverage} from '../src/lib/erpReadingApproval.js';
import {canonicalFromGridReadings} from '../src/lib/offlineGrid.js';
import {reviewStationReadings} from '../src/config/erpStationRules.js';
import {expandCanonicalGrid} from '../src/lib/erpOcr.js';
import {erpEstimateRemark,enforceCloneRules} from '../src/lib/erpTemplate.js';
import {readCloudErpGrid} from '../src/lib/cloudGridOcr.js';

const impossibleCoverage=refreshedApprovalCoverage({mode:'erp',coverage:{requestedBoxes:2,acceptedReadings:2,reviewReadings:0}},[
 {hour:8,key:'LOAD_TF1',value:'13.1',status:'single'},
 {hour:8,key:'MVA_TF1',value:'12.8',status:'single'},
]);
assert.equal(impossibleCoverage.readings[0].value,'');
assert.equal(impossibleCoverage.readings[1].value,'');
assert.equal(impossibleCoverage.coverage.acceptedReadings,0);
assert.equal(impossibleCoverage.coverage.reviewReadings,2);
assert.equal(approveErpReadings([
 {hour:8,key:'LOAD_TF1',value:'13.1',status:'single'},
 {hour:8,key:'MVA_TF1',value:'12.8',status:'single'},
],{indices:[0,1]}).every(c=>c.value===''),true,'explicit approval cannot accept an impossible AI pair without correction');

const suspected={hour:7,key:'CUR_TF1',value:'',suggested:'72',status:'station-current-ratio',reason:'ratio review',anchorCol:15,phaseValues:{13:'71'},evidence:[{col:15,text:'72',confidence:.5}]};
const rows=[suspected,
 {hour:7,key:'CUR_TF2',value:'',suggested:'20',status:'station-current-ratio',anchorCol:24,evidence:[]},
 {hour:7,key:'CUR_GOEL',value:'',suggested:0,status:'weak',evidence:[]},
 {hour:7,key:'CUR_GOLA',value:'',suggested:'',status:'unread',evidence:[{previousRaw:'72',latestRaw:'22'}]},
 {hour:7,key:'LOAD_TF1',value:'9.3',suggested:'93',status:'edited',evidence:[]},
 {hour:7,key:'CUR_CAP',value:'',suggested:'8',status:'edited',evidence:[]},
 {hour:7,key:'WIND_TF2',value:'',suggested:'46.7',status:'station-temperature',evidence:[]},
 {hour:7,key:'OIL_TF1',value:'50',status:'single',evidence:[]},
 {hour:7,key:'WIND_TF1',value:'47',status:'temperature-estimated',temperatureEstimate:{referenceKey:'OIL_TF1',referenceValue:'50',delta:-3,gap:3,method:'station-rule'},evidence:[]},
];
const before=JSON.stringify(rows),approved=approveErpReadings(rows,{at:1234});
assert.equal(JSON.stringify(rows),before,'Review action must not mutate saved OCR evidence');
assert.equal(rows[0].value,'','No promotion before explicit action');
assert.equal(approved[0].value,'72');assert.equal(approved[0].operatorApproval.originalStatus,'station-current-ratio');
assert.equal(approved[0].operatorApproval.fromSuggestion,true);assert.equal(approved[0].operatorApproval.at,1234);
assert.equal(approved[0].phaseValues[13],'71','Existing real/manual companion remains exact');
assert.equal(approved[0].phaseValues[15],'72');
// v1.3.88 contract: missing companion अब fixed ±1 नहीं, bounded random nonzero offset (cur132 ±1–3) लेता है और persist रहता है।
assert(Number.isInteger(Number(approved[0].phaseValues[14]))&&Math.abs(Number(approved[0].phaseValues[14])-72)<=3&&Number(approved[0].phaseValues[14])!==72,'Missing companion uses a persistent random nonzero offset within ±3, never a fixed ±1 clone');
assert.deepEqual(approved[0].estimatedCols,[14]);
assert.equal(approved[2].value,'0');assert(Object.values(approved[2].phaseValues).every(v=>v==='0'),'Approved zero fills three zero phases');
assert.equal(approved[3].value,'','Raw conflict alternatives without one shown suggestion remain unresolved');
assert.equal(approved[4].value,'9.3','Manual correction wins over old suggestion');assert(!approved[4].operatorApproval);
assert.equal(approved[5].value,'','Intentionally cleared manual value remains empty');
assert.equal(approved[6].value,'','Fractional temperature cannot become approved integer');
assert.equal(approved[8].value,'47');assert(approved[8].temperatureEstimate);assert.equal(approved[8].operatorApproval.kind,'estimate');
assert.deepEqual(reviewStationReadings(approved).map(c=>c.value),approved.map(c=>c.value),'Ratio/range guards cannot clear explicit approval on later retry');
// v1.3.88 owner rule: current-box का साफ़ transcribed word (NaN/NIL/TRIP…) शून्य-चिह्न है; digit-garbage ('72?') नहीं।
assert.equal(erpApprovalCandidate({...suspected,suggested:'NaN'}),'0');assert.equal(erpApprovalCandidate({...suspected,suggested:'72?'}),'');
assert.equal(needsErpApproval(approved[0]),false);
const one=approveErpReadings(rows,{indices:[0],at:1});assert.equal(one[0].value,'72');assert.equal(one[1].value,'','Per-row acceptance does not accept unrelated suggestion');
const canonical=canonicalFromGridReadings(approved);assert.equal(canonical[7].CUR_TF1.source,'operator-approved');assert.equal(canonical[7].CUR_TF1.s,'manual');
const expanded=expandCanonicalGrid(canonical,{observedPhases:true});
const phaseEntries=Object.values(expanded[7]).filter(c=>c.operatorApproval?.originalStatus==='station-current-ratio');
assert(phaseEntries.length>=6);assert(phaseEntries.every(c=>c.observed===false&&c.gridReviewed===true),'Approved suggestions and derived phases are never labelled actual observed OCR');
assert(phaseEntries.some(c=>c.estimated===true));assert(phaseEntries.every(c=>erpEstimateRemark(c).includes('Operator approved')));
assert.match(erpEstimateRemark(Object.values(expanded[7]).find(c=>c.temperatureEstimate)),/Estimated.*Operator approved/);
assert.deepEqual(enforceCloneRules(expanded).grid,expanded,'Reviewed approvals must not be changed by downstream ratio/random phase normalization');
const manual=approveErpReadings([{...suspected,value:'81',suggested:'72',status:'edited',phaseValues:{15:'81',13:'80'}}])[0];
assert.equal(manual.value,'81');assert.equal(manual.phaseValues[13],'80');assert.equal(Object.keys(manual.phaseValues).length,3,'Manual numeric anchor gets missing companions after explicit review too');
const outside=approveErpReadings([{hour:8,key:'OIL_TF1',value:'',suggested:'61',status:'station-temperature',evidence:[]},{hour:8,key:'WIND_TF1',value:'',status:'unread',evidence:[]}]);
assert.equal(reviewStationReadings(outside)[0].value,'61','An explicit numeric confirmation can override a plausibility warning');
assert.equal(outside[1].value,'','Out-of-bound reference is not allowed to generate a guessed temperature');
const onlyApproved=expandCanonicalGrid(canonicalFromGridReadings(approveErpReadings([suspected])),{observedPhases:true});
assert(!Object.values(onlyApproved[7]).some(c=>c.observed));assert.deepEqual(enforceCloneRules(onlyApproved).grid,onlyApproved,'Approval-only row is protected even without any observed OCR marker');
const refreshed=refreshedApprovalCoverage({coverage:{acceptedReadings:0,respondedBoxes:12}},approved);
assert.equal(refreshed.coverage.acceptedReadings,6);assert.equal(refreshed.coverage.reviewReadings,3);assert.equal(refreshed.coverage.respondedBoxes,12,'Approval does not invent additional OCR responses');

// Exercise the real cross-provider retry path: confirmed suggestions/manual
// values are kept while a different unread field receives a new response.
// v83+ dual-view pipeline के pixel-APIs (getImageData/assertPhotoPixels) mock में ज़रूरी।
const pixelData=(w=1,h=1)=>{const d=new Uint8ClampedArray(w*h*4);for(let p=0;p<d.length;p+=4){d[p]=208;d[p+1]=224;d[p+2]=238;d[p+3]=255}return d};
globalThis.document={createElement:()=>({width:200,height:100,toDataURL:()=> 'data:image/jpeg;base64,dGlsZQ==',getContext:()=>({fillRect(){},drawImage(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},measureText:s=>({width:s.length*6}),getImageData:(x,y,w=1,h=1)=>({data:pixelData(w,h),width:w,height:h}),createImageData:(w=1,h=1)=>({data:pixelData(w,h),width:w,height:h}),putImageData(){},setTransform(){},save(){},restore(){},clearRect(){},arc(){},fill(){},clip(){},quadraticCurveTo(){},closePath(){},ellipse(){}})})};
const cal={w:640,h:280,xs:Array.from({length:65},(_,i)=>i*10),ys:Array.from({length:29},(_,i)=>i*10),manualGrid:true,canvas:{el:{}}};
const held=approved.filter(c=>c.value!==''),previous={readings:[...held,{hour:7,key:'CUR_GOLA',value:'',status:'unread',evidence:[]}],samples:{},provider:'groq',phaseMode:'reference'};
const called=[];
const retried=await readCloudErpGrid(cal,[7],{provider:'openrouter',previous,original:true,phaseMode:'reference',request:async(_image,o)=>{
 const ids=[...o.prompt.matchAll(/(h\d+_c\d+)=([A-Z0-9_]+)/g)];called.push(...ids.map(m=>m[2]));
 return {...o.extract({cells:ids.map(m=>[m[1],'40',.99])}),__source:'openrouter',__model:'retry-model'};
}});
assert(called.length>0);assert(called.every(k=>k==='CUR_GOLA'),'Retry must not reread operator-approved/manual values');
for(const cell of held)assert.deepEqual(retried.readings.find(c=>c.hour===cell.hour&&c.key===cell.key),cell,'Approval, marker, manual number and phase provenance must survive actual provider retry');
assert.equal(retried.readings.find(c=>c.key==='CUR_GOLA').value,'40');
console.log('PASS explicit numeric approval, impossible MW/MVA hold, zero/manual precedence, retained provenance, cross-provider retry and canonical transfer.');

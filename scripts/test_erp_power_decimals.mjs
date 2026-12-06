import assert from 'node:assert/strict';
import {safeCloudSample,mergeCloudSamples} from '../src/lib/cloudGridOcr.js';
import {approveErpReadings,erpApprovalCandidate} from '../src/lib/erpReadingApproval.js';
import {suggestStationMva} from '../src/lib/transformerPower.js';
import {extractErpGrid,expandCanonicalGrid} from '../src/lib/erpOcr.js';
import {stripExtract} from '../src/lib/erpStripScan.js';
import {enforceCloneRules,buildErpText,parseErpText,ERP_POINTS} from '../src/lib/erpTemplate.js';
import {reviewStationReadings,transformerLoadRatioIssue} from '../src/config/erpStationRules.js';

const high=(raw)=>({raw,confidence:.99});
for(const key of ['LOAD_TF1','MVA_TF1','LOAD_TF2','MVA_TF2']){
  assert.equal(safeCloudSample(high('18'),key).problem,'load-decimal-review');
  assert.equal(safeCloudSample(high('18.0'),key).text,'18.0');
  assert.equal(safeCloudSample(high('१८,२'),key).suggested,'18.2');
  assert.equal(safeCloudSample(high('65.0'),key).problem,'transformer-rating-review');
  assert.equal(mergeCloudSamples(high('18'),high('18.2')).problem,'recheck-conflict');
}
const curr={hour:17,key:'CUR_TF1',value:'89',anchorCol:15,estimatedCols:[13,14],status:'single'};
const missing={hour:17,key:'MVA_TF1',value:'',status:'unread',evidence:[{problem:'unread'}]};
const printed={...missing,value:'18.0',status:'single'};
const [amp,pending]=suggestStationMva([curr,missing]);
assert.equal(pending.value,'');
assert.equal(pending.suggested,'18.2');
assert.equal(pending.mvaEstimate.amps,89);
assert.equal(approveErpReadings([amp,pending],{indices:[1]})[1].value,'18.2');
assert.equal(suggestStationMva([curr,printed])[1],printed);
assert.equal(suggestStationMva([{...curr,hour:16},missing])[1],missing);
assert.equal(suggestStationMva([{...curr,anchorCol:13},missing])[1],missing);
assert.equal(suggestStationMva([{...curr,value:'400'},missing])[1].status,'mva-estimate-range');
assert.equal(erpApprovalCandidate({...missing,suggested:'82.7',status:'transformer-rating-review'}),'');
assert.equal(suggestStationMva([curr,{...missing,evidence:[{problem:'not-attempted'}]}])[1].suggested,undefined);

const source={17:{LOAD_TF1:'१८,२',LOAD_TF2:'8.9'},18:{LOAD_TF1:'182',LOAD_TF2:'55.0'}};
const whole=extractErpGrid(source).grid;
const strip=stripExtract(source,['LOAD_TF1','LOAD_TF2']).grid;
assert.deepEqual(whole,strip);
assert.deepEqual(whole[17],{LOAD_TF1:18.2,LOAD_TF2:8.9});
assert.deepEqual(whole[18],{});
const canonical={17:{LOAD_TF1:{v:'18.2',s:'ok'},LOAD_TF2:{v:'8.9',s:'ok'},MVA_TF1:{v:'25.3',s:'ok'}}};
const grid=enforceCloneRules(expandCanonicalGrid(canonical)).grid;
assert.equal(grid[17].P17.v,'18.2');
assert.equal(grid[17].P22.v,'8.9');
const report=buildErpText('2026-11-17',{17:{...grid[17],P17:{...grid[17].P17,v:'18,2'}}},{sapLegacy:true});
assert.deepEqual([parseErpText(report.text).grid[17].P17,parseErpText(report.text).grid[17].P22],['18.2','8.9']);
assert(!ERP_POINTS.some(p=>p.unit==='MVA'));
assert.throws(()=>buildErpText('2026-11-17',{17:{P22:'81.2'}},{sapLegacy:true}),/40 MVA/);
assert.throws(()=>buildErpText('2026-11-17',{17:{P17:'12'}},{sapLegacy:true}),/फोटो से पुष्टि/);
assert.doesNotThrow(()=>buildErpText('2026-11-17',{17:{P17:{v:'12',s:'manual'}}},{sapLegacy:true}));
assert.doesNotThrow(()=>buildErpText('2026-11-17',{17:{P22:{v:'41.2',s:'manual'}}},{sapLegacy:true}));
assert.equal(transformerLoadRatioIssue('9.6','4.0'),false);
assert.equal(transformerLoadRatioIssue('9.7','4.0'),true);
assert.equal(transformerLoadRatioIssue('19.0','0'),false);
const unusual = {17:{P17:{v:'18.2',s:'single'},P22:{v:'4.9',s:'single'}}};
assert.deepEqual(enforceCloneRules(unusual).grid[17],unusual[17]);
assert.throws(()=>buildErpText('2026-11-17',unusual,{sapLegacy:true}),/अनुपात/);
const confirmed={17:{...unusual[17],P17:{...unusual[17].P17,s:'manual'},P22:{...unusual[17].P22,operatorApproval:{value:'4.9'}}}};
assert.doesNotThrow(()=>buildErpText('2026-11-17',confirmed,{sapLegacy:true}));
for(const prefix of ['LOAD','MVA']){
 const pair=reviewStationReadings([1,2].map((tf,i)=>({hour:17,key:prefix+'_TF'+tf,value:['18.2','4.9'][i],status:'single'})));
 assert(pair.every(c=>c.status==='station-load-ratio'&&c.value===''));
 assert(approveErpReadings(pair).every(c=>c.value===''));
 assert.equal(approveErpReadings(pair,{indices:[0]})[0].value,'18.2');
}
console.log('PASS power decimals, focused disagreement, station MVA approval and range, SAP MW text, and no synthetic SAP point.');


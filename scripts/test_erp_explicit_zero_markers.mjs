import assert from 'node:assert/strict';
import {isErpZeroWord,erpZeroMarker,erpEstimateRemark,enforceCloneRules} from '../src/lib/erpTemplate.js';
import {safeCloudSample,assembleCloudReadings,buildCloudGridPrompt} from '../src/lib/cloudGridOcr.js';
import {chooseBoxReading,applyReferencePhaseEstimates,canonicalFromGridReadings} from '../src/lib/offlineGrid.js';
import {approveErpReadings,erpApprovalCandidate} from '../src/lib/erpReadingApproval.js';
import {expandCanonicalGrid} from '../src/lib/erpOcr.js';
import {reviewStationReadings} from '../src/config/erpStationRules.js';
for(const marker of ['-','—','–','−','﹣','－','ON','—ON—','S/D','B/D','TRIP','OFF']){
 assert(isErpZeroWord(marker));
 for(const key of ['CUR_GOLA','CUR_TEHSIL','LOAD_TF1','LOAD_TF2']){
  const cloud=safeCloudSample({raw:marker,confidence:1},key);
  assert.equal(cloud.suggested,'0');assert.equal(cloud.problem,'');assert(cloud.zeroMarker);
  const picked=chooseBoxReading([{text:cloud.text,confidence:1,col:15}],key);
  assert.equal(picked.value,0);assert.equal(picked.zeroMarker,marker);
 }
 for(const key of ['OIL_TF1','WIND_TF2','V132','V33_TF1']){
  assert.equal(erpZeroMarker(marker,key),'');assert.equal(safeCloudSample({raw:marker,confidence:1},key).suggested,'');
  assert.equal(chooseBoxReading([{text:marker,confidence:1}],key).value,null);
 }
}
for(const raw of [null,undefined,'',' ','?','.','/','8D','TR1P','missing']){
 assert.equal(erpZeroMarker(raw,'CUR_TF1'),'');assert.equal(safeCloudSample({raw,confidence:1},'CUR_TF1').suggested,'');
}
assert.equal(safeCloudSample(undefined,'CUR_TF1').problem,'not-attempted');
assert.equal(safeCloudSample({raw:null,confidence:0,problem:'missing-id'},'CUR_TF1').suggested,'');
const weak=safeCloudSample({raw:'S/D',confidence:.4},'CUR_TF1');assert.equal(weak.text,'');assert.equal(weak.suggested,'0');assert.equal(weak.problem,'weak','Uncertain marker still needs user confirmation');
// Peak-hour capacitor boxes: two independently observed, individually weak
// printed dash/word markers can prove an explicit zero; a blank or number
// never serves as a second marker.
const capJobs=[61,62,63].map(col=>({id:`h18_c${col}`,key:'CUR_CAP',col,hour:18,box:{toDataURL:()=>''}}));
const cap=(samples)=>assembleCloudReadings(capJobs,samples).find(r=>r.key==='CUR_CAP');
const twoWeak={h18_c61:{raw:'-',confidence:.70,currentRecheck:true},h18_c62:{raw:'-',confidence:.75,currentRecheck:true}};
const threeWeak={...twoWeak,h18_c63:{raw:'-',confidence:.73,currentRecheck:true}};
for(const samples of [twoWeak,threeWeak]){
 const r=cap(samples);
 assert.equal(r.value,'0');assert.equal(r.zeroMarker,'-');assert.deepEqual(Object.values(r.phaseValues),['0','0','0']);
 assert.equal(r.evidence.find(e=>e.col===62).text,'-');
}
assert.equal(cap({h18_c61:twoWeak.h18_c61}).value,'');
assert.equal(cap({...twoWeak,h18_c62:{raw:'-',confidence:.69}}).value,'');
assert.equal(cap({...twoWeak,h18_c63:{raw:'8',confidence:.95}}).value,'');
assert.equal(cap({...twoWeak,h18_c63:{raw:'0',confidence:.95}}).value,'');
assert.equal(cap({...twoWeak,h18_c63:{raw:null,confidence:0,problem:'recheck-conflict'}}).value,'');
assert.equal(cap({...twoWeak,h18_c63:{raw:null,confidence:0,phasePending:true}}).value,'');
const jobs=[{id:'h7_c15',hour:7,col:15,key:'CUR_TF1',box:{toDataURL:()=>''}},{id:'h7_c24',hour:7,col:24,key:'CUR_TF2',box:{toDataURL:()=>''}},{id:'h7_c17',hour:7,col:17,key:'LOAD_TF1',box:{toDataURL:()=>''}},{id:'h7_c26',hour:7,col:26,key:'LOAD_TF2',box:{toDataURL:()=>''}}];
const readings=assembleCloudReadings(jobs,{h7_c15:{raw:'S/D',confidence:1},h7_c24:{raw:'26',confidence:1},h7_c17:{raw:'—',confidence:1},h7_c26:{raw:'5.6',confidence:1}});
assert.equal(readings.find(c=>c.key==='CUR_TF1').value,'0');assert.equal(readings.find(c=>c.key==='CUR_TF2').value,'26');
assert.equal(readings.find(c=>c.key==='LOAD_TF1').value,'0');assert.equal(readings.find(c=>c.key==='LOAD_TF2').value,'5.6','An explicit outage marker is not blocked by normal-operation pair ratio');
const approval=approveErpReadings([{hour:7,key:'CUR_TEHSIL',value:'',suggested:'−',status:'weak',evidence:[]}])[0];
assert.equal(approval.value,'0');assert.equal(approval.zeroMarker,'−');assert(Object.values(approval.phaseValues).every(v=>v==='0'));
assert.equal(erpApprovalCandidate({key:'OIL_TF1',value:'',suggested:'TRIP',status:'weak'}),'');
const estimated=applyReferencePhaseEstimates(readings),canon=canonicalFromGridReadings(estimated),erp=expandCanonicalGrid(canon,{observedPhases:true});
const zeros=Object.values(erp[7]).filter(c=>c.zeroMarker);assert(zeros.length>=4);assert(zeros.every(c=>c.v==='0'));assert(zeros.every(c=>erpEstimateRemark(c).includes('Photographed marker')));
assert.deepEqual(enforceCloneRules(erp).grid,erp,'Explicit zeros survive downstream phase/ratio normalization');
assert.equal(reviewStationReadings([{hour:7,key:'CUR_TF1',value:'0',status:'edited'},{hour:7,key:'CUR_TF2',value:'26',status:'single'}])[0].value,'0','Manual zero remains the operator value');
assert.match(buildCloudGridPrompt(jobs),/ON\/OFF\/TRIP\/S\/D\/B\/D\/dashes literally, not null/);
console.log('PASS explicit current/MW markers incl Unicode dash ->0; missing/blank/dot never zero; voltage/temp excluded; weak approval, outage ratio, phases and SAP provenance preserved.');

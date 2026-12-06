import assert from 'node:assert/strict';
import {assembleCloudReadings,buildCloudGridPrompt,mergeCloudSamples,safeCloudSample,suspectCurrentJobs} from '../src/lib/cloudGridOcr.js';
import {dailyMeterSample} from '../src/lib/dailyGridOcr.js';
import {planDailyAccuracyReview} from '../src/lib/dailyAccuracyReview.js';
import {planErpAccuracyReview} from '../src/lib/erpAccuracyReview.js';

const sample=raw=>({raw,confidence:.99});
for(const raw of ['0','00','०','00.0']){
  assert.equal(dailyMeterSample(sample(raw)).status,'numeric-zero-review');
  const merged=mergeCloudSamples(sample(raw),sample(raw));
  assert.equal(dailyMeterSample(merged).status,'numeric-zero-review');
  assert.equal(dailyMeterSample(merged).suggested,raw.replaceAll('०','0'));
}
for(const raw of ['0','00','०']){
  assert.equal(safeCloudSample(sample(raw),'CUR_GOEL').problem,'numeric-zero-review');
  assert.equal(safeCloudSample(mergeCloudSamples(sample(raw),sample(raw)),'CUR_GOEL').problem,'numeric-zero-review');
}
const conflict=mergeCloudSamples(sample('0'),sample('8'));
assert.equal(conflict.problem,'recheck-conflict');
assert.equal(conflict.previousRaw,'0');
assert.equal(conflict.latestRaw,'8');
assert.equal(safeCloudSample(conflict,'CUR_GOEL').text,'');
assert.equal(dailyMeterSample(conflict).value,'');
assert.equal(dailyMeterSample(mergeCloudSamples(conflict,sample('8'))).status,'recheck-conflict');
assert.equal(dailyMeterSample(mergeCloudSamples(sample('0'),sample(null))).status,'recheck-unread');
assert.equal(dailyMeterSample(mergeCloudSamples(sample('0'),{raw:'0',confidence:.6})).status,'numeric-zero-review');
assert.equal(safeCloudSample(sample('8'),'CUR_GOEL').text,'8');
assert.equal(safeCloudSample(sample('06'),'CUR_TEHSIL').problem,'numeric-zero-review');
assert.equal(safeCloudSample(mergeCloudSamples(sample('06'),sample('00')),'CUR_TEHSIL').problem,'recheck-conflict');
assert.equal(safeCloudSample(sample('ON'),'CUR_GOEL').zeroMarker,'ON');
assert.equal(safeCloudSample(sample('0.0'),'LOAD_TF1').problem,'numeric-zero-review');
assert.equal(safeCloudSample(sample('0'),'OIL_TF1').problem,'range');

const box={toDataURL:()=>''};
const phases=[37,38,39].map(col=>({id:'a'+col,key:'CUR_GOEL',hour:10,col,box}));
assert.equal(suspectCurrentJobs(phases,{a39:sample('0')}).length,3);
assert.equal(assembleCloudReadings(phases,{a39:conflict}).find(r=>r.key==='CUR_GOEL').value,'');
const erp=[{id:'a',hour:1,key:'LOAD_TF1'},{id:'b',hour:2,key:'LOAD_TF1'}];
assert.deepEqual(planErpAccuracyReview(erp,erp.map(j=>({...j,value:''})),{a:sample('8.8'),b:sample('0.0')},{pageSize:1,maxPages:1})[0].map(j=>j.id),['b']);
const daily=[{id:'a',key:'m',field:'curr'},{id:'b',key:'n',field:'curr'}];
const selected=planDailyAccuracyReview(daily,[{...daily[0],status:'weak'},{...daily[1],...dailyMeterSample(sample('0'))}],{a:sample('8'),b:sample('0')},{maxPages:1});
assert.deepEqual(selected.pages[0].map(j=>j.id),['b','a']);
assert.match(buildCloudGridPrompt(phases),/repeated AI agreement does NOT confirm it/);
assert.match(buildCloudGridPrompt(phases),/never turn a possible 8 into 0/);
console.log('PASS numeric 0 remains held even after repeat agreement, 0/8 conflict remains held, actual 8 and explicit outage marker stay literal, focused retry covers relevant phases.');

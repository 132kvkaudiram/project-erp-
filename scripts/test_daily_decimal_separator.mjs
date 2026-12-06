import assert from 'node:assert/strict';
import {dailyDecimalSeparatorSuggestion} from '../src/lib/dailyDecimalSeparator.js';
import {dailyMeterSample, readCloudDailyGrid} from '../src/lib/dailyGridOcr.js';

for(const [raw,dp,expected] of [
  ['921-056',3,'921.056'],['921-421',3,'921.421'],
  ['1222-235',3,'1222.235'],['1222-717',3,'1222.717'],
  ['445045-7',1,'445045.7'],['447772-9',1,'447772.9'],
  ['808-06',2,'808.06'],['809-02',2,'809.02'],['९२१–०५६',3,'921.056'],
]) {
  const sample=dailyMeterSample({raw,confidence:.99},{dp,source:'saved-history'});
  assert.equal(sample.value,'');
  assert.equal(sample.suggested,expected);
  assert.equal(sample.status,'meter-decimal-review');
}
for(const raw of ['-', '—', 'ON', 'S/D', 'B/D', 'TRIP', '921056', '-921-056', '921-056-7', '921 - 056', '921.0-56', '921/056', '921-05']) {
  assert.equal(dailyDecimalSeparatorSuggestion(raw,{dp:3,source:'operator'}),null,raw);
}
for(const hint of [{}, {dp:null,source:'saved-history'}, {dp:3,source:'unknown'}, {dp:0,source:'operator'}, {dp:2,source:'operator'}]) {
  assert.equal(dailyDecimalSeparatorSuggestion('921-056',hint),null);
}
assert.equal(dailyMeterSample({raw:'921-056',confidence:.99,problem:'duplicate-id'},{dp:3,source:'operator'}).suggested,'');
assert.equal(dailyMeterSample({raw:'921.056',confidence:.99},{dp:3,source:'operator'}).value,'921.056');

// Exercise the actual scan assembly: raw samples and evidence stay literal,
// while the candidate remains pending operator review and absent from values.
globalThis.document={createElement:()=>({width:200,height:100,toDataURL:()=> 'data:image/jpeg;base64,dGlsZQ==',getContext:()=>({fillRect(){},drawImage(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},measureText:s=>({width:s.length*6})})})};
const rows=[{key:'meter',label:'Meter',mf:1}];
const cal={w:200,h:100,xs:[0,100,200],ys:[0,100],dailyReadBoth:true,dailyPreviousKeys:['meter'],manualGrid:true,preserveCellEdges:true,canvas:{el:{}}};
const result=await readCloudDailyGrid(cal,rows,{provider:'groq',original:true,meterContext:{meter:{dp:3,source:'saved-history',previous:'921.056'}},request:async(_image,o)=>o.extract({cells:[['r1_prev','921-056',.99],['r1_curr','921-421',.99]]})});
assert.deepEqual(result.readings.map(r=>r.value),['','']);
assert.deepEqual(result.readings.map(r=>r.suggested),['921.056','921.421']);
assert.deepEqual(result.readings.map(r=>r.evidence[0].text),['921-056','921-421']);
assert.equal(result.samples.r1_prev.raw,'921-056');
assert.equal(result.readingsComplete,false);
console.log('PASS Daily internal separator: matched known decimal count creates review-only candidate; markers, ambiguity, unknown precision and raw evidence preserved.');

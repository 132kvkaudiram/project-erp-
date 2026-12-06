import assert from 'node:assert/strict';
import {applyStationTemperatureEstimates} from '../src/config/erpStationRules.js';
const cell=(key,value,status='single',extra={})=>({hour:13,key,value,status,...extra});
const pair=(tf,oil='',wind='',extra={})=>[cell(`OIL_TF${tf}`,oil),cell(`WIND_TF${tf}`,wind,'unread',extra)];
const get=(rows,key)=>rows.find(c=>c.key===key);

const original=pair(2,'52','',{suggested:'467',raw:'467',evidence:[{text:'467',confidence:.95}]});
const resolvedGap=applyStationTemperatureEstimates([cell('WIND_TF1','48','temperature-gap-review',{evidence:[{confidence:.99}],reason:'old 10C gap'}),cell('OIL_TF1','','temperature-time-review')]);
assert.equal(get(resolvedGap,'WIND_TF1').status,'single');assert.equal(get(resolvedGap,'WIND_TF1').reason,'');assert.equal(get(resolvedGap,'OIL_TF1').value,'51');
const snapshot=structuredClone(original);
let result=applyStationTemperatureEstimates(original),derived=get(result,'WIND_TF2');
assert.equal(derived.value,'48');assert.equal(derived.status,'temperature-estimated');
assert.deepEqual(derived.temperatureEstimate,{referenceKey:'OIL_TF2',referenceValue:'52',delta:-4,gap:4,method:'station-rule'});
assert.equal(derived.raw,'467');assert.equal(derived.suggested,'467');assert.deepEqual(derived.evidence,original[1].evidence);
assert.deepEqual(original,snapshot);assert.notEqual(result,original);assert.notEqual(result[0],original[0]);
assert.equal(get(applyStationTemperatureEstimates(pair(1,'52')),'WIND_TF1').value,'49');
for(const tf of [1,2]){
 const reverse=[cell(`OIL_TF${tf}`,'','unread'),cell(`WIND_TF${tf}`,'48')];
 derived=get(applyStationTemperatureEstimates(reverse),`OIL_TF${tf}`);
 assert.equal(derived.value,tf===1?'51':'52');assert.equal(derived.temperatureEstimate.delta,tf===1?3:4);
 assert(Number.isInteger(derived.temperatureEstimate.gap));assert(Number.isInteger(derived.temperatureEstimate.delta));
}
// Station bounds are never clamped into fabricated readings.
for(const rows of [pair(1,'31'),pair(2,'33'),[cell('OIL_TF1','','unread'),cell('WIND_TF1','59')],[cell('OIL_TF2','','unread'),cell('WIND_TF2','67')],pair(1,'61'),pair(2,'69'),pair(2,'52.0')]){
 assert(!applyStationTemperatureEstimates(rows).some(c=>c.temperatureEstimate));
}
const both=[cell('OIL_TF2','52','temperature-gap-review'),cell('WIND_TF2','40','temperature-gap-review')];
assert.deepEqual(applyStationTemperatureEstimates(both),both);
const blank=pair(1);assert.deepEqual(applyStationTemperatureEstimates(blank),blank);
// A weak unconfirmed source is not promoted; clear evidence and edits qualify.
assert(!applyStationTemperatureEstimates([cell('OIL_TF2','52','weak'),cell('WIND_TF2','','unread')]).some(c=>c.temperatureEstimate));
assert.equal(get(applyStationTemperatureEstimates([cell('OIL_TF2','52','weak',{evidence:[{confidence:.9}]}),cell('WIND_TF2','','unread')]),'WIND_TF2').value,'48');
assert.equal(get(applyStationTemperatureEstimates([cell('OIL_TF2','52','edited'),cell('WIND_TF2','','unread')]),'WIND_TF2').value,'48');
// Actual edits refresh estimates; clearing or invalidating the source clears them.
result[0]={...result[0],value:'54',status:'edited'};
result=applyStationTemperatureEstimates(result);assert.equal(get(result,'WIND_TF2').value,'50');assert.equal(get(result,'WIND_TF2').temperatureEstimate.referenceValue,'54');
for(const value of ['',null,'69']){
 const changed=result.map(c=>c.key==='OIL_TF2'?{...c,value}:c);
 const cleaned=get(applyStationTemperatureEstimates(changed),'WIND_TF2');assert.equal(cleaned.value,'');assert.equal(cleaned.temperatureEstimate,undefined);
 assert.equal(cleaned.suggested,'467');
}
const onlyEstimates=[cell('OIL_TF2','52','temperature-estimated',{temperatureEstimate:{method:'station-rule'}}),cell('WIND_TF2','48','temperature-estimated',{temperatureEstimate:{method:'station-rule'}})];
assert(applyStationTemperatureEstimates(onlyEstimates).every(c=>c.value===''&&!c.temperatureEstimate));
// Different hours and transformers do not provide replacement anchors.
const isolated=[...pair(1),cell('OIL_TF2','52'),{...cell('WIND_TF2','','unread'),hour:14}];
assert(!applyStationTemperatureEstimates(isolated).some(c=>c.temperatureEstimate));
console.log('Station temperature estimates: signed TF gaps, provenance, bounds, actual-only anchors, immutable inputs and stale-estimate refresh/clearing passed.');

import assert from 'node:assert/strict';
import {stationTemperatureOk,stationVoltageStatus,reviewStationReadings} from '../src/config/erpStationRules.js';
for(const key of ['OIL_TF1','WIND_TF1']){
 assert(stationTemperatureOk(key,30));assert(stationTemperatureOk(key,60));
 assert(!stationTemperatureOk(key,29.9));assert(!stationTemperatureOk(key,60.1));
}
assert(!stationTemperatureOk('WIND_TF1','49.5'));assert(!stationTemperatureOk('OIL_TF2','52.0'));
for(const key of ['OIL_TF2','WIND_TF2']){
 assert(stationTemperatureOk(key,30));assert(stationTemperatureOk(key,68));
 assert(!stationTemperatureOk(key,29.9));assert(!stationTemperatureOk(key,68.1));
}
const source=[{hour:13,key:'LOAD_TF1',value:'11.2'},{hour:13,key:'LOAD_TF2',value:'5.6'},{hour:13,key:'OIL_TF1',value:'62'}];
const reviewed=reviewStationReadings(source);assert.equal(reviewed[0].value,'11.2');assert.equal(reviewed[2].value,'');assert.equal(reviewed[2].suggested,'62');assert.equal(source[2].value,'62');
const wrong=reviewStationReadings([{hour:13,key:'LOAD_TF1',value:'11.2'},{hour:13,key:'LOAD_TF2',value:'56'}]);
assert(wrong.every(c=>c.value===''&&c.status==='station-load-ratio'));assert.equal(wrong[1].suggested,'56');
const zero=reviewStationReadings([{hour:13,key:'LOAD_TF1',value:'0'},{hour:13,key:'LOAD_TF2',value:'0'}]);assert(zero.every(c=>c.value==='0'));
for(const x of [49,52,53,55]){const r=reviewStationReadings([{hour:13,key:'CUR_TF1',value:String(x)},{hour:13,key:'CUR_TF2',value:'26'}]);assert(r.every(c=>c.value!==''));}
const wrongAmps=reviewStationReadings([{hour:13,key:'CUR_TF1',value:'56'},{hour:13,key:'CUR_TF2',value:'26'}]);assert(wrongAmps.every(c=>c.value===''&&c.status==='station-current-ratio'));assert.equal(wrongAmps[0].suggested,'56');
assert.equal(stationVoltageStatus('V132',123),'ok');assert.equal(stationVoltageStatus('V132',146),'ok');assert.equal(stationVoltageStatus('V132',122),'range');assert.equal(stationVoltageStatus('V132',147),'range');
assert.equal(stationVoltageStatus('V33',31),'low');assert.equal(stationVoltageStatus('V33_TF1',32),'ok');assert.equal(stationVoltageStatus('V33_TF2',36),'ok');assert.equal(stationVoltageStatus('V33',37),'range');assert.equal(stationVoltageStatus('V33',30),'range');
const volt=reviewStationReadings([{key:'V33_TF1',value:'31'},{key:'V132',value:'147'}]);assert.equal(volt[0].value,'31');assert.equal(volt[0].status,'low-voltage-review');assert.equal(volt[1].value,'');
const gap=reviewStationReadings([{hour:13,key:'OIL_TF2',value:'52'},{hour:13,key:'WIND_TF2',value:'40'}]);assert(gap.every(c=>c.value!=='')); // No unrequested oil/winding gap repair.
const unequalBus=reviewStationReadings([{hour:13,key:'V33_TF1',value:'33'},{hour:13,key:'V33_TF2',value:'34'}]);assert.deepEqual(unequalBus.map(c=>c.value),['33','34']); // Latest owner instruction preserves the written 31–36 kV values.
console.log('Owner station limits: temperature, load/AMP ratios and voltage (31 low-voltage exception); suggestions preserved, no values fabricated.');

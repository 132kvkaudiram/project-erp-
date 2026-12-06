import assert from 'node:assert/strict';
import {stationSupplyFeederId} from '../src/config/supplyFeeders.js';
import {normalizeFeederId,normalizeRemarkEvents} from '../src/lib/remarksParser.js';
import {feederKey,resolveFeederId} from '../src/lib/appsavyPush.js';
for(const name of ['Unwal','UNVAL','33 KV UNVAL FEEDER','उनवल','उनवाल']){
 assert.equal(stationSupplyFeederId(name),'unwal');
 assert.equal(normalizeFeederId(name).id,'unwal');
 assert.equal(feederKey(name),'unwal');assert.equal(resolveFeederId(name),'352');
}
for(const [name,id,portal] of [['33 KV BASGAO TEHSIL','bansgaon_tehsil','346'],['Bansgaon Gramin','bansgaon_1st','343'],['33 KV 10MVA-1','10mva_1st','350'],['33 KV 10MVA-2','10mva_2nd','1013']]){
 assert.equal(stationSupplyFeederId(name),id);assert.equal(resolveFeederId(name),portal);
}
for(const name of ['Bansgaon','BASGAO','10 MVA','132 KV UNVAL'])assert.equal(stationSupplyFeederId(name),null);
assert.equal(resolveFeederId('BASGAO'),null);assert.equal(resolveFeederId('10 MVA'),null);
// Grouped output saves tokens but three disjoint trips stay three per feeder.
const groups=[['17:40','17:45'],['17:50','18:05'],['18:10','18:30']].map(([startTime,endTime])=>({feederIds:['UNVAL','gajpur'],faultType:'ufr',startTime,endTime,remark:'tripped due to UFR; tried and held',outageType:'Scheduled Rostering'}));
const events=normalizeRemarkEvents({events:groups}).events;
assert.equal(events.length,6);assert.equal(events.filter(e=>e.feederId==='unwal').reduce((s,e)=>s+e.durationMins,0),40);
assert(events.every(e=>e.faultType==='ufr'&&e.outageType===null));
assert.equal(normalizeRemarkEvents({events:[{feederIds:['132 KV UNVAL','unwal'],faultType:'oc',startTime:'01:00',endTime:'01:05'}]}).events.length,1);
console.log('PASS: Unwal/UNVAL/Hindi same Appsavy 352; paired feeders remain distinct; grouped replies split locally; restored trip episodes stay separate; 132kV excluded.');

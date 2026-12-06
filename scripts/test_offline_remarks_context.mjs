import assert from 'node:assert/strict';
import {offlineRemarksFromText} from '../src/lib/remarksParser.js';
const text=`17:30 33kV capacitor bank CB on due to low voltage.
17:40 33kV Bansgaon Teh, Bansgaon Gramin, Gajpur and Unval feeders tripped due to UFR, frequency 49.4 Hz.
17:45 33kV all above feeders tried and held.
17:50 Bansgaon Teh, Bansgaon Gramin, Gajpur and Unval feeders again tripped due to UFR.
18:05 all above feeders tried and held.
18:10 Bansgaon Teh, Bansgaon Gramin, Gajpur and Unval feeders tripped due to UFR.
18:30 all above feeders closed and held.
20:05 33kV capacitor bank opened due to normal voltage.`;
const r=offlineRemarksFromText(text);assert.equal(r.events.length,13);
const cap=r.events.find(e=>e.isCapBank);assert.equal(cap.runMins,155);
for(const feederId of ['bansgaon_tehsil','bansgaon_1st','gajpur','unwal']){
 const events=r.events.filter(e=>e.feederId===feederId);assert.equal(events.length,3);assert.deepEqual(events.map(e=>e.durationMins),[5,15,20]);assert(events.every(e=>e.lowConfidence));
}
const missing=offlineRemarksFromText('17:40 Unval feeder tripped due to UFR');assert.equal(missing.events.length,0);assert(missing.__unparsed.length);
console.log('Offline remarks: multi-feeder UFR groups, explicit later restoration, repeated trips and capacitor on/off preserved; missing end times never fabricated.');

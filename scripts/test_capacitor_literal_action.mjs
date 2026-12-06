import assert from 'node:assert/strict';
import {normalizeRemarksTimeRows} from '../src/lib/remarksTimelineNormalization.js';
import {tripsFromRemarksTimeline} from '../src/lib/remarksTimeGuard.js';
const normalize=id=>({id});
const rows=normalizeRemarksTimeRows([
 ['18:00','cap_off',.95,['10mva_1st'],null,'33 kV 10MVAR Cap/Bank C.B. close on Hold'],
 ['24:00','cap_on',.95,['cap_bank'],null,'33 kV 10MVAR Cap/Bank C.B. open'],
],normalize);
assert.equal(rows[0][1],'cap_on');assert.equal(rows[1][1],'cap_off');assert.deepEqual(rows[0][3],['cap_bank']);
const result=tripsFromRemarksTimeline(rows);assert.equal(result.events.length,1);assert.equal(result.events[0].runMins,360);
for(const quote of ['Cap/Bank not closed','Cap/Bank closed then opened'])assert.equal(normalizeRemarksTimeRows([['18:00','cap_off',.9,['cap_bank'],null,quote]],normalize)[0][1],'cap_off');
assert.equal(normalizeRemarksTimeRows([['21:00','cap_on',.9,['cap_bank'],null,'Cap/Bank C.B. open']],normalize)[0][0],'21:00','Never invent corrected time');
console.log('PASS literal capacitor close=ON / open=OFF beats reversed AI enum; ambiguity/time unchanged; 18:00–24:00 = 360 min.');

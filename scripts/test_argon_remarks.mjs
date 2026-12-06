import assert from 'node:assert/strict';
import {normalizeFeederId,normalizeRemarkEvent} from '../src/lib/remarksParser.js';
import {normalizeRemarksTimeRows,isAlarmTimestamp} from '../src/lib/remarksTimelineNormalization.js';
import {tripsFromRemarksTimeline} from '../src/lib/remarksTimeGuard.js';
for(const [name,id] of [['बांसगांव त०','bansgaon_tehsil'],['बासगाँव ट०','bansgaon_tehsil'],['बांसगांव ग्रा०','bansgaon_1st'],['10 MVA T/F I','10mva_1st'],['10 MVA T/F II','10mva_2nd']])assert.equal(normalizeFeederId(name)?.id,id,name);
for(const name of ['बांसगांव','10 MVA'])assert.equal(normalizeFeederId(name),null);
for(const spelling of ['triped','trifed','triping','tripped','त्रिप']){
 const rows=normalizeRemarksTimeRows([
  ['16:00',spelling,.98,['unwal','gajpur'],'oc',spelling+' O/C'],
  ['16:10','restore',.98,[],null,"Above feeder's tried and held"],
 ],normalizeFeederId);
 const r=tripsFromRemarksTimeline(rows);assert(r.complete);assert.equal(r.events.length,2);assert(r.events.every(e=>e.durationMins===10));
}
for(const group of ['All feeder','Above feeder’s','सभी फीडर','उपरोक्त फीडर']){
 const rows=normalizeRemarksTimeRows([{time:'17:00',action:'trip',confidence:.99,feederIds:['UNVAL','gajpur'],faultType:'ufr',quote:'Unwal and Gajpur tripped UFR'},{time:'17:40',action:'restore',confidence:.99,quote:group+' held'}],normalizeFeederId);
 assert.deepEqual(rows[1][3],['unwal','gajpur']);assert.equal(tripsFromRemarksTimeline(rows).events.length,2);
}
const scoped=normalizeRemarksTimeRows([['01:00','trip',.99,['unwal'],'oc','Unwal trip'],['01:10','trip',.99,['gajpur'],'oc','Gajpur trip'],['01:20','restore',.99,[],null,'All feeders held']],normalizeFeederId);
assert.deepEqual(scoped[2][3],['gajpur'],'Never expand All to every station feeder or unrelated earlier outage');
assert.equal(tripsFromRemarksTimeline(normalizeRemarksTimeRows([['17:25','restore',.99,[],null,'All feeders held']],normalizeFeederId)).events.length,0);
assert(isAlarmTimestamp('Gajpur tripped 17:00; alarm many time -17:25','17:25'));
const alarm=normalizeRemarksTimeRows([['17:00','trip',.99,['gajpur'],'oc','Gajpur tripped O/C'],['17:25','restore',.99,['gajpur'],null,'alarm many time -17:25'],['17:45','restore',.99,['gajpur'],null,'tried and held']],normalizeFeederId);
assert.equal(alarm[1][1],'other');assert.equal(tripsFromRemarksTimeline(alarm).events[0].durationMins,45);
const open=normalizeRemarkEvent({feederId:'unwal',faultType:'sd',startTime:'09:00',endTime:null});assert.equal(open.durationMins,900);assert(open.endAssumedDayEnd);assert(normalizeRemarkEvent(open).endAssumedDayEnd,'Repeated normalization must retain accounting-only midnight provenance');
console.log('PASS handwritten aliases, Roman transformer IDs, scoped group restores, alarm timestamp exclusion, and stable open-S/D accounting provenance.');

const capRows=normalizeRemarksTimeRows([
 ['18:00','cap_on',.95,['10mva_1st'],null,'33 KV 10MVAR Cap/Bank C.B. close on Held'],
 ['24:00','cap_off',.95,['10mva_1st'],null,'33 KV 10MVAR Cap/Bank C.B. open'],
],normalizeFeederId);
assert.deepEqual(capRows.map(r=>r[3]),[['cap_bank'],['cap_bank']]);
const capTrip=tripsFromRemarksTimeline(capRows);assert(capTrip.complete);assert.equal(capTrip.events[0].runMins,360);
const bareCap=normalizeRemarksTimeRows([['18:00','cap_on',.95,['10mva_1st'],null,'10 MVA T/F I closed']],normalizeFeederId);assert.notEqual(bareCap[0][3][0],'cap_bank');
assert.equal(normalizeRemarksTimeRows([['17:25','trip',.99,['gajpur'],'oc','trip at17:00; alarm many time -17:25']],normalizeFeederId)[0][1],'other');
console.log('PASS phone-photo capacitor identity repair with explicit Cap/Bank evidence; bare transformer remains distinct; trailing alarm cannot create a trip.');

assert.equal(normalizeRemarksTimeRows([['17:18','trip',.95,['bansgaon_1st'],'oc','B/K trip due to O/C-E/F']],normalizeFeederId)[0][4],'ocef');

assert.equal(normalizeRemarksTimeRows([['12:42','trip',.95,['bansgaon_1st'],'oc','feeder tried on JE clearance held']],normalizeFeederId)[0][1],'restore');
assert.equal(normalizeRemarksTimeRows([['20:00','restore',.95,['gajpur'],null,'S/D taken by JE after fixing fault; C/B open']],normalizeFeederId)[0][1],'other');
assert.equal(normalizeRemarksTimeRows([['16:30','trip',.95,['gajpur'],'ocef','tried and tripped again, not held']],normalizeFeederId)[0][1],'trip');

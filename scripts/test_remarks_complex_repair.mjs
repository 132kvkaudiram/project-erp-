import assert from 'node:assert/strict';
import {parseLogsheetRemarks,normalizeRemarkEvents} from '../src/lib/remarksParser.js';
import {needsComplexRemarksRepair,applyComplexStationRules,addLiteralReturnOnlyEvents} from '../src/lib/remarksComplexRepair.js';
const rows=[['02:40','trip',.95,['bansgaon_tehsil'],'oc','Trip O/C'],['06:40','other',.95,['bansgaon_tehsil'],null,'S/D Taken by JE for B/D attend']];
assert(needsComplexRemarksRepair(rows,[]));assert(!needsComplexRemarksRepair(rows,[{feederId:'bansgaon_tehsil',faultType:'bdsd'}]));
assert(!needsComplexRemarksRepair([['05:00','cap_off',.95,['cap_bank'],null,'opened']],[]));
const wronglyClosed={feederId:'bansgaon_tehsil',faultType:'bdsd',startTime:'02:40',endTime:'06:40',durationMins:240};
assert.equal(applyComplexStationRules([wronglyClosed],rows)[0].endTime,'24:00','S/D taken is not restoration');
assert.equal(wronglyClosed.endTime,'06:40','Input remains untouched');
assert.equal(applyComplexStationRules([wronglyClosed],[...rows,['08:00','restore',.95,['bansgaon_tehsil'],null,'tried and held']])[0].endTime,'08:00','Actual later restoration replaces an earlier S/D taken-time');
let calls=0;const result=await parseLogsheetRemarks('photo',{request:async(image,options)=>{calls++;assert.equal(image,'photo');return {...options.extract(calls===1?{timeRows:rows,events:[]}:{events:[{feederId:'bansgaon_tehsil',faultType:'bdsd',startTime:'02:40',endTime:'24:00',remark:'Trip followed by S/D; no return'}]}),__source:'tokenharbor',__model:'mock'};}});
assert.equal(calls,2);assert.equal(result.events.length,1);assert.equal(result.events[0].faultType,'bdsd');assert.equal(result.events[0].startTime,'02:40');assert.equal(result.events[0].endTime,'24:00');assert(result.__complexRepair);
calls=0;const alias=await parseLogsheetRemarks('photo',{request:async(_,o)=>{calls++;return {...o.extract({timeRows:rows,events:[{feederId:'bansgaon_tehsil',faultType:'B/D+S/D',startTime:'02:40',endTime:'24:00',remark:'fault followed by shutdown'}]}),__source:'tokenharbor'};}});assert.equal(calls,1);assert.equal(alias.events.length,1,'Supported fault aliases normalize before complex filtering');
calls=0;const cap=await parseLogsheetRemarks('photo',{request:async(_,o)=>{calls++;return {...o.extract({events:[],timeRows:[['05:00','cap_off',.99,['cap_bank'],null,'bank open']]}),__source:'tokenharbor'};}});assert.equal(calls,1);assert.equal(cap.events[0].runMins,300);assert.equal(cap.events[0].carryInFromMidnight,true);assert.equal(cap.events[0].timeEvidenceVerified,true);
console.log('PASS missing S/D/B/D gets one bounded same-photo repair, aliases preserved, ordinary/cap rows add no repair, first-cap-OFF rule survives normalization/validation.');

const returnOnly=applyComplexStationRules([{feederId:'unwal',faultType:'sd',startTime:'23:10',endTime:'24:00'}],[['23:10','restore',.95,['unwal'],null,'S/D return by JE, LSI BSI closed']])[0];assert.equal(returnOnly.startTime,'00:00');assert.equal(returnOnly.endTime,'23:10');

const literalReturn=[['09:20','other',.95,['10mva_1st','10mva_2nd'],null,'S/D return by JE'],['09:25','restore',.95,['10mva_1st','10mva_2nd'],null,'C/B closed and held']];
const added=addLiteralReturnOnlyEvents([],literalReturn,new Set(['10mva_1st','10mva_2nd']));assert.equal(added.length,2);assert(added.every(e=>e.startTime==='00:00'&&e.endTime==='09:25'));
assert.equal(addLiteralReturnOnlyEvents(added,literalReturn,new Set(['10mva_1st','10mva_2nd'])).length,2);
const mixed=[['16:20','other',.95,['gajpur'],null,'S/D return after attending fault'],['16:30','trip',.95,['gajpur'],'ocef','tried and tripped again O/C & E/F'],['20:00','other',.95,['gajpur'],null,'S/D taken by JE; C/B open']];
const split=applyComplexStationRules([{feederId:'gajpur',faultType:'bdsd',startTime:'16:20',endTime:'16:30'},{feederId:'gajpur',faultType:'bdsd',startTime:'20:00',endTime:'24:00'}],mixed);
assert.deepEqual(split.map(e=>[e.startTime,e.endTime]),[['00:00','16:20'],['16:30','24:00']]);assert(split[1].stationDayEnd);
const incorrect=applyComplexStationRules([{feederId:'unwal',faultType:'sd',startTime:'13:10',endTime:'24:00'}],[['23:10','restore',.95,['unwal'],null,'S/D return by JE']])[0];assert.equal(incorrect.startTime,'00:00');assert.equal(incorrect.endTime,'23:10');
const late=applyComplexStationRules([{feederId:'unwal',faultType:'bd',startTime:'12:39',endTime:'24:00'}],[['02:12','trip',.95,['unwal'],'ef','trip'],['09:52','restore',.95,['unwal'],null,'S/D returned C/B closed & supply held'],['12:39','trip',.95,['unwal'],'oc','trip'],['12:44','restore',.95,['unwal'],null,'tried after clearance']])[0];assert.equal(late.endTime,'12:44');
console.log('PASS captured multi-episode phone cases: explicit return-only carry-in, actual later restore, previous episode isolation, failed close followed by S/D and two transformer IDs.');

const disjoint=normalizeRemarkEvents(split).events;assert.equal(disjoint.length,2,'A real daytime supply gap cannot merge across 24:00/00:00');assert.deepEqual(disjoint.map(e=>[e.startTime,e.endTime]),[['00:00','16:20'],['16:30','24:00']]);

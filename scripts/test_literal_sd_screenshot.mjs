import assert from 'node:assert/strict';
import {addLiteralReturnOnlyEvents,needsComplexRemarksRepair} from '../src/lib/remarksComplexRepair.js';
import {tripsFromRemarksTimeline} from '../src/lib/remarksTimeGuard.js';
const rows=[['03:50','trip',.99,['bansgaon_1st'],'oc','Bansgaon Grameen tripped on o/c'],['03:58','restore',.99,['bansgaon_1st'],'oc','try to closed hold on'],['11:02','other',.99,['gajpur'],'sd','Gajpur SD taken by S.E. for maintenance'],['11:32','restore',.99,['gajpur'],'sd','Gajpur SD returned supply hold']];
const events=addLiteralReturnOnlyEvents([],rows,new Set(['gajpur','bansgaon_1st']));assert.equal(events.length,1);assert.equal(events[0].faultType,'sd');assert.equal(events[0].startTime,'11:02');assert.equal(events[0].endTime,'11:32');
assert.equal(tripsFromRemarksTimeline(rows).warnings.length,0);assert.equal(tripsFromRemarksTimeline(rows).events.length,1);
assert(!needsComplexRemarksRepair(rows,events));assert.equal(addLiteralReturnOnlyEvents(events,rows,new Set(['gajpur','bansgaon_1st'])).length,1);
assert.equal(addLiteralReturnOnlyEvents([],rows.map(r=>[...r.slice(0,2),.5,...r.slice(3)]),new Set(['gajpur'])).length,0);
console.log('PASS screenshot: Gajpur SD 11:02–11:32 =30min, independent OC 03:50–03:58 =8min, no false missing-trip warning; review/dedup/confidence retained.');

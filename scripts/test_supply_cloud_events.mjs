import assert from 'node:assert/strict';
import {supplyCloudEnvelope,newerEventRecord} from '../src/lib/supplyCloudEnvelope.js';
const old={date:'22-10-2026',savedAt:'2026-10-22T00:00:00Z',feeders:{gajpur:{supply:'24:00'}}},fresh={...old,savedAt:'2026-10-23T01:00:00Z',feeders:{gajpur:{supply:'23:30'}}};
const events={date:old.date,savedAt:'2026-10-23T02:00:00Z',events:[{feederId:'gajpur',startTime:'11:02',endTime:'11:32'}]};
let r=supplyCloudEnvelope(old,null,{...fresh,__remarkEvents:events});assert.deepEqual(r.payload.feeders,fresh.feeders);assert.deepEqual(r.payload.__remarkEvents,events);
const deletion={...events,savedAt:'2026-10-23T03:00:00Z',events:[],deleted:true};r=supplyCloudEnvelope(fresh,deletion,r.payload);assert.equal(r.payload.__remarkEvents.events.length,0);
assert.equal(newerEventRecord(events,deletion),deletion);assert.equal(newerEventRecord(deletion,events),deletion);assert.equal(newerEventRecord(events,null),events);
console.log('PASS two-device envelope: new supply + events preserved across stale/legacy pushes; independent timestamps; deletions propagate without resurrecting old events.');

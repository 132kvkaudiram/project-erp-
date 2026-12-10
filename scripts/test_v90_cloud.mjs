import assert from 'node:assert/strict';
import {createCloudRecordMirror,mergeCloudRecord} from '../src/lib/cloudRecordSync.js';
import {hasCurrentReadings,mergeDailyEnergyRecord} from '../src/lib/dailyEnergySync.js';
const copy=x=>x==null?x:structuredClone(x);
const memory=()=>{const data=new Map();return {getItem:async k=>copy(data.get(k)),setItem:async(k,v)=>{data.set(k,copy(v));return v},data}};
const remote=new Map(),calls=[];let beforeUpdate=null;
const client={from(table){const filters=[];let op='read',values,one=false;const q={
 select(){return q},eq(k,v){filters.push([k,v]);return q},is(k,v){filters.push([k,v]);return q},abortSignal(){return q},maybeSingle(){one=true;return q},
 insert(v){op='insert';values=v;return q},update(v){op='update';values=v;return q},
 then(resolve,reject){return Promise.resolve().then(()=>{
  if(op==='update'&&beforeUpdate){const fn=beforeUpdate;beforeUpdate=null;fn();}
  const matching=[...remote.values()].filter(row=>filters.every(([k,v])=>row[k]===v));calls.push(op);
  if(op==='read')return {data:one?(copy(matching[0])||null):copy(matching)};
  if(op==='insert'){if(remote.has(values.log_date))return {error:{code:'23505'}};remote.set(values.log_date,copy(values));return {data:[copy(values)]}}
  for(const old of matching)remote.set(old.log_date,copy(values));return {data:matching.map(()=>copy(values))};
 }).then(resolve,reject)}
 };return q;}};
const make=(mergeRecord)=>{const local=memory(),state=memory();return {local,state,api:createCloudRecordMirror({client,table:'test',stationId:'station',keyColumn:'log_date',keyOf:r=>r.date,toRow:r=>({log_date:r.date,payload:r,updated_at:r.savedAt}),fromRow:r=>({...r.payload,savedAt:r.updated_at}),loadLocal:k=>local.getItem(k),saveLocal:(k,v)=>local.setItem(k,v),mergeRecord,stateStore:state})}};
const date='12-10-2026',base={date,rows:{a:{curr:'10'},b:{curr:'20'}},savedAt:'2026-10-12T10:00:00Z'};
remote.set(date,{station_id:'station',log_date:date,payload:copy(base),updated_at:base.savedAt});
const a=make(),b=make();await a.api.pull(copy(remote.get(date)));await b.api.pull(copy(remote.get(date)));
const staleBulkRow=copy(remote.get(date));
let av=await a.local.getItem(date);av.rows.a.curr='11';av.savedAt='2026-10-12T11:00:00Z';await a.local.setItem(date,av);assert((await a.api.push(av)).ok);
assert.equal((await a.api.pull(staleBulkRow)).count,0,'A bulk-read row captured before a successful push must not re-enter as a newer cloud edit.');
assert.equal((await a.local.getItem(date)).rows.a.curr,'11');
assert.equal((await a.state.getItem(`base:test:station:${date}`)).stamp,remote.get(date).updated_at);
let bv=await b.local.getItem(date);bv.rows.b.curr='21';bv.savedAt='2026-10-12T11:00:00Z';await b.local.setItem(date,bv);assert((await b.api.push(bv)).ok);
assert.deepEqual(remote.get(date).payload.rows,{a:{curr:'11'},b:{curr:'21'}});
await a.api.pull(copy(remote.get(date)));await b.api.pull(copy(remote.get(date)));
av=await a.local.getItem(date);bv=await b.local.getItem(date);av.rows.a.curr='12';bv.rows.a.curr='13';av.savedAt=bv.savedAt='2026-11-11T01:00:00Z';await a.local.setItem(date,av);await b.local.setItem(date,bv);assert((await a.api.push(av)).ok);
assert((await b.api.push(bv)).conflict);assert.equal(remote.get(date).payload.rows.a.curr,'12');
assert((await b.api.pull(copy(remote.get(date)))).conflict);assert.equal((await b.local.getItem(date)).rows.a.curr,'13');
assert((await b.api.resolve(date,'local')).ok);assert.equal(remote.get(date).payload.rows.a.curr,'13');
await a.api.pull(copy(remote.get(date)));av=await a.local.getItem(date);av.rows.b.curr='22';av.savedAt='2026-11-11T02:00:00Z';await a.local.setItem(date,av);
beforeUpdate=()=>{const r=remote.get(date);r.payload.rows.a.curr='14';r.updated_at='2099-01-01T00:00:00Z';};
assert((await a.api.push(av)).ok);assert.deepEqual(remote.get(date).payload.rows,{a:{curr:'14'},b:{curr:'22'}});
const legacy=make();await legacy.local.setItem(date,base);assert((await legacy.api.pull(copy(remote.get(date)))).conflict);assert.equal((await legacy.local.getItem(date)).rows.a.curr,'10');
const merge=mergeCloudRecord({maxLoad:{x:{load:40,time:'10:00'}}},{maxLoad:{x:{load:45,time:'11:00'}}},{maxLoad:{x:{load:40,time:'10:00'}},voltage:{min:32}});assert.equal(merge.conflicts.length,0);assert.equal(merge.value.maxLoad.x.load,45);assert.equal(merge.value.voltage.min,32);
assert(!calls.includes('upsert'));
console.log('PASS v90 cloud: two-phone independent edits, conflicting edits retained, pull protection, explicit resolution, conditional-write race retry, old-device baseline migration, manual max-load preservation.');

// Real failure shape: the cloud day has previous readings only, but the
// same date has operator-entered current readings on the phone.
const seed={date:'14-11-2026',rows:{a:{prev:'985.022',curr:''},b:{prev:'2.61',curr:null}},maximumLoad33:{tf63Mva:'17.8',tf40Mva:'8.9',time:''},savedAt:'2026-11-14T01:47:00Z'};
const entry={...copy(seed),savedAt:'2026-11-15T02:00:00Z'};
entry.rows.a.curr='985.565';
entry.rows.b.curr=0;
entry.maximumLoad33={tf63Mva:'',tf40Mva:'',time:''};
assert.equal(hasCurrentReadings({rows:{b:{curr:0}}}),true);
const toRow=r=>({station_id:'station',log_date:r.date,payload:copy(r),updated_at:r.savedAt});
remote.set(seed.date,toRow(seed));
const device=make(mergeDailyEnergyRecord);
await device.local.setItem(seed.date,entry);
const conflictKey=`conflict:test:station:${seed.date}`;
await device.state.setItem(conflictKey,{id:'previous-app-conflict',fields:[{field:'rows.a.curr'}]});
assert((await device.api.pull(copy(remote.get(seed.date)))).ok);
assert.equal((await device.local.getItem(seed.date)).rows.a.curr,'985.565');
assert.equal((await device.local.getItem(seed.date)).maximumLoad33.tf63Mva,'17.8');
assert((await device.state.getItem(conflictKey)).resolvedAt);
assert((await device.api.push(await device.local.getItem(seed.date))).ok);
assert.deepEqual(remote.get(seed.date).payload.rows,entry.rows);
assert.deepEqual(remote.get(seed.date).payload.maximumLoad33,seed.maximumLoad33);

// A later blank carry-forward copy must not erase a previously synced day.
assert.deepEqual(mergeDailyEnergyRecord(entry,entry,seed).value.rows,entry.rows);
// An intentional clear with a known common revision is still honored.
const cleared={...copy(seed),dailyCurrentsCleared:true};
assert.equal(mergeDailyEnergyRecord(entry,entry,cleared).value.rows.a.curr,'');
const full=remote.get(seed.date).payload;
const maxCleared={...copy(full),maximumLoad33:entry.maximumLoad33,dailyMaximumLoadCleared:true};
assert.equal(mergeDailyEnergyRecord(full,full,maxCleared).value.maximumLoad33.tf63Mva,'');
assert.equal(mergeDailyEnergyRecord(undefined,{...entry,maximumLoad33:{tf63Mva:'17.9'}},seed).conflicts[0].field,'maximumLoad33.tf63Mva');

const competing={...copy(entry),date:'11-11-2026'};
competing.rows.a.curr='983';
remote.set(competing.date,toRow(competing));
const correct=copy(competing);
correct.rows.a.curr='983.979';
await device.local.setItem(correct.date,correct);
assert((await device.api.pull(copy(remote.get(correct.date)))).conflict);
remote.set(correct.date,toRow(correct));
assert((await device.api.pull(copy(remote.get(correct.date)))).ok);
assert((await device.state.getItem(`conflict:test:station:${correct.date}`)).resolvedAt);
assert.equal((await device.local.getItem(correct.date)).rows.a.curr,'983.979');
console.log('PASS carry-forward day preserves entered currents and zero, intentional clear survives, equal records close stale review, conflicting populated values still require confirmation.');

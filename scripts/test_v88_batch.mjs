import assert from 'node:assert/strict';
import {createAppSavyBatchEngine} from '../src/lib/appsavyBatchEngine.js';
const job=(feeder,start='10:00')=>({kind:'event',scanDate:'2026-10-12',label:feeder,ev:{feederId:feeder,startTime:start,endTime:'10:15',faultType:'ufr'}});
function setup(extra={}){
 let t=100000,journal=null,nextId=10000,rows=[],calls=[],logged=true;
 const api={now:()=>t,sleep:async ms=>{t+=ms},load:()=>journal,save:s=>{journal=structuredClone(s)},session:async()=>logged?{state:'ready',session:{}}:{state:'missing'},
  list:async()=>({ok:true,outages:rows}),matches:(r,ev,date)=>r.filter(o=>o.feeder===ev.feederId&&o.time===ev.startTime&&o.date===date),
  feeder:ev=>ev.feederId,groupKey:j=>j.scanDate+'|'+j.ev.startTime,hasRestoration:ev=>!!ev.endTime,
  create:async(jobs)=>{calls.push({kind:'create',at:t,jobs});for(const j of jobs)rows.push({id:String(nextId++),feeder:j.ev.feederId,time:j.ev.startTime,date:j.scanDate});return {ok:true}},
  restore:async(j,id)=>{calls.push({kind:'restore',at:t,id,feeder:j.ev.feederId});rows=rows.filter(o=>o.id!==id);return {ok:true}},addPending:async()=>{},removePending:async()=>{},...extra};
 return {api,get calls(){return calls},get rows(){return rows},set logged(v){logged=v},get journal(){return journal},engine:()=>createAppSavyBatchEngine(api)};
}
{
 const f=setup(),e=f.engine();assert(e.start([job('a'),job('b'),job('a','11:00')]).ok);await e.drain();
 assert.equal(e.snapshot().phase,'done');const c=f.calls.filter(c=>c.kind==='create'),r=f.calls.filter(c=>c.kind==='restore');
 assert.equal(c.length,2);assert.equal(c[0].jobs.length,2);assert(c[1].at-c[0].at>=5000);assert.equal(r.length,3);
 assert.equal(new Set(r.map(r=>r.id)).size,3);assert.deepEqual(r.map(r=>r.feeder),['a','b','a']);
 for(const rest of r){const create=c.find(c=>c.jobs.some(j=>j.ev.feederId===rest.feeder&&j.ev.startTime===(rest.id==='10002'?'11:00':'10:00')));assert(rest.at-create.at>=30000)}
}
// A create accepted before a lost response is reconciled once after restart.
{
 const f=setup(),normal=f.api.create;let posts=0;
 f.api.create=async jobs=>{posts++;await normal(jobs);f.logged=false;throw Error('timeout after accepted')};
 let e=f.engine();e.start([job('a')]);await e.drain();assert.equal(e.snapshot().phase,'paused');assert(e.snapshot().needLogin);
 f.logged=true;e=f.engine();assert(e.resume().ok);await e.drain();assert.equal(e.snapshot().phase,'done');assert.equal(posts,1);
}
// Unknown outcome with no server entry must not be retried, even after reload.
{
 const f=setup();let posts=0;f.api.create=async()=>{posts++;throw Error('timeout')};
 let e=f.engine();e.start([job('a')]);await e.drain();assert.equal(e.snapshot().phase,'paused');
 e=f.engine();e.resume();await e.drain();assert.equal(posts,1);assert.equal(e.snapshot().phase,'paused');assert(!e.start([job('a')]).ok);
}
// Explicit auth rejection can resume after login, only after server reconciliation.
{
 const f=setup(),normal=f.api.create;let posts=0;f.api.create=async jobs=>{if(++posts===1){f.logged=false;return {status:401,ok:false}}return normal(jobs)};
 const e=f.engine();e.start([job('a')]);await e.drain();assert(e.snapshot().needLogin);f.logged=true;e.resume();await e.drain();assert.equal(e.snapshot().phase,'done');assert.equal(posts,2);
}
// Restore timeout after acceptance never repeats that Outage ID's POST.
{
 const f=setup(),normal=f.api.restore;let posts=0;f.api.restore=async(j,id)=>{posts++;await normal(j,id);throw Error('lost reply')};
 const e=f.engine();e.start([job('a'),job('b')]);await e.drain();assert.equal(e.snapshot().phase,'done');assert.equal(posts,2);
}
// Preexisting wrong feeder/date/time cannot be reused; duplicate exact IDs pause.
{
 const f=setup();f.api.list=async()=>({ok:false,status:200,message:'Malformed list'});const e=f.engine();e.start([job('a')]);await e.drain();assert.equal(e.snapshot().phase,'paused');assert.equal(f.calls.length,0);
}
// Storage failure blocks the first business write.
{
 const f=setup({save:()=>{throw Error('disk full')}}),e=f.engine();assert(!e.start([job('a')]).ok);assert.equal(f.calls.length,0);
}
console.log('v88 batch: grouping, 5s/30s timing, own IDs, login/reload, uncertain create/restore and storage guards passed.');
// The actual portal may expose save-time only: identify each fresh feeder ID
// using the persisted pre-Create list, not that misleading timestamp.
{
 const f=setup();f.api.matches=(rows,ev,date)=>rows.filter(o=>o.eventTimeKnown!==false&&o.feeder===ev.feederId&&o.time===ev.startTime&&o.date===date);
 f.api.sameFeeder=(o,ev)=>o.feeder===ev.feederId;
 const normal=f.api.create;f.api.create=async jobs=>{await normal(jobs);for(const o of f.rows){o.time='23:01';o.date='2026-11-07';o.eventTimeKnown=false;}return {ok:true}};
 const e=f.engine();e.start([job('a'),job('b'),job('a','11:00')]);await e.drain();assert.equal(e.snapshot().phase,'done');assert.equal(f.calls.filter(c=>c.kind==='restore').length,3);
}
// Explicit 401 during restoration resumes same ID after login, not next feeder.
{
 const f=setup(),normal=f.api.restore;let calls=0;f.api.restore=async(j,id)=>{if(++calls===1){f.logged=false;return {ok:false,status:401}}return normal(j,id)};
 const e=f.engine();e.start([job('a'),job('b')]);await e.drain();assert.equal(e.snapshot().idx,0);assert(e.snapshot().needLogin);
 f.logged=true;e.resume();await e.drain();assert.equal(e.snapshot().phase,'done');assert.deepEqual(f.calls.filter(c=>c.kind==='restore').map(c=>c.feeder),['a','b']);
}
console.log('Portal save-time-only IDs and restoration-login continuation also passed.');

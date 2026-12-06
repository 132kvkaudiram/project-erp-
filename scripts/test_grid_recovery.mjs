import assert from 'node:assert/strict';
import {runGridPages,gridCoverage,normalizeGridRaw} from '../src/lib/ocrGridRecovery.js';
import {parseCloudGridAnswer,mergeCloudSamples} from '../src/lib/cloudGridOcr.js';
import {dailyPageWithContext} from '../src/lib/dailyGridOcr.js';
const jobs=Array.from({length:44},(_,i)=>({id:`r${i+1}_curr`,hour:i+1,col:1}));
assert.deepEqual(normalizeGridRaw(12.5),{raw:'12.5',rawType:'number'});
assert.equal(normalizeGridRaw(Infinity).problem,'invalid-format');
assert.equal(normalizeGridRaw({value:15}).problem,'invalid-format');
const numeric=parseCloudGridAnswer({cells:[[jobs[0].id,12.5,.95]]},jobs.slice(0,2));
assert.equal(numeric.cells[0].raw,'12.5');assert.equal(numeric.cells[1].problem,'missing-id');
assert.equal(mergeCloudSamples({raw:'',confidence:0},{raw:'123.45',confidence:.99}).raw,'123.45','Empty transcription must not conflict with a recovered number');
const samples={};let calls=0;
const pass=await runGridPages({jobs,pages:[jobs],samples,merge:mergeCloudSamples,send:async(page,{recovery})=>{
 calls++;return parseCloudGridAnswer({cells:(recovery?page:page.slice(0,1)).map(j=>[j.id,'123.45',.99])},page);
}});
assert.equal(calls,3,'Exactly two recovery requests, even when more than32 boxes were omitted');assert.equal(pass.recoveredBoxes,32);
const cover=gridCoverage(jobs,samples,[],pass);assert.equal(cover.missingResponseBoxes,11);assert.equal(cover.respondedBoxes,33);
const fail=await runGridPages({jobs,pages:[jobs.slice(0,16),jobs.slice(16)],samples:{},merge:mergeCloudSamples,send:async()=>{throw Object.assign(Error('all providers quota'),{terminal:true,kind:'provider-unavailable'});}});
assert.equal(fail.attemptedPages,1);assert.equal(fail.recoveryPages,0);
assert.equal(gridCoverage(jobs,{},[],fail).unattemptedBoxes,28);
const ctrl=new AbortController();ctrl.abort();let abortedCalls=0;
const aborted=await runGridPages({jobs,pages:[jobs],samples:{},signal:ctrl.signal,merge:mergeCloudSamples,send:async()=>{abortedCalls++;}});assert.equal(abortedCalls,0);assert(aborted.errors.length);
const pair=[{id:'r1_prev',hour:1,col:0},{id:'r1_curr',hour:1,col:1},{id:'r2_curr',hour:2,col:1}];
const visible=dailyPageWithContext([pair[1]],pair);assert.equal(visible.length,2);assert(visible[0].contextOnly);assert(!visible[1].contextOnly);
// v1.3.95: one page with an unusable answer does not stop the sheet; it is asked again once.
{
 const s={},seen=[];let first=true;
 const r=await runGridPages({jobs,pages:[jobs.slice(0,16),jobs.slice(16,32),jobs.slice(32)],samples:s,merge:mergeCloudSamples,send:async page=>{
  seen.push(page[0].id);if(page[0].id===jobs[0].id&&first){first=false;throw Error('Invalid OCR JSON');}
  return parseCloudGridAnswer({cells:page.map(j=>[j.id,'123.45',.99])},page);}});
 assert.deepEqual(seen,[jobs[0].id,jobs[16].id,jobs[32].id,jobs[0].id]);assert.equal(r.errors.length,0);assert.equal(r.completedPages,3);assert.equal(r.retriedPages,1);
 assert.equal(gridCoverage(jobs,s,[],r).respondedBoxes,jobs.length);
 const always=await runGridPages({jobs,pages:[jobs.slice(0,16),jobs.slice(16)],samples:{},merge:mergeCloudSamples,send:async page=>{if(page[0].id===jobs[0].id)throw Error('Invalid OCR JSON');return parseCloudGridAnswer({cells:page.map(j=>[j.id,'1',.99])},page);}});
 assert.equal(always.errors.length,1);assert.equal(always.completedPages,1);assert.equal(always.attemptedPages,3);
}
console.log('PASS bounded omission recovery, failed-page continue + single retry, quota-stop/cancellation, numeric JSON preservation, incomplete coverage, paired read-only retry context.');

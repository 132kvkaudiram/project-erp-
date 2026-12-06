import assert from 'node:assert/strict';
import {makeDailyGridJobs,dailyGridPages,readCloudDailyGrid} from '../src/lib/dailyGridOcr.js';
import {withDailyFormContext,checkDailyMeterContext} from '../src/lib/dailyOcrContext.js';
import {compactDailyGridPrompt} from '../src/lib/ocrCompactPrompts.js';
import {computeDay} from '../src/lib/calc.js';
import {DEFAULT_FEEDERS} from '../src/config/feeders.js';
import {dailyMissingPreviousKeys,requireDailyPrevious,withDailyOcrSelection} from '../src/lib/meterReadingRules.js';
import {dailyPageWithContext} from '../src/lib/dailyGridOcr.js';
import {correctionTargets} from '../src/lib/dailyCorrectionOcr.js';
// Real crop/manifest/parser path, with canvas drawing stubbed for Node only.
globalThis.document={createElement:()=>{const c={width:0,height:0,toDataURL:()=> 'data:image/jpeg;base64,cGl4ZWxz'};c.getContext=()=>({getImageData:()=>({data:new Uint8ClampedArray(c.width*c.height*4)}),putImageData(){},fillRect(){},drawImage(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},measureText:s=>({width:s.length*5})});return c;}};
const rows=Array.from({length:22},(_,i)=>({key:`meter${i}`,label:`Meter ${i}`,mf:2}));
const cal={w:100,h:660,xs:[0,100],ys:Array.from({length:23},(_,i)=>i*30),manualGrid:true,canvas:{el:{}}};
const jobs=makeDailyGridJobs(cal,rows);assert.equal(jobs.length,22);assert(jobs.every(j=>j.field==='curr'));assert.equal(dailyGridPages(jobs).length,3);
const saved=Object.fromEntries(rows.map(r=>[r.key,{prev:'10'}]));saved.meter1.prev='';saved.meter15.prev=null;saved.meter4.prev=0;
const missing=dailyMissingPreviousKeys(rows,saved);assert.deepEqual(missing,['meter1','meter15']);
const mixed=makeDailyGridJobs({...cal,xs:[0,50,100],dailyPreviousKeys:missing},rows);
assert.equal(mixed.length,24);assert.deepEqual(mixed.filter(j=>j.field==='prev').map(j=>j.key),missing);assert(!mixed.some(j=>j.field==='diff'));
assert(dailyGridPages(mixed).every(page=>new Set(page.map(j=>j.hour)).size<=8));
const mandatory=requireDailyPrevious([{key:'x',field:'curr',value:'20'},{key:'x',field:'prev',value:''}],['x']);assert.equal(mandatory[0].value,'');assert.equal(mandatory[0].status,'previous-required');assert.equal(mandatory[0].suggested,'20');
const context=withDailyFormContext({meter0:{previous:'200.5',dp:1}},rows,{meter0:{prev:'200.7'}});
assert.equal(context.meter0.formPrevious,'200.7');
const prompt=compactDailyGridPrompt(jobs.slice(0,8),context);assert(prompt.includes('CURRENT readings only'));assert(!prompt.includes('written difference'));assert(!prompt.includes('_prev'));assert(!prompt.includes('_diff'));
let calls=0;
const result=await readCloudDailyGrid(cal,rows,{provider:'groq',original:true,meterContext:context,request:async(_image,o)=>{
 calls++;assert(!o.prompt.includes('_diff'));assert(!o.prompt.includes('_prev'));
 const ids=[...new Set(o.prompt.match(/r\d+_curr/g))];
 return o.extract({cells:ids.map(id=>[id,id==='r1_curr'?'200.6':'1234567',.99])});
}});
assert.equal(calls,4);assert.equal(result.accuracyPages,1);assert.equal(result.readings.length,22);assert(result.readings.every(r=>r.field==='curr'));
assert.equal(result.readings[0].value,'');assert.equal(result.readings[0].suggested,'200.6');assert.equal(result.readings[0].status,'check-decimal-or-order');
assert.equal(result.readings[1].value,'1234567');
// Explicit opt-out wins over paired geometry, legacy read-both and missing
// history. The current column stays at physical column 1, including retries.
const pairedCal={...cal,xs:[0,50,100],dailyReadBoth:true,dailyPreviousKeys:missing};
const optOut=withDailyOcrSelection(pairedCal,false,missing),currentJobs=makeDailyGridJobs(optOut,rows);
assert.equal(currentJobs.length,22);assert(currentJobs.every(j=>j.field==='curr'&&j.col===1));
assert.deepEqual(optOut.dailyPreviousKeys,[]);
assert(dailyPageWithContext(currentJobs.slice(0,2),currentJobs).every(j=>j.field==='curr'));
const optIn=withDailyOcrSelection(pairedCal,true,missing),bothJobs=makeDailyGridJobs(optIn,rows);
assert.equal(bothJobs.length,44);assert.equal(bothJobs.filter(j=>j.field==='prev').length,22);
assert.equal(makeDailyGridJobs(withDailyOcrSelection(optIn,false,missing),rows).length,22);
let optedCalls=0;
const optedResult=await readCloudDailyGrid(optOut,rows,{provider:'groq',original:true,request:async(_image,o)=>{
 optedCalls++;assert(!o.prompt.includes('_prev'));assert(!o.prompt.includes('_diff'));
 return o.extract({cells:[...new Set(o.prompt.match(/r\d+_curr/g))].map(id=>[id,'1234567',.99])});
}});
assert.equal(optedCalls,3);assert.equal(optedResult.readings.length,22);
assert(optedResult.readings.every(r=>r.field==='curr'&&r.value==='1234567'));
assert(correctionTargets(optOut,rows,{readings:bothJobs.map(j=>({...j,value:'',status:'unread'}))}).every(j=>j.field==='curr'));
// Missing history stays missing; known zero is a valid previous reading.
assert.equal(checkDailyMeterContext([{key:'x',field:'curr',value:'10'}],{} )[0].value,'10');
assert.equal(withDailyFormContext({},[{key:'x'}],{x:{prev:0}}).x.formPrevious,'0');
// The existing business engine computes difference/units/loss from prev/curr.
const f=DEFAULT_FEEDERS.find(f=>f.lines.some(l=>l.dir!=='reference')),line=f.lines.find(l=>l.dir!=='reference'),key=`${f.id}::${line.dir}`;
const calculated=computeDay({rows:{[key]:{prev:'100.125',curr:'101.375',mf:480}}},[f]).lines.find(l=>l.key===key);
assert.equal(calculated.prev,'100.125');assert.equal(calculated.diff,1.25);assert.equal(calculated.units,600);
console.log('PASS current-only Daily:22 OCR boxes instead of66, no prev/diff requested, form baseline guard (including zero/unknown), unchanged automatic difference/MF calculation.');

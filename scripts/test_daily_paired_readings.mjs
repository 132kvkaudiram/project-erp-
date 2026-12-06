import assert from 'node:assert/strict';
import {makeDailyGridJobs,dailyGridPages,readCloudDailyGrid} from '../src/lib/dailyGridOcr.js';
import {withDailyFormContext,checkDailyMeterContext} from '../src/lib/dailyOcrContext.js';
import {compactDailyGridPrompt} from '../src/lib/ocrCompactPrompts.js';
globalThis.document={createElement:()=>({width:0,height:0,toDataURL:()=> 'data:image/jpeg;base64,cGl4ZWxz',getContext:()=>({fillRect(){},drawImage(){},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){}})})};
const rows=Array.from({length:22},(_,i)=>({key:`meter${i}`,label:`Meter ${i}`,mf:2}));
const cal={w:200,h:660,xs:[0,100,200],ys:Array.from({length:23},(_,i)=>i*30),dailyReadBoth:true,dailyPreviousKeys:[],manualGrid:true,preserveCellEdges:true,canvas:{el:{}}};
const jobs=makeDailyGridJobs(cal,rows),pages=dailyGridPages(jobs);
assert.equal(jobs.length,44);assert.equal(pages.length,3);
for(const page of pages)for(const key of new Set(page.map(j=>j.key)))assert.deepEqual(page.filter(j=>j.key===key).map(j=>j.field),['prev','curr']);
assert(!jobs.some(j=>j.field==='diff'));
const existing=Object.fromEntries(rows.map(row=>[row.key,{prev:'100.125'}])),snapshot=JSON.stringify(existing);
const history=Object.fromEntries(rows.map(row=>[row.key,{previous:'99.125',dp:3,previousDate:'11-10-2026'}]));
const context=withDailyFormContext(history,rows,existing);
const prompt=compactDailyGridPrompt(pages[0],context);assert.match(prompt,/Read both/);assert.match(prompt,/dp=3/);assert(!prompt.includes('_diff'));
let calls=0;
const result=await readCloudDailyGrid(cal,rows,{provider:'groq',original:true,meterContext:context,request:async(_image,o)=>{
 calls++;const ids=[...new Set(o.prompt.match(/r\d+_(?:prev|curr)/g))];
 return o.extract({cells:ids.map(id=>[id,id==='r1_prev'?'90.125':id.endsWith('_prev')?'100.125':'101.375',.99])});
}});
assert.equal(calls,3);assert.equal(result.readings.length,44);assert.equal(JSON.stringify(existing),snapshot);
for(const field of ['prev','curr'])assert.equal(result.readings.find(r=>r.key==='meter0'&&r.field===field).status,'previous-form-mismatch');
assert.equal(result.readings.find(r=>r.key==='meter1'&&r.field==='curr').value,'101.375');
// Blank photographed previous remains blank, but known form baseline still
// rejects a present value lower than it. No previous is fabricated from history.
const blank=checkDailyMeterContext([{key:'x',field:'prev',value:''},{key:'x',field:'curr',value:'99.125'}],{x:{formPrevious:'100.125',dp:3}},{literal:true});
assert.equal(blank[0].value,'');assert.equal(blank[1].value,'');assert.equal(blank[1].status,'check-decimal-or-order');
console.log('PASS paired Daily:44 boxes /3 pages; both columns together, no Difference, saved Previous validation, blank/decimal guards and no saved-data mutation.');

import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {erpGridManifest,paginateCloudGridJobs,renderCloudGridPage,mergeCloudSamples,safeCloudSample,readCloudErpGrid} from '../src/lib/cloudGridOcr.js';
import {dailyGridPages,dailyPageWithContext,dailyMeterSample,readCloudDailyGrid} from '../src/lib/dailyGridOcr.js';
import {createOcrPageCache} from '../src/lib/ocrPageCache.js';
import {freeVisionBody} from '../src/lib/alternativeOcr.js';

// Record the real mosaic and request geometry without a browser or API call.
globalThis.document={createElement(){
 const canvas={width:0,height:0,draws:[],toDataURL:()=> 'data:image/jpeg;base64,dGlsZQ=='};
 const context={fillRect(){},drawImage(...args){canvas.draws.push(args)},fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},measureText:s=>({width:s.length*6}),getImageData:()=>({data:new Uint8ClampedArray(canvas.width*canvas.height*4).fill(255)}),putImageData(){}};
 canvas.getContext=()=>context;return canvas;
}};

const erpJobs=erpGridManifest([7,8,9,10,11,12,13,14],{phaseMode:'reference',temperatureAnchor:'oil'});
const erpPages=paginateCloudGridJobs(erpJobs,{focused:true});
assert(erpPages.every(page=>page.length<=12),'A focused ERP request must contain at most 12 source boxes');
assert.deepEqual(erpPages.flat().map(j=>j.id).sort(),erpJobs.map(j=>j.id).sort(),'Focused pagination must retain every pending ID exactly once');
const mosaicJobs=erpPages[0].map(j=>({...j,box:{width:240,height:145}}));
const mosaic=renderCloudGridPage(mosaicJobs,{focused:true,original:true});
assert(mosaic.width<=900,'Focused ERP evidence must fit at most three 300px columns');
assert.equal(mosaic.draws.length,mosaicJobs.length);
for(const [tile,x,y,...resize] of mosaic.draws){
 assert.equal(resize.length,0,'Focused OCR must not resample the prepared digit tile again');
 assert(Number.isInteger(x)&&Number.isInteger(y));
 assert(x>=0&&y>=0&&x+tile.width<=mosaic.width&&y+tile.height<=mosaic.height,'No digit tile may be clipped by the compact layout');
}

const dailyJobs=Array.from({length:11},(_,i)=>['prev','curr'].map((field,col)=>({id:`r${i+1}_${field}`,hour:i+1,key:`m${i}`,field,col}))).flat();
const dailyPages=dailyGridPages(dailyJobs,{focused:true});
assert(dailyPages.every(page=>new Set(page.map(j=>j.hour)).size<=4),'Focused Daily pages retain at most four meter pairs');
assert.deepEqual(dailyPages.flat().map(j=>j.id),dailyJobs.map(j=>j.id));
const partialDaily=dailyGridPages(dailyJobs.filter(j=>j.field==='curr'),{focused:true});
for(const page of partialDaily){
 const visible=dailyPageWithContext(page,dailyJobs);
 assert.equal(visible.length,page.length*2);
 assert(visible.filter(j=>j.field==='prev').every(j=>j.contextOnly),'Accepted Previous values remain visual context, not a second requested output');
}

const first={id:'h7_c14',raw:'72',confidence:.98,provider:'groq',model:'first-vision'};
const second={...first,raw:'22',provider:'openrouter',model:'dots-vision'};
const conflict=mergeCloudSamples(first,second);
assert.equal(conflict.raw,null);assert.equal(conflict.problem,'recheck-conflict');
assert.equal(conflict.previousRaw,'72');assert.equal(conflict.latestRaw,'22');
assert.equal(conflict.previousModel,'first-vision');assert.equal(conflict.latestModel,'dots-vision');
assert.equal(conflict.previousProvider,'groq');assert.equal(conflict.latestProvider,'openrouter');
for(const invalid of [
 {raw:null,confidence:0,problem:'missing-id'},
 {raw:null,confidence:0,problem:'invalid-format'},
 {raw:null,confidence:0},
 {raw:'',confidence:0},
]){
 const preserved=mergeCloudSamples(first,{...second,...invalid});
 for(const [key,value] of Object.entries(first))assert.equal(preserved[key],value,'A missing/invalid retry must not erase the literal observation or its provenance');
 assert.equal(safeCloudSample(preserved,'CUR_TF1').text,'','Retained old evidence must not silently refill a reading the user asked to recheck');
 assert.equal(safeCloudSample(preserved,'CUR_TF1').problem,'recheck-unread');
 assert.equal(dailyMeterSample(preserved).value,'');assert.equal(dailyMeterSample(preserved).status,'recheck-unread');
 const held=mergeCloudSamples(conflict,{...second,...invalid});
 assert.equal(held.problem,'recheck-conflict');assert.equal(held.raw,null);
 assert.equal(held.previousRaw,'72');assert.equal(held.latestRaw,'22');
 assert.equal(held.previousModel,'first-vision');assert.equal(held.latestModel,'dots-vision');
 assert.equal(held.previousProvider,'groq');assert.equal(held.latestProvider,'openrouter');
}
assert.equal(mergeCloudSamples(conflict,second).problem,'recheck-conflict','Repeated model output is not independent evidence resolving 72 vs 22');
const third=mergeCloudSamples(conflict,{...first,model:'third-vision'});
assert.equal(third.previousRaw,'72');assert.equal(third.latestRaw,'22','A third read matching the first must retain the original conflicting second observation');
assert.equal(third.previousModel,'first-vision');assert.equal(third.latestModel,'dots-vision');
assert.equal(third.retryRaw,'72');assert.equal(third.retryModel,'third-vision');assert.equal(third.retryProvider,'groq');
assert.equal(third.problem,'recheck-conflict');assert.equal(third.raw,null);

const cache=createOcrPageCache({crypto:webcrypto});
const policy={provider:'openrouter',prompt:'literal box IDs',preferredModel:'dots-studio/dots-3-note-preview:free',reasoningEffort:'none',maxTokens:4096};
const ordinaryKey=await cache.key('same source pixels',policy);
for(const change of [{preferredModel:'google/gemma-4-31b-it:free'},{reasoningEffort:'low'},{maxTokens:3072}]){
 assert.notEqual(await cache.key('same source pixels',{...policy,...change}),ordinaryKey,'A different model/reasoning/output budget must not reuse the earlier OCR response');
}
assert.equal(await cache.key('same source pixels',{...policy}),ordinaryKey);
const normalBody=freeVisionBody('test-image','Read the visible digits',3072);
const focusedBody=freeVisionBody('test-image','Read the visible digits',3072,policy.preferredModel,'low');
assert.equal(normalBody.reasoning.effort,'none');assert.equal(focusedBody.reasoning.effort,'low');
assert.deepEqual(focusedBody.provider.max_price,{prompt:0,completion:0},'A focused reread must remain restricted to zero-priced routes');
assert.equal(focusedBody.max_tokens,3072);
assert.equal(freeVisionBody('test-image','Read the visible digits',3072,policy.preferredModel,'high').reasoning.effort,'none','An unsupported reasoning setting must not enable an unbounded expensive mode');

const erpCal={w:640,h:280,xs:Array.from({length:65},(_,i)=>i*10),ys:Array.from({length:29},(_,i)=>i*10),manualGrid:true,canvas:{el:{}}};
const idsAndKeys=o=>[...o.prompt.matchAll(/(h\d+_c\d+)=([A-Z0-9_]+)/g)];
const valueFor=key=>key==='V132'?'135':key.startsWith('V33')?'33':key==='OIL_TF1'?'50':key==='WIND_TF1'?'47':key==='OIL_TF2'?'52':key==='WIND_TF2'?'48':key==='CUR_TF1'?'72':key==='CUR_TF2'?'36':key==='LOAD_TF1'?'12.0':key==='LOAD_TF2'?'6.0':key==='MVA_TF1'?'14.8':key==='MVA_TF2'?'7.4':key==='CUR_GOEL'?'20':key==='DCV'?'60':'40';
const erpOptions={provider:'groq',original:true,phaseMode:'all',temperatureAnchor:'both'};
const original=await readCloudErpGrid(erpCal,[7],{...erpOptions,request:async(_image,o)=>{
 assert.equal(o.reasoningEffort,'none');
 return {...o.extract({cells:idsAndKeys(o).map(m=>[m[1],valueFor(m[2]),.99])}),__source:'groq',__model:'first-vision'};
}});
assert(original.readings.every(r=>r.value!==''),'Fixture must first yield a complete, consistent station hour');
// Y is the middle physical column. A weak or blank Y must schedule all three
// together, exactly once, for that equipment and hour. Agreed phases stay observed.
const phaseCols={CUR_GOLA:5,V132:8,CUR_TF1:14,CUR_TF2:23,CUR_GOEL:32,CUR_TEHSIL:38,CUR_BASGAON:41,CUR_UNVAL:44,CUR_GAJPUR:47,CUR_TFI:53,CUR_TFII:56,CUR_CAP:62};
for(const [key,col] of Object.entries(phaseCols)){
 const requests=[];
 const tested=await readCloudErpGrid(erpCal,[7],{...erpOptions,phaseMode:'reference',request:async(_image,o)=>{
  const items=idsAndKeys(o);
  requests.push(items.map(m=>m[1]));
  return o.extract({cells:items.map(m=>[m[1],requests.length===1&&m[2]===key?null:valueFor(m[2]),.99])});
 }});
 const ids=[col-1,col,col+1].map(n=>'h7_c'+n);
 assert.deepEqual(requests[0].filter(id=>ids.includes(id)),[ids[1]]);
 assert.deepEqual(requests.slice(1).map(group=>group.slice().sort()),[ids.sort()],key);
 const observed=tested.readings.find(r=>r.key===key);
 assert.equal(observed.anchorCol,col,'Equally clear physical phases retain the Y reference');
 assert.equal(Object.keys(observed.phaseValues).length,3);
 assert.equal(observed.estimatedCols?.length||0,0);
}
const powerRequests=[];
const interrupted={...original,readings:original.readings.map(r=>r.key==='CUR_CAP'?{...r,value:'',status:'unread'}:r),
 samples:Object.fromEntries(Object.entries(original.samples).filter(([id])=>!['h7_c61','h7_c62','h7_c63'].includes(id)))};
const resumedPages=[];
await readCloudErpGrid(erpCal,[7],{...erpOptions,phaseMode:'reference',previous:interrupted,request:async(_image,o)=>{
 const cells=idsAndKeys(o);resumedPages.push(cells.map(m=>m[1]));
 return o.extract({cells:cells.map(m=>[m[1],resumedPages.length===1?null:valueFor(m[2]),.99])});
}});
assert.deepEqual(resumedPages,[['h7_c62'],['h7_c61','h7_c62','h7_c63']]);
await readCloudErpGrid(erpCal,[7],{...erpOptions,phaseMode:'reference',request:async(_image,o)=>{
 const cells=idsAndKeys(o);
 powerRequests.push(cells.map(m=>m[1]));
 return o.extract({cells:cells.map(m=>[m[1],m[2]==='MVA_TF1'?'148':valueFor(m[2]),.99])});
}});
assert(powerRequests.slice(1).some(page=>['h7_c13','h7_c14','h7_c15'].every(id=>page.includes(id))));
const previous={...original,readings:original.readings.map(r=>r.key==='CUR_TF1'?{...r,value:'',status:'weak'}:r.key==='LOAD_TF1'?{...r,value:'12.1',status:'edited',reason:'Manually checked against photo'}:r)};
const accepted=previous.readings.filter(r=>r.value!=='');
const retryIds=[];
const revised=await readCloudErpGrid(erpCal,[7],{...erpOptions,provider:'openrouter',previous,request:async(_image,o)=>{
 assert(o.bypassCache);assert.equal(o.reasoningEffort,'low');
 const cells=idsAndKeys(o);assert(cells.length<=12);retryIds.push(...cells.map(m=>m[1]));
 return {...o.extract({cells:cells.map(m=>[m[1],'22',.99])}),__source:'openrouter',__model:'dots-vision'};
}});
assert.equal(revised.provider,'openrouter');assert(retryIds.length>0);
assert(retryIds.every(id=>erpGridManifest([7]).find(j=>j.id===id)?.key==='CUR_TF1'),'Changing provider must read only the held field');
for(const old of accepted)assert.deepEqual(revised.readings.find(r=>r.key===old.key&&r.hour===old.hour),old,'Accepted and manual readings must survive a provider change unchanged');
assert.equal(revised.readings.find(r=>r.key==='CUR_TF1').value,'');
for(const id of retryIds){assert.equal(revised.samples[id].problem,'recheck-conflict');assert.equal(revised.samples[id].previousRaw,'72');assert.equal(revised.samples[id].latestRaw,'22');}
const unanswered=await readCloudErpGrid(erpCal,[7],{...erpOptions,provider:'openrouter',previous,request:async(_image,o)=>({
 ...o.extract({cells:idsAndKeys(o).map(m=>[m[1],null,0])}),__source:'openrouter',__model:'blank-vision',
})});
const stillHeld=unanswered.readings.find(r=>r.key==='CUR_TF1');
assert.equal(stillHeld.value,'');assert.equal(stillHeld.status,'current-phase-review');assert(stillHeld.evidence.every(e=>e.problem==='recheck-unread'));
for(const old of accepted)assert.deepEqual(unanswered.readings.find(r=>r.key===old.key&&r.hour===old.hour),old);
for(const id of retryIds){assert.equal(unanswered.samples[id].raw,'72');assert.equal(unanswered.samples[id].model,'first-vision');}

// A complete HTTP response may omit cells. Automatic recovery is also focused,
// bounded, and uses low reasoning while the first pass keeps its normal budget.
const dailyRows=Array.from({length:10},(_,i)=>({key:`meter${i}`,label:`Meter ${i}`,mf:1}));
const dailyCal={w:200,h:300,xs:[0,100,200],ys:Array.from({length:11},(_,i)=>i*30),dailyReadBoth:true,manualGrid:true,preserveCellEdges:true,canvas:{el:{}}};
let normalCalls=0,recoveryCalls=0;
const daily=await readCloudDailyGrid(dailyCal,dailyRows,{provider:'openrouter',original:true,request:async(_image,o)=>{
 const ids=[...new Set(o.prompt.match(/r\d+_(?:curr|prev)/g))];
 if(o.bypassCache){
  recoveryCalls++;assert.equal(o.reasoningEffort,'low');
  assert(new Set(ids.map(id=>id.split('_')[0])).size<=4,'Automatic Daily recovery must remain within four paired rows including context');
 }else{normalCalls++;assert.equal(o.reasoningEffort,'none');}
 const answerIds=o.bypassCache?ids:ids.slice(0,1);
 return {...o.extract({cells:answerIds.map(id=>[id,id.endsWith('_prev')?'100.125':'101.375',.99])}),__source:'openrouter',__model:'dots-vision'};
}});
assert.equal(normalCalls,2);assert(recoveryCalls>0&&recoveryCalls<=2);
assert(daily.coverage.recoveredBoxes>0);assert(daily.coverage.automaticRecoveryRemainingBoxes>0,'Two bounded recovery pages must not silently claim all omitted readings are complete');

const oneRow=dailyRows.slice(0,1),oneCal={...dailyCal,h:30,ys:[0,30]};
const dailyComplete=await readCloudDailyGrid(oneCal,oneRow,{provider:'groq',original:true,request:async(_image,o)=>o.extract({cells:[['r1_prev','100.125',.99],['r1_curr','101.375',.99]]})});
const dailyHeld={...dailyComplete,readings:dailyComplete.readings.map(r=>r.field==='curr'?{...r,value:'',status:'weak'}:r)};
const dailyUnanswered=await readCloudDailyGrid(oneCal,oneRow,{provider:'openrouter',original:true,previous:dailyHeld,request:async(_image,o)=>o.extract({cells:[['r1_curr',null,0]]})});
assert.equal(dailyUnanswered.readings.find(r=>r.field==='curr').value,'');
assert.equal(dailyUnanswered.readings.find(r=>r.field==='curr').status,'recheck-unread');
assert.deepEqual(dailyUnanswered.readings.find(r=>r.field==='prev'),dailyHeld.readings.find(r=>r.field==='prev'));
assert.equal(dailyUnanswered.samples.r1_curr.raw,'101.375','Daily retains original evidence without silently accepting it after a blank retry');

console.log('PASS focused ERP/Daily page bounds, native-size digit tiles, cross-provider/manual preservation, 72/22 conflict evidence, null retry safety, cache policy separation and bounded focused recovery.');

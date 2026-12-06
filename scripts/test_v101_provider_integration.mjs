import assert from 'node:assert/strict';
const memory=new Map();globalThis.localStorage={getItem:k=>memory.get(k)||null,setItem:(k,v)=>memory.set(k,String(v)),removeItem:k=>memory.delete(k)};
const {getOcrProvider,setOcrProvider,detectImageMime,ocrLogSheet}=await import('../src/lib/ocr.js');
const {ocrErpLogSheet}=await import('../src/lib/erpOcr.js');
const {parseLogsheetRemarks}=await import('../src/lib/remarksParser.js');
const {cloudVision}=await import('../src/lib/cloudVision.js');
const {parseCloudGridAnswer}=await import('../src/lib/cloudGridOcr.js');
const {createProviderSession,providerFallbackOrder}=await import('../src/lib/ocrProviderPolicy.js');
const calls=[];let reply={};
globalThis.fetch=async(url,opts)=>{calls.push({url,body:JSON.parse(opts.body)});return new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:JSON.stringify(reply)}}]}),{status:200})};
assert.equal(detectImageMime('iVBORw0KGgoAAA'),'image/png');
for(const provider of ['euron','coarena']){
 memory.set(`${provider}_api_key`,'test-placeholder');setOcrProvider(provider);assert.equal(getOcrProvider(),provider);
 reply={cells:[{id:'h9_c4',raw:'72',confidence:.99}]};
 const grid=await cloudVision('iVBORw0KGgoAAA',{provider,prompt:'read',extract:r=>parseCloudGridAnswer(r,[{id:'h9_c4'}])});assert.equal(grid.cells[0].raw,'72');assert.equal(grid.__source,provider);
 reply={'f_132_gola::import':{prev:1,curr:2}};await ocrLogSheet('iVBORw0KGgoAAA',[],{},{});
 reply={grid:{13:{CUR_GOLA:79}},SHEET_DATE:'2026-10-12'};const erp=await ocrErpLogSheet('iVBORw0KGgoAAA',{hours:[13]});assert.equal(erp.grid[13].P04.v,'79');assert.equal(erp.grid[13].P04.referencePhase,'Y');assert(erp.grid[13].P01.estimated);
 reply={events:[],timeRows:[]};const remarks=await parseLogsheetRemarks('iVBORw0KGgoAAA');assert.equal(remarks.__error,null);
 assert(calls.slice(-4).every(c=>c.url.startsWith(provider==='euron'?'https://api.euron.one/':'https://coarena.ai/')));
}
let attempts=[];const session=createProviderSession({hedgeMs:0,readers:{gemini:async()=>{attempts.push('gemini');throw Object.assign(Error('quota'),{availability:'quota'})},euron:async img=>{attempts.push('euron');return {cells:[{raw:img}]}}}});
assert.equal((await session('pending-only',{provider:'gemini'})).cells[0].raw,'pending-only');await session('next-page',{provider:'gemini'});assert.deepEqual(attempts,['gemini','euron','euron']);
assert.deepEqual(providerFallbackOrder('coarena'),['coarena','euron','groq','gemini','openrouter','tokenharbor']);
const timeout=createProviderSession({hedgeMs:0,readers:{coarena:async()=>{throw Object.assign(Error('deadline exceeded'),{name:'TimeoutError'})}}});await assert.rejects(timeout('image',{provider:'coarena'}));assert.equal(timeout.status()[0].cause,'timeout');
console.log('PASS new readers in active grid, Daily, legacy ERP and Supply paths; selected route, PNG, cooldown, pending-only fallback and distinct timeout status.');

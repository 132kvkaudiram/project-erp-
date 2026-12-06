import assert from 'node:assert/strict';
import {COMPATIBLE_VISION_CONFIG,compatibleVisionBody,parseCompatibleVisionResponse,createCompatibleVision,getCompatibleVisionKey} from '../src/lib/compatibleVisionOcr.js';
import {providerFailure} from '../src/lib/ocrProviderPolicy.js';
const extract=x=>x?.cells?.length?x:null;
const answer={cells:[{id:'h9_c1',raw:'72',confidence:.97},{id:'h9_c2',raw:'8',confidence:.95}]};
const reply=model=>({model,choices:[{finish_reason:'stop',message:{content:JSON.stringify(answer)}}]});
const key='test-exact-secret';
for(const [provider,config] of Object.entries(COMPATIBLE_VISION_CONFIG)){
 const body=compatibleVisionBody(provider,'iVBORw0KGgo','Read exact labelled boxes',250);
 assert.equal(body.model,config.model);assert.equal(body.stream,false);
 if(provider==='coarena'){assert.equal(body.max_tokens,8192);assert.equal(body.reasoning_effort,'none')}
 else {assert.equal(body.max_tokens,250);assert(!('reasoning_effort' in body))}
 assert.equal(body.messages[0].content[1].image_url.url,'data:image/png;base64,iVBORw0KGgo');
 assert(!('temperature' in body));
 assert.equal(compatibleVisionBody(provider,'/9j/','read',Infinity).max_tokens,provider==='coarena'?8192:4096);
 assert.equal(compatibleVisionBody(provider,'/9j/','read',99999).max_tokens,8192);
 assert.equal(parseCompatibleVisionResponse(provider,reply(config.model),extract).__source,provider);
 const blockReply=reply(config.model);blockReply.choices[0].message.content=[{type:'text',text:JSON.stringify(answer)}];
 assert.deepEqual(parseCompatibleVisionResponse(provider,blockReply,extract).cells,answer.cells);
 for(const finish_reason of ['length','content_filter',null,undefined])assert.throws(()=>parseCompatibleVisionResponse(provider,{choices:[{finish_reason,message:{content:JSON.stringify(answer)}}]},extract),e=>providerFailure(e)==='busy');
 for(const content of ['broken JSON quota 429','{}','',null])assert.throws(()=>parseCompatibleVisionResponse(provider,{choices:[{finish_reason:'stop',message:{content}}]},extract),e=>providerFailure(e)===null);
 let now=1000,calls=[];
 const reader=createCompatibleVision(provider,{getKey:async()=>{now+=7;return key},now:()=>now,post:async(url,headers,payload,budget,signal)=>{calls.push({url,headers,payload,budget,signal});return {ok:true,json:async()=>reply(config.model)}}});
 const result=await reader('iVBORw0KGgo',{prompt:'read',extract,timeoutMs:1200});
 assert.equal(result.cells[0].raw,'72');assert.equal(result.__model,`${config.label} · ${config.model}`);
 assert.equal(calls.length,1);assert.equal(calls[0].url,config.endpoint);assert.equal(calls[0].payload.model,config.model);
 assert.equal(calls[0].headers.Authorization,`Bearer ${key}`);assert.equal(calls[0].budget,1193);
 for(const [status,kind] of [[429,'quota'],[401,'auth'],[402,'auth'],[403,'auth'],[404,'model'],[500,'busy'],[503,'busy'],[400,null]]){
  let count=0;
  const failing=createCompatibleVision(provider,{getKey:async()=>key,now:()=>1000,post:async()=>{count++;return {ok:false,status,headers:{'retry-after':'20'},text:async()=>JSON.stringify({error:{message:`bad ${key} coa_other-secret euri-other-secret`}})}}});
  await assert.rejects(failing('iVBORw0KGgo',{prompt:'read',extract}),error=>{
   assert.equal(providerFailure(error),kind);assert(!error.message.includes(key));assert(!error.message.includes('coa_'));assert(!error.message.includes('euri-'));
   assert.equal(error.retryAt,21000);assert.equal(error.resetKnown,true);return true;
  });assert.equal(count,1,'Never change model or retry internally after provider failure');
 }
 if(provider==='euron'){
  const daily=createCompatibleVision(provider,{getKey:async()=>key,now:()=>Date.UTC(2026,10,19,9),post:async()=>({ok:false,status:403,headers:{},text:async()=>JSON.stringify({error:{message:'Your daily token allowance is used up; allowance refills at 00:00 UTC'}})})});
  await assert.rejects(daily('iVBORw0KGgo',{prompt:'read',extract}),error=>providerFailure(error)==='quota'&&error.resetKnown&&error.retryAt===Date.UTC(2026,10,20));
 }
 let callsAfterAbort=0;const pre=new AbortController();pre.abort();
 const stopped=createCompatibleVision(provider,{getKey:async()=>{callsAfterAbort++;return key},post:async()=>{callsAfterAbort++}});
 await assert.rejects(stopped('iVBORw0KGgo',{signal:pre.signal}),e=>e.name==='AbortError'&&providerFailure(e)===null);assert.equal(callsAfterAbort,0);
 const active=new AbortController();let postSignal;
 const pending=createCompatibleVision(provider,{getKey:async()=>key,post:async(_url,_headers,_body,_budget,signal)=>{postSignal=signal;return new Promise(()=>{})}});
 const cancellation=pending('iVBORw0KGgo',{prompt:'read',extract,signal:active.signal});
 setTimeout(()=>active.abort(),10);await assert.rejects(cancellation,e=>e.name==='AbortError');assert.equal(postSignal.aborted,true);
 const begin=Date.now();await assert.rejects(pending('iVBORw0KGgo',{prompt:'read',extract,timeoutMs:20}),e=>e.name==='TimeoutError'&&providerFailure(e)==='busy');assert(Date.now()-begin<1000,'Adapter bounds even a stalled transport');
 const slowKey=createCompatibleVision(provider,{getKey:async()=>new Promise(()=>{}),post:async()=>{throw Error('must not post')}});
 await assert.rejects(slowKey('iVBORw0KGgo',{timeoutMs:10}),e=>e.name==='TimeoutError');
 const transportError=createCompatibleVision(provider,{getKey:async()=>key,post:async()=>{throw Object.assign(Error(`timeout ${key} coa_leaked euri-leaked`),{name:'TimeoutError'})}});
 await assert.rejects(transportError('iVBORw0KGgo',{prompt:'read',extract}),e=>providerFailure(e)==='busy'&&!e.message.includes(key)&&!e.message.includes('coa_')&&!e.message.includes('euri-'));
 const noKey=createCompatibleVision(provider,{getKey:async()=>'',post:async()=>{throw Error('must not post')}});
 await assert.rejects(noKey('iVBORw0KGgo'),e=>providerFailure(e)==='auth');
 const invalidEnvelope=createCompatibleVision(provider,{getKey:async()=>key,post:async()=>({ok:true,json:async()=>{throw new SyntaxError('Unexpected quota429 in server body')}})});
 await assert.rejects(invalidEnvelope('iVBORw0KGgo',{prompt:'read',extract}),e=>providerFailure(e)===null);
 console.log(`PASS ${provider}: exact model/image payload, strict complete JSON, bounded call/cancellation, error classification, reset hints and credential redaction`);
}
assert.throws(()=>compatibleVisionBody('unconfigured','/9j/','read'),/Unsupported/);
globalThis.__KAURIRAM_OCR_KEYS__={coarena:'bundled-test-coarena',euron:'bundled-test-euron'};
globalThis.localStorage={getItem:name=>name==='coarena_api_key'?'private-test-coarena':null};
assert.equal(await getCompatibleVisionKey('coarena'),'private-test-coarena');assert.equal(await getCompatibleVisionKey('euron'),'bundled-test-euron');
delete globalThis.__KAURIRAM_OCR_KEYS__;delete globalThis.localStorage;
console.log('PASS key priority and unsupported provider rejection; all tests use fake credentials and no network.');

import assert from 'node:assert/strict';
import {tokenHarborVisionBody,parseTokenHarborResponse,TOKENHARBOR_MODEL,TOKENHARBOR_MODELS,createTokenHarborVision} from '../src/lib/tokenHarborOcr.js';
import {createProviderSession,quotaRetryInfo} from '../src/lib/ocrProviderPolicy.js';
import {normalizeOcrProvider} from '../src/lib/ocrProviderSelection.js';
const body=tokenHarborVisionBody('/9j/','Read exact boxes',99999);assert.equal(body.model,'deepseek-v4.1-flash:free');assert.equal(body.max_tokens,8192);assert.equal(body.messages[0].content[1].image_url.url,'data:image/jpeg;base64,/9j/');assert.equal(body.thinking.type,'disabled');assert.equal(body.stream,false);assert.equal(normalizeOcrProvider('tokenharbor'),'tokenharbor');
const parse=x=>x?.cells?.length?x:null;
const reply=parseTokenHarborResponse({model:TOKENHARBOR_MODEL,choices:[{finish_reason:'stop',message:{content:'{"cells":[{"id":"a","raw":"72"}]}'}}]},parse);assert.equal(reply.cells[0].raw,'72');assert.equal(reply.__source,'tokenharbor');
assert.throws(()=>parseTokenHarborResponse({choices:[{finish_reason:'length',message:{content:'{}'}}]},parse),e=>e.availability==='busy');
assert.throws(()=>parseTokenHarborResponse({choices:[{finish_reason:'stop',message:{content:'{}'}}]},parse),/उपयोगी/);
let now=1000,calls=[];const session=createProviderSession({now:()=>now,readers:{tokenharbor:async img=>{calls.push(['tokenharbor',img]);throw Object.assign(Error('429 free'),{availability:'quota',retryAt:500000,resetKnown:true})},groq:async img=>{calls.push(['groq',img]);return {cells:[{id:'a',raw:'8'}]}}}});
const r=await session('pending-page',{provider:'tokenharbor'});assert.equal(r.__source,'groq');assert.deepEqual(calls,[['tokenharbor','pending-page'],['groq','pending-page']]);await session('page-2',{provider:'tokenharbor'});assert.equal(calls.at(-1)[0],'groq');assert.equal(calls.filter(c=>c[0]==='tokenharbor').length,1);
assert.equal(quotaRetryInfo({'retry-after':'60'},{},'tokenharbor',1000).retryAt,61000);
console.log('PASS TokenHarbor free-only vision payload, strict final JSON, unfinished response fallback, quota hint/cooldown and same-pending-page backup; no paid model.');
assert.deepEqual(TOKENHARBOR_MODELS,['deepseek-v4.1-flash:free','mimo-v2.6-flash:free']);
assert.throws(()=>tokenHarborVisionBody('/9j/','read',1000,'mimo-v2.6-flash'),/free/);
let modelNow=1000,modelCalls=[];
const success=model=>({ok:true,json:async()=>({model,choices:[{finish_reason:'stop',message:{content:'{"cells":[{"id":"a","raw":"72"}]}'}}]})});
const modelReader=createTokenHarborVision({getKey:async()=> 'test-only',now:()=>modelNow,post:async(url,headers,body,budget)=>{modelCalls.push({model:body.model,image:body.messages[0].content[1].image_url.url,budget});if(body.model===TOKENHARBOR_MODEL)return {ok:false,status:503,text:async()=>'{"error":{"message":"model busy"}}'};return success(body.model)}});
const switched=await modelReader('/9j/',{prompt:'read',extract:parse,timeoutMs:45000});assert.match(switched.__model,/mimo-v2.6-flash:free/);assert.equal(switched.cells[0].raw,'72');assert.deepEqual(modelCalls.map(c=>c.model),TOKENHARBOR_MODELS);assert.equal(modelCalls[0].budget,30000);assert.equal(modelCalls[0].image,modelCalls[1].image);
await modelReader('/9j/',{prompt:'next page',extract:parse});assert.equal(modelCalls.filter(c=>c.model===TOKENHARBOR_MODEL).length,1,'Cooldown skips busy model on later pages');modelNow+=30001;await modelReader('/9j/',{prompt:'later',extract:parse});assert.equal(modelCalls.filter(c=>c.model===TOKENHARBOR_MODEL).length,2);
for(const status of [401,402,403,429]){let n=0;const reader=createTokenHarborVision({getKey:async()=> 'test-only',post:async()=>{n++;return {ok:false,status,headers:{'retry-after':'60'},text:async()=>JSON.stringify({error:{message:status===429?'account RPM exceeded':'key denied'}})}}});await assert.rejects(reader('/9j/',{prompt:'read',extract:parse}));assert.equal(n,1,'Shared account/auth failures must not hit a second model');}
const ctrl=new AbortController();ctrl.abort();let abortedCalls=0;const stopped=createTokenHarborVision({getKey:async()=> 'test-only',post:async()=>{abortedCalls++}});await assert.rejects(stopped('/9j/',{signal:ctrl.signal}),e=>e.name==='AbortError');assert.equal(abortedCalls,0);
console.log('PASS DeepSeek→MiMo same-image fallback, free-only allowlist, model cooldown/reset, reserved response budget, account-limit/auth stop and cancellation.');
for(const failure of ['model-quota','timeout']){
 let elapsed=0;const seen=[];
 const reader=createTokenHarborVision({getKey:async()=> 'test-only',now:()=>elapsed,post:async(url,headers,body,budget)=>{
  seen.push({model:body.model,budget});
  if(body.model!==TOKENHARBOR_MODEL)return success(body.model);
  if(failure==='timeout'){elapsed+=budget;throw Object.assign(Error('request timed out'),{name:'TimeoutError'})}
  return {ok:false,status:429,headers:{},text:async()=>'{"error":{"message":"DeepSeek model capacity exceeded"}}'};
 }});
 const result=await reader('/9j/',{prompt:'read',extract:parse,timeoutMs:45000});
 assert.match(result.__model,/mimo-v2.6-flash/);assert.deepEqual(seen.map(c=>c.model),TOKENHARBOR_MODELS);
 if(failure==='timeout')assert.equal(seen[1].budget,15000,'MiMo keeps time within original deadline');
}
console.log('PASS model-specific 429 and expired DeepSeek request continue with MiMo within original deadline.');

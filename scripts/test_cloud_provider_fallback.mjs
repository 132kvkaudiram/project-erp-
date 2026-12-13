import assert from 'node:assert/strict';
import {CLOUD_OCR_PROVIDERS,createProviderSession,providerFailure,classifyOpenRouterError,quotaRetryInfo} from '../src/lib/ocrProviderPolicy.js';
import {groqVisionBody} from '../src/lib/alternativeOcr.js';
const t=Date.UTC(2026,9,14,12);
assert.equal(quotaRetryInfo({'Retry-After':'30'},{},'groq',t).retryAt,t+30000);
assert.equal(quotaRetryInfo({'x-ratelimit-remaining-tokens':'0','x-ratelimit-reset-tokens':'2m3.5s'},{},'groq',t).retryAt,t+123500);
assert.equal(quotaRetryInfo({}, {message:'Rate limit exceeded: free-models-per-day'},'openrouter',t).retryAt,Date.UTC(2026,9,15));
assert.deepEqual(quotaRetryInfo({}, {message:'busy'},'groq',t),{});
assert(classifyOpenRouterError(429,{metadata:{provider_name:'upstream'}}).providerLimited);
assert(!classifyOpenRouterError(429,{metadata:{provider_name:'upstream'}}).terminal);
assert(classifyOpenRouterError(429,{message:'free-models-per-day'}).terminal);
assert.equal(providerFailure(new DOMException('Cancel','AbortError')),null);
assert.equal(providerFailure(Error('JSON invalid')),null);
assert.equal(providerFailure(Error('503 server busy — quota नहीं खत्म')), 'busy');
let now=t, exhausted=true, calls=[], memory=new Map();
const storage={getItem:key=>memory.get(key),setItem:(key,value)=>memory.set(key,value)};
const readers={
  openrouter:async(image)=>{calls.push(['openrouter',image]);if(exhausted)throw Object.assign(Error('HTTP 429 daily limit'),{retryAt:t+86400000,resetKnown:true});return {cells:[{id:'a',raw:'12'}]}},
  groq:async(image)=>{calls.push(['groq',image]);return {cells:[{id:'a',raw:'12'}],__model:'Groq test'}},
  gemini:async()=>{throw Error('Unexpected extra request')},
};
let session=createProviderSession({readers,storage,now:()=>now});
let r=await session('page1',{provider:'openrouter'});assert.equal(r.__source,'groq');assert(r.__fallback);
r=await session('page2',{provider:'openrouter'});assert.deepEqual(calls.map(c=>c[0]),['openrouter','groq','groq']);
assert.deepEqual(calls.map(c=>c[1]),['page1','page1','page2']); // completed page never rescanned
session=createProviderSession({readers,storage,now:()=>now});
await session('page3',{provider:'openrouter'});assert.equal(calls.at(-1)[0],'groq');
now+=86400001;exhausted=false;
r=await session('next day',{provider:'openrouter'});assert.equal(r.__source,'openrouter');assert(!r.__fallback);assert.equal(session.status().length,0);
let extra=0;
const bad=createProviderSession({readers:{groq:async()=>{throw Error('Invalid OCR JSON')},openrouter:async()=>{extra++}},available:p=>p!=='gemini'});
// v1.3.95: an unusable answer gets ONE other provider, then the original error.
await assert.rejects(bad('photo',{provider:'groq'}),/Invalid OCR JSON/);assert.equal(extra,1);
const abort=new AbortController();abort.abort();await assert.rejects(session('photo',{provider:'groq',signal:abort.signal}),{name:'AbortError'});
const body=groqVisionBody('/9j/', 'Read exact boxes',16384);assert.equal(body.model,'qwen/qwen3.8-27b');assert.equal(body.max_completion_tokens,4096);assert.equal(body.reasoning_effort,'none');assert.equal(body.response_format.type,'json_object');
assert.equal(body.messages[0].content[1].image_url.url,'data:image/jpeg;base64,/9j/');
let shortNow=t,shortCalls=0,waited=0;
const short=createProviderSession({now:()=>shortNow,available:p=>p==='groq',wait:async ms=>{shortNow+=ms;waited+=ms},readers:{groq:async()=>{if(++shortCalls===1)throw Object.assign(Error('429 OTPM'),{retryAt:shortNow+11100,resetKnown:true});return {cells:[{raw:'42'}]}}}});
assert.equal((await short('same page',{provider:'groq',timeoutMs:65000})).__source,'groq');assert.equal(shortCalls,2);assert.equal(waited,11400);
let longNow=t,longCalls=0,retryBudget=0;
const minute=createProviderSession({now:()=>longNow,available:p=>p==='groq',wait:async ms=>{longNow+=ms},readers:{groq:async(_,o)=>{if(++longCalls===1)throw Object.assign(Error('429 OTPM'),{retryAt:longNow+47700,resetKnown:true});retryBudget=o.timeoutMs;return {cells:[{raw:'42'}]}}}});
await minute('last of three pages',{provider:'groq',timeoutMs:65000});assert.equal(longCalls,2);assert.equal(retryBudget,17000);
// User selects Groq first. If its quota ends mid-scan, the SAME pending page
// goes to Gemini immediately, then OpenRouter if Gemini also runs out.
const handovers=[],changes=[];let unnecessaryWait=0;
const automatic=createProviderSession({now:()=>t,wait:async()=>{unnecessaryWait++},readers:{
 groq:async image=>{handovers.push(['groq',image]);if(image!=='page1')throw Object.assign(Error('429 minute quota'),{retryAt:t+20000,resetKnown:true});return {cells:[{raw:'100'}]};},
 gemini:async image=>{handovers.push(['gemini',image]);if(image==='page3')throw Object.assign(Error('429 daily quota'),{retryAt:t+86400000,resetKnown:true});return {cells:[{raw:'200'}]};},
 openrouter:async image=>{handovers.push(['openrouter',image]);return {cells:[{raw:'300'}]};}
}});
const preserved=[];for(const page of ['page1','page2','page3','page4'])preserved.push(await automatic(page,{provider:'groq',onProviderChange:p=>changes.push(p)}));
assert.deepEqual(preserved.map(r=>r.__source),['groq','gemini','openrouter','openrouter']);
assert.deepEqual(handovers,[['groq','page1'],['groq','page2'],['gemini','page2'],['gemini','page3'],['openrouter','page3'],['openrouter','page4']]);
assert.equal(unnecessaryWait,0);assert.equal(handovers.filter(([,page])=>page==='page1').length,1);
assert.equal(preserved[0].cells[0].raw,'100');assert(changes.includes('gemini')&&changes.includes('openrouter'));
let recoverNow=t,recoverCalls=0,recoverWait=0;const recoverOrder=[];
const recover=createProviderSession({now:()=>recoverNow,wait:async ms=>{recoverNow+=ms;recoverWait+=ms;},readers:{
 groq:async()=>{recoverOrder.push('groq');if(++recoverCalls===1)throw Object.assign(Error('429 minute'),{retryAt:t+20000,resetKnown:true});return {cells:[{raw:'42'}]};},
 gemini:async()=>{recoverOrder.push('gemini');throw Error('401 invalid key');},
 openrouter:async()=>{recoverOrder.push('openrouter');throw Object.assign(Error('429 daily quota'),{retryAt:t+86400000,resetKnown:true});}
}});
assert.equal((await recover('same pending page',{provider:'groq',timeoutMs:65000})).__source,'groq');
assert.deepEqual(recoverOrder,['groq','gemini','openrouter','groq']);assert.equal(recoverWait,20300);
console.log('PASS: same-page failover, preserved pages, daily reset with same provider, persisted wait, cancellation, invalid-JSON stop, upstream vs account limits, native retry headers and Groq body.');
console.log('PASS automatic quota handover: selected Groq → Gemini → OpenRouter, no wait with healthy backup, completed pages kept.');
// Both backups stall: the page must still retain enough time for the original
// provider's short-reset recovery, not finish with a known-recovered quota.
let stallNow=t,stallCalls=0,finalBudget=0;const stallOrder=[];
const stalled=createProviderSession({now:()=>stallNow,wait:async ms=>{stallNow+=ms},readers:{
 groq:async(_,o)=>{stallOrder.push('groq');if(++stallCalls===1)throw Object.assign(Error('429 OTPM'),{retryAt:t+1740,resetKnown:true});finalBudget=o.timeoutMs;return {cells:[{raw:'48'}]};},
 gemini:async(_,o)=>{stallOrder.push('gemini');stallNow+=o.timeoutMs;throw Object.assign(Error('Timeout'),{availability:'busy'});},
 openrouter:async(_,o)=>{stallOrder.push('openrouter');stallNow+=o.timeoutMs;throw Object.assign(Error('Timeout'),{availability:'busy'});}
}});
assert.equal((await stalled('pending page',{provider:'groq',timeoutMs:65000})).__source,'groq');assert.deepEqual(stallOrder,['groq','gemini','openrouter','groq']);assert(finalBudget>=20000);assert(stallNow-t+finalBudget<=65000);
console.log('PASS stalled backups: known quota-reset recovery keeps20seconds inside the original page deadline.');
// ── v1.3.95: providers that stall or answer unusably must not stop a scan ──
const sleep=(ms,signal)=>new Promise((resolve,reject)=>{const timer=setTimeout(resolve,ms);signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'))},{once:true})});
{
 // 1. A silent selected provider is hedged: the backup answers the same page.
 const order=[],stalls=[];let cancelled=false;
 const hedge=createProviderSession({hedgeMs:40,readers:{
  gemini:async(_,o)=>{order.push('gemini');try{await sleep(5000,o.signal)}catch(e){cancelled=true;throw e}return {cells:[{raw:'late'}]}},
  groq:async image=>{order.push('groq');await sleep(15);return {cells:[{raw:image}]}},
 }});
 const started=Date.now(),r1=await hedge('page1',{provider:'gemini',onProviderStall:(p,b)=>stalls.push([p,b])});
 assert.equal(r1.__source,'groq');assert(r1.__fallback&&r1.__hedged);assert.equal(r1.cells[0].raw,'page1');
 assert(Date.now()-started<1500,'backup answer does not wait for the stalled provider timeout');
 assert.deepEqual(stalls,[['gemini','groq']]);assert(cancelled,'stalled request is cancelled');
 const state=hedge.status().find(s=>s.provider==='gemini');assert.equal(state.kind,'busy');assert.equal(state.strikes,1);
 // 2. The next page goes straight to the working provider.
 const r2=await hedge('page2',{provider:'gemini'});assert.equal(r2.__source,'groq');assert(!r2.__hedged);
 assert.deepEqual(order,['gemini','groq','groq']);
}
{
 // 3. A slow-but-working provider still wins when it answers before the backup.
 let backupCancelled=false;
 const slow=createProviderSession({hedgeMs:30,readers:{
  gemini:async()=>{await sleep(70);return {cells:[{raw:'own'}]}},
  groq:async(_,o)=>{try{await sleep(5000,o.signal)}catch(e){backupCancelled=true;throw e}},
 }});
 const r=await slow('page',{provider:'gemini'});
 assert.equal(r.__source,'gemini');assert(!r.__fallback);assert(r.__hedged);assert(backupCancelled);assert.equal(slow.status().length,0);
}
{
 // 4. Without a ready backup nothing is hedged, and a fast answer is never hedged.
 const single=createProviderSession({hedgeMs:20,available:p=>p==='groq',readers:{groq:async()=>{await sleep(60);return {cells:[]}},gemini:async()=>{throw Error('not available')}}});
 assert(!(await single('page',{provider:'groq'})).__hedged);
}
{
 // 5. Repeated busy strikes rest the provider longer: 60s → 180s → 600s; success clears them.
 let clock=t,geminiOk=false;const rests=[];
 const strike=createProviderSession({now:()=>clock,readers:{
  gemini:async()=>{if(geminiOk)return {cells:[{raw:'1'}]};throw Error('503 overloaded')},
  groq:async()=>({cells:[{raw:'2'}]}),
 }});
 for(let i=0;i<4;i++){
  await strike('p'+i,{provider:'gemini'});const s=strike.status().find(x=>x.provider==='gemini');
  rests.push(s.until-clock);clock=s.until+1000;
 }
 assert.deepEqual(rests,[60000,180000,600000,600000]);
 geminiOk=true;assert.equal((await strike('ok',{provider:'gemini'})).__source,'gemini');assert.equal(strike.status().length,0);
 geminiOk=false;await strike('again',{provider:'gemini'});assert.equal(strike.status()[0].until-clock,60000,'strikes restart after a success');
}
{
 // 6. All providers only "busy-resting": one real request is still made.
 let clock=t,calls=0,up=false;
 const resting=createProviderSession({now:()=>clock,available:p=>p==='gemini'||p==='groq',readers:{
  gemini:async()=>{calls++;if(up)return {cells:[{raw:'7'}]};throw Error('503 overloaded')},
  groq:async()=>{calls++;throw Object.assign(Error('Timeout'),{availability:'busy'})},
 }});
 await assert.rejects(resting('p1',{provider:'gemini'}),e=>e.terminal===true);assert.equal(calls,2);
 up=true;clock+=5000; // both still resting (60s)
 const r=await resting('p2',{provider:'gemini'});assert.equal(r.__source,'gemini');assert.equal(calls,3);
 assert(!resting.status().some(s=>s.provider==='gemini'));
 // A known quota reset is respected — never forced.
 let quotaCalls=0;
 const quota=createProviderSession({now:()=>t,available:p=>p==='groq',readers:{groq:async()=>{quotaCalls++;throw Object.assign(Error('429 daily'),{retryAt:t+3600000,resetKnown:true})}}});
 await assert.rejects(quota('a',{provider:'groq'}));await assert.rejects(quota('b',{provider:'groq'}));assert.equal(quotaCalls,1);
}
{
 // 7. Unusable answer: the page is read by the next provider, nobody is rested.
 const seen=[];
 const json=createProviderSession({readers:{
  groq:async()=>{seen.push('groq');throw Error('Invalid OCR JSON')},
  gemini:async()=>{seen.push('gemini');return {cells:[{raw:'9'}]}},
  openrouter:async()=>{seen.push('openrouter');return {cells:[]}},
 }});
 const r=await json('page',{provider:'groq'});
 assert.equal(r.__source,'gemini');assert.deepEqual(seen,['groq','gemini']);assert.equal(json.status().length,0);
 assert.match(r.__providerWarnings[0],/Invalid OCR JSON/);
}
console.log('PASS v1.3.95 stall handling: hedged backup for a silent provider, slow provider still wins, no hedge without backup, escalating busy rest, forced request when all are resting, unusable answer → next provider.');
{
 // A prior Coarena triplet must not win the independent reread via ordinary
 // fallback when the preferred Gemini reader is cooling down. This scope
 // must not disable Coarena for subsequent normal pages.
 const seen=[];
 const independent=createProviderSession({now:()=>t,readers:{
  gemini:async image=>{seen.push(['gemini',image]);throw Object.assign(Error('429 daily'),{retryAt:t+86400000,resetKnown:true});},
  coarena:async image=>{seen.push(['coarena',image]);return {cells:[{raw:'18'}]};},
  groq:async image=>{seen.push(['groq',image]);return {cells:[{raw:'38'}]};},
 }});
 const ordinary=await independent('first',{provider:'gemini'});
 assert.equal(ordinary.__source,'coarena');
 const result=await independent('disputed triplet',{provider:'gemini',excludeProviders:['coarena']});
 assert.equal(result.__source,'groq');assert.deepEqual(result.__providerAttempts,['groq']);
 assert.deepEqual(seen,[['gemini','first'],['coarena','first'],['groq','disputed triplet']]);
 assert.equal((await independent('next ordinary page',{provider:'gemini'})).__source,'coarena');
 await assert.rejects(independent('no candidates',{provider:'gemini',excludeProviders:CLOUD_OCR_PROVIDERS}),e=>e.terminal===true&&e.kind==='provider-unavailable');
 assert.equal(seen.length,4,'All-excluded read performs no requests');
}
{
 // A same-source hedge must be excluded too, not merely the first provider
 // chosen from the ordinary chain.
 const launched=[];
 const hedge=createProviderSession({hedgeMs:20,readers:{
  gemini:async(_,o)=>{launched.push('gemini');await sleep(5000,o.signal);return {cells:[{raw:'18'}]};},
  coarena:async()=>{launched.push('coarena');return {cells:[{raw:'18'}]};},
  groq:async()=>{launched.push('groq');return {cells:[{raw:'38'}]};},
 }});
 const r=await hedge('disputed triplet',{provider:'gemini',excludeProviders:['coarena']});
 assert.equal(r.__source,'groq');assert(r.__hedged);
 assert.deepEqual(launched,['gemini','groq']);
}
{
 // The forced busy-rest probe may retry a permitted provider, never an
 // excluded prior reader even when it is the requested first provider.
 const seen=[];
 const forced=createProviderSession({now:()=>t,readers:{
  gemini:async()=>{seen.push('gemini');throw Error('503 busy');},
  coarena:async()=>{seen.push('coarena');throw Error('503 busy');},
 }});
 await assert.rejects(forced('first',{provider:'coarena'}));
 assert.deepEqual(seen,['coarena','gemini']);
 await assert.rejects(forced('isolated',{provider:'coarena',excludeProviders:['coarena']}));
 assert.deepEqual(seen,['coarena','gemini','gemini']);
}
console.log('PASS scoped independent fallback excludes the prior provider during quota rest, hedging and forced retry. All-excluded holds safely; ordinary fallback is unchanged.');

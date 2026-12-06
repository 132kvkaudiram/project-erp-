import assert from 'node:assert/strict';
import {aggregateVisionFailure,createProviderSession,providerFailure} from '../src/lib/ocrProviderPolicy.js';
import {compactRemarksPrompt,compactDailyGridPrompt,compactGridPrompt} from '../src/lib/ocrCompactPrompts.js';
const calls=[];
const session=createProviderSession({available:p=>['openrouter','groq'].includes(p),readers:{openrouter:async image=>{calls.push(['openrouter',image]);throw Error('OpenRouter OCR समय-सीमा में पूरा नहीं हुआ।')},groq:async image=>{calls.push(['groq',image]);return {events:[{startTime:'11:48',endTime:'11:58'}]}}}});
const result=await session('same-user-photo',{provider:'openrouter'});
assert.equal(result.__source,'groq');assert.deepEqual(calls,[['openrouter','same-user-photo'],['groq','same-user-photo']]);
const timeout=aggregateVisionFailure([Object.assign(Error('request deadline exceeded'),{name:'TimeoutError'})],'not ready');assert.equal(providerFailure(timeout),'busy');
const limited=aggregateVisionFailure([Object.assign(Error('limit'),{availability:'quota',retryAt:12345,resetKnown:true,status:429})],'not ready');assert.equal(limited.retryAt,12345);assert.equal(limited.resetKnown,true);assert.equal(limited.status,429);
assert.equal(providerFailure(aggregateVisionFailure([Error('Invalid OCR JSON')],'not ready')),null);
for(const prompt of [compactRemarksPrompt('Gajpur'),compactDailyGridPrompt([{id:'r1_curr',hour:1,key:'meter',field:'curr'}]),compactGridPrompt([{id:'h1',key:'CUR_GAJPUR'}])]){assert.match(prompt,/confirmed a handwritten 8/);assert.match(prompt,/do not replace clear 0/);assert(!prompt.includes('11:48'),'The confirmed event must not become a future default reading');}
console.log('PASS: exact phone timeout hands the same photo to Groq; typed timeout/quota preserved; malformed JSON does not masquerade as quota; handwriting 8 hint does not inject expected times.');

assert.equal(providerFailure(aggregateVisionFailure([Object.assign(Error('HTTP 429'),{availability:'quota'}),Error('JSON did not contain usable OCR')],'not ready')),null,'An earlier model quota must not relabel a later malformed answer');

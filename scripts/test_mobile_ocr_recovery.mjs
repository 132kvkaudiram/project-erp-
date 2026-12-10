import assert from 'node:assert/strict';
import { boundedCall, noteGeminiUnavailable, keyUnavailable, unavailableGeminiError, resetOcrAvailability } from '../src/lib/ocrAvailability.js';
const store = new Map();
globalThis.localStorage = {getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
const wallClock=Date.now;
let testClockOffset=0;
Date.now=()=>wallClock()+testClockOffset;
const ocr = await import('../src/lib/ocr.js');
const { parseLogsheetRemarks } = await import('../src/lib/remarksParser.js');
const { ocrErpLogSheet, activeErpRacers } = await import('../src/lib/erpOcr.js');
let passed = 0;
const log = console.log, warn = console.warn;
console.log = console.warn = () => {};
async function check(name, run) {
  // Independent scenarios must not inherit the preceding mock provider cooldown.
  testClockOffset+=172800001;
  resetOcrAvailability(); store.clear(); store.set('ocr_relay_mode','off');
  await run(); passed++; log(`PASS ${name}`);
}
const jsonResponse = (status, body) => new Response(JSON.stringify(body), {status,headers:{'Content-Type':'application/json'}});
const success = object => jsonResponse(200,{candidates:[{finishReason:'STOP',content:{parts:[{text:JSON.stringify(object)}]}}]});
try {
  await check('native wait obeys cancellation before fallback',async()=>{
    const ac=new AbortController(); const pending=boundedCall(new Promise(()=>{}),2000,ac.signal); ac.abort();
    await assert.rejects(pending,{name:'AbortError'});
  });
  await check('native wait has a hard deadline',async()=>{
    await assert.rejects(boundedCall(new Promise(()=>{}),10),{name:'TimeoutError'});
  });
  await check('mixed quota / permission aggregation expires, keys stay private',()=>{
    noteGeminiUnavailable('secret1',429,{message:'retry in 1h2m3s',details:[{violations:[{
      quotaId:'GenerateRequestsPerDayPerProjectPerModel-FreeTier',quotaValue:'20',
    }]}]},1000);
    noteGeminiUnavailable('secret2',403,{message:'Your project has been denied access.'},1000);
    const err=unavailableGeminiError(['secret1','secret2'],1000);
    assert.equal(err.terminal,true); assert.equal(err.retryAt,3724000);
    assert.match(err.message,/1\/2 keys पर Google API quota\/rate-limit \(429\)/);
    assert.match(err.message,/1\/2 keys पर Google की अनुमति नहीं/);
    assert.match(err.message,/GenerateRequestsPerDayPerProjectPerModel-FreeTier · limit 20/);
    assert.match(err.message,/Google AI\/Antigravity सदस्यता API billing tier से अलग/);
    assert.doesNotMatch(err.message,/secret1|secret2/);
    assert.equal(keyUnavailable('secret2',301001),null);
  });
  await check('one denied key cannot prevent a healthy key OCR',async()=>{
    const keys=ocr.getRaceKeyPool(); let calls=0;
    globalThis.fetch=async(url,opts)=>{calls++;return opts.headers['x-goog-api-key']===keys[0]
      ? jsonResponse(403,{error:{message:'Your project has been denied access.'}}) : success({read:42});};
    const r=await ocr.geminiVisionJson('fake',{prompt:'test',modelChain:['gemini-3.8-flash'],extract:p=>p});
    assert.equal(r.read,42); assert.equal(calls,2);
  });
  await check('healthy Daily Energy scan sends only one Gemini request',async()=>{
    const keys=ocr.getRaceKeyPool();const called=[];
    globalThis.fetch=async(url,opts)=>{
      called.push(opts.headers['x-goog-api-key']);
      assert.match(url,/gemini-3\.8-flash:generateContent/);
      await new Promise(resolve=>setTimeout(resolve,25));
      return success({'f_test::import':{prev:100,curr:200}});
    };
    store.set('ocr_provider','gemini');
    const r=await ocr.ocrLogSheet('fake',[{id:'f_test',name:'Test',lines:[{dir:'import',mf:1}]}],{},{});
    assert.equal(r['f_test::import'].curr,200);
    assert.deepEqual(called,[keys[0]]);
  });
  await check('Daily Energy key fallback is sequential and stops after the first valid response',async()=>{
    const keys=ocr.getRaceKeyPool();const called=[];let active=0,maxActive=0;
    globalThis.fetch=async(url,opts)=>{
      const key=opts.headers['x-goog-api-key'];
      called.push(key);active++;maxActive=Math.max(maxActive,active);
      try {
        await new Promise(resolve=>setTimeout(resolve,25));
        if(key===keys[0]) return jsonResponse(429,{error:{message:'quota exceeded',details:[{retryDelay:'60s'}]}});
        return success({'f_test::import':{prev:100,curr:200}});
      } finally {active--;}
    };
    // A retired provider preference must still use the authorized Gemini path.
    store.set('ocr_provider','mimo');
    const r=await ocr.ocrLogSheet('fake',[{id:'f_test',name:'Test',lines:[{dir:'import',mf:1}]}],{},{});
    assert.equal(r['f_test::import'].curr,200);assert.equal(r.__model,'gemini-3.8-flash');
    assert.equal(maxActive,1);assert.deepEqual(called,keys.slice(0,2));
    assert.equal(keyUnavailable(keys[0])?.status,429);
  });
  await check('body streaming is within the request deadline',async()=>{
    globalThis.fetch=async()=>({ok:true,status:200,text:()=>new Promise(()=>{})});
    await assert.rejects(ocr.geminiVisionJson('fake',{prompt:'test',modelChain:['gemini-3.8-flash'],timeoutMs:10,extract:p=>p}),/deadline/);
  });
  await check('quota / denial stops all-key OCR without rescue; retry sends no requests',async()=>{
    const keys=ocr.getRaceKeyPool();let calls=0;
    globalThis.fetch=async(url,opts)=>{calls++;return opts.headers['x-goog-api-key']===keys[2]
      ? jsonResponse(403,{error:{message:'Your project has been denied access.'}})
      : jsonResponse(429,{error:{message:'quota exceeded',details:[{retryDelay:'3600s'}]}});};
    await assert.rejects(ocr.ocrLogSheet('fake',[],{},{}),e=>e.terminal===true);
    const before=calls;
    await assert.rejects(ocr.ocrLogSheet('fake',[],{},{}),e=>e.terminal===true);
    assert.equal(calls,before);assert.equal(calls,keys.length);
  });
  await check('Supply Position reports provider failure and releases its parser',async()=>{
    globalThis.fetch=async()=>jsonResponse(403,{error:{message:'Your project has been denied access.'}});
    const r=await parseLogsheetRemarks('fake',{date:'2026-10-13'});
    assert.equal(r.events.length,0);assert.match(r.__error,/अनुमति|Google/);
  });
  await check('ERP refuses provider failure without native/web/relay repetition',async()=>{
    let calls=0;globalThis.fetch=async()=>{calls++;return jsonResponse(403,{error:{message:'Your project has been denied access.'}})};
    await assert.rejects(ocrErpLogSheet('fake',{hours:[1,2,3],mode:'assign',stripScan:false,crossCheck:false}),/अनुमति|Google/);
    assert.ok(calls<=6,`${calls} attempts`);
  });
  await check('authorized model survives stale provider and model preferences',()=>{
    store.set('ai_racer_models',JSON.stringify({racers:['gemini-4-custom','gemini-3.1-pro'],proFallback:['gemini-4-custom'],museSpark:'muse-spark-1.3-contributor-free',mimo:'mimo-v2.5-free'}));
    assert.deepEqual(ocr.getFastQuadPlan().readers.map(r=>r.tag),['gemini-3.8-flash']);
    assert.deepEqual(activeErpRacers(true).map(r=>r.model),['gemini-3.8-flash']);
  });
  await check('Muse Responses / MiMo Chat routing and output extraction',()=>{
    const body=ocr.buildZenRequestBody('muse-spark-1.3-contributor-free','p','fake',{reasoningEffort:'xhigh',maxTokens:512});
    assert.equal(body.max_output_tokens,512);assert.equal(body.reasoning.effort,'xhigh');assert.equal(body.input[0].content[1].type,'input_image');
    assert.match(ocr.zenEndpoint(body.model),/\/responses$/);assert.match(ocr.zenEndpoint('mimo-v2.5-free'),/\/chat\/completions$/);
    assert.equal(ocr.zenResponseText({status:'completed',output:[{type:'reasoning',text:'ignored'},{type:'message',content:[{type:'output_text',text:'{"ok":true}'}]}]},body.model),'{"ok":true}');
    assert.throws(()=>ocr.zenResponseText({status:'incomplete',incomplete_details:{reason:'max_output_tokens'}},body.model),/incomplete/);
  });
  await check('quota is not reported as healthy OCR / not reported as AI overload',async()=>{
    const r=await ocr.probeGeminiHealth({_transport:async()=>({status:429})});assert.equal(r.ok,false);assert.equal(r.jam,false);
  });
  await check('successful 3.8 OCR ignores thinking text',async()=>{
    globalThis.fetch=async()=>jsonResponse(200,{candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'hidden reasoning'},{text:'{"ok":true}'}]}}]});
    const r=await ocr.geminiVisionJson('fake',{prompt:'p',modelChain:['gemini-3.8-flash'],extract:p=>p});assert.equal(r.ok,true);
  });
  await check('phone tokenizer preflight preserves generation quota and keeps inference quota unknown',async()=>{
    let calls=0;const keys=ocr.getRaceKeyPool();
    await ocr.ensureGeminiAvailable({force:true,_transport:async(url,headers,body)=>{
      calls++;assert.ok(!body.includes('inline_data'));assert.ok(url.includes('gemini-3.8-flash'));
      assert.ok(url.endsWith(':countTokens'));assert.ok(!body.includes('generationConfig'));
      return headers['x-goog-api-key']===keys[2] ? jsonResponse(403,{error:{message:'Your project has been denied access.'}}) : jsonResponse(429,{error:{message:'quota exceeded',details:[{retryDelay:'3600s'}]}});
    }});
    assert.equal(calls,6);assert.equal(unavailableGeminiError(keys),null);
  });
  await check('primary/secondary roles and fallback pool remain ordered',()=>{
    const keys=ocr.getRaceKeyPool();assert.equal(keys.length,6);assert.equal(ocr.KEY_RACE_SIZE,2);
    assert.equal(ocr.raceStartKey(2),keys[0]);assert.equal(ocr.raceStartKey(3),keys[1]);
    assert.equal(ocr.buildGeminiAttemptList(keys[0],null,['gemini-3.8-flash'])[1].key,keys[1]);
    assert.equal(ocr.getMimoKeys().length,2);
  });
  await check('availability cache persists fingerprints without raw keys',()=>{
    noteGeminiUnavailable('private-key',429,{message:'quota',details:[{retryDelay:'3600s'}]});
    const raw=store.get('kauriram_gemini_availability_v1');assert.ok(raw);assert.ok(!raw.includes('private-key'));
  });
  log(`\n${passed} functional checks passed.`);
} finally {console.log=log;console.warn=warn;Date.now=wallClock;}

import assert from 'node:assert/strict';
globalThis.window={Capacitor:{isNativePlatform:()=>true}};
globalThis.__nativeThenReads=0;globalThis.__nativeRequests=[];globalThis.__browserOpens=[];
globalThis.localStorage={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
const {geminiVisionJson}=await import('../src/lib/ocr.js');
const {openWebgui}=await import('../src/lib/sapWebgui.js');
const r=await geminiVisionJson('fake',{prompt:'test',modelChain:['gemini-3.8-flash'],extract:p=>p,timeoutMs:300});
assert.equal(r.ok,true);assert.equal(globalThis.__nativeRequests.length,7); // six countTokens checks + one OCR.
assert.ok(globalThis.__nativeRequests.slice(0,6).every(r=>r.url.endsWith(':countTokens')));
const browser=await openWebgui({tcode:'ZPM_UPLOAD',client:'300'});
assert.equal(browser.ok,true);assert.equal(browser.method,'inapp');
assert.equal(globalThis.__browserOpens.length,1);
assert.ok(!globalThis.__browserOpens[0].url.includes('~transaction'));
assert.equal(globalThis.__nativeThenReads,0);
console.log('PASS Android proxy regression: native HTTP request + WebGUI open; zero native then() calls.');

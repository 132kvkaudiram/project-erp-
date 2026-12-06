// Installed APK UI test; native requests run on Android. Never Apply/Save/SAP.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
await mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=text=>c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]'),b=[...p.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Unavailable retry control');b.click()})()`);
const state=()=>c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f.return)f=f.return;const queue=[f.stateNode.current];let r;while(queue.length){const n=queue.pop();if(n.child)queue.push(n.child);if(n.sibling)queue.push(n.sibling);if(typeof n.type==='function'&&n.memoizedProps?.mode==='erp')for(let h=n.memoizedState;h;h=h.next)if(h.memoizedState?.readings&&h.memoizedState?.samples)r=h.memoizedState}return {provider:p.querySelector('[aria-label="OCR विकल्प"]').value,busy:p.querySelector('select').disabled,result:r,status:p.querySelector('[role=status]')?.innerText,overflow:document.documentElement.scrollWidth-innerWidth}})()`);
const business=()=>c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').map(k=>[k,localStorage.getItem(k)]))`);
try{
 const info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(info.version,version);
 const beforeBusiness=await business();
 await click('पिछली scan');await pause(300);
 const before=await state();assert(before.result?.readings.length&&before.result.readings.some(r=>r.value===''),'Restore a real partial cloud scan first');
 await writeFile(`${out}/focused-prior-scan.json`,JSON.stringify(before.result,null,2));
 await c.evaluate(`(()=>{const s=document.querySelector('[data-offline-ocr="erp"] [aria-label="OCR विकल्प"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'openrouter');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(150);
 const changed=await state();assert.equal(changed.provider,'openrouter');assert.deepEqual(changed.result,before.result,'Provider switch discarded earlier readings/evidence');
 // Inspect only request metadata, never headers/keys or full responses.
 await c.evaluate(`(()=>{window.__focusedRequests=[];window.__savedNativePromise=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,options,...rest){if(plugin==='CapacitorHttp'&&/openrouter.ai|api.groq.com|generativelanguage.googleapis.com/.test(options?.url||'')){const d=typeof options.data==='string'?JSON.parse(options.data):options.data||{},content=d.messages?.[0]?.content,prompt=content?.find(x=>x.type==='text')?.text||d.contents?.[0]?.parts?.find(x=>x.text)?.text||'';window.__focusedRequests.push({provider:new URL(options.url).hostname,model:d.model||options.url.split('/models/')[1]?.split(':')[0],reasoning:d.reasoning?.effort,ids:[...new Set(prompt.match(/h[0-9p]+_c[0-9]+/g)||[])],at:Date.now()})}return window.__savedNativePromise.call(this,plugin,method,options,...rest)}})()`);
 const start=Date.now();await click('केवल संदिग्ध');await pause(100);let after;
 for(let n=0;n<480;n++){const progress=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]');return {busy:p.querySelector('select').disabled,status:p.querySelector('[role=status]')?.innerText}})()`);if(!progress.busy)break;if(n%50===0)console.log({progress:progress.status});await pause(500)}
 after=await state();
 const requests=await c.evaluate('window.__focusedRequests');
 await writeFile(`${out}/focused-request-diagnostics.json`,JSON.stringify({before:before.result,after,requests},null,2));
 assert(!after.busy,'Focused retry exceeded its scan deadline');
 assert(requests.length>0,'No actual phone request recorded');
 assert(requests.every(r=>r.ids.length>0&&r.ids.length<=12),'Focused request exceeded12 source boxes');
 assert(requests.filter(r=>r.provider==='openrouter.ai').every(r=>r.reasoning==='low'));
 for(const old of before.result.readings.filter(r=>r.value!==''))assert.deepEqual(after.result.readings.find(r=>r.hour===old.hour&&r.key===old.key),old,'Previously accepted reading changed');
 assert.deepEqual(await business(),beforeBusiness);assert.equal(after.overflow,0);
 const finalRequests=requests.map(r=>({...r,msFromStart:r.at-start}));
 const report={version,info,ms:Date.now()-start,providerChangeRetainedResult:true,acceptedValuesPreserved:true,businessRecordsUnchanged:true,sapUpload:false,requests:finalRequests,...after};
 await writeFile(`${out}/focused-retry-phone.json`,JSON.stringify(report,null,2));
 await c.evaluate(`document.querySelector('[data-ocr-conflict]')?.scrollIntoView({block:'center'})`);
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/focused-retry-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({version,ms:report.ms,requests:finalRequests,filled:after.result?.readings.filter(r=>r.value!=='').length,total:after.result?.readings.length,errors:after.result?.errors,models:after.result?.models,held:after.result?.readings.filter(r=>r.value==='').map(r=>({hour:r.hour,key:r.key,status:r.status,evidence:r.evidence.map(e=>({text:e.text,previousRaw:e.previousRaw,latestRaw:e.latestRaw,model:e.model}))})),acceptedValuesPreserved:true,sapUpload:false});
}finally{
 await c.evaluate(`(()=>{if(window.__savedNativePromise)window.Capacitor.nativePromise=window.__savedNativePromise;delete window.__savedNativePromise;delete window.__focusedRequests})()`).catch(()=>{});c.close();
}

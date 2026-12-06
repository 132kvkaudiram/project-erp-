// End-to-end OCR through the installed APK. Never Apply, Save or upload to SAP.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version;
const tag=process.argv.includes('--baseline')?'baseline':'revised';
const out=`verification/mobile-keys-${version}/${tag}`;await mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(t)}));if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(t)});b.click()})()`);
const props=()=>c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return {date:f.memoizedProps.selectedDate,existing:f.memoizedProps.existingReadings}})()`);
try{
 const info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(info.version,version);
 await writeFile(`${out}/prior-scan-results.json`,JSON.stringify(await c.evaluate(`Object.fromEntries(['kauriram_daily_cloud_grid_last','kauriram_erp_cloud_grid_last'].map(k=>[k,JSON.parse(localStorage.getItem(k)||'null')]))`),null,2));
 await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]')?.click()`);
 if(!await c.evaluate(`!!document.querySelector('[data-offline-ocr="daily"]')`)){await click('☰');await pause(100);await click('Daily Energy');await pause(400)}
 await c.evaluate(`(()=>{const d=document.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 let before;for(let n=0;n<120;n++){before=await props();if(before.date==='2026-10-12'&&Object.keys(before.existing||{}).length===22)break;await pause(200)}assert.equal(Object.keys(before.existing).length,22);
 const image=(await readFile('IMG_20261013_174816_1.jpg')).toString('base64');
 await c.evaluate(`(async()=>{const blob=await(await fetch('data:image/jpeg;base64,${image}')).blob(),dt=new DataTransfer();dt.items.add(new File([blob],'12-oct-full-register.jpg',{type:'image/jpeg'}));const f=document.querySelector('[data-offline-ocr="daily"] input[type=file]');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 let align;for(let n=0;n<160;n++){align=await c.evaluate(`({text:document.querySelector('[data-daily-grid-align] [data-grid-detection]')?.innerText,error:document.querySelector('[data-daily-grid-align] [role=alert]')?.innerText})`);if(align.text||align.error)break;await pause(200)}assert(align.text,JSON.stringify(align));
 await click('ग्रिड ठीक है');await pause(300);
 await c.evaluate(`(()=>{const s=document.querySelector('[data-offline-ocr="daily"] select[aria-label="OCR विकल्प"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'groq');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(150);
 await c.evaluate(`[...document.querySelectorAll('[data-offline-ocr="daily"] summary')].find(s=>s.innerText.includes('रंग, contrast')).parentElement.open=true`);await click('भेजे जाने वाले बॉक्स');await pause(100);
 const preview=await c.evaluate(`document.querySelector('img[alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"]').src`);await writeFile(`${out}/daily-request-preview.jpg`,Buffer.from(preview.split(',')[1],'base64'));
 const start=await c.evaluate('Date.now()');await click('② बॉक्स पढ़ें');await pause(200);let state;
 for(let n=0;n<500;n++){
  state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]'),r=JSON.parse(localStorage.getItem('kauriram_daily_cloud_grid_last')||'null');return {busy:p.querySelector('select').disabled,result:r?.at>=${start}?r:null,status:p.querySelector('[role=status]')?.innerText,error:p.querySelector('[role=alert]')?.innerText}})()`);
  if(!state.busy)break;if(n%50===0)console.log({progress:state.status});await pause(500);
 }
 assert(!state.busy,'OCR deadline exceeded');assert.deepEqual((await props()).existing,before.existing);
 const report={version,tag,photo:'IMG_20261013_174816_1.jpg',alignment:align,...state,existingReadingsUnchanged:true,applied:false};await writeFile(`${out}/daily-accuracy-phone.json`,JSON.stringify(report,null,2));
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/daily-accuracy-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({version,tag,filled:state.result?.readings.filter(r=>r.value!=='').length,total:state.result?.readings.length,pages:state.result?.completedPages,coverage:state.result?.coverage,errors:state.result?.errors,error:state.error,cached:state.result?.cachedPages,statuses:state.result?.readings.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),applied:false});
}finally{c.close()}

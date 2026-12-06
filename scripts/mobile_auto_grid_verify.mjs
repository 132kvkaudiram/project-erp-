import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const offline=process.argv.includes('--offline');
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=label=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(label)}));if(!b||b.disabled)throw Error('Unavailable: '+${JSON.stringify(label)});b.click()})()`);
const shot=async name=>{const r=await c.send('Page.captureScreenshot');await writeFile(`${out}/${name}.png`,Buffer.from(r.data,'base64'))};
const nav=async label=>{await click('☰');await pause(80);await click(label);await pause(400)};
const setInput=async(selector,value)=>{await c.evaluate(`(()=>{const s=document.querySelector(${JSON.stringify(selector)});if(!s)throw Error('Missing input');Object.getOwnPropertyDescriptor(s.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype,'value').set.call(s,${JSON.stringify(value)});s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(100)};
try{
 for(let n=0;n<40;n++){if(await c.evaluate(`!![...document.querySelectorAll('button')].find(b=>b.innerText.includes('📷 फोटो चुनें'))`))break;await pause(250)}
 const info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(info.version,version);
 const before=await c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')).map(k=>[k,localStorage.getItem(k)]))`);
 const ui={};
 for(const [mode,label] of [['daily','Daily Entry'],['supply','Supply Position'],['erp','Upload to ERP']]){
  if(mode!=='daily')await nav(label);
  ui[mode]=await c.evaluate(`({photoButtons:[...document.querySelectorAll('button')].filter(b=>b.innerText.includes('📷 फोटो चुनें')).length,duplicateHours:!!document.querySelector('[aria-label="Offline OCR hours"]'),panels:document.querySelectorAll('[data-offline-ocr]').length})`);
  assert.equal(ui[mode].photoButtons,1);assert(!ui[mode].duplicateHours);if(mode==='supply')assert.equal(ui[mode].panels,0);
 }
 await setInput('input[type=date]','2026-10-10');
 await setInput('[data-offline-ocr="erp"] select[aria-label="OCR विकल्प"]',offline?'offline':'groq');
 await setInput('[aria-label="Grid reference phase"]','Y');
 for(let hour=1;hour<=24;hour++){
  await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button[aria-pressed]')].find(b=>Number(b.innerText.replace('●','').trim())===${hour});if(!b)throw Error('Missing hour');if((b.getAttribute('aria-pressed')==='true')!==${hour>=7&&hour<=14})b.click()})()`);await pause(30);
 }
 const image=await readFile('C:/Users/Sandeep/Downloads/IMG20261014161816.jpg');
 const started=Date.now();
 await c.evaluate(`(async()=>{const blob=await(await fetch('data:image/jpeg;base64,${image.toString('base64')}')).blob(),dt=new DataTransfer();dt.items.add(new File([blob],'IMG20261014161816.jpg',{type:'image/jpeg'}));const input=document.querySelector('[data-offline-ocr="erp"] input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 let state;
 for(let n=0;n<100;n++){state=await c.evaluate(`({text:document.querySelector('[data-grid-detection]')?.innerText,error:document.querySelector('[data-erp-grid-align] [role=alert]')?.innerText,lines:document.querySelectorAll('[data-grid-line]').length,busy:!!document.querySelector('[data-erp-grid-align] [role=status]')})`);if(state.text||state.error)break;await pause(200)}
 assert(!state.error,state.error);assert.equal(state.lines,94);assert(state.text,'Automatic alignment failed');state.ms=Date.now()-started;
 const flat=await c.evaluate(`document.querySelector('[data-grid-photo]').getAttribute('href')`);await writeFile(`${out}/apk-auto-flat.png`,Buffer.from(flat.split(',')[1],'base64'));await shot('apk-auto-grid');
 await c.evaluate(`document.querySelector('[data-grid-trace-toggle]').click()`);await pause(150);assert.equal(await c.evaluate(`document.querySelectorAll('[data-grid-line][points]').length`),94);await shot('apk-detected-curves');await c.evaluate(`document.querySelector('[data-grid-trace-toggle]').click()`);
 await click('ग्रिड ठीक है');await pause(250);
 const selection=await c.evaluate(`({hours:document.querySelector('[data-grid-selected-hours]')?.innerText,button:[...document.querySelectorAll('[data-offline-ocr="erp"] button')].find(b=>b.innerText.includes('घंटे पढ़ें'))?.innerText})`);assert(selection.button.includes('8 घंटे'));assert(selection.hours.includes('07:00')&&selection.hours.includes('14:00'));
 if(!offline){
 await c.evaluate(`[...document.querySelectorAll('summary')].find(s=>s.innerText.includes('रंग, contrast')).parentElement.open=true`);await click('भेजे जाने वाले बॉक्स');await pause(150);
 const preview=await c.evaluate(`document.querySelector('img[alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"]').src`);await writeFile(`${out}/apk-ocr-preview.jpg`,Buffer.from(preview.split(',')[1],'base64'));
 }
 await writeFile(`${out}/auto-grid-ui.json`,JSON.stringify({version,info,ui,state,selection,photo:'IMG20261014161816.jpg',readingDate:'2026-10-10',phase:'Y'},null,2));
 console.log({stage:'alignment',version,state,ui,selection});
 if(process.argv.includes('--scan')||offline){
  const scanStart=Date.now();await click('चुने 8 घंटे पढ़ें');let r;
  for(let n=0;n<500;n++){
   r=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]'),r=JSON.parse(localStorage.getItem(${JSON.stringify(offline?'kauriram_erp_offline_grid_last':'kauriram_erp_cloud_grid_last')})||'null');return {busy:p.querySelector('select').disabled,progress:p.querySelector('[role=status]')?.innerText,result:r?.at>=${scanStart}?r:null}})()`);
   if(!r.busy)break;if(n%40===0)console.log({stage:'ocr',progress:r.progress});await pause(500);
  }
  const after=await c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')).map(k=>[k,localStorage.getItem(k)]))`);assert.deepEqual(after,before);
  const report={version,photo:'IMG20261014161816.jpg',readingDate:'2026-10-10',ms:Date.now()-scanStart,...r,uploadedFlagsUnchanged:true,sapUpload:false};await writeFile(`${out}/new-photo-${offline?'offline-':''}ocr.json`,JSON.stringify(report,null,2));await shot(`new-photo-${offline?'offline-':''}ocr`);
  console.log({stage:'ocr-result',ms:report.ms,busy:r.busy,pages:r.result?.completedPages,filled:r.result?.readings.filter(c=>c.value!=='').length,total:r.result?.readings.length,errors:r.result?.errors,models:r.result?.models,progress:r.progress});assert(!r.busy,'OCR exceeded deadline');
 }
}finally{c.close()}

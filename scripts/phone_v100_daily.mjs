// Live Daily scan in the diagnostic APK; never Apply/Save/ERP upload.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const dir='verification/mobile-keys-1.3.100';await mkdir(dir,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const bs=[...document.querySelectorAll('button')],b=bs.find(b=>b.innerText.trim().split('\\n')[0]===${JSON.stringify(t)})||bs.find(b=>b.innerText.startsWith(${JSON.stringify(t)}));if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(t)});b.click()})()`);
try{
 if(!await c.evaluate(`!!document.querySelector('[data-offline-ocr="daily"]')`)){await click('☰');await pause(100);await click('Daily Energy');await pause(400)}
 await c.evaluate(`(()=>{const d=document.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(700);
 const existing=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return f.memoizedProps.existingReadings})()`);
 const bytes=await readFile(new URL('../IMG_20261013_174816_1.jpg',import.meta.url));
 await c.evaluate(`(()=>{const dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('${bytes.toString('base64')}'),c=>c.charCodeAt(0))],'12-oct-logsheet.jpg',{type:'image/jpeg'}));const f=document.querySelector('[data-offline-ocr="daily"] input[type=file]');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 let state;for(let n=0;n<180;n++){state=await c.evaluate(`({ready:!!document.querySelector('[data-daily-grid-align] [data-grid-detection]'),text:document.querySelector('[data-daily-grid-align]')?.innerText,error:document.querySelector('[data-daily-grid-align] [role=alert]')?.innerText})`);if(state.ready||state.error)break;await pause(250)}
 assert(state.ready,JSON.stringify(state));console.log({alignment:state.text?.slice(-800)});
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${dir}/phone-daily-auto.png`,Buffer.from(shot.data,'base64'));
 await writeFile(`${dir}/phone-daily-alignment.json`,JSON.stringify(state,null,2));
 if(process.argv.includes('--scan')){
  // The same evidence-backed automatic geometry is left for visual inspection
  // before this phase. No unreviewed manual correction is applied here.
  await c.evaluate(`(()=>{const cb=document.querySelector('[data-grid-manual-review] input');if(cb&&!cb.checked)cb.click()})()`);
  await click('ग्रिड ठीक है — आगे बढ़ें ✓');await pause(400);
  await click('3 · वर्तमान पढ़ें');await pause(250);
  for(let n=0;n<480;n++){state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');return {busy:p.querySelector('select').disabled,status:p.querySelector('[role=status]')?.innerText,error:p.querySelector('[role=alert]')?.innerText}})()`);if(!state.busy)break;if(n%40===0)console.log(state);await pause(500)}
  assert(!state.busy,'Daily scan did not finish');
  const result=await c.evaluate(`JSON.parse(localStorage.getItem('kauriram_daily_cloud_grid_last')||'null')`);
  const after=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return f.memoizedProps.existingReadings})()`);
  assert.deepEqual(after,existing,'Scan must not silently apply readings');
  await writeFile(`${dir}/phone-daily-live.json`,JSON.stringify({state,result,applied:false,existingUnchanged:true},null,2));
  console.log({state,coverage:result?.coverage,models:result?.models,errors:result?.errors,applied:false});
 }
}finally{c.close()}

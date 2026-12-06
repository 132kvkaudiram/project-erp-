import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const serial='10BD4K01930007X',dir='verification/mobile-keys-1.3.100';await mkdir(dir,{recursive:true});
const pid=execFileSync('adb',['-s',serial,'shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['-s',serial,'forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.trim().split('\\n')[0]===${JSON.stringify(t)});if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(t)});b.click()})()`);
try{
 for(let n=0;n<30;n++){if(await c.evaluate(`!!document.querySelector('[data-offline-ocr]')`))break;await pause(200)}
 if(!await c.evaluate(`!!document.querySelector('[data-offline-ocr="erp"]')`)){await click('☰');await pause(150);await click('Upload to ERP');await pause(500)}
 await c.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-offline-ocr="erp"] button')].find(b=>b.innerText.includes('पिछली scan खोलें'));b.click()})()`);
 let state;for(let n=0;n<60;n++){state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]'),b=[...p.querySelectorAll('button')].find(b=>b.innerText.startsWith('केवल संदिग्ध'));return {restored:p.innerText.includes('पिछली scan और मूल ग्रिड खुल गए'),retry:!!b&&!b.disabled,date:document.querySelector('input[type=date]').value}})()`);if(state.restored)break;await pause(250)}
 assert(state.restored&&state.retry,'Original photo/grid and pending retry must survive app restart');assert.equal(state.date,'2026-10-12');
 const before=await c.evaluate(`JSON.parse(localStorage.getItem('kauriram_erp_cloud_grid_last'))`);
 await writeFile(`${dir}/phone-erp-before-retry.json`,JSON.stringify({state,before},null,2));console.log({restored:state,sampleCount:Object.keys(before.samples||{}).length});
 if(process.argv.includes('--retry')){
  await c.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-offline-ocr="erp"] button')].find(b=>b.innerText.startsWith('केवल संदिग्ध'));b.click()})()`);
  for(let n=0;n<480;n++){
   state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]');return {busy:p.querySelector('select').disabled,status:p.querySelector('[role=status]')?.innerText,error:p.querySelector('[role=alert]')?.innerText}})()`);
   if(!state.busy)break;if(n%40===0)console.log(state);await pause(500);
  }
  assert(!state.busy,'Phone retry timed out');
 }
 const after=await c.evaluate(`JSON.parse(localStorage.getItem('kauriram_erp_cloud_grid_last'))`);
 await writeFile(`${dir}/phone-erp-resume-result.json`,JSON.stringify({state,before,after,transferred:false,sapUpload:false},null,2));
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${dir}/phone-erp-resume.png`,Buffer.from(shot.data,'base64'));
 console.log({restored:true,models:after.models,coverage:after.coverage,errors:after.errors,temperature:after.readings.filter(r=>r.hour===10&&/TF1/.test(r.key)),transferred:false,sapUpload:false});
}finally{c.close()}

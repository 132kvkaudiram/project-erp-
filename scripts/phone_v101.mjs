// Diagnostic-build phone exercise; never transfers readings or uploads SAP.
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const serial='10BD4K01930007X',dir='verification/mobile-keys-1.3.101';await mkdir(dir,{recursive:true});
const pid=execFileSync('adb',['-s',serial,'shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['-s',serial,'forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();
try{
 const action=process.argv[2]||'inspect',arg=process.argv[3];
 if(action==='click')console.log(await c.evaluate(`(()=>{const text=${JSON.stringify(arg)},buttons=[...document.querySelectorAll('button')],b=buttons.find(b=>b.innerText.trim()===text)||buttons.find(b=>b.innerText.trim().split('\\n')[0]===text);if(!b||b.disabled)throw Error('Unavailable: '+text);b.click();return true})()`));
 if(action==='photo'){
  const bytes=await readFile(arg);await c.evaluate(`(()=>{const bytes=Uint8Array.from(atob('${bytes.toString('base64')}'),c=>c.charCodeAt(0)),dt=new DataTransfer();dt.items.add(new File([bytes],'logsheet.jpg',{type:'image/jpeg'}));const input=document.querySelector('[data-offline-ocr] input[type=file]');if(!input)throw Error('Grid photo input not found');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 }
 if(action==='date')await c.evaluate(`(()=>{const e=document.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(arg)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 if(action==='confirm-grid')await c.evaluate(`(()=>{const cb=document.querySelector('[data-grid-manual-review] input');if(cb&&!cb.checked)cb.click()})()`);
 if(action==='restore')await c.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-offline-ocr] button')].find(b=>b.innerText.includes('पिछली scan खोलें'));if(!b||b.disabled)throw Error('Restore unavailable');b.click()})()`);
 if(action==='reload')await c.send('Page.reload');
 if(action==='provider')await c.evaluate(`(()=>{const e=document.querySelector('[data-offline-ocr] select[aria-label="OCR विकल्प"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,${JSON.stringify(arg)});e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 if(action==='retry')await c.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-offline-ocr] button')].find(b=>b.innerText.startsWith('केवल संदिग्ध'));if(!b||b.disabled)throw Error('Retry unavailable');b.click()})()`);
 if(action==='status'){
  const status=await c.evaluate(`(async()=>{const mode=document.querySelector('[data-offline-ocr]')?.dataset.offlineOcr||'erp',r=JSON.parse(localStorage.getItem('kauriram_'+mode+'_cloud_grid_last')||'null');const session=await new Promise((resolve,reject)=>{const req=indexedDB.open('KauriramOcrReview');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result;if(!db.objectStoreNames.contains('resume')){db.close();resolve(null);return}const tx=db.transaction('resume'),get=tx.objectStore('resume').get('grid:'+mode);get.onsuccess=()=>resolve(get.result);get.onerror=()=>reject(get.error);tx.oncomplete=()=>db.close();}});return {mode,at:r?.at,models:r?.models,coverage:r?.coverage,errors:r?.errors,partial:r?.partial,readings:r?.readings?.map(({hour,key,field,value,status,suggested})=>({hour,key,field,value,status,suggested})),gridVisible:!!document.querySelector('[data-daily-inline-grid]'),busy:!!document.querySelector('[data-offline-ocr] select')?.disabled,source:session?{id:session.id,at:session.at,imageBytes:session.image?.size,sourceBytes:session.source?.size,w:session.geometry?.w,h:session.geometry?.h,sourceWidth:session.geometry?.alignment?.sourceWidth,sourceHeight:session.geometry?.alignment?.sourceHeight}:null}})()`);
  await writeFile(`${dir}/phone-${status.mode}-status.json`,JSON.stringify(status,null,2));console.log(JSON.stringify({...status,readings:status.readings?.length},null,2));
  const shot=await c.send('Page.captureScreenshot');await writeFile(`${dir}/phone-status.png`,Buffer.from(shot.data,'base64'));process.exitCode=0;
 }else{
 const info=await c.evaluate(`(async()=>({title:document.title,body:(document.querySelector('[data-erp-grid-align]')||document.querySelector('[data-offline-ocr]')||document.body).innerText.slice(0,2400),buttons:[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length).map(b=>({text:b.innerText,disabled:b.disabled})),version:window.Capacitor?.nativePromise?await window.Capacitor.nativePromise('App','getInfo',{}):null}))()`);
 console.log(JSON.stringify({...info,buttons:info.buttons.filter(b=>b.text).slice(0,65).map(b=>b.text+(b.disabled?' [disabled]':''))},null,2));
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${dir}/phone-${action}.png`,Buffer.from(shot.data,'base64'));
 if(action==='inspect'||action==='restore')await writeFile(`${dir}/phone-${action}.json`,JSON.stringify(info,null,2));
 }
}finally{c.close()}

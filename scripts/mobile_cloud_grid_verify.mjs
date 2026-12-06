// Real installed APK UI. Source image is processed and requests sent on phone.
// Never checks the review/transfer checkbox, never applies or uploads data.
import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const provider=process.argv[2]||'gemini';
const requestedHours=process.argv[3]||'13';
if(!/^\d{1,2}(,\d{1,2})*$/.test(requestedHours))throw Error('Use comma-separated whole hours');
const prefix=process.argv[3]?`remaining-${provider}-${requestedHours.replaceAll(',','-')}`:`cloud-grid-${provider}`;
if(!['gemini','openrouter','groq'].includes(provider))throw Error('Choose Gemini or OpenRouter');
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
await mkdir(out,{recursive:true});
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const watchdog=setTimeout(()=>{console.error('Phone scan verification deadline');process.exit(1)},280000);watchdog.unref();
const click=text=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Button unavailable');b.click()})()`);
try{
 for(let n=0;n<80;n++){if(await c.evaluate(`typeof window.Capacitor?.nativePromise==='function'&&!!document.querySelector('button')`))break;await pause(250)}
 const info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);
 if(info.version!==version)throw Error('Wrong installed version');
 const before=await c.evaluate(`localStorage.getItem('erp_uploaded_2026-10-12')`);
 await c.evaluate(`window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>null)`);
 await click('☰');await pause(150);await click('Upload to ERP');await pause(600);
 if(process.argv[3]){await c.evaluate(`(()=>{const d=[...document.querySelectorAll('input[type=date]')].find(e=>!e.closest('[data-offline-ocr]'));if(!d)throw Error('ERP date missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(700)}
 await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="OCR विकल्प"]');s.value=${JSON.stringify(provider)};s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(250);
 const image=(await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg')).toString('base64');
 await c.evaluate(`(async()=>{const im=new Image();im.src='data:image/jpeg;base64,${image}';await im.decode();const src=document.createElement('canvas');src.width=Math.max(im.naturalWidth,im.naturalHeight);src.height=Math.min(im.naturalWidth,im.naturalHeight);const cx=src.getContext('2d');if(im.naturalWidth<im.naturalHeight){cx.translate(0,im.naturalWidth);cx.rotate(-Math.PI/2)}cx.drawImage(im,0,0);const box=document.createElement('canvas');box.width=Math.round(src.width*.925);box.height=Math.round(src.height*.467);box.getContext('2d').drawImage(src,src.width*.055,src.height*.198,src.width*.925,src.height*.467,0,0,box.width,box.height);const blob=await new Promise(r=>box.toBlob(r,'image/jpeg',.97));const dt=new DataTransfer();dt.items.add(new File([blob],'phone-grid-12-10-2026.jpg',{type:'image/jpeg'}));const input=document.querySelector('[data-offline-ocr] input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`,60000);
 await pause(1300);await click('फोटो में सिर्फ table है');await click('कोने मिले');for(let n=0;n<60;n++){if(await c.evaluate(`!![...document.querySelectorAll('button')].find(b=>b.innerText.includes('ग्रिड ठीक है'))`))break;await pause(250)}await click('ग्रिड ठीक है');await pause(500);
 await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');const h=p.querySelector('input[aria-label="Offline OCR hours"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(h,${JSON.stringify(requestedHours)});h.dispatchEvent(new Event('input',{bubbles:true}));const d=p.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(100);
 await click('भेजे जाने वाले बॉक्स का preview');await pause(100);
 const preview=await c.evaluate(`(async()=>{const i=document.querySelector('img[alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"]');await i.decode();const ca=document.createElement('canvas');ca.width=i.naturalWidth;ca.height=i.naturalHeight;const x=ca.getContext('2d');x.drawImage(i,0,0);const p=x.getImageData(0,0,ca.width,ca.height).data;let colored=0;for(let n=0;n<p.length;n+=4)if(Math.abs(p[n]-p[n+1])>2||Math.abs(p[n]-p[n+2])>2)colored++;return {uri:i.src,width:ca.width,height:ca.height,coloredPixels:colored}})()`);
 await writeFile(`${out}/${prefix}-preview.jpg`,Buffer.from(preview.uri.split(',')[1],'base64'));delete preview.uri;
 console.log({provider,info,preview});
 const start=Date.now();await click('② बॉक्स पढ़ें');
 let state;
 for(let n=0;n<450;n++){
   state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');const r=JSON.parse(localStorage.getItem('kauriram_erp_cloud_grid_last')||localStorage.getItem('kauriram_cloud_grid_last')||'null');return {result:r?.at>=${start-1000}?r:null,busy:p.querySelector('select').disabled,body:p.innerText}})()`);
   if(!state.busy)break;await pause(500);
 }
 const flags=await c.evaluate(`localStorage.getItem('erp_uploaded_2026-10-12')`);
 if(flags!==before)throw Error('Successful upload flags changed');
 const transferDisabled=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');return [...p.querySelectorAll('button')].find(b=>b.innerText.includes('जाँची readings'))?.disabled??true})()`);
 const result={installed:info,provider,ms:Date.now()-start,preview,...state,transferDisabled,uploadedHoursPreserved:flags===before};
 await writeFile(`${out}/${prefix}-phone.json`,JSON.stringify(result,null,2));
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/${prefix}-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({provider,ms:result.ms,busy:state.busy,filled:state.result?.readings.filter(r=>r.value!=='').length,total:state.result?.readings.length,models:state.result?.models,errors:state.result?.errors,tail:state.body.slice(-1000),transferDisabled,uploadedHoursPreserved:true});
 if(state.busy||!transferDisabled)process.exitCode=1;
}finally{clearTimeout(watchdog);c.close()}

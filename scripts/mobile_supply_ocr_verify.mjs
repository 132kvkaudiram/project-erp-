// Actual phone APK Supply Position OCR, without Apply or Appsavy submission.
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const provider=process.argv[2]||'openrouter',version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(t)}));if(!b||b.disabled)throw Error('Button unavailable '+${JSON.stringify(t)});b.click()})()`);
try{
 await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText==='रद्द करें / Cancel')?.click()})()`);
 await click('☰');await pause(100);await click('Supply Position');await pause(600);
 await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="OCR विकल्प"]');if(s){s.value=${JSON.stringify(provider)};s.dispatchEvent(new Event('change',{bubbles:true}));}else if(localStorage.getItem('ocr_scan_choice')!==${JSON.stringify(provider)})throw Error('Select requested provider in Daily/ERP settings first');for(const d of document.querySelectorAll('input[type=date]')){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))}})()`);await pause(300);
 const source=(await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg')).toString('base64');
 await c.evaluate(`(async()=>{const im=new Image();im.src='data:image/jpeg;base64,${source}';await im.decode();const src=document.createElement('canvas');src.width=Math.max(im.naturalWidth,im.naturalHeight);src.height=Math.min(im.naturalWidth,im.naturalHeight);const cx=src.getContext('2d');if(im.naturalWidth<im.naturalHeight){cx.translate(0,im.naturalWidth);cx.rotate(-Math.PI/2)}cx.drawImage(im,0,0);const ca=document.createElement('canvas');ca.width=src.width*.292;ca.height=src.height*.333;ca.getContext('2d').drawImage(src,src.width*.708,src.height*.667,src.width*.292,src.height*.333,0,0,ca.width,ca.height);const blob=await new Promise(r=>ca.toBlob(r,'image/png')),dt=new DataTransfer();dt.items.add(new File([blob],'12-oct-remarks.png',{type:'image/png'}));const input=[...document.querySelectorAll('input[type=file]')].find(e=>!e.closest('[data-offline-ocr]'));if(!input)throw Error('Remarks input missing');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`,60000);
 await pause(1400);await click('Full Photo');await pause(100);const start=Date.now();await click('Use Cropped');let state;
 for(let n=0;n<250;n++){state=await c.evaluate(`(()=>{const r=JSON.parse(localStorage.getItem('kauriram_remarks_last')||'null');return {result:r?.at>=${start-1000}?r:null,busy:[...document.querySelectorAll('button')].some(b=>b.innerText.includes('AI पढ़ रहा है')),body:document.body.innerText.slice(-15000)}})()`);if(state.result||n>8&&!state.busy)break;await pause(500)}
 await writeFile(`${out}/supply-${provider}-phone.json`,JSON.stringify({ms:Date.now()-start,...state},null,2));const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/supply-${provider}-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({provider,ms:Date.now()-start,events:state.result?.remarks.events,error:state.result?.remarks.__error,warnings:state.result?.remarks.__warnings,tail:state.body.slice(-500)});
}finally{c.close()}

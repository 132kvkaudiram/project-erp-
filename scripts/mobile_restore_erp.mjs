import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
import {writeFile} from 'node:fs/promises';
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);const c=await connectMobile();
try{
 await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText==='☰').click()})()`);await new Promise(r=>setTimeout(r,100));
 await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Upload to ERP')).click()})()`);await new Promise(r=>setTimeout(r,500));
 console.log(await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="OCR विकल्प"]');s.value='gemini';s.dispatchEvent(new Event('change',{bubbles:true}));const i=document.querySelector('input[type=date]');if(!i)throw Error('ERP date missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'2026-10-12');i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));return {date:i.value}})()`));
 await new Promise(r=>setTimeout(r,1000));
 const result=await c.evaluate(`(()=>{const key='erp_uploaded_2026-10-12',before=JSON.parse(localStorage.getItem(key)||'[]');const after=before.filter(h=>![13,14,15,16].includes(Number(h)));localStorage.setItem(key,JSON.stringify(after));return {clearedOnlyRejectedHours:before.filter(h=>[13,14,15,16].includes(Number(h))),kept:after,body:document.body.innerText.slice(-1500),dates:[...document.querySelectorAll('input[type=date]')].map(i=>i.value),inputs:[...document.querySelectorAll('input')].filter(i=>i.value==='79').length}})()`);
 await writeFile('verification/mobile-keys-1.3.50/restored-sap-input.json',JSON.stringify(result,null,2));console.log(result);
}finally{c.close()}

// Read the station's test image in the installed diagnostic APK. The upload
// and apply controls are never clicked. Restore the operator's reader choice.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const folder='verification/mobile-keys-1.3.101';
const providers=process.argv.includes('--coarena')?['coarena']:['euron','coarena'];
const hours=providers.length===1?[15]:[1,10,15];
await mkdir(folder,{recursive:true});
const serial='10BD4K01930007X';
const pid=execFileSync('adb',['-s',serial,'shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['-s',serial,'forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const phone=await connectMobile();
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const poll=async(expression,ms)=>{
 const deadline=Date.now()+ms;
 while(Date.now()<deadline){const result=await phone.evaluate(expression);if(result)return result;await pause(300)}
 throw Error('Phone check timed out');
};
const select=provider=>phone.evaluate(`(()=>{const el=document.querySelector('[data-offline-ocr="erp"] select[aria-label="OCR विकल्प"]');if(!el||el.disabled)throw Error('Reader unavailable');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(el,${JSON.stringify(provider)});el.dispatchEvent(new Event('change',{bubbles:true}));return [...el.options].map(o=>o.value)})()`);
const original=await phone.evaluate("localStorage.getItem('ocr_scan_choice')||'gemini'");
try{
 await phone.evaluate(`(()=>{const d=document.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 await pause(500);
 await phone.evaluate(`(async()=>{const matches=[...document.querySelectorAll('button[aria-pressed]')].filter(b=>/^\\d\\d/.test(b.innerText));if(matches.length!==24)throw Error('ERP hours not visible');for(const b of matches){const desired=${JSON.stringify(hours)}.includes(Number(b.innerText.slice(0,2)));if(desired!==(b.getAttribute('aria-pressed')==='true')){b.click();await new Promise(r=>setTimeout(r,35))}}})()`);
 const bytes=await readFile(new URL('../IMG_20261013_174816_1.jpg',import.meta.url));
 await phone.evaluate(`(()=>{const input=document.querySelector('[data-offline-ocr="erp"] input[type=file]'),dt=new DataTransfer();dt.items.add(new File([Uint8Array.from(atob('${bytes.toString('base64')}'),c=>c.charCodeAt(0))],'12-oct-test.jpg',{type:'image/jpeg'}));input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 const grid=await poll(`(()=>{const el=document.querySelector('[data-erp-grid-align]');return el?.querySelector('[data-grid-detection]')&&el.innerText.slice(-1200)})()`,40000);
 console.log(grid);
 const shot=await phone.send('Page.captureScreenshot');await writeFile(`${folder}/erp-grid.png`,Buffer.from(shot.data,'base64'));
 await phone.evaluate(`(()=>{const el=document.querySelector('[data-grid-manual-review] input');if(el&&!el.checked)el.click()})()`);
 await phone.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.startsWith('ग्रिड ठीक है'));if(!b||b.disabled)throw Error('Cannot confirm grid');b.click()})()`);
 for(const provider of providers){
  const options=await select(provider);assert(options.includes('coarena')&&options.includes('euron'));
  await pause(250);
  const start=Date.now();
  await phone.evaluate(`(()=>{const b=[...document.querySelectorAll('[data-offline-ocr="erp"] button')].find(b=>b.innerText.startsWith('3 · चुने ${hours.length} घंटे पढ़ें'));if(!b||b.disabled)throw Error('ERP reading button unavailable');b.click()})()`);
  await poll(`(()=>{const el=document.querySelector('[data-offline-ocr="erp"] select[aria-label="OCR विकल्प"]');return el&&!el.disabled})()`,230000);
  const result=await phone.evaluate(`(()=>{const r=JSON.parse(localStorage.getItem('kauriram_erp_cloud_grid_last')||'null');const test=r?.readings?.filter(x=>(x.hour===1&&x.key==='CUR_TFII')||(x.hour===10&&x.key==='CUR_GOEL')||(x.hour===15&&x.key==='CUR_TEHSIL')).map(x=>({key:x.key,hour:x.hour,value:x.value,status:x.status,raw:x.evidence?.map(e=>e.text)}));return {coverage:r?.coverage,errors:r?.errors,models:r?.models,hours:r?.hours,totalMs:r?.totalMs,test,numericZeros:Object.entries(r?.samples||{}).filter(([,s])=>s.numericZeroConfirmed).map(([id,s])=>({id,raw:s.raw})),review:r?.readings?.filter(x=>x.evidence?.some(e=>e.problem==='numeric-zero-review'||e.problem==='recheck-conflict')).map(x=>({hour:x.hour,key:x.key,status:x.status,value:x.value})),finished:!r?.checkpoint,provider:r?.provider}})()`);
  assert.equal(result.provider,provider);assert.deepEqual(result.hours,hours);assert(result.finished);
  result.wallMs=Date.now()-start;
  await writeFile(`${folder}/phone-${provider}${hours.length===1?'-zero':''}.json`,JSON.stringify(result,null,2));
  console.log(provider,JSON.stringify(result));
 }
}finally{
 try{await select(original)}catch{}
 phone.close();
}

// Recheck suspicious meter boxes in the installed APK; never Apply/save records.
import {readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const fields=['3 f_132_gola::import curr','3 f_132_gola::import diff','4 f_132_gola::export prev','4 f_132_gola::export curr'];
try{
 const start=Date.now();
 await c.evaluate(`(()=>{for(const name of ${JSON.stringify(fields)}){const input=[...document.querySelectorAll('input')].find(e=>e.getAttribute('aria-label')===name);if(!input)throw Error('Meter box missing '+name);Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}))}})()`);
 await pause(150);
 await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('केवल संदिग्ध बॉक्स'));if(!b||b.disabled)throw Error('Targeted retry unavailable');b.click()})()`);
 let state;
 for(let n=0;n<440;n++){
  state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]'),r=JSON.parse(localStorage.getItem('kauriram_daily_cloud_grid_last')||'null');return {busy:p.querySelector('select').disabled,result:r?.at>=${start-1000}?r:null,fields:[...p.querySelectorAll('input[aria-label]')].filter(e=>${JSON.stringify(fields)}.includes(e.getAttribute('aria-label'))).map(e=>({id:e.getAttribute('aria-label'),value:e.value,placeholder:e.placeholder})),body:p.innerText}})()`);
  if(!state.busy)break;await pause(500);
 }
 await writeFile(`${out}/daily-targeted-phone.json`,JSON.stringify({ms:Date.now()-start,clearedFields:fields,...state},null,2));
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/daily-targeted-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({ms:Date.now()-start,fields:state.fields,pages:state.result?.completedPages,errors:state.result?.errors,busy:state.busy});
}finally{c.close()}

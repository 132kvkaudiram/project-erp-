import {connectMobile} from './mobile_cdp.mjs';
import {readFile,writeFile} from 'node:fs/promises';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
try{
 const before=await c.evaluate(`localStorage.getItem('erp_uploaded_2026-10-12')`);
 const start=Date.now();
 await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]'),b=[...p.querySelectorAll('button')].find(b=>b.innerText.includes('केवल संदिग्ध'));if(!b||b.disabled)throw Error('Retry unavailable');b.click()})()`);
 let state;
 for(let n=0;n<450;n++){
  state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');return {busy:p.querySelector('select').disabled,result:JSON.parse(localStorage.getItem('kauriram_cloud_grid_last')||'null'),body:p.innerText,transferDisabled:[...p.querySelectorAll('button')].find(b=>b.innerText.includes('जाँची readings'))?.disabled}})()`);
  if(!state.busy)break;await pause(500);
 }
 const flags=await c.evaluate(`localStorage.getItem('erp_uploaded_2026-10-12')`);
 if(flags!==before||state.transferDisabled!==true||state.busy)throw Error('Retry review guard failed');
 const r={ms:Date.now()-start,...state,uploadedHoursPreserved:flags===before};
 await writeFile(`${out}/cloud-grid-openrouter-retry-phone.json`,JSON.stringify(r,null,2));
 const shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/cloud-grid-openrouter-retry-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({ms:r.ms,rechecked:state.result?.rechecked,filled:state.result?.readings.filter(c=>c.value!=='').length,total:state.result?.readings.length,attemptedPages:state.result?.attemptedPages,completedPages:state.result?.completedPages,errors:state.result?.errors,unread:state.result?.readings.filter(c=>c.value==='').map(c=>({key:c.key,status:c.status,raw:c.evidence.map(e=>({text:e.text,previous:e.previousRaw,latest:e.latestRaw}))})),missingPhases:state.result?.readings.filter(c=>c.phaseValues&&Object.keys(c.phaseValues).length<3).map(c=>({key:c.key,phaseValues:c.phaseValues})),transferDisabled:state.transferDisabled,uploadedHoursPreserved:true});
}finally{c.close()}

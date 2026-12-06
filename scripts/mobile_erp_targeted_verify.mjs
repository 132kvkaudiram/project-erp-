import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();try{
 // The photo's highlighted 64 was transcribed 161. Clear only that review
 // field, so the targeted pass rechecks it along with the held boxes.
 await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]'),el=p.querySelector('input[aria-label="13 CUR_BASGAON "]');if(el){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}))}const b=[...p.querySelectorAll('button')].find(b=>b.innerText.includes('केवल संदिग्ध'));if(!b||b.disabled)throw Error('No targeted recheck');b.click()})()`);
 const start=Date.now();let result;
 for(let i=0;i<420;i++){
  result=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="erp"]');return {busy:p.querySelector('select').disabled,result:JSON.parse(localStorage.getItem('kauriram_erp_cloud_grid_last')||'null'),status:p.querySelector('[role=status]')?.innerText}})()`);
  if(!result.busy)break;await new Promise(r=>setTimeout(r,500));
 }
 assert(!result.busy);const report={version,ms:Date.now()-start,...result,manuallyHeldForRecheck:'13 CUR_BASGAON:161 (photo highlighted64)',sapUpload:false};
 await writeFile(`${out}/new-photo-targeted-ocr.json`,JSON.stringify(report,null,2));
 const s=await c.send('Page.captureScreenshot');await writeFile(`${out}/new-photo-targeted-ocr.png`,Buffer.from(s.data,'base64'));
 console.log({ms:report.ms,filled:result.result?.readings.filter(c=>c.value!=='').length,total:result.result?.readings.length,errors:result.result?.errors,models:result.result?.models});
}finally{c.close()}

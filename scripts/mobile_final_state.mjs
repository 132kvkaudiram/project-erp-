import {connectMobile} from './mobile_cdp.mjs';
import {readFile,writeFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();try{
 await c.evaluate(`window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>null)`);
 const r=await c.evaluate(`(async()=>{const info=await window.Capacitor.nativePromise('App','getInfo',{});const last=JSON.parse(localStorage.getItem('kauriram_offline_grid_last')||'null');return {info,provider:localStorage.getItem('ocr_scan_choice'),uploadedHours:JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]'),offline:{at:last?.at,rows:last?.readings?.length,filled:last?.readings?.filter(r=>r.value!=='').length,reviewRequired:last?.readings?.filter(r=>r.value==='').length,networkRequests:last?.networkRequests,transferDisabled:[...document.querySelectorAll('[data-offline-ocr] button')].find(b=>b.innerText.includes('जाँची readings'))?.disabled}}})()`);
 if(r.info.version!==version)throw Error('Wrong installed APK version');if(r.uploadedHours.join(',')!=='13,14,15,16')throw Error('Successful upload flags changed');if(r.offline.networkRequests!==0||r.offline.transferDisabled===false)throw Error('Offline review guard failed');
 const shot=await c.send('Page.captureScreenshot');await writeFile(out+'/offline-final-ui.png',Buffer.from(shot.data,'base64'));await writeFile(out+'/final-device-state.json',JSON.stringify(r,null,2));console.log(r);
 await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText==='☰').click()})()`);await new Promise(r=>setTimeout(r,100));await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Daily Energy')).click()})()`);
}finally{c.close()}

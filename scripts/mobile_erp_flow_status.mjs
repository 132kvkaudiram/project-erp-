// Read-only ERP flow diagnostics. Never clicks buttons or sends SAP keys.
import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();try{
 const main=await c.evaluate(`(()=>{const snap=JSON.parse(localStorage.getItem('erp_last_scan_snap')||'null');return {title:document.title,body:document.body.innerText.slice(-15000),buttons:[...document.querySelectorAll('button')].map(b=>({text:b.innerText,disabled:b.disabled})).filter(b=>/Auto-Upload|रोकें|WebGUI|ERP/.test(b.text)),scan:snap?{date:snap.date,hours:snap.hours,stats:snap.stats}:null,uploaded:Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')).map(k=>[k,localStorage.getItem(k)]))}})()`);
 const targets=await(await fetch('http://127.0.0.1:9223/json')).json();const sapTargets=targets.filter(t=>t.url.includes('dashboard.upptcl.org'));
 const sap=[];
 for(const target of sapTargets){const s=await connectMobile({match:target.url});try{sap.push(await s.evaluate(`(()=>{const l=document.getElementById('ur-loading-box'),cs=l&&getComputedStyle(l);return {title:document.title,url:location.href,body:document.body?.innerText.slice(0,18000),frames:[...document.querySelectorAll('iframe')].map(f=>({id:f.id,name:f.name})),loading:!!(l&&l.offsetWidth>0&&cs.display!=='none'&&cs.visibility!=='hidden'&&Number(cs.opacity||1)>.1),fileInputs:document.querySelectorAll('input[type=file]').length}})()`));const shot=await s.send('Page.captureScreenshot');await writeFile(`${out}/erp-flow-sap-current.png`,Buffer.from(shot.data,'base64'));}finally{s.close()}}
 await writeFile(`${out}/erp-flow-current.json`,JSON.stringify({at:new Date().toISOString(),main,sap},null,2));
 console.log({main:{...main,body:main.body.slice(-5500)},sap});
}finally{c.close()}

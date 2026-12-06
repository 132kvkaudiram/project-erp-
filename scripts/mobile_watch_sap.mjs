// Read-only watcher; never starts a new upload or presses Execute.
import {readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const hour=Number(process.argv[2]||11),version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`,c=await connectMobile(),start=Date.now();
try{let last='';for(let n=0;n<600;n++){
 const main=await c.evaluate(`({body:document.body?.innerText.slice(-12000)||'',uploaded:JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]'),busy:[...document.querySelectorAll('button')].some(b=>b.innerText==='⏹ रोकें')})`);
 const targets=await(await fetch('http://127.0.0.1:9223/json')).json(),target=targets.find(t=>t.url.includes('dashboard.upptcl.org'));let sap;
 if(target){const s=await connectMobile({match:target.url});try{sap=await s.evaluate(`(()=>{const l=document.getElementById('ur-loading-box'),cs=l&&getComputedStyle(l);return {title:document.title,body:document.body?.innerText.slice(0,20000)||'',url:location.href,loading:!!(l&&l.offsetWidth>0&&cs.display!=='none'&&cs.visibility!=='hidden'&&Number(cs.opacity||1)>.1)}})()`);if(/Display logs/i.test(sap.title)){const shot=await s.send('Page.captureScreenshot');await writeFile(`${out}/hour-${hour}-sap-result.png`,Buffer.from(shot.data,'base64'));}}finally{s.close()}}
 const state={at:new Date().toISOString(),ms:Date.now()-start,main,sap};await writeFile(`${out}/hour-${hour}-watch.json`,JSON.stringify(state,null,2));
 const compact=JSON.stringify({busy:main.busy,uploaded:main.uploaded,title:sap?.title,loading:sap?.loading,sap:sap?.body.slice(0,750),app:main.body.split('\n').filter(l=>/SAP:|भेज|created|NATIVE|TCODE|EASY_ACCESS|UPLOAD_READY|OPEN_FILE|INJECT|EXECUTE|RESULT|Auto-Upload Error|Auto-Upload log/i.test(l)).slice(-9)});if(compact!==last){console.log(JSON.parse(compact));last=compact}
 if(main.uploaded.includes(hour)||n>10&&!main.busy)break;await new Promise(r=>setTimeout(r,1000));
}}finally{c.close()}

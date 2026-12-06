// Upload only the hours that the phone's real OCR successfully filled.
import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();
execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();
const version=JSON.parse(await readFile('package.json','utf8')).version;
const outDir=`verification/mobile-keys-${version}`;
await mkdir(outDir,{recursive:true});
try {
 await c.send('Page.enable');await c.send('Runtime.enable');
 const snapshot=JSON.parse(await readFile('verification/mobile-keys-1.3.48/upload-ocr-snapshot.json','utf8'));
 if(!snapshot||!Object.keys(snapshot.grid||{}).length)throw Error('No real OCR grid available');
 const hours=Object.keys(snapshot.grid).map(Number).filter(h=>Object.values(snapshot.grid[h]).some(cell=>cell?.s!=='const'&&cell?.v!==''&&cell?.v!==null)).sort((a,b)=>a-b);
 if(!hours.length)throw Error('No OCR-filled hours');
 await writeFile(`${outDir}/upload-ocr-snapshot.json`,JSON.stringify(snapshot,null,2));
 for(let h=1;h<=24;h++){
   await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>parseInt(b.innerText)===${h}&&b.title.includes('slot'));if(b&&b.classList.contains('bg-teal-700')!==${hours.includes(h)})b.click()})()`);
 }
 console.log({date:snapshot.date,hours,source:'phone APK OCR'});
 await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('⚡ Auto-Upload')&&!b.disabled);if(!b)throw Error('Auto-Upload disabled');b.click();return true})()`);
 let last='';const start=Date.now();
 for(let i=0;i<720;i++){
   const dialog=c.events.findLast(e=>e.method==='Page.javascriptDialogOpening');
   if(dialog&&!dialog.handled){
     dialog.handled=true;console.log({dialog:dialog.params.message});
     // Successful OCR hours are complete; do not approve unexpected warnings.
     await c.send('Page.handleJavaScriptDialog',{accept:false});
     throw Error('App requires review: '+dialog.params.message);
   }
   const state=await c.evaluate(`({body:document.body.innerText.split(String.fromCharCode(10)).filter(t=>/auto-upload शुरू|SAP:|Auto-Upload Error|पूरा हुआ|Measurement|Measuring document|created|Browser नहीं|नहीं खुला|अधूरा|फाइल.*readings/.test(t)).slice(0,15),busy:[...document.querySelectorAll('button')].some(b=>b.innerText==='⏹ रोकें')})`);
   const text=state.body.join(' | ');if(text!==last){console.log({ms:Date.now()-start,...state});last=text;}
   const targets=await(await fetch('http://127.0.0.1:9223/json')).json();
   const sap=targets.find(t=>t.url.includes('dashboard.upptcl.org'));
   if(sap){
     const s=await connectMobile({match:'https://dashboard.upptcl.org'});
     try{
       const view=await s.evaluate(`({title:document.title,body:document.body?.innerText.slice(0,8000)||'',upload:!!document.querySelector('input[type=file]')})`);
       await writeFile(`${outDir}/sap-live.json`,JSON.stringify(view,null,2));
       if(/Display logs/i.test(view.title)||/Measurement document .*created|Measuring document .*created/i.test(view.body)){
         const shot=await s.send('Page.captureScreenshot');await writeFile(`${outDir}/sap-upload-result.png`,Buffer.from(shot.data,'base64'));
         console.log({result:true,title:view.title,ms:Date.now()-start});break;
       }
     }finally{s.close()}
   }
   if(i>10&&!state.busy){await writeFile(`${outDir}/sap-upload-app-result.json`,JSON.stringify(state,null,2));if(!sap)break;}
   await new Promise(r=>setTimeout(r,1000));
 }
}finally{c.close()}

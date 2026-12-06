// Resume a saved PHONE OCR result through APK's review/transfer buttons, then
// use the normal phone SAP controller. Already accepted hours are never selected.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const hour=Number(process.argv[2]||11),version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
await mkdir(out,{recursive:true});
const source=JSON.parse(await readFile('verification/mobile-keys-1.3.57/remaining-day-source-review.json','utf8'));
if(![6,9,11].includes(hour))throw Error('Only source-photo-verified hours 6, 9 and 11 are supported by this diagnostic script.');
const readings=source.readings.filter(c=>c.hour===hour);
// Original phone-exported 01-12-132 source strip clearly shows 138 in B at
// 11:00. Model's weak confidence left that phase empty; human photo review
// supplies this one literal digit group, without changing the raw audit file.
const voltage=readings.find(c=>c.key==='V132');
if(hour===6){
 const c=readings.find(c=>c.key==='CUR_GAJPUR');c.value='39';c.phaseValues={46:'39',47:'39',48:'39'};c.status='edited';c.reason='';c.manualReview='39/39/39 verified from review-01-12-feeders-B.png';
 voltage.value='135';voltage.anchorCol=9;voltage.phaseValues={7:'134',8:'136',9:'135'};voltage.status='edited';voltage.reason='';voltage.manualReview='134/136/135 verified from review-01-12-132.png';
}
if(hour===11){voltage.phaseValues[9]='138';voltage.manualReview='B=138 verified from review-01-12-132.png';}
if(hour===9){
 for(const [key,value] of [['LOAD_TF1','10.6'],['LOAD_TF2','5.3']]){const c=readings.find(c=>c.key===key);c.value=value;c.status='edited';c.reason='';c.manualReview='Decimal verified from review-01-12-TF.png';}
 voltage.phaseValues={7:'136',8:'137',9:'135'};voltage.manualReview='R/Y/B verified from review-01-12-132.png';
}
if(readings.length!==20||readings.some(c=>c.value===''))throw Error('Reviewed hour incomplete');
const record={mode:'erp',provider:'openrouter',phaseMode:'all',readingDate:source.date,hours:[hour],readings,models:['dots-studio/dots-3-note-preview:free'],completedPages:0,totalMs:0,partial:false,at:Date.now(),restoredFrom:'all-phases-first-pass saved PHONE OCR; source photo reviewed'};
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=text=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Button unavailable: '+${JSON.stringify(text)});setTimeout(()=>b.click(),0)})()`);
try{
 await c.send('Page.enable');await c.send('Runtime.enable');
 const flags=await c.evaluate(`JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]')`);if(flags.includes(hour))throw Error('Hour already accepted; no duplicate upload');
 if(!await c.evaluate(`!![...document.querySelectorAll('button')].find(b=>b.innerText.includes('Upload to ERP'))`)){await click('☰');await pause(150)}
 await click('Upload to ERP');await pause(600);
 await c.evaluate(`(()=>{const d=[...document.querySelectorAll('input[type=date]')].find(e=>!e.closest('[data-offline-ocr]'));Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}));const s=document.querySelector('select[aria-label="OCR विकल्प"]');s.value='openrouter';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(800);
 await c.evaluate(`localStorage.setItem('kauriram_cloud_grid_last',${JSON.stringify(JSON.stringify(record))})`);
 await click('पिछली scan खोलें');await pause(400);
 const review=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');return {rows:p.querySelectorAll('tbody tr').length,text:p.innerText.slice(-1200)}})()`);if(review.rows<20)throw Error('Phone review missing');
 await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');const cb=[...p.querySelectorAll('input[type=checkbox]')].at(-1);if(!cb.checked)cb.click()})()`);await pause(100);await click('④ जाँची readings');await pause(600);
 for(let h=1;h<=24;h++)await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>parseInt(b.innerText)===${h}&&b.title.includes('slot'));if(b&&b.classList.contains('bg-teal-700')!==${h===hour})b.click()})()`);
 const snap=await c.evaluate(`JSON.parse(localStorage.getItem('erp_last_scan_snap')||'null')`);await writeFile(`${out}/reviewed-hour-${hour}-apk-import.json`,JSON.stringify({at:new Date().toISOString(),review,snap,beforeUploaded:flags},null,2));
 console.log({hour,action:'Reviewed readings imported; starting Push button'});
 await click('🚀 Push to ERP');const start=Date.now();let last='';
 for(let n=0;n<720;n++){
  const dialog=c.events.findLast(e=>e.method==='Page.javascriptDialogOpening'&&!e.handled);if(dialog){dialog.handled=true;await c.send('Page.handleJavaScriptDialog',{accept:false});throw Error('Unexpected review warning: '+dialog.params.message)}
  const state=await c.evaluate(`({body:document.body.innerText.slice(-7000),busy:[...document.querySelectorAll('button')].some(b=>b.innerText==='⏹ रोकें'),uploaded:JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]')})`);
  const compact=state.body.split('\n').filter(l=>/SAP:|RESULT|NAV|Auto-Upload Error|पहुंच|पहुँच|अपलोड|Upload|फ़ाइल|ब्राउज़र|loading|document/i.test(l)).slice(-10).join(' | ');if(compact!==last){console.log({ms:Date.now()-start,busy:state.busy,status:compact});last=compact}
  const targets=await(await fetch('http://127.0.0.1:9223/json')).json(),target=targets.find(t=>t.url.includes('dashboard.upptcl.org'));
  if(target){const s=await connectMobile({match:target.url});try{const sap=await s.evaluate(`({title:document.title,body:document.body?.innerText.slice(0,18000)||'',url:location.href})`);await writeFile(`${out}/hour-${hour}-sap-live.json`,JSON.stringify(sap,null,2));if(/Display logs/i.test(sap.title)){const shot=await s.send('Page.captureScreenshot');await writeFile(`${out}/hour-${hour}-sap-result.png`,Buffer.from(shot.data,'base64'));console.log({resultPage:true,title:sap.title,ms:Date.now()-start});}}finally{s.close()}}
  await writeFile(`${out}/hour-${hour}-app-live.json`,JSON.stringify({at:new Date().toISOString(),...state},null,2));
  if(state.uploaded.includes(hour)){console.log({acceptedHour:hour,uploaded:state.uploaded,ms:Date.now()-start});break}
  if(n>10&&!state.busy){console.log({stopped:true,ms:Date.now()-start});break}
  await pause(1000);
 }
}finally{c.close()}

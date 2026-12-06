// Scan paired Previous/Present readings on the actual APK; never transfer/save business data.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
const offline=process.argv.includes('--offline'),alignOnly=process.argv.includes('--align-only');
await mkdir(out,{recursive:true});
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(t)}));if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(t)});b.click()})()`);
const props=()=>c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');if(!p)return null;let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return {date:f?.memoizedProps?.selectedDate,existing:f?.memoizedProps?.existingReadings,body:p.innerText}})()`);
try{
 if(!await c.evaluate(`!!document.querySelector('[data-offline-ocr="daily"]')`)){await click('☰');await pause(80);await click('Daily Energy');await pause(400)}
 await c.evaluate(`(()=>{const d=document.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 let before;for(let n=0;n<180;n++){before=await props();if(before?.date==='2026-10-12'&&Object.keys(before.existing||{}).length===22)break;await pause(200)}
 assert.equal(before.date,'2026-10-12');assert.equal(Object.keys(before.existing).length,22);assert(!Object.values(before.existing).some(r=>r.prev===''||r.prev===null));assert(before.body.includes('दोनों कॉलम'));
 const image=(await readFile('IMG_20261013_174816_1.jpg')).toString('base64');
 await c.evaluate(`(async()=>{const im=new Image();im.src='data:image/jpeg;base64,${image}';await im.decode();const src=document.createElement('canvas');src.width=Math.max(im.naturalWidth,im.naturalHeight);src.height=Math.min(im.naturalWidth,im.naturalHeight);const cx=src.getContext('2d');if(im.naturalWidth<im.naturalHeight){cx.translate(0,im.naturalWidth);cx.rotate(-Math.PI/2)}cx.drawImage(im,0,0);const ca=document.createElement('canvas');ca.width=Math.round(src.width*.0557);ca.height=Math.round(src.height*.285);ca.getContext('2d').drawImage(src,src.width*.176,src.height*.7103,src.width*.0557,src.height*.285,0,0,ca.width,ca.height);const blob=await new Promise(r=>ca.toBlob(r,'image/png')),dt=new DataTransfer();dt.items.add(new File([blob],'12-oct-paired.png',{type:'image/png'}));const f=document.querySelector('[data-offline-ocr="daily"] input[type=file]');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 // A two-column crop deliberately has no full-form heading/signature. The
 // current UI asks the operator to confirm this explicit manual input type.
 for(let n=0;n<160;n++){const ready=await c.evaluate(`!!document.querySelector('[data-daily-grid-align]')&&!document.querySelector('[data-daily-grid-align] [role=status]')&&document.querySelector('[data-daily-grid-align]')?.innerText.includes('कॉलम साफ')`);if(ready)break;await pause(150)}
 await click('फोटो में सिर्फ दोनों reading कॉलम हैं');await click('लाइनें अपने-आप मिलाएँ');
 let alignment;for(let n=0;n<100;n++){alignment=await c.evaluate(`({text:document.querySelector('[data-daily-grid-align] [data-grid-detection]')?.innerText,error:document.querySelector('[data-daily-grid-align] [role=alert]')?.innerText})`);if(alignment.text||alignment.error)break;await pause(200)}
 assert(!alignment.error,alignment.error);assert(alignment.text,'Daily magnetic grid did not open');
 let shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/daily-paired-magnetic-grid.png`,Buffer.from(shot.data,'base64'));
 await click('ग्रिड ठीक है');await pause(250);
 let geometry;for(let wait=0;wait<80;wait++){geometry=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;for(let h=f.memoizedState;h;h=h.next){const v=h.memoizedState;if(v?.xs&&v?.ys)return {columns:v.xs.length-1,rows:v.ys.length-1,previousKeys:v.dailyPreviousKeys,physicalRows:v.dailyAlignment?.physicalRowCount,warpVersion:v.alignment?.warpVersion,weakLines:v.alignment?.weakLines,preserveEdges:v.preserveCellEdges}}})()`);if(geometry)break;await pause(100)}assert(geometry,"Daily rectification did not finish");assert.equal(geometry.columns,2);assert.equal(geometry.rows,22);assert.equal(geometry.previousKeys.length,0);assert.equal(geometry.physicalRows,25);assert(geometry.warpVersion>=4);assert(geometry.preserveEdges);
 await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]'),s=p.querySelector('select[aria-label="OCR विकल्प"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,${JSON.stringify(offline?'offline':'groq')});s.dispatchEvent(new Event('change',{bubbles:true}));})()`);await pause(150);
 if(alignOnly){
  assert.deepEqual((await props()).existing,before.existing);
  await writeFile(`${out}/daily-paired-alignment-phone.json`,JSON.stringify({version,geometry,alignment,applied:false,externalOcrRequests:0,existingReadingsUnchanged:true},null,2));console.log({version,geometry,alignment,alignOnly:true});
 }else if(offline){
  await c.send('Network.enable');const start=Date.now();await click('② बॉक्स पढ़ें');await pause(300);let state;
  for(let n=0;n<360;n++){state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');return {busy:p.querySelector('select').disabled,result:JSON.parse(localStorage.getItem('kauriram_daily_offline_grid_last')||'null'),status:p.querySelector('[role=status]')?.innerText,error:p.querySelector('[role=alert]')?.innerText}})()`);if(!state.busy)break;await pause(500)}
  assert(!state.busy);assert.equal(state.result?.readings.length,44);assert.equal(state.result.networkRequests,0);assert.deepEqual((await props()).existing,before.existing);
  const report={version,geometry,ms:Date.now()-start,...state,applied:false,existingReadingsUnchanged:true};
  await writeFile(`${out}/daily-offline-paired-phone.json`,JSON.stringify(report,null,2));
  const image=await c.send('Page.captureScreenshot');await writeFile(`${out}/daily-offline-paired-phone.png`,Buffer.from(image.data,'base64'));
  console.log({offline:true,ms:report.ms,filled:state.result.readings.filter(r=>r.value!=='').length,total:44,networkRequests:0,statuses:state.result.readings.reduce((a,r)=>(a[r.status]=(a[r.status]||0)+1,a),{}),applied:false});
 }else{
 await c.evaluate(`[...document.querySelectorAll('[data-offline-ocr="daily"] summary')].find(s=>s.innerText.includes('रंग, contrast')).parentElement.open=true`);await click('भेजे जाने वाले बॉक्स');await pause(100);
 const preview=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]'),svg=p.querySelector('[data-daily-inline-grid] svg'),img=p.querySelector('img[alt="Cloud को भेजे जाने वाले labelled grayscale बॉक्स"]'),box=img.parentElement;p.scrollIntoView({block:'start'});return {width:innerWidth,height:innerHeight,gridWidth:svg.getBoundingClientRect().width,gridHeight:svg.getBoundingClientRect().height,gridOverflow:svg.parentElement.scrollWidth-svg.parentElement.clientWidth,imageWidth:img.getBoundingClientRect().width,imageHeight:img.getBoundingClientRect().height,previewHeight:box.getBoundingClientRect().height,previewWidth:box.clientWidth,previewInnerScroll:box.scrollHeight>box.clientHeight,previewHorizontalOverflow:box.scrollWidth-box.clientWidth}})()`);
 if(preview.width<=640){assert(preview.gridHeight<=Math.min(preview.height*.44,360)+1);assert(preview.previewHeight<=Math.min(preview.height*.44,360)+1);assert(preview.gridOverflow<=2);assert(preview.imageWidth<=preview.width);assert(preview.imageWidth>=preview.previewWidth-2);assert(preview.previewInnerScroll);assert(preview.previewHorizontalOverflow<=2);}
 shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/daily-compact-preview.png`,Buffer.from(shot.data,'base64'));
 const phoneStart=await c.evaluate('Date.now()'),start=Date.now();await click('② बॉक्स पढ़ें');await pause(200);let state;
 for(let n=0;n<500;n++){
  state=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]'),r=JSON.parse(localStorage.getItem('kauriram_daily_cloud_grid_last')||'null');return {busy:p.querySelector('select').disabled,result:r?.at>=${phoneStart}?r:null,status:p.querySelector('[role=status]')?.innerText}})()`);
  if(!state.busy)break;await pause(500);
 }
 const after=await props();assert.deepEqual(after.existing,before.existing);assert(!state.busy);assert.equal(state.result?.readings.length,44);assert.equal(state.result.readings.filter(r=>r.field==='curr').length,22);assert.equal(state.result.readings.filter(r=>r.field==='prev').length,22);
 const report={version,date:before.date,geometry,alignment,preview,ms:Date.now()-start,...state,existingReadingsUnchanged:true,applied:false};await writeFile(`${out}/daily-paired-phone.json`,JSON.stringify(report,null,2));
 shot=await c.send('Page.captureScreenshot');await writeFile(`${out}/daily-paired-phone.png`,Buffer.from(shot.data,'base64'));
 console.log({version,geometry,ms:report.ms,filled:state.result.readings.filter(r=>r.value!=='').length,total:44,pages:state.result.completedPages,errors:state.result.errors,existingReadingsUnchanged:true});
 }
}finally{c.close()}

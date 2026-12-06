// Actual installed APK selection checks. No cloud OCR/Apply/SAP actions.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
await mkdir(out,{recursive:true});const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(t)}));if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(t)});b.click()})()`);
const shot=async name=>{const r=await c.send('Page.captureScreenshot');await writeFile(`${out}/${name}.png`,Buffer.from(r.data,'base64'))};
const props=()=>c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return f.memoizedProps.existingReadings})()`);
const alignment=()=>c.evaluate(`(()=>{const m=document.querySelector('[data-daily-grid-align]');if(!m)return null;let f=m[Object.keys(m).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;for(let s=f.memoizedState;s;s=s.next){const v=s.memoizedState;if(v?.xs&&v?.ys)return {columns:v.xs.length-1,rows:v.ys.length-1,w:v.w,h:v.h,xs:v.xs,ys:v.ys,source:[v.alignment.sourceWidth,v.alignment.sourceHeight],corners:v.alignment.corners,selectionKind:v.alignment.selectionKind,tableDetection:v.alignment.tableDetection,weak:v.alignment.weakLines,physicalRows:v.dailyAlignment.physicalRowCount,sampling:v.alignment.sampling,readBoth:v.dailyReadBoth,preserveEdges:v.preserveCellEdges}}return {manual:true,status:m.innerText,error:m.querySelector('[role=alert]')?.innerText,busy:!!m.querySelector('[role=status]')}})()`);
const loadPhoto=async(path,name,transform='original')=>{
 const bytes=await readFile(path);await c.evaluate(`(async()=>{const im=new Image();im.src='data:image/jpeg;base64,${bytes.toString('base64')}';await im.decode();let blob;
 if(${JSON.stringify(transform)}==='original')blob=await(await fetch(im.src)).blob();
 else {const ca=document.createElement('canvas'),mode=${JSON.stringify(transform)};if(mode==='rotate'){ca.width=im.naturalHeight;ca.height=im.naturalWidth;const cx=ca.getContext('2d');cx.translate(ca.width,0);cx.rotate(Math.PI/2);cx.drawImage(im,0,0)}else if(mode==='register'){const x=Math.round(im.naturalWidth*.05),y=Math.round(im.naturalHeight*.66);ca.width=Math.round(im.naturalWidth*.33);ca.height=im.naturalHeight-y;ca.getContext('2d').drawImage(im,x,y,ca.width,ca.height,0,0,ca.width,ca.height)}blob=await new Promise(r=>ca.toBlob(r,'image/png'))}
 const dt=new DataTransfer();dt.items.add(new File([blob],${JSON.stringify(name)},{type:blob.type}));const f=document.querySelector('[data-offline-ocr="daily"] input[type=file]');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 // React mounts the dialog before its preparation effect sets busy. Wait for
 // an actual detection result, not that brief initial empty manual surface.
 let state;for(let n=0;n<240;n++){state=await alignment();if(state&&(state.selectionKind||state.error||state.manual&&!state.busy&&/कॉलम साफ|एक से अधिक|सीमाएँ स्पष्ट|क्रम स्पष्ट/.test(state.status||'')))break;await pause(150)}return state;
};
const tap=async(row)=>{
 const p=await c.evaluate(`(()=>{const m=document.querySelector('[data-daily-grid-align]'),s=m.querySelector('[data-grid-surface]'),pane=m.querySelector('[data-grid-viewport]'),r=pane.getBoundingClientRect(),pt=s.createSVGPoint(),n=(a,i,k)=>Number(m.querySelector('[data-grid-line="'+a+':'+i+'"]').getAttribute(k));pt.x=(n('xs',0,'x1')+n('xs',1,'x1'))/2;pt.y=(n('ys',${row},'y1')+n('ys',${row+1},'y1'))/2;let q=pt.matrixTransform(s.getScreenCTM());pane.scrollLeft+=q.x-r.left-r.width/2;pane.scrollTop+=q.y-r.top-r.height/2;q=pt.matrixTransform(s.getScreenCTM());return {x:q.x,y:q.y}})()`);
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(100);
};
try{
 const info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(info.version,version);
 await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]')?.click()`);
 if(!await c.evaluate(`!!document.querySelector('[data-offline-ocr="daily"]')`)){await click('☰');await pause(80);await click('Daily Energy');await pause(350)}
 await c.evaluate(`(()=>{const d=document.querySelector('input[type=date]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 let before;for(let n=0;n<100;n++){before=await props();if(Object.keys(before||{}).length===22)break;await pause(150)}
 await c.evaluate(`(()=>{globalThis.__dailyTestNativeCalls=[];globalThis.__dailyOriginalNativePromise=window.Capacitor.nativePromise;window.Capacitor.nativePromise=function(plugin,method,args){__dailyTestNativeCalls.push({plugin,method});return __dailyOriginalNativePromise.call(this,plugin,method,args)}})()`);
 const start=Date.now(),full=await loadPhoto('IMG_20261013_174816_1.jpg','12-oct-full.jpg');
 assert.equal(full.selectionKind,'daily-previous-present-auto',JSON.stringify(full));assert.equal(full.columns,2);assert.equal(full.rows,22);assert.equal(full.physicalRows,25);assert(full.readBoth&&full.preserveEdges);assert.equal(full.sampling,'original-single-pass-cubic');
 assert(full.corners.every(p=>p.x>full.source[0]*.16&&p.x<full.source[0]*.245&&p.y>full.source[1]*.70),'Previous/Present must be below header and beforeDiff');
 const fullMs=Date.now()-start;await shot('daily-full-page-auto-grid');
 await writeFile(`${out}/daily-full-page-stage.json`,JSON.stringify({version,full,fullMs,stage:'full-page-before-other-cases'},null,2));
 const flat=await c.evaluate(`document.querySelector('[data-grid-photo]').getAttribute('href')`);await writeFile(`${out}/daily-full-page-flat.png`,Buffer.from(flat.split(',')[1],'base64'));
 await c.evaluate(`document.querySelector('[data-grid-inspect]').click()`);
 for(const row of [0,4,21]){await tap(row);assert.equal(await c.evaluate(`document.querySelectorAll('[data-grid-cell-original]').length`),2);assert.equal(await c.evaluate(`document.querySelectorAll('[data-grid-cell-flat]').length`),2);await shot(`daily-full-page-pair-${row}`);await click('✕ वापस');}
 const mobile=await c.evaluate(`({overflow:document.documentElement.scrollWidth-innerWidth,footer:document.querySelector('[data-grid-footer]').getBoundingClientRect().bottom<=innerHeight+1})`);assert.equal(mobile.overflow,0);assert(mobile.footer);
 await click('ग्रिड ठीक है');await pause(100);await click('बड़ा ग्रिड खोलें');await pause(100);assert.deepEqual((await alignment()).corners,full.corners);await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]').click()`);
 const register=await loadPhoto('IMG_20261013_174816_1.jpg','whole-energy-register.png','register');assert.equal(register.selectionKind,'daily-previous-present-auto',JSON.stringify(register));await shot('daily-register-auto-grid');await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]').click()`);
 const rotated=await loadPhoto('IMG_20261013_174816_1.jpg','sideways-full.png','rotate');assert.equal(rotated.selectionKind,'daily-previous-present-auto',JSON.stringify(rotated));await shot('daily-rotated-auto-grid');await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]').click()`);
 const partial=await loadPhoto('C:/Users/Sandeep/Downloads/IMG20261014161816.jpg','daily-cut-bottom.jpg');assert(partial.manual&&!partial.busy&&!partial.selectionKind,'Clipped register must require manual selection');
 const partialBlocked=await c.evaluate(`[...document.querySelectorAll('[data-grid-actions] button')].find(b=>b.innerText.includes('लाइनें अपने-आप')).disabled`);assert(partialBlocked);await shot('daily-partial-manual');await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]').click()`);
 assert.deepEqual(await props(),before);
 const calls=await c.evaluate(`__dailyTestNativeCalls`);assert(!calls.some(r=>['CapacitorHttp','Http'].includes(r.plugin)),'Selection must not call cloud');
 const report={version,info,full,fullMs,mobile,register,rotated,partial:{manual:true,untouchedSelectionBlocked:partialBlocked},nativeCalls:calls,existingReadingsUnchanged:true,applied:false,cloudRequests:0};
 await writeFile(`${out}/daily-full-page-phone.json`,JSON.stringify(report,null,2));console.log({version,fullMs,full:full.tableDetection,register:register.tableDetection,rotated:rotated.tableDetection,partialBlocked,cloudRequests:0});
}finally{await c.evaluate(`(()=>{if(globalThis.__dailyOriginalNativePromise)window.Capacitor.nativePromise=__dailyOriginalNativePromise;delete globalThis.__dailyOriginalNativePromise;delete globalThis.__dailyTestNativeCalls})()`).catch(()=>{});c.close()}

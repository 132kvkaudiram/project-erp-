// Actual APK UI only: open saved evidence, zoom/pan, close. Never OCR/apply/SAP.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {parseArgs} from 'node:util';
import {connectMobile} from './mobile_cdp.mjs';
const {values:arg}=parseArgs({options:{mode:{type:'string',default:'daily'},out:{type:'string'}}});
assert(['daily','erp'].includes(arg.mode));
const version=JSON.parse(await readFile('package.json','utf8')).version,out=arg.out||`verification/mobile-keys-${version}/zoom-${arg.mode}`;
await mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),panel=`[data-offline-ocr="${arg.mode}"]`,report={version,mode:arg.mode};
const click=async(selector)=>{await c.evaluate(`(()=>{const b=document.querySelector(${JSON.stringify(selector)});if(!b||b.disabled)throw Error('Missing control '+${JSON.stringify(selector)});b.click()})()`);await pause(150)};
const state=()=>c.evaluate(`(()=>{const v=document.querySelector('[data-image-zoom-viewer]'),img=v?.querySelector('[data-zoom-image]');return {open:!!v,transform:img?.style.transform,width:img?.naturalWidth,height:img?.naturalHeight,label:v?.querySelector('header')?.innerText,error:v?.querySelector('[role=alert]')?.innerText}})()`);
const waitImage=async()=>{for(let i=0;i<80;i++){const s=await state();if(s.width)return s;await pause(100)}throw Error('Zoom image failed to load')};
try{
 report.info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(report.info.version,version);
 if(!await c.evaluate(`!!document.querySelector(${JSON.stringify(panel)})`)){
  await c.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes('☰'))?.click()`);await pause(150);
  await c.evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.innerText.includes(${JSON.stringify(arg.mode==='daily'?'Daily Energy':'Upload to ERP')}))?.click()`);await pause(400);
 }
 if(!await c.evaluate(`!!document.querySelector('${panel} table [data-zoom-thumbnail]')`)){
  await c.evaluate(`Array.from(document.querySelector('${panel}').querySelectorAll('button')).find(b=>b.innerText.includes('पिछली scan खोलें'))?.click()`);await pause(700);
 }
 const inputs=()=>c.evaluate(`Array.from(document.querySelectorAll('${panel} table input')).map(i=>[i.getAttribute('aria-label'),i.value])`);
 report.readingsBefore=await inputs();assert(report.readingsBefore.length,'Saved result unavailable');
 report.thumbnailOverlayLabels=await c.evaluate(`Array.from(document.querySelectorAll('${panel} table [data-zoom-thumbnail]')).filter(b=>b.innerText.trim()).length`);assert.equal(report.thumbnailOverlayLabels,0,'Reading thumbnails must stay unobstructed');
 await c.evaluate(`(()=>{window.__zoomAudit={calls:0,native:window.Capacitor.nativePromise};window.Capacitor.nativePromise=function(plugin,method,args,...rest){if(plugin==='CapacitorHttp'&&/openrouter.ai|api.groq.com|generativelanguage.googleapis.com/.test(args?.url||''))__zoomAudit.calls++;return __zoomAudit.native.call(this,plugin,method,args,...rest)}})()`);
 await click(`${panel} table [data-zoom-thumbnail]`);report.opened=await waitImage();assert(report.opened.width>0&&!report.opened.error);
 await click('[data-image-zoom-viewer] [aria-label="Zoom in"]');report.plus=await state();assert(!report.plus.transform.endsWith('scale(1)'));
 await click('[data-image-zoom-viewer] [aria-label="Reset zoom"]');assert((await state()).transform.endsWith('scale(1)'));
 const rect=await c.evaluate(`(()=>{const r=document.querySelector('[data-zoom-stage]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:rect.x-25,y:rect.y},{x:rect.x+25,y:rect.y}]});
 await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x-55,y:rect.y},{x:rect.x+55,y:rect.y}]});
 await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(200);
 report.pinch=await state();assert(!report.pinch.transform.endsWith('scale(1)'));
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[rect]});
 await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:rect.x+40,y:rect.y+20}]});
 await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(200);report.pan=await state();assert.notEqual(report.pan.transform,report.pinch.transform);
 await click('[data-image-zoom-viewer] [aria-label="Zoom out"]');report.minus=await state();assert.notEqual(report.minus.transform,report.pan.transform);
 if(await c.evaluate(`!!document.querySelector('[data-zoom-context]')`)){
  await click('[data-zoom-context]');report.context=await waitImage();assert(report.context.label.includes('पूरी मूल फोटो'));
  await click('[data-zoom-context]');await waitImage();
 }
 await writeFile(`${out}/zoom.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 await click('[aria-label="Close zoom viewer"]');assert(!(await state()).open);
 await click(`${panel} table [data-zoom-thumbnail]`);await waitImage();
 await c.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await c.send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await pause(150);assert(!(await state()).open);
 assert.deepEqual(await inputs(),report.readingsBefore);report.readingsUnchanged=true;delete report.readingsBefore;
 report.ocrCalls=await c.evaluate('__zoomAudit.calls');assert.equal(report.ocrCalls,0);
}catch(e){report.error=e.message;process.exitCode=1;}
finally{
 await c.evaluate(`(()=>{document.querySelector('[aria-label="Close zoom viewer"]')?.click();if(window.__zoomAudit){window.Capacitor.nativePromise=__zoomAudit.native;delete window.__zoomAudit}})()`).catch(()=>{});
 await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log(JSON.stringify(report,null,2));
}

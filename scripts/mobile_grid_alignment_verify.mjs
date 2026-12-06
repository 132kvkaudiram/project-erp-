// Actual Android APK upload UI. No OCR request, transfer, or SAP upload.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=(label,aria=false)=>c.evaluate(`(()=>{const el=${aria?`document.querySelector('button[aria-label=${JSON.stringify(label)}]')`:`[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(label)}))`};if(!el||el.disabled)throw Error('Button unavailable: '+${JSON.stringify(label)});el.click()})()`);
const shot=async name=>{const s=await c.send('Page.captureScreenshot');await writeFile(`${out}/${name}.png`,Buffer.from(s.data,'base64'))};
const state=()=>c.evaluate(`(()=>{const m=document.querySelector('[data-erp-grid-align]'),s=m?.querySelector('svg'),p=m?.querySelector('[data-grid-viewport]');return {dialog:!!m,lines:m?.querySelectorAll('[data-grid-line]').length,corners:m?.querySelectorAll('[data-grid-corner]').length,photoTransform:m?.querySelector('[data-grid-photo]')?.getAttribute('transform'),gridFirst:m?.querySelector('[data-grid-line="xs:0"]')?.outerHTML,svgWidth:s?.getBoundingClientRect().width,scrollX:p?.scrollLeft,scrollY:p?.scrollTop,viewportHeight:p?.clientHeight,footerVisible:!!m&&m.querySelector('footer').getBoundingClientRect().bottom<=innerHeight+1,error:m?.querySelector('[role=alert]')?.innerText,body:m?.innerText.slice(-1400)}})()`);
try{
 await c.send('Network.enable');
 const info=await c.evaluate(`window.Capacitor.nativePromise('App','getInfo',{})`);assert.equal(info.version,version);
 await c.evaluate(`document.querySelector('button[aria-label="Close grid alignment"]')?.click()`);
 const before=await c.evaluate(`({uploaded:localStorage.getItem('erp_uploaded_2026-10-12'),snapshot:localStorage.getItem('erp_last_scan_snap'),busy:[...document.querySelectorAll('button')].some(b=>b.innerText==='⏹ रोकें')})`);assert(!before.busy,'Do not interrupt active SAP');
 await c.evaluate(`window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>null)`);await click('☰');await pause(100);await click('Upload to ERP');await pause(700);
 before.snapshot=await c.evaluate(`localStorage.getItem('erp_last_scan_snap')`);
 const image=(await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg')).toString('base64');
 await c.evaluate(`(async()=>{const blob=await(await fetch('data:image/jpeg;base64,${image}')).blob(),dt=new DataTransfer();dt.items.add(new File([blob],'12-oct-logsheet.jpg',{type:'image/jpeg'}));const input=document.querySelector('[data-offline-ocr] input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 for(let n=0;n<60;n++){if((await state()).lines===94)break;await pause(200)}await pause(300);
 const initial=await state();assert(initial.dialog&&initial.lines===94&&initial.corners===4);assert(initial.footerVisible&&initial.viewportHeight>180);await shot('grid-upload-immediate');
 await click('Nudge grid →',true);await pause(80);const shifted=await state();assert.notEqual(shifted.photoTransform,initial.photoTransform);assert.equal(shifted.gridFirst,initial.gridFirst);
 await click('Enlarge photo inside grid',true);await pause(80);const scaled=await state();assert.notEqual(scaled.photoTransform,shifted.photoTransform);assert.equal(scaled.gridFirst,initial.gridFirst);
 await click('Zoom in grid',true);await pause(100);const zoomed=await state();assert(zoomed.svgWidth>scaled.svgWidth);assert.equal(zoomed.photoTransform,scaled.photoTransform);
 const middle=await c.evaluate(`(()=>{const r=document.querySelector('[data-grid-viewport]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 const swipe=async(dx,dy)=>{await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[middle]});await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:middle.x+dx,y:middle.y+dy}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(80)};
 await swipe(12,10);const photoDragged=await state();assert.notEqual(photoDragged.photoTransform,zoomed.photoTransform);assert.equal(photoDragged.gridFirst,zoomed.gridFirst);
 await click('↔ फोटो मिलाएँ');await swipe(-30,-20);const panned=await state();assert.equal(panned.photoTransform,photoDragged.photoTransform);assert(panned.scrollX!==photoDragged.scrollX||panned.scrollY!==photoDragged.scrollY);await click('✋ स्क्रीन खिसकाएँ');
 await click('पूरी logsheet का जाल');await pause(80);
 await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="Selected table corner"]');s.value='0';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(150);
 const p=await c.evaluate(`(()=>{const e=document.querySelector('[data-grid-corner="0"]'),r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+4,y:p.y+3}]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(100);const dragged=await state();assert.notEqual(dragged.gridFirst,initial.gridFirst);await shot('grid-corner-touch-adjusted');
 // Restore the known table guide before testing the complete handoff.
 await click('पूरी logsheet का जाल');await click('कोने मिले — खाने मिलाएँ');
 for(let n=0;n<100;n++){if(await c.evaluate(`!!document.querySelector('select[aria-label="Grid line direction"]')`))break;await pause(200)}
 const rectified=await state();assert.equal(rectified.lines,94);assert.equal(rectified.corners,0);assert(!rectified.error,rectified.error);await shot('grid-rectified-lines');
 const xBefore=await c.evaluate(`document.querySelector('[data-grid-line="xs:1"]').getAttribute('x1')`);await click('Nudge grid →',true);const xAfter=await c.evaluate(`document.querySelector('[data-grid-line="xs:1"]').getAttribute('x1')`);assert.equal(Number(xAfter),Number(xBefore)+1);
 await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="Grid line direction"]');s.value='ys';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(80);
 const yBefore=await c.evaluate(`document.querySelector('[data-grid-line="ys:1"]').getAttribute('y1')`);await click('Nudge grid ↓',true);const yAfter=await c.evaluate(`document.querySelector('[data-grid-line="ys:1"]').getAttribute('y1')`);assert.equal(Number(yAfter),Number(yBefore)+1);
 await click('ग्रिड ठीक है — आगे बढ़ें');await pause(300);
 const handoff=await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]'),s=p.querySelector('svg'),ls=[...s.querySelectorAll('line')];return {dialog:!!document.querySelector('[data-erp-grid-align]'),x:ls[0].getAttribute('x1'),y:ls[63].getAttribute('y1'),scanEnabled:![...p.querySelectorAll('button')].find(b=>b.innerText.includes('② बॉक्स पढ़ें')).disabled,uploaded:localStorage.getItem('erp_uploaded_2026-10-12'),snapshot:localStorage.getItem('erp_last_scan_snap')}})()`);assert(!handoff.dialog&&handoff.scanEnabled);assert.equal(Number(handoff.x),Number(xAfter));assert.equal(Number(handoff.y),Number(yAfter));assert.equal(handoff.uploaded,before.uploaded);assert.equal(handoff.snapshot,before.snapshot);
 await click('बड़ा ग्रिड खोलें');await pause(200);const reopened=await state();assert(reopened.dialog&&reopened.lines===94&&reopened.corners===0);await shot('grid-reopened-fullscreen');
 await c.send('Emulation.setDeviceMetricsOverride',{width:915,height:412,deviceScaleFactor:1,mobile:true});await pause(300);const landscape=await state();assert(landscape.footerVisible&&landscape.viewportHeight>=130);await shot('grid-landscape-viewport');await c.send('Emulation.clearDeviceMetricsOverride');await pause(150);
 const requests=c.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>e.params.request.url).filter(u=>/generativelanguage|openrouter.ai|opencode.ai/.test(u));assert.equal(requests.length,0);
 const report={version,info,initial,shifted,scaled,zoomed,photoDragged,panned,dragged,rectified,handoff:{...handoff,uploaded:JSON.parse(handoff.uploaded),snapshot:undefined},reopened,landscape,externalOcrRequests:requests.length,readingsTransferred:false,sapUpload:false};await writeFile(`${out}/grid-alignment-phone.json`,JSON.stringify(report,null,2));console.log({version,passed:true,lines:94,photoScaleAndMove:true,cornerTouch:true,viewZoom:true,screenPan:true,manualLinesPreserved:true,reopen:true,landscapeViewport:true,externalOcrRequests:0,sapUpload:false});
}finally{try{await c.send('Emulation.clearDeviceMetricsOverride')}catch{}c.close()}

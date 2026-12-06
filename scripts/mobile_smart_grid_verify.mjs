// Runs after mobile_auto_grid_verify on the actual Android WebView. No OCR/API or SAP write.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=label=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(label)}));if(!b||b.disabled)throw Error('Button unavailable: '+${JSON.stringify(label)});b.click()})()`);
const shot=async name=>{const r=await c.send('Page.captureScreenshot');await writeFile(`${out}/${name}.png`,Buffer.from(r.data,'base64'))};
const state=()=>c.evaluate(`(()=>{const m=document.querySelector('[data-erp-grid-align]'),p=m?.querySelector('[data-grid-viewport]'),f=m?.querySelector('footer');return {hours:m?.querySelector('[data-grid-hours-summary]')?.innerText,rows:[...m.querySelectorAll('[data-grid-selected-row]')].map(e=>Number(e.dataset.gridSelectedRow)),muted:m.querySelectorAll('[data-grid-unselected-row]').length,issues:m.querySelector('[data-grid-review]')?.innerText,lines:m.querySelectorAll('[data-grid-line]').length,viewportHeight:p?.clientHeight,overflow:document.documentElement.scrollWidth-innerWidth,footerVisible:f?.getBoundingClientRect().bottom<=innerHeight+1,error:m?.querySelector('[role=alert]')?.innerText}})()`);
const tapCell=async(col,row)=>{
 const p=await c.evaluate(`(()=>{const m=document.querySelector('[data-erp-grid-align]'),s=m.querySelector('[data-grid-surface]'),pane=m.querySelector('[data-grid-viewport]'),r=pane.getBoundingClientRect(),pt=s.createSVGPoint();const n=(a,i,k)=>Number(m.querySelector('[data-grid-line="'+a+':'+i+'"]').getAttribute(k));pt.x=(n('xs',${col},'x1')+n('xs',${col+1},'x1'))/2;pt.y=(n('ys',${row},'y1')+n('ys',${row+1},'y1'))/2;let v=pt.matrixTransform(s.getScreenCTM());pane.scrollLeft+=v.x-r.left-r.width/2;pane.scrollTop+=v.y-r.top-r.height/2;v=pt.matrixTransform(s.getScreenCTM());return {x:v.x,y:v.y}})()`);
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(200);
};
try{
 await c.send('Network.enable');
 const before=await c.evaluate(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').map(k=>[k,localStorage.getItem(k)])))`);
 await click('बड़ा ग्रिड खोलें');await pause(300);
 const initial=await state();assert.deepEqual(initial.rows,[6,7,8,9,10,11,12,13]);assert.equal(initial.muted,20);assert.equal(initial.lines,94);assert(initial.footerVisible&&initial.viewportHeight>150);assert.equal(initial.overflow,0);
 await c.evaluate(`document.querySelector('[data-grid-focus-hours]').click()`);await pause(100);await shot('smart-grid-selected-hours');
 await c.evaluate(`document.querySelector('[data-grid-review-next]').click()`);await pause(100);assert(await c.evaluate(`!!document.querySelector('[data-grid-issue-marker]')`));
 await c.evaluate(`document.querySelector('[data-grid-inspect]').click()`);await tapCell(16,6);
 const oil=await c.evaluate(`(()=>{const m=document.querySelector('[data-grid-cell-review]');return {text:m?.innerText,raw:!!m?.querySelector('[data-grid-cell-original]'),flat:!!m?.querySelector('[data-grid-cell-flat]'),overflow:m?.scrollWidth>innerWidth}})()`);
 assert(oil.raw&&oil.flat);assert(oil.text.includes('63 MVA • OIL')&&oil.text.includes('7 बजे'));assert(!oil.overflow);await shot('smart-grid-original-oil');await click('✕ वापस');await pause(80);
 await tapCell(17,7);assert((await c.evaluate(`document.querySelector('[data-grid-cell-review]').innerText`)).includes('63 MVA • MW'));await shot('smart-grid-original-mw');await click('✕ वापस');await pause(100);
 // Deliberately compress a boundary through the real line editor. Confirm must hold it.
 await c.evaluate(`(()=>{const m=document.querySelector('[data-erp-grid-align]');for(const s of m.querySelectorAll('details'))s.open=true;const s=m.querySelector('[aria-label="Selected grid line"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'16');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(100);
 await c.evaluate(`(()=>{const b=document.querySelector('[aria-label="Nudge grid ←"]');for(let n=0;n<200;n++)b.click()})()`);await pause(120);await click('ग्रिड ठीक है');await pause(100);const blocked=await state();assert(blocked.error?.includes('सँकरे'));await shot('smart-grid-narrow-cell-block');
 await c.evaluate(`document.querySelector('[data-grid-reset-lines]').click()`);await pause(100);assert(!(await state()).error);await c.evaluate(`document.querySelectorAll('[data-erp-grid-align] details').forEach(d=>d.open=false)`);
 await c.send('Emulation.setDeviceMetricsOverride',{width:915,height:412,deviceScaleFactor:1,mobile:true});await pause(200);const landscape=await state();assert(landscape.footerVisible&&landscape.viewportHeight>=100);await shot('smart-grid-landscape');await c.send('Emulation.clearDeviceMetricsOverride');await pause(100);
 await click('ग्रिड ठीक है');await pause(100);
 const after=await c.evaluate(`JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').map(k=>[k,localStorage.getItem(k)])))`);assert.equal(after,before);
 const requests=c.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>e.params.request.url).filter(u=>/generativelanguage|openrouter\.ai|api\.groq|opencode\.ai/.test(u));assert.equal(requests.length,0);
 const report={version,photo:'IMG20261014161816.jpg',initial,oil,blocked:!!blocked.error,reset:true,landscape,sourceCellReview:true,externalOcrRequests:0,businessRecordsUnchanged:true,sapUpload:false};await writeFile(`${out}/smart-grid-phone.json`,JSON.stringify(report,null,2));console.log(report);
}finally{try{await c.send('Emulation.clearDeviceMetricsOverride')}catch{}c.close()}

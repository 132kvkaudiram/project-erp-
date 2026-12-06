// Run after mobile_daily_paired_verify --align-only; actual APK, no API or saved reading writes.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=t=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(t)}));if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(t)});b.click()})()`);
const shot=async name=>{const r=await c.send('Page.captureScreenshot');await writeFile(`${out}/${name}.png`,Buffer.from(r.data,'base64'))};
const props=()=>c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr="daily"]');let f=p[Object.keys(p).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return f.memoizedProps.existingReadings})()`);
try{
 await c.send('Network.enable');const before=await props();await click('बड़ा ग्रिड खोलें');await pause(200);
 const tap=async(col,row)=>{
  const p=await c.evaluate(`(()=>{const m=document.querySelector('[data-daily-grid-align]'),s=m.querySelector('svg'),pane=m.querySelector('[data-grid-viewport]'),r=pane.getBoundingClientRect(),p=s.createSVGPoint(),n=(a,i,k)=>Number(m.querySelector('[data-grid-line="'+a+':'+i+'"]').getAttribute(k));p.x=(n('xs',${col},'x1')+n('xs',${col+1},'x1'))/2;p.y=(n('ys',${row},'y1')+n('ys',${row+1},'y1'))/2;let q=p.matrixTransform(s.getScreenCTM());pane.scrollLeft+=q.x-r.left-r.width/2;pane.scrollTop+=q.y-r.top-r.height/2;q=p.matrixTransform(s.getScreenCTM());return {x:q.x,y:q.y}})()`);
  await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await pause(150);
 };
 await c.evaluate(`document.querySelector('[data-grid-inspect]').click()`);await tap(0,0);
 const preview=await c.evaluate(`(()=>{const m=document.querySelector('[data-grid-cell-review]');return {paired:!!m?.querySelector('[data-grid-paired-review]'),raw:m?.querySelectorAll('[data-grid-cell-original]').length,flat:m?.querySelectorAll('[data-grid-cell-flat]').length,text:m?.innerText,overflow:m?.scrollWidth-innerWidth}})()`);
 assert(preview.paired&&preview.raw===2&&preview.flat===2);assert.equal(preview.overflow,0);assert(preview.text.includes('Previous')&&preview.text.includes('Present'));await shot('daily-smart-paired-original');await click('✕ वापस');await pause(100);
 // Use the actual row nudge to simulate a boundary put on the next line.
 await c.evaluate(`(()=>{const m=document.querySelector('[data-daily-grid-align]');m.querySelectorAll('details').forEach(d=>d.open=true);const s=m.querySelector('[aria-label="Grid line direction"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'ys');s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(80);
 await c.evaluate(`(()=>{const b=document.querySelector('[aria-label="Nudge grid ↑"]');for(let n=0;n<200;n++)b.click()})()`);await pause(100);await click('ग्रिड ठीक है');await pause(80);const blocked=await c.evaluate(`document.querySelector('[data-daily-grid-align] [role=alert]')?.innerText`);assert(blocked?.includes('सँकरे'));
 await c.evaluate(`document.querySelector('[data-grid-reset-lines]').click()`);await pause(80);const reset=await c.evaluate(`({columns:document.querySelectorAll('[data-grid-line^="xs:"]').length-1,rows:document.querySelectorAll('[data-grid-line^="ys:"]').length-1,error:document.querySelector('[data-daily-grid-align] [role=alert]')?.innerText})`);assert.equal(reset.columns,2);assert.equal(reset.rows,22);assert(!reset.error);
 await c.evaluate(`document.querySelectorAll('[data-daily-grid-align] details').forEach(d=>d.open=false)`);await shot('daily-smart-grid');await click('ग्रिड ठीक है');await pause(100);assert.deepEqual(await props(),before);
 const requests=c.events.filter(e=>e.method==='Network.requestWillBeSent').map(e=>e.params.request.url).filter(u=>/generativelanguage|openrouter\.ai|api\.groq|opencode\.ai/.test(u));assert.equal(requests.length,0);
 const report={version,preview,narrowCellBlocked:true,reset,existingReadingsUnchanged:true,externalOcrRequests:0,applied:false};await writeFile(`${out}/daily-smart-grid-phone.json`,JSON.stringify(report,null,2));console.log(report);
}finally{c.close()}

// Requires an actual Daily photo aligned by mobile_photo_suite_verify first.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/magnifier`;await mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),report={version,applied:false,corners:[]};
const click=async selector=>{await c.evaluate(`document.querySelector(${JSON.stringify(selector)}).click()`);await pause(150)};
const button=async text=>{await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Missing '+${JSON.stringify(text)});b.click()})()`);await pause(150)};
const lens=()=>c.evaluate(`(()=>{const m=document.querySelector('[data-grid-magnifier]'),s=m?.querySelector('svg'),box=s?.viewBox.baseVal;return {x:Number(m?.dataset.focusX),y:Number(m?.dataset.focusY),kind:m?.dataset.focusKind,centre:box?{x:box.x+box.width/2,y:box.y+box.height/2}:null,point:!!m?.querySelector('[data-grid-magnifier-point]'),overflow:document.documentElement.scrollWidth-innerWidth}})()`);
try{
 await button('बड़ा ग्रिड खोलें');await click('[data-grid-source-corners]');await pause(250);
 for(let i=0;i<4;i++){
  const p=await c.evaluate(`(()=>{const s=document.querySelector('[data-grid-surface]'),circle=document.querySelector('[data-grid-corner="${i}"] circle'),p=s.createSVGPoint();p.x=+circle.getAttribute('cx');p.y=+circle.getAttribute('cy');const q=p.matrixTransform(s.getScreenCTM());return {x:q.x,y:q.y}})()`);
  await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:p.x+7,y:p.y+5}]});await pause(120);
  const during=await lens();assert(during.point&&during.kind==='corner');assert(Math.abs(during.centre.x-during.x)<.01&&Math.abs(during.centre.y-during.y)<.01);
  const actual=await c.evaluate(`(()=>{const p=document.querySelector('[data-grid-corner="${i}"] [data-grid-corner-point]');return {x:+p.getAttribute('cx'),y:+p.getAttribute('cy')}})()`);assert(Math.hypot(actual.x-during.x,actual.y-during.y)<.01);
  await c.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});report.corners.push({index:i,...during});
  await writeFile(`${out}/corner-${i+1}.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 }
 await click('[aria-label="Close grid alignment"]');await button('बड़ा ग्रिड खोलें');
 await c.evaluate(`(()=>{const m=document.querySelector('[data-daily-grid-align]');m.querySelectorAll('details').forEach(d=>d.open=true);const e=m.querySelector('[aria-label="Grid line direction"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(e,'xs');e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(100);await click('[aria-label="Nudge grid →"]');report.line=await lens();assert(report.line.point&&report.line.kind==='line');assert.equal(report.line.overflow,0);
 await writeFile(`${out}/line.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}finally{await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]')?.click()`).catch(()=>{});await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log(report)}

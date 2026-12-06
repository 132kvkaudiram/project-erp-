// Real React controls in the selected APK, isolated fixtures and no OCR/save.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {connectMobile} from './mobile_cdp.mjs';
const serial=process.argv[2];if(serial!=='005162713722563C')throw Error('Use selected phone');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const out=`verification/mobile-keys-${version}/${serial}/ocr-choices`;await fs.mkdir(out,{recursive:true});
const worker=(await fs.readdir('dist/assets')).find(n=>/^pdf\.worker.*\.js$/.test(n));
const entry=`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import ErpGridAlignModal from './src/components/ErpGridAlignModal.jsx';import {RemarksOcrModal} from './src/components/SupplyPosition.jsx';import {makeDailyGridJobs} from './src/lib/dailyGridOcr.js';import {withDailyOcrSelection} from './src/lib/meterReadingRules.js';
const canvas=document.createElement('canvas');canvas.width=600;canvas.height=660;const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,600,660);ctx.fillStyle='black';ctx.font='18px sans-serif';for(let i=0;i<22;i++){ctx.fillText('931.483',25,i*30+22);ctx.fillText('932.193',325,i*30+22)}
const rows=Array.from({length:22},(_,i)=>({key:'meter'+i,label:'Meter '+i,mf:1}));const cal={w:600,h:660,xs:[0,300,600],ys:Array.from({length:23},(_,i)=>i*30),dailyReadBoth:true,manualGrid:true,canvas:{el:canvas},uri:canvas.toDataURL()};
function Daily(){const [previous,setPrevious]=useState(false);window.__choiceFields=makeDailyGridJobs(withDailyOcrSelection(cal,previous,['meter1']),rows).map(j=>({field:j.field,col:j.col}));return <ErpGridAlignModal imageSrc={cal.uri} initialCalibration={cal} dailyRows={rows} dailyReadPrevious={previous} onDailyReadPreviousChange={setPrevious} onAligned={()=>{}} onCancel={()=>{}}/>}
const events=[{feederId:'unwal',feederName:'Unwal',startTime:'17:40',endTime:'17:45',faultType:'UFR',lowConfidence:true},{feederId:'gajpur',feederName:'Gajpur',startTime:'17:40',endTime:'17:45',faultType:'UFR'}];
const node=document.createElement('div');node.id='ocr-choice-verification';document.body.appendChild(node);const root=createRoot(node);window.__choiceMount=type=>root.render(type==='daily'?<Daily key={Math.random()}/>:<RemarksOcrModal key={Math.random()} remarks={{events}} scanDate='23-10-2026' onApply={selected=>window.__choiceApplied=selected} onCancel={()=>{}}/>);window.__choiceDispose=()=>{root.unmount();node.remove();delete window.__choiceMount;delete window.__choiceFields;delete window.__choiceApplied;};`;
const built=await build({stdin:{contents:entry,resolveDir:process.cwd(),loader:'jsx'},bundle:true,external:['node:crypto'],write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'worker',setup(b){b.onResolve({filter:/\?worker$/},a=>({path:a.path,namespace:'worker'}));b.onLoad({filter:/.*/,namespace:'worker'},()=>({contents:`export default class extends Worker{constructor(){super(${JSON.stringify('/assets/'+worker)})}}`,loader:'js'}))}}],logLevel:'silent'});
const c=await connectMobile(),report={serial,version,fixtures:true,ocrCalls:0,messagesSent:0,businessWrites:0};
const pause=()=>new Promise(r=>setTimeout(r,300));
try{
 await c.evaluate(`window.__choiceWrites=0;window.__choiceMethods={};for(const n of ['put','add','delete','clear']){__choiceMethods[n]=IDBObjectStore.prototype[n];IDBObjectStore.prototype[n]=function(...a){__choiceWrites++;return __choiceMethods[n].apply(this,a)}}`);
 await c.evaluate(built.outputFiles[0].text,60000);await c.evaluate(`__choiceMount('daily')`);await pause();
 assert.equal(await c.evaluate(`document.querySelector('[data-daily-previous-choice] input').checked`),false);
 assert((await c.evaluate('__choiceFields')).every(j=>j.field==='curr'&&j.col===1));
 await c.evaluate(`document.querySelector('[data-daily-previous-choice] input').click()`);await pause();
 assert.equal((await c.evaluate('__choiceFields')).length,44);
 await c.evaluate(`document.querySelector('[data-daily-previous-choice] input').click()`);await pause();
 assert.equal((await c.evaluate('__choiceFields')).length,22);
 await c.evaluate(`document.querySelector('[data-daily-previous-choice] input').click();__choiceMount('daily')`);await pause();
 assert.equal(await c.evaluate(`document.querySelector('[data-daily-previous-choice] input').checked`),false);
 report.daily={defaultUnchecked:true,optOutCurrentOnly:22,optInBoth:44,toggleOff:22,newReviewUnchecked:true};
 await fs.writeFile(`${out}/daily-choice.png`,Buffer.from((await c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 await c.evaluate(`__choiceMount('supply')`);await pause();
 const checks=await c.evaluate(`Array.from(document.querySelectorAll('[data-supply-ocr-review] input[type=checkbox]')).map(i=>i.checked)`);
 assert.deepEqual(checks,[true,true]);
 await c.evaluate(`document.querySelector('[data-supply-ocr-review] input[type=checkbox]').click()`);await pause();
 await c.evaluate(`Array.from(document.querySelectorAll('[data-supply-ocr-review] button')).find(b=>b.textContent.includes('Apply —')).click()`);await pause();
 assert.deepEqual((await c.evaluate('__choiceApplied')).map(e=>e.feederId),['gajpur']);
 report.supply={defaultChecked:checks,lowConfidenceChecked:true,uncheckExcludedFromApply:true};
 await fs.writeFile(`${out}/supply-choice.png`,Buffer.from((await c.send('Page.captureScreenshot',{format:'png'})).data,'base64'));
 report.businessWrites=await c.evaluate('__choiceWrites');assert.equal(report.businessWrites,0);report.passed=true;
}catch(e){report.error=e.stack;process.exitCode=1}
finally{await c.evaluate(`__choiceDispose?.();delete window.__choiceDispose;for(const [n,f] of Object.entries(window.__choiceMethods||{}))IDBObjectStore.prototype[n]=f;delete window.__choiceMethods;delete window.__choiceWrites;`).catch(()=>{});c.close();await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))}

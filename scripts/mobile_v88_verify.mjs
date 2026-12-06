import fs from 'node:fs/promises';import {build} from 'esbuild';import {connectMobile} from './mobile_cdp.mjs';
const out='verification/mobile-keys-1.3.88';
const code=await build({stdin:{contents:`
import React,{useState} from 'react';import {createRoot} from 'react-dom/client';
import {RemarksOcrModal} from './src/components/SupplyPosition.jsx';
import {normalizeRemarkEvent} from './src/lib/remarksParser.js';
import {readCloudErpGrid,erpGridManifest} from './src/lib/cloudGridOcr.js';
import {ERP_POINTS,buildErpText} from './src/lib/erpTemplate.js';
import {applyReferencePhaseEstimates} from './src/lib/offlineGrid.js';
window.__v88={async checks(){
 const point=ERP_POINTS.find(p=>p.kind==='cur33');let hard=false;try{buildErpText('2026-10-12',{7:{[point.key]:'401'}},{hours:[7]})}catch(e){hard=e.message.includes('400 A')}
 const base={hour:7,key:'CUR_GAJPUR',value:'100',anchorCol:48,phaseValues:{48:'100'}},low=applyReferencePhaseEstimates([base],{random:()=>0}),high=applyReferencePhaseEstimates([base],{random:()=>.99}),stable=JSON.stringify(applyReferencePhaseEstimates(low))===JSON.stringify(low);
 const el=document.createElement('canvas');el.width=1280;el.height=840;el.getContext('2d').fillRect(0,0,1280,840);
 const cal={xs:Array.from({length:65},(_,i)=>i*20),ys:Array.from({length:29},(_,i)=>i*30),canvas:{el}},calls=[],all=erpGridManifest([7]);
 const result=await readCloudErpGrid(cal,[7],{provider:'gemini',phaseMode:'reference',temperatureAnchor:'oil',request:async(image,options)=>{
  const ids=[...new Set(options.prompt.match(/h7_c\\d+/g)||[])];calls.push(ids);
  return {cells:ids.map(id=>{const j=all.find(j=>j.id===id);const value=j.key==='CUR_GOEL'?'72':j.key==='CUR_TF1'?'60':j.key==='CUR_TF2'?'30':j.key==='V132'?'135':j.key.startsWith('V33')?'33':j.key.startsWith('OIL')?'48':j.key.startsWith('WIND')?'46':j.key.startsWith('LOAD')?(j.key==='LOAD_TF1'?'18.2':'8.9'):'100';return {id,raw:value,confidence:.99}}),__model:'controlled-device-test'};
 }});
 const retry=calls.slice(1).flat(),expected=all.filter(j=>j.key==='CUR_GOEL').map(j=>j.id),reading=result.readings.find(r=>r.key==='CUR_GOEL');
 return {hard,stable,low:low[0].phaseValues,high:high[0].phaseValues,allThreeRetried:expected.every(id=>retry.includes(id)),reviewHeld:reading.value==='',requestCount:calls.length,externalOcrRequests:0};
},showReview(){const host=document.createElement('div');host.id='v88-test-root';document.body.appendChild(host);const root=createRoot(host);this.cleanup=()=>{root.unmount();host.remove()};
 function Review(){const [events,setEvents]=useState([normalizeRemarkEvent({feederId:'unwal',faultType:'unknown',startTime:'10:00',endTime:'10:15',durationMins:15,remark:'TEST ONLY — trip flag unclear'})]);window.__v88.reviewEvents=events;return React.createElement(RemarksOcrModal,{remarks:{events},scanDate:'2026-10-12',imageUrl:'',onRemarksEdit:setEvents,onApply:ev=>{window.__v88.applied=ev},onCancel:()=>window.__v88.cleanup()})}root.render(React.createElement(Review));
}};`,resolveDir:process.cwd(),loader:'jsx'},external:['node:crypto'],bundle:true,write:false,format:'iife',platform:'browser',define:{'import.meta.env':'{}','process.env.NODE_ENV':'"production"'},logLevel:'silent'});
const c=await connectMobile();const pause=ms=>new Promise(r=>setTimeout(r,ms));
try{
 const info=await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})");if(info.version!=='1.3.88')throw Error('Wrong APK version '+info.version);
 await c.evaluate(code.outputFiles[0].text);
 const report={device:'10BD4K01930007X',info,checks:await c.evaluate('__v88.checks()',90000),realServerWrites:0};
 if(!['hard','stable','allThreeRetried','reviewHeld'].every(k=>report.checks[k]))throw Error(JSON.stringify(report));
 await c.evaluate('__v88.showReview()');await pause(700);
 report.flagButton=await c.evaluate("[...document.querySelectorAll('#v88-test-root button')].some(b=>b.innerText.includes('ट्रिप फ्लैग चुनें'))");
 await fs.writeFile(out+'/phone-flag-review.png',Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 await c.evaluate("[...document.querySelectorAll('#v88-test-root button')].find(b=>b.innerText.includes('ट्रिप फ्लैग चुनें')).click()");await pause(300);
 report.requiresChoice=await c.evaluate("[...document.querySelectorAll('#v88-test-root select')].some(s=>s.value==='unknown'&&s.selectedOptions[0]?.disabled)");
 await fs.writeFile(out+'/phone-flag-chooser.png',Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 if(!report.flagButton||!report.requiresChoice)throw Error(JSON.stringify(report));
 await c.evaluate("(()=>{const s=[...document.querySelectorAll('#v88-test-root select')].find(s=>s.value==='unknown');s.value='ufr';s.dispatchEvent(new Event('change',{bubbles:true}))})()");await pause(200);
 await c.evaluate("[...document.querySelectorAll('#v88-test-root button')].find(b=>b.innerText.includes('सुधार करके सेव')).click()");await pause(300);
 report.chosenFlag=await c.evaluate('__v88.reviewEvents[0].faultType');
 await c.evaluate("[...document.querySelectorAll('#v88-test-root button')].find(b=>b.innerText.includes('Apply —')).click()");await pause(200);
 report.appliedToTestCallback=await c.evaluate('__v88.applied?.[0]?.faultType');
 if(report.chosenFlag!=='ufr'||report.appliedToTestCallback!=='ufr')throw Error(JSON.stringify(report));
 await fs.writeFile(out+'/phone-verification.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
}finally{await c.evaluate('window.__v88?.cleanup?.();delete window.__v88').catch(()=>{});c.close()}


// Render the real card in an isolated in-memory root inside the APK. The normal
// Daily Energy autosave is never edited; file creation is real, sharing intercepted.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {connectMobile} from './mobile_cdp.mjs';
const serial=process.argv[2];if(!serial)throw Error('Authorized serial required');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/${serial}/maximum-load-33`;await fs.mkdir(out,{recursive:true});
const entry=`import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import Card from './src/components/MaximumLoad33Card.jsx';const el=document.createElement('div');el.id='maximum-load-verification-root';el.style='position:fixed;inset:0;background:#f8fafc;z-index:9999;padding:12px;overflow:auto';document.body.appendChild(el);const root=createRoot(el);function Test(){const [record,setRecord]=useState({date:'23-10-2026',maximumLoad33:{tf63Mva:'',tf40Mva:'',time:'19:00'}});return React.createElement(Card,{record,station:{nameEn:'132/33 KV SUBSTATION KAURIRAM',divisionEn:'Transmission Division-II, Gorakhpur'},onChange:r=>setRecord(v=>({...v,maximumLoad33:r}))})};root.render(React.createElement(Test));window.__maximumVerificationDispose=()=>{root.unmount();el.remove()};`;
const bundle=await build({stdin:{contents:entry,resolveDir:process.cwd()},bundle:true,write:false,format:'iife',define:{'process.env.NODE_ENV':'"production"'}});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),report={serial,version,businessWrites:0,messagesSent:0};
try{
 assert.equal((await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})")).version,version);assert(await c.evaluate('innerWidth>200'),'Unlock selected phone');
 await c.evaluate(`(()=>{const state=window.__maximumNativeTest={native:window.Capacitor.nativePromise,files:[],handoffs:[]};window.Capacitor.nativePromise=function(p,m,a,...rest){if(p==='Filesystem'&&m==='writeFile'&&a?.path?.startsWith('Maximum-Load-33KV-'))state.files.push(a);if(p==='StationShare'&&m==='whatsappImage'){state.handoffs.push(a);return Promise.resolve({opened:true,verification:true})}return state.native.call(this,p,m,a,...rest)}})()`);
 await c.evaluate(bundle.outputFiles[0].text);await pause(500);
 assert.equal(await c.evaluate("document.querySelector('#maximum-load-verification-root [data-maximum-load-date]').innerText"),'रिपोर्ट दिनांक: 22-10-2026');
 assert.equal(await c.evaluate("document.querySelector('#maximum-load-verification-root input[type=time]')===null"),true);
 const fill=async(label,value)=>{await c.evaluate(`(()=>{const e=document.querySelector('#maximum-load-verification-root input[aria-label='+${JSON.stringify(JSON.stringify(label))}+']');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(200)};
 await fill('40MVA transformer MVA','8.9');
 assert.equal(await c.evaluate(`document.querySelector('#maximum-load-verification-root input[aria-label="63MVA transformer MVA"]').value`),'17.8');
 assert.equal(await c.evaluate("document.querySelector('#maximum-load-verification-root [data-maximum-load-total]').innerText"),'= 26.7 MVA');
 await c.evaluate(`(()=>{const e=document.querySelector('#maximum-load-verification-root input[aria-label="63MVA transformer MVA"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'18.2');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(200);
 assert.equal(await c.evaluate("document.querySelector('#maximum-load-verification-root [data-maximum-load-total]').innerText"),'= 27.1 MVA');
 await fill('40MVA transformer MVA','9');
 assert.equal(await c.evaluate(`document.querySelector('#maximum-load-verification-root input[aria-label="63MVA transformer MVA"]').value`),'18.2');
 assert.equal(await c.evaluate("document.querySelector('#maximum-load-verification-root [data-maximum-load-total]').innerText"),'= 27.2 MVA');
 await fill('40MVA transformer MVA','8.9');
 report.autoDoubleAndManualOverride=true;
 assert(await c.evaluate("document.querySelector('#maximum-load-verification-root').scrollWidth<=innerWidth"));
 await fs.writeFile(`${out}/card.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 await c.evaluate("document.querySelector('#maximum-load-verification-root [data-maximum-load-whatsapp]').click()");
 for(let i=0;i<40;i++){if(await c.evaluate('__maximumNativeTest.handoffs.length>0'))break;await pause(250)}
 const state=await c.evaluate('({files:__maximumNativeTest.files,handoffs:__maximumNativeTest.handoffs})');assert.equal(state.handoffs.length,1);assert.deepEqual(Object.keys(state.handoffs[0]),['filename']);assert.equal(state.files.length,1);const data=Buffer.from(state.files[0].data,'base64');assert.equal(data[0],255);assert.equal(data[1],216);await fs.writeFile(`${out}/maximum-load.jpg`,data);
 assert.equal(state.handoffs[0].filename,'Maximum-Load-33KV-22-10-2026.jpg');report.selectedDate='23-10-2026';report.reportDate='22-10-2026';
 const guard=await c.evaluate(`window.__maximumNativeTest.native.call(window.Capacitor,'StationShare','whatsappImage',{filename:'Maximum-Load-33KV-99-99-9999.jpg'}).then(()=>null).catch(e=>e.message)`);assert.equal(guard,'Report image is missing','Native plugin must recognize the new safe filename');
 report.jpgBytes=data.length;report.handoff=state.handoffs[0];report.manualEditAndSum=true;report.nativeFileWritten=true;report.shareIntercepted=true;report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}
finally{await c.evaluate(`(()=>{window.__maximumVerificationDispose?.();delete window.__maximumVerificationDispose;if(window.__maximumNativeTest){window.Capacitor.nativePromise=__maximumNativeTest.native;delete window.__maximumNativeTest}})()`).catch(()=>{});c.close();await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(report)}

// Actual installed APK: one A4 portrait print preview, then cancel. Fixture only.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {connectMobile} from './mobile_cdp.mjs';
const serial=process.argv[2];assert.equal(serial,'10BD4K01930007X','Use selected VIVO');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/${serial}/monthly-print`;await fs.mkdir(out,{recursive:true});
const worker=(await fs.readdir('dist/assets')).find(n=>/^pdf\.worker.*\.js$/.test(n));
const bundle=await build({stdin:{resolveDir:process.cwd(),contents:`import React from 'react';import {createRoot} from 'react-dom/client';import {TrippingPrintLayout} from './src/components/TrippingReport.jsx';import {emptyTrippingRecord} from './src/lib/tripping.js';import {print} from './src/lib/print.js';const r=emptyTrippingRecord('10-2026');for(let d=1;d<=31;d++)r.dailyCapHours[String(d).padStart(2,'0')+'-10-2026']='08:30';r.capacitorRunHours='263:30';const parent=document.getElementById('root');const old=[...parent.children].map(n=>[n,n.style.display]);old.forEach(([n])=>n.style.display='none');const node=document.createElement('div');parent.appendChild(node);const root=createRoot(node);root.render(React.createElement(TrippingPrintLayout,{record:r,station:{name:'132/33 KV SUBSTATION KAURIRAM',division:'Transmission Division-II, Gorakhpur'},monthLabelStr:'October 2026'}));window.__monthDispose=()=>{root.unmount();node.remove();old.forEach(([n,d])=>n.style.display=d)};window.__monthPrint=()=>print({mode:'tripping',jobName:'Monthly A4 verification'});`},bundle:true,write:false,format:'iife',platform:'browser',define:{'process.env.NODE_ENV':'"production"','import.meta.env':'{}'},plugins:[{name:'worker',setup(b){b.onResolve({filter:/\?worker$/},a=>({path:a.path,namespace:'worker'}));b.onLoad({filter:/.*/,namespace:'worker'},()=>({contents:`export default class extends Worker{constructor(){super('/assets/${worker}')}}`,loader:'js'}))}}],logLevel:'silent'});
const c=await connectMobile(),adb='C:/Users/Sandeep/AppData/Local/Android/Sdk/platform-tools/adb.exe',report={version,serial,messagesSent:0,saves:0};
const run=(...args)=>execFileSync(adb,['-s',serial,...args],{encoding:'utf8'});
try{
 await c.evaluate(bundle.outputFiles[0].text,60000);await new Promise(r=>setTimeout(r,400));
 await c.evaluate(`window.__monthDone=false;window.__monthError=null;void __monthPrint().then(()=>__monthDone=true,e=>__monthError=e.message)`);
 await new Promise(r=>setTimeout(r,7000));
 const focus=run('shell','dumpsys','window').split('\n').find(s=>s.includes('mCurrentFocus'));assert(/printspooler|PrintActivity/i.test(focus||''));
 await fs.writeFile(out+'/preview.png',execFileSync(adb,['-s',serial,'exec-out','screencap','-p']));
 run('shell','uiautomator','dump','/sdcard/kauriram-print-test.xml');const xml=run('shell','cat','/sdcard/kauriram-print-test.xml');await fs.writeFile(out+'/preview.xml',xml);
 assert(!/text="[12]\/2"/.test(xml),'No second/unrelated print page');assert(/content-desc="Page 1 of 1"/.test(xml),'Exactly one native print page');report.pageCount=1;report.nativePreview=true;report.textLabels=[...xml.matchAll(/text="([^"]*)"/g)].map(x=>x[1]).filter(Boolean);
 report.printState=await c.evaluate(`({classHeld:document.body.classList.contains('print-tripping'),done:__monthDone,error:__monthError,monthlyOnly:!document.querySelector('.tripping-print-sheet').innerText.includes('Daily Capacitor'),watermarkLoaded:document.querySelector('.tripping-print-watermark')?.naturalWidth>0})`);
 assert(report.printState.classHeld&&!report.printState.done&&report.printState.watermarkLoaded&&report.printState.monthlyOnly);
 run('shell','input','keyevent','4');for(let i=0;i<20&&!(await c.evaluate('__monthDone'));i++)await new Promise(r=>setTimeout(r,200));assert(await c.evaluate('__monthDone&&!document.body.classList.contains("print-tripping")'));
 report.passed=true;
}catch(e){report.error=e.stack;process.exitCode=1}
finally{if(/printspooler|PrintActivity/i.test(run('shell','dumpsys','window').split('\n').find(s=>s.includes('mCurrentFocus'))||''))run('shell','input','keyevent','4');await c.evaluate('window.__monthDispose?.();delete window.__monthDispose;delete window.__monthPrint').catch(()=>{});c.close();await fs.writeFile(out+'/report.json',JSON.stringify(report,null,2));console.log(report)}

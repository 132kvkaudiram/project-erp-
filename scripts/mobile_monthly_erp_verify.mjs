// Read existing records and compare the installed monthly UI. No business write.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {build} from 'esbuild';
import {connectMobile} from './mobile_cdp.mjs';
const serial=process.argv[2];if(!serial)throw Error('Authorized phone serial required');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/${serial}/monthly-erp`;await fs.mkdir(out,{recursive:true});
const bundle=await build({entryPoints:['src/lib/erpMonthSummary.js'],bundle:true,write:false,format:'iife',globalName:'__erpMonthlyVerification'});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),report={serial,version,businessWrites:0};
try{
 assert.equal((await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})")).version,version);assert(await c.evaluate('innerWidth>200'),'Unlock selected phone');
 await c.evaluate(bundle.outputFiles[0].text);
 await c.evaluate(`window.__monthlyReadStore=(name)=>new Promise((resolve,reject)=>{const req=indexedDB.open('KauriramEnergyLog');req.onerror=()=>reject(req.error);req.onsuccess=()=>{const db=req.result;if(!db.objectStoreNames.contains(name)){db.close();resolve([]);return}const tx=db.transaction(name,'readonly'),r=tx.objectStore(name).getAll();r.onsuccess=()=>{resolve(r.result);db.close()};r.onerror=()=>reject(r.error)}})`);
 const sets=await c.evaluate("__monthlyReadStore('erp_sets')"),saved=await c.evaluate("__monthlyReadStore('tripping')");
 const date=sets.filter(s=>/^\d{4}-\d{2}-\d{2}$/.test(s.date)).sort((a,b)=>b.date.localeCompare(a.date))[0]?.date||'2026-10-01';
 const key=date.slice(5,7)+'-'+date.slice(0,4),base=saved.find(r=>r.key===key)||{maxLoad:{},voltage:{}};
 const expected=await c.evaluate(`__erpMonthlyVerification.mergeErpMonthExtrema(${JSON.stringify(base)},__erpMonthlyVerification.summarizeErpMonth(${JSON.stringify(key)},${JSON.stringify(sets)},new Date(),localStorage.getItem('kauriram-erp-history-id')||'local-history'))`);
 const click=async text=>{await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b)throw Error('Missing button');b.click()})()`);await pause(200)};
 await click('☰');await click('Max/Min & Tripping');await pause(900);
 await c.evaluate(`(()=>{const e=document.querySelector('[data-month-selector]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(date.slice(0,7)+'-01')});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(1200);
 const ui=await c.evaluate(`(()=>{const cards=[...document.querySelectorAll('.card')],b=cards.find(e=>e.innerText.includes('Feeder Max Load Report')),v=cards.find(e=>e.innerText.includes('Max/Min Voltage & Capacitor Run Hours'));const read=e=>({value:e.querySelector('input[type=number]')?.value||'',date:e.querySelector('input[type=date]')?.value||'',time:[...e.querySelectorAll('[aria-label=Hours],[aria-label=Minutes]')].map(n=>n.value).join(':').replace(/^:$/,'')});return {coverage:document.querySelector('[data-testid=erp-month-coverage]')?.innerText,loads:[...b.querySelectorAll('tbody tr')].map(read),voltage:[...v.querySelectorAll('h4')].filter(e=>/Voltage/.test(e.innerText)).map(e=>read(e.parentElement)),overflow:document.documentElement.scrollWidth-innerWidth}})()`);
 const ids=['goyal_edibles','bansgaon_tehsil','gajpur','bansgaon_1st','unwal','10mva_1st','10mva_2nd'],vkeys=['kv132_max','kv132_min','kv33_max','kv33_min'];
 for(const [section,list,field,actual] of [['maxLoad',ids,'load',ui.loads],['voltage',vkeys,'value',ui.voltage]]){
  assert.equal(actual.length,list.length);
  list.forEach((id,i)=>{const e=expected[section]?.[id]||{};assert.equal(actual[i].value,String(e[field]??''),id+' value');assert.equal(actual[i].date,e.date?e.date.split('-').reverse().join('-'):'',id+' date');assert.equal(actual[i].time,e.time||'',id+' time')});
 }
 assert(ui.coverage.includes(String(expected.erpCoverage.savedHours)));assert(ui.overflow<=1);
 await c.evaluate('window.scrollTo(0,0)');await fs.writeFile(`${out}/monthly.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 report.month=key;report.sourceSets=sets.length;report.coverage=expected.erpCoverage;report.ui=ui;report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}
finally{await c.evaluate('delete window.__erpMonthlyVerification;delete window.__monthlyReadStore').catch(()=>{});c.close();await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(report)}

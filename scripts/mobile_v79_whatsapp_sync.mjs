// Read-only cloud comparison and image sharing handoff on the selected APK.
// No business save, contact selection or message send occurs.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {connectMobile} from './mobile_cdp.mjs';
const serial=process.argv[2];
if(!serial)throw Error('Pass the authorized device serial (ADB forward must already target it)');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const out=`verification/mobile-keys-${version}/${serial}`;await fs.mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const report={serial,version,businessWrites:0,messagesSent:0};
try{
 assert(await c.evaluate('innerWidth>200'),'Unlock phone and show station app');
 assert.equal((await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})")).version,version);
 const click=async text=>{await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Button unavailable');b.click()})()`);await pause(250)};
 await click('☰');await click('Supply Position');await pause(1200);
 report.textShareControls=await c.evaluate(`([...document.querySelectorAll('button,a')].filter(e=>/Copy Text|टेक्स्ट.*शेयर|टेक्स्ट कॉपी|wa.me|api.whatsapp.com/.test(e.innerText+' '+(e.href||''))).length)`);
 assert.equal(report.textShareControls,0);
 // Prove that the APK contains the native plugin without opening an activity.
 report.pluginGuard=await c.evaluate(`window.Capacitor.nativePromise('StationShare','whatsappImage',{filename:'invalid.txt'}).then(()=>false,e=>e.message==='Invalid report filename')`);
 assert(report.pluginGuard,'Native image plugin is unavailable');
 await c.evaluate(`(()=>{const s=window.__imageShareTest={native:window.Capacitor.nativePromise,writes:[],calls:[]};window.Capacitor.nativePromise=function(plugin,method,args,...rest){if(plugin==='Filesystem'&&method==='writeFile'&&/Supply-Position-.*\.jpg$/.test(args?.path||''))s.writes.push({path:args.path,data:args.data});if(plugin==='StationShare'&&method==='whatsappImage'){s.calls.push({plugin,method,args});return Promise.resolve({opened:true,verificationOnly:true})}return s.native.call(this,plugin,method,args,...rest)}})()`);
 await click('WhatsApp');
 for(let n=0;n<60;n++){if(await c.evaluate('__imageShareTest.calls.length>0'))break;await pause(500)}
 const imageResult=await c.evaluate('({writes:__imageShareTest.writes,calls:__imageShareTest.calls})',60000);
 assert.equal(imageResult.calls.length,1);assert.equal(imageResult.writes.length,1);
 const file=imageResult.writes[0],bytes=Buffer.from(file.data,'base64');
 assert(bytes[0]===255&&bytes[1]===216);await fs.writeFile(`${out}/whatsapp-report.jpg`,bytes);
 report.whatsapp={jpgBytes:bytes.length,filename:file.path,call:imageResult.calls[0],nativeFileWritten:true};
 assert.deepEqual(Object.keys(imageResult.calls[0].args),['filename']);
 await c.evaluate('window.Capacitor.nativePromise=__imageShareTest.native;delete window.__imageShareTest');
 if(!process.argv.includes('--image-only')){
 const env=await fs.readFile('.env','utf8');const get=n=>env.match(new RegExp('^'+n+'=(.*)$','m'))?.[1]?.trim().replace(/^['"]|['"]$/g,'');
 const source=await fs.readFile('src/lib/supabase.js','utf8');
 const url=get('VITE_SUPABASE_URL')||source.match(/https:\/\/[^'"\s]+\.supabase\.co/)?.[0];
 const key=get('VITE_SUPABASE_ANON_KEY')||source.match(/sb_publishable_[A-Za-z0-9_-]+/)?.[0];
 if(!url||!key)throw Error('Cloud read configuration missing');
 report.cloud=await c.evaluate(`(async()=>{
  const r=await fetch(${JSON.stringify(url+'/rest/v1/supply_days?select=log_date,payload&station_id=eq.kaudiram-132kv')},{headers:{apikey:${JSON.stringify(key)},Authorization:'Bearer '+${JSON.stringify(key)}},signal:AbortSignal.timeout(25000)});
  if(!r.ok)return {status:r.status};const cloud=await r.json();
  const db=await new Promise((resolve,reject)=>{const q=indexedDB.open('KauriramEnergyLog');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
  const local=db.objectStoreNames.contains('remarks_events')?await new Promise((resolve,reject)=>{const q=db.transaction('remarks_events').objectStore('remarks_events').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)}):[];db.close();
  const rows=cloud.filter(x=>x.payload?.__remarkEvents).map(x=>{const remote=x.payload.__remarkEvents,here=local.find(y=>y.date===x.log_date);return {date:x.log_date,cloudCount:remote.events.length,localCount:here?.events?.length??null,identical:!!here&&JSON.stringify(here)===JSON.stringify(remote)}});
  return {status:r.status,cloudSupplyDays:cloud.length,cloudEventDays:rows.length,localEventDays:local.length,rows};
 })()`,35000);
 }
 report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}
finally{
 await c.evaluate('(()=>{if(window.__imageShareTest){window.Capacitor.nativePromise=__imageShareTest.native;delete window.__imageShareTest}})()').catch(()=>{});
 await fs.writeFile(`${out}/whatsapp-sync-report.json`,JSON.stringify(report,null,2));c.close();console.log(report);
}

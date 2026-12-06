// Exercise the bundled ERP screen with a temporary, restored scan draft.
// Never Save/Export/Upload or call OCR. IndexedDB business records stay intact.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
import {ERP_HOURLY_POINTS,ERP_CONSTANT_DEFAULTS} from '../src/lib/erpTemplate.js';
import {collectErpMissingReadings} from '../src/lib/erpMissingReadings.js';
const serial=process.argv[2];if(!serial)throw Error('Selected device required');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/${serial}/erp-missing`;
await fs.mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),report={serial,version,ocrCalls:0,sapUpload:false,businessWrites:0};let staged=false;
const row=()=>Object.fromEntries(ERP_HOURLY_POINTS.map(p=>[p.key,{v:ERP_CONSTANT_DEFAULTS[p.key]??({cur132:'72',cur33:'60',volt132:'132',crpanel:'132',crpanel33:'33',windtemp:'52',oiltemp:'50',freq:'50',load:'12.4'}[p.kind]||'120'),s:'ok'}]));
const grid={7:row(),8:{},24:row()};grid[7].P24={v:'',reason:'फोटो में Oil temperature का अंक नहीं पढ़ा गया।'};grid[7].P01={v:0,s:'manual'};grid[7].P14={v:'72',s:'warn',estimated:true,source:'operator-approved'};grid[7].P999={v:'999'};grid[24].P28={v:' '};
const hours=[7,8,24],expected=collectErpMissingReadings(grid,hours);
const click=async text=>{await c.evaluate(`(()=>{const e=[...document.querySelectorAll('button')].find(e=>e.innerText.includes(${JSON.stringify(text)}));if(!e||e.disabled)throw Error('Control unavailable');e.click()})()`);await pause(300)};
try{
 assert.equal((await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})")).version,version);
 await c.send('Network.enable');await c.send('Network.setBlockedURLs',{urls:['*supabase.co/*']});
 await c.evaluate(`(()=>{const s=window.__erpMissingTest={};s.local=Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_')).map(k=>[k,localStorage.getItem(k)]));s.hash=async x=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(x))))].map(x=>x.toString(16).padStart(2,'0')).join('');s.business=async()=>{const names=await indexedDB.databases(),result={};for(const [name,stores] of [['SubstationEnergyLog',['days']],['KauriramEnergyLog',['erp_sets','supply','tripping','remarks_events']]]){if(!names.some(d=>d.name===name))continue;const db=await new Promise((r,j)=>{const q=indexedDB.open(name);q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});try{for(const store of stores){if(!db.objectStoreNames.contains(store))continue;const values=await new Promise((r,j)=>{const q=db.transaction(store).objectStore(store).getAll();q.onsuccess=()=>r(q.result);q.onerror=()=>j(q.error)});result[name+'/'+store]=await s.hash(values)}}finally{db.close()}}return result};})()`);
 report.before=await c.evaluate('__erpMissingTest.business()',60000);
 await click('☰');await click('Supply Position');
 await c.evaluate(`(()=>{const d=new Date(),date=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');localStorage.setItem('erp_last_scan_snap',JSON.stringify({at:Date.now(),date,hours:${JSON.stringify(hours)},grid:${JSON.stringify(grid)},stats:{mode:'grid',slots:3,source:'verification fixture'}}))})()`);staged=true;
 await click('☰');await click('Upload to ERP');await pause(1200);
 const count=()=>c.evaluate(`Number(document.querySelector('[data-erp-missing-readings]')?.dataset.erpMissingCount||0)`);
 assert.equal(await count(),expected.total);
 const summary=await c.evaluate(`document.querySelector('[data-erp-missing-summary]').innerText`);assert(summary.includes('अधूरी readings'));
 await c.evaluate(`document.querySelector('[data-erp-missing-readings]').open=true;document.querySelector('[data-erp-missing-hour="7"]').open=true`);
 const details=await c.evaluate(`document.querySelector('[data-erp-missing-cell="7:P24"]').innerText`);
 assert(details.includes('63MVA'));assert(details.includes('Oil'));assert(details.includes('51517107'));assert(details.includes('फोटो में'));
 const listed=await c.evaluate(`Array.from(document.querySelectorAll('[data-erp-missing-cell]')).map(e=>e.dataset.erpMissingCell)`);
 assert(!listed.includes('7:P01'));assert(!listed.includes('7:P14'));assert(!listed.includes('7:P999'));assert(!listed.some(x=>x.startsWith('9:')));
 await c.evaluate(`document.querySelector('[data-erp-missing-cell="7:P24"] button').click()`);await pause(700);
 assert.equal(await c.evaluate('document.activeElement.id'),'erp-reading-7-P24');
 const rect=await c.evaluate(`(()=>{const r=document.activeElement.getBoundingClientRect(),s=document.activeElement.closest('tr').querySelector('td').getBoundingClientRect();return{x:r.x,right:r.right,stickyRight:s.right,viewport:innerWidth}})()`);assert(rect.right<=rect.viewport+2);assert(rect.x>=rect.stickyRight-2,'Focused input must be visible beyond sticky labels');
 await c.evaluate(`(()=>{const e=document.activeElement;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,'50');e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(250);
 assert.equal(await count(),expected.total-1);assert(await c.evaluate(`!document.querySelector('[data-erp-missing-cell="7:P24"]')`));
 await c.evaluate(`document.activeElement?.blur();document.querySelector('[data-erp-missing-hour="8"]').open=true;document.querySelector('[data-erp-missing-readings]').scrollIntoView({block:'start'})`);await pause(500);
 assert.equal(await c.evaluate(`document.querySelectorAll('[data-erp-missing-hour="8"] [data-erp-missing-cell]').length`),ERP_HOURLY_POINTS.length);
 assert((await c.evaluate(`document.querySelector('[data-erp-missing-hour="24"]').innerText`)).includes('24:00'));
 assert(await c.evaluate(`(()=>{const e=document.querySelector('[data-erp-missing-readings]');return e.scrollWidth<=e.clientWidth+1})()`));
 await fs.writeFile(`${out}/missing-details.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
 report.initialMissing=expected.total;report.afterCorrection=expected.total-1;report.fullEmptyHour=ERP_HOURLY_POINTS.length;report.namedEquipmentAndPoint=true;report.onlySelectedHours=true;report.zeroAndApprovedEstimateRetained=true;report.jumpAndManualCorrection=true;report.focusRect=rect;
 report.after=await c.evaluate('__erpMissingTest.business()',60000);assert.deepEqual(report.after,report.before);report.businessRecordsUnchanged=true;report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}
finally{
 if(staged)try{await click('☰');await click('Supply Position')}catch{}
 try{report.originalDraftRestored=await c.evaluate(`(()=>{const s=window.__erpMissingTest;if(!s)return false;for(const k of Object.keys(localStorage).filter(k=>k.startsWith('erp_')))localStorage.removeItem(k);for(const [k,v]of Object.entries(s.local))localStorage.setItem(k,v);delete window.__erpMissingTest;return true})()`)}catch(e){report.restoreError=e.message;process.exitCode=1}
 await c.send('Network.setBlockedURLs',{urls:[]}).catch(()=>{});c.close();await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));console.log(report);
}

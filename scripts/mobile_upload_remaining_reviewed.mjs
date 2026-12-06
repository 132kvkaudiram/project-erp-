// Restore source-photo-reviewed anchors into the REAL APK. Companion phases
// are derived by its edit/review code on PHONE; normal Push sends the TXT.
import {readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const out='verification/mobile-keys-1.3.58',record=JSON.parse(await readFile(`${out}/remaining-day-reviewed-anchor-input.json`,'utf8'));
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const click=text=>c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Button unavailable');setTimeout(()=>b.click(),0)})()`);
try{
 await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText==='रद्द करें / Cancel')?.click()})()`);
 await c.evaluate(`window.Capacitor.nativePromise('InAppBrowser','close',{}).catch(()=>null)`);
 await click('☰');await pause(150);await click('Upload to ERP');await pause(600);
 await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="OCR विकल्प"]');s.value='openrouter';s.dispatchEvent(new Event('change',{bubbles:true}));for(const d of document.querySelectorAll('input[type=date]')){Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(d,'2026-10-12');d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}))}})()`);await pause(500);
 const done=await c.evaluate(`JSON.parse(localStorage.getItem('erp_uploaded_2026-10-12')||'[]')`);
 record.hours=record.hours.filter(h=>!done.includes(h)&&record.readings.filter(c=>c.hour===h).every(c=>c.value!==''));record.readings=record.readings.filter(c=>record.hours.includes(c.hour));
 if(!record.hours.length)throw Error('No fully reviewed fresh hour');
 await c.evaluate(`localStorage.setItem('kauriram_erp_cloud_grid_last',${JSON.stringify(JSON.stringify(record))})`);
 await click('पिछली scan खोलें');await pause(350);
 const first=record.readings[0],label=`${first.hour} ${first.key}`;
 // A normal reference edit invokes the APK's own phase estimate function
 // for the restored result. The original value is immediately restored.
 for(const value of [first.value+' ',first.value]){await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');const i=[...p.querySelectorAll('input[aria-label]')].find(i=>i.getAttribute('aria-label').trim()===${JSON.stringify(label)});if(!i)throw Error('Reference review input missing');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,${JSON.stringify(value)});i.dispatchEvent(new Event('input',{bubbles:true}))})()`);await pause(100)}
 await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');const cb=[...p.querySelectorAll('input[type=checkbox]')].at(-1);if(!cb.checked)cb.click()})()`);await pause(100);await click('④ जाँची readings');await pause(500);
 for(let h=1;h<=24;h++)await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>parseInt(b.innerText)===${h}&&b.title.includes('slot'));if(b&&b.classList.contains('bg-teal-700')!==${record.hours.includes(h)})b.click()})()`);
 const snap=await c.evaluate(`JSON.parse(localStorage.getItem('erp_last_scan_snap')||'null')`);
 for(const hour of record.hours){const row=snap?.grid?.[hour];if(!row||Object.values(row).filter(c=>c.v!==''&&c.v!=null).length!==56)throw Error('Fresh hour not complete: '+hour)}
 const estimates=record.hours.reduce((n,h)=>n+Object.values(snap.grid[h]).filter(c=>c.estimated).length,0);if(!estimates)throw Error('Estimated phase provenance missing');
 await writeFile(`${out}/remaining-reviewed-${record.hours.join('-')}-apk-import.json`,JSON.stringify({hours:record.hours,date:record.date,beforeUploaded:done,estimates,snapshot:snap},null,2));
 console.log({hours:record.hours,rows:record.hours.length*56,estimates,excludedAccepted:done,action:'Push button'});await click('🚀 Push to ERP');await pause(300);
 // Review warnings must be inspected; never silently accept unknown dialogs.
 console.log('Push started. Observe with mobile_watch_sap.mjs 24; do not restart upload.');
}finally{c.close()}

// Real saved scan; explicit approval and register-preview handoff, never Apply/Save.
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}/daily-approval`;await mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),panel='[data-offline-ocr="daily"]',report={version,registerApplied:false};let backed=false;
const click=async text=>{await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(text)}));if(!b||b.disabled)throw Error('Missing '+${JSON.stringify(text)});b.click()})()`);await pause(200)};
try{
 if(!await c.evaluate(`!!document.querySelector('${panel}')`)){await click('☰');await click('Daily Energy')}
 await c.evaluate(`(()=>{const s=window.__dailyApproval={key:'kauriram_daily_cloud_grid_last'};s.local=localStorage.getItem(s.key);s.open=async()=>{if(!(await indexedDB.databases()).some(d=>d.name==='KauriramOcrReview'))return null;return new Promise((res,rej)=>{const r=indexedDB.open('KauriramOcrReview');r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})};s.root=()=>{let f=document.querySelector('${panel}');f=f[Object.keys(f).find(k=>k.startsWith('__reactFiber'))];while(f?.return)f=f.return;return f.stateNode.current};s.find=test=>{const q=[s.root()];while(q.length){const f=q.pop();if(!f)continue;if(f.child)q.push(f.child);if(f.sibling)q.push(f.sibling);if(typeof f.type==='function'&&test(f))return f}return null};s.result=()=>{const f=s.find(f=>f.memoizedProps?.mode==='daily');for(let h=f?.memoizedState;h;h=h.next)if(h.memoizedState?.readings&&h.memoizedState?.samples)return h.memoizedState;return null};s.rows=()=>s.result().readings.map(({key,hour,field,value,suggested,status,operatorApproval})=>({key,hour,field,value,suggested,status,operatorApproval}));s.form=()=>s.find(f=>f.memoizedProps?.mode==='daily').memoizedProps.existingReadings})()`);
 await c.evaluate(`(async()=>{const s=__dailyApproval,db=await s.open();s.record=db?.objectStoreNames.contains('scans')?await new Promise((res,rej)=>{const r=db.transaction('scans').objectStore('scans').get(s.key);r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}):undefined;db?.close()})()`);backed=true;
 report.formBefore=await c.evaluate('__dailyApproval.form()');await click('पिछली scan खोलें');await pause(400);const before=await c.evaluate('__dailyApproval.rows()');assert(before.length);
 const candidates=before.filter(r=>r.value===''&&/^\d+(?:\.\d+)?$/.test(String(r.suggested))&&r.status!=='edited');assert(candidates.length>1,'Need real saved Daily scan with at least two review suggestions');report.candidates=candidates.length;
 const manual=candidates[0],manualValue=String(Number(manual.suggested)+1);
 await c.evaluate(`(()=>{const e=[...document.querySelectorAll('${panel} input[aria-label]')].find(e=>e.getAttribute('aria-label')===${JSON.stringify(`${manual.hour} ${manual.key} ${manual.field}`)});Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(manualValue)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(100);
 await c.evaluate(`(()=>{const l=[...document.querySelectorAll('${panel} label')].find(l=>l.innerText.includes('बिना बदले सुझाव'));if(!l)throw Error('Missing explicit Daily review label');l.querySelector('input').click()})()`);await pause(500);
 const after=await c.evaluate('__dailyApproval.rows()');report.beforeFilled=before.filter(r=>r.value!=='').length;report.afterFilled=after.filter(r=>r.value!=='').length;
 assert.equal(after.find(r=>r.key===manual.key&&r.field===manual.field).value,manualValue);assert.equal(after.find(r=>r.key===manual.key&&r.field===manual.field).status,'edited');
 for(const r of candidates.slice(1)){const a=after.find(a=>a.key===r.key&&a.field===r.field);assert.equal(a.value,String(r.suggested));assert(a.operatorApproval)}
 for(const r of before.filter(r=>r.value===''&&!r.suggested))assert.equal(after.find(a=>a.key===r.key&&a.field===r.field).value,'');
 report.manualPreserved=true;report.visibleSuggestionsAccepted=true;report.unreadNotInvented=true;
 await c.evaluate(`window.__dailyApproval.handoff=null;window.addEventListener('kauriram-offline-daily-reviewed',e=>{__dailyApproval.handoff=e.detail.readings},{once:true})`);
 await click('जाँची readings Daily Energy');report.handoff=await c.evaluate('__dailyApproval.handoff');assert(report.handoff);
 for(const r of after.filter(r=>/^\d+(?:\.\d+)?$/.test(r.value)&&['prev','curr'].includes(r.field)))assert.equal(report.handoff[r.key][r.field],Number(r.value));
 assert.deepEqual(await c.evaluate('__dailyApproval.form()'),report.formBefore);report.formUnchangedUntilApply=true;
 await writeFile(`${out}/preview.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));await click('रद्द करें / Cancel');
 delete report.formBefore;report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}
finally{
 if(backed)report.previousScanRestored=await c.evaluate(`(async()=>{const s=__dailyApproval,db=await s.open();try{if(db?.objectStoreNames.contains('scans'))await new Promise((res,rej)=>{const tx=db.transaction('scans','readwrite'),st=tx.objectStore('scans');s.record===undefined?st.delete(s.key):st.put(s.record,s.key);tx.oncomplete=res;tx.onerror=()=>rej(tx.error)})}finally{db?.close()}s.local===null?localStorage.removeItem(s.key):localStorage.setItem(s.key,s.local);return true})()`);
 await writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log({...report,handoff:report.handoff?'verified':undefined});
}

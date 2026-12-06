// Installed APK controls. Export files go to cache; Share is intercepted so no
// message, contact, SAP upload or business Save is triggered by verification.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const out=`verification/mobile-keys-${version}/clean-ui`;
await fs.mkdir(out,{recursive:true});
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms)),report={version,sections:[],exports:[],externalShares:0,businessSaveClicked:false};
const click=async label=>{await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes(${JSON.stringify(label)}));if(!b||b.disabled)throw Error('Unavailable '+${JSON.stringify(label)});b.click()})()`);await pause(150)};
const nav=async name=>{await click('☰');await click(name);await pause(1000);await c.evaluate('window.scrollTo(0,0)')};
const shot=async name=>fs.writeFile(`${out}/${name}.png`,Buffer.from((await c.send('Page.captureScreenshot')).data,'base64'));
try{
 assert.equal((await c.evaluate("window.Capacitor.nativePromise('App','getInfo',{})")).version,version);
 assert(await c.evaluate('innerWidth>200'), 'Unlock the selected phone and keep the app visible before UI verification');
 await c.evaluate(`(()=>{const s=window.__exportTest={native:window.Capacitor.nativePromise,files:[],shares:0};window.Capacitor.nativePromise=function(plugin,method,args,...rest){if(plugin==='Filesystem'&&method==='writeFile'&&/\.(pdf|jpg)$/i.test(args?.path||'')){s.files.push({path:args.path,data:args.data});return s.native.call(this,plugin,method,args,...rest)}if(plugin==='Share'&&method==='share'){s.shares++;return Promise.resolve({activityType:'verification-only'})}return s.native.call(this,plugin,method,args,...rest)}})()`);
 for(const [name,key] of [['Daily Energy','daily'],['Supply Position','supply'],['Max/Min & Tripping','tripping'],['Monthly Energy','monthly']]){
  await nav(name);
  if(['daily','supply'].includes(key)){
   await c.evaluate("(()=>{const t=document.querySelector('[data-export-toggle]');if(document.querySelector('[data-export-format]'))t?.click()})()");await pause(100);
   assert.equal(await c.evaluate("document.querySelectorAll('[data-photo-entry]').length"),1);
   assert.equal(await c.evaluate("document.querySelectorAll('[data-export-format]').length"),0);
   await c.evaluate("document.querySelector('[data-export-toggle]').click()");await pause(100);
  }
  if(key==='monthly'){
   await c.evaluate(`(()=>{const ds=[...document.querySelectorAll('input[type=date]')];['2026-08-01','2026-09-01'].forEach((v,i)=>{if(!ds[i])return;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(ds[i],v);ds[i].dispatchEvent(new Event('change',{bubbles:true}))});})()`);await pause(1200);
  }
  const state=await c.evaluate(`(()=>{const bs=[...document.querySelectorAll('button')],visible=b=>b.getClientRects().length>0;return {formats:bs.filter(b=>b.dataset.exportFormat).map(b=>({format:b.dataset.exportFormat,disabled:b.disabled,visible:visible(b)})),whatsapp:bs.filter(b=>b.innerText==='WhatsApp').length,unwanted:bs.filter(b=>visible(b)&&/Print|Copy Text|Image Share|Send Monthly Report|\(CSV\)/.test(b.innerText)).map(b=>b.innerText),overflow:document.documentElement.scrollWidth-innerWidth,monitor:!!document.querySelector('[data-ocr-monitor]')}})()`);
  assert.deepEqual(state.formats.map(f=>f.format).sort(),['jpg','pdf']);assert(!state.unwanted.length,JSON.stringify(state.unwanted));assert.equal(state.whatsapp,key==='supply'?1:0);assert(!state.monitor);assert(state.overflow<=1,`${key} overflows`);
  await shot(key);report.sections.push({name,...state});
  for(const format of ['pdf','jpg']){
   if(state.formats.find(f=>f.format===format).disabled){report.exports.push({section:key,format,skipped:'No opening/closing records available for this selected period'});continue}
   const before=await c.evaluate('__exportTest.files.length'),shares=await c.evaluate('__exportTest.shares');
   if(['daily','supply'].includes(key)&&!await c.evaluate("!!document.querySelector('[data-export-format]')")){await c.evaluate("document.querySelector('[data-export-toggle]').click()");await pause(100)}
   await c.evaluate(`document.querySelector('[data-export-format="${format}"]').click()`);
   let done=false;for(let n=0;n<180;n++){done=await c.evaluate(`__exportTest.shares>${shares}`);if(done)break;await pause(500)}
   assert(done,`${key} ${format} did not reach native file export`);
   const file=await c.evaluate(`__exportTest.files[${before}]`,60000);assert(file?.data,`${key} ${format} file missing`);
   const data=Buffer.from(file.data,'base64');assert(format==='pdf'?data.subarray(0,5).toString()==='%PDF-':data[0]===255&&data[1]===216);
   await fs.writeFile(`${out}/${key}.${format}`,data);await c.evaluate(`__exportTest.files[${before}].data=''`);
   report.exports.push({section:key,format,bytes:data.length,nativeFileWritten:true,shareIntercepted:true});
  }
 }
 await nav('Upload to ERP');const erp=await c.evaluate(`(()=>{const buttons=[...document.querySelectorAll('button')];return {photo:document.querySelectorAll('[data-photo-entry]').length,upload:buttons.filter(b=>/Auto-Upload/.test(b.innerText)).length,gridY:document.querySelector('[data-offline-ocr]')?.getBoundingClientRect().top,uploadY:buttons.find(b=>/Auto-Upload/.test(b.innerText))?.getBoundingClientRect().top,overflow:document.documentElement.scrollWidth-innerWidth}})()`);assert.equal(erp.photo,1);assert.equal(erp.upload,1);assert(erp.uploadY>erp.gridY);assert(erp.overflow<=1);report.erp=erp;await shot('erp');
 await nav('Settings');assert(await c.evaluate("!!document.querySelector('[data-settings-manual]')&&!!document.querySelector('[data-settings-ocr-monitor]')"));
 await c.evaluate("document.querySelector('[data-settings-manual]').open=true;const q=document.querySelector('[aria-label=\"यूज़र मैनुअल में खोजें\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(q,'quota');q.dispatchEvent(new Event('input',{bubbles:true}));q.dispatchEvent(new Event('change',{bubbles:true}))");await pause(150);
 assert(await c.evaluate("document.querySelector('[data-user-manual]').innerText.includes('OCR provider')"));await shot('manual');
 await c.evaluate("document.querySelector('[data-settings-manual]').open=false;document.querySelector('[data-settings-ocr-monitor]').open=true");await pause(250);await shot('ocr-monitor');
 report.manualSearch=true;report.monitorInSettings=true;report.passed=true;
}catch(e){report.error=e.message;process.exitCode=1}
finally{await c.evaluate("(()=>{if(window.__exportTest){window.Capacitor.nativePromise=__exportTest.native;delete window.__exportTest}})()").catch(()=>{});await fs.writeFile(`${out}/report.json`,JSON.stringify(report,null,2));c.close();console.log(report)}

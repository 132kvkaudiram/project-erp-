// 8 MB transport fixture: approved JPEG pixels + ignored trailing bytes.
// Measures photo loading/alignment, not network OCR, and never applies data.
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {connectMobile} from './mobile_cdp.mjs';
const version=JSON.parse(await readFile('package.json','utf8')).version,tag=process.argv[2]||'after';
assert(['before','after'].includes(tag));const out=`verification/mobile-keys-${version}`;await mkdir(out,{recursive:true});
const image=(await readFile('C:/Users/Sandeep/Downloads/IMG20261014161816.jpg')).toString('base64');
const c=await connectMobile(),pause=ms=>new Promise(r=>setTimeout(r,ms));
try{
 const before=await c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').map(k=>[k,localStorage.getItem(k)]))`);
 await c.evaluate(`(async()=>{document.querySelector('[aria-label="Close grid alignment"]')?.click();const raw=await(await fetch('data:image/jpeg;base64,${image}')).blob(),file=new File([raw,new Uint8Array(8000000-raw.size)],'Kauriram-8MB-transport-fixture.jpg',{type:'image/jpeg'}),dt=new DataTransfer();dt.items.add(file);const input=document.querySelector('[data-offline-ocr="erp"] input[type=file]');if(!input)throw Error('ERP panel required');input.files=dt.files;window.__largePhotoStart=performance.now();input.dispatchEvent(new Event('change',{bubbles:true}));})()`);
 let result;for(let n=0;n<300;n++){result=await c.evaluate(`(()=>{const m=document.querySelector('[data-erp-grid-align]');let f=m?.[Object.keys(m||{}).find(k=>k.startsWith('__reactFiber'))];while(f&&typeof f.type!=='function')f=f.return;return {ms:performance.now()-window.__largePhotoStart,modal:!!m,sourceKind:f?.memoizedProps.imageSrc?.split(':')[0],status:m?.querySelector('[role=status]')?.innerText,text:m?.querySelector('[data-grid-detection]')?.innerText,lines:m?.querySelectorAll('[data-grid-line]').length,error:m?.querySelector('[role=alert]')?.innerText,overflow:document.documentElement.scrollWidth-innerWidth}})()`);if(result.text||result.error)break;await pause(100)}
 assert(!result.error,result.error);assert.equal(result.lines,94);assert(result.text);assert.equal(result.overflow,0);
 const uri=await c.evaluate(`document.querySelector('[data-grid-photo]').getAttribute('href')`),pixels=Buffer.from(uri.split(',')[1],'base64');
 const report={version,tag,fixtureBytes:8000000,originalPhoto:'IMG20261014161816.jpg',fixtureDescription:'Original JPEG + trailing padding; same decoded pixels, not a new 8MB camera capture',...result,flatImageSha256:createHash('sha256').update(pixels).digest('hex'),ocrRequests:0};
 await c.evaluate(`document.querySelector('[aria-label="Close grid alignment"]').click();delete window.__largePhotoStart`);
 const after=await c.evaluate(`Object.fromEntries(Object.keys(localStorage).filter(k=>k.startsWith('erp_uploaded_')||k==='erp_last_scan_snap').map(k=>[k,localStorage.getItem(k)]))`);assert.deepEqual(after,before);report.businessRecordsUnchanged=true;
 await writeFile(`${out}/large-photo-${tag}.json`,JSON.stringify(report,null,2));console.log(report);
 if(tag==='after'){const previous=JSON.parse(await readFile(`${out}/large-photo-before.json`,'utf8'));assert.equal(report.flatImageSha256,previous.flatImageSha256,'Loading optimization altered the aligned image pixels');assert.equal(report.sourceKind,'blob');console.log({alignedImageIdentical:true,beforeMs:previous.ms,afterMs:report.ms});}
}finally{c.close()}

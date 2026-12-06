import {connectMobile} from './mobile_cdp.mjs';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const version=JSON.parse(await readFile('package.json','utf8')).version,out=`verification/mobile-keys-${version}`;
await mkdir(out,{recursive:true});
const pid=execFileSync('adb',['shell','pidof','com.kauriram.energy'],{encoding:'utf8'}).trim();execFileSync('adb',['forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`]);
const c=await connectMobile();const pause=ms=>new Promise(r=>setTimeout(r,ms));
try{
 if(process.argv.includes('--calibrate')){
  await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText==='☰');b.click()})()`);await pause(100);
  await c.evaluate(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Upload to ERP'));b.click()})()`);await pause(600);
  await c.evaluate(`(()=>{const s=document.querySelector('select[aria-label="OCR विकल्प"]');s.value='offline';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await pause(300);
  const image=(await readFile('C:/Users/Sandeep/Downloads/IMG_20261013_174816_1.jpg')).toString('base64');
  const dims=await c.evaluate(`(async()=>{const img=new Image();img.src='data:image/jpeg;base64,${image}';await img.decode();let w=img.naturalWidth,h=img.naturalHeight;const src=document.createElement('canvas');src.width=Math.max(w,h);src.height=Math.min(w,h);const ctx=src.getContext('2d');if(w<h){ctx.translate(0,w);ctx.rotate(-Math.PI/2)}ctx.drawImage(img,0,0);w=src.width;h=src.height;const box=document.createElement('canvas');box.width=Math.round(w*.925);box.height=Math.round(h*.467);box.getContext('2d').drawImage(src,w*.055,h*.198,w*.925,h*.467,0,0,box.width,box.height);const blob=await new Promise(r=>box.toBlob(r,'image/jpeg',.97));const dt=new DataTransfer();dt.items.add(new File([blob],'phone-logsheet-reading-grid.jpg',{type:'image/jpeg'}));const input=document.querySelector('[data-offline-ocr] input[type=file]');input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));return {width:img.naturalWidth,height:img.naturalHeight,cropWidth:box.width,cropHeight:box.height}})()`,60000);console.log(dims);await pause(1200);
  await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Full Photo')).click()})()`);await pause(200);
  await c.evaluate(`(()=>{[...document.querySelectorAll('button')].find(b=>b.innerText.includes('Use Cropped')).click()})()`);await pause(1800);
  const state=await c.evaluate(`({body:document.querySelector('[data-offline-ocr]').innerText,lines:[...document.querySelectorAll('[data-offline-ocr] svg line')].map(e=>({x:e.getAttribute('x1'),y:e.getAttribute('y1')})),svg:document.querySelector('[data-offline-ocr] svg')?.outerHTML})`);
  await writeFile(out+'/offline-calibration.json',JSON.stringify({...dims,...state},null,2));console.log({body:state.body.slice(0,1500)});
  const overlay=await c.evaluate(`(async()=>{const svg=document.querySelector('[data-offline-ocr] svg'),uri='data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(svg.outerHTML.replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" '))));const im=new Image();im.src=uri;await im.decode();const ca=document.createElement('canvas');ca.width=im.naturalWidth;ca.height=im.naturalHeight;ca.getContext('2d').drawImage(im,0,0);return ca.toDataURL('image/png').split(',')[1]})()`);await writeFile(out+'/offline-calibration.png',Buffer.from(overlay,'base64'));
 }else if(process.argv.includes('--scan')){
  await c.evaluate(`(()=>{const p=document.querySelector('[data-offline-ocr]');p.querySelector('input[type=checkbox]').click();const i=p.querySelector('input[aria-label="Offline OCR hours"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'13');i.dispatchEvent(new Event('input',{bubbles:true}));[...p.querySelectorAll('button')].find(b=>b.innerText.includes('बॉक्स पढ़ें')).click()})()`);
  const start=Date.now();let state;
  for(let i=0;i<240;i++){state=await c.evaluate(`({body:document.querySelector('[data-offline-ocr]').innerText,result:JSON.parse(localStorage.getItem('kauriram_offline_grid_last')||'null')})`);if(state.result?.at>=start-1000)break;await pause(500)}
  await pause(300);state=await c.evaluate(`({body:document.querySelector('[data-offline-ocr]').innerText,result:JSON.parse(localStorage.getItem('kauriram_offline_grid_last')||'null')})`);
  await writeFile(out+'/offline-erp-result.json',JSON.stringify(state,null,2));console.log({ms:Date.now()-start,source:state.result?.offline,networkRequests:state.result?.networkRequests,readings:state.result?.readings.map(r=>({hour:r.hour,key:r.key,value:r.value,status:r.status,raw:r.evidence.map(e=>e.text)})),tail:state.body.slice(-800)});
 }else console.log(await c.evaluate(`({body:document.body.innerText.slice(0,600),result:JSON.parse(localStorage.getItem('kauriram_offline_grid_last')||'null')?.readings?.length})`));
}finally{c.close()}

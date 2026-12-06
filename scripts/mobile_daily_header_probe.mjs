// Printed-heading location experiment in APK; no cloud or business writes.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
const c=await connectMobile();
try{
 const bytes=await readFile('IMG_20261013_174816_1.jpg');
 const r=await c.evaluate(`(async()=>{const im=new Image();im.src='data:image/jpeg;base64,${bytes.toString('base64')}';await im.decode();const k=Math.min(1,3000/Math.max(im.naturalWidth,im.naturalHeight)),cv=document.createElement('canvas');cv.width=Math.round(im.naturalWidth*k);cv.height=Math.round(im.naturalHeight*k);cv.getContext('2d').drawImage(im,0,0,cv.width,cv.height);const start=Date.now();const r=await window.Capacitor.nativePromise('OfflineOcr','recognize',{base64:cv.toDataURL('image/jpeg',.97).split(',')[1]});return {...r,ms:Date.now()-start,source:[im.naturalWidth,im.naturalHeight]}})()`,50000);
 await mkdir('verification/daily-full-page',{recursive:true});await writeFile('verification/daily-full-page/offline-header-probe.json',JSON.stringify(r,null,2));
 console.log({ms:r.ms,source:r.source,size:[r.width,r.height],elements:r.elements.length,headers:r.elements.filter(e=>/पिछ|वर्त|prev|present|current|reading|रीड|अन्तर|गुणांक/i.test(e.text)),networkRequests:r.networkRequests});
}finally{c.close()}

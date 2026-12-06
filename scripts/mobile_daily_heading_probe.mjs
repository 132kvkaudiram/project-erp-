// Read printed headings locally on the actual phone; no cloud or business writes.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {connectMobile} from './mobile_cdp.mjs';
import {findDailyHeaderHints} from '../src/lib/dailyHeaderHints.js';
const photo=process.argv[2];if(!photo)throw Error('Photo required');
const data=await readFile(photo),c=await connectMobile();
try{
 const r=await c.evaluate(`(async()=>{const image=new Image();image.src='data:image/jpeg;base64,${data.toString('base64')}';await image.decode();const k=Math.min(1,3000/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.round(image.width*k);canvas.height=Math.round(image.height*k);canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);return await window.Capacitor.nativePromise('OfflineOcr','recognize',{base64:canvas.toDataURL('image/jpeg',.97).split(',')[1]})})()`,60000);
 const hints=findDailyHeaderHints(r.elements,r.width,r.height);
 const headingElements=r.elements.filter(e=>/पिछ|वर्त|prev|pres|current|अन्त|अंतर|difference/i.test(e.text));
 await mkdir('verification/mobile-keys-1.3.72/header-probe',{recursive:true});
 await writeFile('verification/mobile-keys-1.3.72/header-probe/printed-headings.json',JSON.stringify({width:r.width,height:r.height,hints,headingElements,networkRequests:r.networkRequests},null,2));
 console.log({width:r.width,height:r.height,hints,headingElements,networkRequests:r.networkRequests});
}finally{c.close()}

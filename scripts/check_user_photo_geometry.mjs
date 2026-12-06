import fs from 'node:fs/promises';
import sharp from 'sharp';
import {detectDailyReadingTable} from '../src/lib/dailyTableDetection.js';
import {detectErpTableQuad} from '../src/lib/erpTableDetection.js';
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const names=['IMG_20260831_223439.jpg','IMG_20260927_115311_1 (1).jpg','IMG_20260919_154904.jpg','IMG_20260919_154914.jpg','IMG_20260927_115345_1 (1).jpg'];
await fs.mkdir('verification/mobile-keys-1.3.71/photo-suite',{recursive:true});
const results=[];
for(const [i,name] of names.entries()){
const path='C:/Users/Sandeep/Downloads/'+name;
const {data,info}=await sharp(path).rotate(i===4?270:0).resize({width:2600,height:2600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
const start=Date.now(),bin=binarise(toGray(data,info.width,info.height),info.width,info.height),daily=detectDailyReadingTable(bin,info.width,info.height),erp=detectErpTableQuad(bin,info.width,info.height);
results.push({name,w:info.width,h:info.height,rotation:i===4?270:0,daily,erp,ms:Date.now()-start});
console.log({name,daily:daily.ok,erp:erp.ok,dailyReason:daily.reason,erpReason:erp.reason,ms:Date.now()-start});
}
await fs.writeFile('verification/mobile-keys-1.3.71/photo-suite/local-detection.json',JSON.stringify(results,null,2));

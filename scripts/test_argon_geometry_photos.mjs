import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import path from 'node:path';
import {detectErpTableQuad} from '../src/lib/erpTableDetection.js';
import {detectDailyReadingTable} from '../src/lib/dailyTableDetection.js';
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const folder=process.env.KAURIRAM_PHOTOS_DIR||'C:/Users/Sandeep/Downloads';
const names=['IMG20261014161808.jpg','IMG20261014161816 (1).jpg','IMG20261001171542.jpg','IMG20261001171600.jpg','IMG20261001171517.jpg','IMG_20261004_065954.jpg','IMG20261001171631.jpg','IMG_20261004_070123.jpg','IMG20261014161825.jpg'];
const completeDaily=new Set([3,4,5,7]),out=[];
for(const [index,name] of names.entries()){
 const source=path.join(folder,name),meta=await sharp(source).metadata();
 const photo=await sharp(source).rotate(meta.height>meta.width?270:0).toBuffer();
 const {data,info}=await sharp(photo).resize({width:1600,height:1600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const binary=binarise(toGray(data,info.width,info.height),info.width,info.height),current=detectErpTableQuad(binary,info.width,info.height);
 assert(current.ok,name);
 if(index===0||index===1)assert(current.quad[1].x<1550&&current.quad[2].x<1570,'Dark desk must remain outside table');
 if(index===5)assert(current.edgeClipped,'Photo touches right edge; cannot claim complete border');
 const large=await sharp(photo).resize({width:2600,height:2600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const daily=detectDailyReadingTable(binarise(toGray(large.data,large.info.width,large.info.height),large.info.width,large.info.height),large.info.width,large.info.height);
 assert.equal(daily.ok,completeDaily.has(index+1),name);
 out.push({name,erp:current.ok,daily:daily.ok,edgeClipped:current.edgeClipped});
}
// Earlier full-register fixtures must still detect Previous/Present. Text and
// original pixels are not modified by the new detection thumbnails.
for(const name of ['IMG_20261013_174816_1.jpg','IMG_20260919_154904.jpg']){
 const {data,info}=await sharp(path.join(folder,name)).rotate().resize({width:2600,height:2600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 assert(detectDailyReadingTable(binarise(toGray(data,info.width,info.height),info.width,info.height),info.width,info.height).ok,`Earlier register ${name}`);
}
await fs.mkdir('verification/argon75',{recursive:true});await fs.writeFile('verification/argon75/geometry-regression.json',JSON.stringify(out,null,2));
console.log('PASS nine source photos: ERP detection, four complete Daily tables, cropped Daily abstention, clipped-edge warning; two earlier full registers retained.');

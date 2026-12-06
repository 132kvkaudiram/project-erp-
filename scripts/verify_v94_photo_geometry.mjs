import sharp from 'sharp';
import fs from 'node:fs';
import {toGray} from '../src/lib/scanImagePixels.js';
import {findErpPhotoPose} from '../src/lib/erpPhotoPose.js';
import {detectDailyReadingTableTilted} from '../src/lib/dailyTableDetection.js';
import {binarise} from '../src/lib/scanImagePixels.js';
const out='verification/mobile-keys-1.3.94';fs.mkdirSync(out,{recursive:true});
const report=[];
for(const file of ['IMG_20261013_174816_1.jpg','IMG20261001171517.jpg']){
 const source=await sharp(file).rotate().toBuffer();
 for(const angle of [0,8,-8,20,-20,90,180,270]){
  const {data,info}=await sharp(source).rotate(angle,{background:'#999'}).resize({width:1600,height:1600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const start=Date.now();const found=await findErpPhotoPose(toGray(data,info.width,info.height),info.width,info.height);
  const item={file,angle,ms:Date.now()-start,ok:!!found,turn:found?.turns,skew:found?.detection.skewDeg,basis:found?.orientationBasis,quad:found?.detection.quad};report.push(item);console.log(JSON.stringify(item));
  if(found&&angle===0){const {w,h}=found;const oriented=await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).rotate(-90*found.turns).png().toBuffer();const polygon=found.detection.quad.map(p=>`${p.x},${p.y}`).join(' ');await sharp(oriented).composite([{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><polygon points="${polygon}" fill="none" stroke="#00b85b" stroke-width="3"/></svg>`)}]).png().toFile(`${out}/${file}-erp.png`);}
 }
 const {data,info}=await sharp(source).resize({width:2600,height:2600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const gray=toGray(data,info.width,info.height),daily=detectDailyReadingTableTilted(binarise(gray,info.width,info.height),info.width,info.height,{gray,threshold:binarise,wide:true});
 console.log(JSON.stringify({file,daily}));report.push({file,daily});
 if(daily.ok){const polygon=daily.quad.map(p=>`${p.x},${p.y}`).join(' ');await sharp(data,{raw:{width:info.width,height:info.height,channels:4}}).composite([{input:Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${info.width}" height="${info.height}"><polygon points="${polygon}" fill="none" stroke="#00b85b" stroke-width="4"/></svg>`)}]).png().toFile(`${out}/${file}-daily.png`);}
}
fs.writeFileSync(`${out}/sample-geometry.json`,JSON.stringify(report,null,2));
if(report.filter(r=>'angle' in r).some(r=>!r.ok))process.exitCode=1;

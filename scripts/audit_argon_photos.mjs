// Reproducible local geometry audit: photos remain local; no provider requests.
import fs from 'node:fs/promises';
import sharp from 'sharp';
import {detectErpTableQuad} from '../src/lib/erpTableDetection.js';
import {detectDailyReadingTable} from '../src/lib/dailyTableDetection.js';
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const stage=process.argv[2]||'candidate';if(!/^[a-z0-9-]+$/.test(stage))throw Error('Invalid stage');
const names=['IMG20261014161808.jpg','IMG20261014161816 (1).jpg','IMG20261001171542.jpg','IMG20261001171600.jpg','IMG20261001171517.jpg','IMG_20261004_065954.jpg','IMG20261001171631.jpg','IMG_20261004_070123.jpg','IMG20261014161825.jpg'];
const out=`verification/argon75/${stage}`;await fs.mkdir(out,{recursive:true});const results=[];
for(const [index,name] of names.entries()){
 const path='C:/Users/Sandeep/Downloads/'+name,meta=await sharp(path).metadata(),rotation=meta.height>meta.width?270:0;
 const photo=await sharp(path).rotate(rotation).toBuffer();
 const prepare=async size=>sharp(photo).resize({width:size,height:size,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const small=await prepare(1600),large=await prepare(2600);const start=Date.now();
 const run=(fn,p)=>fn(binarise(toGray(p.data,p.info.width,p.info.height),p.info.width,p.info.height),p.info.width,p.info.height);
 const erp=run(detectErpTableQuad,small),daily=run(detectDailyReadingTable,large);
 const result={index:index+1,name,rotation,w:small.info.width,h:small.info.height,dailyWidth:large.info.width,dailyHeight:large.info.height,erp,daily,ms:Date.now()-start};results.push(result);
 const line=(quad,color)=>quad?`<polygon points="${quad.map(p=>p.x+','+p.y).join(' ')}" fill="none" stroke="${color}" stroke-width="3"/>`:'';
 const dailyQuad=daily.quad?.map(p=>({x:p.x*small.info.width/large.info.width,y:p.y*small.info.height/large.info.height}));
 const svg=`<svg width="${small.info.width}" height="${small.info.height}">${line(erp.quad,'#ff2020')}${line(dailyQuad,'#00bbff')}</svg>`;
 await sharp(small.data,{raw:small.info}).composite([{input:Buffer.from(svg)}]).jpeg({quality:94}).toFile(`${out}/${String(index+1).padStart(2,'0')}.jpg`);
 console.log({index:index+1,name,erp:erp.ok,erpReason:erp.reason,quad:erp.quad,daily:daily.ok,dailyReason:daily.reason,ms:result.ms});
 await fs.writeFile(`${out}/results.json`,JSON.stringify(results,null,2));
}

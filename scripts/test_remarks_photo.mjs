// Real canvas verification of Supply OCR input. No OCR/API, storage or phone use.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {createRequire} from 'node:module';
import {build} from 'esbuild';

const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const version=JSON.parse(await fs.readFile('package.json','utf8')).version;
const out=path.resolve(`verification/mobile-keys-${version}/remarks-photo-input`);
await fs.mkdir(out,{recursive:true});
const bundle=await build({stdin:{contents:"export {prepareRemarksPhoto} from './src/lib/remarksPhoto.js';",resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'remarksPhoto',platform:'browser'});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
const report={externalRequests:[],fixtures:[]};
try{
 const page=await browser.newPage();
 await page.route('**/*',route=>{report.externalRequests.push(route.request().url());return route.abort()});
 await page.setContent('<!doctype html><html><body></body></html>');
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 report.pixels=await page.evaluate(async()=>{
  const source=document.createElement('canvas');source.width=760;source.height=480;
  const s=source.getContext('2d');s.fillStyle='#fff';s.fillRect(0,0,760,480);
  s.fillStyle='#1643b9';s.font='34px cursive';s.fillText('17:40  72.8  Cap/Bank ON',18,80);
  s.fillStyle='#f5f5f5';s.fillRect(300,150,3,3);
  for(const [x,y] of [[0,0],[750,0],[0,470],[750,470]]){s.fillStyle='#245faf';s.fillRect(x,y,10,10)}
  const uri=source.toDataURL('image/png'),toDataURL=HTMLCanvasElement.prototype.toDataURL;let result;
  HTMLCanvasElement.prototype.toDataURL=function(...args){result=this;return toDataURL.apply(this,args)};
  try{await remarksPhoto.prepareRemarksPhoto(uri)}finally{HTMLCanvasElement.prototype.toDataURL=toDataURL}
  const ctx=result.getContext('2d'),reference=ctx.getImageData(0,40,760,480).data,original=s.getImageData(0,0,760,480).data,gray=ctx.getImageData(0,560,760,480).data;
  let changedOriginal=0,nonGray=0;for(let i=0;i<original.length;i++){if(reference[i]!==original[i])changedOriginal++}for(let i=0;i<gray.length;i+=4)if(gray[i]!==gray[i+1]||gray[i]!==gray[i+2])nonGray++;
  const at=(x,y)=>Array.from(gray.slice((y*760+x)*4,(y*760+x)*4+4));
  return {size:[result.width,result.height],changedOriginal,nonGray,faintMark:at(301,151),paper:at(600,250),corners:[[1,1],[758,1],[1,478],[758,478]].map(([x,y])=>at(x,y))};
 });
 assert.equal(report.pixels.changedOriginal,0,'Colour reference remains pixel-identical before JPEG');
 assert.equal(report.pixels.nonGray,0,'Enhanced copy is grayscale');
 assert(report.pixels.faintMark[0]>0&&report.pixels.faintMark[0]<245,'Faint punctuation survives, gently darkened');
 assert.deepEqual(report.pixels.paper,[255,255,255,255],'Blank white paper stays blank');
 assert(report.pixels.corners.every(v=>v[0]<240),'Full four boundaries survive both full-remarks copies');
 for(const file of ['verification/mobile-keys-1.3.73/26-sept-remarks-original.png','verification/argon75/photo7-remarks.jpg']){
  try{await fs.access(file)}catch{continue}
  const data=await fs.readFile(file),type=file.endsWith('.png')?'png':'jpeg',uri=`data:image/${type};base64,${data.toString('base64')}`;
  const result=await page.evaluate(async uri=>{const source=new Image();source.src=uri;await source.decode();const start=performance.now(),base64=await remarksPhoto.prepareRemarksPhoto(uri),ms=Math.round(performance.now()-start),output=new Image();output.src=`data:image/jpeg;base64,${base64}`;await output.decode();return {base64,source:[source.naturalWidth,source.naturalHeight],output:[output.naturalWidth,output.naturalHeight],ms}},uri);
  const name=`${path.basename(file,path.extname(file))}-prepared.jpg`,jpg=Buffer.from(result.base64,'base64');await fs.writeFile(path.join(out,name),jpg);delete result.base64;
  const [w,h]=result.source,scale=Math.min(1,2400/Math.max(w,h)),sw=Math.round(w*scale),sh=Math.round(h*scale),oldArea=(sw+Math.round(sw*.22)*2+20)*(sh*2+40),newArea=result.output[0]*result.output[1];
  assert(newArea<oldArea*1.1,'Uses former blank panel area; output dimensions grow less than 10%');
  report.fixtures.push({file,...result,bytes:jpg.length,areaGrowth:Number((newArea/oldArea).toFixed(3))});
 }
 assert.deepEqual(report.externalRequests,[]);report.passed=true;
}catch(e){report.error=e.stack;process.exitCode=1}
finally{await browser.close();await fs.writeFile(path.join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2))}

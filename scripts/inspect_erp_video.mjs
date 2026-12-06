import {createRequire} from 'node:module';
import fs from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import sharp from 'sharp';
const require=createRequire('C:/Users/Sandeep/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/package.json');
const {chromium}=require('playwright');
const out='verification/mobile-keys-1.3.76/video';await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--allow-file-access-from-files']});
try{
 const page=await browser.newPage();
 await page.goto(pathToFileURL('C:/Users/Sandeep/Downloads/VID-20261022-WA0103.mp4').href);
 await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2);
 const meta=await page.evaluate(()=>{const v=document.querySelector('video');v.pause();return {duration:v.duration,width:v.videoWidth,height:v.videoHeight}});console.log(meta);
 const thumbs=[];
 for(let t=0;t<meta.duration;t+=4){
  const data=await page.evaluate(async t=>{const v=document.querySelector('video');v.currentTime=t;await new Promise(r=>v.addEventListener('seeked',r,{once:true}));const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);return c.toDataURL('image/jpeg',.92).split(',')[1]},t);
  const file=`${out}/${String(t).padStart(3,'0')}.jpg`;await fs.writeFile(file,Buffer.from(data,'base64'));
  const thumbnail=await sharp(Buffer.from(data,'base64')).resize({width:240}).extend({top:24,bottom:0,left:0,right:0,background:'white'}).composite([{input:Buffer.from(`<svg width="240" height="24"><text x="5" y="18" font-size="16">${t}s</text></svg>`),top:0,left:0}]).toBuffer();thumbs.push(thumbnail);
 }
 const h=(await sharp(thumbs[0]).metadata()).height;
 await sharp({create:{width:240*5,height:h*Math.ceil(thumbs.length/5),channels:3,background:'white'}}).composite(thumbs.map((input,i)=>({input,left:(i%5)*240,top:Math.floor(i/5)*h}))).jpeg().toFile(`${out}/contact.jpg`);
 await fs.writeFile(`${out}/metadata.json`,JSON.stringify(meta));
}finally{await browser.close()}

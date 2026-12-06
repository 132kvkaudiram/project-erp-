// Daily Energy (Previous/Present) table detection under synthetic tilt.
import sharp from 'sharp';
import fs from 'node:fs/promises';
import * as D from '../src/lib/dailyTableDetection.js';
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const photos=process.argv.slice(2).length?process.argv.slice(2):['IMG_20261013_174816_1.jpg','IMG20261001171517.jpg'];
const DETECT=process.env.DETECT==='old'||!D.detectDailyReadingTableTilted?(b,w,h)=>D.detectDailyReadingTable(b,w,h):(b,w,h,o)=>D.detectDailyReadingTableTilted(b,w,h,o);
// Expanded canvas: the whole sheet stays in frame, as in a real tilted photo.
function rotate(g,w,h,deg){const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),ow=Math.ceil(Math.abs(w*c)+Math.abs(h*s)),oh=Math.ceil(Math.abs(w*s)+Math.abs(h*c)),cx=w/2,cy=h/2,ox=ow/2,oy=oh/2,o=new Uint8ClampedArray(ow*oh);for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){const fx=cx+(x-ox)*c+(y-oy)*s,fy=cy-(x-ox)*s+(y-oy)*c,x0=Math.floor(fx),y0=Math.floor(fy);if(x0<0||y0<0||x0>=w-1||y0>=h-1){o[y*ow+x]=150;continue}const u=fx-x0,v=fy-y0,i=y0*w+x0;o[y*ow+x]=g[i]*(1-u)*(1-v)+g[i+1]*u*(1-v)+g[i+w]*(1-u)*v+g[i+w+1]*u*v}return {o,ow,oh,fwd:p=>({x:ox+(p.x-cx)*c-(p.y-cy)*s,y:oy+(p.x-cx)*s+(p.y-cy)*c})}}
const report=[];
for(const name of photos){
 const {data,info}=await sharp(name).rotate().resize({width:2600,height:2600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const w=info.width,h=info.height,g=toGray(data,w,h),base=DETECT(binarise(g,w,h),w,h,{gray:g,threshold:binarise});
 console.log(`\n${name} ${w}x${h} base ok=${base.ok} ${base.reason||base.method}`);
 if(base.ok)console.log(' quad',base.quad.map(p=>`${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(' '));
 const row=base.ok?Math.hypot(base.quad[3].x-base.quad[0].x,base.quad[3].y-base.quad[0].y)/25:0;
 for(const d of [-12,-8,-5,-3,3,5,8,12]){
  const {o,ow,oh,fwd}=rotate(g,w,h,d),t=Date.now(),r=DETECT(binarise(o,ow,oh),ow,oh,{gray:o,threshold:binarise});
  const e=base.ok&&r.ok?Math.max(...r.quad.map((p,i)=>{const q=fwd(base.quad[i]);return Math.hypot(p.x-q.x,p.y-q.y)})):null;
  const out=base.ok&&base.quad.map(fwd).some(q=>q.x<2||q.y<2||q.x>ow-3||q.y>oh-3);
  const v=out?(r.ok?'OUT-ok':'OUT'):!r.ok?'FAIL':e==null?'ok?':e<row*.5?'OK':'WRONG';report.push({name,d,v,e,row});
  console.log(` rot${d}`.padEnd(8),v.padEnd(5),`err=${e==null?'-':e.toFixed(1)} row≈${row.toFixed(1)}`,r.ok?r.method:r.reason,'skew',r.measuredSkewDeg,`${Date.now()-t}ms`);
 }
}
console.log('SUMMARY',report.reduce((a,r)=>(a[r.v]=(a[r.v]||0)+1,a),{}));
await fs.writeFile('verification/tilt-grid-1.3.90/daily-'+(process.env.TAG||'baseline')+'.json',JSON.stringify(report,null,1));

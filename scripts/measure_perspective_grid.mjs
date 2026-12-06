// ERP + Daily table detection under realistic phone tilt: pitch/yaw keystone,
// roll, and their combinations, applied as true homographies to real photos.
// Expected corners are the straight-photo detection mapped through the same
// transform. Usage: TAG=name [DETECT=old] node scripts/measure_perspective_grid.mjs
import sharp from 'sharp';
import fs from 'node:fs/promises';
import {detectErpTableQuad,detectErpTableQuadTilted} from '../src/lib/erpTableDetection.js';
import * as D from '../src/lib/dailyTableDetection.js';
import {homography,applyHomography,invertHomography,estimateRuleConvergence} from '../src/lib/gridPerspective.js';
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const photos=process.argv.slice(2).length?process.argv.slice(2):['IMG_20261013_174816_1.jpg','IMG20261001171517.jpg'];
const OLD=process.env.DETECT==='old',MODE=process.env.TABLE||'erp',W=MODE==='daily'?2600:1600;
const DETECT=MODE==='daily'?(b,w,h,o)=>D.detectDailyReadingTableTilted(b,w,h,o):OLD?detectErpTableQuad:detectErpTableQuadTilted;
async function grayOf(path){const {data,info}=await sharp(path).rotate().resize(MODE==='daily'?{width:W,height:W,fit:'inside'}:{width:W}).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {g:toGray(data,info.width,info.height),w:info.width,h:info.height}}
function warp(src,w,h,inv){const out=new Uint8ClampedArray(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const p=applyHomography(inv,{x,y}),x0=Math.floor(p.x),y0=Math.floor(p.y);if(!(x0>=0&&y0>=0&&x0<w-1&&y0<h-1)){out[y*w+x]=150;continue}const fx=p.x-x0,fy=p.y-y0,i=y0*w+x0;out[y*w+x]=src[i]*(1-fx)*(1-fy)+src[i+1]*fx*(1-fy)+src[i+w]*(1-fx)*fy+src[i+w+1]*fx*fy}return out}
// top/bottom/left/right: fraction by which that edge shrinks; roll in degrees;
// the result is fitted back inside the frame with a small margin.
function tilt(w,h,{top=0,bottom=0,left=0,right=0,roll=0}){
 let q=[{x:w*top/2,y:h*left/2},{x:w*(1-top/2),y:h*right/2},{x:w*(1-bottom/2),y:h*(1-right/2)},{x:w*bottom/2,y:h*(1-left/2)}];
 const a=roll*Math.PI/180,c=Math.cos(a),s=Math.sin(a);q=q.map(p=>({x:w/2+(p.x-w/2)*c-(p.y-h/2)*s,y:h/2+(p.x-w/2)*s+(p.y-h/2)*c}));
 const x0=Math.min(...q.map(p=>p.x)),x1=Math.max(...q.map(p=>p.x)),y0=Math.min(...q.map(p=>p.y)),y1=Math.max(...q.map(p=>p.y)),k=Math.min(1,.97*w/(x1-x0),.97*h/(y1-y0));
 q=q.map(p=>({x:w/2+(p.x-(x0+x1)/2)*k,y:h/2+(p.y-(y0+y1)/2)*k}));
 const fwd=homography([{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}],q);return {fwd,inv:invertHomography(fwd)};
}
const CASES=[['straight',{}],['top.10',{top:.1}],['top.18',{top:.18}],['top.25',{top:.25}],['top.32',{top:.32}],['bottom.18',{bottom:.18}],['bottom.28',{bottom:.28}],
 ['left.12',{left:.12}],['left.22',{left:.22}],['right.12',{right:.12}],['right.22',{right:.22}],
 ['top.15+right.12',{top:.15,right:.12}],['bottom.15+left.12',{bottom:.15,left:.12}],['top.22+left.18',{top:.22,left:.18}],
 ['top.12+roll4',{top:.12,roll:4}],['top.2+roll-6',{top:.2,roll:-6}],['right.15+roll7',{right:.15,roll:7}],['bottom.2+left.1+roll-9',{bottom:.2,left:.1,roll:-9}],['top.25+right.15+roll5',{top:.25,right:.15,roll:5}],
 ['roll3',{roll:3}],['roll-8',{roll:-8}],['roll12',{roll:12}]];
const report=[];
for(const name of photos){
 const {g,w,h}=await grayOf(name),opts=MODE==='daily'?{gray:g,threshold:binarise,perspective:!OLD}:{gray:g,threshold:binarise,perspective:!OLD};
 const base=DETECT(binarise(g,w,h),w,h,opts);
 console.log(`\n${name} ${w}x${h} base ok=${base.ok} ${base.reason||base.method}`);
 if(!base.ok)continue;
 const rows=MODE==='daily'?25:28,step=Math.hypot(base.quad[3].x-base.quad[0].x,base.quad[3].y-base.quad[0].y)/rows;
 for(const [label,spec] of CASES){
  const T=tilt(w,h,spec),gg=warp(g,w,h,T.inv),bb=binarise(gg,w,h),t=Date.now();
  const r=DETECT(bb,w,h,{gray:gg,threshold:binarise,perspective:!OLD}),ms=Date.now()-t;
  const expected=base.quad.map(p=>applyHomography(T.fwd,p));
  const e=r.ok?Math.max(...r.quad.map((p,i)=>Math.hypot(p.x-expected[i].x,p.y-expected[i].y))):null;
  const k=expected.reduce((s,p,i)=>s+Math.hypot(p.x-expected[(i+1)%4].x,p.y-expected[(i+1)%4].y),0)/base.quad.reduce((s,p,i)=>s+Math.hypot(p.x-base.quad[(i+1)%4].x,p.y-base.quad[(i+1)%4].y),0);
  const row=step*k,verdict=!r.ok?'FAIL':e<row*.35?'OK':e<row*.6?'LOOSE':'WRONG';
  const cv=estimateRuleConvergence(bb,w,h);
  report.push({name,label,verdict,errPx:e,rowPx:row,ms,method:r.method,reason:r.reason});
  if(process.env.CORNERS&&r.ok)console.log('    corners',r.quad.map((p,i)=>`${(p.x-expected[i].x).toFixed(1)},${(p.y-expected[i].y).toFixed(1)}`).join('  '));
  console.log(` ${label.padEnd(24)} ${verdict.padEnd(5)} err=${e==null?'  - ':e.toFixed(1).padStart(4)}px row≈${row.toFixed(1)} conv r${cv.rowSpreadDeg.toFixed(1)}° c${cv.colSpreadDeg.toFixed(1)}°${cv.significant?'*':' '} ${r.ok?r.method:r.reason} ${ms}ms`);
 }
}
await fs.mkdir('verification/tilt-grid-1.3.95',{recursive:true});
await fs.writeFile(`verification/tilt-grid-1.3.95/${MODE}-${process.env.TAG||'run'}.json`,JSON.stringify(report,null,1));
console.log('\nSUMMARY',report.reduce((a,r)=>(a[r.verdict]=(a[r.verdict]||0)+1,a),{}));

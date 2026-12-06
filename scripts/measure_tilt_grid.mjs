// Baseline/regression: ERP table detection on real logsheet photos under
// synthetic rotation and keystone perspective. Expected quads are the base
// detection mapped through the same transform.
import sharp from 'sharp';
import fs from 'node:fs/promises';
import {detectErpTableQuad,detectErpTableQuadTilted} from '../src/lib/erpTableDetection.js';
import {estimateRuleSkew} from '../src/lib/gridDeskew.js';
const DETECT=process.env.DETECT==='old'?detectErpTableQuad:detectErpTableQuadTilted;
import {toGray,binarise} from '../src/lib/erpStripScan.js';
const photos=process.argv.slice(2).length?process.argv.slice(2):['IMG_20261013_174816_1.jpg','IMG20261001171517.jpg'];
const W=1600;
async function grayOf(path){const {data,info}=await sharp(path).rotate().resize({width:W}).ensureAlpha().raw().toBuffer({resolveWithObject:true});return {g:toGray(data,info.width,info.height),w:info.width,h:info.height}}
// Inverse map warp: dst(x,y)=src(inv(x,y)); fill with paper-ish grey.
function warp(src,w,h,inv,ow=w,oh=h){const out=new Uint8ClampedArray(ow*oh);for(let y=0;y<oh;y++)for(let x=0;x<ow;x++){const p=inv(x,y),sx=p.x,sy=p.y,x0=Math.floor(sx),y0=Math.floor(sy);if(x0<0||y0<0||x0>=w-1||y0>=h-1){out[y*ow+x]=150;continue}const fx=sx-x0,fy=sy-y0,i=y0*w+x0;out[y*ow+x]=src[i]*(1-fx)*(1-fy)+src[i+1]*fx*(1-fy)+src[i+w]*(1-fx)*fy+src[i+w+1]*fx*fy}return out}
function rotation(w,h,deg){const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a),cx=w/2,cy=h/2;return {fwd:p=>({x:cx+(p.x-cx)*c-(p.y-cy)*s,y:cy+(p.x-cx)*s+(p.y-cy)*c}),inv:(x,y)=>({x:cx+(x-cx)*c+(y-cy)*s,y:cy-(x-cx)*s+(y-cy)*c})}}
// Keystone: top edge narrower by k (fraction), optional horizontal shear.
function keystone(w,h,k,side=false){const fwd=p=>{const t=side?p.x/w:p.y/h,sc=1-k*(1-t);return side?{x:p.x,y:h/2+(p.y-h/2)*sc}:{x:w/2+(p.x-w/2)*sc,y:p.y}};const inv=(x,y)=>{const t=side?x/w:y/h,sc=1-k*(1-t);return side?{x,y:h/2+(y-h/2)/sc}:{x:w/2+(x-w/2)/sc,y}};return {fwd,inv}}
const err=(q,e)=>Math.max(...q.map((p,i)=>Math.hypot(p.x-e[i].x,p.y-e[i].y)));
const report=[];
for(const name of photos){
 const {g,w,h}=await grayOf(name);
 const t0=Date.now(),base=DETECT(binarise(g,w,h),w,h,{gray:g,threshold:binarise});
 console.log(`\n${name} ${w}x${h} base ok=${base.ok} ${base.reason||''} bands=${base.bands} ms=${Date.now()-t0}`);
 if(base.ok)console.log(' quad',base.quad.map(p=>`${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(' '));
 const cases=[];
 for(const d of [-12,-9,-6,-4,-2,2,4,6,9,12])cases.push(['rot'+d,rotation(w,h,d)]);
 for(const k of [.08,.15,.22])cases.push(['keyTop'+k,keystone(w,h,k)]);
 for(const k of [.08,.15])cases.push(['keySide'+k,keystone(w,h,k,true)]);
 cases.push(['rot5+key.12',(()=>{const r=rotation(w,h,5),kk=keystone(w,h,.12);return {fwd:p=>r.fwd(kk.fwd(p)),inv:(x,y)=>{const a=r.inv(x,y);return kk.inv(a.x,a.y)}}})()]);
 for(const [label,T] of cases){
  const gg=warp(g,w,h,T.inv),t=Date.now(),bb=binarise(gg,w,h),r=DETECT(bb,w,h,{gray:gg,threshold:binarise}),sk=estimateRuleSkew(bb,w,h),ms=Date.now()-t;
  const e=base.ok&&r.ok?err(r.quad,base.quad.map(T.fwd)):null;
  const step=base.ok?(base.quad[3].y-base.quad[0].y)/28:0;
  const out=base.ok&&base.quad.map(T.fwd).some(q=>q.x<2||q.y<2||q.x>w-3||q.y>h-3);
  const verdict=out?(r.ok?'OUT-ok':'OUT'):!r.ok?'FAIL':e==null?'ok?':e<step*.6?'OK':'WRONG';
  if(process.env.CORNERS&&r.ok)console.log('    corners',r.quad.map((p,i)=>{const q=T.fwd(base.quad[i]);return (p.x-q.x).toFixed(1)+','+(p.y-q.y).toFixed(1)}).join('  '));
  report.push({name,label,verdict,ok:r.ok,reason:r.reason,errPx:e,rowPx:step,ms,method:r.method});
  console.log(` ${label.padEnd(12)} ${verdict.padEnd(5)} err=${e==null?'-':e.toFixed(1)}px (row≈${step.toFixed(1)}) skew=${sk.deg}° conf=${sk.confidence.toFixed(1)} ${r.ok?r.method:r.reason} ${ms}ms`);
 }
}
await fs.writeFile('verification/tilt-grid-1.3.90/'+(process.env.TAG||'baseline')+'.json',JSON.stringify(report,null,1));
const s=report.reduce((a,r)=>(a[r.verdict]=(a[r.verdict]||0)+1,a),{});
console.log('\nSUMMARY',s);

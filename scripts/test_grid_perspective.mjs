// Perspective (keystone) correction for ruled logsheet tables.
// Run: node scripts/test_grid_perspective.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {homography,applyHomography,invertHomography,ruleStrokePixels,estimateRuleConvergence,perspectiveFrame,warpGrayToFrame,detectWithPerspective} from '../src/lib/gridPerspective.js';
import {detectErpTableQuadTilted} from '../src/lib/erpTableDetection.js';
import {measureErpPhotoTurn} from '../src/lib/erpPhotoPose.js';
import {toGray,binarise} from '../src/lib/erpStripScan.js';

const W=1200,H=760;
// A flat ruled sheet: 29 row rules, 33 column rules, plus short "handwriting" strokes.
function sheet(){
 const g=new Uint8ClampedArray(W*H).fill(235);
 const x0=90,x1=1110,y0=110,y1=650;
 for(let r=0;r<=28;r++){const y=Math.round(y0+(y1-y0)*r/28);for(let x=x0;x<=x1;x++){g[y*W+x]=30;g[(y+1)*W+x]=30}}
 for(let c=0;c<=32;c++){const x=Math.round(x0+(x1-x0)*c/32);for(let y=y0;y<=y1;y++){g[y*W+x]=30;g[y*W+x+1]=30}}
 let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
 for(let i=0;i<700;i++){const x=Math.round(x0+rnd()*(x1-x0-12)),y=Math.round(y0+rnd()*(y1-y0-8));for(let k=0;k<7;k++)g[(y+(k>>1))*W+x+k]=60}
 return g;
}
const corners=[{x:0,y:0},{x:W,y:0},{x:W,y:H},{x:0,y:H}];
// Camera tilt as a true homography: `top` narrows the top edge, `left` shortens the left edge.
function tilt({top=0,bottom=0,left=0,right=0,roll=0}){
 let q=[{x:W*top/2,y:H*left/2},{x:W*(1-top/2),y:H*right/2},{x:W*(1-bottom/2),y:H*(1-right/2)},{x:W*bottom/2,y:H*(1-left/2)}];
 const a=roll*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 q=q.map(p=>({x:W/2+(p.x-W/2)*c-(p.y-H/2)*s,y:H/2+(p.x-W/2)*s+(p.y-H/2)*c}));
 const xs=q.map(p=>p.x),ys=q.map(p=>p.y),k=Math.min(1,.97*W/(Math.max(...xs)-Math.min(...xs)),.97*H/(Math.max(...ys)-Math.min(...ys)));
 const cx=(Math.max(...xs)+Math.min(...xs))/2,cy=(Math.max(...ys)+Math.min(...ys))/2;
 q=q.map(p=>({x:W/2+(p.x-cx)*k,y:H/2+(p.y-cy)*k}));
 const fwd=homography(corners,q);return {fwd,inv:invertHomography(fwd)};
}
function warp(src,inv){
 const out=new Uint8ClampedArray(W*H);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const p=applyHomography(inv,{x,y}),px=Math.floor(p.x),py=Math.floor(p.y);
  if(!(px>=0&&py>=0&&px<W-1&&py<H-1)){out[y*W+x]=235;continue}
  const fx=p.x-px,fy=p.y-py,i=py*W+px;
  out[y*W+x]=src[i]*(1-fx)*(1-fy)+src[i+1]*fx*(1-fy)+src[i+W]*(1-fx)*fy+src[i+W+1]*fx*fy;
 }
 return out;
}
const bin=g=>{const b=new Uint8Array(g.length);for(let i=0;i<g.length;i++)b[i]=g[i]<128?1:0;return b};
const deg=r=>r*180/Math.PI;

// 1. Homography algebra.
{
 const dst=[{x:30,y:12},{x:1100,y:-20},{x:1180,y:700},{x:-15,y:640}],h=homography(corners,dst),inv=invertHomography(h);
 corners.forEach((p,i)=>{const q=applyHomography(h,p);assert.ok(Math.hypot(q.x-dst[i].x,q.y-dst[i].y)<1e-6,'corner maps')});
 const p={x:417,y:233},back=applyHomography(inv,applyHomography(h,p));
 assert.ok(Math.hypot(back.x-p.x,back.y-p.y)<1e-6,'inverse round trip');
}

const flat=sheet();
// 2. A straight or merely rotated sheet is not treated as perspective.
{
 const c=estimateRuleConvergence(bin(flat),W,H);
 assert.equal(c.significant,false,'straight sheet is flat');
 const r=tilt({roll:6}),c2=estimateRuleConvergence(bin(warp(flat,r.inv)),W,H);
 assert.equal(c2.significant,false,'rolled sheet is flat');
 assert.ok(Math.abs(deg(Math.atan(c2.rows.a))-6)<.6,`row rotation measured (${deg(Math.atan(c2.rows.a)).toFixed(2)}°)`);
 assert.equal(estimateRuleConvergence(new Uint8Array(W*H),W,H).significant,false,'blank page');
}
// 3. The stroke filter keeps rules and drops handwriting.
{
 const b=bin(flat),rows=ruleStrokePixels(b,W,H,'rows'),cols=ruleStrokePixels(b,W,H,'cols');
 const count=a=>{let n=0;for(let i=0;i<a.length;i++)n+=a[i];return n};
 assert.ok(count(rows)>20000&&count(cols)>12000,'rules survive');
 assert.ok(count(rows)<count(b)&&count(cols)<count(b),'short strokes removed');
}
// 4. Converging rules are measured and the corrected frame makes them parallel again.
for(const spec of [{top:.2},{bottom:.24},{left:.2},{right:.16},{top:.18,right:.12,roll:5},{bottom:.2,left:.1,roll:-7}]){
 const T=tilt(spec),g=warp(flat,T.inv),b=bin(g),c=estimateRuleConvergence(b,W,H),label=JSON.stringify(spec);
 assert.equal(c.significant,true,`perspective found ${label}`);
 const frame=perspectiveFrame(W,H,c);assert.ok(frame,`frame built ${label}`);
 const warped=warpGrayToFrame(g,W,H,frame),fb=bin(warped.gray);
 for(let i=0;i<fb.length;i++)if(warped.outside[i])fb[i]=0;
 const again=estimateRuleConvergence(fb,frame.w,frame.h);
 assert.ok(again.rowSpreadDeg<1.6&&again.colSpreadDeg<1.6,`rules parallel after correction ${label}: ${again.rowSpreadDeg.toFixed(2)}/${again.colSpreadDeg.toFixed(2)}`);
 // frame.toSource / fromSource are inverse maps.
 const p={x:frame.w*.3,y:frame.h*.6},q=frame.fromSource(frame.toSource(p));
 assert.ok(Math.hypot(p.x-q.x,p.y-q.y)<1e-4,'frame maps are inverse');
 // The table corners come back within a small fraction of a row.
 const truth=[{x:90,y:110},{x:1111,y:110},{x:1111,y:651},{x:90,y:651}].map(p=>applyHomography(T.fwd,p));
 const found=detectWithPerspective((db,dw,dh)=>{
  // Stand-in detector: bounding box of the ruled ink in the corrected frame.
  let x0=dw,x1=0,y0=dh,y1=0;const s=ruleStrokePixels(db,dw,dh,'rows');
  for(let y=0;y<dh;y++)for(let x=0;x<dw;x++)if(s[y*dw+x]){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}
  return {ok:true,method:'box',quad:[{x:x0,y:y0},{x:x1,y:y0},{x:x1,y:y1},{x:x0,y:y1}]};
 },b,W,H,{gray:g,threshold:(gg)=>bin(gg),convergence:c});
 assert.match(found.method,/\+perspective$/,'perspective path used');
 const err=Math.max(...found.quad.map((p,i)=>Math.hypot(p.x-truth[i].x,p.y-truth[i].y)));
 assert.ok(err<9,`corners mapped back ${label}: ${err.toFixed(1)}px`);
}
// 5. Too little evidence or an impossible frame falls back to the direct path.
{
 let calls=0;const run=()=>{calls++;return {ok:false,reason:'x'}};
 const r=detectWithPerspective(run,new Uint8Array(W*H),W,H,{gray:new Uint8ClampedArray(W*H),threshold:bin});
 assert.equal(calls,1,'blank → one direct call');assert.equal(r.ok,false);
 assert.equal(perspectiveFrame(W,H,{rows:{a:0,b:1},cols:{a:0,b:0}}),null,'horizon inside photo rejected');
}
// 6. The pose search reuses per-turn measurements.
{
 const cache=new Map(),g=warp(flat,tilt({top:.15}).inv);
 measureErpPhotoTurn(g,W,H,0,{cache});const first=cache.get(0);
 measureErpPhotoTurn(g,W,H,0,{wide:true,cache});
 assert.equal(cache.get(0),first,'turn prepared once');assert.ok(first.convergence&&first.binary,'cache holds convergence');
}
// 7. Real logsheet photos (when present): tilted copies still give the same table.
let photos=0;
for(const name of ['IMG_20261013_174816_1.jpg','IMG20261001171517.jpg']){
 if(!fs.existsSync(name))continue;
 const {default:sharp}=await import('sharp');
 const {data,info}=await sharp(name).rotate().resize({width:1600}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const w=info.width,h=info.height,g=toGray(data,w,h);
 const base=detectErpTableQuadTilted(binarise(g,w,h),w,h,{gray:g,threshold:binarise});
 assert.equal(base.ok,true,`${name} table found`);
 const cs=[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}];
 for(const spec of [{top:.18},{left:.2},{top:.15,right:.12}]){
  let q=[{x:w*(spec.top||0)/2,y:h*(spec.left||0)/2},{x:w*(1-(spec.top||0)/2),y:h*(spec.right||0)/2},{x:w,y:h*(1-(spec.right||0)/2)},{x:0,y:h*(1-(spec.left||0)/2)}];
  const fwd=homography(cs,q),inv=invertHomography(fwd),out=new Uint8ClampedArray(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const p=applyHomography(inv,{x,y}),px=Math.floor(p.x),py=Math.floor(p.y);
   if(!(px>=0&&py>=0&&px<w-1&&py<h-1)){out[y*w+x]=150;continue}
   const fx=p.x-px,fy=p.y-py,i=py*w+px;
   out[y*w+x]=g[i]*(1-fx)*(1-fy)+g[i+1]*fx*(1-fy)+g[i+w]*(1-fx)*fy+g[i+w+1]*fx*fy;
  }
  const r=detectErpTableQuadTilted(binarise(out,w,h),w,h,{gray:out,threshold:binarise});
  assert.equal(r.ok,true,`${name} ${JSON.stringify(spec)} found`);
  const err=Math.max(...r.quad.map((p,i)=>{const e=applyHomography(fwd,base.quad[i]);return Math.hypot(p.x-e.x,p.y-e.y)}));
  assert.ok(err<12,`${name} ${JSON.stringify(spec)} corners within 12px (${err.toFixed(1)})`);
 }
 photos++;
}
console.log(`PASS grid perspective: homography algebra, flat/rolled sheets untouched, stroke filter, 6 keystone cases measured and flattened, corner mapping, safe fallbacks, pose cache${photos?`, ${photos} real photos × 3 tilts`:''}.`);

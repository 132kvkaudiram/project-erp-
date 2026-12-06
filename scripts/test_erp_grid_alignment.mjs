import assert from 'node:assert/strict';
import {gridFractions,quadProjection,projectGridPoint,validGridQuad,moveGridBoundary,validGridBoundaries,defaultGridQuad,sourceGridQuad,scaleGridPhotoPose,rectifyGridCanvas} from '../src/lib/erpGridAlignment.js';
const near=(a,b)=>assert(Math.abs(a-b)<1e-7,`${a} != ${b}`);
const known=[120,10,20,0,80,30,.5,0,1],uv=[[0,0],[1,0],[1,1],[0,1]],q=uv.map(([u,v])=>projectGridPoint(known,u,v)),m=quadProjection(q);
for(const [u,v] of [...uv,[.3,.7],[.8,.2]]){const a=projectGridPoint(known,u,v),b=projectGridPoint(m,u,v);near(a.x,b.x);near(a.y,b.y)}
assert(validGridQuad(q,200,150));assert(!validGridQuad([q[0],q[2],q[1],q[3]],200,150));assert(!validGridQuad(q,50,50));assert.throws(()=>quadProjection([q[0],q[0],q[0],q[0]]));
assert.deepEqual(gridFractions([1,2,1]),[0,.25,.75,1]);
assert.deepEqual(moveGridBoundary([0,10,20,30],1,25),[0,18,20,30]);assert.deepEqual(moveGridBoundary([0,10,20,30],2,-10),[0,10,12,30]);
assert(validGridBoundaries([0,10,20],2,20));assert(!validGridBoundaries([0,20,10],2,20));
const rect=defaultGridQuad(800,300,true),pose={scale:1.2,x:20,y:-4},scaled=scaleGridPhotoPose(pose,rect,1.05),center={x:400,y:150};
near((center.x-pose.x)/pose.scale,(center.x-scaled.x)/scaled.scale);near((center.y-pose.y)/pose.scale,(center.y-scaled.y)/scaled.scale);
const restored=sourceGridQuad(rect.map(p=>({x:p.x*pose.scale+pose.x,y:p.y*pose.scale+pose.y})),pose);restored.forEach((p,i)=>{near(p.x,rect[i].x);near(p.y,rect[i].y)});
// Identity warp preserves each source pixel, not merely projected corners.
const w=80,h=40,data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set([x*3,y*5,(x+y)*2,255],(y*w+x)*4);
globalThis.document={createElement:()=>{const canvas={width:0,height:0,output:null};canvas.getContext=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:o=>canvas.output=o.data});return canvas}};
const source={width:w,height:h,getContext:()=>({getImageData:()=>({data})})};
const result=await rectifyGridCanvas(source,defaultGridQuad(w,h,true));assert.equal(result.width,w);assert.equal(result.height,h);assert.deepEqual(result.output,data);
const controller=new AbortController();controller.abort();await assert.rejects(rectifyGridCanvas(source,defaultGridQuad(w,h,true),{signal:controller.signal}),{name:'AbortError'});
console.log('PASS perspective corners/interior, photo scale/pan inverse, identity pixels, invalid quad, ordered line limits, cancellation.');

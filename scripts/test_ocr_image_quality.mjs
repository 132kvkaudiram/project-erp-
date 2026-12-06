import assert from 'node:assert/strict';
import {createOcrPixelSampler,enhanceOcrPixels} from '../src/lib/ocrImageQuality.js';
import {rectifyMeshCanvas,meshCellPoint} from '../src/lib/erpGridMesh.js';
import {quadProjection,projectGridPoint} from '../src/lib/erpGridAlignment.js';
const w=120,h=80,rgba=(w,h,fn)=>{const a=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)a.set([...fn(x,y),255],(y*w+x)*4);return a;};
const pattern=(x,y)=>[128+100*Math.cos(x*1.12),128+95*Math.sin(y*.9),100+60*Math.sin((x+y)*.77)];
const sourcePixels=rgba(180,120,pattern),source={width:180,height:120,getContext:()=>({getImageData:()=>({data:sourcePixels})})};
globalThis.document={createElement:()=>{const c={width:0,height:0};c.getContext=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:o=>{c.output=o.data}});return c;}};
const rows=[0,40,80],xs=[0,60,120],bow=x=>3*Math.sin(x*Math.PI/w);
const mesh={w,h,xs,ys:rows,nodes:rows.map(y=>xs.map(x=>({x,y:y===40?y+bow(x):y}))),
 columns:xs.map(x=>({points:[{x,y:0},{x,y:h}]})),rows:rows.map(y=>({points:Array.from({length:w+1},(_,x)=>({x,y:y===40?y+bow(x):y}))}))};
const q=[{x:12.3,y:8.4},{x:154.6,y:11.9},{x:159.8,y:106.2},{x:9.7,y:102.8}],matrix=quadProjection(q);
const preview={width:w,height:h,getContext(){throw Error('Must read original pixels, not blurred preview');}};
const flat=await rectifyMeshCanvas(preview,mesh,{originalSource:source,sourceQuad:q});
// Compare to the previous two-bilinear-pass method against a known continuous
// source signal. This checks preservation rather than just implementation calls.
const bilinear=(data,w,h,x,y,c)=>{x=Math.max(0,Math.min(w-1,x));y=Math.max(0,Math.min(h-1,y));const a=Math.floor(x),b=Math.floor(y),fx=x-a,fy=y-b,at=(x,y)=>data[(y*w+x)*4+c];return (at(a,b)*(1-fx)+at(Math.min(w-1,a+1),b)*fx)*(1-fy)+(at(a,Math.min(h-1,b+1))*(1-fx)+at(Math.min(w-1,a+1),Math.min(h-1,b+1))*fx)*fy;};
const oldPreview=rgba(w,h,(x,y)=>{const p=projectGridPoint(matrix,(x+.5)/w,(y+.5)/h);return [0,1,2].map(c=>bilinear(sourcePixels,180,120,p.x-.5,p.y-.5,c));});
let oldError=0,newError=0,count=0;
for(let y=4;y<h-4;y++)for(let x=4;x<w-4;x++){
 const col=x>=60?1:0,row=y>=40?1:0,mapped=meshCellPoint(mesh,col,row,(x+.5-xs[col])/60,(y+.5-rows[row])/40),p=projectGridPoint(matrix,mapped.x/w,mapped.y/h),expected=pattern(p.x-.5,p.y-.5);
 for(let c=0;c<3;c++){oldError+=(bilinear(oldPreview,w,h,mapped.x-.5,mapped.y-.5,c)-expected[c])**2;newError+=(flat.output[(y*w+x)*4+c]-expected[c])**2;count++;}
}
assert(newError<oldError*.45,`single-pass detail must improve: ${newError} / ${oldError}`);
// Exact integer sampling, constant-tone backgrounds and no cubic ringing.
const sample=createOcrPixelSampler(sourcePixels,180,120),out=new Uint8ClampedArray(4);sample(32,40,out,0);assert.deepEqual(out,sourcePixels.slice((40*180+32)*4,(40*180+32)*4+4));
const plain=rgba(20,20,()=>[140,140,140]),plainSample=createOcrPixelSampler(plain,20,20);plainSample(8.3,6.7,out,0);assert.deepEqual([...out],[140,140,140,255]);
const small=rgba(24,16,()=>[235,235,235]);for(let y=3;y<=12;y++)small.set([110,110,110,255],(y*24+7)*4);small.set([195,195,195,255],(12*24+12)*4);
const sharp=enhanceOcrPixels(small,24,16,{contrast:0}),dot=(12*24+12)*4,stroke=(7*24+7)*4;
assert(sharp[dot]<small[dot]&&sharp[dot]>0,'Faint decimal dot survives as gray ink');assert(sharp[stroke]<small[stroke]);assert.equal(sharp[(5*24+19)*4],235,'Blank region must not gain ink');
const uniform=enhanceOcrPixels(plain,20,20,{contrast:0});assert.deepEqual(uniform,plain);
const faint=rgba(15,15,()=>[255,255,255]);faint.set([245,245,245,255],(7*15+7)*4);const faintEnhanced=enhanceOcrPixels(faint,15,15,{contrast:20});assert(faintEnhanced[(7*15+7)*4]<245);assert.equal(faintEnhanced[0],255);
assert.throws(()=>enhanceOcrPixels(plain,5,5),/dimensions/);
await assert.rejects(rectifyMeshCanvas(preview,mesh,{originalSource:source}),/मूल फोटो/);
const cancelled=new AbortController();cancelled.abort();await assert.rejects(rectifyMeshCanvas(preview,mesh,{originalSource:source,sourceQuad:q,signal:cancelled.signal}),{name:'AbortError'});
console.log(JSON.stringify({test:'curved+perspective original single pass',oldRMSE:Math.sqrt(oldError/count),newRMSE:Math.sqrt(newError/count),faintDotPreserved:true,noBlankInk:true,cancellation:true}));

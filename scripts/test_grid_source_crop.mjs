import assert from 'node:assert/strict';
import {originalGridTile} from '../src/lib/gridSourceCrop.js';
import {meshCellPoint} from '../src/lib/erpGridMesh.js';
import {createOcrPixelSampler} from '../src/lib/ocrImageQuality.js';
const w=100,h=100,xs=[0,50,100],ys=[0,25,50,75,100];
const mesh={w,h,xs,ys,nodes:ys.map(y=>xs.map(x=>({x,y}))),columns:xs.map(x=>({points:[{x,y:0},{x,y:h}]})),rows:ys.map((y,r)=>({points:Array.from({length:101},(_,x)=>({x,y:y+(r&&r<4?3*Math.sin(Math.PI*x/50)**2:0)}))}))};
const pixels=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)pixels.set([x*2,y*2,(x*7+y*9)%255,255],(y*w+x)*4);
let reads=0;const source={width:w,height:h,getContext:()=>({getImageData:()=>{reads++;return {data:pixels}}})};
globalThis.document={createElement:()=>{const canvas={width:0,height:0};canvas.getContext=()=>({createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:image=>canvas.pixels=image.data});return canvas}};
const cal={w,h,alignment:{mesh,sourceWidth:w,sourceHeight:h,originalCanvas:source,corners:[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}]}};
const sample=createOcrPixelSampler(pixels,w,h),expected=new Uint8ClampedArray(4);
for(const bounds of [{x0:0,y0:0,x1:50,y1:25},{x0:30.5,y0:20.5,x1:70.5,y1:80.5}]){
 const tile=originalGridTile(cal,bounds,{width:140,height:140}),cw=bounds.x1-bounds.x0,ch=bounds.y1-bounds.y0,scale=Math.min(120/cw,120/ch),dw=Math.round(cw*scale),dh=Math.round(ch*scale),dx=Math.round((140-dw)/2),dy=Math.round((140-dh)/2);
 for(let j=0;j<dh;j+=3)for(let i=0;i<dw;i+=3){const x=bounds.x0+(i+.5)*cw/dw,y=bounds.y0+(j+.5)*ch/dh,col=x<50?0:1,row=Math.min(3,Math.floor(y/25)),p=meshCellPoint(mesh,col,row,(x-xs[col])/50,(y-ys[row])/25);sample(p.x-.5,p.y-.5,expected,0);const at=((j+dy)*140+i+dx)*4;assert(tile.pixels.slice(at,at+4).every((v,k)=>Math.abs(v-expected[k])<=1),'Composed curved sampling agrees within one rounding level');}
 assert.deepEqual(tile.pixels.slice(0,4),new Uint8ClampedArray([255,255,255,255]));assert.equal(tile.ocrSampling,'original-single-pass-cubic-tile');
}
assert.equal(reads,1,'One original pixel buffer per calibration');assert.equal(originalGridTile({}, {x0:0,y0:0,x1:1,y1:1},{width:20,height:20}),null);
console.log('PASS original-source curved cell pixels, fractional manual boundaries, grouped physical rows, white margins, cached original source.');

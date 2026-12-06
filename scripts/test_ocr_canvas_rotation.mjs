import assert from 'node:assert/strict';
import {rotateOcrCanvas,assertPhotoPixels} from '../src/lib/ocrCanvasRotation.js';
function canvas(w=0,h=0,bytes){let pixels=bytes;return {width:w,height:h,getContext(type,options){assert.equal(options?.willReadFrequently,true);return {getImageData:()=>({data:pixels}),createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData:p=>{pixels=p.data}}}}}
globalThis.document={createElement:()=>canvas()};
const bytes=new Uint8ClampedArray([30,1,2,255,60,3,4,255,90,5,6,255,120,7,8,255,150,9,10,255,180,11,12,255]);
const source=canvas(3,2,bytes);
for(const [turns,expected] of [[1,[90,180,60,150,30,120]],[2,[180,150,120,90,60,30]],[3,[120,30,150,60,180,90]],[4,[30,60,90,120,150,180]]]){
 const r=rotateOcrCanvas(source,turns),p=r.getContext('2d',{willReadFrequently:true}).getImageData().data;
 assert.deepEqual([...p].filter((_,i)=>i%4===0),expected);assert.deepEqual([...source.getContext('2d',{willReadFrequently:true}).getImageData().data], [...bytes]);
}
assert.throws(()=>assertPhotoPixels(new Uint8ClampedArray(1000)),/काली/);
assert.throws(()=>assertPhotoPixels(new Uint8ClampedArray(1000).map((v,i)=>i%4===3?255:0)),/काली/);
assert.doesNotThrow(()=>assertPhotoPixels(bytes));
console.log('PASS exact CPU quarter turns; channels/source preserved; transparent and black photos rejected before AI.');

import assert from 'node:assert/strict';
import {makeCanvas} from '../src/lib/erpStripScan.js';
let created=0,draws=0,decoded=0;
// v83+ dual-view pipeline के pixel-APIs (getImageData/assertPhotoPixels) mock में ज़रूरी।
const pixelData=(w=1,h=1)=>{const d=new Uint8ClampedArray(w*h*4);for(let p=0;p<d.length;p+=4){d[p]=208;d[p+1]=224;d[p+2]=238;d[p+3]=255}return d};
const mockContext=()=>({drawImage(){draws++},imageSmoothingEnabled:true,imageSmoothingQuality:'high',getImageData:(x,y,w=1,h=1)=>({data:pixelData(w,h),width:w,height:h}),createImageData:(w=1,h=1)=>({data:pixelData(w,h),width:w,height:h}),putImageData(){}});
globalThis.Image=class{constructor(){decoded++;throw Error('Existing canvas must not be encoded/decoded');}};
globalThis.document={createElement(){created++;return {width:0,height:0,getContext(){return mockContext()}}}};
const context=mockContext(),flat={width:3600,height:1200,getContext:()=>context,toDataURL(){throw Error('No intermediate base64 image needed')}};
const reused=await makeCanvas(flat,3600);assert.equal(reused.el,flat);assert.equal(reused.ctx,context);assert.equal(reused.w,3600);assert.equal(reused.h,1200);assert.equal(created,0);assert.equal(draws,0);assert.equal(decoded,0);
const resized=await makeCanvas({...flat,width:4096,height:2048},3600);assert.notEqual(resized.el,flat);assert.equal(resized.w,3600);assert.equal(resized.h,1800);assert.equal(created,1);assert.equal(draws,1);assert.equal(decoded,0);
console.log('PASS native-size grid canvas reuse without PNG/base64 round-trip, no extra resampling, explicit cap preserved for oversized canvas.');

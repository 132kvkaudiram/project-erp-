import assert from 'node:assert/strict';
import fs from 'node:fs';
import {planPhotoDeskew} from '../src/lib/photoDeskew.js';

// Ruled sheet with short handwriting strokes, turned by `deg`.
function sheet(deg,w=1200,h=900){
 const g=new Uint8ClampedArray(w*h).fill(220),a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const ink=(x,y)=>{const X=Math.round(w/2+(x-w/2)*c-(y-h/2)*s),Y=Math.round(h/2+(x-w/2)*s+(y-h/2)*c);if(X>=0&&Y>=0&&X<w&&Y<h)g[Y*w+X]=40};
 for(let r=0;r<30;r++)for(let x=100;x<1100;x+=.5)ink(x,120+r*22);
 for(let r=0;r<29;r++)for(let x=140;x<1000;x+=37)for(let n=0;n<8;n++)ink(x+n,128+r*22+(n%3));
 return {g,w,h};
}
for(const deg of [-12,-6,-2,2,6,12]){const {g,w,h}=sheet(deg),p=planPhotoDeskew(g,w,h);assert(p.apply,`${deg}°: ${JSON.stringify(p)}`);assert(Math.abs(p.deg-deg)<.3,`${deg}° measured ${p.deg}`)}
for(const deg of [0,.5]){const {g,w,h}=sheet(deg);assert(!planPhotoDeskew(g,w,h).apply,`${deg}° stays as taken`)}
assert(!planPhotoDeskew(new Uint8ClampedArray(1200*900).fill(210),1200,900).apply,'Blank paper is never rotated');
const noise=new Uint8ClampedArray(1200*900);let seed=3;for(let i=0;i<noise.length;i++){seed=seed*1103515245+12345>>>0;noise[i]=seed%9===0?30:220}
assert(!planPhotoDeskew(noise,1200,900).apply,'Speckle without a line family is never rotated');
assert(!planPhotoDeskew(sheet(25).g,1200,900).apply,'Beyond the safe range the photo is left for the operator');

const photos=['IMG_20261013_174816_1.jpg','IMG20261001171517.jpg'].filter(f=>fs.existsSync(f));
if(photos.length){
 const sharp=(await import('sharp')).default,{toGray}=await import('../src/lib/erpStripScan.js');
 for(const name of photos)for(const deg of [-8,5,10]){
  const {data,info}=await sharp(await sharp(name).rotate().toBuffer()).rotate(deg,{background:'#969696'}).resize({width:1200,height:1200,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const level=await sharp(name).rotate().resize({width:1200,height:1200,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const base=planPhotoDeskew(toGray(level.data,level.info.width,level.info.height),level.info.width,level.info.height).deg;
  const p=planPhotoDeskew(toGray(data,info.width,info.height),info.width,info.height);
  assert(p.apply&&Math.abs(p.deg-base-deg)<.3,`${name} ${deg}°: ${JSON.stringify(p)} base ${base}`);
 }
}
console.log(`PASS photo deskew: ruled sheets ±2–12° measured within 0.3°, level/blank/speckle/over-range photos untouched${photos.length?`, ${photos.length} sample photos at -8/5/10°`:''}.`);

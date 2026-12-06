import assert from 'node:assert/strict';
import {detectErpTableQuad} from '../src/lib/erpTableDetection.js';
import {chooseErpPhotoTurn} from '../src/lib/erpPhotoPose.js';
const w=1600,h=900,bin=new Uint8Array(w*h);
const put=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x>=0&&x<w&&y>=0&&y<h)bin[y*w+x]=1};
// Real perspective-like changing pitch, tilted and bowed printed rows.
for(let row=0;row<=28;row++)for(let x=65;x<1540;x++){
 const y=180+row*14+row*row*.025-.008*x+1.5*Math.sin(x/600);put(x,y);put(x,y+1);
}
for(let col=0;col<=64;col++)for(let y=170;y<610;y++)put(65+col*1475/64+(y-170)*.005,y);
// Header and short handwritten distractors must not define another hour row.
for(let x=65;x<1540;x++){put(x,95);put(x,125);}
for(let y=200;y<580;y+=15)for(let x=120;x<1500;x+=23)for(let n=0;n<6;n++)put(x+n,y+2);
const result=detectErpTableQuad(bin,w,h);assert(result.ok);assert.equal(result.rowRules,29);assert.equal(result.rowFractions.length,29);
assert(result.quad[0].y>165&&result.quad[0].y<190);assert(result.quad[3].y>580&&result.quad[3].y<605);
assert(result.quad[0].x<85&&result.quad[1].x>1500);
assert(!detectErpTableQuad(new Uint8Array(w*h),w,h).ok);
assert(!detectErpTableQuad(bin.subarray(1),w,h).ok);
console.log('PASS table detection: changing row pitch, tilt/bend, header/digit distractors, 29 rules, outside endpoints and blank/invalid abstention.');
const clipped={turns:1,detection:{ok:true,edgeClipped:true,orientationEvidence:{above:.95,below:.4}}};
const inverted={turns:3,detection:{ok:true,edgeClipped:false,orientationEvidence:{above:.4,below:.95}}};
assert.equal(chooseErpPhotoTurn([clipped,inverted],1).turns,1);
assert.equal(chooseErpPhotoTurn([clipped,inverted],1).detection.edgeClipped,true);
assert.equal(chooseErpPhotoTurn([{...clipped,detection:{...clipped.detection,orientationEvidence:{above:.5,below:.5}}},inverted],1),null);

// An overline or a fold can interrupt a sequence without changing which
// hour owns the row. The true printed centres are known in this fixture.
const width=1400,height=860,left=52,right=1343;
const rowY=row=>136+20*row+Math.round(3*Math.sin(Math.PI*row/28)**2);
const tilt=x=>Math.round((x-width/2)*.009);
function interruptedSheet({extraInk=false,missing=()=>false}={}){
 const pixels=new Uint8Array(width*height);
 for(let x=left;x<=right;x++){
  for(let row=0;row<=28;row++){
   if(missing(row,x))continue;
   const y=rowY(row)+tilt(x);
   pixels[y*width+x]=1;
   pixels[(y+1)*width+x]=1;
  }
  if(extraInk)for(const row of [5,15,21])pixels[(rowY(row)+10+tilt(x))*width+x]=1;
 }
 for(let col=0;col<=64;col++){
  const x=Math.round(left+(right-left)*col/64);
  for(let y=rowY(0)+tilt(x);y<=rowY(28)+1+tilt(x);y++)pixels[y*width+x]=1;
 }
 return pixels;
}
function checkRows(found){
 assert(found.ok);
 const span=rowY(28)-rowY(0);
 const error=Math.max(...found.rowFractions.map((f,row)=>Math.abs(f*span-(rowY(row)-rowY(0)))));
 assert(error<.5,`Printed rows must stay within half a detection pixel; got ${error}`);
}
checkRows(detectErpTableQuad(interruptedSheet({extraInk:true}),width,height));
const fold=interruptedSheet({missing:(row,x)=>row===(x<width/2?7:17)});
const recovered=detectErpTableQuad(fold,width,height,{narrow:true});
checkRows(recovered);
assert.match(recovered.method,/cross-band-rows/);
const missingEverywhere=interruptedSheet({missing:row=>row===7});
assert.equal(detectErpTableQuad(missingEverywhere,width,height,{narrow:true}).ok,false);
const singleBand=interruptedSheet({missing:(row,x)=>row===(x>width*.48&&x<width*.55?17:7)});
assert.equal(detectErpTableQuad(singleBand,width,height,{narrow:true}).ok,false);
console.log('PASS measured row centres with extra ink, cross-strip fold recovery, and abstention on missing or single-strip rules.');

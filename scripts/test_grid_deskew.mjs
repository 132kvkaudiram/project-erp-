import assert from 'node:assert/strict';
import {detectErpTableQuad,detectErpTableQuadTilted} from '../src/lib/erpTableDetection.js';
import {detectDailyReadingTable,detectDailyReadingTableTilted} from '../src/lib/dailyTableDetection.js';
import {estimateRuleSkew,boxToUpright,rotateGrayToBinary} from '../src/lib/gridDeskew.js';
import {binarise} from '../src/lib/erpStripScan.js';

// Synthetic sheet drawn upright, then turned by `deg` about the canvas centre.
function canvas(w,h,deg){
 const bin=new Uint8Array(w*h),a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a);
 const turn=(x,y)=>({x:w/2+(x-w/2)*c-(y-h/2)*s,y:h/2+(x-w/2)*s+(y-h/2)*c});
 const put=(x,y)=>{const p=turn(x,y);for(const [dx,dy] of [[0,0],[1,0],[0,1]]){const X=Math.round(p.x)+dx,Y=Math.round(p.y)+dy;if(X>=0&&X<w&&Y>=0&&Y<h)bin[Y*w+X]=1}};
 const gray=()=>Uint8ClampedArray.from(bin,v=>v?40:215);
 return {bin,put,turn,gray};
}
function erpSheet(deg){
 const w=1600,h=1000,g=canvas(w,h,deg),left=140,top=260,right=1460,pitch=15.5;
 for(let row=0;row<=28;row++)for(let x=left;x<=right;x+=.5)g.put(x,top+row*pitch);
 for(let col=0;col<=64;col++)for(let y=top-40;y<=top+28*pitch;y+=.5)g.put(left+col*(right-left)/64,y);
 for(const y of [top-40,top-20])for(let x=left;x<=right;x+=.5)g.put(x,y);
 for(let r=0;r<28;r++)for(let x=left+30;x<right-20;x+=41)for(let n=0;n<6;n++)g.put(x+n,top+r*pitch+6+n%2);
 return {...g,w,h,corners:[[left,top],[right,top],[right,top+28*pitch],[left,top+28*pitch]].map(([x,y])=>g.turn(x,y)),pitch};
}
function dailySheet(deg){
 const w=1700,h=1300,g=canvas(w,h,deg),left=200,top=420,unit=46,pitch=18,xs=[left];
 for(const width of [3.3,1,1,1,1,.77,1.56,1.6])xs.push(xs.at(-1)+unit*width);
 for(let r=0;r<=25;r++)for(let x=left;x<=xs.at(-1);x+=.5)g.put(x,top+r*pitch);
 for(const x of xs)for(let y=top-3.8*pitch;y<=top+25*pitch;y+=.5)g.put(x,y);
 for(const r of [-3.8,-1.8])for(let x=left;x<=xs.at(-1);x+=.5)g.put(x,top+r*pitch);
 for(let r=0;r<25;r++)for(let col=2;col<5;col++)for(let k=0;k<3;k++)for(let n=0;n<5;n++)g.put(xs[col]+9+k*9+n,top+r*pitch+7+n%2);
 const box=col=>{const pts=[[xs[col]+8,top-19],[xs[col]+34,top-19],[xs[col]+34,top-9],[xs[col]+8,top-9]].map(([x,y])=>g.turn(x,y)),x0=Math.min(...pts.map(p=>p.x)),y0=Math.min(...pts.map(p=>p.y));return {x:x0/w,y:y0/h,w:(Math.max(...pts.map(p=>p.x))-x0)/w,h:(Math.max(...pts.map(p=>p.y))-y0)/h}};
 return {...g,w,h,pitch,corners:[[xs[2],top],[xs[4],top],[xs[4],top+25*pitch],[xs[2],top+25*pitch]].map(([x,y])=>g.turn(x,y)),hint:{previous:box(2),present:box(3),difference:box(4)}};
}
const worst=(quad,corners)=>Math.max(...quad.map((p,i)=>Math.hypot(p.x-corners[i].x,p.y-corners[i].y)));

for(const deg of [-12,-8,-5,5,8,12]){
 const sheet=erpSheet(deg),skew=estimateRuleSkew(sheet.bin,sheet.w,sheet.h);
 assert(Math.abs(skew.deg-deg)<.4,`ERP ${deg}°: skew ${skew.deg}`);
 for(const options of [{},{gray:sheet.gray(),threshold:binarise}]){
  const r=detectErpTableQuadTilted(sheet.bin,sheet.w,sheet.h,options);
  assert(r.ok,`ERP ${deg}° ${options.gray?'grey':'binary'}: ${r.reason}`);assert.equal(r.rowRules,29);assert.match(r.method,/\+deskew$/);
  assert(worst(r.quad,sheet.corners)<sheet.pitch*.4,`ERP ${deg}° corner error ${worst(r.quad,sheet.corners)}`);assert(!r.edgeClipped);
 }
}
assert(!detectErpTableQuad(erpSheet(8).bin,1600,1000).ok,'Baseline detector cannot read an 8° sheet, so this test exercises deskew');
const level=erpSheet(0),flat=detectErpTableQuadTilted(level.bin,level.w,level.h);assert(flat.ok&&!/deskew/.test(flat.method)&&flat.skewDeg===0,'Level photos keep the direct path');

for(const deg of [-12,-7,-4,4,7,12]){
 const sheet=dailySheet(deg),gray=sheet.gray();
 const r=detectDailyReadingTableTilted(sheet.bin,sheet.w,sheet.h,{gray,threshold:binarise});
 assert(r.ok,`Daily ${deg}°: ${r.reason}`);assert.match(r.method,/\+deskew$/);assert.equal(r.rowFractions.length,26);
 assert(worst(r.quad,sheet.corners)<sheet.pitch*.4,`Daily ${deg}° corner error ${worst(r.quad,sheet.corners)}`);
 const anchored=detectDailyReadingTableTilted(sheet.bin,sheet.w,sheet.h,{gray,threshold:binarise,headerHints:[sheet.hint]});
 assert(anchored.ok&&anchored.headerAnchored,`Daily ${deg}°: tilted headings must still anchor (${anchored.reason})`);
 const reversed=detectDailyReadingTableTilted(sheet.bin,sheet.w,sheet.h,{gray,threshold:binarise,headerHints:[{previous:sheet.hint.present,present:sheet.hint.previous}]});
 assert(!reversed.ok,`Daily ${deg}°: reversed headings must still abstain after deskew`);
}
const baselineDaily=[-12,-7,-4,4,7,12].filter(d=>detectDailyReadingTable(dailySheet(d).bin,1700,1300).ok).length;assert(baselineDaily<6,'Some synthetic Daily angles must defeat the baseline, so this test exercises deskew');

// Box mapping round-trips through the rotation used for the upright copy.
const frame={...rotateGrayToBinary(new Uint8ClampedArray(400*300).fill(200),400,300,9,binarise),sourceW:400,sourceH:300};
const up=boxToUpright({x:.4,y:.4,w:.1,h:.1},frame),centre=frame.toSource({x:(up.x+up.w/2)*frame.w,y:(up.y+up.h/2)*frame.h});
assert(Math.abs(centre.x-180)<1.5&&Math.abs(centre.y-135)<1.5,JSON.stringify(centre));

// Nothing printed, or random speckle, must not produce a grid at any angle.
assert(!detectErpTableQuadTilted(new Uint8Array(1600*1000),1600,1000).ok);
const noise=new Uint8Array(1600*1000);let seed=7;for(let i=0;i<noise.length;i++){seed=seed*1103515245+12345>>>0;noise[i]=seed%23===0?1:0}
assert(!detectErpTableQuadTilted(noise,1600,1000).ok);assert(!detectDailyReadingTableTilted(noise,1600,1000).ok);
console.log('PASS grid deskew: ERP 29-rule and Daily 26-rule tables found at ±4–12° (binary and grey paths), corners within 0.4 row, headings mapped and still validated, level/blank/noise unchanged.');

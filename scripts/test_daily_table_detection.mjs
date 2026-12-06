import assert from 'node:assert/strict';
import {detectDailyReadingTable} from '../src/lib/dailyTableDetection.js';
import {findDailyHeaderHints} from '../src/lib/dailyHeaderHints.js';

function form({w=1500,h=1100,left=100,top=510,unit=42,pitch=15,rows=25,signature=[3.3,1,1,1,1,.77,1.56,1.6],tilt=.008,bow=.5,verticalSlope=.012,header=true}={}){
 const bin=new Uint8Array(w*h),xs=[left];for(const width of signature)xs.push(xs.at(-1)+unit*width);
 const yAt=(row,x)=>top+row*pitch+row*row*.006+tilt*(x-left)+bow*Math.sin((x-left)/120);
 const put=(x,y)=>{x=Math.round(x);y=Math.round(y);if(x>=0&&x<w&&y>=0&&y<h)bin[y*w+x]=1};
 for(let r=0;r<=rows;r++)for(let x=left;x<=xs.at(-1);x++){const y=yAt(r,x);put(x+verticalSlope*(y-top),y);put(x+verticalSlope*(y-top),y+1)}
 for(const x of xs)for(let y=top-3.8*pitch;y<=yAt(rows,x);y++)put(x+verticalSlope*(y-top),y);
 if(header)for(const r of [-3.8,-1.8])for(let x=left;x<=xs.at(-1);x++)put(x+verticalSlope*(yAt(r,x)-top),yAt(r,x));
 // Handwriting-like short strokes must neither define rows nor vertical rules.
 for(let r=0;r<rows;r++)for(let col=2;col<5;col++)for(let k=0;k<3;k++)for(let n=0;n<5;n++)put(xs[col]+9+k*9+n,yAt(r,xs[col])+7+n%2);
 return {bin,w,h,xs,yAt,put,top,rows};
}
function near(a,b,tolerance=4){assert(Math.abs(a-b)<=tolerance,`${a} is not within ${tolerance} of ${b}`)}
const first=form(),a=detectDailyReadingTable(first.bin,first.w,first.h);assert(a.ok,JSON.stringify(a));assert.equal(a.rowRules,26);assert.equal(a.rowFractions.length,26);assert.equal(a.columnFractions.length,3);near(a.quad[0].x,first.xs[2]);near(a.quad[1].x,first.xs[4]);assert(a.quad[1].x<first.xs[5]-25,'Difference column must remain excluded');
const moved=form({w:1600,h:1000,left:490,top:150,unit:50,pitch:19,tilt:-.014,bow:1}),b=detectDailyReadingTable(moved.bin,moved.w,moved.h);assert(b.ok,JSON.stringify(b));near(b.quad[0].x,moved.xs[2]);near(b.quad[0].y,moved.yAt(0,moved.xs[2]),4);
const fineSlope=-.009,leaning=form({w:1700,h:1000,left:150,top:120,unit:52,pitch:27,verticalSlope:fineSlope,tilt:0,bow:0}),lean=detectDailyReadingTable(leaning.bin,leaning.w,leaning.h);assert(lean.ok,JSON.stringify(lean));near(lean.quad[3].x,leaning.xs[2]+fineSlope*(leaning.yAt(25,leaning.xs[2])-leaning.top),1.5);assert(lean.quad[0].x-lean.quad[3].x>5,'Fine vertical slope must not trim the bottom left cell');
const doubleStroke=form();for(let y=doubleStroke.top;y<=doubleStroke.yAt(25,doubleStroke.xs[2]);y++)doubleStroke.put(doubleStroke.xs[2]+5+.012*(y-doubleStroke.top),y);assert(detectDailyReadingTable(doubleStroke.bin,doubleStroke.w,doubleStroke.h).ok,'A double-peaked bent/thick rule remains one column boundary');
const generic=form({signature:Array(8).fill(1)});assert(!detectDailyReadingTable(generic.bin,generic.w,generic.h).ok,'Generic equal-column table must abstain');
const partial=form({rows:22});assert(!detectDailyReadingTable(partial.bin,partial.w,partial.h).ok,'Cropped/missing rows must abstain');
const erp=form({rows:28,signature:Array(16).fill(1),left:20,unit:80,pitch:18,top:160});assert(!detectDailyReadingTable(erp.bin,erp.w,erp.h).ok,'28-row ERP table must not become25row Daily');
const pair=form({signature:[1,1]});assert(!detectDailyReadingTable(pair.bin,pair.w,pair.h).ok,'Two unlabeled columns cannot establish Previous/Present identity');
const noHeader=form({header:false});assert(!detectDailyReadingTable(noHeader.bin,noHeader.w,noHeader.h).ok,'No header evidence must abstain');
const hintBox=col=>({x:(first.xs[col]+7)/first.w,y:(first.yAt(0,first.xs[col])-19)/first.h,w:26/first.w,h:10/first.h}),hint={previous:hintBox(2),present:hintBox(3),difference:hintBox(4)};
const anchored=detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:[hint]});assert(anchored.ok&&anchored.headerAnchored);assert.deepEqual(anchored.quad,a.quad,'Header hints validate geometry without moving boundaries');
assert(!detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:[{previous:hint.present,present:hint.previous}]}).ok,'Reversed heading meanings must not be accepted');
const extractedReversed=findDailyHeaderHints([{text:'वर्तमान',...Object.fromEntries(Object.entries(hint.previous).map(([k,v])=>[k,v*(k==='x'||k==='w'?first.w:first.h)]))},{text:'पिछली',...Object.fromEntries(Object.entries(hint.present).map(([k,v])=>[k,v*(k==='x'||k==='w'?first.w:first.h)]))}],first.w,first.h);
assert.equal(extractedReversed.length,1);assert(!detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:extractedReversed}).ok,'Extractor must preserve reversed meaning through geometric validation');
assert(!detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:[{previous:hint.present,present:hint.difference}]}).ok,'Present+Difference must never replace Previous+Present');
assert(!detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:[{previous:{...hint.previous,y:.1},present:{...hint.present,y:.1}}]}).ok,'Headings from another table must not anchor these readings');
assert(!detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:[{previous:{...hint.previous,x:NaN},present:hint.present}]}).ok,'Non-finite header coordinates must abstain');
assert(detectDailyReadingTable(first.bin,first.w,first.h,{headerHints:[{previous:{...hint.previous,y:.1},present:{...hint.present,y:.1}},hint]}).headerAnchored,'Correct local headings may disambiguate additional headings elsewhere');
const one=form({w:1600,h:900,left:30,top:130,unit:42,pitch:18,tilt:0,bow:0,verticalSlope:0}),two=form({w:1600,h:900,left:850,top:130,unit:42,pitch:18,tilt:0,bow:0,verticalSlope:0});
const double=one.bin.map((v,i)=>v||two.bin[i]);assert(!detectDailyReadingTable(double,1600,900).ok,'Two equally plausible complete Daily tables must remain manual');
const localBox=col=>({x:(one.xs[col]+7)/1600,y:111/900,w:26/1600,h:10/900});
const single=detectDailyReadingTable(double,1600,900,{headerHints:[{previous:localBox(2),present:localBox(3)}]});assert(single.ok&&single.headerAnchored);assert(single.quad[1].x<800,'Matching local headings must anchor only their own table');
const cropped=form({w:1000,h:1100,left:120,top:250,unit:70,pitch:23,signature:[3.3,1,1,1,1],tilt:0,bow:0,verticalSlope:0});
const croppedBox=col=>({x:(cropped.xs[col]+12)/cropped.w,y:(cropped.top-30)/cropped.h,w:42/cropped.w,h:14/cropped.h}),croppedHint={previous:croppedBox(2),present:croppedBox(3),difference:croppedBox(4)};
const croppedResult=detectDailyReadingTable(cropped.bin,cropped.w,cropped.h,{headerHints:[croppedHint]});assert(croppedResult.ok,JSON.stringify(croppedResult));assert.equal(croppedResult.method,'daily-printed-heading-pair');assert.equal(croppedResult.columnRules,3);assert.equal(croppedResult.rowRules,26);near(croppedResult.quad[0].x,cropped.xs[2]);near(croppedResult.quad[1].x,cropped.xs[4]);assert(croppedResult.quad[1].x<cropped.xs[5]-40,'Cropped form still excludes Difference');
assert(!detectDailyReadingTable(cropped.bin,cropped.w,cropped.h).ok,'Cropped form without heading identity stays manual');
assert(!detectDailyReadingTable(cropped.bin,cropped.w,cropped.h,{headerHints:[{previous:croppedHint.present,present:croppedHint.previous}]}).ok,'Cropped headings cannot reverse Previous and Present');
assert(!detectDailyReadingTable(cropped.bin,cropped.w,cropped.h,{headerHints:[{...croppedHint,difference:croppedHint.present}]}).ok,'Difference heading cannot be inside the selected pair');
const pairOnly=form({w:1000,h:1100,left:120,top:250,unit:100,pitch:23,signature:[1,1],tilt:0,bow:0,verticalSlope:0});
const tight=form({w:280,h:830,left:18,top:94,unit:120,pitch:26,signature:[1,1],tilt:0,bow:0,verticalSlope:0,header:false});
const tightResult=detectDailyReadingTable(tight.bin,tight.w,tight.h,{allowCroppedPair:true});
assert(tightResult.ok&&tightResult.needsPairCheck&&!tightResult.headerAnchored,'A narrow headerless strip is preselected for operator verification');
near(tightResult.quad[0].x,tight.xs[0]);near(tightResult.quad[1].x,tight.xs[2]);
const pairBox=col=>({x:(pairOnly.xs[col]+25)/pairOnly.w,y:(pairOnly.top-30)/pairOnly.h,w:45/pairOnly.w,h:14/pairOnly.h}),pairHint={previous:pairBox(0),present:pairBox(1)};
assert(detectDailyReadingTable(pairOnly.bin,pairOnly.w,pairOnly.h,{headerHints:[pairHint]}).ok,'Only the three measured reading borders are required when printed headings identify them');
for(const rows of [22,28]){const incomplete=form({w:1000,h:1100,left:120,top:250,unit:100,pitch:23,signature:[1,1],tilt:0,bow:0,verticalSlope:0,rows});assert(!detectDailyReadingTable(incomplete.bin,incomplete.w,incomplete.h,{headerHints:[pairHint]}).ok,`A labeled ${rows}-row family cannot substitute for 25 physical rows`)}
const missingRule=pairOnly.bin.slice();for(let y=470;y<=510;y++)for(let x=110;x<=330;x++)missingRule[y*pairOnly.w+x]=0;assert(!detectDailyReadingTable(missingRule,pairOnly.w,pairOnly.h,{headerHints:[pairHint]}).ok,'Missing physical row borders cannot be invented from headings');
const missingDivider=pairOnly.bin.slice();for(let y=150;y<900;y++)for(let x=219;x<=221;x++)missingDivider[y*pairOnly.w+x]=0;assert(!detectDailyReadingTable(missingDivider,pairOnly.w,pairOnly.h,{headerHints:[pairHint]}).ok,'A missing Previous/Present divider cannot be inferred from label spacing');
const pairOther=form({w:1000,h:1100,left:600,top:250,unit:100,pitch:23,signature:[1,1],tilt:0,bow:0,verticalSlope:0}),twoPairs=pairOnly.bin.map((v,i)=>v||pairOther.bin[i]),otherHint={previous:{...pairHint.previous,x:625/1000},present:{...pairHint.present,x:725/1000}};
assert(!detectDailyReadingTable(twoPairs,pairOnly.w,pairOnly.h,{headerHints:[pairHint,otherHint]}).ok,'Two heading-anchored pairs remain ambiguous');
assert(detectDailyReadingTable(twoPairs,pairOnly.w,pairOnly.h,{headerHints:[pairHint]}).ok,'A single matching heading pair disambiguates neighboring tables');
assert(!detectDailyReadingTable(new Uint8Array(1500*1100),1500,1100).ok);assert(!detectDailyReadingTable(first.bin.subarray(1),first.w,first.h).ok);assert(!detectDailyReadingTable(first.bin,first.w,first.h,{physicalRows:22}).ok);
console.log('PASS Daily form: moved/scaled/tilted/bowed25row table and cropped heading-anchored pair; measured Previous+Present boundaries exclude Difference; rejects missing borders, incomplete/ERP28 rows, reversed/contradictory headings, unlabeled and ambiguous tables.');

if(process.argv.includes('--photo')){
 const sharp=(await import('sharp')).default,{toGray,binarise}=await import('../src/lib/erpStripScan.js');
 const input=process.argv[process.argv.indexOf('--photo')+1]||'IMG_20261013_174816_1.jpg';
 const {data,info}=await sharp(input).rotate().resize({width:2600,height:2600,fit:'inside'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const headerHints=input.endsWith('IMG_20261013_174816_1.jpg')?[{previous:{x:544/3000,y:1218/1754,w:44/3000,h:18/1754},present:{x:613/3000,y:1220/1754,w:65/3000,h:17/1754},difference:{x:714/3000,y:1206/1754,w:40/3000,h:12/1754}}]:input.endsWith('IMG_20260927_115311_1 (1).jpg')?[{previous:{x:1069/1760,y:882/2502,w:122/1760,h:57/2502},present:{x:1262/1760,y:902/2502,w:125/1760,h:62/2502},difference:{x:1486/1760,y:901/2502,w:98/1760,h:41/2502}}]:[];
 const start=Date.now(),result=detectDailyReadingTable(binarise(toGray(data,info.width,info.height),info.width,info.height),info.width,info.height,{headerHints});
 console.log(JSON.stringify({input,w:info.width,h:info.height,ms:Date.now()-start,result},null,2));
 if(input.endsWith('IMG_20260927_115311_1 (1).jpg')){assert(result.ok&&result.headerAnchored,JSON.stringify(result));assert.equal(result.method,'daily-printed-heading-pair');assert.equal(result.rowRules,26);assert(result.quad[0].x>980*info.width/1760&&result.quad[1].x<1500*info.width/1760,'Actual cropped register must keep the reading columns only');console.log('PASS actual cropped-right register: native printed headings select both reading columns and all25physicalrows.');}
 if(input.endsWith('IMG_20261013_174816_1.jpg')){
  assert(result.ok&&result.headerAnchored);
  const upright=await sharp(input).rotate().png().toBuffer(),meta=await sharp(upright).metadata(),crop={left:Math.round(meta.width*.05),top:Math.round(meta.height*.66),width:Math.round(meta.width*.33),height:meta.height-Math.round(meta.height*.66)},region=await sharp(upright).extract(crop).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const cropHints=headerHints.map(hint=>Object.fromEntries(Object.entries(hint).map(([name,b])=>[name,{x:(b.x*meta.width-crop.left)/crop.width,y:(b.y*meta.height-crop.top)/crop.height,w:b.w*meta.width/crop.width,h:b.h*meta.height/crop.height}])));
  const binary=binarise(toGray(region.data,region.info.width,region.info.height),region.info.width,region.info.height);
  for(const hints of [[],cropHints]){
   const selected=detectDailyReadingTable(binary,region.info.width,region.info.height,{headerHints:hints});assert(selected.ok,JSON.stringify(selected));assert.equal(selected.rowRules,26);if(hints.length)assert(selected.headerAnchored);
   for(let i=0;i<4;i++){near(selected.quad[i].x+crop.left,result.quad[i].x*meta.width/info.width,4);near(selected.quad[i].y+crop.top,result.quad[i].y*meta.height/info.height,4)}
   assert(selected.quad[3].x+crop.left<691,'Last Previous digit must retain the measured left border');
  }
  console.log('PASS actual full register crop: detected with/without printed headings; all four original-pixel corners agree with full page within4px; bottom left border retained.');
 }
}

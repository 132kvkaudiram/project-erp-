import assert from 'node:assert/strict';
import {planDailyAccuracyReview,renderDailyAccuracyPage} from '../src/lib/dailyAccuracyReview.js';
import {makeDailyGridJobs,readCloudDailyGrid} from '../src/lib/dailyGridOcr.js';
import {withDailyOcrSelection} from '../src/lib/meterReadingRules.js';
import {renderHandwritingBoxes} from '../src/lib/handwritingViews.js';

// Exercise the real crop, enhancement, manifest, parser and merge paths. Only
// canvas drawing and the provider transport are replaced; no API or DB writes.
const draws=[],texts=[];
function canvas(width=0,height=0){
 const el={width,height,toDataURL:()=> 'data:image/jpeg;base64,cGl4ZWxz'};
 const context={fillRect(){},drawImage(...args){draws.push({el,args});},fillText(text,x,y){texts.push({el,text,x,y});},
  strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},measureText:s=>({width:s.length*6}),
  createImageData(w,h){return {data:new Uint8ClampedArray(w*h*4).fill(255),width:w,height:h};},
  getImageData(_x,_y,w,h){return this.createImageData(w,h);},putImageData(){}};
 el.getContext=()=>context;return el;
}
globalThis.document={createElement:()=>canvas()};
const rows=Array.from({length:22},(_,i)=>({key:`meter${i}`,label:`Meter ${i}`,mf:2}));
const baseCal={w:400,h:660,xs:[0,200,400],ys:Array.from({length:23},(_,i)=>i*30),manualGrid:true,preserveCellEdges:true,canvas:{el:canvas(400,660)},dailyReadBoth:true,dailyPreviousKeys:['meter0']};
const cal=withDailyOcrSelection(baseCal,false,['meter0']),jobs=makeDailyGridJobs(cal,rows);
assert.equal(jobs.length,22);assert(jobs.every(j=>j.field==='curr'&&j.col===1));
const weak=jobs.map(j=>({...j,value:'',suggested:'12345.678',status:'weak'}));
const weakSamples=Object.fromEntries(jobs.map(j=>[j.id,{raw:'12345.678',confidence:.75}]));
assert.deepEqual(planDailyAccuracyReview(jobs,weak,weakSamples).pages.map(p=>p.length),[4,4]);
assert.equal(planDailyAccuracyReview(jobs,weak,weakSamples,{maxPages:1}).pages.length,1);
for(const maxPages of [0,-1,NaN,.9])assert.equal(planDailyAccuracyReview(jobs,weak,weakSamples,{maxPages}).pages.length,0);
assert.equal(planDailyAccuracyReview(jobs,weak,weakSamples,{maxPages:Infinity}).pages.length,2,'A caller cannot bypass the two-page cap');
const anomalyAfterWeak=weak.map((r,i)=>i===21?{...r,status:'check-decimal-or-order'}:r);
assert.equal(planDailyAccuracyReview(jobs,anomalyAfterWeak,weakSamples,{maxPages:1}).pages[0][0].id,'r22_curr','A known order/decimal anomaly is checked before generic low confidence uses the bounded budget');
const protectedReadings=weak.map((r,i)=>({...r,...[ {operatorApproval:true},{correctionApproval:true},{correctionNeeded:true},{status:'recheck-conflict'},{} ][i]}));
const protectedSamples={...weakSamples,[jobs[4].id]:{...weakSamples[jobs[4].id],accuracyChecked:true},[jobs[5].id]:{problem:'missing-id'},[jobs[6].id]:{...weakSamples[jobs[6].id],correctionNeeded:true}};
assert(planDailyAccuracyReview(jobs,protectedReadings,protectedSamples).pages.flat().every(j=>j.hour>7),'Operator choices, correction arrows, conflicts and already checked cells are not reread');

// Two adjacent original/grayscale pairs per row keep eight normal meter rows
// legible without the old extremely tall portrait strip. No crop is resized a
// second time when placed on the composite canvas.
const page=renderDailyAccuracyPage(cal,jobs.slice(0,8));
assert.equal(page.width,2120);assert(page.height<900);assert(texts.some(t=>t.el===page&&t.text.includes('COLOR BOX | SAME BOX')));
const placed=draws.filter(d=>d.el===page);assert.equal(placed.length,16);assert(placed.every(d=>d.args.length===3));
assert.equal(texts.filter(t=>t.el===page&&/^r\d+_curr original$/.test(t.text)).length,8);

// A manually moved border is projected through the original mesh to source
// pixels, rather than incorrectly treating bounds as x0/x1 coordinates.
const x=[0,40,100],y=[0,30,80],actualX=[0,30,100],actualY=[0,25,80];
const mesh={w:100,h:80,xs:x,ys:y,nodes:actualY.map(py=>actualX.map(px=>({x:px,y:py}))),columns:actualX.map(px=>({points:[{x:px,y:0},{x:px,y:80}]})),rows:actualY.map(py=>({points:[{x:0,y:py},{x:100,y:py}]}))};
const original=canvas(500,500),sourceCal={w:100,h:80,xs:[0,50,100],ys:[0,50,80],manualGrid:true,preserveCellEdges:true,canvas:{el:canvas(100,80)},alignment:{mesh,originalCanvas:original,sourceWidth:500,sourceHeight:500,corners:[{x:100,y:200},{x:300,y:200},{x:300,y:360},{x:100,y:360}]}};
const sourcePage=renderDailyAccuracyPage(sourceCal,[{id:'r1_prev',hour:1,col:0}]);
const rawDraw=draws.find(d=>d.args[0]===original);
assert(rawDraw);assert.deepEqual(rawDraw.args.slice(1,5),[100,200,84,94]);assert(rawDraw.args.slice(1).every(Number.isFinite));
assert(texts.some(t=>t.el===sourcePage&&t.text.includes('ORIGINAL CAMERA BOX')));
const erpDrawStart=draws.length;
const erpPage=renderHandwritingBoxes(sourceCal,[{id:'h18p5_c0',hour:18.5,row:0,col:0}],{width:300,height:145});
assert.equal(erpPage.width,620);assert.equal(erpPage.height,211);
assert.deepEqual(draws.slice(erpDrawStart).find(d=>d.args[0]===original).args.slice(1,5),[100,200,84,94],'ERP uses physical row 0, never hour18.5 minus1');

const ids=o=>[...new Set(o.prompt.match(/r\d+_(?:curr|prev)/g))];
const index=id=>Number(id.match(/^r(\d+)_/)[1]);
async function runScenario({missing=0,weakCount=0,conflict=false,unreadReview=false}={}){
 let calls=0;const attempts=new Map(),requests=[];
 const result=await readCloudDailyGrid(cal,rows,{provider:'groq',original:true,request:async(_image,o)=>{
  calls++;const requested=ids(o);requests.push(requested);
  assert(requested.every(id=>id.endsWith('_curr')),'Previous opt-out also applies to recovery and accuracy review');
  assert(!o.prompt.includes('12345.678'),'No previous AI answer is supplied to steer the second reading');
  return o.extract({cells:requested.map(id=>{
   const n=index(id),attempt=(attempts.get(id)||0)+1;attempts.set(id,attempt);
   if(attempt===1&&n<=missing)return [id,null,0];
   if(attempt>1&&n>missing&&unreadReview)return [id,null,0];
   return [id,attempt>1&&n>missing&&conflict?'12345.679':'12345.678',attempt===1&&n>missing&&n<=missing+weakCount?.7:.99];
  })});
 }});
 return {calls,result,requests,attempts};
}
const clean=await runScenario();assert.equal(clean.calls,3);assert.equal(clean.result.accuracyPages,0);
const uncertain=await runScenario({weakCount:22});
assert.equal(uncertain.calls,5);assert.equal(uncertain.result.accuracyPages,2);assert.equal(uncertain.result.accuracyBoxes,8);
assert.equal(uncertain.result.readings.filter(r=>r.value==='12345.678').length,8);
assert.equal(uncertain.result.readings.filter(r=>r.status==='weak').length,14,'Unreviewed weak readings remain visibly uncertain');
assert(uncertain.result.readings.every(r=>r.field==='curr'));
assert.equal(uncertain.result.readings[0].evidence[0].accuracyChecked,true);
const shared=await runScenario({missing:4,weakCount:9});
assert.equal(shared.calls,5);assert.equal(shared.result.recoveryPages,1);assert.equal(shared.result.accuracyPages,1);assert.equal(shared.result.accuracyBoxes,4);
const exhausted=await runScenario({missing:8,weakCount:3});
assert.equal(exhausted.calls,5);assert.equal(exhausted.result.recoveryPages,2);assert.equal(exhausted.result.accuracyPages,0,'Missing-cell recovery consumes the same two-call budget');
const conflict=await runScenario({weakCount:1,conflict:true});
assert.equal(conflict.calls,4);assert.equal(conflict.result.readings[0].status,'recheck-conflict');assert.equal(conflict.result.readings[0].value,'');
assert.equal(conflict.result.samples.r1_curr.previousRaw,'12345.678');assert.equal(conflict.result.samples.r1_curr.latestRaw,'12345.679');
assert(conflict.result.readings[0].evidence[0].text.includes('12345.678 / 12345.679'));
const unread=await runScenario({weakCount:1,unreadReview:true});
assert.equal(unread.result.readings[0].status,'recheck-unread');assert.equal(unread.result.readings[0].value,'');assert.equal(unread.result.readings[0].suggested,'12345.678');
console.log('PASS Daily accuracy review: source-coordinate crop, 8-row dual views, 3 initial calls + at most 2 shared repairs, current-only opt-out, uncertainty and conflicting evidence preserved. No API calls.');

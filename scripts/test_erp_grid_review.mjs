import assert from 'node:assert/strict';
import {assessGridReview,findGridCell,sourceCellPreview,sourceCellOutline} from '../src/lib/erpGridReview.js';

const near=(actual,expected,tolerance=1e-7)=>assert(Math.abs(actual-expected)<tolerance,`${actual} != ${expected}`);
const xs=[0,20,80,100],ys=[0,25,50,75,100];
const cal={w:100,h:100,xs,ys,alignment:{mesh:{xs:[...xs],ys:[...ys],weakLines:[]}}};
assert.equal(assessGridReview(cal).errors.length,0,'Naturally unequal column widths are valid');
assert.equal(assessGridReview(cal).warnings.length,0);
assert.deepEqual(findGridCell(xs,ys,20,50),{col:1,row:2,u:0,v:0});
assert.deepEqual(findGridCell(xs,ys,100,100),{col:2,row:3,u:1,v:1});
assert.deepEqual(findGridCell(xs,ys,0,0),{col:0,row:0,u:0,v:0});
for(const [x,y] of [[-1,2],[101,20],[1,-.01],[1,101],[NaN,2],[2,Infinity]])assert.equal(findGridCell(xs,ys,x,y),null);
assert.equal(findGridCell([0,20,10],ys,3,5),null);

const compressed={...cal,xs:[0,1,80,100]},compressedReview=assessGridReview(compressed,{rowIndices:[1]});
assert(!compressedReview.canConfirm);
assert(compressedReview.errors.some(e=>e.kind==='narrow-cell'&&e.axis==='xs'&&e.index===1));
assert.equal(compressedReview.errors[0].y,37.5);
assert.equal(assessGridReview({...cal,xs:[0,10,9,100]}).errors[0].id,'invalid-grid');
assert.equal(assessGridReview({...cal,xs:[0,20,80,99]}).canConfirm,false);
assert.equal(assessGridReview({...cal,xs:[0,20,80,100-.0003]}).canConfirm,true);
const missingPrior=assessGridReview({w:100,h:100,xs:[0,10,11,50,100],ys});
assert.equal(missingPrior.errors.find(i=>i.cell===1).index,2);
const expanded={w:100,h:100,xs:[0,45,80,100],ys,alignment:{mesh:{xs:[0,10,80,100],ys,weakLines:[]}}};
assert(assessGridReview(expanded).errors.some(e=>e.kind==='wide-cell'));
const moderate=assessGridReview({...cal,xs:[0,9,80,100]});
assert(moderate.canConfirm&&moderate.warnings.some(e=>e.kind==='changed-spacing'));

const uncertain=structuredClone(cal);
uncertain.alignment.mesh.weakLines=[{axis:'xs',index:0,confidence:.2},{axis:'xs',index:2,confidence:.3},{axis:'ys',index:0,confidence:.2},{axis:'ys',index:2,confidence:.3},{axis:'ys',index:4,confidence:.2}];
uncertain.alignment.mesh.uncertainSegments=[
 {axis:'xs',index:1,from:0,to:20,reason:'interrupted-rule'},
 {axis:'xs',index:1,from:27,to:45,reason:'interrupted-rule'},
 {axis:'xs',index:2,from:30,to:42,reason:'interrupted-rule'}, // Already a whole-line warning.
 {axis:'ys',index:2,from:10,to:35,reason:'interrupted-rule'},
 {axis:'ys',index:1,from:40,to:65,reason:'interrupted-rule'},
 {axis:'xs',index:99,from:10,to:30,reason:'malformed'},
];
const review=assessGridReview(uncertain,{rowIndices:[1]});
assert(review.canConfirm,'A faint outer edge is a warning, not a mandatory block');
assert(review.warnings.some(i=>i.id==='weak:xs:0'&&i.outer));
assert(!review.warnings.some(i=>i.id==='weak:ys:0'||i.id==='weak:ys:4'),'Unselected rows need no prompt');
assert.equal(review.warnings.filter(i=>i.axis==='xs'&&i.index===1).length,1,'Only the gap intersecting this OCR row is relevant');
assert.equal(review.warnings.filter(i=>i.axis==='xs'&&i.index===2).length,1,'Whole-line and local checks deduplicate');
const local=review.warnings.find(i=>i.kind==='unsupported-segment'&&i.axis==='xs');
assert.equal(local.x,20);assert.equal(local.y,36);
assert.deepEqual(assessGridReview(uncertain,{rowIndices:[1]}).warnings.map(i=>i.id),review.warnings.map(i=>i.id),'Review IDs are stable');
assert.deepEqual(assessGridReview(uncertain,{selectedHours:[1]}),review);
const registered=structuredClone(cal);
Object.assign(registered.alignment.mesh,{templateColumns:true,weakColumnRegistration:true,columnPatternOffset:1,weakLines:[{axis:'xs',index:0,confidence:.2}]});
const candidate=assessGridReview(registered,{enforceAuditRules:true});
assert(candidate.warnings.some(i=>i.id==='column-template'));
assert(candidate.errors.some(i=>i.id==='column-shift-suspected'));
assert(candidate.errors.some(i=>i.id==='column-pattern-shift')&&candidate.warnings.some(i=>i.id==='column-pattern-shift'));
assert(assessGridReview(registered).canConfirm);
registered.alignment.mesh.weakLines=[];
assert(assessGridReview(registered,{enforceAuditRules:true}).canConfirm,'Pattern alone is advisory');
assert(assessGridReview(registered,{enforceAuditRules:true,feederBlockShift:true}).errors.some(i=>i.id==='column-pattern-shift'));
const weakFixture=structuredClone(cal);
const strictRow={rowIndices:[1],enforceAuditRules:true};
const weak=weakFixture.alignment.mesh.weakLines=[{axis:'xs',index:1,confidence:.35}];
assert(assessGridReview(weakFixture,strictRow).canConfirm);
weak[0].confidence=.349;
assert(assessGridReview(weakFixture,strictRow).errors.some(i=>i.id==='weak:xs:1'));
weak[0].confidence=.4;
weakFixture.alignment.mesh.uncertainSegments=[{axis:'xs',index:1,from:25,to:35}];
assert(assessGridReview(weakFixture,strictRow).canConfirm,'Exactly 40% overlap remains advisory');
weakFixture.alignment.mesh.uncertainSegments[0].to=36;
assert(!assessGridReview(weakFixture,strictRow).canConfirm);
assert(assessGridReview(weakFixture,{...strictRow,rowIndices:[0]}).canConfirm);
weakFixture.alignment.mesh.uncertainSegments=[];
weakFixture.xs=[0,9,80,100];
assert(assessGridReview(weakFixture,strictRow).errors.some(i=>i.id==='weak:xs:1'));

// Daily Energy has Previous + Present columns and logical meter rows that can
// include one or more printed spare rows. No meter ID is shifted by a spare.
const daily={w:100,h:120,xs:[0,40,100],ys:[0,20,80,100,120],dailyAlignment:{rowBoundaries:[0,1,4,5,6]},alignment:{mesh:{xs:[0,40,100],ys:[0,20,40,60,80,100,120],weakLines:[],uncertainSegments:[]}}};
assert.deepEqual(assessGridReview(daily).issues,[],'A meter spanning spare rows is not an excessively tall cell');
const dailyCompressed={...daily,ys:[0,20,29,100,120]};
assert(assessGridReview(dailyCompressed).errors.some(i=>i.axis==='ys'&&i.cell===1&&i.kind==='narrow-cell'),'Daily checks compare against the entire original logical meter height');
const dailyWarnings=structuredClone(daily);
dailyWarnings.alignment.mesh.weakLines=[
 {axis:'ys',index:2,confidence:.1}, // Internal spare rule; not an OCR crop boundary.
 {axis:'ys',index:4,confidence:.2}, // Logical boundary 2.
 {axis:'ys',index:6,confidence:.1}, // Final logical boundary 4.
 {axis:'xs',index:1,confidence:.3},
];
dailyWarnings.alignment.mesh.uncertainSegments=[
 {axis:'ys',index:3,from:10,to:25,reason:'interrupted-rule'}, // Internal spare.
 {axis:'ys',index:5,from:50,to:70,reason:'interrupted-rule'}, // Logical boundary 3.
 {axis:'ys',index:4,from:50,to:70,reason:'interrupted-rule'}, // Deduplicated weak.
 {axis:'xs',index:2,from:45,to:65,reason:'interrupted-rule'}, // Within tall meter 1.
];
const dailyReview=assessGridReview(dailyWarnings);
assert.equal(dailyReview.errors.length,0);
assert(dailyReview.warnings.some(i=>i.id==='weak:ys:2'&&i.physicalIndex===4&&i.y===80));
assert(dailyReview.warnings.some(i=>i.id==='weak:ys:4'&&i.physicalIndex===6&&i.outer&&i.y===120));
assert(dailyReview.warnings.some(i=>i.kind==='unsupported-segment'&&i.axis==='ys'&&i.index===3&&i.physicalIndex===5&&i.y===100));
assert(!dailyReview.warnings.some(i=>i.axis==='ys'&&(i.physicalIndex===2||i.physicalIndex===3)),'Internal spare borders do not prompt logical boundary edits');
assert.equal(dailyReview.warnings.filter(i=>i.axis==='ys'&&i.index===2).length,1);
const oneMeter=assessGridReview(dailyWarnings,{rowIndices:[1]});
assert(!oneMeter.warnings.some(i=>i.axis==='ys'&&i.index>=3),'Selected logical meter filtering uses mapped indices');
assert(oneMeter.warnings.some(i=>i.axis==='xs'&&i.index===2&&i.y===55),'Vertical segment belongs to grouped meter, including its spare area');
const movedDaily=assessGridReview({...dailyWarnings,ys:[0,20,90,105,120]});
assert(movedDaily.warnings.some(i=>i.id==='weak:ys:2'&&i.y===90),'Review focuses current editable position, not original physical rule');
const invalidDaily=assessGridReview({...daily,dailyAlignment:{rowBoundaries:[0,1,1,5,6]}});
assert(!invalidDaily.canConfirm&&invalidDaily.errors[0].id==='invalid-daily-row-map');
assert(!assessGridReview({...daily,dailyAlignment:{rowBoundaries:[0,1,4,5,7]}}).canConfirm);

function testMesh(){
 const x=[0,40,100],y=[0,30,80],actualX=[0,30,100],actualY=[0,25,80];
 return {w:100,h:80,xs:x,ys:y,nodes:actualY.map(py=>actualX.map(px=>({x:px,y:py}))),columns:actualX.map(px=>({points:[{x:px,y:0},{x:px,y:80}]})),rows:actualY.map(py=>({points:[{x:0,y:py},{x:100,y:py}]}))};
}
const sourceCal={w:100,h:80,xs:[0,50,100],ys:[0,50,80],alignment:{mesh:testMesh(),sourceWidth:500,sourceHeight:500,corners:[{x:100,y:200},{x:300,y:200},{x:300,y:360},{x:100,y:360}]}};
const before=JSON.stringify(sourceCal),preview=sourceCellPreview(sourceCal,0,0,{context:0});
assert(preview&&preview.polygon.length>=64);
assert.deepEqual(preview.rectifiedBounds,{x:0,y:0,width:50,height:50});
// The manually moved x=50 boundary is inside original mesh cell 1, not at
// cell 0's old right edge. Mapping only the selected cell's corners is wrong.
near(Math.max(...preview.polygon.map(p=>p.x)),100+2*(30+70/6));
near(Math.max(...preview.polygon.map(p=>p.y)),200+2*(25+55*.4));
assert.deepEqual(preview.bounds,{x:100,y:200,width:84,height:94});
assert.equal(JSON.stringify(sourceCal),before,'Review must not alter crop/warp data');
const outlined=sourceCellOutline(sourceCal,0,0,{context:0});
assert.deepEqual(outlined.points,preview.polygon);assert.deepEqual(outlined.rect,preview.bounds);
const context=sourceCellPreview(sourceCal,0,0);
assert(context.bounds.width>preview.bounds.width&&context.bounds.height>preview.bounds.height);
assert.equal(sourceCellPreview(sourceCal,2,0),null);
assert.equal(sourceCellPreview({...sourceCal,alignment:{...sourceCal.alignment,mesh:null}},0,0),null);
assert.equal(sourceCellPreview({...sourceCal,alignment:{...sourceCal.alignment,corners:Array(4).fill({x:1,y:1})}},0,0),null);

// Sampling a curved perimeter keeps its bulge in the original-photo crop.
const curved=structuredClone(sourceCal);curved.xs=[0,40,100];curved.ys=[0,30,80];
curved.alignment.mesh.columns[1].points=[{x:30,y:0},{x:37,y:12.5},{x:30,y:25},{x:30,y:80}];
const curvedPreview=sourceCellPreview(curved,0,0,{context:0});
assert(Math.max(...curvedPreview.polygon.map(p=>p.x))>173,'Crop includes curved edge between corners');

// The grouped Daily row maps through all of its physical cells when showing
// raw pixels, so both readings can retain their complete tall meter crop.
const groupedSource=structuredClone(sourceCal);
groupedSource.xs=[0,40,100];groupedSource.ys=[0,80];groupedSource.dailyAlignment={rowBoundaries:[0,2]};
const groupedPreview=sourceCellOutline(groupedSource,1,0,{context:0});
assert.deepEqual(groupedPreview.rectifiedRect,{x:40,y:0,width:60,height:80});
assert.deepEqual(groupedPreview.rect,{x:160,y:200,width:140,height:160});
assert(groupedPreview.points.some(p=>Math.abs(p.y-250)<1e-7),'Includes physical-cell intersection inside grouped row perimeter');

console.log('PASS ERP and Daily targeted grid review, unequal spacing, logical/spare row mapping, malformed/narrow cells, stable weak/local warnings, boundary hit testing, raw original crop geometry after manual edits, grouped rows, curved perimeter, no mutations.');

const clippedReview=assessGridReview({...cal,alignment:{...cal.alignment,outerDetection:{edgeClipped:true}}});
assert(clippedReview.warnings.some(w=>String(w.message||w.label||w.text).includes("किनारे")||w.id==="photo-edge"));

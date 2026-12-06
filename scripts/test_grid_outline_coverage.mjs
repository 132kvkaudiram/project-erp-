import assert from 'node:assert/strict';
import {localGridCellRect} from '../src/lib/gridCellGeometry.js';
import {sourceCellOutline} from '../src/lib/erpGridReview.js';
import {cropCloudGridBox} from '../src/lib/offlineGrid.js';

const w=120,h=80,xs=[0,30,60,90,120],ys=[0,20,40,60,80];
function fixture(){
 const binary=new Uint8Array(w*h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(xs.some(line=>Math.abs(x-line)<=1)||ys.some(line=>Math.abs(y-line)<=1))binary[y*w+x]=1;
 const mesh={w,h,xs,ys,nodes:ys.map(y=>xs.map(x=>({x,y}))),columns:xs.map(x=>({points:[{x,y:0},{x,y:h}]})),rows:ys.map(y=>({points:[{x:0,y},{x:w,y}]})),weakLines:[],uncertainSegments:[]};
 return {w,h,xs:[0,33,57,90,120],ys:[0,23,38,60,80],binary,manualGrid:true,preserveCellEdges:true,canvas:{el:{width:w,height:h}},alignment:{mesh,sourceWidth:w,sourceHeight:h,corners:[{x:0,y:0},{x:w,y:0},{x:w,y:h},{x:0,y:h}]}};
}
const cal=fixture(),expected={x0:29,x1:62,y0:19,y1:42};
assert.deepEqual(localGridCellRect(cal,1,1),expected,'All four edges recover only to the enclosing printed rule outer edge');
const outline=sourceCellOutline(cal,1,1,{context:0});
assert.deepEqual(outline.rectifiedRect,{x:29,y:19,width:33,height:23},'The visible source outline must match OCR coverage');
assert(Math.abs(Math.min(...outline.points.map(p=>p.x))-29)<1e-8);
assert(Math.abs(Math.max(...outline.points.map(p=>p.y))-42)<1e-8);

// Native sampling receives the recovered box once, with whitespace outside.
globalThis.document={createElement(){const el={width:0,height:0,draws:[]};el.getContext=()=>({fillRect(){},drawImage(...args){el.draws.push(args)}});return el;}};
const tile=cropCloudGridBox(cal,1,1);
assert.deepEqual(tile.draws[0].slice(1,5),[29,19,33,23]);
assert.equal(tile.draws.length,1);

const centred=fixture();centred.xs=xs;centred.ys=ys;
assert.deepEqual(localGridCellRect(centred,1,1),expected,'A guide at the line centre includes the whole three-pixel printed band');

// A digit that reaches the top/bottom of one cell is not a continuous rule.
const text=fixture();text.binary.fill(0);
for(let y=23;y<38;y++)for(const x of [29,30,31,60,61])text.binary[y*w+x]=1;
for(let x=33;x<57;x++)for(const y of [19,20,21,40,41])text.binary[y*w+x]=1;
const unchanged={x0:33,x1:57,y0:23,y1:38};
assert.deepEqual(localGridCellRect(text,1,1),unchanged,'Isolated handwriting cannot extend the crop');
const weak=fixture();weak.alignment.mesh.weakLines=[{axis:'xs',index:1},{axis:'xs',index:2},{axis:'ys',index:1},{axis:'ys',index:2}];
assert.deepEqual(localGridCellRect(weak,1,1),unchanged,'Weak boundaries remain operator review, even when nearby ink looks strong');
const interrupted=fixture();interrupted.alignment.mesh.uncertainSegments=[{axis:'xs',index:1,from:25,to:35}];
assert.equal(localGridCellRect(interrupted,1,1).x0,33,'An interrupted boundary does not silently grow');

// The logical Daily row includes its spare, but edge corridors still use the
// narrower physical rows. Never search through a spare/half-hour for more ink.
const grouped=fixture();grouped.ys=[0,20,60,80];grouped.dailyAlignment={rowBoundaries:[0,1,3,4]};
assert.deepEqual(localGridCellRect(grouped,1,1),{x0:29,x1:62,y0:19,y1:62});
const narrow=fixture();narrow.alignment.mesh.ys=[0,20,25,40,60,80];narrow.ys=[0,20,25,40,60,80];
assert.equal(localGridCellRect(narrow,1,1).y1,25,'A nearby physical row cannot expand through the next row to a more distant rule');
const outside=fixture();outside.xs=xs;outside.ys=ys;
assert.deepEqual(localGridCellRect(outside,0,0),{x0:0,x1:32,y0:0,y1:22},'Outside photograph boundaries remain clamped');
const legacy=fixture();delete legacy.alignment;
assert.deepEqual(localGridCellRect(legacy,1,1),unchanged,'Manual legacy grids without trusted identities remain exact');
console.log('PASS full printed-outline coverage, shared visible outline, one crop, digit/weak-line rejection, grouped Daily and narrow peak-row bounds.');

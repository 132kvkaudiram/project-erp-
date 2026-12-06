import assert from 'node:assert/strict';
import {cropCloudGridBox,cropOfflineGridBox} from '../src/lib/offlineGrid.js';
import {renderCloudGridPage} from '../src/lib/cloudGridOcr.js';
import {renderDailyGridPage} from '../src/lib/dailyGridOcr.js';

// Record canvas geometry without depending on a browser-specific interpolation
// kernel. A full source rectangle and a native-size mosaic copy are required
// regardless of which resampling implementation the Android WebView uses.
globalThis.document={createElement(){
  const canvas={width:0,height:0,draws:[],fills:[]};
  const ctx={
    fillRect(...args){canvas.fills.push(args)},drawImage(...args){canvas.draws.push(args)},
    fillText(){},strokeRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},
    getImageData(){return {data:new Uint8ClampedArray(canvas.width*canvas.height*4).fill(255)}},putImageData(){},
  };
  canvas.getContext=()=>ctx;return canvas;
}};

const photo={width:2600,height:700};
const cal={manualGrid:true,xs:Array.from({length:65},(_,i)=>i*40.625),ys:Array.from({length:29},(_,i)=>i*25),canvas:{el:photo}};
function assertWholeCell(tile,col,row){
  const [source,sx,sy,sw,sh,dx,dy,dw,dh]=tile.draws[0];
  assert.equal(source,photo);
  assert.deepEqual([sx,sy,sw,sh],[cal.xs[col],cal.ys[row],cal.xs[col+1]-cal.xs[col],cal.ys[row+1]-cal.ys[row]],'No inset may remove ink touching any of the four rules');
  assert(dx>0&&dy>0&&dx+dw<tile.width&&dy+dh<tile.height,'White margin must surround the whole cell, not replace its edges');
  assert.equal(tile.draws.length,1,'Crop must sample the calibrated photo once');
}
for(const [col,row] of [[0,0],[12,7],[63,27]]){
  assertWholeCell(cropCloudGridBox(cal,col,row),col,row);
  assertWholeCell(cropOfflineGridBox(cal,col,row),col,row);
}

function job(hour,col,width=240){return {id:`h${hour}_c${col}`,hour,col,key:'CUR_TF1',field:'curr',box:{width,height:145}}}
function assertNativeTiles(page,jobs,expectedSize){
  assert.deepEqual([page.width,page.height],expectedSize,'Page dimensions and provider payload layout remain stable');
  assert.equal(page.draws.length,jobs.length);
  for(const [i,draw] of page.draws.entries()){
    assert.equal(draw.length,3,'A prepared OCR tile must be pasted without a destination resize');
    const [tile,x,y]=draw;
    assert.deepEqual([tile.width,tile.height],[jobs[i].box.width,145]);
    assert(Number.isInteger(x)&&Number.isInteger(y),'Fractional placement would interpolate a thin stroke again');
    assert(x>=0&&y>=0&&x+tile.width<=page.width&&y+tile.height<=page.height);
    assert.deepEqual(tile.draws[0],[jobs[i].box,0,0],'Pixel preparation preserves the native tile size');
  }
}
const multi=[job(7,12),job(8,12),job(7,16),job(8,16)];
assertNativeTiles(renderCloudGridPage(multi,{original:true}),multi,[500,406]);
const single=[job(7,12,290),job(7,16,290)];
assertNativeTiles(renderCloudGridPage(single,{original:true}),single,[600,182]);
// Reproduce the bug: an eight-hour scan leaves two unread cells in one hour.
// They retain 240px crops; the old single-hour layout enlarged them to 290px.
const retry=[job(8,12),job(8,16)],retryPage=renderCloudGridPage(retry,{original:true});
assertNativeTiles(retryPage,retry,[600,182]);
assert.equal(retryPage.draws[0][1],30,'Retry tile is centered with outside whitespace');
const dailyRetry=[{...job(3,0),field:'prev'},{...job(3,1),field:'curr'}];
assertNativeTiles(renderDailyGridPage(dailyRetry,{original:true}),dailyRetry,[504,207]);
console.log('PASS full-edge cloud/offline crops; single-hour, multi-hour, ERP retry and Daily retry mosaics preserve native pixels without another resize.');

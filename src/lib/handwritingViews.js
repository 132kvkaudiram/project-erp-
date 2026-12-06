import {cropCloudGridBox} from './offlineGrid.js';
import {enhanceOcrCanvas} from './ocrImageQuality.js';
import {sourceCellPreview} from './erpGridReview.js';

// Two views of exactly one labelled destination: a raw camera crop and a
// gently enhanced rectified crop. Both sample source pixels directly. Never
// enlarge a previously resized tile, reconstruct strokes or merge neighbours.
export function renderHandwritingBoxes(cal,jobs,{contrast=20,width=520,height='auto'}={}){
 const tiles=jobs.map(job=>{
  // ERP's row includes intervening half-hour rows; its hour is not a row index.
  const row=job.row??job.hour-1;
  const rectified=cropCloudGridBox(cal,job.col,row,{width,height});
  const source=cal.alignment?.originalCanvas;
  const region=sourceCellPreview(cal,job.col,row,{context:0,sourceWidth:source?.width,sourceHeight:source?.height});
  let raw=rectified,originalCamera=false;
  if(region&&source&&['x','y','width','height'].every(k=>Number.isFinite(region.bounds?.[k]))&&region.bounds.width>0&&region.bounds.height>0){
   const b=region.bounds;raw=document.createElement('canvas');raw.width=width;raw.height=rectified.height;
   const c=raw.getContext('2d'),scale=Math.min((width-20)/b.width,(raw.height-20)/b.height),w=b.width*scale,h=b.height*scale,x=(width-w)/2,y=(raw.height-h)/2;
   c.fillStyle='#fff';c.fillRect(0,0,raw.width,raw.height);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
   c.drawImage(source,b.x,b.y,b.width,b.height,x,y,w,h);originalCamera=true;
  }
  const clear=document.createElement('canvas');clear.width=rectified.width;clear.height=rectified.height;
  clear.getContext('2d').drawImage(rectified,0,0);enhanceOcrCanvas(clear,{contrast});
  return {job,raw,originalCamera,clear,height:rectified.height+32};
 });
 // Two cell-pairs per visual row keep every raw/enhanced pair adjacent while
 // avoiding the old 1060 x 2100+ portrait strip. Vision services commonly
 // shrink that strip and blur 8/0/decimal strokes. The compact landscape grid
 // retains almost the full 520px evidence width and halves focused-page height.
 const lane=width+10,pairWidth=lane*2,pairsPerRow=tiles.length>1?2:1,rowHeight=Math.max(1,...tiles.map(t=>t.height));
 const canvas=document.createElement('canvas');canvas.width=pairWidth*pairsPerRow;canvas.height=34+rowHeight*Math.ceil(tiles.length/pairsPerRow);
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#111';ctx.font='bold 17px monospace';
 ctx.fillText(`Each adjacent pair = ${tiles.every(t=>t.originalCamera)?'ORIGINAL CAMERA BOX':'COLOR BOX'} | SAME BOX GRAYSCALE`,8,24);
 tiles.forEach((t,index)=>{const groupX=(index%pairsPerRow)*pairWidth,y=34+Math.floor(index/pairsPerRow)*rowHeight;
  ctx.fillStyle='#111';ctx.fillText(t.job.id+' original',groupX+8,y+22);ctx.fillText(t.job.id+' same digits',groupX+lane+8,y+22);
  ctx.drawImage(t.raw,groupX,y+28);ctx.drawImage(t.clear,groupX+lane,y+28);
  ctx.strokeStyle='#94a3b8';ctx.strokeRect(groupX+.5,y+.5,pairWidth-1,rowHeight-1);
 });
 return canvas;
}

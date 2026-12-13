import {cropCloudGridBox} from './offlineGrid.js';
import {enhanceOcrCanvas} from './ocrImageQuality.js';
import {sourceCellPreview} from './erpGridReview.js';
import {originalGridTile} from './gridSourceCrop.js';
import {lightenVerticalRulePreview} from './ocrRulePreview.js';

// Two views of exactly one labelled destination: a raw camera crop and a
// gently enhanced rectified crop. Both sample source pixels directly. Never
// enlarge a previously resized tile, reconstruct strokes or merge neighbours.
export function renderHandwritingBoxes(cal,jobs,{contrast=20,width=520,height='auto',phaseContext=false}={}){
 const tiles=jobs.map(job=>{
  // ERP's row includes intervening half-hour rows; its hour is not a row index.
  const row=job.row??job.hour-1;
  const rectified=cropCloudGridBox(cal,job.col,row,{width,height});
  const source=cal.alignment?.originalCanvas;
  const region=sourceCellPreview(cal,job.col,row,{context:phaseContext&&/^(?:CUR_|V132$)/.test(job.key) ? .18 : 0,sourceWidth:source?.width,sourceHeight:source?.height});
  let raw=rectified,originalCamera=false;
  if(region&&source&&['x','y','width','height'].every(k=>Number.isFinite(region.bounds?.[k]))&&region.bounds.width>0&&region.bounds.height>0){
   const b=region.bounds;raw=document.createElement('canvas');raw.width=width;raw.height=rectified.height;
   const c=raw.getContext('2d'),scale=Math.min((width-20)/b.width,(raw.height-20)/b.height),w=b.width*scale,h=b.height*scale,x=(width-w)/2,y=(raw.height-h)/2;
   c.fillStyle='#fff';c.fillRect(0,0,raw.width,raw.height);c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
   c.drawImage(source,b.x,b.y,b.width,b.height,x,y,w,h);originalCamera=true;
  }
  const clear=document.createElement('canvas');clear.width=rectified.width;clear.height=rectified.height;
  clear.getContext('2d').drawImage(rectified,0,0);enhanceOcrCanvas(clear,{contrast});
  return {job,raw,originalCamera,clear,height:rectified.height+32,region};
 });
 // Two cell-pairs per visual row keep every raw/enhanced pair adjacent while
 // avoiding the old 1060 x 2100+ portrait strip. Vision services commonly
 // shrink that strip and blur 8/0/decimal strokes. The compact landscape grid
 // retains almost the full 520px evidence width and halves focused-page height.
 const lane=width+10,pairWidth=lane*2,pairsPerRow=tiles.length>1?2:1,rowHeight=Math.max(1,...tiles.map(t=>t.height));
 const groups=new Map();
 if(phaseContext&&cal.alignment?.originalCanvas)for(const tile of tiles){
  const id=`${tile.job.hour}:${tile.job.key}`;
  if(!groups.has(id))groups.set(id,[]);
  groups.get(id).push(tile);
 }
 const triplets=[...groups.values()].filter(g=>g.length===3&&g.every(t=>t.region?.bounds)).map(g=>g.sort((a,b)=>a.job.col-b.job.col));
 const pairedHeight=34+rowHeight*Math.ceil(tiles.length/pairsPerRow),stripHeight=155;
 const canvas=document.createElement('canvas');canvas.width=pairWidth*pairsPerRow;canvas.height=pairedHeight+stripHeight*Math.ceil(triplets.length/pairsPerRow);
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle='#111';ctx.font='bold 17px monospace';
 ctx.fillText(`Each adjacent pair = ${tiles.every(t=>t.originalCamera)?'ORIGINAL CAMERA BOX':'COLOR BOX'} | SAME BOX GRAYSCALE`,8,24);
 tiles.forEach((t,index)=>{const groupX=(index%pairsPerRow)*pairWidth,y=34+Math.floor(index/pairsPerRow)*rowHeight;
  ctx.fillStyle='#111';ctx.fillText(t.job.id+' original',groupX+8,y+22);ctx.fillText(t.job.id+' same digits',groupX+lane+8,y+22);
  ctx.drawImage(t.raw,groupX,y+28);ctx.drawImage(t.clear,groupX+lane,y+28);
  ctx.strokeStyle='#94a3b8';ctx.strokeRect(groupX+.5,y+.5,pairWidth-1,rowHeight-1);
 });
 // A physically continuous source-photo strip contains all three printed
 // boxes. It can show the faint leading stroke cut from one guided cell by
 // perspective skew. It is comparison evidence for the existing three IDs.
 const source=cal.alignment?.originalCanvas;
 triplets.forEach((group,index)=>{
  const bounds=group.map(t=>t.region.bounds),left=Math.min(...bounds.map(b=>b.x)),top=Math.min(...bounds.map(b=>b.y)),right=Math.max(...bounds.map(b=>b.x+b.width)),bottom=Math.max(...bounds.map(b=>b.y+b.height));
  const w=right-left,h=bottom-top,x=(index%pairsPerRow)*pairWidth,y=pairedHeight+Math.floor(index/pairsPerRow)*stripHeight;
  const scale=Math.min((pairWidth-16)/w,(stripHeight-30)/h),dw=w*scale,dh=h*scale;
  ctx.fillStyle='#111';ctx.fillText('Original triplet: '+group.map(t=>t.job.id).join(' | '),x+8,y+20);
  ctx.drawImage(source,left,top,w,h,x+(pairWidth-dw)/2,y+26+(stripHeight-30-dh)/2,dw,dh);
  ctx.strokeStyle='#94a3b8';ctx.strokeRect(x+.5,y+.5,pairWidth-1,stripHeight-1);
 });
 return canvas;
}

// A supplementary view of the SAME target row, aligned from original pixels.
// Measure its interior printed vertical rules on adjacent physical rows,
// never by assuming which digit belongs near the border. The unchanged
// camera crop always accompanies this optional diagnostic view.
export function renderRuleLightenedTriplet(cal,group){
 const row=group[0]?.row,minCol=group[0]?.col,maxCol=group.at(-1)?.col,xs=cal.xs,ys=cal.ys;
 if(!Number.isInteger(row)||!Number.isInteger(minCol)||!Number.isInteger(maxCol)||maxCol-minCol!==2||group.some(j=>j.row!==row))return null;
 const [left,right]=[xs[minCol],xs[maxCol+1]],top=ys[row],bottom=ys[row+1],pitch=(right-left)/3;
 const x0=Math.max(0,left-pitch*.25),x1=Math.min(cal.w,right+pitch*.25),y0=ys[Math.max(0,row-1)],y1=ys[Math.min(ys.length-1,row+2)];
 if(![x0,x1,y0,y1,top,bottom,pitch].every(Number.isFinite)||!(pitch>0&&y1>y0&&bottom>top))return null;
 const scale=Math.min(6,880/(x1-x0),740/(y1-y0));if(!(scale>0))return null;
 const w=Math.round((x1-x0)*scale),h=Math.round((y1-y0)*scale);
 const patch=originalGridTile(cal,{x0,y0,x1,y1},{width:w,height:h,padding:0});if(!patch)return null;
 const sx=w/(x1-x0),sy=h/(y1-y0),dx=x=>(x-x0)*sx,dy=y=>(y-y0)*sy;
 const bands=[];
 if(row>0)bands.push({top:dy(y0+(top-y0)*.12),bottom:dy(top-(top-y0)*.12)});
 if(row<ys.length-2)bands.push({top:dy(bottom+(y1-bottom)*.12),bottom:dy(y1-(y1-bottom)*.12)});
 const ctx=patch.getContext('2d',{willReadFrequently:true}),data=ctx.getImageData(0,0,w,h);
 const adjusted=lightenVerticalRulePreview(data.data,w,h,{lineXs:[dx(xs[minCol+1]),dx(xs[minCol+2])],referenceBands:bands,targetTop:dy(top),targetBottom:dy(bottom),radius:Math.min(22,pitch*sx*.10)});
 if(!adjusted.lines.length)return null;
 data.data.set(adjusted.pixels);ctx.putImageData(data,0,0);
 const l=Math.floor(dx(left)),r=Math.ceil(dx(right)),t=Math.floor(dy(top)),b=Math.ceil(dy(bottom));
 if(r<=l||b<=t)return null;
 const result=document.createElement('canvas');result.width=r-l;result.height=b-t;
 result.getContext('2d').drawImage(patch,l,t,r-l,b-t,0,0,r-l,b-t);
 result.rulePreview=adjusted.lines;return result;
}

// A single disputed triplet only. Sample the source photo directly, keeping
// the surrounding printed rows and neighbouring handwriting as shape examples.
export function renderTripletDisambiguation(cal,jobs){
 const source=cal.alignment?.originalCanvas,group=[...jobs].sort((a,b)=>a.col-b.col);
 if(!source||group.length!==3)return renderHandwritingBoxes(cal,jobs,{phaseContext:true,width:400,height:200});
 const row=group[0].row,minCol=group[0].col,maxCol=group.at(-1).col;
 const preview=(col,r)=>sourceCellPreview(cal,col,r,{sourceWidth:source.width,sourceHeight:source.height,context:0});
 const target=group.map(j=>preview(j.col,row));
 const surrounding=[];
 for(let r=Math.max(0,row-1);r<=Math.min(cal.ys.length-2,row+1);r++)
  for(let c=Math.max(0,minCol-3);c<=Math.min(cal.xs.length-2,maxCol+3);c++)surrounding.push(preview(c,r));
 if(target.some(p=>!p)||surrounding.some(p=>!p))return renderHandwritingBoxes(cal,jobs,{phaseContext:true,width:400,height:200});
 const bounds=regions=>{
  const a=regions.map(p=>p.bounds),x=Math.min(...a.map(b=>b.x)),y=Math.min(...a.map(b=>b.y));
  return {x,y,width:Math.max(...a.map(b=>b.x+b.width))-x,height:Math.max(...a.map(b=>b.y+b.height))-y};
 };
 const box=bounds(target),context=bounds(surrounding),margin=18,width=1180;
 const layout=(b,maxHeight)=>{const scale=Math.min((width-margin*2)/b.width,maxHeight/b.height);return {scale,w:b.width*scale,h:b.height*scale,x:(width-b.width*scale)/2}};
 const wide=layout(context,450),close=layout(box,270);
 const diagnostic=renderRuleLightenedTriplet(cal,group),diag=diagnostic?layout(diagnostic,260):null;
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=Math.ceil(92+wide.h+close.h+(diag?38+diag.h:0));
 const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle='#111';ctx.font='bold 21px monospace';
 ctx.fillText('SHAPE CONTEXT ONLY – bracketed boxes are the 3 target IDs',margin,25);
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.drawImage(source,context.x,context.y,context.width,context.height,wide.x,40,wide.w,wide.h);
 const x=wide.x+(box.x-context.x)*wide.scale,y=40+(box.y-context.y)*wide.scale,w=box.width*wide.scale,h=box.height*wide.scale;
 // Corner marks stay OUTSIDE the target photograph bounds, so not one
 // claimed numeral stroke is covered. The second crop is fully unmarked.
 ctx.strokeStyle='#c2410c';ctx.lineWidth=4;
 for(const [left,top] of [[true,true],[false,true],[true,false],[false,false]]){
  const a=left?x-7:x+w+7,b=top?y-7:y+h+7,dx=left?1:-1,dy=top?1:-1;
  ctx.beginPath();ctx.moveTo(a+dx*15,b);ctx.lineTo(a,b);ctx.lineTo(a,b+dy*15);ctx.stroke();
 }
 const labelY=40+wide.h+34;
 ctx.fillStyle='#111';ctx.fillText('TARGET ONLY (R / Y / B): '+group.map(j=>j.id).join('  |  '),margin,labelY);
 ctx.drawImage(source,box.x,box.y,box.width,box.height,close.x,labelY+12,close.w,close.h);
 if(diag){const y=labelY+12+close.h+30;ctx.fillText('SAME TARGET, PRINTED VERTICAL RULES LIGHTENED',margin,y);ctx.drawImage(diagnostic,diag.x,y+10,diag.w,diag.h);}
 return canvas;
}

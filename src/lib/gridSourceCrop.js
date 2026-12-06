import {createOcrPixelSampler} from './ocrImageQuality.js';
import {meshCellPoint,validGridMesh} from './erpGridMesh.js';
import {quadProjection,projectGridPoint,validGridQuad} from './erpGridAlignment.js';

// Source canvases and alignment maps are immutable after calibration. Retain
// one pixel buffer per photograph, rather than reading it for every box.
const pixelsBySource=new WeakMap(),contexts=new WeakMap();
function sourceContext(alignment){
 if(!alignment?.originalCanvas||!alignment.mesh)return null;
 if(contexts.has(alignment))return contexts.get(alignment);
 const source=alignment.originalCanvas,mesh=alignment.mesh;
 if(!source.width||!source.height||source.width!==alignment.sourceWidth||source.height!==alignment.sourceHeight||!validGridMesh(mesh)||!validGridQuad(alignment.corners,source.width,source.height))return null;
 let pixels=pixelsBySource.get(source);
 if(!pixels){pixels=source.getContext('2d',{willReadFrequently:true}).getImageData(0,0,source.width,source.height).data;pixelsBySource.set(source,pixels);}
 const value={mesh,projection:quadProjection(alignment.corners),sample:createOcrPixelSampler(pixels,source.width,source.height)};
 contexts.set(alignment,value);return value;
}
function interval(lines,value){
 let lo=0,hi=lines.length-1;
 while(hi-lo>1){const mid=(lo+hi)>>1;if(lines[mid]<=value)lo=mid;else hi=mid;}
 return Math.min(lo,lines.length-2);
}

/** Sample a confirmed crop directly from the camera photograph into its final
 * tile. The intermediate flattened preview is never enlarged. Editable cells
 * may cross old mesh boundaries, including Daily Energy's grouped spare rows. */
export function originalGridTile(cal,{x0,y0,x1,y1},{width,height,padding=10}){
 const context=sourceContext(cal?.alignment);if(!context)return null;
 const {mesh,projection,sample}=context;
 if(cal.w!==mesh.w||cal.h!==mesh.h||![x0,y0,x1,y1].every(Number.isFinite)||x0<0||y0<0||x1>mesh.w||y1>mesh.h||x1<=x0||y1<=y0)return null;
 const cw=x1-x0,ch=y1-y0,scale=Math.min((width-padding*2)/cw,(height-padding*2)/ch);
 const dw=Math.max(1,Math.round(cw*scale)),dh=Math.max(1,Math.round(ch*scale)),dx=Math.round((width-dw)/2),dy=Math.round((height-dh)/2);
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d'),output=ctx.createImageData(width,height);output.data.fill(255);
 const xx=Array.from({length:dw},(_,i)=>{const x=x0+(i+.5)*cw/dw,col=interval(mesh.xs,x);return {col,u:(x-mesh.xs[col])/(mesh.xs[col+1]-mesh.xs[col])};});
 const yy=Array.from({length:dh},(_,i)=>{const y=y0+(i+.5)*ch/dh,row=interval(mesh.ys,y);return {row,v:(y-mesh.ys[row])/(mesh.ys[row+1]-mesh.ys[row])};});
 // Cache all four curve edges once per output coordinate. Rebuilding a Coons
 // patch for every output pixel would make multi-hour scans slow on a phone.
 const patches=new Map();
 for(const row of new Set(yy.map(p=>p.row)))for(const col of new Set(xx.map(p=>p.col))){
  const edgeX=xx.map(p=>p.col===col?[meshCellPoint(mesh,col,row,p.u,0),meshCellPoint(mesh,col,row,p.u,1)]:null);
  const edgeY=yy.map(p=>p.row===row?[meshCellPoint(mesh,col,row,0,p.v),meshCellPoint(mesh,col,row,1,p.v)]:null);
  patches.set(`${row}:${col}`,{edgeX,edgeY,tl:meshCellPoint(mesh,col,row,0,0),tr:meshCellPoint(mesh,col,row,1,0),br:meshCellPoint(mesh,col,row,1,1),bl:meshCellPoint(mesh,col,row,0,1)});
 }
 for(let j=0;j<dh;j++){
  const {row,v}=yy[j];let lastCol=-1,patch;
  for(let i=0;i<dw;i++){
   const {col,u}=xx[i];if(col!==lastCol){patch=patches.get(`${row}:${col}`);lastCol=col;}
   const {tl,tr,br,bl}=patch,[top,bottom]=patch.edgeX[i],[left,right]=patch.edgeY[j];
   const x=(1-v)*top.x+v*bottom.x+(1-u)*left.x+u*right.x-((1-v)*((1-u)*tl.x+u*tr.x)+v*((1-u)*bl.x+u*br.x));
   const y=(1-v)*top.y+v*bottom.y+(1-u)*left.y+u*right.y-((1-v)*((1-u)*tl.y+u*tr.y)+v*((1-u)*bl.y+u*br.y));
   const p=projectGridPoint(projection,x/mesh.w,y/mesh.h);
   sample(p.x-.5,p.y-.5,output.data,((j+dy)*width+i+dx)*4);
  }
 }
 ctx.putImageData(output,0,0);canvas.ocrSampling='original-single-pass-cubic-tile';return canvas;
}

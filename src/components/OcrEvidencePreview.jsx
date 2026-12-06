import React from 'react';
import ZoomableImage from './ZoomableImage.jsx';
import {sourceCellOutline} from '../lib/erpGridReview.js';
import {localGridCellRect} from '../lib/gridCellGeometry.js';
import {SHEET_ROWS} from '../lib/offlineGrid.js';

const fullPhotoCache=new WeakMap();
export function fullPhotoSource(cal){
 const source=cal?.alignment?.originalCanvas;
 if(!source)return cal?.uri||'';
 if(!fullPhotoCache.has(source))fullPhotoCache.set(source,source.toDataURL('image/png'));
 return fullPhotoCache.get(source);
}
// Integer pixel copy: enlarging the viewer never resamples the stored crop.
function nativeCrop(source,rect){
 const x=Math.max(0,Math.floor(rect.x)),y=Math.max(0,Math.floor(rect.y)),w=Math.min(source.width-x,Math.ceil(rect.x+rect.width)-x),h=Math.min(source.height-y,Math.ceil(rect.y+rect.height)-y);
 if(w<1||h<1)throw Error('खाना फोटो से बाहर है।');
 const out=document.createElement('canvas');out.width=w;out.height=h;
 out.getContext('2d').putImageData(source.getContext('2d',{willReadFrequently:true}).getImageData(x,y,w,h),0,0);
 return out.toDataURL('image/png');
}
export default function OcrEvidencePreview({cal,reading,evidence,mode,index}){
 const title=mode==='daily'?`${reading.label||reading.key} · ${reading.field==='prev'?'पिछली':'वर्तमान'}`:`${reading.hour}:00 · ${reading.label||reading.key} · बॉक्स ${index+1}`;
 const original=()=>{
  if(!cal||evidence.correctionContext)return evidence.photo;
  try{
   const col=mode==='daily'?(reading.field==='prev'?0:1):evidence.col,row=mode==='daily'?Number(reading.hour)-1:SHEET_ROWS.indexOf(Number(reading.hour));
   const outline=sourceCellOutline(cal,col,row),raw=cal.alignment?.originalCanvas;
   if(raw&&outline)return nativeCrop(raw,outline.rect);
   const r=localGridCellRect(cal,col,row);return nativeCrop(cal.canvas.el,{x:r.x0,y:r.y0,width:r.x1-r.x0,height:r.y1-r.y0});
  }catch{return evidence.photo}
 };
 return <div className="w-[110px] max-w-full"><ZoomableImage src={evidence.photo} alt={title} zoomSrc={original} contextSrc={cal?()=>fullPhotoSource(cal):null} className="max-h-[70px]"/></div>;
}

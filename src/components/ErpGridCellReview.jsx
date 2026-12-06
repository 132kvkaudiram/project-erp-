import React,{useEffect,useMemo,useRef} from 'react';
import {sourceCellOutline} from '../lib/erpGridReview.js';
import {localGridCellRect} from '../lib/gridCellGeometry.js';
import ZoomableImage from './ZoomableImage.jsx';
import {fullPhotoSource} from './OcrEvidencePreview.jsx';

// Copy integer source pixels without scaling, sharpening or recompressing JPEG.
// The outline stays in SVG, never in the image sent to OCR.
function exactCrop(source,rect){
 const x=Math.max(0,Math.floor(rect.x)),y=Math.max(0,Math.floor(rect.y));
 const w=Math.min(source.width-x,Math.ceil(rect.x+rect.width)-x),h=Math.min(source.height-y,Math.ceil(rect.y+rect.height)-y);
 if(w<1||h<1)throw Error('बॉक्स फोटो से बाहर है।');
 const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;
 canvas.getContext('2d').putImageData(source.getContext('2d',{willReadFrequently:true}).getImageData(x,y,w,h),0,0);
 return {uri:canvas.toDataURL('image/png'),x,y,w,h};
}
export default function ErpGridCellReview({cal,cell,title,onClose,paired=false}){
 const close=useRef(null);
 useEffect(()=>{const previous=document.activeElement;close.current?.focus();const key=e=>{if(document.querySelector('[data-image-zoom-viewer]'))return;if(e.key==='Escape'){e.stopPropagation();onClose()}if(e.key==='Tab'){const buttons=[...document.querySelectorAll('[data-grid-cell-review] button')],first=buttons[0],last=buttons.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}}};document.addEventListener('keydown',key);return()=>{document.removeEventListener('keydown',key);previous?.focus?.()}},[onClose]);
 const preview=useMemo(()=>{try{
  return {items:(paired?[0,1]:[cell.col]).map(col=>{
   const raw=cal.alignment?.originalCanvas,outline=sourceCellOutline(cal,col,cell.row);
   const bounds=localGridCellRect(cal,col,cell.row);
   const rect=outline?.rectifiedRect||{x:bounds.x0,y:bounds.y0,width:bounds.x1-bounds.x0,height:bounds.y1-bounds.y0};
   return {col,flat:exactCrop(cal.canvas.el,rect),raw:raw&&outline?exactCrop(raw,outline.rect):null,outline};
  })};
 }catch(e){return {error:e.message}}},[cal,cell.col,cell.row,paired]);
 return <div data-grid-cell-review role="dialog" aria-modal="true" aria-label="बॉक्स के मूल अंक जाँचें" className="fixed inset-0 z-[90] bg-slate-950 text-white flex flex-col" style={{height:'100dvh'}}>
  <header className="flex justify-between items-center gap-2 p-3 border-b border-slate-700"><div><b>{title}</b><p className="text-xs text-slate-300">अंक और दशमलव पूरे बॉक्स में हैं, यह मिलाएँ।</p></div><button ref={close} onClick={onClose} className="rounded bg-slate-700 px-3 py-3 shrink-0">✕ वापस</button></header>
  <div className="flex-1 min-h-0 overflow-auto p-3 space-y-4">
   {preview.error?<p role="alert">{preview.error}</p>:<>
    {paired&&<p data-grid-paired-review className="text-sm text-teal-200">पिछली और वर्तमान साथ मिलाएँ • अन्तर ऐप निकालेगा</p>}
    <p className="text-sm">मूल फोटो • हरी रेखा पहचाने गए बॉक्स की सीमा है</p>
    <div className={paired?'grid grid-cols-2 gap-2':''}>{preview.items.map(item=><figure key={item.col}>{paired&&<figcaption className="text-sm text-center mb-2">{item.col===0?'पिछली (Previous)':'वर्तमान (Present)'}</figcaption>}{item.raw?<ZoomableImage src={item.raw.uri} alt={`${title} · ${paired?(item.col===0?'पिछली':'वर्तमान'):'मूल बॉक्स'}`} contextSrc={()=>fullPhotoSource(cal)}><svg data-grid-cell-original viewBox={`0 0 ${item.raw.w} ${item.raw.h}`} className="w-full bg-white rounded" style={{height:paired?'min(22vh, 180px)':'min(30vh, 260px)'}}><image href={item.raw.uri} width={item.raw.w} height={item.raw.h}/><polygon points={item.outline.points.map(p=>`${p.x-item.raw.x},${p.y-item.raw.y}`).join(' ')} fill="none" stroke="#059669" strokeWidth="1.5" vectorEffect="non-scaling-stroke" opacity=".7"/></svg></ZoomableImage>:<p className="text-xs text-amber-200">इस पुरानी alignment में मूल फोटो नहीं है। मूल अंक मिलाने के लिए फोटो फिर चुनें।</p>}</figure>)}</div>
    <p className="text-sm">सीधा किया हुआ पूरा बॉक्स</p>
    <div className={paired?'grid grid-cols-2 gap-2':''}>{preview.items.map(item=><figure key={item.col}>{paired&&<figcaption className="text-sm text-center mb-2">{item.col===0?'पिछली (Previous)':'वर्तमान (Present)'}</figcaption>}<ZoomableImage src={item.flat.uri} alt={`${title} · सीधा किया हुआ पूरा reading बॉक्स`} contextSrc={()=>fullPhotoSource(cal)}><img data-grid-cell-flat alt="सीधा किया हुआ पूरा reading बॉक्स" src={item.flat.uri} className="w-full rounded bg-white object-contain" style={{height:paired?'min(22vh, 180px)':'min(30vh, 260px)'}}/></ZoomableImage></figure>)}</div>
    <p className="text-xs text-slate-300">किसी बॉक्स पर टैप करके बड़ा करें; पूरी मूल फोटो में पास का सुधार या तीर भी देखें। दोनों में अंक वैसे ही दिखने चाहिए। कटा अंक मिले तो वापस जाकर सीमा ठीक करें। मूल फोटो पहले से धुंधली हो तो करीब से नई फोटो लें।</p>
   </>}
  </div>
 </div>;
}

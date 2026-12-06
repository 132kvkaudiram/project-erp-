import {estimateRuleSkew} from './gridDeskew.js';
import {toGray,binarise} from './erpStripScan.js';
import {highQualityDrawing} from './ocrImageQuality.js';

// A logsheet photographed at an angle is turned level before cloud OCR, so
// each written line stays on one printed row for the model. Pixels are only
// rotated, never retouched; a weak or out-of-range estimate leaves the photo
// exactly as taken. Measured on the sample sheets: ±0.1° at 4–10° tilt.
export const PHOTO_DESKEW_LIMITS={minDeg:1,maxDeg:15,minConfidence:1.2};
export function planPhotoDeskew(gray,w,h,threshold=binarise,limits=PHOTO_DESKEW_LIMITS){
 const skew=estimateRuleSkew(threshold(gray,w,h),w,h,{maxDeg:limits.maxDeg+1});
 const size=Math.abs(skew.deg);
 return {...skew,apply:size>=limits.minDeg&&size<=limits.maxDeg&&skew.confidence>=limits.minConfidence};
}

// Returns {dataUri,rotated,deg}. Any decode/canvas failure returns the input.
export async function deskewPhotoDataUri(uri,{maxPx=4096,quality=.95}={}){
 try{
  const img=new Image();img.src=uri;await img.decode();
  const w=img.naturalWidth,h=img.naturalHeight;if(!w||!h)return {dataUri:uri,rotated:false,deg:0};
  const ps=Math.min(1,1200/Math.max(w,h)),pw=Math.max(1,Math.round(w*ps)),ph=Math.max(1,Math.round(h*ps));
  const probe=document.createElement('canvas');probe.width=pw;probe.height=ph;
  const pctx=probe.getContext('2d',{willReadFrequently:true});pctx.drawImage(img,0,0,pw,ph);
  const plan=planPhotoDeskew(toGray(pctx.getImageData(0,0,pw,ph).data,pw,ph),pw,ph);
  if(!plan.apply)return {dataUri:uri,rotated:false,deg:plan.deg};
  const s=Math.min(1,maxPx/Math.max(w,h)),W=Math.round(w*s),H=Math.round(h*s),a=plan.deg*Math.PI/180;
  const ow=Math.ceil(W*Math.abs(Math.cos(a))+H*Math.abs(Math.sin(a))),oh=Math.ceil(W*Math.abs(Math.sin(a))+H*Math.abs(Math.cos(a)));
  const canvas=document.createElement('canvas');canvas.width=ow;canvas.height=oh;
  const ctx=highQualityDrawing(canvas.getContext('2d'));ctx.fillStyle='white';ctx.fillRect(0,0,ow,oh);
  // Rules slope down by +deg; turning the canvas by -deg levels them.
  ctx.translate(ow/2,oh/2);ctx.rotate(-a);ctx.drawImage(img,-W/2,-H/2,W,H);
  return {dataUri:canvas.toDataURL('image/jpeg',quality),rotated:true,deg:plan.deg};
 }catch(e){
  console.warn('[ocr] deskew skipped:',e?.message||e);
  return {dataUri:uri,rotated:false,deg:0};
 }
}

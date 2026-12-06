import {offlineRecognize} from './alternativeOcr.js';

// Printed labels locate columns; their handwritten values are never accepted here.
const normalize=text=>String(text||'').normalize('NFKC').toLowerCase().replace(/[\s:()._-]+/g,'');
const labelKind=text=>/^(पिछली|पिछला|पूर्व|previous|prev)$/.test(text)?'previous':/^(वर्तमान|present|current)$/.test(text)?'present':/^(अन्तर|अंतर|difference|diff)$/.test(text)?'difference':null;
export function findDailyHeaderHints(elements,width,height){
 if(!Array.isArray(elements)||!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return [];
 const labels=elements.flatMap(e=>{
  const kind=labelKind(normalize(e.text));
  if(!kind||![e.x,e.y,e.w,e.h].every(Number.isFinite)||e.w<=0||e.h<=0||e.x<0||e.y<0||e.x+e.w>width||e.y+e.h>height||(Number.isFinite(e.confidence)&&e.confidence<.55))return [];
  return [{kind,x:e.x/width,y:e.y/height,w:e.w/width,h:e.h/height}];
 });
 const aligned=(a,b)=>Math.abs(a.y+a.h/2-b.y-b.h/2)<=Math.max(a.h,b.h)*1.2;
 const result=[];
 for(const previous of labels.filter(e=>e.kind==='previous'))for(const present of labels.filter(e=>e.kind==='present')){
  const signedDistance=present.x+present.w/2-previous.x-previous.w/2,distance=Math.abs(signedDistance);
  // Preserve readable reversed labels as contradictory hints. Dropping them
  // would let the geometric template silently assign the wrong semantics.
  if(!aligned(previous,present)||distance<Math.max(previous.w,present.w)*.65||distance>.65)continue;
  const box=({x,y,w,h})=>({x,y,w,h});
  const difference=labels.find(e=>e.kind==='difference'&&e.x>present.x+present.w*.8&&e.x-present.x<distance*3&&aligned(e,present));
  const hint={previous:box(previous),present:box(present),...(difference?{difference:box(difference)}:{})};
  // Latin and Devanagari recognizers may return the same printed element.
  if(!result.some(r=>Math.abs(r.previous.x-previous.x)<.003&&Math.abs(r.previous.y-previous.y)<.003&&Math.abs(r.present.x-present.x)<.003))result.push(hint);
 }
 return result;
}

export function rotateDailyHeaderHints(hints,turns){
 const turn=((turns%4)+4)%4;
 const box=b=>turn===1?{x:b.y,y:1-b.x-b.w,w:b.h,h:b.w}:turn===2?{x:1-b.x-b.w,y:1-b.y-b.h,w:b.w,h:b.h}:turn===3?{x:1-b.y-b.h,y:b.x,w:b.h,h:b.w}:{...b};
 return hints.map(h=>Object.fromEntries(Object.entries(h).map(([key,value])=>[key,box(value)])));
}

export async function readDailyHeaderHints(source,{signal,timeoutMs=8000}={}){
 if(signal?.aborted||!globalThis.window?.Capacitor?.isNativePlatform?.())return [];
 const k=Math.min(1,3000/Math.max(source.width,source.height)),canvas=document.createElement('canvas');
 canvas.width=Math.max(1,Math.round(source.width*k));canvas.height=Math.max(1,Math.round(source.height*k));
 canvas.getContext('2d').drawImage(source,0,0,canvas.width,canvas.height);
 let timer,abort;
 try{
  const stopped=new Promise(resolve=>{timer=setTimeout(()=>resolve(null),timeoutMs);abort=()=>resolve(null);signal?.addEventListener('abort',abort,{once:true})});
  const result=await Promise.race([offlineRecognize(canvas.toDataURL('image/jpeg',.97).split(',')[1]).catch(()=>null),stopped]);
  if(!result||signal?.aborted)return [];
  return findDailyHeaderHints(result.elements,result.width,result.height);
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);canvas.width=canvas.height=1;}
}

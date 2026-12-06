import React,{useCallback,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {touchDistance,touchMidpoint} from '../lib/zoomMath.js';

const IDENTITY={scale:1,x:0,y:0},limit=(n,a,b)=>Math.max(a,Math.min(b,n));
// Local viewing only: lazily open native crops/full photos, never call OCR.
export default function ZoomableImage({src,alt,className,hint,zoomSrc,contextSrc,children,thumbnailStyle}){
 const [open,setOpen]=useState(false),[view,setView]=useState(IDENTITY),[image,setImage]=useState(''),[context,setContext]=useState(false),[loading,setLoading]=useState(false),[error,setError]=useState('');
 const viewport=useRef(null),picture=useRef(null),closeButton=useRef(null),trigger=useRef(null),gesture=useRef(null),current=useRef(view),lastTap=useRef(0),generation=useRef(0),mouseCleanup=useRef(null);current.current=view;
 const close=useCallback(()=>setOpen(false),[]);
 const reset=()=>{gesture.current=null;lastTap.current=0;setView(IDENTITY)};
 const show=async(useContext=false)=>{
  setOpen(true);setContext(useContext);setLoading(true);setError('');setView(IDENTITY);lastTap.current=0;
  const request=++generation.current;
  await new Promise(resolve=>window.requestAnimationFrame(resolve));
  try{const source=useContext?contextSrc:(zoomSrc||src),uri=typeof source==='function'?await source():source;if(!uri)throw Error('फोटो उपलब्ध नहीं है।');if(request===generation.current)setImage(uri)}
  catch(e){if(request===generation.current){setError(e.message||'फोटो नहीं खुली।');setImage(src||'')}}
  finally{if(request===generation.current)setLoading(false)}
 };
 const bounded=useCallback(next=>{
  const s=limit(Number(next.scale)||1,1,8),vp=viewport.current,img=picture.current;
  if(!vp||!img||s===1)return {...IDENTITY,scale:s};
  // Use fitted image pixels, not the entire letterboxed <img> element.
  const fit=Math.min(vp.clientWidth/(img.naturalWidth||1),vp.clientHeight/(img.naturalHeight||1)),w=img.naturalWidth*fit,h=img.naturalHeight*fit;
  const xMax=Math.max(0,(w*s-vp.clientWidth)/2),yMax=Math.max(0,(h*s-vp.clientHeight)/2);
  return {scale:s,x:limit(next.x,-xMax,xMax),y:limit(next.y,-yMax,yMax)};
 },[]);
 const relative=(x,y)=>{const r=viewport.current?.getBoundingClientRect();return {x:x-(r?r.left+r.width/2:window.innerWidth/2),y:y-(r?r.top+r.height/2:window.innerHeight/2)}};
 const zoomAt=useCallback((factor,x,y)=>{
  const r=viewport.current?.getBoundingClientRect();if(!r)return;
  const p=current.current,f={x:(x??(r.left+r.width/2))-(r.left+r.width/2),y:(y??(r.top+r.height/2))-(r.top+r.height/2)},s=limit(p.scale*factor,1,8),k=s/p.scale;
  setView(bounded({scale:s,x:f.x-(f.x-p.x)*k,y:f.y-(f.y-p.y)*k}));
 },[bounded]);
 const startTouch=e=>{
  const p=current.current;lastTap.current=e.touches.length>1?0:lastTap.current;
  if(e.touches.length>=2){const [a,b]=e.touches,m=touchMidpoint(a,b);gesture.current={mode:'pinch',distance:touchDistance(a,b)||1,view:p,mid:relative(m.x,m.y)}}
  else{const t=e.touches[0];gesture.current={mode:'pan',x:t.clientX,y:t.clientY,view:p,moved:false}}
 };
 const moveTouch=e=>{
  const g=gesture.current;if(!g)return;
  if(g.mode==='pinch'&&e.touches.length>=2){const [a,b]=e.touches,m=touchMidpoint(a,b),f=relative(m.x,m.y),s=limit(g.view.scale*touchDistance(a,b)/g.distance,1,8),k=s/g.view.scale;setView(bounded({scale:s,x:f.x-(g.mid.x-g.view.x)*k,y:f.y-(g.mid.y-g.view.y)*k}))}
  else if(g.mode==='pan'&&e.touches.length===1){const t=e.touches[0],dx=t.clientX-g.x,dy=t.clientY-g.y;if(Math.abs(dx)>4||Math.abs(dy)>4)g.moved=true;setView(bounded({scale:g.view.scale,x:g.view.x+dx,y:g.view.y+dy}))}
 };
 const endTouch=e=>{
  const g=gesture.current;
  if(e.touches.length){startTouch(e);if(gesture.current)gesture.current.moved=true;return}
  gesture.current=null;
  if(g?.mode==='pan'&&!g.moved){const now=Date.now();if(now-lastTap.current<300){lastTap.current=0;if(current.current.scale>1)setView(IDENTITY);else{const t=e.changedTouches[0];zoomAt(2.5,t?.clientX,t?.clientY)}}else lastTap.current=now}
 };
 const startMouse=e=>{
  if(e.button!==0||current.current.scale===1)return;e.preventDefault();const p=current.current,x=e.clientX,y=e.clientY;mouseCleanup.current?.();
  const move=ev=>setView(bounded({scale:p.scale,x:p.x+ev.clientX-x,y:p.y+ev.clientY-y}));
  const stop=()=>{window.removeEventListener('mousemove',move);window.removeEventListener('mouseup',stop);mouseCleanup.current=null};
  mouseCleanup.current=stop;window.addEventListener('mousemove',move);window.addEventListener('mouseup',stop);
 };
 useEffect(()=>{
  if(!open)return;
  const previous=document.activeElement;closeButton.current?.focus();
  const key=e=>{
   if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close()}
   if(e.key==='Tab'){
    const buttons=[...document.querySelectorAll('[data-image-zoom-viewer] button:not(:disabled)')],first=buttons[0],last=buttons.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
   }
  };
  document.addEventListener('keydown',key,true);
  // Consume Android Back only while the viewer is open.
  let disposed=false,backHandle;
  if(window.Capacitor?.isNativePlatform?.())import('@capacitor/app').then(({App})=>App.addListener('backButton',close)).then(handle=>{if(disposed)handle.remove();else backHandle=handle}).catch(()=>{});
  return()=>{disposed=true;generation.current++;backHandle?.remove();mouseCleanup.current?.();document.removeEventListener('keydown',key,true);(previous?.isConnected?previous:trigger.current)?.focus?.({preventScroll:true})};
 },[open,close]);
 useEffect(()=>{
  const el=viewport.current;if(!open||!el)return;
  const wheel=e=>{e.preventDefault();zoomAt(e.deltaY<0?1.18:1/1.18,e.clientX,e.clientY)};
  el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel);
 },[open,zoomAt]);
 useEffect(()=>{if(!open)return;const resize=()=>setView(bounded(current.current));window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize)},[open,bounded]);
 const button='min-w-11 min-h-11 rounded-lg bg-slate-700 px-3 text-white text-lg font-semibold';
 return <>
  <button ref={trigger} data-zoom-thumbnail type="button" onClick={()=>show(false)} className="relative block w-full group" title="बॉक्स बड़ा देखें — pinch, + और − से जाँचें" aria-label={(alt||'फोटो')+' — बड़ा देखें'}>
   {children||<img src={src} alt={alt||'फोटो'} className={'w-full '+(className||'max-h-48')+' object-contain rounded border border-slate-200 bg-slate-50'} style={thumbnailStyle} draggable={false}/>}
  </button>
  {hint&&<p className="text-[10px] text-slate-500 mt-1">{hint}</p>}
  {open&&createPortal(<div data-image-zoom-viewer role="dialog" aria-modal="true" aria-label={(alt||'फोटो')+' बड़ा देखें'} className="fixed inset-0 z-[200] bg-slate-950 text-white flex flex-col no-print" style={{height:'100dvh',overscrollBehavior:'none'}}>
   <header className="flex items-center gap-2 justify-between p-2 shrink-0 border-b border-slate-700">
    <div className="min-w-0"><p className="font-semibold text-sm break-words">{alt||'फोटो'}</p><p className="text-xs text-slate-300">{context?'पूरी मूल फोटो':'चुना बॉक्स'} · {view.scale.toFixed(1)}×</p></div>
    <button ref={closeButton} type="button" aria-label="Close zoom viewer" className={button+' shrink-0'} onClick={close}>✕ वापस</button>
   </header>
   <div ref={viewport} data-zoom-stage className="flex-1 min-h-0 overflow-hidden flex items-center justify-center relative" style={{touchAction:'none'}} onTouchStart={startTouch} onTouchMove={moveTouch} onTouchEnd={endTouch} onTouchCancel={()=>{gesture.current=null}} onMouseDown={startMouse}>
    {!loading&&image&&<img ref={picture} data-zoom-image src={image} alt={alt||'फोटो'} draggable={false} className="block max-w-full max-h-full object-contain select-none" onLoad={()=>setView(bounded(current.current))} style={{width:'100%',height:'100%',objectFit:'contain',transform:'translate('+view.x+'px, '+view.y+'px) scale('+view.scale+')',transformOrigin:'center'}}/>}
    {loading&&<p role="status">मूल आकार में खोल रहे हैं…</p>}{error&&<p role="alert" className="absolute bottom-2 bg-slate-900 p-2 text-amber-200">{error}</p>}
   </div>
   <footer className="shrink-0 p-2 space-y-2 border-t border-slate-700 bg-slate-950" style={{paddingBottom:'max(.5rem, env(safe-area-inset-bottom))'}}>
    <div className="flex justify-center items-center gap-2"><button type="button" aria-label="Zoom out" className={button} disabled={loading} onClick={()=>zoomAt(1/1.4)}>−</button><button type="button" aria-label="Zoom in" className={button} disabled={loading} onClick={()=>zoomAt(1.4)}>+</button><button type="button" aria-label="Reset zoom" className={button} onClick={reset}>↺</button>{contextSrc&&<button type="button" data-zoom-context className={button+' text-xs'} disabled={loading} onClick={()=>show(!context)}>{context?'चुना बॉक्स':'पूरी मूल फोटो'}</button>}</div>
    <p className="text-center text-xs text-slate-300">दो उँगलियों से zoom · खींचकर देखें · double-tap से zoom/reset</p>
    <p className="text-center text-[10px] text-slate-400">सिर्फ फोटो बड़ी होती है; नया OCR/API कॉल नहीं होता। धुंधले मूल अंक zoom से वापस नहीं आते।</p>
   </footer>
  </div>,document.body)}
 </>;
}


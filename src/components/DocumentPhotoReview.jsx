import React, { useEffect, useRef, useState } from 'react';
import { cropDocument, fullPage } from '../lib/documentPhoto.js';
import { validGridQuad } from '../lib/erpGridAlignment.js';

export default function DocumentPhotoReview({ shot, image, detected, warnings, onKeep, onRetake }) {
  const [quad, setQuad] = useState(detected || fullPage);
  const [useCrop, setUseCrop] = useState(Boolean(detected));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const svg = useRef(null), drag = useRef(null), work = useRef(null);
  useEffect(()=>()=>work.current?.abort(),[]);
  const width = image?.naturalWidth || shot.width, height = image?.naturalHeight || shot.height;
  const points = quad.map(p=>({x:p.x*width,y:p.y*height}));
  function move(event) {
    if (drag.current?.pointer !== event.pointerId) return;
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return;
    const cursor = new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
    const point = {x:Math.max(0,Math.min(1,cursor.x/width)),y:Math.max(0,Math.min(1,cursor.y/height))};
    const next = quad.map((p,i)=>i===drag.current.index?point:p);
    if (!validGridQuad(next.map(p=>({x:p.x*width,y:p.y*height})),width,height)) return;
    setQuad(next); setUseCrop(true); setError('');
  }
  async function keep() {
    if (work.current) return;
    if (!image || !useCrop) { onKeep(shot); return; }
    const controller = new AbortController();
    work.current = controller; setBusy(true); setError('');
    try {
      const crop = await cropDocument(image,quad,controller.signal);
      if (!controller.signal.aborted) onKeep({...shot,...crop,capturedWidth:shot.capturedWidth||shot.width,capturedHeight:shot.capturedHeight||shot.height,paperCrop:true});
    } catch {
      if (!controller.signal.aborted) setError('क्रॉप तैयार नहीं हुआ। फिर प्रयास करें या मूल फोटो चुनें।');
    } finally {
      work.current=null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  const shape=points.map(p=>p.x+','+p.y).join(' ');
  return <div data-hd-review role="dialog" aria-label="कागज़ के किनारे" className="absolute inset-0 z-10 bg-slate-950 flex flex-col gap-2 text-white p-3">
    <div className="text-center font-bold">कागज़ के किनारे</div>
    <div className="min-h-0 flex-1 relative">
      <img src={shot.dataUri} alt="ली गई लॉगशीट" className="absolute inset-0 w-full h-full object-contain"/>
      {image && !busy && <svg ref={svg} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet"
        className="absolute inset-0 w-full h-full touch-none overflow-visible" onPointerMove={move}
        onLostPointerCapture={()=>{drag.current=null;}}>
        {useCrop && <path fill="rgba(0,0,0,.55)" fillRule="evenodd" d={`M0 0H${width}V${height}H0Z M${shape.replaceAll(' ',' L')} Z`}/>}
        <polygon points={shape} stroke={useCrop?'#facc15':'#cbd5e1'} strokeWidth="2" fill="none" vectorEffect="non-scaling-stroke"/>
        {points.map((p,i)=><circle key={i} cx={p.x} cy={p.y} r={Math.min(width,height)*.013} fill="#facc15"
          stroke="transparent" strokeWidth="36" vectorEffect="non-scaling-stroke" pointerEvents="all"
          onPointerDown={e=>{drag.current={pointer:e.pointerId,index:i};svg.current.setPointerCapture(e.pointerId);}}/>)}
      </svg>}
    </div>
    <div role="status" className="text-center text-sm">{error || (busy?'शीट सीधी कर रहे हैं…':useCrop?'पीली सीमा तक फोटो रहेगी। कोना खिसकाकर बदलें।':'पूरी फोटो चुनी है। क्रॉप के लिए कोने खिसकाएँ।')}</div>
    {warnings.map(message=><p key={message} className="text-amber-300 text-xs text-center">{message}</p>)}
    <div className="flex gap-2 justify-center flex-wrap pb-3">
      <button data-hd-retake disabled={busy} className="px-3 py-3 rounded bg-white/15" onClick={onRetake}>दोबारा लें</button>
      {image && (useCrop || detected) && <button disabled={busy} className="px-3 py-3 rounded bg-white/15" onClick={()=>{setUseCrop(!useCrop);if(useCrop)setQuad(fullPage);else setQuad(detected);setError('');}}>{useCrop?'मूल फोटो':'ऑटो किनारे'}</button>}
      <button data-hd-keep disabled={busy} className="px-4 py-3 rounded bg-emerald-700 font-bold" onClick={keep}>फोटो इस्तेमाल करें</button>
    </div>
  </div>;
}

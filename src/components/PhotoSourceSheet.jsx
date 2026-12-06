import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { listRecentPhotos, loadRecentPhoto } from '../lib/recentPhotos.js';

export default function PhotoSourceSheet({ open, onSelect, onPhoto, onClose, hint = 'साफ फोटो चुनें, फिर ग्रिड मिलाएँ।' }) {
  const titleId = useId(), panel = useRef(null);
  const [photos,setPhotos]=useState([]),[access,setAccess]=useState('loading'),[loading,setLoading]=useState(false),[error,setError]=useState(''),[hasMore,setHasMore]=useState(false),[offset,setOffset]=useState(0);
  const generation=useRef(0);
  const refresh=async(requestPermission=false,more=false)=>{
    const id=generation.current;setLoading(true);setError('');
    try{const result=await listRecentPhotos({requestPermission,offset:more?offset:0});if(id!==generation.current)return;setAccess(result.access);setPhotos(previous=>more?[...previous,...result.photos]:result.photos);setHasMore(result.hasMore);setOffset(result.nextOffset||0)}
    catch(e){if(id===generation.current)setError(e.message)}finally{if(id===generation.current)setLoading(false)}
  };
  useEffect(()=>{
    generation.current++;if(!open)return;
    refresh();const foreground=()=>{if(document.visibilityState==='visible')refresh()};
    document.addEventListener('visibilitychange',foreground);
    return()=>{generation.current++;document.removeEventListener('visibilitychange',foreground)};
  },[open]);
  const pick=async photo=>{const id=generation.current;setLoading(true);setError('');try{const uri=await loadRecentPhoto(photo.id);if(id!==generation.current)return;onClose();onPhoto?.(uri)}catch(e){if(id===generation.current)setError(e.message)}finally{if(id===generation.current)setLoading(false)}};
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement;
    panel.current?.querySelector('button')?.focus();
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); }
      if (e.key === 'Tab') {
        const buttons = [...(panel.current?.querySelectorAll('button') || [])];
        const index = buttons.indexOf(document.activeElement);
        e.preventDefault(); buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); previous?.focus?.({ preventScroll: true }); };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(<div className="fixed inset-0 z-[80] bg-slate-950/60 flex items-end sm:items-center justify-center p-3 no-print" onClick={onClose}>
    <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} data-photo-source-sheet className="w-full max-w-md rounded-3xl bg-white p-4 shadow-2xl max-h-[92vh] overflow-auto" onClick={e => e.stopPropagation()}>
      <h2 id={titleId} className="text-xl font-bold text-slate-900">फोटो कहाँ से लें?</h2>
      <p className="text-sm text-slate-600 mt-1 mb-4">{hint}</p>
      <button type="button" data-photo-source="camera" disabled={loading} onClick={() => onSelect('camera')} className="w-full min-h-[88px] flex items-center gap-4 rounded-2xl border-2 border-teal-200 bg-teal-50 p-4 text-left active:bg-teal-100 focus-visible:ring-4 focus-visible:ring-teal-300 disabled:opacity-50">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-700 text-white"><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M8 5 9.5 3h5L16 5h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/></svg></span>
        <span><span className="block text-lg font-bold text-teal-950">नया फोटो खींचें</span><span className="block text-sm text-teal-800 mt-1">कैमरा खोलें और फोटो लें</span></span>
      </button>
      <div className="flex justify-between items-center mt-4 mb-2 gap-2"><h3 className="font-bold text-slate-800">हाल की फोटो</h3><button type="button" data-photo-source="gallery" className="min-h-[44px] px-3 rounded-xl bg-indigo-50 font-semibold text-indigo-800" disabled={loading} onClick={()=>onSelect('gallery')}>🖼 सभी फोटो</button></div>
      {access==='denied'&&<div className="rounded-xl bg-slate-50 p-3 text-sm text-slate-700"><p>यहाँ फोन की हाल की फोटो दिखाने के लिए फोटो-अनुमति दें।</p><button type="button" className="btn-primary min-h-[48px] w-full mt-2" onClick={()=>refresh(true)} disabled={loading}>हाल की फोटो दिखाएँ</button></div>}
      {access==='limited'&&<div className="text-sm text-slate-600 mb-2">केवल अनुमति वाली फोटो दिख रही हैं। <button type="button" className="text-indigo-800 underline min-h-[44px]" disabled={loading} onClick={()=>refresh(true)}>और फोटो की अनुमति दें</button></div>}
      <div className="grid grid-cols-3 gap-2" data-recent-photos>{photos.map(photo=><button type="button" key={photo.id} data-recent-photo-id={photo.id} aria-label={`फोटो चुनें: ${photo.name}`} disabled={loading} onClick={()=>pick(photo)} className="relative aspect-square overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus-visible:ring-4 focus-visible:ring-teal-500 disabled:opacity-50"><img src={photo.thumbnail} alt="" className="h-full w-full object-cover"/><span className="absolute bottom-0 inset-x-0 bg-black/60 px-1 py-1 text-xs text-white truncate">{photo.name}</span></button>)}</div>
      {loading&&<p role="status" className="text-sm py-2 text-teal-800">फोटो खुल रही हैं…</p>}
      {error&&<p role="alert" className="text-sm py-2 text-red-800">{error}</p>}
      {!loading&&!photos.length&&['full','limited'].includes(access)&&<p className="text-sm text-slate-600 py-2">अभी उपलब्ध फोटो नहीं मिली। कैमरा या “सभी फोटो” चुनें।</p>}
      {hasMore&&<button type="button" className="btn-ghost min-h-[44px] w-full mt-2" disabled={loading} onClick={()=>refresh(false,true)}>और हाल की फोटो</button>}
      <button type="button" onClick={onClose} className="w-full min-h-[48px] mt-3 rounded-xl text-base font-semibold text-slate-600 hover:bg-slate-100">रद्द करें</button>
    </div>
  </div>, document.body);
}

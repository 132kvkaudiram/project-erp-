import React, {useEffect, useRef, useState} from 'react';

/** One export entry; formats appear only after the user opens it. */
export default function ExportMenu({formats=['pdf','jpg'], onExport, disabled=false}) {
  const [open,setOpen]=useState(false), root=useRef(null), trigger=useRef(null);
  useEffect(()=>{
    if(!open)return;
    const outside=e=>{if(!root.current?.contains(e.target))setOpen(false)};
    const key=e=>{if(e.key==='Escape'){setOpen(false);trigger.current?.focus()}};
    document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
    return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key)};
  },[open]);
  return <div ref={root} className="relative" data-export-menu>
    <button ref={trigger} type="button" data-export-toggle className="btn-ghost min-h-[44px]" disabled={disabled} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>↗ एक्सपोर्ट</button>
    {open&&<div className="absolute bottom-full left-0 mb-2 z-20 min-w-[210px] rounded-xl border border-slate-200 bg-white p-2 shadow-xl" role="group" aria-label="एक्सपोर्ट का फॉर्मेट">
      {formats.map(format=><button key={format} type="button" data-export-format={format} disabled={disabled} className="block w-full min-h-[48px] text-left px-3 rounded-lg hover:bg-teal-50 font-semibold" onClick={()=>{setOpen(false);onExport(format)}}>{format==='pdf'?'📄 PDF':format==='jpg'?'🖼 फोटो (JPG)':'📄 .txt (TAB Delimited)'}</button>)}
    </div>}
  </div>;
}

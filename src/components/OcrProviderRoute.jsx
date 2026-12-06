import React,{useEffect,useState} from 'react';
import {cloudVision} from '../lib/cloudVision.js';
import {OCR_LABELS,providerFallbackOrder} from '../lib/ocrProviderPolicy.js';

// Passive status only: opening this disclosure never spends an OCR request.
export default function OcrProviderRoute({selected}){
 const [waiting,setWaiting]=useState(()=>cloudVision.status());
 useEffect(()=>{const refresh=()=>setWaiting(cloudVision.status());window.addEventListener('kauriram-ocr-quota-changed',refresh);const timer=setInterval(refresh,15000);return()=>{clearInterval(timer);window.removeEventListener('kauriram-ocr-quota-changed',refresh)}},[]);
 return <details className="mt-2 text-xs" data-ocr-provider-route><summary className="cursor-pointer">रीडर का क्रम और स्थिति</summary>
  <p className="my-2">{providerFallbackOrder(selected).map(p=>OCR_LABELS[p]).join(' → ')}</p>
  <p>चुना reader पहले। उसके रुकने पर उसी हिस्से को अगला reader पढ़ेगा। 14 सेकंड तक जवाब न आने पर एक backup शुरू हो सकता है। सीमा के कारण रुके readers छोड़ दिए जाते हैं।</p>
  {waiting.map(s=><p key={s.provider} className="mt-1 text-amber-800">{OCR_LABELS[s.provider]}: {s.kind==='quota'?'quota / rate limit':s.kind==='auth'?'key / account अनुमति':s.kind==='model'?'model अनुपलब्ध':s.cause==='timeout'?'जवाब की समय-सीमा पूरी':'server व्यस्त'} · अगली जाँच {new Date(s.until).toLocaleTimeString('hi-IN')}</p>)}
  <p className="mt-1 text-slate-500">यह कॉल का क्रम है, live balance या सफल reading की गारंटी नहीं। पिछली scan में इस्तेमाल हुए models उसके परिणाम में दिखते हैं।</p>
 </details>;
}

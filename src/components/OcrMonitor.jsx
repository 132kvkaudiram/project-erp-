import React,{useEffect,useState} from 'react';
import OcrIssuesPanel from './OcrIssuesPanel.jsx';
import ScanLogsPanel from './ScanLogsPanel.jsx';
import LastAgentReportCard from './LastAgentReportCard.jsx';
import {cloudVision} from '../lib/cloudVision.js';
import {OCR_LABELS} from '../lib/ocrProviderPolicy.js';

export default function OcrMonitor(){
 const [capture]=useState(()=>{try{return JSON.parse(localStorage.getItem('lastSheetCapture')||'null')}catch{return null}});
 const [states,setStates]=useState(()=>cloudVision.status());
 useEffect(()=>{const refresh=()=>setStates(cloudVision.status());window.addEventListener('kauriram-ocr-quota-changed',refresh);const timer=setInterval(refresh,15000);return()=>{clearInterval(timer);window.removeEventListener('kauriram-ocr-quota-changed',refresh)}},[]);
 return <section data-ocr-monitor className="space-y-3 py-3">
  <p className="text-xs text-slate-600">तीनों सेक्शन की OCR समस्याएँ और पिछली जाँच यहाँ हैं। Provider का live balance इसमें शामिल नहीं है।</p>
  <div className="rounded-xl border bg-slate-50 p-3 text-sm">
   <h4 className="font-semibold">Provider की प्रतीक्षा स्थिति</h4>
   {!states.length&&<p className="mt-1">अभी कोई दर्ज प्रतीक्षा नहीं है। कोई provider 14 सेकंड चुप रहे तो वही हिस्सा backup को भी भेज दिया जाता है।</p>}
   {states.map(s=><p key={s.provider} className="mt-2 text-amber-900">{OCR_LABELS[s.provider]||s.provider}: {s.kind==='quota'?'quota / rate limit':s.kind==='auth'?'key / account अनुमति':s.kind==='model'?'model अनुपलब्ध':s.strikes>1?`लगातार ${s.strikes} बार जवाब नहीं — अभी आराम पर`:'अभी व्यस्त / धीमा'}। {s.resetKnown?'बताया गया retry/reset':'अगली जाँच'}: {new Date(s.until).toLocaleString('hi-IN')}।</p>)}
  </div>
  {capture&&<p className="text-xs">पिछली कैमरा फोटो: {capture.width} × {capture.height} pixels · {capture.via} · {new Date(capture.at).toLocaleString('hi-IN')}</p>}
  <OcrIssuesPanel/><ScanLogsPanel/><LastAgentReportCard/>
 </section>;
}

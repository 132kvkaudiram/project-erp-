import React, {useState} from 'react';
import {maximumLoad33Total,formatMva,exportMaximumLoad33,updateMaximumLoad33,maximumLoad33ReportDate} from '../lib/maximumLoad33.js';

export default function MaximumLoad33Card({record,station,onChange}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const reading=record.maximumLoad33||{},total=maximumLoad33Total(reading);
  const reportDate=maximumLoad33ReportDate(record.date);
  const update=(key,value)=>{onChange(updateMaximumLoad33(reading,key,value));setError('')};
  const share=async whatsapp=>{setBusy(true);setError('');try{await exportMaximumLoad33(record,station,{whatsapp})}catch(e){if(!/cancel|dismiss/i.test(e.message))setError(e.message)}finally{setBusy(false)}};
  return <section className="card p-4 no-print space-y-3" data-maximum-load-33>
    <h3 className="font-semibold text-teal-900">Maximum Load of 33KV side</h3>
    {reportDate&&<p className="text-sm font-semibold text-slate-600" data-maximum-load-date>रिपोर्ट दिनांक: {reportDate}</p>}
    <div className="flex items-end gap-2">
      {['tf63Mva','tf40Mva'].map((key,i)=><React.Fragment key={key}>
        {i===1&&<span className="text-xl font-bold pb-2" aria-hidden="true">+</span>}
        <label className="flex-1 min-w-0 text-xs font-semibold text-slate-600">{i===0?'63MVA T/F':'40MVA T/F'} · MVA
          <input type="number" inputMode="decimal" min="0" step="0.001" className="input mt-1 w-full" aria-label={i===0?'63MVA transformer MVA':'40MVA transformer MVA'} value={reading[key]??''} onChange={e=>update(key,e.target.value)} />
        </label>
      </React.Fragment>)}
    </div>
    <div className="flex flex-wrap gap-3 items-center justify-between">
      <strong className="text-teal-800" data-maximum-load-total>= {total===null?'—':formatMva(total)} MVA</strong>
    </div>
    <p className="text-xs text-slate-500">40 MVA पहले भरें → 63 MVA स्वतः 2×। 63 MVA हाथ से बदल सकते हैं। दोनों अंक एक ही peak घंटे के रखें।</p>
    <div className="flex flex-wrap gap-2">
      <button className="btn-primary min-h-[44px] bg-green-700" disabled={busy||total===null||!reportDate} onClick={()=>share(true)} data-maximum-load-whatsapp>WhatsApp फोटो</button>
      <button className="btn-ghost min-h-[44px]" disabled={busy||total===null||!reportDate} onClick={()=>share(false)} data-maximum-load-jpg>JPG</button>
    </div>
    {!!error&&<p role="alert" className="text-sm text-rose-700">{error}</p>}
  </section>;
}

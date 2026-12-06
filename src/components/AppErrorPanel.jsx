import React, { useEffect, useState } from 'react';
import { appErrors, APP_ERROR_EVENT } from '../lib/appErrorLog.js';

const time = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

/** Count of errors the operator has not opened yet (re-renders on change). */
export function useAppErrors() {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump(n => n + 1);
    window.addEventListener(APP_ERROR_EVENT, on);
    return () => window.removeEventListener(APP_ERROR_EVENT, on);
  }, []);
  return { errors: appErrors.list(), unseen: appErrors.unseen() };
}

/** Full list behind the header ⚠ point: what failed, where and when. */
export default function AppErrorPanel({ appVersion = '', onClose }) {
  const { errors } = useAppErrors();
  const [copied, setCopied] = useState(false);
  useEffect(() => { appErrors.markSeen(); }, []);
  const copy = async () => {
    try { await navigator.clipboard.writeText(appErrors.text(appVersion)); setCopied(true); } catch { setCopied(false); }
  };
  return (
    <section data-app-errors aria-label="ऐप की त्रुटियाँ" className="border-t border-amber-200 bg-amber-50 text-amber-950 text-xs">
      <div className="mx-auto max-w-7xl px-3 py-2 sm:px-6">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold">ऐप की हाल की त्रुटियाँ ({errors.length})</p>
          <button type="button" className="min-h-10 min-w-10 rounded-full border border-amber-300" aria-label="त्रुटि सूची बंद करें" onClick={onClose}>✕</button>
        </div>
        {errors.length ? (
          <ol className="max-h-[30vh] overflow-y-auto space-y-1 mt-1">
            {errors.map((e, i) => (
              <li key={`${e.at}-${i}`} className="break-words [overflow-wrap:anywhere]">
                <span className="text-amber-800">{time.format(e.at)} · {e.where}{e.count > 1 ? ` ×${e.count}` : ''}</span>
                <p>{e.message}</p>
              </li>
            ))}
          </ol>
        ) : <p className="mt-1">कोई त्रुटि दर्ज नहीं है।</p>}
        <p className="mt-1 text-amber-800">आपका सहेजा डेटा फोन पर सुरक्षित रहता है। समस्या बताने के लिए सूची copy करके भेजें।</p>
        <div className="flex flex-wrap gap-3">
          {!!errors.length && <button type="button" className="min-h-11 font-bold underline" onClick={copy}>{copied ? '✓ Copy हो गया' : 'सूची copy करें'}</button>}
          {!!errors.length && <button type="button" className="min-h-11 underline" onClick={() => { appErrors.clear(); onClose?.(); }}>सूची साफ़ करें</button>}
        </div>
      </div>
    </section>
  );
}

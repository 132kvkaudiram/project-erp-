import React, { useState, useEffect, useCallback } from 'react';

/* ─────────────────────────────────────────────────────────────
   AppSavyPendingRestorations — list of outages that were
   pushed to AppSavy but whose restoration hasn't been sent yet.
   ─────────────────────────────────────────────────────────────
   Shows under the Supply Position tab (or as a floating panel).
   Operator can push restoration with one tap when power returns.
   ★ T107: एक साथ कई चुनकर ↩ सब Restore — वही बैच सिस्टम। */

import { getPending, removePending, setPendingRestorationTime } from '../lib/appsavyPendingStore.js';
import {hasRecordedRestoration} from '../lib/appsavyOutagePolicy.js';
import { pushRestorationOnly } from '../lib/appsavyPush.js';
import { formatAppSavyTime } from '../lib/appsavyBridge.js';
import { startBatch, snapshot, subscribe } from '../lib/appsavyBulkQueue.js';

export default function AppSavyPendingRestorations({ refreshSignal }) {
  const [items, setItems] = useState([]);
  const [pushing, setPushing] = useState(null);
  const [result, setResult] = useState(null);
  /* ★ T107 bulk selection */
  const [selected, setSelected] = useState(() => new Set());
  const [batchActive, setBatchActive] = useState(() => {
    const s = snapshot();
    return s.phase === 'running' || s.phase === 'paused';
  });

  const load = useCallback(async () => {
    const list = await getPending();
    setItems(list);
  }, []);

  useEffect(() => { load(); }, [load, refreshSignal]);
  useEffect(() => subscribe((s) => {
    setBatchActive(s.phase === 'running' || s.phase === 'paused');
    /* बैच में से restoration push होकर सूची बदली होगी — reload */
    if ((s.phase === 'done' || s.phase === 'cancelled') && (s.items || []).some((it) => it.kind === 'restoration')) load();
  }), [load]);
  /* सूची बदलने पर selection prune — हटी entries चयन में न रह जाएँ */
  useEffect(() => {
    setSelected((prev) => {
      const ids = new Set(items.map((it) => it.id));
      const next = new Set([...prev].filter((id) => ids.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [items]);

  const handlePush = async (item) => {
    setPushing(item.id);
    setResult(null);
    try {
      const r = await pushRestorationOnly(item);
      if (r.ok) {
        await removePending(item.id);
        await load();
        setResult({ ok: true, msg: `✓ ${item.feederName} की restoration पुश हुई` });
      } else {
        setResult({ ok: false, msg: `✗ ${r.message}` });
      }
    } catch (e) {
      setResult({ ok: false, msg: `✗ ${e.message}` });
    }
    setPushing(null);
    setTimeout(() => setResult(null), 4000);
  };

  const handleDelete = async (item) => {
    if (!confirm(`"${item.feederName}" को pending list से हटाएँ?\n(AppSavy में outage रहेगी, बस यहाँ से हटेगी)`)) return;
    await removePending(item.id);
    await load();
  };

  /* ★ T107: ↩ सब Restore — सारी pending एक बैच में, background में */
  const restorable=items.filter(hasRecordedRestoration);
  const allSel = restorable.length > 0 && restorable.every(it=>selected.has(it.id));
  const toggleAll = () => {
    setSelected(allSel ? new Set() : new Set(restorable.map((it) => it.id)));
  };
  const toggleSel = (id) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };
  const launchBulk = () => {
    const picked = restorable.filter((it) => selected.has(it.id));
    if (picked.length === 0) return;
    const estMins = Math.max(1, Math.round(picked.length * 0.3 * 10) / 10);
    if (!confirm(`↩ ${picked.length} pending restorations AppSavy पर बारी-बारी भेजी जाएँगी।\n` +
      `सारा process BACKGROUND में चलेगा — आप बाक़ी काम करते रहें।\n` +
      `अनुमानित समय ~${estMins} मिनट। अंत में सबका विवरण (✓/✗ + IDs) मिलेगा।\n\nशुरू करें?`)) return;
    const r = startBatch(picked.map((it) => ({ kind: 'restoration', item: it })),
      { label: `Restorations बैच — ${picked.length} entries` });
    if (!r.ok && r.reason === 'busy') alert('पहले वाली बैच अभी चल रही है — पूरा होने पर फिर try करें।');
    setSelected(new Set());
  };

  if (items.length === 0) return null;

  return (
    <div className="bg-violet-50 border border-violet-300 rounded-xl p-3 mt-2">
      <div className="font-bold text-xs text-violet-900 mb-1 flex items-center flex-wrap gap-2">
        <span>↩ Pending Restorations — {items.length} बाक़ी</span>
        <span className="inline-flex items-center gap-1">
          <button data-touch-action
            type="button"
            onClick={toggleAll}
            disabled={batchActive}
            className="text-[10px] font-bold rounded px-1.5 py-0.5 border bg-white text-violet-700 border-violet-300 hover:bg-violet-100 disabled:opacity-40"
            title="सारी pending entries एक साथ चुनें / चयन हटाएँ"
          >{allSel ? '☐ सब हटाओ' : '☑ सब टिक करें'}</button>
          <button data-touch-action
            type="button"
            onClick={launchBulk}
            disabled={selected.size === 0 || batchActive}
            className="text-[10px] font-bold rounded px-1.5 py-0.5 border bg-violet-600 text-white border-violet-700 hover:bg-violet-700 disabled:opacity-40"
            title={batchActive
              ? 'पुरानी बैच अभी चल रही है'
              : `टिक की हुई ${selected.size} restorations बारी-बारी AppSavy पर — background में`}
          >↩ सब Restore ({selected.size})</button>
        </span>
      </div>
      <p className="text-[10px] text-violet-800 mb-2">
        इन outages की entry AppSavy में पुश हो चुकी है पर restoration बाक़ी है। बिजली वापस आने पर एक-क्लिक में
        restoration पुश करें — एक साथ कई चुनकर <b>↩ सब Restore</b> से सारी बैच में भी जा सकती हैं।
      </p>

      {result && (
        <div className={`text-[11px] rounded px-2 py-1.5 mb-2 ${
          result.ok ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
        }`}>{result.msg}</div>
      )}

      <div className="space-y-1">
        {items.map((item) => (
          <div key={item.id} className="bg-white border border-violet-200 rounded-lg px-2.5 py-2 flex flex-wrap items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={selected.has(item.id)}
              onChange={() => toggleSel(item.id)}
              disabled={batchActive||!hasRecordedRestoration(item)}
              className="accent-violet-600 w-3.5 h-3.5 shrink-0"
              title="बैच restore के लिए चुनें"
            />
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-slate-800 truncate">{item.feederName}</div>
              <div className="text-slate-500 text-[10px]">
                {item.scanDate} · {item.startTime}{hasRecordedRestoration(item) ? `→${item.endTime}` : ' → बहाली बाकी'}
                {item.outageId
                  ? <span className="ml-1 text-violet-600">ID:{item.outageId}</span>
                  /* ★ FIX L6: unlinked entries दिखती हैं — restore पर live
                     list-lookup से ID resolve होगी (pushRestorationOnly). */
                  : <span className="ml-1 text-amber-600" title="Restore करते समय open-outage list से ID खोजी जाएगी">ID: lookup बाकी</span>}
              </div>
              {item.remark && (
                <div className="text-slate-400 truncate text-[10px]">"{item.remark}"</div>
              )}
              <label className="flex flex-wrap items-center gap-1 mt-1">वास्तविक बहाली का समय
                <input type="time" aria-label={`बहाली ${item.feederName}`} className="border rounded px-1 py-1 max-w-full" disabled={batchActive||pushing===item.id}
                  value={hasRecordedRestoration(item)?item.endTime:''}
                  onChange={async e=>{const time=e.target.value;if(!time)return;try{await setPendingRestorationTime(item.id,time);await load()}catch(error){setResult({ok:false,msg:error.message})}}} />
              </label>
            </div>
            <button data-touch-action
              onClick={() => handlePush(item)}
              disabled={pushing === item.id || batchActive || !hasRecordedRestoration(item)}
              className="shrink-0 text-[10px] font-bold rounded px-2 py-1 bg-violet-600 text-white hover:bg-violet-700 disabled:opacity-50"
            >
              {pushing === item.id ? '⏳ भेज रहे…' : '↩ Restore'}
            </button>
            <button data-touch-action
              onClick={() => handleDelete(item)}
              className="shrink-0 text-[10px] text-slate-400 hover:text-rose-600"
              title="List से हटाएँ"
            >✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}

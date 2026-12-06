import React, { useState, useEffect, useRef } from 'react';
import AppSavyCaptchaCard from './AppSavyCaptchaCard.jsx';
import {
  snapshot, subscribe, resumeBatch, cancelBatch, dismissBatch,
  summarizeResults, resultIcon, PHASE_LABELS,
} from '../lib/appsavyBulkQueue.js';

/* ─────────────────────────────────────────────────────────────
   AppSavyBulkPushCard — ★ T107 बैच का floating progress card.
   ─────────────────────────────────────────────────────────────
   App.jsx के root में mount — हर tab/screen पर नीचे-दाएँ दिखता
   है। बैच चालू हो तो live progress (कौन-सी entry किस चरण में),
   session टूटे तो वहीं captcha login → resume, और पूरी होने पर
   अपने-आप खुलकर पूरा विवरण (कुल · ✓ पूरी · ⚠ आंशिक · ✗ विफल +
   हर entry का Outage ID + server-verify स्थिति)। */

const fmtTime = (t) => (t
  ? new Date(t).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
  : '');

export default function AppSavyBulkPushCard() {
  const [snap, setSnap] = useState(() => snapshot());
  const [open, setOpen] = useState(false);
  const openedRef = useRef(false);

  useEffect(() => subscribe(setSnap), []);
  useEffect(() => {
    /* बैच पूरी/रद्द → card auto-open (अंतिक विवरण दिखे);
       नई बैच शुरू → flag reset। */
    if ((snap.phase === 'done' || snap.phase === 'cancelled') && !openedRef.current) {
      openedRef.current = true;
      setOpen(true);
    }
    if (snap.phase === 'running' || snap.phase === 'paused') openedRef.current = false;
  }, [snap.phase]);

  if (snap.phase === 'idle') return null;

  const sum = summarizeResults(snap.results);
  const finished = snap.phase === 'done' || snap.phase === 'cancelled';
  const total = snap.items.length;
  const doneCount = snap.results.length;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const current = !finished && snap.idx >= 0 && snap.idx < total ? snap.items[snap.idx] : null;
  const currentLine = current
    ? `${current.label}${snap.currentMessage ? ` · ${snap.currentMessage}` : ''}`
    : '';
  const remaining = total - doneCount;

  return (
    <div className="fixed bottom-3 right-3 z-40 no-print w-[min(92vw,380px)]">
      <div
        className={`bg-white rounded-2xl shadow-2xl border-2 overflow-hidden ${
          snap.phase === 'paused'
            ? 'border-amber-300'
            : finished
              ? (sum.failed > 0 ? 'border-rose-300' : 'border-emerald-300')
              : 'border-violet-300'
        }`}
      >
        {/* Header — click to expand/collapse */}
        <button data-touch-action
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full text-left px-3 py-2.5 flex items-center gap-2 bg-gradient-to-r from-violet-700 to-violet-900 text-white"
        >
          <span className="text-base leading-none">
            {finished ? (sum.failed > 0 ? '📋' : '✅') : snap.phase === 'paused' ? '⏸' : '🚀'}
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-xs font-bold truncate">
              {snap.label || 'AppSavy बैच'}
              {!finished && ` — ${doneCount}/${total}`}
              {snap.phase === 'paused' && ' (रुकी हुई)'}
            </span>
            <span className="block text-[10px] text-violet-200 truncate">
              {finished
                ? `✓ ${sum.full} पूरी · ⚠ ${sum.partial} आंशिक · ✗ ${sum.failed} विफल — विवरण देखने के लिए खोलें`
                : currentLine || 'शुरू हो रहा है …'}
            </span>
          </span>
          <span className="text-violet-200 text-xs leading-none shrink-0">{open ? '▼' : '▲'}</span>
        </button>

        {/* Progress bar (चालू बैच पर) */}
        {!finished && (
          <div className="h-1.5 bg-violet-100">
            <div
              className="h-full bg-violet-600 transition-all duration-500"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}

        {open && (
          <div className="max-h-[55vh] overflow-auto p-3 space-y-2">
            {/* Paused — login form + cancel */}
            {snap.phase === 'paused' && (
              <div className="space-y-2">
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 leading-snug">
                  ⏸ {snap.pauseReason || 'बैच रुकी है'}
                </div>
                {snap.needLogin?<AppSavyCaptchaCard
                  compact
                  onSessionCaptured={() => { resumeBatch(); }}
                />:<button data-touch-action className="btn-primary" onClick={()=>resumeBatch()}>स्थिति फिर जाँचें / जारी करें</button>}
                <button data-touch-action
                  type="button"
                  onClick={() => {
                    if (confirm('बैच रद्द करें? जो entries अब तक पुश हो चुकीं वे AppSavy पर रहेंगी।')) cancelBatch();
                  }}
                  className="w-full text-[11px] font-bold rounded-lg px-2 py-1.5 border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                >✕ बैच रद्द करें</button>
              </div>
            )}

            {/* Running — live status + item list */}
            {snap.phase === 'running' && (
              <>
                {current && (
                  <div className="text-[11px] text-violet-900 bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-2 leading-snug">
                    <b>{current.label}</b>
                    <span className="block text-[10px] text-violet-700 mt-0.5">
                      {PHASE_LABELS[snap.currentPhase] || snap.currentMessage || 'प्रोसेसिंग …'}
                    </span>
                  </div>
                )}
                <div className="space-y-1">
                  {snap.items.map((it, i) => {
                    const res = snap.results.find((r) => r.idx === i);
                    const isCurrent = i === snap.idx && !res;
                    const ic = res ? resultIcon(res) : null;
                    return (
                      <div
                        key={i}
                        className={`flex items-center gap-1.5 text-[11px] rounded px-1.5 py-1 border ${
                          res
                            ? 'bg-white border-slate-200'
                            : isCurrent
                              ? 'bg-violet-50 border-violet-300'
                              : 'bg-slate-50 border-slate-100 text-slate-400'
                        }`}
                      >
                        <span className={`shrink-0 font-bold ${res ? ic.cls : isCurrent ? 'text-violet-600 animate-pulse' : 'text-slate-300'}`}>
                          {res ? ic.icon : isCurrent ? '⏳' : '·'}
                        </span>
                        <span className="flex-1 truncate">{it.label}</span>
                        {res?.outageId && (
                          <span className="text-[9px] text-slate-400 shrink-0">ID:{res.outageId}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
                <p className="text-[10px] text-slate-500 leading-snug">
                  ▶ App खुला रखें — background में बैच चलती रहेगी, आप बाक़ी काम करते रहें।
                  एक outage के feeder एक Create में; Create के बीच 5 सेकंड, प्रत्येक restoration से पहले कम से कम 30 सेकंड।
                </p>
                <button data-touch-action
                  type="button"
                  onClick={() => {
                    if (confirm('बैच रद्द करें? जो entries अब तक पुश हो चुकीं वे AppSavy पर रहेंगी।')) cancelBatch();
                  }}
                  className="w-full text-[11px] font-bold rounded-lg px-2 py-1.5 border border-rose-300 bg-rose-50 text-rose-700 hover:bg-rose-100"
                >✕ बैच रद्द करें</button>
              </>
            )}

            {/* Done / cancelled — final विवरण */}
            {finished && (
              <>
                <div
                  className={`rounded-lg px-3 py-2.5 text-center space-y-1 border ${
                    sum.failed > 0
                      ? 'bg-rose-50 border-rose-200'
                      : sum.partial > 0
                        ? 'bg-amber-50 border-amber-200'
                        : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div className="text-sm font-bold text-slate-800">
                    {snap.phase === 'cancelled' ? '⏹ बैच रद्द की गई' : '✅ बैच पूरी हुई'}
                  </div>
                  <div className="text-[11px] text-slate-700">
                    कुल <b>{sum.total}</b> · ✓ पूरी <b className="text-emerald-700">{sum.full}</b>
                    {sum.partial > 0 && (<> · ⚠ आंशिक <b className="text-amber-700">{sum.partial}</b></>)}
                    {sum.failed > 0 && (<> · ✗ विफल <b className="text-rose-700">{sum.failed}</b></>)}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {fmtTime(snap.startedAt)}{snap.finishedAt && ` → ${fmtTime(snap.finishedAt)}`}
                  </div>
                </div>
                <div className="space-y-1">
                  {snap.results.map((r, i) => {
                    const ic = resultIcon(r);
                    return (
                      <div
                        key={i}
                        className={`rounded-lg border px-2 py-1.5 text-[11px] ${
                          ic.cls === 'text-emerald-600'
                            ? 'bg-emerald-50/60 border-emerald-200'
                            : ic.cls === 'text-amber-600'
                              ? 'bg-amber-50/60 border-amber-200'
                              : 'bg-rose-50/60 border-rose-200'
                        }`}
                      >
                        <div className="flex items-center gap-1.5">
                          <span className={`font-bold shrink-0 ${ic.cls}`}>{ic.icon}</span>
                          <span className="font-semibold text-slate-800 truncate flex-1">{r.label}</span>
                          {r.outageId && (
                            <span
                              className="text-[9px] text-slate-500 shrink-0"
                              title="AppSavy Outage ID — portal पर सत्यापन के लिए"
                            >ID:{r.outageId}</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-600 mt-0.5 leading-snug">
                          {r.kind === 'event' ? (
                            <>
                              {r.outageSaved
                                ? <>✓ Outage{r.verified === false ? ' (server-verify नहीं)' : ''}</>
                                : <>✗ Outage नहीं गई</>}
                              {r.restorationSaved
                                ? <> · ✓ Restoration{r.restorationVerified === false ? ' (verify नहीं)' : ''}</>
                                : r.outageSaved && <> · ⚠ Restoration बाकी — Pending सूची में</>}
                              {r.pendingAdded && <span className="text-violet-700"> · ↩ pending में जोड़ी</span>}
                              {r.pendingWarn && <span className="text-rose-600"> · ⚠ pending-save fail</span>}
                            </>
                          ) : (
                            <>
                              {r.ok
                                ? <>✓ Restoration{r.restorationVerified === false ? ' (server-verify नहीं)' : ''}</>
                                : <>✗ Restoration विफल</>}
                              {r.removed && <span className="text-violet-700"> · सूची से हटाई</span>}
                            </>
                          )}
                        </div>
                        {r.message && (
                          <div className="text-[9px] text-slate-500 mt-0.5 leading-snug line-clamp-2">{r.message}</div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {snap.phase === 'cancelled' && snap.idx + 1 < total && (
                  <p className="text-[10px] text-slate-500 leading-snug">
                    ⏹ {remaining} entry/entries नहीं भेजी गईं (रद्द)।
                  </p>
                )}
                {sum.partial > 0 && (
                  <p className="text-[10px] text-violet-700 bg-violet-50 border border-violet-200 rounded-lg px-2 py-1.5 leading-snug">
                    ⚠ आंशिक entries की restorations "Pending Restorations" सूची में हैं — बिजली वापस आने पर वहीं से (अब सब एक साथ ↩) भेजें।
                  </p>
                )}
                {sum.failed > 0 && (
                  <p className="text-[10px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 leading-snug">
                    ✗ विफल entries कारण सहित ऊपर हैं — ठीक होने पर (login/network) उन्हें फिर चुनकर भेजें।
                    जो पुश हो चुकीं हैं वे दोबारा न भेजें — AppSavy पर duplicate बनेगी।
                  </p>
                )}
                <button data-touch-action
                  type="button"
                  onClick={() => dismissBatch()}
                  className="w-full text-xs font-bold rounded-lg px-2 py-2 bg-violet-700 text-white hover:bg-violet-800"
                >ठीक है — बंद करें</button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

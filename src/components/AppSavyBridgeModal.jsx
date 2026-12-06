import React, { useState, useCallback, useEffect } from 'react';

/* ─────────────────────────────────────────────────────────────
   AppSavyBridgeModal — the per-event "entry helper" for the
   3rd-party government outage app (APPSAVY-BRIDGE-1).
   ─────────────────────────────────────────────────────────────

   Opened per event from RemarksEventsPanel (📱 button). Shows the
   event already mapped to AppSavy's TRANSMISSION OUTAGE ENTRY
   FORM field order with ONE-TAP COPY on every value, plus the
   restoration steps. See src/lib/appsavyBridge.js for why a direct
   API/deep-link is impossible (APK reverse-engineering summary).

   Tier-2.3 update: if the Supabase session vault has a logged-in
   mobile, show a hint pointing the operator to the 🚀 button
   (direct push) instead of re-typing everything. The 📱 helper
   remains the fallback when the live session is unavailable.

   Clipboard: navigator.clipboard with a legacy fallback — the
   Capacitor WebView supports both; the toast confirms each copy. */

import {
  buildAppSavySteps,
  buildAppSavyText,
  buildRestorationNote,
} from '../lib/appsavyBridge.js';
import { syncSessionFromVault } from '../lib/appsavySessionVault.js';

export default function AppSavyBridgeModal({ event, scanDate, onClose }) {
  const [copied, setCopied] = useState(null);
  const [sessionMobile, setSessionMobile] = useState(null);

  // Pre-fetch the vault session to show the "🚀 direct push available" hint
  // when a Login & Capture session exists (this device or another).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await syncSessionFromVault();
      if (!cancelled && s?.token && s?.cookies) {
        setSessionMobile(s.mobileNo || s.iuvLogin);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const copyText = useCallback(async (text, tag) => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Legacy fallback for older WebViews without async clipboard
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      } catch { /* clipboard unavailable — value stays visible to re-type */ }
    }
    setCopied(tag);
    setTimeout(() => setCopied((c) => (c === tag ? null : c)), 1600);
  }, []);

  if (!event) return null;

  const steps = buildAppSavySteps(event, scanDate);
  const rest = buildRestorationNote(event);
  const feeder = event.feederName || event.feederId || '';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-700 to-sky-900 text-white px-4 py-3 rounded-t-2xl flex items-center justify-between shrink-0">
          <div>
            <div className="font-bold text-sm">📱 AppSavy Entry Helper</div>
            <div className="text-sky-200 text-[11px] truncate max-w-[260px]">
              {feeder} · {String(event.faultType || '').toUpperCase()}
            </div>
          </div>
          <button data-touch-action onClick={onClose} className="text-sky-200 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-3 space-y-2">

          <p className="text-[10px] text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5">
            AppSavy (सरकारी ऐप) में यह event इसी order से enter करें — हर value
            पे <b>tap करके copy</b> करें, फिर AppSavy के field में paste करें।
            हरा row = copy करने लायक, सलेटी row = fixed (हर बार same)।
          </p>

          {sessionMobile && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1.5 text-[10px] text-emerald-800">
              💡 आपका ऐप AppSavy में लॉगिन है ({sessionMobile})। इस बॉक्स बंद करके
              <b> 🚀 बटन</b> से सीधे पुश करें — paste करने की ज़रूरत नहीं।
            </div>
          )}

          {steps.map((s) => (
            <div
              key={s.n}
              className={`flex items-center gap-2 rounded-lg px-2.5 py-2 border text-xs ${
                s.copy && s.value
                  ? 'bg-emerald-50 border-emerald-200'
                  : 'bg-slate-50 border-slate-200'
              }`}
            >
              <span className="w-5 text-center font-bold text-slate-400 tabular-nums shrink-0">{s.n}</span>
              <span className="w-[132px] shrink-0 text-slate-600">{s.label}</span>
              <span className="flex-1 font-semibold text-slate-800 truncate" title={s.value}>{s.value || '—'}</span>
              {s.copy && s.value && (
                <button data-touch-action
                  onClick={() => copyText(s.value, `s${s.n}`)}
                  className={`shrink-0 text-[10px] font-bold rounded px-2 py-1 border transition ${
                    copied === `s${s.n}`
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                  }`}
                >
                  {copied === `s${s.n}` ? '✓' : 'COPY'}
                </button>
              )}
              {s.note && (
                <span className="text-[9px] text-slate-400 shrink-0" title={s.note}>{s.note}</span>
              )}
            </div>
          ))}

          {rest && (
            <div className="bg-violet-50 border border-violet-200 rounded-lg px-2.5 py-2 mt-1">
              <div className="text-[11px] font-bold text-violet-800 mb-1">
                ↩ बिजली वापस आने पर — {rest.form}
              </div>
              {rest.steps.map((t, i) => (
                <div key={i} className="flex items-center gap-2 text-[11px] text-violet-900 py-0.5">
                  <span className="flex-1">{t}</span>
                  {i === 2 && (
                    <button data-touch-action
                      onClick={() => copyText(t.split(': ')[1] || t, 'rest')}
                      className={`shrink-0 text-[10px] font-bold rounded px-2 py-0.5 border ${
                        copied === 'rest'
                          ? 'bg-violet-600 text-white border-violet-600'
                          : 'bg-white text-violet-700 border-violet-300 hover:bg-violet-100'
                      }`}
                    >{copied === 'rest' ? '✓' : 'COPY'}</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-2.5 border-t border-slate-100 flex items-center gap-2 shrink-0">
          <div className="text-[9px] text-slate-400 leading-tight mr-auto">
            AppSavy v5.20 · deep-link/API नहीं मिलता (server-driven forms) —
            यही सबसे तेज़ safe तरीका है।
          </div>
          <button data-touch-action
            onClick={() => copyText(buildAppSavyText(event, scanDate), 'all')}
            className={`btn-ghost text-xs ${copied === 'all' ? 'text-emerald-700' : ''}`}
          >
            {copied === 'all' ? '✓ Copied' : '📋 Copy All'}
          </button>
          <button data-touch-action onClick={onClose} className="btn-primary bg-sky-600 hover:bg-sky-700 text-xs">
            बंद करें
          </button>
        </div>
      </div>
    </div>
  );
}

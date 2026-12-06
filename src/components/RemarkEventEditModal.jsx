import React, { useState } from 'react';
import TimeInput from './TimeInput.jsx';
import { SUPPLY_FEEDERS } from '../config/supplyFeeders.js';
import { applyManualRemarkEdit } from '../lib/remarksParser.js';
import { mapOutageType } from '../lib/appsavyBridge.js';

/* ─────────────────────────────────────────────────────────────
   RemarkEventEditModal — TIER33 (05-Sep-2026)
   ─────────────────────────────────────────────────────────────
   The ONE editor for a टिप्पणी event, used in all three stages
   of the owner's human-review flow:

     1. OCR confirm modal rows (✏️ before Apply — fix the AI's
        misread of bad handwriting BEFORE it touches anything)
     2. Grid-page saved-events panel (✏️ / + हाथ से / 🗑 — the
        events are the push source of truth, kept editable)
     3. AppSavyVerifyModal (✏️ last-chance before the actual push)

   Editable: feeder · fault class · start/end · Dist/Transco end ·
   rostering cause · verbatim remark. Duration is RE-COMPUTED by
   JS from the times; the office short-code and the AppSavy outage
   type are re-derived live (the preview shows exactly what will
   be pushed). Save → applyManualRemarkEdit() → canonical event
   (confirmed:true, manuallyEdited:true) — the human edit IS the
   proof, so ⚠ low-confidence badges are resolved. */

const FAULT_OPTIONS = [
  { v: 'oc',       label: 'O/C Trip' },
  { v: 'ef',       label: 'E/F Trip' },
  { v: 'ocef',     label: 'O/C + E/F Trip' },
  { v: 'ufr',      label: 'UFR Trip' }, /* ★ T80: चौथी trip class — Trip में गिनती */
  { v: 'bdsd',     label: 'B/D + S/D' },
  { v: 'sd',       label: 'S/D (Shutdown)' },
  { v: 'roasting', label: 'Rostering' }, /* T79 rename */
];

export default function RemarkEventEditModal({ event, onSave, onClose }) {
  const isNew = !event || !event.feederId;
  const [feederId, setFeederId]     = useState(event?.feederId || SUPPLY_FEEDERS[0].id);
  // Legacy 'bd' events (pre-TIER31 taxonomy) normalise to the owner's
  // combined 'bdsd' class — B/D always completes via an S/D.
  // ★ BUG-4 FIX (legacy guard): a pre-fix editor could leave faultType
  // 'cap' STUCK on a NON-cap feeder (feeder switch didn't reset). Such
  // rows opened here with a blank select and re-saved with the same
  // dead combo (no box branch → minutes silently lost). Normalise at
  // open: cap-class only survives on a cap-bank feeder.
  const [faultType, setFaultType] = useState(() => {
    const raw = event?.faultType === 'bd' ? 'bdsd' : (event?.faultType || 'oc');
    const initIsCap = !!(SUPPLY_FEEDERS.find((f) => f.id === feederId) || SUPPLY_FEEDERS[0]).isCapBank;
    if (raw === 'cap' && !initIsCap) return 'oc';
    return raw;
  });
  const [startTime, setStartTime]   = useState(event?.startTime || '');
  const [endTime, setEndTime]       = useState(event?.endTime || '');
  const [restorationEnd, setRestorationEnd] = useState(event?.restorationEnd || 'dist');
  const [outageType, setOutageType] = useState(event?.outageType || '');
  const [remark, setRemark]         = useState(event?.remark || '');
  const [error, setError]           = useState(null);

  const feeder = SUPPLY_FEEDERS.find((f) => f.id === feederId) || SUPPLY_FEEDERS[0];
  const isCapBank = !!feeder.isCapBank;

  // Live derived preview — exactly what applyManualRemarkEdit will produce.
  const s = startTime || null;
  const e = endTime || null;
  let mins = null;
  if (s && e) {
    const [sh, sm] = s.split(':').map(Number);
    const [eh, em] = e.split(':').map(Number);
    const d = (eh * 60 + em) - (sh * 60 + sm);
    if (d > 0) mins = d;
    else if (d <= -30) mins = d + 1440; // midnight crossing
  }
  const preview = (() => {
    try {
      return applyManualRemarkEdit({
        feederId, faultType: isCapBank ? 'cap' : faultType,
        startTime: s, endTime: e, restorationEnd,
        endAssumedDayEnd:e===event?.endTime?event?.endAssumedDayEnd:false,
        restorationTimeConfirmed:!!e&&(e!==event?.endTime||event?.restorationTimeConfirmed===true),
        outageType: outageType || null, remark,
        source: isNew ? 'manual' : event?.source,
        seenBy: event?.seenBy, cascade: event?.cascade, cascadeParts: event?.cascadeParts,
      });
    } catch (err) {
      return { __invalid: String(err?.message || err) };
    }
  })();

  const midnightCross = !!(s && e && (() => {
    const [sh] = s.split(':').map(Number);
    const [eh] = e.split(':').map(Number);
    return eh < sh;
  })());

  const handleSave = () => {
    setError(null);
    try {
      const canonical = applyManualRemarkEdit({
        feederId,
        faultType: isCapBank ? 'cap' : faultType,
        startTime: s,
        endTime: e,
        endAssumedDayEnd:e===event?.endTime?event?.endAssumedDayEnd:false,
        restorationTimeConfirmed:!!e&&(e!==event?.endTime||event?.restorationTimeConfirmed===true),
        restorationEnd,
        outageType: outageType || null,
        remark,
        source: isNew ? 'manual' : event?.source,
        seenBy: event?.seenBy,
        cascade: event?.cascade,
        cascadeParts: event?.cascadeParts,
      });
      onSave(canonical);
    } catch (err) {
      setError(String(err?.message || err));
    }
  };

  const sel = 'w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400';
  const lbl = 'block text-[11px] font-semibold text-slate-600 mb-1';

  return (
    <div className="fixed inset-0 z-[60] bg-black/70 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-sky-700 to-sky-900 text-white px-4 py-3 rounded-t-2xl flex items-center justify-between shrink-0">
          <div>
            <div className="font-bold text-sm">
              {isNew ? '✏️ नया event (हाथ से entry)' : '✏️ event सुधारें'}
            </div>
            <div className="text-sky-200 text-[11px]">
              {isNew
                ? 'AI के बिना — operator का अपना event (push-safe)'
                : 'OCR की गलती यहीं ठीक करें — आगे सब जगह यही सही data जाएगा'}
            </div>
          </div>
          <button onClick={onClose} className="text-sky-200 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-4 space-y-3">
          {/* Feeder */}
          <div>
            <label className={lbl}>फ़ीडर (Feeder)</label>
            <select
              className={sel}
              value={feederId}
              onChange={(ev) => {
                const nextId = ev.target.value;
                setFeederId(nextId);
                // ★ BUG-4 FIX (05-Sep-2026 full-audit round): feeder cap →
                // non-cap switch करने पर faultType 'cap' अटका रहता था —
                // FAULT_OPTIONS में 'cap' नहीं है, सो select blank दिखता था,
                // और save करने पर non-cap feeder पर faultType 'cap' वाला
                // event बन जाता था जिसका कोई box-branch match नहीं करता
                // → minutes चुपचाप गायब। Switch पर default trip class पर
                // reset (operator फिर से चुन सकता है)। cap की ओर switch में
                // faultType save पर ही 'cap' force होता है — वहाँ कुछ नहीं।
                const nextIsCap = !!(SUPPLY_FEEDERS.find((f) => f.id === nextId) || {}).isCapBank;
                if (!nextIsCap && faultType === 'cap') setFaultType('oc');
              }}
            >
              {SUPPLY_FEEDERS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}{f.isCapBank ? ' — CAP (run hours)' : ''}
                </option>
              ))}
            </select>
          </div>

          {/* Fault class */}
          <div>
            <label className={lbl}>
              Fault class {isCapBank ? '(CAP — running hours)' : '(relay / downtime किस class का?)'}
            </label>
            {isCapBank ? (
              <div className="rounded-lg bg-slate-100 border border-slate-200 px-2.5 py-2 text-sm text-slate-600">
                CAP — Capacitor Bank ON→OFF window (run hours)
              </div>
            ) : (
              <select className={sel} value={faultType} onChange={(ev) => setFaultType(ev.target.value)}>
                {(!faultType||faultType==='unknown')&&<option value={faultType} disabled>ट्रिप फ्लैग चुनें — फोटो / ऑपरेटर से पुष्टि करें</option>}
                {FAULT_OPTIONS.map((o) => (
                  <option key={o.v} value={o.v}>{o.label}</option>
                ))}
              </select>
            )}
          </div>

          {/* Times */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={lbl}>Start time *</label>
              <TimeInput value={startTime} onChange={setStartTime} />
            </div>
            <div>
              <label className={lbl}>End time</label>
              <TimeInput value={endTime} onChange={setEndTime} />
              {isCapBank
                ? <p className="text-[9px] text-slate-400 mt-0.5">OFF का समय</p>
                : <p className="text-[9px] text-slate-400 mt-0.5">खाली = बिजली अभी वापस नहीं</p>}
            </div>
          </div>

          {midnightCross && !isCapBank && (
            <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5">
              ℹ रात 12 बजे पार हुआ event मानकर {mins} मिनट गिना गया (start {startTime} → end {endTime}).
            </p>
          )}

          {/* Dist / Transco end + rostering cause */}
          {!isCapBank && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className={lbl}>Supply वापसी किधर से?</label>
                <div className="flex gap-1.5">
                  {[
                    { v: 'dist', label: 'Dist End' },
                    { v: 'transco', label: 'Transco (T)' },
                  ].map((o) => (
                    <button
                      key={o.v}
                      type="button"
                      onClick={() => setRestorationEnd(o.v)}
                      className={`flex-1 rounded-lg border px-2 py-1.5 text-xs font-bold transition ${
                        restorationEnd === o.v
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                      }`}
                    >{o.label}</button>
                  ))}
                </div>
              </div>
              <div>
                <label className={lbl}>कारण (rostering)</label>
                <select
                  className={sel}
                  value={outageType}
                  onChange={(ev) => setOutageType(ev.target.value)}
                >
                  <option value="">— कोई नहीं / सामान्य —</option>
                  <option value="Emergency Rostering">Emergency (आंधी/तेज हवा-वर्षा)</option>
                  <option value="Scheduled Rostering">Scheduled (UFR/प्लानिंग)</option>
                </select>
              </div>
            </div>
          )}

          {/* Verbatim remark */}
          {!isCapBank && (
            <div>
              <label className={lbl}>टिप्पणी (मूल लेख / office code खुद बनेगा)</label>
              <input
                type="text"
                className={sel}
                value={remark}
                maxLength={120}
                onChange={(ev) => setRemark(ev.target.value)}
                placeholder="जैसे: S/D taken by JE for CT PT meter clearing (T)"
              />
              <p className="text-[9px] text-slate-400 mt-0.5">
                Remarks में office का short code भेजा जाता है — नीचे preview में दिख रहा है.
              </p>
            </div>
          )}

          {/* Live preview */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1">
            <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wide">Preview — यही data जाएगा</div>
            {preview.__invalid ? (
              <div className="text-[11px] text-rose-600">{preview.__invalid}</div>
            ) : (
              <>
                <div className="text-[11px] text-slate-700">
                  <b>{preview.feederName}</b> · {preview.faultType.toUpperCase()}
                  {' · '}{preview.startTime || '?'} → {preview.endTime || 'restoration pending'}
                  {mins !== null && <b> · {mins} मिनट</b>}
                </div>
                {preview.shortRemark && (
                  <div className="text-[11px] text-slate-600">Remarks: “{preview.shortRemark}”</div>
                )}
                <div className="text-[11px] text-slate-600">
                  AppSavy outage type: {mapOutageType(preview) || (isCapBank ? '— (CAP push नहीं होता)' : '—')}
                </div>
                {preview.zeroDuration && (
                  <div className="text-[10px] text-violet-700">0 मिनट (start = end) — जान-बूझकर रखा है?</div>
                )}
              </>
            )}
          </div>

          {error && (
            <div className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2">
              {error}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-100 flex gap-2 justify-end shrink-0">
          <button onClick={onClose} className="btn-ghost text-xs">रद्द / Cancel</button>
          <button
            onClick={handleSave}
            disabled={!startTime || !!preview.__invalid}
            className="btn-primary bg-sky-600 hover:bg-sky-700 text-xs disabled:opacity-50"
          >
            ✅ सुधार करके सेव करें
          </button>
        </div>
      </div>
    </div>
  );
}

import InfoDisclosure from './InfoDisclosure.jsx';
import React, { useState, useEffect } from 'react';
import { ufrFeederWarnings } from '../lib/ufrFeederGuard.js';
import {supplyReviewWarnings, supplyEquipmentLabel} from '../lib/supplyReviewWarnings.js';
import AppSavyBridgeModal from './AppSavyBridgeModal.jsx';
import AppSavyVerifyModal from './AppSavyVerifyModal.jsx';
import AppSavyPendingRestorations from './AppSavyPendingRestorations.jsx';
import RemarkEventEditModal from './RemarkEventEditModal.jsx';
import { startBatch, snapshot, subscribe } from '../lib/appsavyBulkQueue.js';
import {hasRecordedRestoration,isCapacitorOutage,filterAppSavyJobs} from '../lib/appsavyOutagePolicy.js';

/* ─────────────────────────────────────────────────────────────
   RemarksEventsPanel — the LogsheetRemarksParser result UI
   ─────────────────────────────────────────────────────────────
   EXTRACTED to its own component (04-Sep-2026 night) when the
   remarks camera moved from the Daily Entry scan to its own
   dedicated OCR button in Supply Position (owner directive: the
   energy-entry camera reads ONLY meter numbers — fast; the Supply
   Position camera reads ONLY trip / B/D / S/D / roasting events —
   so neither AI prompt confuses the two log sections).

   Shows the parsed टिप्पणी events (3-way trip classes oc/ef/ocef
   + bd/sd/roasting downtime + cap-bank uptime) that fill the
   SupplyPosition boxes on Apply. Each event row is checkable;
   all OCR events start selected; the operator may uncheck any row.
   Low-confidence warnings remain visible without changing selection.

   TIER33 (05-Sep-2026) — human-review flow (owner directive: AI
   OCR के भरोसे sensitive data AppSavy पर नहीं जाता):
   • editable rows (✏️) — fix the AI's misread (bad handwriting)
     BEFORE it fills boxes or pushes; the edited event becomes the
     canonical, confirmed event (JS recomputes the duration).
   • 🗑 per row + "+ हाथ से event" — full manual path with NO AI
     in the loop at all.
   • VerifyModal (🚀) edits write back through onPushEventEdited
     so a last-chance fix updates the source list too.
   Two contexts: 'ocr' (inside the confirm modal, pre-Apply) and
   'grid' (saved-events push panel on the Supply Position page —
   events there are the PUSH SOURCE OF TRUTH, no checkboxes).
   ★ BUG-2 FIX: the 🚀 push button renders ONLY in the 'grid'
   context — pre-Apply rows are drafts, not stored events, so a
   push from the OCR modal bypassed the review-first flow. */

// Fault-class badges (the relay flag that operated).
const REMARKS_FAULT_BADGES = {
  oc:       { label: 'O/C',     cls: 'bg-amber-100 text-amber-800 border-amber-300' },
  ef:       { label: 'E/F',     cls: 'bg-rose-100 text-rose-800 border-rose-300' },
  ocef:     { label: 'O/C+E/F', cls: 'bg-violet-100 text-violet-800 border-violet-300' },
  ufr:      { label: 'UFR',     cls: 'bg-cyan-100 text-cyan-800 border-cyan-300' }, /* ★ T80: चौथी trip class */
  bd:       { label: 'B/D',     cls: 'bg-slate-200 text-slate-700 border-slate-300' },
  bdsd:     { label: 'B/D+S/D', cls: 'bg-red-100 text-red-800 border-red-300' },
  sd:       { label: 'S/D',     cls: 'bg-sky-100 text-sky-800 border-sky-300' },
  roasting: { label: 'ROSTR',   cls: 'bg-orange-100 text-orange-800 border-orange-300' }, /* T79 rename */
  cap:      { label: 'CAP',     cls: 'bg-teal-100 text-teal-800 border-teal-300' },
};

// Outage CAUSE badges (Directive 3): weather (तेज हवा व वर्षा / आंधी) →
// Emergency Rostering, UFR Testing → Scheduled Rostering. Shown
// alongside the fault badge — the cause never replaces the fault class.
const REMARKS_OUTAGE_BADGES = {
  'Emergency Rostering': {
    label: 'EMG ROSTER',
    cls: 'bg-indigo-100 text-indigo-800 border-indigo-300',
    title: 'मौसम के कारण आउटेज (तेज हवा व वर्षा / आंधी) — Emergency Rostering',
  },
  'Scheduled Rostering': {
    label: 'SCH ROSTER',
    cls: 'bg-cyan-100 text-cyan-800 border-cyan-300',
    title: 'UFR Testing — Scheduled Rostering',
  },
};

// Cascade lifecycle badge (Directive 4): Trip → tried again (B/D) →
// S/D taken → S/D returned was merged into ONE continuous event
// from the INITIAL trip to the FINAL restoration.
const CASCADE_BADGE = {
  label: 'CASCADE',
  cls: 'bg-fuchsia-100 text-fuchsia-800 border-fuchsia-300',
  title: 'Trip → B/D → S/D lifecycle — एक ही continuous outage में merge हुआ (startTime = पहली trip, endTime = आखिरी supply return)',
};

export default function RemarksEventsPanel({
  remarks,
  included,
  onToggleIncl,
  scanDate,
  // TIER33 human-review extensions (all optional — the panel works
  // exactly as before when omitted):
  editable = false,       // show ✏️ on each row (fix AI misreads)
  onEditEvent,            // (index, canonicalEv) => void
  onRemoveEvent,          // (index) => void — shows 🗑 per row
  onAddEvent,             // (canonicalEv) => void — shows the "+ हाथ से" button
  showInclude = true,     // false → grid push panel (no checkboxes)
  onPushEventEdited,      // (index, canonicalEv) => void — VerifyModal ✏️ write-back
}) {
  const events = Array.isArray(remarks?.events) ? remarks.events : [];
  const ufrWarnings = ufrFeederWarnings(events, scanDate);
  const parseError = remarks?.__error || null;
  const reviewWarnings = supplyReviewWarnings(remarks);
  const [bridgeEvent, setBridgeEvent] = useState(null);
  const [pushEvent, setPushEvent] = useState(null);
  const [pushIdx, setPushIdx] = useState(-1);
  const [editState, setEditState] = useState(null); // { idx, isNew }
  const [pendingRefresh, setPendingRefresh] = useState(0);
  /* ★ T107 बैच selection — gridMode में ☑ सब टिक करें → 🚀 चुनी
     हुई पुश: सारी entries बारी-बारी background में push+restore। */
  const [sel, setSel] = useState(() => new Set());
  const [batchActive, setBatchActive] = useState(() => {
    const s = snapshot();
    return s.phase === 'running' || s.phase === 'paused';
  });
  useEffect(() => subscribe((s) => {
    setBatchActive(s.phase === 'running' || s.phase === 'paused');
  }), []);
  /* scanDate/events बदलने पर पुरानी selection reset — stale index
     नई list पर ग़लत entry न चुन ले। */
  useEffect(() => { setSel(new Set()); }, [scanDate, events.length]);
  if (events.length === 0 && !parseError && reviewWarnings.length === 0) return null;

  const agents = Array.isArray(remarks?.__agents) ? remarks.__agents : [];
  const okAgents = agents.filter(a => a.status === 'ok' || a.status === 'single');
  const perfectAgents = agents.filter(a => a.status === 'ok' && a.perfect);

  const saveEdit = (canonicalEv) => {
    const { idx, isNew } = editState || {};
    setEditState(null);
    if (isNew) onAddEvent?.(canonicalEv);
    else if (typeof idx === 'number') onEditEvent?.(idx, canonicalEv);
  };

  const gridMode = !showInclude;

  /* ★ T107 बैच selection helpers */
  const eligibleIndices=events.map((ev,i)=>isCapacitorOutage(ev)||ev.requiresFaultChoice||ev.faultType==='unknown'?-1:i).filter(i=>i>=0);
  const allSelected = eligibleIndices.length > 0 && eligibleIndices.every(i=>sel.has(i));
  const toggleAll = () => {
    setSel(allSelected ? new Set() : new Set(eligibleIndices));
  };
  const toggleSel = (i) => {
    setSel((prev) => {
      const n = new Set(prev);
      if (n.has(i)) n.delete(i); else n.add(i);
      return n;
    });
  };
  /* 🚀 बैच — confirm के बाद सारी entries बारी-बारी AppSavy पर
     (outage → verify → wait → restoration), पूरा process
     background में — floating card पर live progress। */
  const launchBatch = () => {
    const picked = filterAppSavyJobs([...sel].sort((a,b)=>a-b).map(i=>({kind:'event',ev:events[i],scanDate}))).map(j=>j.ev);
    if (picked.length === 0) return;
    const withEnd = picked.filter(hasRecordedRestoration).length;
    const estMins = Math.max(1, Math.round((withEnd * 1.5 + (picked.length - withEnd) * 0.5) * 10) / 10);
    if (!confirm(`🚀 ${picked.length} entries AppSavy पर बारी-बारी पुश होंगी:\n` +
      `  • ${withEnd} की outage + restoration (दोनों)\n` +
      (picked.length - withEnd > 0 ? `  • ${picked.length - withEnd} की सिर्फ़ outage (restoration बाद में, Pending सूची में)\n` : '') +
      `\nसारा process BACKGROUND में चलेगा — आप बाक़ी काम करते रहें।\n` +
      `अनुमानित समय ~${estMins} मिनट (हर entry में मानव-जैसी प्रतीक्षा + server-verify शामिल है)।\n` +
      `अंत में सबका पूरा विवरण (✓/⚠/✗ + Outage IDs) मिलेगा।\n\nशुरू करें?`)) return;
    const r = startBatch(picked.map((ev) => ({ kind: 'event', ev, scanDate })),
      { label: `AppSavy बैच — ${picked.length} entries` });
    if (!r.ok && r.reason === 'busy') alert('पहले वाली बैच अभी चल रही है — उसके पूरा होने का इंतज़ार करें (नीचे-दाएँ card देखें)।');
    setSel(new Set());
  };

  return (
    <div className={`border rounded-xl p-3 ${gridMode ? 'bg-emerald-50 border-emerald-300' : 'bg-teal-50 border-teal-300'}`}>
      {reviewWarnings.length > 0 && <div role="alert" data-supply-missing-details className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950">
        <b>⚠ अधूरी / जाँचने वाली entries ({reviewWarnings.length})</b>
        <ul className="list-disc pl-4 mt-2 space-y-2">{reviewWarnings.map((warning,i)=><li key={i}>{warning}</li>)}</ul>
      </div>}
      {showInclude&&events.some((_,i)=>!included?.[i])&&<div data-supply-excluded className="text-xs rounded-lg bg-white p-2 mb-3">
        <b>अभी रिपोर्ट में शामिल नहीं:</b> {events.filter((_,i)=>!included?.[i]).map(ev=>`${supplyEquipmentLabel(ev.feederId)} ${ev.startTime||'?'}–${ev.endTime||'?'}`).join(' · ')}। जाँचकर tick करें या सही करें।
      </div>}
      {ufrWarnings.length > 0 && <div role="alert" data-testid="ufr-feeder-warning" className="mb-3 rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm text-amber-950">
        <b>⚠ UFR — चार फीडरों का मिलान</b>
        {ufrWarnings.map(w => <p key={w.key} className="mt-1">{w.message}</p>)}
        <p className="mt-1 text-xs">चेतावनी से कोई event, समय या ट्रिप की गिनती अपने आप नहीं जोड़ी जाती।</p>
      </div>}
      <div className={`font-bold text-xs mb-1 ${gridMode ? 'text-emerald-900' : 'text-teal-900'}`}>
        {gridMode ? (
          <>🚀 Push के लिए reviewed events — {events.length} (सिर्फ़ यही data AppSavy जाएगा)</>
        ) : (
          <>⚡ टिप्पणी से Trippings / Fault Events — {events.length} मिले</>
        )}
        {okAgents.length > 0 && !gridMode && (
          <span className="ml-1 font-normal text-teal-700">
            ({okAgents.length} reader से मसौदा; फोटो से जाँचें)
          </span>
        )}
        {onAddEvent && (
          <button data-touch-action
            type="button"
            onClick={() => setEditState({ idx: null, isNew: true })}
            className="ml-2 text-[10px] font-bold rounded px-1.5 py-0.5 border bg-white text-sky-700 border-sky-300 hover:bg-sky-50 align-middle"
            title="AI के बिना हाथ से नया event जोड़ें — OCR miss / अलग entry के लिए"
          >+ ✏️ हाथ से</button>
        )}
        {/* ★ T107: ☑ सब टिक करें + 🚀 चुनी हुई पुश (N) — बैच upload */}
        {gridMode && events.length > 0 && (
          <span className="mt-2 flex flex-wrap items-center gap-2">
            <button data-touch-action
              type="button"
              onClick={toggleAll}
              disabled={batchActive}
              className="text-[10px] font-bold rounded px-1.5 py-0.5 border bg-white text-emerald-700 border-emerald-300 hover:bg-emerald-100 disabled:opacity-40"
              title="सारी entries एक साथ चुनें / चयन हटाएँ"
            >{allSelected ? '☐ सब हटाओ' : '☑ सब टिक करें'}</button>
            <button data-touch-action
              type="button"
              onClick={launchBatch}
              disabled={sel.size === 0 || batchActive}
              className="text-[10px] font-bold rounded px-1.5 py-0.5 border bg-emerald-600 text-white border-emerald-700 hover:bg-emerald-700 disabled:opacity-40"
              title={batchActive
                ? 'पहले वाली बैच अभी चल रही है — पूरा होने पर नई शुरू होगी'
                : `टिक की हुई ${sel.size} entries AppSavy पर बारी-बारी पुश + restore — background में`}
            >🚀 चुनी हुई पुश ({sel.size})</button>
          </span>
        )}
      </div>
      <InfoDisclosure label="रीडिंग की समीक्षा और चिह्नों का अर्थ" className={`mb-2 ${gridMode ? 'text-emerald-800' : 'text-teal-800'}`}>
        {gridMode ? (
          <>✏️ से event सुधार सकते हैं (बॉक्स भी फिर भरेंगे) · 🗑 से हटाएँ · 🚀 से AppSavy पुश करें —
          पुश से पहले एक बार फिर review + सुधार का मौका मिलेगा · ✎ = operator ने सुधारा/जोड़ा ·
          बॉक्सों में हाथ से किया बदलाव event नहीं बदलता (push इन्हीं events से होता है).</>
        ) : (
          <>Apply करने पर ये Supply Position के O/C · E/F · O/C+E/F और Major Downtime बॉक्स में भरेंगे।
          सभी OCR events चुने हुए हैं; हटाने के लिए अनचेक करें। ⚠ = कम भरोसा (एक ही AI ने पढ़ा / relay flags में मतभेद)।
          ✏️ = गलत पढ़ा है तो पहले सुधारें (बुरी handwriting की गलती यहीं ठीक होती है)।
          एक ही वक़्त पर कई फिडर = हर फिडर का अलग event (same minutes)। EMG/SCH ROSTER = मौसम/UFR वाली आउटेज।
          CASCADE = Trip → B/D → S/D का पूरा lifecycle एक ही continuous outage।
          ∑ = AI की गिनती गलत थी (JS ने times से फिर गणना की)।
          ⇄ = start/end उलटे लगते हैं — फोटो से verify करें (AUDIT 04-Sep)। 0m = start = end, दोबारा जाँचें।
          Remark अब शॉर्ट code में (O/C Trip Dist End आदि) — (T) = Transmission → Transco End; मूल हस्तलेख tooltip में।</>
        )}
      </InfoDisclosure>
      {parseError && (
        /* ★ T103: पूरा कारण अब कटता नहीं (80 → 320 chars) — 12-Oct की
           स्क्रीनशॉट में असली वजह "undefined..." बनकर छिप गई थी। */
        <div className="text-[11px] text-slate-500 mb-2">
          टिप्पणी OCR अधूरा है। इसी फोटो से दोबारा प्रयास कर सकते हैं।
          <span className="block mt-1 mx-1 p-1.5 rounded bg-slate-50 border border-slate-100 font-mono text-[10px] text-slate-500 whitespace-pre-wrap">
            {String(parseError).slice(0, 320)}
          </span>
        </div>
      )}
      <div className="space-y-1">
        {events.map((ev, i) => {
          const badge = REMARKS_FAULT_BADGES[ev.faultType] ||
            { label: ev.faultType==='unknown'?'फ्लैग चुनें':ev.faultType, cls: 'bg-slate-100 text-slate-600 border-slate-300' };
          const needsFlag=ev.requiresFaultChoice||ev.faultType==='unknown';
          const mins = ev.isCapBank ? ev.runMins : ev.durationMins;
          const on = showInclude ? !!included[i] : true;
          const rowProps = {
            key: i,
            // ★ TIER35 row-overflow fix (owner report 07-Sep-2026: "push
            // button क्लिक करने योग्य नहीं / एडिट-कॉपी बटन पेज से बाहर"):
            // पहले row के अंत के बटन (🚀 सबसे आख़िर में था!) narrow
            // phone पर flex-line के बाहर खिसक जाते थे — दिखते ही नहीं,
            // tap तो दूर की बात। अब row लपेटता (flex-wrap) है और सारे
            // action बटन एक ml-auto क्लस्टर में हैं — जगह कम हो तो
            // अगली line पर जाकर भी हमेशा दिखते-tap होते हैं।
            className: `flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] rounded-lg px-2 py-1.5 border transition ${
              on ? (gridMode ? 'bg-white border-emerald-300' : 'bg-white border-teal-300')
                 : 'bg-slate-50 border-slate-200 opacity-70'
            }`,
          };
          const inner = (
            <>
              {needsFlag&&<button data-touch-action type="button" className="text-amber-900 bg-amber-100 rounded px-2 py-1" onClick={e=>{e.preventDefault();setEditState({idx:i,isNew:false})}}>⚠ {ev.feederName}: ट्रिप फ्लैग चुनें</button>}
              {showInclude && (
                <input
                  type="checkbox"
                  checked={on}
                  onChange={() => onToggleIncl(i)}
                  className="accent-teal-600 w-3.5 h-3.5 shrink-0"
                />
              )}
              {/* ★ T107: बैच पुश के लिए per-row selection (gridMode) */}
              {gridMode && !isCapacitorOutage(ev) && (
                <input
                  type="checkbox"
                  checked={sel.has(i)}
                  onChange={() => toggleSel(i)}
                  disabled={batchActive}
                  className="accent-emerald-600 w-3.5 h-3.5 shrink-0"
                  title="बैच पुश के लिए चुनें (🚀 चुनी हुई पुश)"
                />
              )}
              <span className="font-semibold text-slate-800 truncate min-w-[90px] max-w-[120px]" title={ev.feederName || ev.feederId}>
                {ev.feederName || ev.feederId}
              </span>
              <span className={`text-[9px] font-bold rounded px-1.5 py-0.5 border shrink-0 ${badge.cls}`}>{badge.label}</span>
              {ev.outageType && REMARKS_OUTAGE_BADGES[ev.outageType] && (
                <span
                  className={`text-[9px] font-bold rounded px-1.5 py-0.5 border shrink-0 ${REMARKS_OUTAGE_BADGES[ev.outageType].cls}`}
                  title={REMARKS_OUTAGE_BADGES[ev.outageType].title}
                >{REMARKS_OUTAGE_BADGES[ev.outageType].label}</span>
              )}
              {ev.cascade && (
                <span
                  className={`text-[9px] font-bold rounded px-1.5 py-0.5 border shrink-0 ${CASCADE_BADGE.cls}`}
                  title={`${CASCADE_BADGE.title}${ev.cascadeParts ? ` (${ev.cascadeParts} भाग merge हुए)` : ''}`}
                >{CASCADE_BADGE.label}{ev.cascadeParts ? ` ×${ev.cascadeParts}` : ''}</span>
              )}
              {ev.manuallyEdited && (
                <span
                  className="text-[9px] font-bold bg-white text-sky-700 rounded px-1 py-0.5 border border-sky-300 shrink-0"
                  title="operator ने हाथ से जाँच कर सुधारा / जोड़ा — AI नहीं, यही confirmed data है"
                >✎</span>
              )}
              <span className="tabular-nums text-slate-600 shrink-0">{ev.startTime || '?'}→{ev.endTime || '?'}</span>
              <span className="tabular-nums font-bold text-slate-800 shrink-0">{mins ?? '?'}m</span>
              {ev.timeEvidenceReason && !ev.manuallyEdited && <span className="w-full text-amber-800">{ev.timeEvidenceReason}</span>}
              {ev.confirmed && !ev.typeSplit ? (
                <span
                  className="text-[9px] font-bold bg-emerald-100 text-emerald-700 rounded px-1 py-0.5 shrink-0"
                  title={`≥2 AI readers agreed (${(ev.seenBy || []).join(', ')})`}
                >✓{(ev.seenBy || []).length}</span>
              ) : ev.manuallyEdited ? null : (
                <span
                  className="text-[9px] font-bold bg-amber-100 text-amber-700 rounded px-1 py-0.5 shrink-0"
                  title="low confidence — verify against the photo before including"
                >⚠</span>
              )}
              {ev.durationMismatch && (
                <span
                  className="text-[9px] font-bold bg-rose-100 text-rose-700 rounded px-1 py-0.5 shrink-0"
                  title="AI duration math गलत थी — JS ने times से फिर से गणना की"
                >∑</span>
              )}
              {/* AUDIT FIX (04-Sep-2026, MEDIUM): transposed start/end — the
                  duration is the AI's fallback, never a guessed 24h−2m. */}
              {ev.timeSwapSuspected && !ev.manuallyEdited && (
                <span
                  className="text-[9px] font-bold bg-rose-100 text-rose-700 rounded px-1 py-0.5 shrink-0 border border-rose-300"
                  title="start/end उलटे पढ़े गए लगते हैं (end, start से ≤30 मिनट पहले) — duration AI के अनुसार है, फोटो से दोबारा जाँचें"
                >⇄</span>
              )}
              {/* AUDIT FIX (MEDIUM): start == end was silently accepted as
                  0 minutes — now the operator verifies it. */}
              {ev.zeroDuration && (
                <span
                  className="text-[9px] font-bold bg-violet-100 text-violet-700 rounded px-1 py-0.5 shrink-0"
                  title="start = end (0 मिनट) — फोटो से verify करें"
                >0m</span>
              )}
              {/* SHORT-REMARK (owner spec 05-Sep-2026): the office's
                  standard code is the register language; the verbatim
                  AI quote stays in the tooltip for photo verification. */}
              {(ev.shortRemark || ev.remark) && (
                <span
                  className="text-slate-500 truncate hidden sm:inline"
                  title={ev.remark}
                >{ev.shortRemark || ev.remark}</span>
              )}
              {/* TIER33 (05-Sep-2026): ✏️ fix an AI misread BEFORE it fills
                  boxes / pushes — the human edit is canonical (JS recomputes
                  the duration, flags resolve). */}
              {/* ★ TIER35: सारे action बटन एक ही ml-auto क्लस्टर में —
                  flex-wrap row में जगह न मिले तो अगली line पर जाते
                  हैं, पर कभी स्क्रीन से बाहर नहीं (owner report:
                  "push button क्लिक करने योग्य नहीं" — बटन row के
                  अंत में होने के कारण narrow phone पर बाहर खिसकते थे)। */}
              <span className="w-full max-w-full flex flex-wrap items-center justify-end gap-2 sm:ml-auto sm:w-auto">
              {editable && (
                <button data-touch-action
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setEditState({ idx: i, isNew: false }); }}
                  className="shrink-0 text-[10px] font-bold rounded px-1.5 py-0.5 border bg-sky-50 text-sky-700 border-sky-300 hover:bg-sky-100"
                  title="गलत पढ़ा / उलटा समय / गलत फ़ीडर — यहीं सुधारें"
                >✏️ सुधारें</button>
              )}
              {/* TIER33: 🗑 remove a bogus event entirely (box re-syncs). */}
              {onRemoveEvent && (
                <button data-touch-action
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRemoveEvent(i); }}
                  className="shrink-0 text-[10px] font-bold rounded px-1.5 py-0.5 border bg-rose-50 text-rose-600 border-rose-300 hover:bg-rose-100"
                  title="यह event हटाएँ — बॉक्स भी फिर गणना होंगे"
                >🗑</button>
              )}
              {/* APPSAVY-BRIDGE-1 (05-Sep-2026): one-tap entry helper for the
                  government outage app. stopPropagation — the row <label>
                  toggles the include-checkbox; this button must NOT. */}
              <button data-touch-action
                type="button"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); setBridgeEvent(ev); }}
                className="shrink-0 text-[10px] font-bold rounded px-1.5 py-0.5 border bg-sky-50 text-sky-700 border-sky-300 hover:bg-sky-100"
                title="AppSavy (सरकारी ऐप) में इस event की entry के लिए — fields copy करके paste करें"
              >📱</button>
              {/* APPSAVY-TIER2-3 (05-Sep-2026): direct push to AppSavy server.
                  OTP login → session vault → formatted XML → server save.
                  ★ BUG-2 FIX (05-Sep-2026 full-audit round): 🚀 renders ONLY
                  in the grid push panel (gridMode = saved, reviewed events
                  = the push source of truth). Inside the OCR confirm modal
                  (pre-Apply) the event is still a DRAFT — not in the store —
                  so pushing from there created AppSavy entries with NO local
                  record (Apply+grid-push later = DUPLICATE on the server;
                  modal-cancel = the push left no trace at all). Owner's
                  review-first rule: the push button appears only after
                  Apply has saved the reviewed events. */}
              {gridMode && !isCapacitorOutage(ev) && (
                <button data-touch-action
                  type="button"
                  onClick={(e) => { e.preventDefault(); e.stopPropagation(); setPushEvent(ev); setPushIdx(i); }}
                  disabled={batchActive}
                  className="shrink-0 text-[10px] font-bold rounded px-1.5 py-0.5 border bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 disabled:opacity-40"
                  title={batchActive
                    ? 'बैच चल रही है — पूरी होने पर single push वापस आएगा'
                    : 'AppSavy में direct पुश करें — review के बाद एक tap में सेव हो जाएगी'}
                >🚀 Push</button>
              )}
              </span>
            </>
          );
          return showInclude
            ? <label {...rowProps} style={{ cursor: 'pointer' }}>{inner}</label>
            : <div {...rowProps}>
              {inner}</div>;
        })}
      </div>

      {/* AppSavy entry helper — opened per event via the 📱 button */}
      {bridgeEvent && (
        <AppSavyBridgeModal
          event={bridgeEvent}
          scanDate={scanDate}
          onClose={() => setBridgeEvent(null)}
        />
      )}

      {/* AppSavy Tier-2.3 direct push — opened per event via the 🚀 button.
          TIER33: onEventEdit wires the VerifyModal ✏️ back into THIS list,
          so a last-chance correction updates the source (store/grid), not
          just the one push. */}
      {pushEvent && (
        <AppSavyVerifyModal
          event={pushEvent}
          scanDate={scanDate}
          onEventEdit={onPushEventEdited ? (ev) => onPushEventEdited(pushIdx, ev) : undefined}
          onClose={() => { setPushEvent(null); setPushIdx(-1); setPendingRefresh(n => n + 1); }}
        />
      )}

      {/* TIER33: the shared event editor (✏️ row / + हाथ से) */}
      {editState && (
        <RemarkEventEditModal
          event={editState.isNew ? null : events[editState.idx]}
          onSave={saveEdit}
          onClose={() => setEditState(null)}
        />
      )}

      {/* Pending Restorations — outages pushed but restoration pending */}
      <AppSavyPendingRestorations refreshSignal={pendingRefresh} />
    </div>
  );
}

import React, { useState, useEffect, useCallback } from 'react';
import RemarkEventEditModal from './RemarkEventEditModal.jsx';

/* ─────────────────────────────────────────────────────────────
   AppSavyVerifyModal — Tier-2.3 Pre-Push Verification Dialog
   ─────────────────────────────────────────────────────────────
   Opened per event from RemarksEventsPanel (🚀 button).
   Shows exactly what will be sent, requires manual approval,
   then pushes via the verified AppSavy protocol.

   TIER33 (05-Sep-2026) — human-review flow (owner directive):
   • ✏️ सुधारें — the review fields are EDITABLE (feeder / class /
     times / remark). The push uses the CORRECTED draft; when
     onEventEdit is provided the fix also writes back to the
     source list (grid store / OCR preview), so the correction
     survives beyond this one push.
   • Push-time lazy login — Confirm works even without a session:
     ★ TIER38: the modal switches to an INLINE CAPTCHA CARD (portal
     protocol replica — no InAppBrowser, no plugin dependency, no
     SMS). userID + password come pre-filled from the vault; the
     operator types ONLY the captcha; the push then continues
     automatically.

   After a successful outage push (with no endTime or cancelled
   restoration), the item is saved to the Pending Restorations
   store so the operator can restore later. */

import {
  pushEventDual,
  ensureSessionReady,
  resolveDurationOptions,
} from '../lib/appsavyPush.js';
import { ensureValidSession } from '../lib/appsavyAutoLogin.js';
// ★ TIER38: push-time re-login = in-app captcha card (portal
// protocol replica) — InAppBrowser/plugin की जगह।
import AppSavyCaptchaCard from './AppSavyCaptchaCard.jsx';
// ★ TIER39: error-box में transport निदान — किस rung से request
// गई थी (native CapacitorHttp / community plugin / fetch)।
import { getLastTransport } from '../lib/appsavyHttp.js';
import { addPending } from '../lib/appsavyPendingStore.js';
import {hasRecordedRestoration,pendingOutageFields} from '../lib/appsavyOutagePolicy.js';
import { mapOutageType, formatAppSavyDate, formatAppSavyTime, pushRemarkText } from '../lib/appsavyBridge.js';

const PHASE_LABELS = {
  login:       'AppSavy में login हो रहा है …',
  outage:      'Outage entry भेजी जा रही है …',
  verify:      'Server पर entry की पुष्टि हो रही है …',
  wait:        'Restoration से पहले प्रतीक्षा …',
  restoration: 'Restoration भेजी जा रही है …',
  done:        'पूर्ण हुआ',
};

export default function AppSavyVerifyModal({ event, scanDate, onClose, onEventEdit }) {
  const [phase, setPhase]       = useState('review');
  const [progress, setProgress] = useState(null);
  const [result, setResult]     = useState(null);
  const [error, setError]       = useState(null);
  // ★ BUG-5 FIX: local pending-restoration record का save-fail push की
  // सफलता को "विफल" नहीं बना सकता — यह non-blocking चेतावनी है।
  const [pendingSaveWarn, setPendingSaveWarn] = useState(false);
  const [cancelFlag, setCancelFlag] = useState(false);
  const [needLogin, setNeedLogin] = useState(false);
  // TIER33: the push reads the DRAFT — ✏️ edits here are canonical
  // (operator-confirmed) and are what actually goes to the server.
  const [draft, setDraft]       = useState(() => (event ? { ...event } : event));
  const [editOpen, setEditOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const s = await ensureSessionReady();
      if (cancelled) return;
      if (s.state !== 'ready') setNeedLogin(true);
    })();
    return () => { cancelled = true; };
  }, []);

  /* ★ TIER38: the push itself, separated so the captcha login can
     call it again after capturing the session (auto-continue). */
  const runPush = useCallback(async () => {
    setPhase('pushing');
    setError(null);
    setResult(null);
    setCancelFlag(false);
    try {
      // Push the event (the operator-corrected DRAFT)
      const r = await pushEventDual(draft, scanDate, {
        onProgress: (p) => setProgress(p),
      });
      setResult(r);
      setPhase(r.ok ? 'done' : 'error');
      if (!r.ok) setError(r.message);

      // If outage was saved but restoration is pending → save to pending list
      // ★ FIX L6/M3-chain (05-Sep-2026 audit): outageId के बिना भी entry
      // रखो (unlinked) — pushRestorationOnly अब push के समय live
      // open-outage list से ID खोज लेता है। पहले `&& r.outageId` की
      // वजह से ID capture न होने पर local reminder कभी नहीं बनता था
      // और AppSavy में outage हमेशा खुली रह जाती थी।
      if (r.outageSaved && (r.pendingRestoration || r.cancelled)) {
        // ★ BUG-5 FIX (05-Sep-2026 full-audit round): यह local record-सेव
        // पहले main try के अंदर था — localforage fail होने पर सफल push भी
        // चरण 'error' में overwrite हो जाती थी → operator "पुश विफल" देखकर
        // दोबारा push कर देता था → AppSavy पर DUPLICATE outage। अब अलग try:
        // push का result जैसा है वैसा रहेगा; local save fail पर सिर्फ़
        // non-blocking चेतावनी (नीचे done-phase में)।
        try {
          await addPending({
            outageId: r.outageId || null,
            feederId: draft.feederId || null,
            feederName: draft.feederName || draft.feederId,
            scanDate,
            startTime: draft.startTime,
            ...pendingOutageFields(draft),
            // ★ SHORT-REMARK: the pending store keeps the office code
            // + the resolved end so the LATER restoration push derives
            // the same Dist/Transco remark the outage push used.
            remark: draft.shortRemark || draft.remark,
            restorationEnd: draft.restorationEnd || 'dist',
          });
        } catch (saveErr) {
          console.warn('[appsavy-verify] pending-restoration local save failed:',
            saveErr?.message || saveErr);
          setPendingSaveWarn(true);
        }
      }
    } catch (e) {
      setError(e?.message || String(e));
      setPhase('error');
    }
  }, [draft, scanDate]);

  const handleConfirm = useCallback(async () => {
    setPhase('pushing');
    setError(null);
    setResult(null);
    setProgress({ phase: 'login', message: 'Session check हो रहा है …' });
    try {
      // 1. Ensure valid session — ★ TIER38: browser नहीं खोलना —
      // stale हो तो 'login' phase में inline captcha card दिखेगा।
      const sess = await ensureValidSession({
        onProgress: (m) => setProgress({ phase: 'login', message: m }),
        stopBeforeBrowser: true,
      });
      if (sess.state !== 'ready') {
        setProgress(null);
        setPhase('login');
        return;
      }
      // 2. Session ready → push straight away
      await runPush();
    } catch (e) {
      setError(e?.message || String(e));
      setPhase('error');
    }
  }, [runPush]);

  if (!event || !draft) return null;

  const saveDraftEdit = (canonicalEv) => {
    setDraft(canonicalEv);
    setEditOpen(false);
    // write-back so the source list (grid store / OCR preview)
    // carries the SAME correction — not just this one push.
    onEventEdit?.(canonicalEv);
  };

  const ev = draft; // review rows read the draft
  const outageType = mapOutageType(ev);
  // ★ 07-Sep-2026 owner-incident fix: XML अब resolveDurationOptions
  // से असली duration भेजता है — review भी वही दिखाए (जो दिखेगा वही जाएगा)।
  const sentDur = resolveDurationOptions(ev);
  const hasRestoration = hasRecordedRestoration(ev);
  const wasEdited = !!ev.manuallyEdited;
  const remaining = progress?.remaining;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[92vh] flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-emerald-700 to-emerald-900 text-white px-4 py-3 rounded-t-2xl flex items-center justify-between shrink-0">
          <div>
            <div className="font-bold text-sm">🚀 AppSavy में पुश करें</div>
            <div className="text-emerald-200 text-[11px] truncate max-w-[260px]">
              {ev.feederName || ev.feederId} · {String(ev.faultType || '').toUpperCase()}
              {wasEdited && <span className="ml-1 text-sky-300" title="operator ने सुधारा — यही confirmed data जाएगा">✎</span>}
            </div>
          </div>
          <button data-touch-action onClick={onClose} className="text-emerald-200 hover:text-white text-xl leading-none">✕</button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-auto p-3 space-y-2">

          {needLogin && phase === 'review' && (
            /* ★ TIER38: review के वक़्त ही session गायब → यहीं
               login कर लो (portal protocol, सिर्फ़ captcha) —
               Confirm दबाने पर भी यही card आएगा। */
            <AppSavyCaptchaCard
              compact
              onSessionCaptured={async () => {
                setNeedLogin(false);
              }}
            />
          )}

          {phase === 'review' && (
            <>
              <p className="text-[10px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5">
                नीचे देखें — ये data सीधे AppSavy सर्वर पर जाएगी। एक बार भी गलत
                हो तो <b>✏️ सुधारें</b> दबाकर पहले ठीक करें — सुधार यहीं से भेजा जाएगा
                और आपकी events सूची में भी सेव होगा।
              </p>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[10px] text-slate-500">
                <b>Fixed:</b> TNE GORAKHPUR → ETC GORAKHPUR → ETD-II → 132 KV KAURIRAM
              </div>

              <ReviewRow label="Feeder"       value={ev.feederName || ev.feederId} />
              <ReviewRow label="Outage Type"  value={outageType || '—'} warn={!outageType} />
              <ReviewRow label="Outage Date"  value={formatAppSavyDate(scanDate)} />
              <ReviewRow label="Start Time"   value={formatAppSavyTime(ev.startTime)} />
              <ReviewRow label="End Time"     value={hasRestoration ? formatAppSavyTime(ev.endTime) : '— (अभी बिजली वापस नहीं)'} />
              {/* ★ 07-Sep-2026 OWNER-INCIDENT FIX: पहले यहाँ "0 h / 15 m
                  (portal option-id)" दिखता था क्योंकि XML हमेशा hardcoded
                  0/15 भेजता था (Tier-2.6 की ग़लत धारणा — captured 0/15 को
                  "option-id constant" समझ लिया गया था; असल में वह उस entry
                  की 15-min अवधि थी)। 06:30→06:35 (00:05) वाली entry पोर्टल
                  पर 00:15 दिख गई (owner-reported)। Live-probe (Event=0,
                  AC 209806/209803 + 210540/210541) से proof: duration
                  dropdowns LITERAL values लेते हैं (H 0-24, M 0-60 हर
                  मिनट)। अब XML computed duration भेजता है और review भी
                  वही दिखाता है — जो दिखेगा वही जाएगा। */}
              <ReviewRow label="Duration (भेजा जाएगा)" value={`${sentDur.hour} h / ${sentDur.min} m`} />
              {ev.durationMins == null && hasRestoration && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-[10px] text-slate-500 leading-snug">
                  ℹ Logsheet में अवधि लिखी नहीं — start/end समय से computed
                  ({sentDur.hour}h {sentDur.min}m) भेजा जा रहा है।
                </div>
              )}
              {ev.durationMins == null && !hasRestoration && (
                <div className="bg-amber-50 border border-amber-200 rounded-lg px-2 py-1.5 text-[10px] text-amber-700 leading-snug">
                  ⚠ Duration अनजान (restoration time भी नहीं) — portal पर
                  0 h / 15 m जाएगा; बाद की restoration entry सही अवधि
                  भेजेगी। अगर अवधि पता है तो ✏️ सुधारें।
                </div>
              )}
              {/* ★ SHORT-REMARK (owner spec 05-Sep-2026): review
                  shows EXACTLY what the XML will carry — the office's
                  standard short code; the verbatim handwritten quote
                  rides along as evidence for cross-checking. */}
              <ReviewRow label="Remarks (भेजा जाएगा)" value={pushRemarkText(ev) || '—'} />
              {String(ev.remark || '').trim() &&
                String(ev.remark).trim() !== pushRemarkText(ev) && (
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-2 py-1.5 text-[10px] text-slate-500 leading-snug">
                  मूल टिप्पणी (फोटो से मिलाएँ): “{String(ev.remark).trim().slice(0, 80)}”
                </div>
              )}

              {wasEdited && (
                <div className="bg-sky-50 border border-sky-200 rounded-lg px-2 py-1.5 text-[10px] text-sky-800 leading-snug">
                  ✎ operator-सुधारा हुआ event — OCR का नहीं, यही confirmed data सर्वर जाएगा।
                </div>
              )}

              {hasRestoration && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1.5 text-[11px] text-emerald-800">
                  ✓ Restoration के साथ dual-push होगा — outage तुरंत, restoration 30–90s बाद।
                </div>
              )}
              {!hasRestoration && (
                <div className="bg-violet-50 border border-violet-200 rounded-lg px-2 py-1.5 text-[11px] text-violet-800">
                  ℹ बिजली वापस आने पर "Pending Restorations" सूची से restoration पुश करें।
                </div>
              )}
            </>
          )}

          {phase === 'login' && (
            <div className="space-y-2">
              <div className="text-center text-sm font-bold text-sky-800">
                🔐 AppSavy login ज़रूरी — session expire हो गई
              </div>
              <div className="text-[11px] text-slate-600 text-center leading-snug">
                userID + password भरे मिलेंगे — सिर्फ़ captcha टाइप करें।<br/>
                Login होते ही push अपने आप आगे बढ़ जाएगा।
              </div>
              <AppSavyCaptchaCard
                compact
                onSessionCaptured={async () => {
                  // session fresh → push auto-continue
                  setNeedLogin(false);
                  await runPush();
                }}
              />
              <div className="flex justify-center gap-2 pt-1">
                <button data-touch-action onClick={() => setPhase('review')} className="btn-ghost text-xs">
                  ↩ वापस जाएँ
                </button>
              </div>
            </div>
          )}

          {phase === 'pushing' && (
            <div className="text-center py-6 space-y-3">
              <div className="inline-block w-12 h-12 border-4 border-emerald-200 border-t-emerald-600 rounded-full animate-spin"></div>
              <div className="text-sm font-semibold text-slate-800">
                {PHASE_LABELS[progress?.phase] || 'प्रोसेसिंग …'}
              </div>
              {progress?.message && (
                <div className="text-xs text-slate-600">{progress.message}</div>
              )}
              {typeof remaining === 'number' && remaining > 0 && (
                <div className="text-2xl font-bold text-emerald-700 tabular-nums">{remaining}s</div>
              )}
            </div>
          )}

          {phase === 'done' && result && (
            <div className="text-center py-6 space-y-3">
              <div className="text-5xl">✅</div>
              <div className="text-sm font-bold text-emerald-700">पुश सफल!</div>
              <div className="text-xs text-slate-600 space-y-1">
                {result.outageSaved && (
                  <div className={result.verified === false ? 'text-amber-700' : ''}>
                    {result.verified === false ? '⚠ Outage Entry — पुश पर server-verify नहीं हो सकी' : '✓ Outage Entry (Form 13904) सेव + server-verify हुई'}
                  </div>
                )}
                {result.restorationSaved && (
                  <div className={result.restorationVerified === false ? 'text-amber-700' : ''}>
                    {result.restorationVerified === false ? '⚠ Restoration — पुश पर server-verify नहीं हो सकी' : '✓ Restoration (Form 13923) सेव + server-verify हुई'}
                  </div>
                )}
                {result.pendingRestoration && !pendingSaveWarn && <div className="text-violet-700">↩ Pending Restorations में जोड़ी गई</div>}
                {result.outageId && <div className="text-[10px] text-slate-400">Outage ID: {result.outageId} — portal पर सत्यापित कर सकते हैं</div>}
              </div>
              {/* ★ BUG-5 FIX: local pending-record save fail = चेतावनी,
                  error नहीं — outage सर्वर पर सेव है, बस restoration
                  reminder इस device पर नहीं बना। */}
              {pendingSaveWarn && (
                <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-2 text-left leading-snug">
                  ⚠ Outage AppSavy पर सेव हो गई है, पर "Pending Restorations"
                  सूची इस device पर सेव नहीं हो पाई (लोकल storage त्रुटि)।
                  बिजली वापस आने पर restoration भूलने से बचें — AppSavy
                  portal की open-outage सूची से भी देख/दर्ज कर लें।
                </div>
              )}
            </div>
          )}

          {phase === 'error' && (
            <div className="text-center py-6 space-y-3">
              <div className="text-5xl">⚠</div>
              <div className="text-sm font-bold text-rose-700">पुश विफल</div>
              <div className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded p-2">
                {error || 'अज्ञात त्रुटि'}
              </div>
              {/* ★ TIER41: session-expire विफलता पर यहीं एक-tap login —
                  ऑपरेटर को modal बंद करके Settings तक जाना न पड़े।
                  Login होते ही push अपने आप फिर चलेगा। */}
              {result?.needLogin && (
                <div className="space-y-2 text-left">
                  <div className="text-[11px] text-slate-600 text-center leading-snug">
                    नीचे captcha login करें — login होते ही push अपने आप फिर शुरू होगा।
                  </div>
                  <AppSavyCaptchaCard
                    compact
                    onSessionCaptured={async () => {
                      setNeedLogin(false);
                      await runPush();
                    }}
                  />
                </div>
              )}
              {/* ★ TIER39: transport निदान — "Failed to fetch" दिखे तो
                  यही line बताती है कि request किस रास्ते गई थी।
                  via=fetch + native APK ⇒ पुराना/टूटा build — नया APK लें;
                  via=capacitor-http ⇒ असली network error का message ऊपर। */}
              {(() => {
                const lt = getLastTransport();
                return lt?.via ? (
                  <div className="text-[10px] text-slate-500">
                    transport: <b>{lt.via}</b>
                    {lt.at ? ` · ${new Date(lt.at).toLocaleTimeString('en-IN')}` : ''}
                    {String(lt.via).startsWith('fetch') && /fetch/i.test(error || '') && (
                      <span className="text-rose-600"> — web-fetch से गई: APK नया build करें (TIER39+ zip)</span>
                    )}
                  </div>
                ) : null;
              })()}
              {result?.outageSaved && (
                <div className="text-[11px] text-emerald-700">
                  पर Outage Entry पहले ही सेव हो चुकी थी।
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-3 py-2.5 border-t border-slate-100 flex items-center gap-2 shrink-0">
          <div className="text-[9px] text-slate-400 leading-tight mr-auto">
            Tier-2.3 · Verified protocol · Supabase shared session
          </div>
          {phase === 'review' && (
            <>
              <button data-touch-action onClick={onClose} className="btn-ghost text-xs">बंद करें</button>
              {/* TIER33: last-chance edit — the fix is canonical and
                  write-backs to the source list via onEventEdit. */}
              <button data-touch-action
                onClick={() => setEditOpen(true)}
                className="btn bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg px-3 py-1.5"
              >✏️ सुधारें</button>
              <button data-touch-action
                onClick={handleConfirm}
                disabled={!outageType}
                className="btn-primary bg-emerald-600 hover:bg-emerald-700 text-xs disabled:opacity-50"
                title={needLogin ? 'Confirm दबाते ही login शुरू होगा (captcha टाइप करना होगा)' : 'AppSavy सर्वर पर भेजें'}
              >Confirm &amp; Send →</button>
            </>
          )}
          {(phase === 'done' || phase === 'error') && (
            <button data-touch-action onClick={onClose} className="btn-primary bg-emerald-600 hover:bg-emerald-700 text-xs">
              बंद करें
            </button>
          )}
        </div>

        {/* TIER33: shared editor — pushes read the corrected draft */}
        {editOpen && (
          <RemarkEventEditModal
            event={draft}
            onSave={saveDraftEdit}
            onClose={() => setEditOpen(false)}
          />
        )}
      </div>
    </div>
  );
}

function ReviewRow({ label, value, warn }) {
  return (
    <div className={`flex items-center gap-2 rounded-lg px-2.5 py-2 border text-xs ${
      warn ? 'bg-rose-50 border-rose-200' : 'bg-slate-50 border-slate-200'
    }`}>
      <span className="w-[110px] shrink-0 text-slate-600">{label}</span>
      <span className="flex-1 font-semibold text-slate-800 truncate" title={value}>{value}</span>
    </div>
  );
}

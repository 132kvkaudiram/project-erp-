import InfoDisclosure from './InfoDisclosure.jsx';
import ExportMenu from './ExportMenu.jsx';
import { takeSheetPhoto } from '../lib/sheetCamera.js';
import {supplyEquipmentLabel} from '../lib/supplyReviewWarnings.js';
import PhotoSourceSheet from './PhotoSourceSheet.jsx';
import {saveOcrScan,loadOcrScan} from '../lib/ocrScanStore.js';
import {prepareRemarksPhoto} from '../lib/remarksPhoto.js';
import {deskewPhotoDataUri} from '../lib/photoDeskew.js';
import {OCR_LABELS} from '../lib/ocrProviderPolicy.js';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import TimeInput from './TimeInput.jsx';
import ImageCropModal from './ImageCropModal.jsx';
import RemarksEventsPanel from './RemarksEventsPanel.jsx';
import { SUPPLY_FEEDERS } from '../config/supplyFeeders.js';
// ★ v1.3.98 (owner rule 15-Nov-2026): बिना Save का बदलाव सिर्फ़ session-draft
// में — सेव/सिंक सिर्फ़ 💾 Save बटन से।
import { getDraft, setDraft, clearDraft, CLOUD_APPLIED_EVENT } from '../lib/drafts.js';
import {exportSupplyReport} from '../lib/supplyExport.js';
import { resizeImageToBase64, normalizeOrientationForOcr, warmupGeminiConnection, assessPhotoQuality, APP_VERSION,getOcrProvider,setOcrProvider } from '../lib/ocr.js';
import {OCR_SCAN_PROVIDERS} from '../lib/ocrProviderSelection.js';
import {
  getSupplyDay,
  saveSupplyDay,
  pushSupplyDay,
  emptySupplyRecord,
  computeSupplyFromDowntime,
  hhmToMins,
  minsToHHMM,
  normalizeBdType,
} from '../lib/supplyDb.js';
// LogsheetRemarksParser — the DEDICATED Trip/B-D/S-D/roasting OCR
// camera (owner directive 04-Sep-2026): this tab has its OWN camera
// that photographs ONLY the टिप्पणी/remarks fault section and runs
// a remarks-only AI prompt (the Daily Entry camera reads ONLY meter
// numbers now, so neither AI confuses the two log sections). The
// confirmed events land in the boxes via the SAME patch + handoff
// contract (remarkEventsToSupplyPatch / localStorage / window event)
// the earlier Daily-Entry-side flow used.
import {
  parseLogsheetRemarks,
  remarkEventsToSupplyPatch,
  PENDING_REMARKS_EVENTS_KEY,
  REMARKS_EVENTS_EVENT,
} from '../lib/remarksParser.js';
// TIER33 (05-Sep-2026): the per-date CONFIRMED events store — the
// single source of truth the AppSavy push reads (owner's human-review
// flow: AI OCR drafts, the operator corrects/approves, only reviewed
// events ever reach the government server).
import {
  getRemarkEventsForDate,
  saveRemarkEventsForDate,
  applyOcrEventsForDate,
} from '../lib/remarksEventsStore.js';
import RemarkEventEditModal from './RemarkEventEditModal.jsx';
// SHARED OCR telemetry UI (05-Sep-2026): the टिप्पणी confirm modal
// renders the SAME per-racer scorecard the Daily Entry readings
// modal shows (PERFECT / PARTIAL / TIMEOUT / ERROR per racer), and
// the Last AI Scan Report card below the push card lets the owner
// audit the last scan AFTER the modal is closed — previously ONLY
// the Daily-Entry camera persisted a report, so the owner's
// Settings check found nothing.
import AgentReportPanel from './AgentReportPanel.jsx';
// TIER34.2 (चरण 4 Review Speed): photo cross-check zoom in the
// टिप्पणी confirm modal too — same shared viewer as the readings
// camera (pinch / double-tap / +− buttons, full-screen).
import ZoomableImage from './ZoomableImage.jsx';
// TIER34.2 (चरण 4 Review Speed): rolling 20-scan history — every
// टिप्पणी-camera scan also lands in the 'ocrScanHistory' ring buffer
// (readings camera does the same in DailyEntry), so the Last AI Scan
// Report card can show the last-20 trend, not just one snapshot.
import { pushScanReport } from '../lib/scanHistory.js';
import { pushScanLog, collectNetInfo } from '../lib/scanLog.js'; /* ★ T88: हर scan का log + ★ T103 नेट snapshot */
/* ★ T103: OCR इश्यू — ऐप में + ऑनलाइन दर्ज (owner directive 13-Oct) */
import { recordOcrIssue } from '../lib/ocrIssues.js';
// APPSAVY MOVE (05-Sep-2026 owner directive): "appsavy वाला सारा
// काम Supply Position वाले tab में होना चाहिए था" — login card
// (OTP भेजें / Business API Test / दोबारा login / push-session)
// अब 🚀 push card के ठीक ऊपर रहता है; Settings में सिर्फ़ pointer note है।
import AppSavySettings from './AppSavySettings.jsx';
import {
  todayDDMMYYYY,
  prettyDate,
  weekdayHi,
  ddmmyyyyToInput,
  inputToDDMMYYYY,
  prevDay,
  nextDay,
} from '../lib/dateUtils.js';

/* ─────────────────────────────────────────────────────────────
   SUPPLY POSITION — Daily Zero-Typing Entry Page
   ───────────────────────────────────────────────────────────── */

export default function SupplyPosition({ station, onSaved }) {
  const [date, setDate]       = useState(todayDDMMYYYY());
  const [record, setRecord]   = useState(null);
  const [toast, setToast]     = useState(null);
  const [saving, setSaving]   = useState(false);
  const [copied, setCopied]   = useState(false);
  const [isDirty, setIsDirty] = useState(false);  // tracks unsaved changes
  // ★ v1.3.98: auto-save समाप्त — status अब dirty/saving/saved/synced/failed बताता है
  const [autoStatus, setAutoStatus] = useState('idle');
  const dirtyRef = useRef(false); // listener closures इसी से पढ़ते हैं
  dirtyRef.current = isDirty;
  const recordRef = useRef(null); // latest record reference
  recordRef.current = record; // keep ref in sync (MUST be after useRef declaration)
  // ★ v1.3.98: खुली तारीख़ पर cloud से नया सेव आया और फॉर्म dirty है → banner
  const [cloudNewer, setCloudNewer] = useState(false);
  const [imgSharing, setImgSharing] = useState(false); // image generation in-progress

  /* ── Load ───────────────────────────────────────────────── */
  const loadSeqRef = useRef(0); // guards loadDay against stale async responses
  const loadDay = useCallback(async (d) => {
    // BUGFIX (01-Sep-2026): rapid date flips could interleave two async
    // getSupplyDay responses — the OLDER one resolving last would render
    // day A's record under day B's date, and subsequent edits were saved
    // under the WRONG date key. A sequence number now discards superseded
    // responses.
    const seq = ++loadSeqRef.current;
    // ★ v1.3.98: session draft पहले — बिना Save छोड़ा काम इसी session में
    // लौट आए; ऐप रीस्टार्ट पर draft नहीं बचता, सिर्फ़ सेव किया डेटा दिखता है।
    const draft = getDraft('supply', d);
    const existing = draft?.record || await getSupplyDay(d);
    if (loadSeqRef.current !== seq) return; // superseded by a newer load
    setRecord(existing || emptySupplyRecord(d));
    setIsDirty(!!draft);
    setAutoStatus(draft ? 'typing' : 'idle');
    setCloudNewer(!!draft?.cloudNewer);
  }, []);

  useEffect(() => { loadDay(date); }, [date, loadDay]);

  /* ── TIER33: saved CONFIRMED events for the viewed date (push source) ──
     Loaded from the remarks-events store on every date change; edited
     live by the grid-page panel handlers below. */
  const [dateEvents, setDateEvents] = useState([]);
  const dateEventsRef = useRef([]);
  dateEventsRef.current = dateEvents; // latest list for handlers
  useEffect(() => {
    let cancelled = false;
    const refresh=()=>getRemarkEventsForDate(date).then(rec=>{if(!cancelled)setDateEvents(rec?.events||[])}).catch(()=>{});
    refresh();window.addEventListener('kauriram-remarks-record-changed',refresh);
    return()=>{cancelled=true;window.removeEventListener('kauriram-remarks-record-changed',refresh)};
  },[date]);
  const [gridAddEvent, setGridAddEvent] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // ---------- ★ v1.3.98: dirty marker (auto-save समाप्त) ----------
  // Owner rule: बिना Save दबाए कोई सेव/सिंक नहीं। नाम `scheduleAutoSave`
  // जानबूझकर बरकरार रखा है ताकि सारे मौजूदा call-sites (updateFeeder /
  // applyRemarksPatch / resyncEventsToGrid / OCR-apply…) और source-pinning
  // regression-test बिना छेड़े चलते रहें — अब यह सिर्फ़ फॉर्म को dirty
  // मार्क करता है; commit सिर्फ़ 💾 Save बटन से होता है।
  const scheduleAutoSave = useCallback(() => {
    setIsDirty(true);
    setAutoStatus('typing');
  }, []);

  // ---------- Flush pending auto-save (date change + unmount) ----------
  // BUGFIX (01-Sep-2026 — "daily tripping isn't getting saved"):
  //   The debounce timer previously read `recordRef.current` at FIRE time
  //   with no date guard. If the operator entered tripping counts and
  //   switched the DATE before the 800ms debounce expired, loadDay() had
  //   already swapped `record` to the NEW day — the timer then saved the
  //   new day's unchanged record and the freshly-typed tripping counts
  //   were SILENTLY DROPPED.
  //
  //   Fix: whenever the date changes (or the component unmounts — the
  //   [date] cleanup covers BOTH cases), a pending save is flushed
  //   IMMEDIATELY for the record that was actually being edited, BEFORE
  //   loadDay swaps the record. The fire-time date guard above then makes
  //   the timer race-proof as well.
  const recordDateRef = useRef(null);          // date of the loaded record
  recordDateRef.current = record?.date || null; // kept in sync every render

  // ★ v1.3.98: date बदलने / tab छोड़ने पर अब IndexedDB-सेव नहीं — dirty
  // है तो सिर्फ़ session-draft में रखो (Save दबाना ही commit है)।
  const flushPendingAutoSave = useCallback(() => {
    const rec = recordRef.current;
    if (rec && dirtyRef.current) setDraft('supply', rec.date, rec);
  }, []);

  useEffect(() => {
    return () => { flushPendingAutoSave(); };
  }, [date, flushPendingAutoSave]);

  // ★ v1.3.98 "सबके फोन पर सिंक": cloud pull ने खुली ही तारीख़ पर नया सेव
  // लगाया → dirty नहीं है तो चुपचाप live reload; dirty है तो फॉर्म न छेड़ो,
  // banner दिखाओ (Save दबाने पर यह फोन ऊपर लिख देगा, ↺ से cloud वाला लोड)।
  useEffect(() => {
    const onCloudApplied = (e) => {
      if (e?.detail?.store !== 'supply') return;
      const dates = e?.detail?.dates || [];
      if (!dates.includes(recordDateRef.current)) return;
      if (dirtyRef.current) { setCloudNewer(true); return; }
      loadDay(recordDateRef.current).catch(() => {});
    };
    window.addEventListener(CLOUD_APPLIED_EVENT, onCloudApplied);
    return () => window.removeEventListener(CLOUD_APPLIED_EVENT, onCloudApplied);
  }, [loadDay]);


  /* ── AI remarks events → Tripping/Downtime boxes (04-Sep-2026) ──
     The Daily Entry photo scan parses the टिप्पणी/REMARKS section into
     timed fault events; the operator confirms them in the OCR modal
     (low-confidence ones opt-in) and they are handed over here via
     localStorage + a window event. Only ONE tab is mounted at a time,
     so the durable pickup path is:
       • mount / date change → read localStorage, apply when the scan
         date matches the viewed record, then clear (exactly-once)
       • live window event   → apply directly when the dates match
     MERGE SEMANTICS (per fault category): a category the scan
     actually saw (oc / ef / ocef / bd-family / cap) SETs its box —
     the modal totals are operator-confirmed sums, so re-applying the
     same events writes the same values and can never double. A
     category the scan did NOT see leaves the operator's manual
     entry untouched. Supply time is recomputed from the merged
     durations exactly like a hand edit in updateFeeder. */
  const applyRemarksPatch = useCallback((events) => {
    const patch = remarkEventsToSupplyPatch(events);
    const feederIds = Object.keys(patch);
    if (feederIds.length === 0) return 0;
    setRecord((prev) => {
      if (!prev) return prev;
      const feeders = { ...prev.feeders };
      for (const [fid, p] of Object.entries(patch)) {
        const existing = feeders[fid] || {};
        if (p.isCapBank) {
          // Capacitor Bank — run hours (UPTIME, reverse logic). The
          // AI's ON→OFF window total IS the day's run; SET it.
          if (p.capRunMins > 0) {
            feeders[fid] = { ...existing, supply: minsToHHMM(p.capRunMins) };
          }
          continue;
        }
        // Trip classes — the 4 distinct duration boxes + counts
        // (counts feed the Monthly Tripping Report aggregation).
        const ocMin     = p.oc         > 0 ? String(p.ocMin)     : (existing.ocMin     ?? '');
        const efMin     = p.ef         > 0 ? String(p.efMin)     : (existing.efMin     ?? '');
        const ocefMin   = p.ocef       > 0 ? String(p.ocefMin)   : (existing.ocefMin   ?? '');
        const ufrMin    = p.ufr        > 0 ? String(p.ufrMin)    : (existing.ufrMin    ?? ''); // ★ T80
        const ocCount   = p.oc         > 0 ? String(p.oc)        : (existing.oc        ?? '');
        const efCount   = p.ef         > 0 ? String(p.ef)        : (existing.ef        ?? '');
        const ocefCount = p.ocef       > 0 ? String(p.ocef)      : (existing.ocef      ?? '');
        const ufrCount  = p.ufr        > 0 ? String(p.ufr)       : (existing.ufr       ?? ''); // ★ T80
        // Major downtime family (sd / bdsd / roasting — owner
        // taxonomy 05-Sep-2026) — one shared duration box; the
        // bdType toggle selects the class (legacy 'bd' → 'bdsd').
        const bdMinutes = p.bdMinutes  > 0 ? String(p.bdMinutes) : (existing.bdMinutes ?? '');
        const bdType    = p.bdType ? p.bdType : normalizeBdType(existing.bdType);
        const remark    = existing.remark || p.remark || '';
        // SHORT-REMARK wiring (owner spec 05-Sep-2026): any (T)/
        // Transco/Trans End marker on a scanned event → the record's
        // Dist End / Trans End toggle auto-fills 'trans'. A 'dist'
        // scan NEVER overwrites a manual 'trans' choice (absence of
        // the marker is the default, not a confirmed classification).
        const prevLoc   = existing.location || existing.bdLocation || existing.tripLocation || 'dist';
        const location  = p.location === 'trans' ? 'trans' : prevLoc;
        feeders[fid] = {
          ...existing,
          ocMin, efMin, ocefMin, ufrMin,
          oc: ocCount, ef: efCount, ocef: ocefCount, ufr: ufrCount,
          bdMinutes, bdType, remark, location,
          supply: computeSupplyFromDowntime(ocMin, efMin, ocefMin, bdMinutes, ufrMin),
        };
      }
      return { ...prev, feeders };
    });
    setIsDirty(true);
    scheduleAutoSave();
    return feederIds.length;
  }, [scheduleAutoSave]);

  /* ── TIER33: events → grid re-sync ────────────────────────
     Event-level data is AUTHORITATIVE for every feeder it touches:
     first CLEAR the event-derived boxes of all feeders the old OR new
     event list mentions (a deleted / reclassified event must not leave
     its stale minutes behind — the old SET-only patch semantics kept
     them), then fill from the corrected events exactly like the Apply
     path. Untouched feeders/categories keep their manual values, and
     grid-only edits on untouched feeders survive. */
  const resyncEventsToGrid = useCallback((events, clearFeederIds = []) => {
    const capId = SUPPLY_FEEDERS.find((f) => f.isCapBank)?.id;
    const touched = new Set(clearFeederIds);
    for (const ev of events || []) {
      if (ev?.feederId) touched.add(ev.feederId);
    }
    if (touched.size > 0) {
      setRecord((prev) => {
        if (!prev) return prev;
        const feeders = { ...prev.feeders };
        for (const fid of touched) {
          const existing = feeders[fid] || {};
          if (fid === capId) {
            // Cap bank: event run-hours total is the value.
            feeders[fid] = { ...existing, supply: '00:00' };
          } else {
            feeders[fid] = {
              ...existing,
              ocMin: '', efMin: '', ocefMin: '', ufrMin: '',
              oc: '', ef: '', ocef: '', ufr: '',
              bdMinutes: '', bdType: 'sd', remark: '',
            };
          }
        }
        return { ...prev, feeders };
      });
    }
    return applyRemarksPatch(events);
  }, [applyRemarksPatch]);

  /* ── TIER33: grid-page event list operations (push source) ──
     Every edit / add / delete on the saved-events panel updates the
     store, the panel state, AND re-syncs the grid boxes — the
     corrected event is what the AppSavy push will send. */
  const persistDateEvents = useCallback(async (newEvents, opts = {}) => {
    const d = record?.date || date;
    setDateEvents(newEvents);
    try {
      await saveRemarkEventsForDate(d, newEvents);
    } catch (e) {
      console.warn('[events] store save failed:', e?.message || e);
    }
    const oldFeeders = (opts.oldEvents || dateEventsRef.current)
      .map((ev) => ev?.feederId).filter(Boolean);
    resyncEventsToGrid(newEvents, oldFeeders);
    if (opts.toast) setToast(opts.toast);
  }, [record?.date, date, resyncEventsToGrid]);

  const handleGridEventEdit = useCallback((i, canonicalEv) => {
    const next = [...dateEventsRef.current];
    if (typeof i === 'number' && i >= 0 && i < next.length) next[i] = canonicalEv;
    persistDateEvents(next, {
      oldEvents: dateEventsRef.current,
      toast: { kind: 'success', msg: '✏️ event सुधारा — बॉक्स फिर गणना हुए · push यही सुधारा data भेजेगा' },
    });
  }, [persistDateEvents]);

  const handleGridEventRemove = useCallback((i) => {
    const oldEvents = dateEventsRef.current;
    const next = oldEvents.filter((_, j) => j !== i);
    persistDateEvents(next, {
      oldEvents,
      toast: { kind: 'success', msg: '🗑 event हटाया — बॉक्स फिर गणना हुए' },
    });
  }, [persistDateEvents]);

  const handleGridEventAdd = useCallback((canonicalEv) => {
    setGridAddEvent(false);
    const oldEvents = dateEventsRef.current;
    persistDateEvents([...oldEvents, canonicalEv], {
      oldEvents,
      toast: { kind: 'success', msg: '✅ हाथ से event जोड़ा — बॉक्स भर गए · push इसी data से होगा' },
    });
  }, [persistDateEvents]);

  // VerifyModal ✏️ write-back (grid panel context) — the last-chance fix
  // becomes the SAVED event too, not just this one push.
  const handlePushEventEdited = useCallback((i, canonicalEv) => {
    handleGridEventEdit(i, canonicalEv);
  }, [handleGridEventEdit]);

  /** Read + apply the pending handoff for the given date. Exactly-once:
   * the consumed date's entry is removed the moment it is consumed.
   * ★ FIX L7 (05-Sep-2026 audit): store अब DATE-KEYED map है — दूसरी
   * तारीखों की unconsumed entries consume होने तक रहती हैं (पहले एक
   * single entry थी जिसे नई scan remove+replace कर देती थी → पुरानी
   * तारीख की confirmed events चुपचाप गुम)। Legacy single-entry shape
   * भी पढ़ा जाता है। TIER33: payload अब clearFeeders भी ले जाता है —
   * पुराने events वाले feeders के बॉक्स पहले खाली होते हैं, ताकि
   * re-classified/deleted event के stale मिनट न बचें। */
  const consumePendingRemarks = useCallback((forDate) => {
    let map = null;
    try {
      const raw = JSON.parse(localStorage.getItem(PENDING_REMARKS_EVENTS_KEY) || 'null');
      if (!raw) return 0;
      if (raw.date && Array.isArray(raw.events)) {
        map = { [raw.date]: raw }; // legacy single-entry shape
      } else if (typeof raw === 'object' && !Array.isArray(raw)) {
        map = raw;
      } else {
        return 0;
      }
    } catch { return 0; }
    const pending = map?.[forDate];
    if (!pending || !Array.isArray(pending.events) || pending.events.length === 0) return 0;
    delete map[forDate];
    try {
      if (Object.keys(map).length) {
        localStorage.setItem(PENDING_REMARKS_EVENTS_KEY, JSON.stringify(map));
      } else {
        localStorage.removeItem(PENDING_REMARKS_EVENTS_KEY);
      }
    } catch { /* non-fatal */ }
    const clearFeeders = Array.isArray(pending.clearFeeders) ? pending.clearFeeders : [];
    const n = resyncEventsToGrid(pending.events, clearFeeders);
    if (n > 0) {
      setToast({
        kind: 'success',
        msg: `⚡ AI टिप्पणी (${pending.events.length} events) → Trippings बॉक्स भर दिए — जाँच कर लें`,
      });
    }
    return n;
  }, [resyncEventsToGrid]);

  /** ★ BUG-1 FIX (05-Sep-2026 full-audit round): remove ONE date's
   *  pending-handoff entry WITHOUT applying it. The live listener
   *  below calls this the moment a delivery lands — delivered =
   *  CONSUMED, exactly like consumePendingRemarks on mount. Before
   *  this fix the entry survived in localStorage forever, so a later
   *  return to the date (or an app restart) re-applied the SAME scan:
   *  the operator's grid-level fixes silently reverted and
   *  🗑-deleted/✏️-moved minutes resurrected in the boxes. Other
   *  dates' unconsumed entries stay untouched (L7 semantics). */
  const dropPendingRemarksEntry = useCallback((forDate) => {
    try {
      const raw = JSON.parse(localStorage.getItem(PENDING_REMARKS_EVENTS_KEY) || 'null');
      if (!raw) return;
      let map = null;
      if (raw.date && Array.isArray(raw.events)) {
        map = { [raw.date]: raw }; // legacy single-entry shape
      } else if (typeof raw === 'object' && !Array.isArray(raw)) {
        map = raw;
      } else {
        return;
      }
      if (!Object.prototype.hasOwnProperty.call(map, forDate)) return;
      delete map[forDate];
      try {
        if (Object.keys(map).length) {
          localStorage.setItem(PENDING_REMARKS_EVENTS_KEY, JSON.stringify(map));
        } else {
          localStorage.removeItem(PENDING_REMARKS_EVENTS_KEY);
        }
      } catch { /* non-fatal */ }
    } catch { /* non-fatal */ }
  }, []);

  // Live handoff — applies immediately when the scan date matches the
  // record being viewed (otherwise the localStorage pickup takes over
  // when the operator navigates to that date). TIER33: clears the old
  // events' feeders first (clearFeeders) so boxes match the events.
  // ★ BUG-1 FIX: a live delivery is CONSUMED here and now — the
  // localStorage entry for this date is dropped right after the
  // apply, so a later mount/date-change (restart, navigating away
  // and back) can never re-apply the same handoff and revert the
  // operator's grid-level manual fixes. A delivery for ANOTHER date
  // returns above and its entry survives for that date's pickup.
  useEffect(() => {
    const onRemarksEvents = (e) => {
      const { date: scanDate, events, clearFeeders } = e?.detail || {};
      if (!Array.isArray(events) || events.length === 0) return;
      if (!recordDateRef.current || scanDate !== recordDateRef.current) return;
      resyncEventsToGrid(events, Array.isArray(clearFeeders) ? clearFeeders : []);
      dropPendingRemarksEntry(scanDate);
      setToast({
        kind: 'success',
        msg: `⚡ ${events.length} reviewed events → बॉक्स भर दिए — जाँच कर लें, फिर नीचे 🚀 push`,
      });
    };
    window.addEventListener(REMARKS_EVENTS_EVENT, onRemarksEvents);
    return () => window.removeEventListener(REMARKS_EVENTS_EVENT, onRemarksEvents);
  }, [resyncEventsToGrid, dropPendingRemarksEntry]);

  // Mount + date-change pickup — the scan is confirmed on the Daily
  // Entry tab while this tab is NOT mounted, so localStorage is the
  // durable side of the handoff.
  useEffect(() => {
    if (record?.date) consumePendingRemarks(record.date);
  }, [record?.date, consumePendingRemarks]);


  /* ── DEDICATED Trip/B-D/S-D/roasting OCR camera (04-Sep-2026) ──
     Owner directive: this tab gets its OWN OCR photo option that
     captures the टिप्पणी/remarks fault section and runs the
     REMARKS-ONLY AI prompt (4-way Gemini race with the 4-key
     spread). The Daily Entry camera stopped running this parser, so
     the two flows never mix prompts — the AI sees exactly the
     section it was asked about.

     Flow: 📷 button → native Camera/Gallery sheet (web: file input)
     → portrait normalise → crop modal (photo RETAINED on close) →
     resize 1024 → parseLogsheetRemarks → confirm modal (events
     opt-in) → Apply → same localStorage/window-event handoff that
     the live listener above applies to THIS record (or defers to
     the scan date when the operator flipped dates mid-parse). */
  const remarksCamRef = useRef(null);        // hidden file input (web path)
  const [remarksSourceSheet, setRemarksSourceSheet] = useState(false);
  const [pendingRemarksPhoto, setPendingRemarksPhoto] = useState(null); // captured data URI awaiting crop
  const [remarksCropOpen, setRemarksCropOpen] = useState(false);        // crop modal visibility
  const [remarksOcrLoading, setRemarksOcrLoading] = useState(false);
  // ★ TIER35: loading overlay का slow-scan hint (40s बाद) — धीमे
  // network पर operator को चुपचाप घुमाव न झेलना पड़े।
  const [remarksSlowHint, setRemarksSlowHint] = useState(false);
  useEffect(() => {
    if (!remarksOcrLoading) { setRemarksSlowHint(false); return; }
    const t = setTimeout(() => setRemarksSlowHint(true), 40000);
    return () => clearTimeout(t);
  }, [remarksOcrLoading]);
  // { remarks, imageUrl, scanDate } — scanDate frozen at scan start so
  // a date flip mid-race hands the events to the SCANNED day.
  const [remarksPreview, setRemarksPreview] = useState(null);
  const remarksCancelledRef = useRef(false);
  const remarksController = useRef(null);
  const [remarksProgress,setRemarksProgress] = useState('');
  const [remarksProvider,setRemarksProvider] = useState(getOcrProvider);
  useEffect(()=>{const changed=()=>setRemarksProvider(getOcrProvider());window.addEventListener('kauriram-ocr-provider-changed',changed);return()=>window.removeEventListener('kauriram-ocr-provider-changed',changed)},[]);
  useEffect(() => {
    return () => { remarksCancelledRef.current = true; remarksController.current?.abort(); };
  }, []);

  const isNativeCapacitor = () =>
    typeof window !== 'undefined' &&
    !!window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform();

  const handleRemarksOcrClick = () => {
    if (remarksOcrLoading) return;
    // ★ TIER34: warm googleapis (DNS+TCP+TLS) while the camera opens
    // — one-shot per session, never blocks, zero API quota.
    if(getOcrProvider()==='gemini')warmupGeminiConnection();
    if (!isNativeCapacitor()) {
      remarksCamRef.current?.click(); // web/PWA path
      return;
    }
    setRemarksSourceSheet(true); // native → explicit Camera / Gallery sheet
  };

  /** Launch the native camera / picker for one explicit source. */
  const runRemarksCamera = async (source) => {
    setRemarksSourceSheet(false);
    try {
      // ★ 13-Nov-2026: in-app HD camera at the sensor's max resolution.
      const photo = await takeSheetPhoto(source, { title: 'टिप्पणी की फोटो', mode: 'remarks', quality: 98 });
      if (photo?.dataUrl) {
        await startRemarksPipeline(photo.dataUrl);
        return;
      }
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/cancel|cancell|user cancel|dismiss/i.test(msg)) return; // user backed out — silent
      if (/not implemented|unimplemented|not available|not found|module/i.test(msg)) {
        console.warn('[remarks-ocr] @capacitor/camera unavailable — falling back to file input:', err);
        setToast({
          kind: 'error',
          msg: 'Camera plugin नहीं मिला — file picker खोल रहे हैं। APK दोबारा build करें (npm install && npm run cap:sync)।',
        });
        remarksCamRef.current?.click();
        return;
      }
      setToast({ kind: 'error', msg: `Camera Error: ${msg}` });
    }
  };

  /** Portrait-first pipeline: normalise orientation, then crop. */
  const startRemarksPipeline = async (rawDataUri) => {
    try {
      // Remarks are often a wide text block. Aspect ratio is not evidence
      // that upright handwriting should be turned sideways.
      // Measure the complete sheet before cropping: the remarks alone may
      // have no printed rules. Keep every corner of the expanded rotation.
      const { dataUri } = await deskewPhotoDataUri(rawDataUri, { maxPx: 4608, quality: .98 });
      // ★ TIER34 PHOTO QUALITY GATE — same guard as the Daily-Entry
      // camera: correlated mis-reads start with a bad photo. Warn
      // before the crop modal, non-blocking.
      try {
        const q = await assessPhotoQuality(dataUri);
        if (q.issues.length > 0) {
          const parts = [];
          if (q.blurry) parts.push('धुँधली (blur)');
          if (q.glare) parts.push('चमक/glare');
          if (q.dark) parts.push('अँधेरी');
          setToast({
            kind: 'error',
            msg: `⚠ फोटो ${parts.join(' + ')} है — AI गलती कर सकता है (${q.issues.length}/3 चेतावनी)। बेहतर हो तो दोबारा खींचें; चाहें तो फिर भी आगे बढ़ सकते हैं।`,
          });
        }
      } catch { /* quality gate must never block the scan */ }
      setPendingRemarksPhoto(dataUri);
      setRemarksCropOpen(true);
    } catch {
      setPendingRemarksPhoto(rawDataUri);
      setRemarksCropOpen(true);
    }
  };

  const handleRemarksFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const dataUri = await new Promise((res, rej) => {
        const reader = new FileReader();
        reader.onload = () => res(reader.result);
        reader.onerror = rej;
        reader.readAsDataURL(file);
      });
      await startRemarksPipeline(dataUri);
    } catch (err) {
      setToast({ kind: 'error', msg: `Photo Error: ${err.message}` });
    }
  };

  /** Cropped (or full) photo → remarks-only AI race → confirm modal. */
  const handleRemarksCroppedPhoto = async (croppedDataUri, retry = {}) => {
    setRemarksPreview(null);
    setRemarksCropOpen(false);
    setPendingRemarksPhoto(null);
    setRemarksOcrLoading(true);
    setToast(null);
    remarksCancelledRef.current = false;
    const controller=new AbortController();remarksController.current=controller;
    setRemarksProgress('टिप्पणी की फोटो तैयार कर रहे हैं…');
    const scanDate = retry.scanDate || date; // frozen across retries of the same photo
    try {
      // A tilted photo is levelled for the reader only; review shows the original.
      const upright = await deskewPhotoDataUri(croppedDataUri);
      if (upright.rotated) setRemarksProgress(`फोटो ${Math.abs(upright.deg).toFixed(1)}° तिरछी थी — पढ़ने के लिए सीधी की…`);
      const base64 = getOcrProvider()==='offline' ? await resizeImageToBase64(upright.dataUri,2600) : await prepareRemarksPhoto(upright.dataUri);
      setToast({
        kind: 'success',
        msg: `📷 फोटो मिली — ${OCR_LABELS[getOcrProvider()]} से टिप्पणी पढ़ रहे हैं…`,
      });
      // Parser NEVER throws ({ events: [], __error } on total failure).
      if(controller.signal.aborted)return;
      setRemarksProgress(`${OCR_LABELS[getOcrProvider()]} से समय और टिप्पणी पढ़ रहे हैं…`);
      const remarks = await parseLogsheetRemarks(base64, { date: scanDate,signal:controller.signal,onProviderChange:p=>setRemarksProgress(`${OCR_LABELS[p]} बचे समय और टिप्पणी पढ़ रहा है…`),onProviderWait:(p,ms)=>setRemarksProgress(`${OCR_LABELS[p]} की सीमा: ${Math.ceil(ms/1000)} सेकंड बाद इसी हिस्से की एक कोशिश…`) });
      if (remarksCancelledRef.current||controller.signal.aborted||remarksController.current!==controller) return;
      setRemarksPreview({ remarks, imageUrl: croppedDataUri, scanDate });
      try{await saveOcrScan('kauriram_remarks_last',{at:Date.now(),remarks,imageUrl:croppedDataUri,scanDate,provider:remarks.__source||getOcrProvider()});}catch(e){setToast({kind:'error',msg:e.message})}if(remarks.__error)setToast({kind:'error',msg:'टिप्पणी OCR अधूरा है; उसी फोटो से फिर प्रयास करें।'});

      // ★ FIX (05-Sep-2026 owner device-round): persist the remarks
      // race scorecard to the SAME 'ocrLastAgentReport' entry the
      // Daily-Entry readings camera writes — until now this camera
      // NEVER wrote it, so Settings → "Last AI Scan Report" stayed
      // empty and the owner could not see which racer timed out.
      // flow:'remarks' = टिप्पणी camera (readings camera writes
      // flow:'readings'). Non-fatal — telemetry must never break
      // the scan.
      // ★ TIER34.2: the SAME entry also goes into the rolling 20-scan
      // history — the last-report entry stays byte-identical.
      try {
        if (remarks?.__agents) {
          const reportEntry = {
            at: new Date().toISOString(),
            date: scanDate,
            flow: 'remarks',
            agents: remarks.__agents,
            race: remarks.__race || null,
          };
          localStorage.setItem('ocrLastAgentReport', JSON.stringify(reportEntry));
          pushScanReport(reportEntry);
          pushScanLog(reportEntry); /* ★ T88: हर scan का log (Scan Logs panel) */
        }
      } catch { /* quota/corrupt — telemetry must never break the scan */ }
    } catch (err) {
      if (remarksCancelledRef.current||controller.signal.aborted||remarksController.current!==controller) return;
      const failedPreview = { remarks: { events: [], __error: err.message || 'फोटो तैयार नहीं हो सकी।', __warnings: [] }, imageUrl: croppedDataUri, scanDate, at: Date.now() };
      setRemarksPreview(failedPreview);
      try { await saveOcrScan('kauriram_remarks_last', failedPreview); } catch { /* In-memory retry remains available. */ }
      setToast({ kind: 'error', msg: `Remarks OCR Error: ${err.message}` });
      /* ★ T103: टिप्पणी-camera की फटी scan — ऐप में + ऑनलाइन दर्ज।
         (parseLogsheetRemarks के अंदर वाली diagnosis अपने-आप remarksParser
         के finish() hook से जाती है — यह सिर्फ camera/prep वाली exceptions) */
      try {
        recordOcrIssue({
          level: 'error', flow: 'remarks', stage: 'camera-scan',
          message: `टिप्पणी OCR एरर: ${String(err?.message || err).slice(0, 300)}`,
          net: collectNetInfo(), appVersion: APP_VERSION,
        });
      } catch { /* telemetry कभी scan नहीं तोड़ती */ }
    } finally {
      if(remarksController.current===controller){remarksController.current=null;if(!remarksCancelledRef.current)setRemarksOcrLoading(false)}
    }
  };

  /** Confirm-modal Apply → the SAME durable handoff the old Daily-Entry
   *  flow used: localStorage (exactly-once pickup) + live window event
   *  (the listener above applies to THIS record when the dates match,
   *  with its own toast). A date flip mid-parse defers the events to
   *  the scanned day instead of dropping them.
   *  TIER33: Apply अब events को STORE में भी सेव करता है (push का source)।
   *  नई scan उस date के पुराने OCR events को replace करती है; हाथ से जोड़े
   *  (source:'manual') events बचे रहते हैं। हाथ से ✏️ सुधारे हुए events
   *  (operator-confirmed) वही store में जाते हैं — पुश सिर्फ़ वहीं से होगा। */
  const applyRemarksOcrEvents = async (events) => {
    const scanDate = remarksPreview?.scanDate || record?.date || date;
    setRemarksPreview(null);
    if (!Array.isArray(events) || events.length === 0) return;
    // TIER33: persist the operator-confirmed events (OCR replace,
    // manual preserved) — this list becomes the push source of truth.
    const prevEvents = (await getRemarkEventsForDate(scanDate))?.events || [];
    let merged = events;
    try {
      merged = (await applyOcrEventsForDate(scanDate, events)).merged;
    } catch (e) {
      console.warn('[remarks-ocr] events store save failed:', e?.message || e);
    }
    if (scanDate === (record?.date || date)) setDateEvents(merged);
    // Boxes of every feeder the OLD or NEW events touched get cleared
    // first — re-classified/deleted events must not leave stale minutes.
    const clearFeeders = [...new Set([
      ...prevEvents.map((ev) => ev?.feederId).filter(Boolean),
      ...merged.map((ev) => ev?.feederId).filter(Boolean),
    ])];
    // ★ FIX L7: MERGE — नई scan बस अपनी date की entry लिखती/overwrite
    // करती है; दूसरी dates की unconsumed entries सुरक्षित रहती हैं।
    let pendingMap = {};
    try {
      const raw = JSON.parse(localStorage.getItem(PENDING_REMARKS_EVENTS_KEY) || 'null');
      if (raw && raw.date && Array.isArray(raw.events)) {
        pendingMap = { [raw.date]: raw }; // legacy single-entry shape
      } else if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        pendingMap = raw;
      }
    } catch { /* fresh start */ }
    pendingMap[scanDate] = { events: merged, clearFeeders, at: new Date().toISOString() };
    try {
      localStorage.setItem(
        PENDING_REMARKS_EVENTS_KEY,
        JSON.stringify(pendingMap)
      );
    } catch { /* quota — the live event below still delivers */ }
    window.dispatchEvent(
      new CustomEvent(REMARKS_EVENTS_EVENT, { detail: { date: scanDate, events: merged, clearFeeders } })
    );
    console.log(
      `[remarks-ocr] ${merged.length} confirmed event(s) applied from the Supply Position camera ` +
      `for ${scanDate} (store + ${PENDING_REMARKS_EVENTS_KEY} + ${REMARKS_EVENTS_EVENT})`
    );
    if (scanDate !== record?.date) {
      setToast({
        kind: 'success',
        msg: `⚡ ${merged.length} events ${scanDate} के लिए सेव हुए — उसी तारीख पर जाएँ, वहीं बॉक्स भरेंगे और push होगा`,
      });
    }
  };

  // OCR-modal context: ✏️ edits update the PREVIEW state (the modal's
  // event list) — canonical on Apply; VerifyModal edits write back here too.
  const updateRemarksPreviewEvents = useCallback((events) => {
    setRemarksPreview((prev) =>
      prev ? { ...prev, remarks: { ...prev.remarks, events } } : prev);
  }, []);
  const handleOcrPushEventEdited = useCallback((i, canonicalEv) => {
    setRemarksPreview((prev) => {
      if (!prev) return prev;
      const events = [...(prev.remarks?.events || [])];
      if (typeof i === 'number' && i >= 0 && i < events.length) events[i] = canonicalEv;
      return { ...prev, remarks: { ...prev.remarks, events } };
    });
  }, []);


  /* ── Field update ───────────────────────────────────────── */
  const updateFeeder = useCallback((feederId, field, value) => {
    setRecord((prev) => {
      const feeder = SUPPLY_FEEDERS.find((f) => f.id === feederId);
      const existing = prev.feeders[feederId] || {};
      const updated = { ...existing, [field]: value };

      // Auto-compute supply from ALL 5 duration fields
      const durationFields = ['ocMin', 'efMin', 'ocefMin', 'ufrMin', 'bdMinutes'];
      if (durationFields.includes(field) && feeder && !feeder.isCapBank) {
        const oc   = Number(field === 'ocMin'     ? value : updated.ocMin)     || 0;
        const ef   = Number(field === 'efMin'     ? value : updated.efMin)     || 0;
        const ocef = Number(field === 'ocefMin'   ? value : updated.ocefMin)   || 0;
        const ufr  = Number(field === 'ufrMin'    ? value : updated.ufrMin)    || 0; // ★ T80
        const bd   = Number(field === 'bdMinutes' ? value : updated.bdMinutes) || 0;
        updated.supply = computeSupplyFromDowntime(oc, ef, ocef, bd, ufr);
      }
      return { ...prev, feeders: { ...prev.feeders, [feederId]: updated } };
    });
    setIsDirty(true);
    scheduleAutoSave();
  }, []);

  /* ── Manual save — ★ v1.3.98: अब यही एकमात्र commit path है ── */
  const handleSave = async () => {
    if (!record) return;
    setSaving(true);
    setAutoStatus('saving');
    try {
      const saved = await saveSupplyDay(record);
      clearDraft('supply', date); // ★ v1.3.98: commit हुआ — draft की ज़रूरत नहीं
      setIsDirty(false);
      // ★ v1.3.99: local save के बाद एक ही awaited cloud push करें; इससे
      // duplicate/racing writes नहीं होतीं और sync status विश्वसनीय रहता है।
      const cloud = await pushSupplyDay(saved || record).catch(() => null);
      setAutoStatus(cloud?.ok ? 'synced' : 'error');
      // Notify App that supply data was saved + aggregated —
      // TrippingReport listens for this signal (via refreshSignal prop)
      // to soft-reload and pick up the fresh aggregated counts.
      onSaved?.();
      setToast({
        kind: 'success',
        msg: cloud?.ok
          ? `✅ Supply Position saved for ${date} — सबके फोन पर sync (Monthly totals auto-updated)`
          : `💾 Supply Position saved for ${date} (cloud offline — network आने पर sync होगा)`,
      });
    } catch (e) {
      setAutoStatus('failed');
      setToast({ kind: 'error', msg: e.message });
    } finally {
      setSaving(false);
    }
  };

  // ★ v1.3.98: ↺ बदलाव हटाओ — बिना Save के बदलाव draft सहित मिटाकर
  // पुराना सेव किया डेटा वापस लोड (owner rule: "पुराना डाटा")।
  const handleDiscard = async () => {
    clearDraft('supply', date);
    setCloudNewer(false);
    await loadDay(date);
    setToast({ kind: 'success', msg: `↺ ${date} — बदलाव हटाए गए, पुराना सेव किया डेटा लौट आया` });
  };

  const handleExport = async format => {
    if(!record||imgSharing)return;setImgSharing(true);setToast(null);
    try{const r=await exportSupplyReport(record,station,format);if(!r.cancelled)setToast({kind:'success',msg:format.toUpperCase()+' तैयार है।'})}
    catch(e){setToast({kind:'error',msg:'Export: '+e.message})}finally{setImgSharing(false)}
  };

  const handleShareWhatsApp=async()=>{
    if(!record||imgSharing)return;setImgSharing(true);
    try{await exportSupplyReport(record,station,'jpg',{whatsapp:true})}
    catch(e){setToast({kind:'error',msg:'फोटो शेयर नहीं हुई: '+e.message})}
    finally{setImgSharing(false)}
  };

  /* ── Print receipt (mobile-width slip) ─────────────────── */
  const handlePrintReceipt = () => {
    // Inject a dynamic @page rule for 80mm receipt width
    const styleEl = document.createElement('style');
    styleEl.id = 'supply-receipt-page-style';
    styleEl.textContent = '@page { size: 80mm auto; margin: 4mm 3mm; }';
    document.head.appendChild(styleEl);
    document.body.classList.add('print-supply');
    const cleanup = () => {
      document.body.classList.remove('print-supply');
      document.getElementById('supply-receipt-page-style')?.remove();
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  if (!record) return (
    <div className="card p-8 text-center text-slate-500">Loading…</div>
  );

  const mainFeeders = SUPPLY_FEEDERS.filter((f) => !f.isCapBank);
  const capBankFeeder = SUPPLY_FEEDERS.find((f) => f.isCapBank);

  return (
    <div className="space-y-4">

      {/* ── Toolbar ── */}
      <div data-workflow-step="photo" className="card p-4 flex flex-wrap gap-3 items-end no-print">
        <h2 className="w-full font-semibold">1 · तारीख और फोटो</h2>
        <div className="w-full min-w-0">
          <label className="label block mb-1">Supply Date</label>
          <div className="flex items-center gap-2">
            <input
              type="date"
              disabled={remarksOcrLoading} value={ddmmyyyyToInput(date)}
              onChange={(e) => setDate(inputToDDMMYYYY(e.target.value))}
              className="input flex-1 min-w-0 w-0"
            />
            <button disabled={remarksOcrLoading} onClick={() => setDate(prevDay(date))} className="btn-ghost !px-2 shrink-0" title="Previous day">◀</button>
            <button disabled={remarksOcrLoading} onClick={() => setDate(nextDay(date))} className="btn-ghost !px-2 shrink-0" title="Next day">▶</button>
            <button disabled={remarksOcrLoading} onClick={() => setDate(todayDDMMYYYY())} className="btn-ghost !px-2 shrink-0">Today</button>
          </div>
        </div>

        {isDirty && (
          <span className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700 animate-pulse">
            ● अनसेव्ड बदलाव — Save करें
          </span>
        )}
        {autoStatus !== 'idle' && (
          <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold ${
            autoStatus === 'typing' ? 'bg-amber-100 text-amber-700 animate-pulse' :
            autoStatus === 'saving' ? 'bg-blue-100 text-blue-700' :
            autoStatus === 'synced' ? 'bg-emerald-100 text-emerald-700' :
            autoStatus === 'error'  ? 'bg-amber-100 text-amber-800' :
            autoStatus === 'saved'  ? 'bg-emerald-100 text-emerald-700' :
            autoStatus === 'failed' ? 'bg-rose-100 text-rose-700' : ''
          }`}>
            {autoStatus === 'typing' && '✎ अनसेव्ड बदलाव — Save दबाएँ'}
            {autoStatus === 'saving' && '⟳ सेव हो रहा है…'}
            {autoStatus === 'synced' && '☁ सब फोन पर sync ✓'}
            {autoStatus === 'error'  && '💾 लोकल सेव — cloud बाद में'}
            {autoStatus === 'saved'  && '✓ सेव हुआ'}
            {autoStatus === 'failed' && '✕ सेव नाकाम — दोबारा Save करें'}
          </span>
        )}

        {/* ★ T103: OCR इश्यू — टिप्पणी-camera की गड़बड़ियाँ यहीं दिखें + ऑनलाइन जाएँ */}


        {/* DEDICATED Trip/B-D/S-D/roasting OCR camera (04-Sep-2026) —
            remarks-only AI prompt, completely separate from the Daily
            Entry meter-readings camera so neither flow confuses the AI. */}
        
        <button
          data-photo-entry="supply" onClick={handleRemarksOcrClick}
          disabled={remarksOcrLoading}
          className="btn bg-violet-600 hover:bg-violet-700 text-white font-semibold shadow-sm flex items-center gap-1.5 disabled:opacity-60"
          title="कैमरा या गैलरी से टिप्पणी की फोटो चुनें — Trip / B-D / S-D / Rostering की जाँच के लिए"
        >
          {remarksOcrLoading ? '⟳ AI पढ़ रहा है…' : '📷 फोटो लें / चुनें'}
        </button>
        <details className="w-full text-xs"><summary className="cursor-pointer">और विकल्प</summary><div className="space-y-2 mt-2"><details className="text-xs"><summary className="cursor-pointer">OCR विकल्प</summary><label className="text-xs flex gap-2 items-center">OCR विकल्प<select aria-label="Supply OCR विकल्प" className="input max-w-full" value={remarksProvider} disabled={remarksOcrLoading} onChange={e=>setOcrProvider(e.target.value)}>{OCR_SCAN_PROVIDERS.map(p=><option key={p} value={p}>{OCR_LABELS[p]}</option>)}</select></label></details><button className="btn-ghost text-xs" disabled={remarksOcrLoading} onClick={async()=>{try{const r=await loadOcrScan('kauriram_remarks_last');if(!r?.remarks)throw Error('पिछली टिप्पणी scan नहीं मिली।');setRemarksPreview(r)}catch(e){setToast({kind:'error',msg:e.message})}}}>पिछला टिप्पणी OCR खोलें </button></div></details>
        {/* Hidden file input — web/PWA path + native emergency fallback */}
        
        <input
          ref={remarksCamRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleRemarksFileChange}
        />

        

      </div>

      {/* ── Date banner ── */}
      <div className="card overflow-hidden no-print">
        <div className="bg-gradient-to-r from-teal-700 to-teal-900 text-white px-5 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wide text-teal-200">Daily Supply Position</div>
            <div className="text-xl font-bold">{prettyDate(record.date)}</div>
            <div className="text-xs text-teal-300 mt-0.5">
              {station?.name || '132/33 KV S/S KAURIRAM'}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-teal-200">वार</div>
            <div className="text-lg font-semibold">{weekdayHi(record.date)}</div>
            <div className="text-xs text-teal-300 mt-1 bg-white/10 rounded-full px-2 py-0.5">
              ⚡ Auto-syncs → Monthly Tripping
            </div>
          </div>
        </div>
      </div>

      {/* ── Retained-photo strip (closing crop no longer discards the capture) ── */}
      {remarksOcrLoading && <div data-ocr-progress role="status" className="flex items-center justify-between gap-3 my-2 rounded-xl border px-3 py-2 text-sm bg-slate-50"><span>{remarksProgress || (remarksSlowHint ? "AI के जवाब की प्रतीक्षा है…" : "टिप्पणी पढ़ रहे हैं…")}</span><button type="button" data-cancel-supply-ocr className="rounded-lg border border-violet-300 px-4 py-2" onClick={()=>{remarksCancelledRef.current=true;remarksController.current?.abort();setRemarksOcrLoading(false);setToast({kind:'success',msg:'टिप्पणी scan रोकी गई। पिछला सफल scan सुरक्षित है।'})}}>रोकें</button></div>}
      {pendingRemarksPhoto && !remarksOcrLoading && (
        <div className="card p-3 flex items-center gap-3 no-print border-violet-200">
          <img
            src={pendingRemarksPhoto}
            alt="Captured remarks section awaiting crop"
            className="w-16 h-16 object-cover rounded-lg border border-slate-200 shrink-0"
          />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-sm text-slate-800">2 · टिप्पणी का हिस्सा मिलाएँ और पढ़ें</div>
            <div className="text-xs text-slate-500">टिप्पणी और समय पूरे दिखाई देने चाहिए।</div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={() => setRemarksCropOpen(true)}
              className="btn-ghost border border-violet-300 text-violet-700 hover:bg-violet-50 text-sm"
              title="Crop screen दोबारा खोलें — ऊपर/नीचे सब कुछ crop कर सकते हैं"
            >
              ✂ टिप्पणी का हिस्सा मिलाएँ
            </button>
            <button
              onClick={() => handleRemarksCroppedPhoto(pendingRemarksPhoto)}
              className="btn-primary bg-violet-600 hover:bg-violet-700 text-sm"
              title="बिना crop पूरी फोटो AI को भेजें"
            >
              पढ़ें
            </button>
            <button
              onClick={() => setPendingRemarksPhoto(null)}
              className="btn-ghost text-slate-400 hover:text-rose-600 text-sm"
              title="फोटो हटाएँ (नई फोटो लेनी हो तो)"
            >
              🗑
            </button>
          </div>
        </div>
      )}

      <h3 data-workflow-step="readings" className="font-semibold text-sm">3 · जाँची readings और सप्लाई घंटे</h3>
      {/* ── Feeder Cards ── */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 no-print">
        {mainFeeders.map((f) => (
          <FeederCard
            key={f.id}
            feeder={f}
            data={record.feeders[f.id] || {}}
            onChange={(field, val) => updateFeeder(f.id, field, val)}
          />
        ))}
      </div>

      {/* ── Capacitor Bank ── */}
      {capBankFeeder && (
        <div className="card overflow-hidden no-print">
          <div className="bg-teal-50 border-b border-teal-100 px-4 py-2.5 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-xl">🔋</span>
              <h3 className="font-bold text-teal-900">Capacitor Bank</h3>
              <span className="text-xs text-teal-600 bg-teal-100 px-2 py-0.5 rounded-full">
                Default: 00:00 hrs
              </span>
            </div>
            <div className="text-sm font-mono font-bold text-teal-800 bg-teal-100 px-3 py-1 rounded-lg">
              {record.feeders[capBankFeeder.id]?.supply || '00:00'} hrs
            </div>
          </div>
          <div className="p-4 flex items-center gap-4">
            <div>
              <label className="label block mb-1">Run Hours (HH:MM)</label>
              <TimeInput
                value={record.feeders[capBankFeeder.id]?.supply || ''}
                onChange={(v) => updateFeeder(capBankFeeder.id, 'supply', v)}
              />
            </div>
            
          </div>
        </div>
      )}

      {/* ══════════════════════════════════════════════════
          APPSAVY LOGIN (owner directive 05-Sep-2026: सारा
          AppSavy काम इसी tab में) — OTP / Reg_Token / push-session
          का पूरा login card, push source के ठीक ऊपर ताकि login →
          review → push एक ही जगह पूरा हो।
          ══════════════════════════════════════════════════ */}
      {/* ★ v1.3.98: किसी और फोन से इसी तारीख़ पर नया सेव आया (और यहाँ अनसेव्ड बदलाव हैं) */}
      {cloudNewer && isDirty && (
        <div className="card p-3 no-print border-amber-300 bg-amber-50">
          <div className="flex items-start gap-3">
            <span className="text-xl shrink-0">☁</span>
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-sm text-amber-900">इस तारीख़ पर किसी और फोन से नया सेव आया है</div>
              <div className="text-xs text-amber-800 mt-0.5">
                आपके बदलाव अभी सिर्फ़ इस फोन पर हैं। <b>Save</b> दबाने पर आपका डेटा सबके फोन पर जाएगा;
                cloud वाला डेटा लेना है तो ↺ से अपने बदलाव हटाकर नया लोड करें।
              </div>
            </div>
            <div className="flex flex-col gap-1 shrink-0">
              <button onClick={handleDiscard} className="btn-ghost border border-amber-400 text-amber-800 hover:bg-amber-100 text-xs" title="अपने बिना-सेव बदलाव हटाकर cloud का नया डेटा लोड करें">
                ↺ Cloud डेटा लोड करें
              </button>
              <button onClick={() => setCloudNewer(false)} className="btn-ghost text-slate-400 hover:text-slate-600 text-xs">
                ✕ छिपाएँ
              </button>
            </div>
          </div>
        </div>
      )}
      <div data-workflow-step="finish" className="card p-4 no-print">
        <h3 className="font-semibold text-sm mb-3">4 · सेव, एक्सपोर्ट और भेजें</h3>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleSave} disabled={saving} className={`btn-primary min-h-[44px] ${isDirty ? 'ring-2 ring-amber-400 ring-offset-1' : ''}`} title={isDirty ? 'अनसेव्ड बदलाव हैं — Save दबाने पर ही सबके फोन पर जाएँगे' : 'सेव किया हुआ डेटा cloud में सिंक है'}>{saving?'Saving…':isDirty?'💾 Save *':'💾 Save'}</button>
          {isDirty && (
            <button onClick={handleDiscard} className="btn-ghost border border-slate-300 text-slate-600 hover:text-rose-700 min-h-[44px]" title="बिना सेव के बदलाव हटाकर पुराना डेटा लौटाएँ">↺ बदलाव हटाएँ</button>
          )}
          <ExportMenu disabled={imgSharing} onExport={handleExport}/>
          <button onClick={handleShareWhatsApp} disabled={imgSharing} className="btn bg-[#128C7E] text-white font-semibold min-h-[44px]" title="Supply Position की फोटो WhatsApp में भेजें"><WhatsAppIcon size={20}/> WhatsApp</button>
        </div>
      </div>
      <details className="card p-3"><summary className="cursor-pointer font-semibold text-sm">AppSavy login / कनेक्शन</summary><AppSavySettings /></details>

      {/* ══════════════════════════════════════════════════
          TIER33 — SAVED CONFIRMED EVENTS = APPSAVY PUSH SOURCE
          Owner's human-review flow: OCR drafts → operator
          corrects/approves (✏️ / tick) → boxes → grid fixes →
          ONLY this reviewed list ever pushes to AppSavy.
          ══════════════════════════════════════════════════ */}
      <div className="card p-3 no-print border-emerald-300">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="min-w-0">
            <div className="font-bold text-sm text-emerald-900">
              🚀 AppSavy Push — reviewed events
              <span className="ml-1 font-normal text-[11px] text-emerald-700">({record.date})</span>
            </div>
            <p className="text-xs text-emerald-800">जाँचे और सेव किए events यहाँ से भेजें।</p>
          </div>
          {dateEvents.length === 0 && (
            <button
              type="button"
              onClick={() => setGridAddEvent(true)}
              className="shrink-0 text-[11px] font-bold rounded-lg px-2.5 py-1.5 border-2 border-dashed border-emerald-400 text-emerald-700 hover:bg-emerald-50"
              title="AI के बिना — operator का अपना event (बिलकुल सही data, push-safe)"
            >+ ✏️ हाथ से event</button>
          )}
        </div>
        {dateEvents.length > 0 ? (
          <RemarksEventsPanel
            remarks={{ events: dateEvents }}
            included={dateEvents.map(() => true)}
            scanDate={record.date}
            showInclude={false}
            editable
            onEditEvent={handleGridEventEdit}
            onRemoveEvent={handleGridEventRemove}
            onAddEvent={handleGridEventAdd}
            onPushEventEdited={handlePushEventEdited}
          />
        ) : (
          <p className="text-xs text-slate-600">इस तारीख के events नहीं हैं। फोटो पढ़ें या हाथ से event जोड़ें।</p>
        )}
        {/* Empty-state manual add — opens the shared editor */}
        {gridAddEvent && (
          <RemarkEventEditModal
            event={null}
            onSave={handleGridEventAdd}
            onClose={() => setGridAddEvent(false)}
          />
        )}
      </div>

      {/* ── Last AI Scan Report (05-Sep-2026 owner device-round) ──
          The owner went looking for this in Settings after a टिप्पणी
          scan and found nothing — two causes: this camera never wrote
          the report (fixed above) and the card only existed in Settings.
          It now lives HERE too (next to the push card) and in Settings,
          always visible, with the flow badge showing which camera's
          scan it holds. Empty state points to the two OCR cameras. */}

      {/* ── WhatsApp Preview ── */}
      

      {/* ── Toast ── */}
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-xl shadow-premium text-sm font-semibold max-w-sm ${
            toast.kind === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* ── Remarks OCR Loading Overlay ── */}


      {/* ── Remarks OCR Photo source sheet (native only) ── */}
      <PhotoSourceSheet open={remarksSourceSheet} onSelect={runRemarksCamera} onPhoto={startRemarksPipeline} onClose={() => setRemarksSourceSheet(false)} hint="टिप्पणी में Trip / B-D / S-D और समय साफ दिखने चाहिए।" />

      {/* ── Remarks Crop Modal — photo RETAINED on close (strip above) ── */}
      {remarksCropOpen && pendingRemarksPhoto && (
        <ImageCropModal
          imageSrc={pendingRemarksPhoto}
          onCrop={handleRemarksCroppedPhoto}
          onCancel={() => setRemarksCropOpen(false)}
        />
      )}

      {/* ── Remarks OCR Confirm Modal ── */}
      {remarksPreview && (
        <RemarksOcrModal
          remarks={remarksPreview.remarks}
          imageUrl={remarksPreview.imageUrl}
          scanDate={remarksPreview.scanDate}
          onApply={applyRemarksOcrEvents}
          onCancel={() => setRemarksPreview(null)}
          onRetry={() => handleRemarksCroppedPhoto(remarksPreview.imageUrl, { scanDate: remarksPreview.scanDate })}
          onRemarksEdit={updateRemarksPreviewEvents}
          onPushEventEdited={handleOcrPushEventEdited}
        />
      )}

      {/* ══════════════════════════════════════════════
          RECEIPT PRINT LAYOUT — hidden on screen,
          visible only when body.print-supply is set.
          80mm thermal receipt width.
          ══════════════════════════════════════════════ */}
      <ReceiptLayout record={record} station={station} />
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
   RECEIPT LAYOUT — 80mm slip print
   ───────────────────────────────────────────────────────────── */
function ReceiptLayout({ record, station }) {
  if (!record) return null;

  const [dd, mm, yyyy] = record.date.split('-');
  const days = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
  const dt = new Date(`${yyyy}-${mm}-${dd}`);
  const dayName = days[dt.getDay()] || '';

  const mainFeeders = SUPPLY_FEEDERS.filter((f) => !f.isCapBank);
  const capBank     = SUPPLY_FEEDERS.find((f) => f.isCapBank);

  return (
    <div
      id="supply-receipt"
      style={{
        display: 'none',          /* hidden on screen */
        fontFamily: "'Courier New', Courier, monospace",
        fontSize: '11pt',
        width: '72mm',
        margin: '0 auto',
        color: '#000',
        lineHeight: 1.4,
      }}
    >
      {/* ── Header ── */}
      <div style={{ textAlign: 'center', borderBottom: '1px dashed #000', paddingBottom: '4px', marginBottom: '4px' }}>
        <div style={{ fontWeight: 900, fontSize: '10pt', letterSpacing: '0.03em' }}>
          Supply Position
        </div>
        <div style={{ fontWeight: 700, fontSize: '9pt' }}>
          132 KV S/S KAURIRAM
        </div>
      </div>

      {/* ── Date ── */}
      <div style={{ textAlign: 'center', marginBottom: '4px', fontSize: '10pt', fontWeight: 700 }}>
        {dd}/{mm}/{yyyy} &nbsp;({dayName})
      </div>

      <div style={{ borderBottom: '1px dashed #000', marginBottom: '4px' }} />

      {/* ── Feeder rows ──
          BUGFIX (27-Aug-2026, audit-2 #10): previously a <div> was rendered
          as a direct child of <tbody>, which violates HTML spec (tbody may
          only contain <tr>). Print engines (e.g. Chrome headless, jsPDF
          html2canvas) were tolerant but the DOM was malformed. Now each row
          is wrapped in <tr><td> with the grid-div living inside the <td>. */}
      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '9pt' }}>
        <tbody>
          {mainFeeders.map((f) => {
            const fd     = record.feeders[f.id] || {};
            const supply = fd.supply || f.defaultHrs;
            const bd     = Number(fd.bdMinutes) || 0;

            const eventParts = [];
            const loc = (fd.location || fd.bdLocation || fd.tripLocation || 'dist') === 'trans' ? 'Trans End' : 'Dist End';

            // Tripping parts
            for (const [minF, cntF, label] of [
              ['ocMin', 'oc', 'O/C'],
              ['efMin', 'ef', 'E/F'],
              ['ocefMin', 'ocef', 'O/C+E/F'],
              ['ufrMin', 'ufr', 'UFR'], // ★ T80
            ]) {
              const mins  = Number(fd[minF]) || 0;
              const count = Number(fd[cntF]) || 0;
              const durStr = minsToHHMM(mins);
              if (count > 0 && mins > 0) {
                eventParts.push(`${count} trip${count > 1 ? 's' : ''} ${durStr} hr ${label}`);
              } else if (count > 0) {
                eventParts.push(`${count} ${label} trip${count > 1 ? 's' : ''}`);
              } else if (mins > 0) {
                eventParts.push(`${durStr} hr ${label}`);
              }
            }
            // Major downtime
            if (bd > 0) {
              const rawType = normalizeBdType(fd.bdType);
              const typeLabel = rawType === 'bdsd' ? 'B/D+S/D' : rawType === 'roasting' ? 'Rostering' : 'S/D';
              eventParts.push(`${minsToHHMM(bd)} hrs ${typeLabel}`);
            }
            if (eventParts.length > 0) eventParts.push(loc);
            if (fd.remark) eventParts.push(fd.remark);
            const eventText = eventParts.join(', ');

            return (
              <tr key={f.id}>
                <td style={{ padding: 0, border: 'none' }}>
                  <div
                    style={{
                      display: 'grid',
                      // Column 1: feeder name + arrow + supply — stays together
                      // Column 2: event details — wraps WITHIN col 2 only
                      gridTemplateColumns: eventText ? 'auto 1fr' : '1fr',
                      gap: 0,
                      marginBottom: '3px',
                      fontSize: '8.5pt',
                      alignItems: 'start',
                    }}
                  >
                    <span style={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {f.name} --&gt; {supply} h{eventText ? '\u00a0' : ''}
                    </span>
                    {eventText && (
                      <span style={{ fontWeight: 400, wordBreak: 'break-word' }}>
                        {eventText}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {/* ── Capacitor Bank ── */}
      {capBank && (
        <>
          <div style={{ borderBottom: '1px dashed #000', margin: '4px 0' }} />
          <table style={{ width: '100%', fontSize: '9pt' }}>
            <tbody>
              <tr>
                <td>Capacitor Bank</td>
                <td style={{ textAlign: 'right', fontWeight: 700 }}>
                  {record.feeders[capBank.id]?.supply || '00:00'} h
                </td>
              </tr>
            </tbody>
          </table>
        </>
      )}

      {/* ── Signature ── */}
      <div style={{ borderTop: '1px dashed #000', marginTop: '8px', paddingTop: '6px', fontSize: '8.5pt' }}>
        <div>Operator: ____________________</div>
        <div style={{ marginTop: '4px' }}>Time: __________</div>
      </div>

      {/* ── Footer ── */}
      <div style={{ borderTop: '1px dashed #000', marginTop: '6px', paddingTop: '3px', textAlign: 'center', fontSize: '7pt', color: '#555' }}>
        ERP: 17400793 · {station?.divisionEn || 'Tr. Div-II, Gorakhpur'}
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
   FEEDER CARD — one per 33KV feeder
   ───────────────────────────────────────────────────────────── */
function FeederCard({ feeder, data, onChange }) {
  const ocMin   = Number(data.ocMin)   || 0;
  const efMin   = Number(data.efMin)   || 0;
  const ocefMin = Number(data.ocefMin) || 0;
  const ufrMin  = Number(data.ufrMin)  || 0; // ★ T80
  const bd      = Number(data.bdMinutes) || 0;
  const trips   = (Number(data.oc) || 0) + (Number(data.ef) || 0) + (Number(data.ocef) || 0)
                + (Number(data.ufr) || 0); // ★ T80
  const totalDowntime = ocMin + efMin + ocefMin + ufrMin + bd;
  const hasEvent = totalDowntime > 0 || trips > 0;

  // Owner taxonomy 05-Sep-2026 (S/D · B/D+S/D · Rostering — T79 rename): legacy
  // records saved with bdType 'bd' normalize to 'bdsd' — a B/D-
  // flagged feeder can't be tried before an S/D, so B/D always
  // completes via S/D. Default pre-selection: 'sd' (S/D can be
  // taken on ANY running feeder for maintenance).
  const bdTypeNorm = normalizeBdType(data.bdType);
  // Backward compat: merged location
  const locationVal = data.location || data.bdLocation || data.tripLocation || 'dist';

  return (
    <div className={`card overflow-hidden transition-all ${hasEvent ? 'ring-2 ring-amber-400/60' : ''}`}>
      {/* Card header */}
      <div className={`px-4 py-2.5 flex items-center justify-between ${
        hasEvent
          ? 'bg-gradient-to-r from-teal-700 via-teal-800 to-amber-800'
          : 'bg-gradient-to-r from-teal-700 to-teal-900'
      } text-white`}>
        <div className="flex items-center gap-2">
          <span className="text-teal-300 text-sm">⚡</span>
          <span className="font-bold text-sm">{feeder.name}</span>
        </div>
        <div className="flex items-center gap-2">
          {totalDowntime > 0 && (
            <span className="text-[10px] bg-amber-500/30 text-amber-200 px-2 py-0.5 rounded-full">
              ↓ {minsToHHMM(totalDowntime)} hrs
            </span>
          )}
          <span className="bg-white/20 rounded-lg px-2.5 py-1 text-sm font-mono font-bold">
            {data.supply || feeder.defaultHrs} hrs
          </span>
        </div>
      </div>

      <div className="p-3 space-y-3 bg-white">
        {/* Supply time (auto-computed or manual override) */}
        <div className="flex items-center gap-3">
          <span className="text-xs font-semibold text-slate-500 w-14 shrink-0">Supply</span>
          <TimeInput
            value={data.supply || feeder.defaultHrs}
            onChange={(v) => onChange('supply', v)}
          />
          <span className="text-xs text-slate-400">hrs</span>
          {totalDowntime > 0 && (
            <span className="text-[10px] text-teal-600 bg-teal-50 px-2 py-0.5 rounded-full">
              24:00 − {minsToHHMM(totalDowntime)} hrs
            </span>
          )}
        </div>

        {/* ── Trippings: Duration (min) + Count (+/−) ── */}
        <div className="border-t border-slate-100 pt-2.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-2">
            Trippings
          </div>
          <div className="space-y-1.5">
            {[
              { minField: 'ocMin',   countField: 'oc',   label: 'O/C',     color: 'amber'  },
              { minField: 'efMin',   countField: 'ef',   label: 'E/F',     color: 'rose'   },
              { minField: 'ocefMin', countField: 'ocef', label: 'O/C+E/F', color: 'purple' },
              { minField: 'ufrMin',  countField: 'ufr',  label: 'UFR',     color: 'cyan'   }, // ★ T80
            ].map(({ minField, countField, label, color }) => (
              <div key={minField} className="flex items-center gap-1.5">
                <span className={`text-xs font-bold w-14 shrink-0 text-${color}-700`}>{label}</span>
                <input
                  type="number"
                  min="0"
                  value={data[minField] || ''}
                  onChange={(e) => onChange(minField, e.target.value === '0' ? '' : e.target.value)}
                  placeholder="0"
                  className="w-14 h-7 text-center text-sm font-bold border rounded-lg bg-white text-slate-800 border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-400"
                />
                <span className="text-[10px] text-slate-400 shrink-0">min</span>
                <TripCounter value={data[countField] || ''} onChange={(v) => onChange(countField, v)} color={color} />
                <span className="text-[10px] text-slate-400 shrink-0">trips</span>
              </div>
            ))}
          </div>
        </div>

        {/* ── Major Downtime: Duration (HH:MM) + Type + Remark ── */}
        <div className="border-t border-slate-100 pt-2.5">
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wide mb-1.5">
            Major Downtime (S/D · B/D+S/D · Rostering)
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <TimeInput
              value={bd > 0 ? minsToHHMM(bd) : ''}
              onChange={(v) => {
                const mins = hhmToMins(v);
                onChange('bdMinutes', mins > 0 ? mins : '');
              }}
            />
            <span className="text-xs text-slate-400">hrs</span>
            <TogglePair
              options={[
                { val: 'sd',       label: 'S/D' },
                { val: 'bdsd',     label: 'B/D + S/D' },
                { val: 'roasting', label: 'Rostering' }, /* T79 */
              ]}
              value={bdTypeNorm}
              onChange={(v) => onChange('bdType', v)}
              activeColor="bg-teal-700 text-white"
            />
            <input
              type="text"
              value={data.remark || ''}
              onChange={(e) => onChange('remark', e.target.value)}
              placeholder="Remark (optional)"
              className="flex-1 min-w-[100px] h-8 px-2 text-xs border rounded-lg bg-white text-slate-700 border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-400"
            />
          </div>
        </div>

        {/* ── Shared Location ── */}
        <div className="border-t border-slate-100 pt-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-slate-500 w-14 shrink-0">Location</span>
            <TogglePair
              options={[
                { val: 'dist',  label: 'Dist END' },
                { val: 'trans', label: 'Trans END' },
              ]}
              value={locationVal}
              onChange={(v) => onChange('location', v)}
              activeColor="bg-teal-700 text-white"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Compact pill-toggle group (radio-style, single-select). */
function TogglePair({ options, value, onChange, activeColor }) {
  return (
    <div className="flex gap-1 flex-wrap">
      {options.map(({ val, label }) => (
        <button
          key={val}
          type="button"
          onClick={() => onChange(val)}
          className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
            value === val
              ? activeColor
              : 'bg-slate-100 text-slate-600 hover:bg-teal-50 hover:text-teal-800'
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** +/− counter with colour coding for trip types. */
function TripCounter({ value, onChange, color = 'teal' }) {
  const n = Number(value) || 0;
  const colorMap = {
    amber:  { btn: 'hover:bg-amber-100 hover:text-amber-800',  badge: 'bg-amber-50 text-amber-800 border-amber-200'  },
    rose:   { btn: 'hover:bg-rose-100 hover:text-rose-800',    badge: 'bg-rose-50 text-rose-800 border-rose-200'    },
    purple: { btn: 'hover:bg-purple-100 hover:text-purple-800', badge: 'bg-purple-50 text-purple-800 border-purple-200' },
    teal:   { btn: 'hover:bg-teal-100 hover:text-teal-800',    badge: 'bg-teal-50 text-teal-800 border-teal-200'    },
  };
  const c = colorMap[color] || colorMap.teal;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onChange(Math.max(0, n - 1) === 0 ? '' : Math.max(0, n - 1))}
        className={`w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-bold text-base transition-all ${c.btn} flex items-center justify-center`}
      >&#8722;</button>
      <input
        type="number"
        min="0"
        value={value}
        onChange={(e) => onChange(e.target.value === '0' ? '' : e.target.value)}
        placeholder="0"
        className={`w-12 h-7 text-center text-sm font-bold border rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-400 ${n > 0 ? c.badge + ' border' : 'bg-white text-slate-600 border-slate-300'}`}
      />
      <button
        type="button"
        onClick={() => onChange(n + 1)}
        className={`w-7 h-7 rounded-lg bg-slate-100 text-slate-600 font-bold text-base transition-all ${c.btn} flex items-center justify-center`}
      >&#43;</button>
    </div>
  );
}


/** WhatsApp brand icon */
function WhatsAppIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
    </svg>
  );
}

/* ─────────────────────────────────────────────────────────────
   RemarksOcrModal — confirm the AI-parsed टिप्पणी events before
   they land in the boxes (Supply Position's DEDICATED camera
   flow, 04-Sep-2026). All extracted rows start selected. The
   operator can uncheck any row before Apply; confidence warnings remain.
   ───────────────────────────────────────────────────────────── */
export function RemarksOcrModal({ remarks, imageUrl, scanDate, onApply, onCancel, onRemarksEdit, onPushEventEdited, onRetry }) {
  const remarkEvents = Array.isArray(remarks?.events) ? remarks.events : [];
  const [eventsIncluded, setEventsIncluded] = useState(() =>
    remarkEvents.map(() => true)
  );
  const toggleEventIncl = (i) =>
    setEventsIncluded(prev => prev.map((v, j) => (j === i ? !v : v)));
  const includedEvents = remarkEvents.filter((_, i) => eventsIncluded[i]);
  /* TIER33: ✏️ edits fix the AI's misread BEFORE Apply — the modal's
     event list (parent state) is updated in place, so Apply, the
     boxes AND the later push all carry the corrected event. */
  const handleEdit = (i, canonicalEv) => {
    const next = [...remarkEvents];
    next[i] = canonicalEv;
    // A manually corrected row is selected; the operator may uncheck it again.
    setEventsIncluded(prev => prev.map((v, j) => (j === i ? true : v)));
    onRemarksEdit?.(next);
  };
  const handleRemove = (i) => {
    const next = remarkEvents.filter((_, j) => j !== i);
    setEventsIncluded(prev => prev.filter((_, j) => j !== i));
    onRemarksEdit?.(next);
  };
  const handleAdd = (canonicalEv) => {
    setEventsIncluded(prev => [...prev, true]);
    onRemarksEdit?.([...remarkEvents, canonicalEv]);
  };
  const agents = Array.isArray(remarks?.__agents) ? remarks.__agents : [];
  const okAgents = agents.filter(a => a.status === 'ok' || a.status === 'single');
  const perfectAgents = agents.filter(a => a.status === 'ok' && a.perfect);
  const raceSec = remarks?.__race?.totalMs ? (remarks.__race.totalMs / 1000).toFixed(1) : null;

  return (
    <div data-supply-ocr-review className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 no-print">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] min-h-0 flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-violet-700 to-violet-900 text-white px-5 py-4 rounded-t-2xl flex items-center justify-between">
          <div>
            <div className="font-bold text-lg">⚡ OCR — Trip / B-D / S-D Events</div>
            <div className="text-violet-200 text-xs mt-0.5">
              {remarks?.__timeRows?.length?`${remarks.__timeRows.length} समय वाली entries · `:''}{remarkEvents.length} पूरे events मिले{scanDate ? ` · ${scanDate}` : ''}
              {okAgents.length > 0 && (
                <span className="ml-1">
                  · <b className="text-emerald-300">{okAgents.length}</b> reader से मसौदा
                  {raceSec && <span> · race {raceSec}s</span>}
                </span>
              )}
            </div>
          </div>
          <button onClick={onCancel} className="text-violet-200 hover:text-white text-2xl leading-none">✕</button>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* ── Per-racer AI scorecard — same panel the Daily Entry
              readings modal shows: who read perfectly, who TIMED OUT.
              Collapsed by default; tap to expand (05-Sep-2026). ── */}
          <AgentReportPanel agents={remarks?.__agents} race={remarks?.__race} />
          {!!remarks?.__timeRows?.length&&<details data-supply-literal-times className="rounded-xl border border-violet-200 bg-violet-50 p-3 text-xs" open={remarkEvents.length===0}>
            <summary>फोटो से पढ़े {remarks.__timeRows.length} समय और टिप्पणी देखें</summary>
            <p className="mt-2">Trip/ON और वापसी/OFF की पूरी जोड़ी मिलने पर अवधि बनेगी। अधूरी entry भी यहाँ दिखती है; उसका दूसरा समय मूल फोटो से जाँचें।</p>
            <div className="overflow-auto"><table className="w-full mt-2"><thead><tr><th>समय</th><th>क्रिया</th><th>फीडर / पढ़ा टेक्स्ट</th></tr></thead><tbody>{remarks.__timeRows.map((r,i)=><tr key={i}><td className="align-top pr-2 whitespace-nowrap">{Array.isArray(r)?r[0]||'?':r?.time||'?'}</td><td className="align-top pr-2">{{trip:'Trip',restore:'वापस चालू',cap_on:'Capacitor ON',cap_off:'Capacitor OFF',other:'अन्य'}[Array.isArray(r)?r[1]:r?.action]||'अस्पष्ट'}</td><td>{((Array.isArray(r)?r[3]:r?.feederIds)||[]).map?.(supplyEquipmentLabel).join(', ')}<p>{Array.isArray(r)?r[5]:r?.quote}</p></td></tr>)}</tbody></table></div>
          </details>}

          <RemarksEventsPanel
            remarks={remarks}
            included={eventsIncluded}
            onToggleIncl={toggleEventIncl}
            scanDate={scanDate}
            editable
            onEditEvent={handleEdit}
            onRemoveEvent={handleRemove}
            onAddEvent={handleAdd}
            onPushEventEdited={onPushEventEdited}
          />
          {remarkEvents.length === 0 && !remarks?.__error && (
            <p className="text-sm text-slate-500 bg-amber-50 border border-amber-200 rounded-xl px-3 py-3">
              {remarks?.__source==='offline'?'Offline OCR इस लिखावट से feeder और सही समय वाला पूरा event नहीं पढ़ पाया। पास से crop करें, entries हाथ से जाँचें या OpenRouter/Gemini चुनें।':'इस scan में पूरा timed fault event नहीं मिला। टिप्पणी में entries हों तो पास से crop करके दोबारा जाँचें।'}
            </p>
          )}

          {/* Captured image preview — TIER34.2: tap to zoom full-screen
              so the operator can cross-check a ⚠ event's time / fault
              against the photo WITHOUT leaving the confirm modal. */}
          <ZoomableImage
            src={imageUrl}
            alt="Captured remarks section"
            className="max-h-56"
            hint="🔍 फोटो पर tap करके बड़ा करें — ⚠ event की entry से मिलाएँ"
          />
          {remarks?.__rawText&&<details className="text-xs"><summary>Offline OCR का पढ़ा text — फोटो से जाँचें</summary><pre className="whitespace-pre-wrap bg-slate-50 p-2">{remarks.__rawText}</pre></details>}

          <p className="text-xs text-amber-900">समय और फीडर फोटो से मिलाकर ही Apply करें।</p>
          <InfoDisclosure label="Apply करने पर क्या होगा">
            सभी events चुने हैं; गलत या अनचाही entry सुधारें या अनचेक करें। Apply के बाद चुनी readings बॉक्स में भरकर सेव होंगी। AppSavy push में यही सुधारी हुई entries जाएँगी।
          </InfoDisclosure>
          {remarks?.__error && onRetry && imageUrl && <button type="button" data-retry-remarks-photo className="btn-primary min-h-11" onClick={onRetry}>↻ इसी फोटो से फिर पढ़ें</button>}

        </div>

        {/* Footer */}
        <div className="px-5 py-4 border-t border-slate-100 flex gap-3 justify-end">
          <button onClick={onCancel} className="btn-ghost">रद्द करें / Cancel</button>
          <button
            onClick={() => {const pending=includedEvents.filter(e=>e.requiresFaultChoice||e.faultType==='unknown');if(pending.length){alert('पहले ट्रिप फ्लैग चुनें: '+pending.map(e=>e.feederName||e.feederId).join(', '));return;}onApply(includedEvents)}}
            disabled={remarkEvents.length === 0}
            className="btn-primary bg-violet-600 hover:bg-violet-700 disabled:opacity-40"
          >
            ✅ Apply — बॉक्स में भरें ({includedEvents.length} events)
          </button>
        </div>
      </div>
    </div>
  );
}

import GlassKpi from './GlassKpi.jsx';
import { takeSheetPhoto } from '../lib/sheetCamera.js';
import ExportMenu from './ExportMenu.jsx';
import MaximumLoad33Card from './MaximumLoad33Card.jsx';
import React, { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import {
  todayDDMMYYYY,
  prettyDate,
  weekdayHi,
  ddmmyyyyToInput,
  inputToDDMMYYYY,
  prevDay,
  nextDay,
} from '../lib/dateUtils.js';
import {
  loadOrSeedDay,
  saveDay,
  deleteDay,
  propagateToNextDay,
  emptyDayRecord,
  getDay,
} from '../lib/db.js';
import { pushDay, pullAll } from '../lib/sync.js';
import { runCloudSteps, safeCloudText } from '../lib/cloudSyncStatus.js';
// ★ v1.3.98 (owner rule 15-Nov-2026): बिना Save के बदलाव सिर्फ़ session-draft
// में रहते हैं — सेव/सिंक सिर्फ़ 💾 Save बटन से।
import { getDraft, setDraft, clearDraft, CLOUD_APPLIED_EVENT } from '../lib/drafts.js';
// audit-3 M6: full cloud pull includes supply + tripping stores.
import { pullSupplyDays } from '../lib/supplyDb.js';
import { pullTrippingRecords } from '../lib/tripping.js';
import { computeDay, fmt, fmtPct } from '../lib/calc.js';
import { SECTION_ORDER, DIR_SHORT } from '../config/feeders.js';
import { printDaily } from '../lib/print.js';
import { exportDailyPdf, exportDailyJpg } from '../lib/pdf.js';
import {deskewPhotoDataUri} from '../lib/photoDeskew.js';
import { ocrLogSheet, resizeImageToBase64, normalizeOrientationForOcr, getGeminiKey, getOcrProvider, warmupGeminiConnection, assessPhotoQuality, buildAdaptiveBaselines, APP_VERSION } from '../lib/ocr.js';
// TIER34.2 (चरण 4 Review Speed): rolling 20-scan history — every
// readings-camera scan also lands in the 'ocrScanHistory' ring
// buffer (Settings/Supply Position dashboard), not just the single
// last-report entry.
import { pushScanReport } from '../lib/scanHistory.js';
import { pushScanLog, collectNetInfo } from '../lib/scanLog.js'; /* ★ T88: हर scan का log + ★ T103 नेट snapshot */
/* ★ T103: OCR इश्यू — ऐप में + ऑनलाइन दर्ज (owner directive 13-Oct) */
import { recordOcrIssue } from '../lib/ocrIssues.js';
// (04-Sep-2026 night) The टिप्पणी/REMARKS fault-event parse moved to
// SupplyPosition's OWN dedicated OCR camera (owner directive): the
// energy-entry scan below now reads ONLY meter numbers — one race,
// no remarks prompt — so it comes back FASTER; the trip/bd/sd/
// roasting events are scanned from the Supply Position tab with a
// remarks-only prompt, so neither AI call confuses the two log
// sections. The handoff contract still lives in remarksParser.js.
import ImageCropModal from './ImageCropModal.jsx';
// TIER34.2 (चरण 4 Review Speed): photo cross-check zoom — the small
// thumbnail in the OCR confirm modal can't show meter digits; tap →
// full-screen pinch-zoom viewer (same component in BOTH cameras).
import ZoomableImage from './ZoomableImage.jsx';
// SHARED (05-Sep-2026): per-racer scorecard extracted from this file
// so the Supply Position टिप्पणी modal renders the identical agent
// report — the owner checks "who read perfectly / who timed out"
// from BOTH OCR cameras now.
import AgentReportPanel from './AgentReportPanel.jsx';
import {loadDailyMeterContext} from '../lib/dailyOcrContext.js';
import OfflineOcrPanel from './OfflineOcrPanel.jsx';

export default function DailyEntry({ feeders, station, refreshSignal, onSaved, onCloudResult, onCloudStep }) {
  const [date, setDate] = useState(todayDDMMYYYY());
  const [record, setRecord] = useState(null);
  const [seeded, setSeeded] = useState(false);
  const [toast, setToast] = useState(null);
  const [saving, setSaving] = useState(false);
  const [gridOcrBusy,setGridOcrBusy]=useState(false);
  // FIX-2: loadOrSeedDay() throw होने पर record null रह जाता था और पूरा ग्रिड
  // "Loading…" पर अटक जाता था (input fields दिखते ही नहीं थे)।
  const [loadError, setLoadError] = useState(null);

  // ★ v1.3.98 (owner rule): auto-save हटा — सिर्फ़ Save बटन commit करता है।
  // Status: 'idle' | 'dirty' | 'saving' | 'saved' | 'synced' | 'error' | 'local-error'
  const [autoStatus, setAutoStatus] = useState('idle');
  const recordRef = useRef(null); // latest record — draft flush + cloud listener इसी से पढ़ते हैं
  recordRef.current = record;
  const dateRef = useRef(date);
  dateRef.current = date;
  const autoStatusRef = useRef(autoStatus);
  autoStatusRef.current = autoStatus;
  // ★ v1.3.98: खुली तारीख़ पर cloud से नया सेव आया और फॉर्म dirty है → banner
  const [cloudNewer, setCloudNewer] = useState(false);

  const loadDay = useCallback(async (d, signal) => {
    // FIX-2a: feeders अभी लोड नहीं हुए — record null मत छोड़ो, वरना UI
    // हमेशा "Loading…" दिखाता रहेगा और कोई input field render नहीं होगा।
    if (!feeders.length) return;
    // ★ v1.3.98: session draft पहले — बिना Save छोड़ा काम इसी session में
    // लौट आए; ऐप रीस्टार्ट पर draft नहीं बचता, सिर्फ़ सेव किया डेटा दिखता है।
    const draft = getDraft('days', d);
    if (draft?.record) {
      if (signal?.aborted) return;
      setRecord(draft.record);
      setSeeded(false);
      setLoadError(null);
      setAutoStatus('dirty');
      setCloudNewer(!!draft.cloudNewer);
      return;
    }
    setCloudNewer(false);
    try {
      const { record: rec, seeded: s } = await loadOrSeedDay(d, feeders);
      // BUGFIX (27-Aug-2026, audit-3 M1): the old `cancelled` flag in the
      // effect below only guarded the console.error — this setRecord ran
      // even when the user had already moved to another date, so a slow
      // load for date A could overwrite the freshly loaded record for
      // date B. Bail out if a newer load (or unmount) superseded us.
      if (signal?.aborted) return;
      setRecord(rec);
      setSeeded(s);
      setLoadError(null);
    } catch (err) {
      if (signal?.aborted) return;
      // FIX-2b: IndexedDB fail (private mode / WebView storage disabled) पर भी
      // खाली editable record दिखाओ ताकि data entry रुके नहीं।
      console.error('[DailyEntry] loadOrSeedDay failed:', err);
      setRecord(emptyDayRecord(d, feeders));
      setSeeded(false);
      setLoadError(err?.message || String(err));
    }
    if (!signal?.aborted) setAutoStatus('idle');
  }, [feeders]);

  useEffect(() => {
    // BUGFIX (27-Aug-2026, audit-1 M3): add a `cancelled` flag so that
    // rapid ◀/▶ date changes don't let an older loadDay resolve last and
    // overwrite the correct date's record. Same pattern as PrintDaily.jsx.
    // BUGFIX (27-Aug-2026, audit-3 M1): use an AbortController and pass the
    // signal INTO loadDay so the guard actually prevents the stale
    // setRecord (previously the flag only suppressed the error log).
    const controller = new AbortController();
    loadDay(date, controller.signal).catch((e) => {
      if (!controller.signal.aborted) console.error('[DailyEntry] loadDay error:', e);
    });
    return () => { controller.abort(); };
  }, [date, loadDay]);

  const computed = useMemo(() => (record ? computeDay(record, feeders) : null), [record, feeders]);

  // ★ v1.3.98 (owner rule, 15-Nov-2026): auto-save + auto-push हटा।
  // अब हर cell-बदलाव फॉर्म को सिर्फ़ 'dirty' करता है — न IndexedDB-सेव,
  // न cloud-push। commit सिर्फ़ 💾 Save बटन से होता है (saveDay + pushDay)।
  // गलती से छू-मार का बदलाव Save न दबाए तो: तारीख/tab बदलने पर draft cache
  // में session-भर सुरक्षित, ऐप बंद होने पर मिट जाता है — पुराना सेव किया
  // डेटा ही लौट आता है (न इस फोन पर, न cloud पर, न किसी और फोन पर जाता है)।
  const markDirty = useCallback(() => {
    setAutoStatus('dirty');
  }, []);

  // तारीख बदलने / tab छोड़ने पर चालू काम सिर्फ़ session-draft में रखो
  // (IndexedDB-सेव नहीं — वह Save बटन का काम है)।
  useEffect(() => {
    return () => {
      const rec = recordRef.current;
      if (rec && autoStatusRef.current === 'dirty') {
        setDraft('days', rec.date, rec);
      }
    };
  }, [date]);

  const updateCell = (key, field, value) => {
    setRecord((prev) => ({
      ...prev,
      rows: {
        ...prev.rows,
        [key]: { ...prev.rows[key], [field]: value },
      },
    }));
    markDirty();
  };

  const handleSave = async ({ print = false } = {}) => {
    if (!record) return null;
    setSaving(true);
    setAutoStatus('saving');
    try {
      const saved = await saveDay(record);
      await propagateToNextDay(saved, feeders);
      clearDraft('days', saved.date); // ★ v1.3.98: commit हुआ — draft की ज़रूरत नहीं
      setAutoStatus('saved');
      const cloud = await pushDay(saved);
      setAutoStatus(cloud.ok ? 'synced' : 'error');
      setToast({
        kind: cloud.ok ? 'success' : 'warn',
        msg: cloud.ok
          ? `✅ ${saved.date} — Supabase में सेव हो गया`
          : `💾 ${saved.date} — लोकल सेव हुआ (Supabase: ${cloud.message})`,
      });
      onSaved?.();
      onCloudResult?.(cloud);
      if (print) {
        window.dispatchEvent(
          new CustomEvent('substation:print-daily', {
            detail: { date: saved.date, record: saved },
          })
        );
        await printDaily(`Substation Daily Energy Log - ${saved.date}`);
      }
      return saved;
    } catch (e) {
      setAutoStatus('error');
      setToast({ kind: 'error', msg: e.message });
      return null;
    } finally {
      setSaving(false);
    }
  };

  // ★ v1.3.98: ↺ बदलाव हटाओ — बिना Save के बदलाव draft सहित मिटाकर
  // पुराना सेव किया डेटा वापस लोड (owner rule: "पुराना डाटा")।
  const handleDiscard = async () => {
    clearDraft('days', date);
    setCloudNewer(false);
    await loadDay(date);
    setToast({ kind: 'success', msg: `↺ ${date} — बदलाव हटाए गए, पुराना सेव किया डेटा लौट आया` });
  };

  const handleDelete = async () => {
    if (!record) return;
    if (!confirm(`Delete record for ${record.date}? This cannot be undone.`)) return;
    await deleteDay(record.date);
    clearDraft('days', record.date); // ★ v1.3.98: मिटाई तारीख़ का draft भी साफ़
    setToast({ kind: 'success', msg: `Deleted ${record.date}` });
    await loadDay(date);
    onSaved?.();
  };

  // Load previous data from Supabase cloud manually
  const [cloudLoading, setCloudLoading] = useState(false);
  // NEW (27-Aug-2026): JPG export state — separate from any save/print state
  // so we can show a "Generating…" spinner without affecting other buttons.
  const [exportingJpg, setExportingJpg] = useState(false);

  // When cloud pull completes (refreshSignal changes), silently reload
  // data for the current date WITHOUT clearing record (inputs stay visible).
  const isFirstSignal = useRef(true);
  useEffect(() => {
    if (isFirstSignal.current) { isFirstSignal.current = false; return; }
    if (!feeders.length) return;
    // ★ v1.3.98: अनसेव्ड (dirty) फॉर्म को silent reload से मत रगड़ो —
    // operator का चालू काम draft में सुरक्षित रहेगा; खुली तारीख़ पर cloud
    // से नया डेटा आएगा तो नीचे वाला listener ही सही action लेता है।
    if (autoStatusRef.current === 'dirty') return;
    loadDay(date).catch(() => {}); // silent background reload
  // (intentionally keyed on refreshSignal only — deliberate reload trigger)
  }, [refreshSignal]);

  // ★ v1.3.98 "सबके फोन पर सिंक": cloud pull ने खुली ही तारीख़ पर नया सेव
  // लगाया → dirty नहीं है तो चुपचाप live reload; dirty है तो फॉर्म न छेड़ो,
  // banner दिखाओ (Save दबाने पर यह फोन ऊपर लिख देगा, ↺ से cloud वाला लोड)।
  useEffect(() => {
    const onCloudApplied = (e) => {
      const dates = e?.detail?.dates || [];
      if (!dates.includes(dateRef.current)) return;
      if (autoStatusRef.current === 'dirty') { setCloudNewer(true); return; }
      loadDay(dateRef.current).catch(() => {});
    };
    window.addEventListener(CLOUD_APPLIED_EVENT, onCloudApplied);
    return () => window.removeEventListener(CLOUD_APPLIED_EVENT, onCloudApplied);
  }, [loadDay]);

  const handleCloudLoad = async () => {
    setCloudLoading(true);
    setToast(null);
    try {
      // Pull Tripping before Supply Position, which can update local tripping
      // timestamps when it recalculates monthly totals.
      const result = await runCloudSteps([
        ['Pull Daily Energy', pullAll],
        ['Pull Tripping', pullTrippingRecords],
        ['Pull Supply Position', pullSupplyDays],
      ], onCloudStep);
      if (result.count > 0 || result.results.some(step => step.ok)) {
        // ★ v1.3.98: operator ने खुद "Load from Cloud" दबाया है — draft
        // हटाकर cloud का ही डेटा दिखाओ (बिना Save के बदलाव नहीं बचेंगे)।
        clearDraft('days', date);
        setCloudNewer(false);
        await loadDay(date);
        onSaved?.();
      }
      const successMessage = result.count > 0
        ? `${result.count} रिकॉर्ड Supabase से अपडेट हुए।`
        : 'Supabase पर कोई नया बदलाव नहीं मिला।';
      setToast({ kind: result.ok ? 'success' : 'error', msg: result.ok ? successMessage : result.message });
    } catch (e) {
      setToast({ kind: 'error', msg: safeCloudText(e?.message || e) });
    } finally {
      setCloudLoading(false);
    }
  };


  // ── OCR Photo-to-Fill ────────────────────────────────────
  const cameraRef = useRef(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  // ★ TIER35: loading overlay का slow-scan hint (40s बाद) — धीमे
  // network / टूटे bridge पर operator को चुपचाप घुमाव न झेलना पड़े
  // (पुराने टूटे APK में यही camera 3-4 मिनट मौन घूमता था)।
  const [ocrSlowHint, setOcrSlowHint] = useState(false);
  useEffect(() => {
    if (!ocrLoading) { setOcrSlowHint(false); return; }
    const t = setTimeout(() => setOcrSlowHint(true), 40000);
    return () => clearTimeout(t);
  }, [ocrLoading]);
  // { readings, imageUrl } — READINGS ONLY. The टिप्पणी events moved
  // to SupplyPosition's dedicated OCR camera (see the import note):
  // this scan runs a single readings race, so the confirm modal
  // appears the moment the meter numbers are voted.
  const [ocrPreview, setOcrPreview] = useState(null);
  // Captured photo RETENTION (04-Sep-2026, "close करने पर फोटो भी बंद
  // हो जाती थी — दोबारा खींचनी पड़ती थी"): the photo survives closing
  // the crop modal. pendingPhoto holds the captured data URI; cropOpen
  // only toggles the modal. Closing the modal keeps the photo and shows
  // the re-crop strip below the toolbar — no re-shoot needed.
  const [pendingPhoto, setPendingPhoto] = useState(null); // captured data URI awaiting crop
  const [cropOpen, setCropOpen] = useState(false);        // crop modal visibility
  // OCR provider — "auto" | "gemini" | "mimo" (persisted to localStorage)
  const [ocrProvider, setOcrProviderState] = useState(() => getOcrProvider());
  // BUGFIX (31-Aug-2026, blank-screen regression): `providerLabel` was
  // previously declared ONLY as a local const inside handleCroppedPhoto,
  // while the OcrConfirmModal render below referenced it from component
  // scope. The moment an OCR result arrived (setOcrPreview), React threw
  // `ReferenceError: providerLabel is not defined` during render and
  // unmounted the WHOLE app — the "screen goes blank after photo" bug.
  // Hoisted here so the toast, the modal header, and the render all share
  // ONE component-scope definition.
  const providerLabel =
    ocrProvider === 'offline' ? 'Offline OCR'
    : ocrProvider === 'openrouter' ? 'OpenRouter Free'
    : ocrProvider === 'tokenharbor' ? 'TokenHarbor DeepSeek Free'
    : ocrProvider === 'groq' ? 'Groq Vision'
    : 'Gemini 3.8 Flash';
  useEffect(() => {
    window.dispatchEvent(new CustomEvent('kauriram-daily-grid-context', {
      detail: { dateIso: ddmmyyyyToInput(date) },
    }));
  }, [date]);
  useEffect(()=>{
    const changed=()=>setOcrProviderState(getOcrProvider());
    const reviewed=e=>{if(e.detail?.dateIso&&inputToDDMMYYYY(e.detail.dateIso)!==date){e.preventDefault();setToast({kind:'error',msg:'फोटो की reading तारीख और Daily Energy की तारीख अलग हैं।'});return}if(e.detail?.readings)setOcrPreview({...e.detail,existingReadings:recordRef.current?.rows||{},prevDayReadings:{}})};
    window.addEventListener('kauriram-ocr-provider-changed',changed);window.addEventListener('kauriram-offline-daily-reviewed',reviewed);
    return()=>{window.removeEventListener('kauriram-ocr-provider-changed',changed);window.removeEventListener('kauriram-offline-daily-reviewed',reviewed)};
  },[date]);
  // ── OCR photo source — native Camera/Gallery vs web file input ──
  // On the Android app, the WebView's <input type=file> has only two
  // modes under Capacitor's BridgeWebChromeClient: a `capture` attribute
  // opens the camera directly (gallery unreachable), and NO `capture`
  // attribute opens the system FILE MANAGER (camera unreachable, no
  // recent-photos view). Neither is what the user wants.
  //
  // So on native we show an in-app action sheet with TWO explicit entry
  // points, each backed by the @capacitor/camera plugin:
  //   📷 Camera  → CameraSource.Camera  → ACTION_IMAGE_CAPTURE (rear camera)
  //   🖼 Gallery → CameraSource.Photos  → Android Photo Picker (recent
  //                                        photos grid — NOT the file manager)
  // On web/PWA we keep the hidden file input (the browser's own picker
  // already offers camera + gallery on mobile Chrome/Safari).
  // If the plugin is missing (APK built without `npm run cap:sync`), we
  // degrade to the file input instead of dead-ending with an error.
  const isNativeCapacitor = () =>
    typeof window !== 'undefined' &&
    !!window.Capacitor &&
    typeof window.Capacitor.isNativePlatform === 'function' &&
    window.Capacitor.isNativePlatform();

  const [ocrSourceSheet, setOcrSourceSheet] = useState(false);

  const handleOcrPhotoClick = () => {
    if (ocrLoading||gridOcrBusy||record?.date!==date) return;
    // All providers share the same meter-box flow. Pass the selected
    // Daily Energy date so the operator does not have to enter it again.
    if(getOcrProvider()==='gemini')warmupGeminiConnection();
    window.dispatchEvent(new CustomEvent('kauriram-daily-grid-open', {
      detail: { dateIso: ddmmyyyyToInput(date) },
    }));
  };

  /** Launch the native camera / photo picker for one explicit source. */
  const runNativeCamera = async (source) => {
    setOcrSourceSheet(false);
    try {
      // Dynamic-import the camera plugin so it stays a lazy chunk and
      // the web bundle isn't bloated for the (rare) pure-web builds.
      // ★ 13-Nov-2026: in-app HD camera at the sensor's max resolution
      // (was the phone's camera app shrunk to 2560 px).
      const photo = await takeSheetPhoto(source, { title: 'Daily register की फोटो', mode: 'daily', quality: 92 });
      if (photo?.dataUrl) {
        await startOcrPipeline(photo.dataUrl);
        return;
      }
      // Rare: no dataUrl returned — nothing to do (user backed out).
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/cancel|cancell|user cancel|dismiss/i.test(msg)) return; // user backed out — silent
      if (/not implemented|unimplemented|not available|not found|module/i.test(msg)) {
        // Plugin not synced into the native project (stale APK build) —
        // degrade to the WebView file input so the button always works.
        console.warn('[ocr] @capacitor/camera unavailable — falling back to file input:', err);
        setToast({
          kind: 'error',
          msg: 'Camera plugin नहीं मिला — file picker खोल रहे हैं। APK दोबारा build करें (npm install && npm run cap:sync)।',
        });
        cameraRef.current?.click();
        return;
      }
      setToast({ kind: 'error', msg: `Camera Error: ${msg}` });
    }
  };

  /** Portrait-first OCR pipeline entry: normalise orientation, then crop.
   * The captured photo is RETAINED in pendingPhoto — closing the crop
   * modal never discards it (re-crop / use-full-photo strip below). */
  const startOcrPipeline = async (rawDataUri) => {
    try {
      // Keep the photo PORTRAIT for the AI: landscape shots of a portrait
      // log sheet read sideways. (User can fine-tune with ↻ Rotate in the
      // crop modal.) Portrait photos pass through untouched.
      const { dataUri, rotated } = await normalizeOrientationForOcr(rawDataUri);
      if (rotated) {
        setToast({
          kind: 'success',
          msg: '↻ फोटो को portrait (खड़ा) फॉर्मेट में घुमाया — AI बेहतर पढ़ेगा। दिशा गलत हो तो Crop screen पर ↻ Rotate दबाएँ।',
        });
      }
      // ★ TIER34 PHOTO QUALITY GATE (<300ms on-device, zero API cost):
      // a blurry / glare-blown / dark photo makes all 4 racers
      // mis-read the SAME way — the vote then confirms the error.
      // Warn BEFORE the crop modal; NON-BLOCKING (operator can retake,
      // crop tighter, or continue — review-first, we warn not forbid).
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
      setPendingPhoto(dataUri);
      setCropOpen(true);
    } catch {
      setPendingPhoto(rawDataUri);
      setCropOpen(true);
    }
  };

  const handleOcrFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = ''; // allow re-selecting same file

    try {
      // Read file as data URI
      const dataUri = await new Promise((res, rej) => {
        const reader = new FileReader();
        reader.onload = () => res(reader.result);
        reader.onerror = rej;
        reader.readAsDataURL(file);
      });

      // Portrait normalisation + crop modal — same pipeline as native photos
      await startOcrPipeline(dataUri);
    } catch (err) {
      setToast({ kind: 'error', msg: `Photo Error: ${err.message}` });
    }
  };

  // Called after the user crops (or skips cropping) the photo.
  // The photo is CONSUMED here (pendingPhoto cleared) — the retention
  // strip only shows for a photo that has not gone to OCR yet.
  // BUGFIX (27-Aug-2026, audit-2 LOW #11): added a `cancelled` ref so
  // that if the user navigates away from this tab during the (long)
  // OCR call, the eventual setOcrPreview doesn't fire on an unmounted
  // component (React "setState on unmounted" warning). The OCR result
  // is simply discarded — the user can re-take the photo when they
  // come back.
  const ocrCancelledRef = useRef(false);
  const handleCroppedPhoto = async (croppedDataUri) => {
    setCropOpen(false);
    setPendingPhoto(null);
    setOcrLoading(true);
    setToast(null);
    ocrCancelledRef.current = false;
    try {
      // 1024px is the new sweet spot for meter-register OCR:
      //  - digits remain legible (≥ 8px per digit at typical log sheet density)
      //  - payload is ~25% smaller than the old 1100px, so upload + model
      //    inference both run faster
      //  - combined with grayscale + unsharp mask in enhanceImage(),
      //    accuracy is the same or better than at 1100px.
      // ★ TIER34: BOTH variants resize in PARALLEL — (a) the classic
      // enhanced grayscale (3 racers) and (b) the COLOR variant for
      // racer #3 (uncorrelated digit mistakes → honest vote). Color
      // is best-effort: any failure falls back to the enhanced image
      // for all four racers (zero breakage).
      // Level a tilted register first so each meter row stays on one line;
      // only the copies sent to OCR are rotated, the review photo is not.
      const { dataUri: uprightUri } = await deskewPhotoDataUri(croppedDataUri);
      const [base64, colorBase64] = await Promise.all([
        resizeImageToBase64(uprightUri, 1800),
        resizeImageToBase64(uprightUri, 1800, { enhance: false }).catch(() => null),
      ]);

      // Auto mode = FAST QUAD, 3-KEY SPREAD (04-Sep-2026): FOUR fast
      // Gemini readers race in parallel, each STARTING on a different
      // API key (round-robin over the 3 bundled keys) so the token
      // load is shared — individually timeout-capped, so the vote
      // resolves in seconds. All four failing walks the sequential
      // fallback chain: gemini-3.1-pro → Muse Spark (Tier-3) → MiMo
      // 2.5 (Tier-4) — owner spec 05-Sep-2026. READINGS ONLY — the
      // टिप्पणी events have their own camera in Supply Position.
      setToast({
        kind: 'success',
        msg: ocrProvider === 'auto'
          ? '📷 फोटो मिली — Gemini 3.8 Flash Primary/Secondary से पढ़ रहे हैं… जरूरत पर उपलब्ध fallback key चलेगी।'
          : `📷 फोटो मिली — ${providerLabel} से readings निकाल रहे हैं…`,
      });

      // Pass existing readings so OCR knows which prev values are already
      // filled — it will only extract curr for those rows, leaving prev intact.
      const existingReadings = record?.rows || {};

      // ACCURACY CONTEXT — yesterday's stored readings. Powers:
      //   • ≈ magnitude anchors in the prompt for blank rows (digit-count
      //     hints resolve ambiguous handwriting)
      //   • DP decimal-place tags (models were dropping the decimal in curr)
      //   • prev-chain cross-check (OCR prev MUST equal yesterday's curr)
      // Non-fatal: OCR runs fine without it (e.g. first-ever entry day).
      let prevDayReadings = null;
      // ★ TIER34: last 7 stored days → per-feeder rolling median ± MAD
      // (context.adaptiveBaselines). The sanity layer's jump-detector
      // uses these instead of the blunt ratio>5 rule — catches the
      // 2000→2900 class of 2↔9 mis-reads. Non-fatal + lazy: sparse
      // history (<2 usable days) simply yields no baseline and the
      // legacy ratio check stays in charge.
      let adaptiveBaselines = null;
      try {
        const sevenDays = [];
        let d = date;
        for (let i = 0; i < 7; i++) {
          d = prevDay(d);
          try {
            const rec = await getDay(d);
            if (rec?.rows) sevenDays.push(rec);
          } catch { /* individual day miss is fine */ }
        }
        if (sevenDays.length >= 2) {
          adaptiveBaselines = buildAdaptiveBaselines(sevenDays, feeders);
          if (!Object.keys(adaptiveBaselines).length) adaptiveBaselines = null;
        }
      } catch (e) {
        console.warn('[ocr] 7-day baseline load failed (non-fatal):', e);
      }
      try {
        const yesterday = await getDay(prevDay(date));
        if (yesterday?.rows) prevDayReadings = yesterday.rows;
      } catch (e) {
        console.warn('[ocr] yesterday load failed (non-fatal):', e);
      }

      // READINGS RACE ONLY (04-Sep-2026 night): the parallel
      // parseLogsheetRemarks call moved out of this scan — the
      // remarks/टिप्पणी events are now captured by Supply Position's
      // DEDICATED OCR camera (own prompt, own modal), so this flow
      // is a single race and the confirm modal opens the moment the
      // meter numbers are voted. Faster, and neither AI prompt
      // confuses the two log sections.
      const readings = await ocrLogSheet(base64, feeders, existingReadings, {
        meterContext:await loadDailyMeterContext(feeders.flatMap(f=>f.lines.map(l=>({key:f.id+'::'+l.dir}))),ddmmyyyyToInput(date)),
        prevDayReadings,
        colorBase64,
        adaptiveBaselines,
      });

      // Show preview modal for user to confirm before applying
      if (ocrCancelledRef.current) return;
      // ★ TIER34.2: the modal gets yesterday's stored readings + the
      // form snapshot so it can compute the one-tap prev-chain fix
      // (form prev blank + AI prev ≠ yesterday curr) and the swap fix
      // (curr < prev) — chips next to the flagged rows, nothing applied
      // without the operator's tap. Snapshots: taken BEFORE the race,
      // the form can't change while the modal is open.
      setOcrPreview({ readings, imageUrl: croppedDataUri, prevDayReadings, existingReadings });

      // Persist the agent scorecard so it can be audited AFTER the
      // modal is closed (Settings / Supply Position → Last AI Scan
      // Report). flow:'readings' = THIS camera; the Supply-Position
      // टिप्पणी camera writes flow:'remarks'. Non-fatal.
      // ★ TIER34.2: the SAME entry also goes into the rolling 20-scan
      // history (newest first, hard cap) — the last-report entry stays
      // byte-identical to what the Settings card reads today.
      try {
        if (readings?.__agents) {
          const reportEntry = {
            at: new Date().toISOString(),
            date,
            flow: 'readings',
            agents: readings.__agents,
            race: readings.__race || null,
          };
          localStorage.setItem('ocrLastAgentReport', JSON.stringify(reportEntry));
          pushScanReport(reportEntry);
          pushScanLog(reportEntry); /* ★ T88: हर scan का log (Scan Logs panel) */
        }
      } catch { /* quota/corrupt — telemetry must never break the scan */ }
    } catch (err) {
      if (ocrCancelledRef.current) return;
      setToast({ kind: 'error', msg: `OCR Error: ${err.message}` });
      /* ★ T103: readings-camera की फटी scan — ऐप में + ऑनलाइन दर्ज।
         ★ T104: ocr.js के race-failure की अपनी पूरी detail वाली entry
         पहले से दर्ज है — wrapper दुबारा नहीं (13-Oct की report में
         एक ही फटी scan की 2 entries दिखी थीं)। */
      const alreadyRecordedByRace = String(err?.message || '').includes('★ T101 4-key race');
      if (!alreadyRecordedByRace) {
        try {
          recordOcrIssue({
            level: 'error', flow: 'readings', stage: 'camera-scan',
            message: `दैनिक ऊर्जा readings OCR एरर: ${String(err?.message || err).slice(0, 300)}`,
            net: collectNetInfo(), appVersion: APP_VERSION,
          });
        } catch { /* telemetry कभी scan नहीं तोड़ती */ }
      }
    } finally {
      if (!ocrCancelledRef.current) setOcrLoading(false);
    }
  };

  // Set the cancelled flag on unmount so any in-flight OCR call
  // won't fire setState after we're gone.
  useEffect(() => {
    return () => { ocrCancelledRef.current = true; };
  }, []);

  const applyOcrReadings = (readings) => {
    setRecord((prevRecord) => {
      const newRows = { ...prevRecord.rows };
      for (const [key, val] of Object.entries(readings)) {
        if (newRows[key] && val) {
          const existingPrev = newRows[key].prev;
          const existingCurr = newRows[key].curr;
          const prevWasFilled = existingPrev !== '' && existingPrev !== null && existingPrev !== undefined;
          const currWasFilled = existingCurr !== '' && existingCurr !== null && existingCurr !== undefined;

          // ── JS-LAYER FALLBACK (CRITICAL) ──
          // If the UI already had a 'prev' value, NEVER let Gemini overwrite it.
          // Only apply Gemini's 'prev' if the UI's prev was empty.
          const finalPrev = prevWasFilled
            ? existingPrev   // KEEP existing — ignore Gemini's prev entirely
            : (val.prev !== '' && val.prev !== null && val.prev !== undefined ? val.prev : existingPrev);

          // For 'curr', always allow Gemini to fill it (even if existing was filled,
          // the new OCR reading is fresher — but only if Gemini returned a value)
          const finalCurr = (val.curr !== '' && val.curr !== null && val.curr !== undefined)
            ? val.curr
            : existingCurr;

          newRows[key] = {
            ...newRows[key],
            prev: finalPrev,
            curr: finalCurr,
          };
        }
      }
      return { ...prevRecord, rows: newRows };
    });
    setOcrPreview(null);
    markDirty(); // ★ v1.3.98: readings फॉर्म में भरी — सेव सिर्फ़ Save बटन से

    // (04-Sep-2026 night) The remarks-fault-event handoff from THIS
    // scan is gone — the टिप्पणी events arrive via Supply Position's
    // OWN dedicated OCR camera (its own prompt + confirm modal there).
    setToast({
      kind: 'success',
      msg: '✅ OCR readings भर दी गईं — जाँच करें और Save करें (Trip/B-D/S-D के लिए Supply Position का OCR camera इस्तेमाल करें)',
    });
  };

  const handlePrint = async () => {
    // Dispatch the CURRENT in-memory record so users can print without saving.
    window.dispatchEvent(
      new CustomEvent('substation:print-daily', {
        detail: { date, record },
      })
    );
    // Use the unified print helper — native Android plugin OR web fallback.
    await printDaily(`Substation Daily Energy Log - ${date}`);
  };

  const handlePdf = async () => {
    try {
      setExportingJpg(true);
      setToast(null);
      const result = await exportDailyPdf({ rec: record, feeders, station });
      setToast({
        kind: 'success',
        msg:
          result.method === 'share'
            ? 'PDF generated — choose Save to Files / Drive to store it.'
            : `PDF downloaded: Daily-Energy-Log-${record.date}.pdf`,
      });
    } catch (e) {
      setToast({ kind: e.code==='SHARE_CANCELLED'?'info':'error', msg: e.code==='SHARE_CANCELLED'?e.message:`PDF export failed: ${e.message}` });
    } finally { setExportingJpg(false); }
  };

  // NEW (27-Aug-2026): JPG export — single-page image of the same Daily
  // Energy Log the PDF button produces. pdfjs-dist is lazy-loaded on
  // first tap, so the first JPG export may take ~1-2s extra. Subsequent
  // exports reuse the cached module.
  const handleJpg = async () => {
    try {
      setToast(null);
      setExportingJpg(true);
      const result = await exportDailyJpg({ rec: record, feeders, station });
      setToast({
        kind: 'success',
        msg:
          result.method === 'share'
            ? 'JPG generated — choose Save to Files / Drive / WhatsApp.'
            : `JPG downloaded: Daily-Energy-Log-${record.date}.jpg`,
      });
    } catch (e) {
      setToast({ kind: e.code==='SHARE_CANCELLED'?'info':'error', msg: e.code==='SHARE_CANCELLED'?e.message:`JPG export failed: ${e.message}` });
    } finally {
      setExportingJpg(false);
    }
  };

  useEffect(() => {
    if (!toast) return;
    // Don't auto-dismiss while OCR is actively running — keep the
    // "AI पढ़ रहा है…" message visible until the result arrives.
    if (ocrLoading) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast, ocrLoading]);

  // FIX-2c: दोनों हालतों को अलग-अलग दिखाओ — पहले चुपचाप "Loading…" अटक जाता था।
  if (!feeders.length) {
    return (
      <div className="card p-8 text-center space-y-2">
        <div className="text-slate-600 font-semibold">फीडर लिस्ट खाली है</div>
        <div className="text-xs text-slate-500">
          Settings → Feeders में जाकर &quot;Reset to Default Feeders&quot; दबाएँ, फिर Daily Entry पर लौटें।
        </div>
      </div>
    );
  }

  if (!record || !computed) {
    return (
      <div className="card p-8 text-center text-slate-500">Loading…</div>
    );
  }

  return (
    <div className="space-y-4">
      {loadError&&<p role="alert" className="card p-3 text-rose-700">{String(loadError.message||loadError)}</p>}
      {/* Toolbar */}
      <div data-workflow-step="photo" className="card p-4 flex flex-wrap gap-3 items-end no-print">
        <h2 className="w-full font-semibold">1 · तारीख और फोटो</h2>
        <div className="w-full min-w-0">
          <label className="label block mb-1">Log Date (DD-MM-YYYY)</label>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={ddmmyyyyToInput(date)}
              disabled={gridOcrBusy || ocrLoading}
              onChange={(e) => setDate(inputToDDMMYYYY(e.target.value))}
              className="input flex-1 min-w-0 w-0"
            />
            <button disabled={gridOcrBusy || ocrLoading} onClick={() => setDate(prevDay(date))} className="btn-ghost !px-2 shrink-0" title="Previous day">◀</button>
            <button disabled={gridOcrBusy || ocrLoading} onClick={() => setDate(nextDay(date))} className="btn-ghost !px-2 shrink-0" title="Next day">▶</button>
            <button disabled={gridOcrBusy || ocrLoading} onClick={() => setDate(todayDDMMYYYY())} className="btn-ghost !px-2 shrink-0" title="Today">Today</button>
          </div>
        </div>

        {/* Auto-save status pill */}
        <AutoSavePill status={autoStatus} saved={!!record?.savedAt} />

        {/* ★ T103: OCR इश्यू — readings-camera की गड़बड़ियाँ यहीं दिखें + ऑनलाइन जाएँ */}

        <div className="flex flex-wrap gap-2">
          {/* One photo entry. The shared OCR panel owns provider and grid options. */}
          <div className="flex items-stretch overflow-hidden rounded-xl border border-violet-300 bg-white">
            <button
              data-photo-entry="daily" onClick={handleOcrPhotoClick}
              disabled={ocrLoading||gridOcrBusy||record.date!==date}
              className="px-3 py-2 text-violet-700 hover:bg-violet-50 font-semibold text-sm flex items-center gap-1 disabled:opacity-50"
              title="कैमरा या गैलरी से ऊर्जा रजिस्टर की फोटो चुनें और मीटर के बॉक्स मिलाएँ"
            >
              {ocrLoading ? '⟳ AI पढ़ रहा है…' : '📷 फोटो लें / चुनें'}
            </button>
          </div>
          {/* Hidden file input — web/PWA path AND native emergency fallback.
              NOTE (31-Aug-2026): NO `capture` attribute — with capture="environment"
              Android opens the rear camera DIRECTLY and the Gallery can never
              be picked. Without it, the Android WebView opens the system file
              manager. On the native app this input is only reached when the
              @capacitor/camera plugin is unavailable (stale build) — the normal
              native path is the Camera/Gallery action sheet above. */}
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleOcrFileChange}
          />
          <details className="w-full"><summary className="cursor-pointer text-xs">और विकल्प</summary><div className="flex flex-wrap gap-2 mt-2">
          <button
            onClick={handleCloudLoad}
            disabled={cloudLoading}
            className="btn-ghost border border-sky-300 text-sky-700 hover:bg-sky-50"
            title="Supabase से सारा डाटा खींच कर लोड करें"
          >
            {cloudLoading ? '⟳ लोड हो रहा…' : '☁ Load from Cloud'}
          </button>
          
          
          
          
          
          <button onClick={handleDelete} className="btn-danger">🗑 Delete</button></div></details>
        </div>
      </div>

      <OfflineOcrPanel mode="daily" feeders={feeders} selectedDate={ddmmyyyyToInput(date)} existingReadings={record.date===date?record.rows:{}} onBusyChange={setGridOcrBusy} onRestoreSelection={({dateIso})=>{if(dateIso)setDate(inputToDDMMYYYY(dateIso))}}/>

      {/* ── Retained-photo strip (04-Sep-2026) ──
          Closing the crop modal no longer discards the capture: the
          photo waits here until the operator re-crops it, sends the
          FULL photo to OCR, or discards it. No re-shoot needed. */}
      {ocrLoading && <div data-ocr-progress role="status" className="flex items-center justify-between gap-3 my-2 rounded-xl border px-3 py-2 text-sm bg-slate-50"><span>{ocrSlowHint?'AI के जवाब की प्रतीक्षा है…':'रजिस्टर की रीडिंग पढ़ रहे हैं…'}</span></div>}
      {pendingPhoto && !ocrLoading && (
        <div className="card p-3 flex items-center gap-3 no-print border-violet-200">
          <img
            src={pendingPhoto}
            alt="Captured logsheet awaiting crop"
            className="w-16 h-16 object-cover rounded-lg border border-slate-200 shrink-0"
          />
          <div className="flex-1 min-w-0">
            <div className="font-semibold text-sm text-slate-800">📷 फोटो सेव है — दोबारा खींचने की ज़रूरत नहीं</div>
            <div className="text-xs text-slate-500">फिर से crop करें, या पूरी फोटो सीधे OCR पर भेजें</div>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              onClick={() => setCropOpen(true)}
              className="btn-ghost border border-violet-300 text-violet-700 hover:bg-violet-50 text-sm"
              title="Crop screen दोबारा खोलें — ऊपर/नीचे सब कुछ crop कर सकते हैं"
            >
              ✂️ Crop करें
            </button>
            <button
              onClick={() => handleCroppedPhoto(pendingPhoto)}
              className="btn-primary bg-violet-600 hover:bg-violet-700 text-sm"
              title="बिना crop पूरी फोटो AI को भेजें"
            >
              ⚡ पूरी फोटो → OCR
            </button>
            <button
              onClick={() => setPendingPhoto(null)}
              className="btn-ghost text-slate-400 hover:text-rose-600 text-sm"
              title="फोटो हटाएँ (नई फोटो लेनी हो तो)"
            >
              🗑
            </button>
          </div>
        </div>
      )}

      {/* Date banner */}
      <div className="card overflow-hidden no-print">
        <div className="bg-gradient-to-r from-teal-500 to-teal-500 text-white px-5 py-3 flex items-center justify-between">
          <div>
            <div className="text-xs uppercase tracking-wide text-teal-200">Daily Energy Log</div>
            <div className="text-xl font-bold">{prettyDate(record.date)}</div>
          </div>
          <div className="text-right">
            <div className="text-xs text-teal-200">वार</div>
            <div className="text-lg font-semibold">{weekdayHi(record.date)}</div>
          </div>
        </div>
        {seeded && (
          <div className="bg-amber-50 border-t border-amber-200 px-5 py-2 text-amber-800 text-xs flex items-center gap-2">
            <span>✨</span>
            <span>
              <strong>Auto-filled:</strong> Previous readings carried forward from yesterday's
              current readings. They are highlighted in amber and remain fully editable — adjust
              if the meter was reset or rolled over.
            </span>
          </div>
        )}
      </div>

      {/* Editable grid FIRST — so inputs are visible immediately on mobile */}
      <div data-workflow-step="readings" className="card overflow-hidden no-print">
        <div className="bg-teal-50 border-b border-teal-100 px-4 py-2 flex items-center justify-between">
          <h3 className="font-bold text-teal-900 text-sm">4 · Energy Meter Readings</h3>
          
        </div>
        {/* AUDIT FIX (04-Sep-2026, HIGH): reversed-reading warning banner —
            the same banner pattern the remarks durationMismatch flag uses.
            A silently-zeroed diff corrupts every loss %, so flagged rows
            show — and are excluded from all totals until the operator
            verifies them against the photo. */}
        {(computed?.lines || []).some((l) => l.negativeDiff) && (
          <div className="bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-900">
            <div className="font-bold mb-0.5">
              ⚠ Reversed reading(s) — Current is LOWER than Previous:
            </div>
            <div>
              {computed.lines.filter((l) => l.negativeDiff).map((l) => l.feeder).join(' · ')} — इन rows का Diff/Units अभी
              खाली (—) है और ये totals/loss में शामिल नहीं हैं। फोटो से verify करें: दोनों boxes उलटे भरे हैं तो swap करें,
              meter change हुआ है तो Prev को नई meter की reading से update करें।
            </div>
          </div>
        )}
        {/* FIX-2d: mobile/Android WebView पर 9 कॉलम % width के कारण दब जाते थे
            और prev/curr input की चौड़ाई ~0px हो जाती थी — यानी "input नहीं आ रहा"।
            अब table का min-width fix है और wrapper horizontally scroll करता है।
            FIX-2e: sticky left-0 हटाया — WebView पर white background दूसरे
            columns के inputs के ऊपर paint कर देता था। */}
        <div className="overflow-x-auto -mx-px" style={{ WebkitOverflowScrolling: 'touch' }}>
          <table className="w-full text-sm" style={{ minWidth: 1040, tableLayout: 'fixed' }}>
            <thead className="glass-table-head bg-teal-600 text-white text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-2 py-2 bg-teal-600" style={{ width: '24%' }}>Feeder / Equipment</th>
                <th className="px-1 py-2 text-center" style={{ width: '5%' }}>Dir</th>
                <th className="px-1 py-2 text-center" style={{ width: '4%' }}>MF</th>
                <th className="px-1 py-2 text-right" style={{ width: '10%' }}>
                  Prev <span className="opacity-70 normal-case font-normal">(editable)</span>
                </th>
                <th className="px-1 py-2 text-right" style={{ width: '10%' }}>Current</th>
                <th className="px-1 py-2 text-right" style={{ width: '7%' }}>Diff</th>
                <th className="px-1 py-2 text-right" style={{ width: '13%' }}>यूनिट रिसीव्ड<br/><span className="font-normal normal-case opacity-80">Units Received</span></th>
                <th className="px-1 py-2 text-right" style={{ width: '13%' }}>यूनिट सेन्ट आउट<br/><span className="font-normal normal-case opacity-80">Units Sent Out</span></th>
                <th className="px-1 py-2 text-right" style={{ width: '14%' }}>ट्रांसफार्मर उप-कुल<br/><span className="font-normal normal-case opacity-80">T/F Subtotal</span></th>
              </tr>
            </thead>
            <tbody>
              {SECTION_ORDER.map((section,sectionIndex) => {
                const rows = computed.lines.filter((l) => l.section === section);
                if (!rows.length) return null;

                // Count transformer rows (non-reference) for the rowSpan.
                // We NEVER reorder — keep the exact sequence from the feeder
                // config (Aditya Imp, Aditya Exp, BBL Imp, BBL Exp).
                const trCount = rows.filter(
                  (l) => l.section === '132/33 KV Power Transformers' && !l.isReference
                ).length;
                let trSeen = 0;

                return (
                  <React.Fragment key={section}>
                    <tr>
                      <td colSpan={9} data-glass-section={sectionIndex} className="glass-section font-bold uppercase text-xs px-3 py-1.5 tracking-wide">
                        {section}
                      </td>
                    </tr>
                    {rows.map((l) => {
                      const isTransformer = l.section === '132/33 KV Power Transformers' && !l.isReference;

                      // Determine subtotal cell rendering strategy:
                      // - First transformer row: render ONE cell with rowSpan={trCount}
                      //   containing both Total Import and Total Export values.
                      // - Other transformer rows: cell covered by rowSpan, render nothing.
                      // - Non-transformer rows: show dash.
                      let subtotalCell;
                      if (isTransformer) {
                        trSeen++;
                        if (trSeen === 1) {
                          // First transformer row — render the merged cell
                          subtotalCell = (
                            <td
                              rowSpan={trCount}
                              className="bg-teal-700 text-white font-bold text-center align-middle"
                            >
                              <div className="flex flex-col gap-1 px-1">
                                <div>
                                  <span className="text-[9px] opacity-80">Total Import:</span>
                                  <br/>
                                  <span className="text-sm">{fmt(computed.transformerSubtotal?.received)}</span>
                                </div>
                                <div className="border-t border-white/30 pt-1">
                                  <span className="text-[9px] opacity-80">Total Export:</span>
                                  <br/>
                                  <span className="text-sm">{fmt(computed.transformerSubtotal?.sent)}</span>
                                </div>
                              </div>
                            </td>
                          );
                        } else {
                          // Subsequent transformer row — cell covered by rowSpan
                          subtotalCell = null;
                        }
                      } else {
                        subtotalCell = <td className="text-center text-slate-300">—</td>;
                      }

                      return (
                        <tr
                          key={l.key}
                          className={`border-b border-slate-100 transition-colors ${
                            l.isReference
                              ? 'bg-slate-50/60 italic text-slate-400'
                              : l.negativeDiff
                                ? 'bg-rose-50/70'   /* AUDIT FIX (HIGH): reversed row */
                                : 'hover:bg-teal-50'
                          }`}
                        >
                          <td className="px-2 py-1.5 bg-white">
                            <div className="font-semibold text-slate-800 truncate" title={l.feeder}>{l.feeder}</div>
                            <div className="text-[10px] text-slate-400 truncate" title={l.feederEn}>{l.feederEn}</div>
                          </td>
                          <td className="px-1 py-1.5 text-center">
                            <span className={dirChip(l.dir)}>{DIR_SHORT[l.dir]}</span>
                          </td>
                          <td className="px-1 py-1.5 text-center tabular-nums text-slate-700">
                            {l.isReference ? '—' : (
                              <input
                                type="number"
                                step="any"
                                value={l.mf}
                                onChange={(e) => updateCell(l.key, 'mf', e.target.value)}
                                className="input text-center px-1 py-1 text-xs w-12"
                              />
                            )}
                          </td>
                          <td className="px-1 py-1.5">
                            <input
                              type="number"
                              step="any"
                              value={l.prev}
                              onChange={(e) => updateCell(l.key, 'prev', e.target.value)}
                              placeholder="—"
                              className={`input text-right px-1 py-1 text-xs ${
                                l.isReference ? 'bg-slate-50 italic' :
                                l.prev !== '' && l.prev != null
                                  ? 'bg-amber-50 border-amber-300 focus:ring-amber-400 focus:border-transparent'
                                  : ''
                              }`}
                              title="Auto-filled from yesterday's current reading — edit if needed"
                            />
                          </td>
                          <td className="px-1 py-1.5">
                            <input
                              type="number"
                              step="any"
                              value={l.curr}
                              onChange={(e) => updateCell(l.key, 'curr', e.target.value)}
                              className={`input text-right px-1 py-1 text-xs font-semibold ${
                                l.isReference ? 'bg-slate-50 italic' : ''
                              }`}
                            />
                          </td>
                          <td className="px-1 py-1.5 text-right tabular-nums text-slate-700 text-xs">
                            {l.isReference ? '—' : (
                              <span
                                className={l.negativeDiff ? 'font-bold text-rose-700' : ''}
                                title={l.negativeDiff
                                  ? 'Current < Previous — diff unknown (excluded from totals). Verify against the photo.'
                                  : undefined}
                              >
                                {fmt(l.diff)}
                              </span>
                            )}
                          </td>
                          <td className="px-1 py-1.5 text-right tabular-nums font-bold text-teal-700 text-xs">
                            {l.isReference ? '—' : fmt(l.unitsReceived)}
                          </td>
                          <td className="px-1 py-1.5 text-right tabular-nums font-bold text-amber-700 text-xs">
                            {l.isReference ? '—' : fmt(l.unitsSent)}
                          </td>
                          {subtotalCell}
                        </tr>
                      );
                    })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Top KPI strip — Station Import/Export FIRST (per user request),
          then the four bus buckets. Losses are moved to the bottom strip. */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 no-print">
        <Kpi slot={0} label="Station Import = [A]" value={fmt(computed.station.importUnits) + ' U'} tone="teal" />
        <Kpi slot={1} label="Station Export = [D]" value={fmt(computed.station.exportUnits) + ' U'} tone="emerald" />
        <Kpi slot={2} label="[A] 132 KV In (Lines Import)" value={fmt(computed.buckets.bus132In)} tone="teal" />
        <Kpi slot={3} label="[B] 132 KV Out (TR Import)" value={fmt(computed.buckets.bus132Out)} tone="amber" />
        <Kpi slot={4} label="[C] 33 KV In (TR Export)" value={fmt(computed.buckets.bus33In)} tone="teal" />
        <Kpi slot={5} label="[D] 33 KV Out (Feeders)" value={fmt(computed.buckets.bus33Out)} tone="amber" />
      </div>

      {/* Bottom KPI strip — losses grouped in user-requested order:
          132 KV Bus Loss → 33 KV Bus Loss → Station All-Over Loss */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 no-print">
        <Kpi slot={6} label="132 KV Bus Loss" value={fmtPct(computed.losses.bus132)} tone={lossTone(computed.losses.bus132)} wide />
        <Kpi slot={7} label="33 KV Bus Loss" value={fmtPct(computed.losses.bus33)} tone={lossTone(computed.losses.bus33)} wide />
        <Kpi slot={8} label="Station All-Over Loss = (A−D)/A" value={fmtPct(computed.losses.station)} tone={lossTone(computed.losses.station)} wide />
      </div>

      {/* Remarks */}
      <div className="card p-4 no-print">
        <label className="label block mb-1">Remarks (टिप्पणी)</label>
        <textarea
          value={record.remarks || ''}
          onChange={(e) => {
            // ★ v1.3.98: remarks भी बाकी फॉर्म की तरह — dirty मार्क, सेव
            // सिर्फ़ Save बटन से (बिना Save का बदलाव draft में ही रहेगा)।
            setRecord({ ...record, remarks: e.target.value });
            markDirty();
          }}
          rows={2}
          placeholder="Any abnormal readings, outages, meter issues…"
          className="input"
        />
      </div>

      {/* ★ v1.3.98: किसी और फोन से इसी तारीख़ पर नया सेव आया (और यहाँ अनसेव्ड बदलाव हैं) */}
      {cloudNewer && autoStatus === 'dirty' && (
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
        <h3 className="text-sm font-semibold mb-3">5 · सेव और एक्सपोर्ट</h3>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleSave({print:false})}
            disabled={saving}
            className={`btn-primary min-h-[44px] ${autoStatus === 'dirty' ? 'ring-2 ring-amber-400 ring-offset-1' : ''}`}
            title={autoStatus === 'dirty' ? 'अनसेव्ड बदलाव हैं — Save दबाने पर ही सबके फोन पर जाएँगे' : 'सेव किया हुआ डेटा cloud में सिंक है'}
          >
            {saving ? 'Saving…' : autoStatus === 'dirty' ? '💾 Save *' : '💾 Save'}
          </button>
          {autoStatus === 'dirty' && (
            <button onClick={handleDiscard} className="btn-ghost border border-slate-300 text-slate-600 hover:text-rose-700 min-h-[44px]" title="बिना सेव के बदलाव हटाकर पुराना डेटा लौटाएँ">
              ↺ बदलाव हटाएँ
            </button>
          )}
          <ExportMenu disabled={exportingJpg} onExport={format=>format==='pdf'?handlePdf():handleJpg()}/>
        </div>
      </div>
      <MaximumLoad33Card record={record} station={station} onChange={maximumLoad33=>{setRecord(prev=>({...prev,maximumLoad33}));markDirty();}} />
      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-xl shadow-premium text-sm font-semibold max-w-xs ${
            toast.kind === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* ── OCR Loading Overlay — stays until AI finishes ── */}


      {/* OCR Photo source sheet — explicit Camera / Gallery entry points
          (native only; the web/PWA path goes straight to the file input) */}
      {/* OCR Crop Modal — shown after photo capture, before OCR.
          Cancel RETAINS the photo (retention strip above). */}
      {cropOpen && pendingPhoto && (
        <ImageCropModal
          imageSrc={pendingPhoto}
          onCrop={handleCroppedPhoto}
          onCancel={() => setCropOpen(false)}
        />
      )}

      {/* OCR Confirm Modal */}
      {ocrPreview && (
        <OcrConfirmModal
          readings={ocrPreview.readings}
          imageUrl={ocrPreview.imageUrl}
          feeders={feeders}
          providerLabel={providerLabel}
          onApply={applyOcrReadings}
          onCancel={() => setOcrPreview(null)}
          prevDayReadings={ocrPreview.prevDayReadings}
          existingReadings={ocrPreview.existingReadings}
        />
      )}
    </div>
  );
}

/* ── Auto-save status pill ───────────────────────────────── */
function AutoSavePill({ status, saved }) {
  // ★ v1.3.98: auto-save समाप्त — pill अब बताती है कि फॉर्म सेव+sync है,
  // या अनसेव्ड बदलाव बाकी हैं (Save दबाएँ)।
  const map = {
    idle:   { bg: 'bg-slate-100 text-slate-500',           icon: '○',  text: saved ? 'सेव किया हुआ डेटा' : 'नई एंट्री — Save करें' },
    dirty:  { bg: 'bg-amber-100 text-amber-700 animate-pulse', icon: '✎', text: 'अनसेव्ड बदलाव — Save दबाएँ' },
    saving: { bg: 'bg-blue-100 text-blue-600',             icon: '⟳',  text: 'सेव हो रहा है…' },
    saved:  { bg: 'bg-blue-100 text-blue-700',             icon: '💾', text: 'लोकल सेव हुआ' },
    synced: { bg: 'bg-emerald-100 text-emerald-700',       icon: '☁✓', text: 'सब फोन पर sync ✓' },
    error:  { bg: 'bg-amber-100 text-amber-800', icon: '!', text: 'Cloud sync बाकी · फोन पर सेव' },
    'local-error': { bg: 'bg-rose-100 text-rose-700', icon: '✕', text: 'फोन पर सेव नहीं हुआ · दोबारा सेव करें' },
  };
  const s = map[status] || map.idle;
  return (
    <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${s.bg}`}>
      <span className={status === 'saving' ? 'animate-spin inline-block' : ''}>{s.icon}</span>
      <span>{s.text}</span>
    </div>
  );
}

const Kpi=GlassKpi;

function lossTone(v) {
  if (v === null || v === undefined) return 'slate';
  if (v < 1) return 'emerald';
  if (v < 3) return 'amber';
  return 'rose';
}

function dirChip(dir) {
  if (dir === 'import') return 'chip-teal energy-dir-import';
  if (dir === 'export') return 'chip-amber energy-dir-export';
  return 'chip-slate';
}

/* ── AgentReportPanel moved to ./AgentReportPanel.jsx (shared,
   05-Sep-2026) — DailyEntry's readings modal and SupplyPosition's
   remarks modal render the SAME per-racer scorecard component. ── */
function OcrConfirmModal({ readings, imageUrl, feeders, providerLabel, onApply, onCancel, prevDayReadings, existingReadings }) {
  // LOCAL editable copy (01-Sep-2026): when the AI vote splits on a row,
  // every reader's candidate is shown as a tappable chip — the operator
  // one-tap picks which value lands in the form's single input box.
  // Untouched rows apply the majority-vote value as-is.
  const [edited, setEdited] = useState(() => ({ ...readings }));

  // Build a display list: feeder name + dir + extracted prev/curr
  // ★ TIER34.2 (चरण 4 Review Speed) — ONE-TAP FIX detection:
  //   • prev-chain fix: the form's prev was BLANK and the AI's prev ≠
  //     yesterday's stored curr. Meters count upward — today's prev IS
  //     yesterday's curr — so the trusted fix value is already known.
  //     One tap replaces the suspect prev (this is the same rule the
  //     sanity layer's prev-chain check flags, now with the FIX next
  //     to the flag instead of just a warning line to hunt for).
  //   • swap fix: curr < prev — the classic "दोनों boxes उलटे भरे" case
  //     the reversed-reading banner itself tells the operator to swap.
  //     One tap swaps prev↔curr.
  // Both chips are OPTIONAL (review-first — the operator taps only
  // after cross-checking with the 🔍 zoom viewer; meter reset/rollover
  // rows should NOT be chain-fixed, so nothing is auto-applied).
  const num = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  };
  const rows = feeders.flatMap(f =>
    f.lines.map(l => {
      const key = `${f.id}::${l.dir}`;
      const val = edited[key];
      const ex = existingReadings?.[key];
      const prevInForm = ex && ex.prev !== '' && ex.prev !== null && ex.prev !== undefined;
      const yd = prevDayReadings?.[key];
      const ydCurr = num(yd?.curr);
      const numPrev = num(val?.prev);
      const numCurr = num(val?.curr);
      return {
        key,
        name: f.nameEn || f.name,
        dir: l.dir,
        prev: val?.prev,
        curr: val?.curr,
        hasData: val && (val.prev !== null && val.prev !== undefined && val.prev !== '') ||
                        (val?.curr !== null && val?.curr !== undefined && val?.curr !== ''),
        ydCurr,
        canChainFix: !prevInForm && numPrev !== null && ydCurr !== null && numPrev !== ydCurr,
        canSwapFix: numPrev !== null && numCurr !== null && numCurr < numPrev,
      };
    })
  );
  const anyFix = rows.some(r => r.canChainFix || r.canSwapFix);

  // One-tap fix handlers — same edited-copy the picker writes into.
  const applyChainFix = (key, ydCurr) => {
    setEdited(prev => ({ ...prev, [key]: { ...(prev[key] || {}), prev: ydCurr } }));
  };
  const applySwapFix = (key) => {
    setEdited(prev => {
      const cur = prev[key] || {};
      return { ...prev, [key]: { ...cur, prev: cur.curr, curr: cur.prev } };
    });
  };

  const filledCount = rows.filter(r => r.hasData).length;
  // Banner keeps only SANITY warnings — vote-split rows get their own
  // richer one-tap picker below (showing both would be redundant).
  const warnings = (readings?.__warnings || []).filter(w => !String(w).startsWith('VOTE SPLIT'));
  const consensus = readings?.__consensus;
  const verifiedSet = new Set(readings?.__verified || []);
  const conflictMap = new Map((readings?.__conflict || []).map(c => [c.key, c]));
  const conflictRows = [...conflictMap.values()];

  // One-tap candidate pick for a split-vote row.
  const pickCandidate = (key, vote) => {
    setEdited(prev => ({ ...prev, [key]: { prev: vote.prev, curr: vote.curr } }));
  };

  const feederName = (key) => {
    const [fid, dir] = key.split('::');
    const f = feeders.find(ff => ff.id === fid);
    const nm = f ? (f.nameEn || f.name) : key;
    return dir ? `${nm} (${dir})` : nm;
  };

  // BUGFIX (27-Aug-2026, audit-1 M4): the header was hardcoded
  // "Gemini AI Readings" even when the user picked MiMo or Auto.
  // Now interpolates the provider label passed in as a prop.
  const headerLabel = readings?.__model || providerLabel || 'AI';

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[92dvh] min-h-0 flex flex-col">
        {/* Header */}
        <div className="bg-gradient-to-r from-violet-700 to-violet-900 text-white px-5 py-4 rounded-t-2xl flex items-center justify-between">
          <div>
            <div className="font-bold text-lg">📷 OCR — {headerLabel} Readings</div>
            <div className="text-violet-200 text-xs mt-0.5">
              {filledCount} rows में readings मिलीं — जाँच करके Apply करें
              {consensus && consensus.readers?.length > 1 && (
                <span className="ml-1">
                  · {consensus.readers.length}-AI vote:{' '}
                  <b className="text-emerald-300">{consensus.agreed} ✓</b> /{' '}
                  <b className="text-amber-300">{consensus.conflicted} ⚠</b>
                </span>
              )}
            </div>
          </div>
          <button onClick={onCancel} className="text-violet-200 hover:text-white text-2xl leading-none">✕</button>
        </div>

        {/* Body — image + table side by side (stacked on small screens) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {/* Agent performance scorecard — who read perfectly, how fast */}
          <AgentReportPanel agents={readings?.__agents} race={readings?.__race} />

          {/* Warnings banner (sanity-check flags only; vote splits get the picker below) */}
          {warnings.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 text-xs text-amber-900">
              <div className="font-bold mb-1">⚠️ {warnings.length} suspicious reading(s) — please double-check before applying:</div>
              <ul className="list-disc ml-5 space-y-0.5">
                {warnings.slice(0, 5).map((w, i) => (
                  <li key={i} className="text-amber-800">{w}</li>
                ))}
                {warnings.length > 5 && (
                  <li className="text-amber-700 italic">…{warnings.length - 5} more (see browser console)</li>
                )}
              </ul>
            </div>
          )}

          {/* Split-vote picker — every AI's candidate for the row; tap = choose */}
          {conflictRows.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-3">
              <div className="font-bold text-xs text-amber-900 mb-2">
                ⚠ {conflictRows.length} row पर AI models की सहमति नहीं बनी — value पर tap करके चुनें:
              </div>
              <div className="space-y-2">
                {conflictRows.map(c => (
                  <div key={c.key}>
                    <div className="text-[11px] font-semibold text-amber-800">{feederName(c.key)}</div>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      {c.votes.map((v, i) => {
                        const active =
                          String(edited[c.key]?.prev) === String(v.prev) &&
                          String(edited[c.key]?.curr) === String(v.curr);
                        return (
                          <button
                            key={i}
                            onClick={() => pickCandidate(c.key, v)}
                            className={
                              'text-[10px] rounded-lg border px-2 py-1 tabular-nums transition ' +
                              (active
                                ? 'bg-violet-600 border-violet-700 text-white font-bold'
                                : 'bg-white border-amber-300 text-amber-900 hover:border-violet-400')
                            }
                          >
                            <span className={active ? 'text-violet-100' : 'text-amber-600'}>{v.model}</span>
                            {' '}· prev {v.prev ?? '—'} / curr {v.curr ?? '—'}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Captured image preview — TIER34.2: tap to zoom full-screen
              (pinch / double-tap / +− buttons) so the operator can
              cross-check a flagged row's digits against the photo
              WITHOUT leaving the confirm modal. */}
          <ZoomableImage
            src={imageUrl}
            alt="Captured log sheet"
            className="max-h-48"
            hint="🔍 फोटो पर tap करके बड़ा करें — जाँचने वाली row के अंक मिलाएँ"
          />

          {/* Extracted readings table + TIER34.2 one-tap fix column
              (only rendered when a fixable row exists — quiet surface) */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-slate-600 uppercase tracking-wide">
                <tr>
                  <th className="text-left px-3 py-2">Feeder</th>
                  <th className="px-2 py-2 text-center">Dir</th>
                  <th className="px-2 py-2 text-right">पिछली (Prev)</th>
                  <th className="px-2 py-2 text-right">वर्तमान (Curr)</th>
                  {anyFix && <th className="px-2 py-2 text-center">सुधार</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr
                    key={r.key}
                    className={`border-t border-slate-100 ${r.hasData ? 'bg-violet-50' : 'opacity-40'}`}
                  >
                    <td className="px-3 py-1.5 font-medium text-slate-800">
                      <span className="inline-flex items-center gap-1">
                        {verifiedSet.has(r.key) && (
                          <span
                            className="inline-block text-[9px] font-bold bg-emerald-100 text-emerald-700 rounded px-1 py-0.5"
                            title="AI models की सहमति बनी — लगभग सही"
                          >✓</span>
                        )}
                        {conflictMap.has(r.key) && (
                          <span
                            className="inline-block text-[9px] font-bold bg-amber-200 text-amber-800 rounded px-1 py-0.5"
                            title="AI models की सहमति नहीं बनी — ऊपर candidates देखें"
                          >⚠</span>
                        )}
                        {r.name}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <span className={
                        r.dir === 'import' ? 'chip-teal' :
                        r.dir === 'export' ? 'chip-amber' : 'chip-slate'
                      }>{r.dir}</span>
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                      {r.prev !== null && r.prev !== undefined && r.prev !== ''
                        ? <span className="font-semibold text-teal-700">{r.prev}</span>
                        : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="px-2 py-1.5 text-right tabular-nums text-slate-700">
                      {r.curr !== null && r.curr !== undefined && r.curr !== ''
                        ? <span className="font-semibold text-amber-700">{r.curr}</span>
                        : <span className="text-slate-300">—</span>}
                    </td>
                    {/* TIER34.2 one-tap fixes — the chip itself IS the
                        warning's remedy: 🔗 = prev-chain mismatch (value
                        known from yesterday's curr), ⇄ = reversed pair. */}
                    {anyFix && (
                      <td className="px-2 py-1.5 text-center">
                        <div className="flex flex-col gap-1 items-center">
                          {r.canChainFix && (
                            <button
                              onClick={() => applyChainFix(r.key, r.ydCurr)}
                              className="text-[10px] rounded-lg border border-amber-400 bg-amber-100 text-amber-900 px-2 py-1 font-semibold hover:bg-amber-200 whitespace-nowrap tabular-nums"
                              title={`कल की stored curr = ${r.ydCurr} — meters ऊपर गिनते हैं, आज की prev कल की curr ही होती है। फोटो से 🔍 जाँचकर tap करें। (meter change/reset हुआ है तो न लगाएँ।)`}
                            >
                              🔗 prev → {r.ydCurr}
                            </button>
                          )}
                          {r.canSwapFix && (
                            <button
                              onClick={() => applySwapFix(r.key)}
                              className="text-[10px] rounded-lg border border-rose-400 bg-rose-100 text-rose-900 px-2 py-1 font-semibold hover:bg-rose-200 whitespace-nowrap"
                              title="Current < Previous — दोनों boxes उलटे भरे लगते हैं। फोटो से 🔍 जाँचकर tap करें, prev↔curr बदल जाएँगे।"
                            >
                              ⇄ prev↔curr
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-slate-500 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            ⚠️ AI-extracted values हैं — apply करने के बाद manual form में ज़रूर verify करें।
            ✓ = models की सहमति बनी, ⚠ = ऊपर candidates में से चुनें।
            🔗 = prev कल की curr से मिलाने का one-tap fix · ⇄ = उलटी जोड़ी swap का fix —
            दोनों फोटो 🔍 zoom करके जाँचने के बाद ही लगाएँ।
            गलत values को edit कर सकते हैं।
          </p>
        </div>

        {/* Footer buttons */}
        <div className="px-5 py-4 border-t border-slate-100 flex gap-3 justify-end">
          <button onClick={onCancel} className="btn-ghost">रद्द करें / Cancel</button>
          <button
            onClick={() => onApply(edited)}
            className="btn-primary bg-violet-600 hover:bg-violet-700"
          >
            ✅ Apply — Form में भरें ({filledCount} rows)
          </button>
        </div>
      </div>
    </div>
  );
}

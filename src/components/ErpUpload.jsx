import {getErpUploadState,recordErpSapReceipt,reviewLegacyErpHours} from '../lib/erpUploadReceipts.js';
import { takeSheetPhoto } from '../lib/sheetCamera.js';
import {assertErpCurrentLimit} from '../lib/erpCurrentLimits.js';
import {assessErpShift} from '../lib/erpShiftGate.js';
import {openLastMeasuringValues} from '../lib/sapLastValues.js';
import ExportMenu from './ExportMenu.jsx';
import PhotoSourceSheet from './PhotoSourceSheet.jsx';
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import ImageCropModal from './ImageCropModal.jsx';
import OfflineOcrPanel from './OfflineOcrPanel.jsx';
import ErpMissingReadingsPanel from './ErpMissingReadingsPanel.jsx';
import {collectErpMissingReadings, erpReadingValue} from '../lib/erpMissingReadings.js';
import {
  ERP_POINTS, ERP_POINT_BY_KEY, erpPointsByEquipment, buildErpText, erpFilename,
  erpValueInRange, formatErpTime, hourLabel, DEFAULT_ERP_HOURS,
  FULL_DAY_HOURS, ERP_CANONICAL_READINGS,
  SAP_UPLOAD_STEPS, SAP_LOGIN_DEFAULTS, withErpConstants,
  sanitizeGridZeroWords, isErpZeroWord, ERP_CURRENT_POINT_KEYS,
} from '../lib/erpTemplate.js';
import { ocrErpLogSheet, prepErpImage, applyErpScan, expandCanonicalGrid, normalizeErpSheetOrientation, repairDcvPackValue, isAllKeysQuotaDeathMsg, emptyScanHours } from '../lib/erpOcr.js';
/* ★ T91: overlay failsafe के लिए grace भी चाहिए */
import { ERP_SCAN_GRACE_MS } from '../lib/erpOcr.js';
import { enforceCloneRules, physicallyImpossibleHoursP } from '../lib/erpTemplate.js';
import { saveErpSet, listErpSets, deleteErpSet, deliverErpText } from '../lib/erpStore.js';
import { pushScanLog, collectNetInfo } from '../lib/scanLog.js';
/* ★ T103: OCR इश्यू — ऐप में + ऑनलाइन दर्ज (owner directive 13-Oct) */
import { recordOcrIssue } from '../lib/ocrIssues.js';
/* ★ T102: ऐप version स्कैन-लॉग/overlay में — पुराने build की गड़बड़ी
   नए build के सिर न मढ़े (T96 की सीख)। */
import { APP_VERSION } from '../lib/ocr.js';
import { netPlan, makeUploadLanes, netBadge, aiJamBadge } from '../lib/netLane.js';
/* ★ T103: OCR इश्यू — ऐप में + ऑनलाइन दर्ज (owner directive 13-Oct) */
import {
  SAP_WEBGUI_STEPS, loadWebguiPrefs, saveWebguiPrefs, openWebgui,
  saveErpTxtForWebgui, probeWebguiReachable, SAP_WEBGUI_FOLDER, buildWebguiUrl,
} from '../lib/sapWebgui.js';
import { startWebguiAutoUpload, cancelWebguiAutoUpload } from '../lib/sapWebguiAuto.js';
import { assessPhotoQuality, warmupGeminiConnection, probeGeminiHealth,getOcrProvider } from '../lib/ocr.js';
import { addIsoDays } from '../lib/dateUtils.js';

/* DD-MM-YYYY ⇄ YYYY-MM-DD + ISO day steps */
const isoToDdmmyyyy = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : String(s || ''); };
/* ★ T90 (09-Oct की घटना: शीट 30-09-2026 की, चुनाव 30-03-2026 — 9↔3 digit-अदला, SAP फ़ाइल गलत महीने से बनी):
   अब हर जगह तारीख़ महीने के नाम के साथ दिखेगी — "30 सितम्बर 2026 (मंगलवार)"।
   अंकों का 9↔3 भ्रम नाम देखकर तुरंत पकड़ में आ जाता है। */
const HINDI_MONTHS = ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितम्बर', 'अक्टूबर', 'नवंबर', 'दिसंबर'];
const HINDI_WEEKDAYS = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];
const isoToNice = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return isoToDdmmyyyy(s);
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return `${Number(m[3])} ${HINDI_MONTHS[Number(m[2]) - 1]} ${m[1]}${isNaN(d.getTime()) ? '' : ` (${HINDI_WEEKDAYS[d.getDay()]})`}`;
};
/* ★ T90: तारीख़ की संभावना-जाँच — logsheet कभी-कभी महीने के अंत की backfill
   होती है, इसलिए 31 दिन पुरानी तक मान्य; उससे ज़्यादा पुरानी या आगे की
   (future) = implausible (शायद 9↔3 जैसी digit-गलती या ग़लत चुनाव)। */
const isDateImplausible = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return null;
  const today = todayIso();
  if (s > today) return { why: 'future' };
  const t = new Date(today + 'T00:00:00').getTime();
  const d = new Date(s + 'T00:00:00').getTime();
  const days = Math.round((t - d) / 86400000);
  if (days > 31) return { why: 'stale', days };
  return null;
};
const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const prevIsoDate = (iso) => addIsoDays(iso, -1);
const nextIsoDate = (iso) => addIsoDays(iso, 1);

/* ★ TIER56: old saves/sessions keyed the midnight row as slot 0 — in
   the 01→24 system that same sheet row lives on slot 24. */
const migrateHours = (hs) => (hs || [])
  .map(h => { const n = Number(h); return n === 0 ? 24 : n; })
  .filter(h => Number.isFinite(h) && h >= 1 && h <= 24);
const migrateGridKeys = (g) => {
  if (!g || typeof g !== 'object' || !('0' in g)) return g;
  const n = { ...g };
  if (!n[24] || !Object.keys(n[24] || {}).length) n[24] = n[0];
  else n[24] = { ...n[0], ...n[24] }; // slot-24 data wins, 0 fills gaps
  delete n[0];
  return n;
};

const isNativeCapacitor = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  typeof window.Capacitor.isNativePlatform === 'function' &&
  window.Capacitor.isNativePlatform();

const CELL_STYLE = {
  ok:      'bg-emerald-50 border-emerald-300',
  vote:    'bg-teal-50 border-teal-300',
  single:  'bg-amber-50 border-amber-300',
  conflict:'bg-rose-50 border-rose-400',
  warn:    'bg-orange-50 border-orange-400',
  temp:    'bg-fuchsia-50 border-fuchsia-400',
  fix:     'bg-indigo-50 border-indigo-400',
  'numeric-zero-review': 'bg-orange-50 border-orange-500',
  manual:  'bg-white border-slate-300',
  const:   'bg-sky-50 border-sky-200',
};

const STATUS_HINT = {
  ok: 'सभी AI readers सहमत', vote: 'बहुमत के vote से तय — ⭕ बटन से दूसरी value देखें',
  single: 'एक ही reader ने पढ़ी — जाँचें',
  conflict: 'readers अलग-अलग — ⓿ बटन से दूसरी value देखें', warn: 'range से बाहर — जाँचें',
  temp: 'winding−oil तापमान अंतर सामान्य से बाहर — जाँचें',
  fix: '🛠 ऐप ने खुद सुधारी (word→0/identity/DCV/decimal) — ⭕ से पुरानी value वापस',
  'numeric-zero-review': 'AI ने 0 पढ़ा है। मूल फोटो में 8/0 जाँचें और सही अंक टाइप करें; पुष्टि तक SAP में नहीं जाएगा।',
  manual: 'आपने भरी',
  const: 'हर दिन यही value (बैटरी/फ्रीक्वेंसी आदि) — बदलनी हो तो टाइप करें',
};

export default function ErpUpload() {
  /* ── date / hours ─────────────────────────────────────────
     ★ TIER56 (23-Sep-2026, owner directives): `hours` holds WHOLE
     hourly slots 1..24 — slot 24 is the sheet's LAST row, the
     midnight reading at the END of the day (SAP "12.00.00 AM").
     The :30 peak-slot machinery is RETIRED.
     ★ T91 (09-Oct-2026 owner request): “अपलोड to ERP में डेट सेलेक्ट
     करने पर डिफॉल्ट 30-03-2026 आ रही है जबकि करंट डेट लोड होनी
     चाहिए” — जड़: पुराने scan-snapshot (12 घंटे तक याद) की तारीख़
     mount पर बैठ जाती थी। अब DEFAULT हमेशा आज की तारीख़; snapshot
     सिर्फ़ उसी दिन का (crash-recovery) लौटता है। */
  const [dateIso, setDateIso] = useState(() => todayIso());
  const [hours, setHours] = useState(DEFAULT_ERP_HOURS);
  const [gridOcrBusy, setGridOcrBusy] = useState(false);
  const [photoMode, setPhotoMode] = useState('grid');
  const restoreGridSelection = ({hours: restoredHours,dateIso: restoredDate}) => {
    if (restoredDate) setDateIso(restoredDate);
    if (restoredHours?.length) setHours(migrateHours(restoredHours));
  };

  const applyPreset = (kind) => {
    if (kind === 'day') {
      setHours(DEFAULT_ERP_HOURS);
    } else if (kind === 'full') {
      setHours(FULL_DAY_HOURS);
    } else if (kind === 'first') {
      setHours(FULL_DAY_HOURS.slice(0,8));
    } else if (kind === 'middle') {
      setHours(FULL_DAY_HOURS.slice(8,16));
    } else if (kind === 'last') {
      setHours(FULL_DAY_HOURS.slice(16,24));
    }
  };

  /* ── ★ TIER56: Zen free-racers (MiMo/Muse) toggle — OFF by default.
     OpenCode's server-side policy blocks its free models for
     third-party apps (403 FreeTierError, key itself valid), so the
     default race is a clean single-anchor contest (★ T99: 3.8 Flash
     only — 3.1-pro 404 मरा). Flip on to retry after
     the policy opens or credits land on opencode.ai/zen. */
  const [zenOn, setZenOn] = useState(() => {
    try { return localStorage.getItem('erp_zen_racers') === '1'; } catch { return false; }
  });
  const toggleZen = () => setZenOn(prev => {
    const next = !prev;
    try { localStorage.setItem('erp_zen_racers', next ? '1' : '0'); } catch { /* non-fatal */ }
    return next;
  });

  /* ── ★ TIER83: OCR का रिजल्ट भी upload — owner request (06-Oct-2026):
     "OCR की समस्या का समाधान होना चाहिए — logsheet का OCR हो और उसके
     सहित OCR का रिजल्ट भी upload हो।" सारे भाग पढ़े जाते ही (सब भाग
     साथ-साथ चलते हैं — कुल समय लगभग आधा) app खुद .txt बनाकर WebGUI
     auto-upload चला देती है — बस SAP login नीचे भरा होना चाहिए। */
  const [autoUploadAfterScan, setAutoUploadAfterScan] = useState(() => {
    try { return localStorage.getItem('erp_auto_upload_after_scan') === '1'; } catch { return false; }
  });
  const toggleAutoUploadAfterScan = () => setAutoUploadAfterScan(prev => {
    const next = !prev;
    try { localStorage.setItem('erp_auto_upload_after_scan', next ? '1' : '0'); } catch { /* non-fatal */ }
    return next;
  });
  /* ★ TIER83: पूरे scan का master abort — Cancel बटन और all-quota-dead
     दोनों यहीं से पूरा OCR रोक देते हैं (हर भाग को signal मिलता है)। */
  const masterOcrCtrlRef = useRef(null);
  /* ★ TIER83: latest handleAutoUpload — OCR के बाद auto-call के लिए
     (setTimeout का closure बासी grid state न दे — ref से हमेशा latest)। */
  const autoUploadRef = useRef(null);
  /* ★ T91: आख़िरी crop की हुई फ़ोटो — “खाली घंटे दोबारा पढ़ें” वाला
     one-tap button इसी से scan फिर चलाता है (फ़ोटो दोबारा खींचने
     की ज़रूरत नहीं)। */
  const lastPhotoRef = useRef(null);
  /* ★ T91: चुने गए slots में से जिनका data नहीं आया — यह banner
     तब तक दिखता है जब तक वे न भर जाएँ / scan दोबारा न हो। */
  const [emptySlots, setEmptySlots] = useState([]);

  /* ★ TIER57 DIVIDE (owner plan, 23-Sep-2026): default मोड में हर AI
     को अपना अलग भाग मिलता है (साथ-साथ पढ़ते हैं) — 4× कम quota, उतनी ही
     speed। Race mode = पुराना तरीका: हर भाग पर सारे AI, बहुमत से तय
     (सबसे सख़्त जाँच, quota 4× जल्दी)।
     ★ T101 (owner directive 12-Oct-2026): हर भाग अपनी अलग जैमिनी key
     पर चढ़ता है (4 keys × 3.8-Flash समानांतर) — कोई monitor नहीं,
     OCR रिजल्ट FINAL (strip-scan/cross-check अब default OFF)। */
  const [raceOn, setRaceOn] = useState(() => {
    try { return localStorage.getItem('erp_race_mode') === '1'; } catch { return false; }
  });
  const toggleRaceMode = () => setRaceOn(prev => {
    const next = !prev;
    try { localStorage.setItem('erp_race_mode', next ? '1' : '0'); } catch { /* non-fatal */ }
    return next;
  });

  /* ★ TIER72: SAP session cycle — login → logout → दोबारा login →
     upload (default चालू)। SAP का "दूसरे device में login है" वाला
     एरर इसी से निपटता है (owner rule 02-Oct-2026)। */
  const [sapResetOn, setSapResetOn] = useState(() => {
    try { return localStorage.getItem('erp_sap_reset') !== '0'; } catch { return true; }
  });
  const toggleSapReset = () => setSapResetOn(prev => {
    const next = !prev;
    try { localStorage.setItem('erp_sap_reset', next ? '1' : '0'); } catch { /* non-fatal */ }
    return next;
  });

  /* ── the editable grid { hour: { Pxx: { v, s, alt? } } } ── */
  const [grid, setGrid] = useState({});
  const [ocrStats, setOcrStats] = useState(null);
  /* ★ TIER73: (a) gridRef — scan पूरा होने पर merged grid का snapshot
     लेने के लिए current value चाहिए (async handler में stale closure
     से बचने के लिए); (b) keepScanRef — post-scan sheet-date modal से
     आई तारीख़-बदलाव पर saved-set load रोकने का guard: fresh scan ही
     उस तारीख़ का data है, पुराना saved set उसे मिटा देता था। */
  const gridRef = useRef(grid);
  /* ★ TIER77: latest date for the background parts loop (stale-closure fix) */
  const ocrStatsAccRef = useRef(null);
  const dateRef = useRef(dateIso);
  dateRef.current = dateIso;
  useEffect(() => { gridRef.current = grid; }, [grid]);
  const keepScanRef = useRef(false);
  const [ocrPhase, setOcrPhase] = useState('');
  /* ★ TIER55: { sheet: 'YYYY-MM-DD', selected: 'YYYY-MM-DD' } | null —
     the OCR read the sheet's printed header date and it differs from
     the operator's selected date (yesterday's 19-09 vs 22-09 slip). */
  const [sheetDateMismatch, setSheetDateMismatch] = useState(null);
  /* ★ TIER56: the mismatch MODAL shows until acknowledged; the
     mismatch data itself stays alive for the export-time confirm. */
  const [dateModalDone, setDateModalDone] = useState(true);
  /* ★ T90: फ़ाइल बनने से पहले का प्राथमिक date-gate — तीन बटन वाला React modal
     (window.confirm की जगह, जिसमें OK दबाने थे गलत तारीख़ निकल जाती थी)। resolve(true) = बनना जारी,
     resolve(false) = रुकाॢ “शीट की तारीख़ पर ठीक करें” प्रेस करके date बदलकर वहीं बनाता हैॢ */
  const [dateGate, setDateGate] = useState(null); // { resolve, sheet, sel }

  /* ── photo pipeline ────────────────────────────────────── */
  const cameraRef = useRef(null);
  const [ocrLoading, setOcrLoading] = useState(false);
  /* ★ T95: नाड़ी-जाँच का जीवता नतीजा — overlay में जाम की ईमानदार
     सूचना दिखाने के लिए (scan के दौरान, बंद होने पर reset) */
  const [aiJamLive, setAiJamLive] = useState(false);
  /* ★ TIER75: भागों में OCR — पहला भाग overlay के साथ, बाकी पीछे (background)।
     bgScan = { done, total, label } जब बाकी भाग चल रहे हों; तब upload चालू रहता है। */
  const [bgScan, setBgScan] = useState(null);
  const [ocrSlowHint, setOcrSlowHint] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [ocrSourceSheet, setOcrSourceSheet] = useState(false);
  /* ★ TIER72: honest hint — पहले 40s पर बिना देखे 'network धीमा'
     लिख देता था (network fast होने पर भी!)। अब सिर्फ़ बीता समय
     दिखता है + असली वजह (AI servers का load) + समाधान। */
  useEffect(() => {
    if (!ocrLoading) { setOcrSlowHint(0); return; }
    const t0 = Date.now();
    const iv = setInterval(() => setOcrSlowHint(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(iv);
  }, [ocrLoading]);

  /* ── SAP login reference (editable, persisted) ──────── */
  const [sapLogin, setSapLogin] = useState(() => {
    try {
      const raw = localStorage.getItem('erp_sap_login');
      return raw ? { ...SAP_LOGIN_DEFAULTS, ...JSON.parse(raw) } : SAP_LOGIN_DEFAULTS;
    } catch { return SAP_LOGIN_DEFAULTS; }
  });
  const [sapEdit, setSapEdit] = useState(false);
  const [sapPassShow, setSapPassShow] = useState(false);
  const setSapField = (k, v) => {
    setSapLogin(prev => {
      const next = { ...prev, [k]: v };
      try { localStorage.setItem('erp_sap_login', JSON.stringify(next)); } catch { /* non-fatal */ }
      return next;
    });
  };

  /* ── ★ TIER60: SAP WebGUI (phone से सीधे upload) ─────── */
  const [webguiPrefs, setWebguiPrefsState] = useState(() => loadWebguiPrefs());
  const [webguiFile, setWebguiFile] = useState(null);  // {filename, pickPath, method}
  const [netStatus, setNetStatus] = useState(null);   // 📶 probe result
  const [netProbing, setNetProbing] = useState(false);
  const setWebguiField = (k, v) => setWebguiPrefsState(saveWebguiPrefs({ [k]: v }));

  /* ── UI states ─────────────────────────────────────────── */
  const [toast, setToast] = useState(null);
  const [showGuide, setShowGuide] = useState(false);
  const [preview, setPreview] = useState(null);   // {filename, text, rowCount, hourCount, skipped, missingCells}
  const [history, setHistory] = useState([]);
  const [busy, setBusy] = useState(false);
  const cancelledRef = useRef(false);
  useEffect(() => { cancelledRef.current = false; return () => { cancelledRef.current = true; }; }, []);

  useEffect(() => {
    if (!toast || ocrLoading) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast, ocrLoading]);

  const refreshHistory = useCallback(async () => {
    try { setHistory(await listErpSets()); } catch { /* non-fatal */ }
  }, []);
  useEffect(() => { refreshHistory(); }, [refreshHistory]);

  /* load a saved set when the date changes */
  useEffect(() => {
    /* ★ TIER73: sheet-date modal (post-scan) से आया date-change — fresh
       scan का ही data है, saved-set load नहीं (warna पुराना save fresh
       grid को replace कर देता था)। */
    if (keepScanRef.current) { keepScanRef.current = false; return; }
    let dead = false;
    (async () => {
      try {
        const { getErpSet } = await import('../lib/erpStore.js');
        const set = await getErpSet(dateIso);
        /* ★ T91: यह async चलते-चलते आज का scan-snapshot restore हो सकता
           है (mount पर date-effect पहले चला था, snap-effect बाद में
           keepScanRef लगा देता है) — snap हमेशा saved-set से ताज़ा है,
           उसे न मिटाओ। */
        if (keepScanRef.current) { keepScanRef.current = false; return; }
        if (!dead && set) {
          /* TIER56 migration: old saves keyed midnight as slot 0. */
          setGrid(migrateGridKeys(set.grid || {}));
          if (set.hours?.length) setHours(migrateHours(set.hours));
          /* ★ TIER73: 🏁 AI-रिपोर्ट अब date बदलने से नहीं मिटती — अपनी
             scan की तारीख़ के साथ जीवित रहती है (label में दिखती है)। */
        } else if (!dead && !set) {
          // nothing saved for this date → keep grid empty, don't nuke user edits silently? 
          // date switch means a different sheet — reset.
          setGrid({});
        }
      } catch { /* non-fatal */ }
    })();
    return () => { dead = true; };
  }, [dateIso]);

  /* ★ TIER73: section-बदलाव (☰ menu) / app-restart के बाद आख़िरी scan
     वापस लाओ — grid + hours + 🏁 report तीनों snapshot से जी उठते हैं
     (12 घंटे तक)। "AI रिपोर्ट जनरेट नहीं होती" की एक बड़ी जड़ यही थी:
     ErpUpload हर section-switch पर unmount होकर पूरा in-memory state
     (grid + report) खो देता था। */
  useEffect(() => {
    try {
      const raw = localStorage.getItem('erp_last_scan_snap');
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (!snap || !snap.date || !snap.grid || typeof snap.grid !== 'object') return;
      if (!Object.keys(snap.grid).length) return;
      if (Date.now() - (snap.at || 0) > 12 * 3600 * 1000) return; /* बहुत पुरानी बात */
      /* ★ T91: snapshot सिर्फ़ आज का ही लौटेगा — कल/परसों (या ग़लत
         महीने — 30-03-2026 वाली incident) की तारीख़ अब DEFAULT पर
         हावी नहीं होगी। Owner: "करंट डेट लोड होनी चाहिए"। उस तारीख़
         का data चाहिए तो date चुनते ही saved-set अपने आप आ जाता है। */
      if (snap.date !== todayIso()) {
        try { localStorage.removeItem('erp_last_scan_snap'); } catch { /* non-fatal */ }
        return;
      }
      keepScanRef.current = true; /* mount-wale ख़ाली date-load को रोको */
      setDateIso(snap.date);
      if (snap.hours?.length) setHours(migrateHours(snap.hours));
      setGrid(migrateGridKeys(snap.grid));
      setOcrStats(snap.stats || null);
    } catch { /* non-fatal */ }
  }, []);

  useEffect(()=>{
    const receive=e=>{
      const detail=e.detail;
      if(!detail?.canonical||!detail.hours?.length)return;
      if(detail.dateIso&&detail.dateIso!==dateIso){e.preventDefault();setToast({kind:'error',msg:'Grid की reading तारीख '+detail.dateIso+' है। पहले ERP में वही Log Date चुनें, फिर जाँची readings जोड़ें।'});return;}
      const source=detail.source||'offline-reviewed';
      const importedStats={...detail.stats,source,mode:'grid',slots:detail.hours.length,chunkCount:detail.stats?.completedPages||1};
      const imported=expandCanonicalGrid(detail.canonical,{observedPhases:detail.observedPhases===true});
      setGrid(prev=>{
        const next={...prev};for(const [h,row] of Object.entries(imported))next[h]={...next[h],...row};
        try{localStorage.setItem('erp_last_scan_snap',JSON.stringify({at:Date.now(),date:dateIso,hours:detail.hours,grid:next,stats:importedStats}));}catch{/* Keep imported readings visible when storage is full. */}
        return next;
      });
      setHours(detail.hours);setOcrStats(importedStats);
    };
    window.addEventListener('kauriram-offline-erp-reviewed',receive);
    window.addEventListener('kauriram-grid-erp-reviewed',receive);
    return()=>{window.removeEventListener('kauriram-offline-erp-reviewed',receive);window.removeEventListener('kauriram-grid-erp-reviewed',receive);};
  },[dateIso]);

  /* ── hour chips ────────────────────────────────────────── */
  const toggleHour = (h) => {
    setHours(prev =>
      prev.includes(h) ? prev.filter(x => x !== h) : [...prev, h].sort((a, b) => a - b)
    );
  };
  /* informational only — कौन-सा स्लॉट data लिए बैठा है (कोई
     auto-bypass नहीं — scan हमेशा ऑपरेटर की selection से चलता है) */
  const slotHasData = (h) => {
    const row = grid[h];
    return !!(row && Object.values(row).some(c => c && c.v !== '' && c.v !== null && c.v !== undefined));
  };

  /* ── photo capture (native + web) ───────────────────────── */
  /* ★ T91: masterOcrCtrlRef तब तक सेट रहता है जब तक background के
     भाग चल रहे हैं — overlay उतरने के बाद भी दूसरी scan को रोको
     (पहले ocrLoading ही देखता था → दो scan एक साथ चल सकती थीं)। */
  const handlePhotoClick = () => {
    if(gridOcrBusy)return;
    if(!dateIso){setToast({kind:'error',msg:'पहले Log Date चुनें।'});return;}
    if(photoMode==='whole'&&getOcrProvider()!=='offline'){handleWholePhotoClick();return;}
    if(!hours.length||hours.length>8){setToast({kind:'error',msg:'Grid OCR के लिए ऊपर 1–8 घंटे चुनें। पूरे दिन की फोटो से तीन समूहों में पढ़ सकते हैं।'});return;}
    window.dispatchEvent(new CustomEvent('kauriram-erp-grid-open',{detail:{hours,dateIso}}));
  };
  const handleWholePhotoClick = () => {
    if(getOcrProvider()==='offline'){window.dispatchEvent(new Event('kauriram-offline-open'));return;}
    if (ocrLoading || masterOcrCtrlRef.current) {
      if (masterOcrCtrlRef.current) setToast({ kind: 'info', msg: '⏳ पिछली scan के भाग अभी चल रहे हैं — पूरा होने दीजिए (नीचे नीली पट्टी में चल रहा भाग दिखता है)।' });
      return;
    }
    if (!dateIso) {
      setToast({ kind: 'error', msg: '⚠ पहले Log Date चुनें — बिना तारीख़ scan नहीं चलेगा (गलत-तारीख़ गलती का पक्का इलाज)।' });
      return;
    }
    if(getOcrProvider()==='gemini')warmupGeminiConnection();
    if (!isNativeCapacitor()) { cameraRef.current?.click(); return; }
    setOcrSourceSheet(true);
  };

  const runNativeCamera = async (source) => {
    setOcrSourceSheet(false);
    try {
      // ★ 13-Nov-2026: in-app HD camera at the sensor's max resolution.
      const photo = await takeSheetPhoto(source, { title: 'लॉगशीट की फोटो', mode: 'erp', quality: 95 });
      if (photo?.dataUrl) { await startOcrPipeline(photo.dataUrl); }
    } catch (err) {
      const msg = String(err?.message || err || '');
      if (/cancel|cancell|user cancel|dismiss/i.test(msg)) return;
      if (/not implemented|unimplemented|not available|not found|module/i.test(msg)) {
        setToast({ kind: 'error', msg: 'Camera plugin नहीं मिला — file picker खोल रहे हैं।' });
        cameraRef.current?.click();
        return;
      }
      setToast({ kind: 'error', msg: `Camera Error: ${msg}` });
    }
  };

  const startOcrPipeline = async (rawDataUri) => {
    let dataUri = rawDataUri;
    try {
      /* ★ TIER63: log sheet LANDSCAPE form hai — purana
         normalizeOrientationForOcr (meter-forms wala) iske liye
         bilkul ulta kaam karta tha (portrait photo ko 'theek hi
         hai' maan kar chhod dena / landscape photo ko zabardasti
         portrait banana). Naya ERP-specific orientation. */
      const o = await normalizeErpSheetOrientation(rawDataUri);
      dataUri = o.dataUri || rawDataUri;
      if (o.rotated) {
        setToast({ kind: 'success', msg: `${o.dir === '180' ? '↻ फोटो उल्टी (180°) थी' : '↻ फोटो 90° घुमी थी'} — अपने आप सीधी कर दी (${o.how === 'ai' ? 'AI से पहचान' : 'photo-pattern से पहचान'})। फिर भी दिशा गलत लगे तो Crop screen पर ↻ Rotate दबाएँ।` });
      } else if (o.undecided) {
        setToast({ kind: 'error', msg: '⚠ फोटो 90° घुमी हुई लगती है — Crop screen में ↻ Rotate दबाकर टेबल सीधा करें, तभी AI सही पढ़ेगा।' });
      }
    } catch { /* orientation kabhi block nahi karta */ }
    /* ★ 13-Nov-2026: small 1–15° tilt is levelled BEFORE the crop screen,
       so the auto-fit crop box hugs a straight sheet. */
    try {
      const { deskewPhotoDataUri } = await import('../lib/photoDeskew.js');
      const lev = await deskewPhotoDataUri(dataUri);
      if (lev?.rotated && lev.dataUri) dataUri = lev.dataUri;
    } catch { /* deskew never blocks */ }
    try {
      const q = await assessPhotoQuality(dataUri);
      if (q.issues.length > 0) {
        const parts = [];
        if (q.blurry) parts.push('धुँधली (blur)');
        if (q.glare) parts.push('चमक/glare');
        if (q.dark) parts.push('अँधेरी');
        setToast({ kind: 'error', msg: `⚠ फोटो ${parts.join(' + ')} है — AI गलती कर सकता है। बेहतर हो तो दोबारा खींचें।` });
      }
    } catch { /* quality gate never blocks */ }
    setPendingPhoto(dataUri);
    setCropOpen(true);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    try {
      const dataUri = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result);
        r.onerror = rej;
        r.readAsDataURL(file);
      });
      await startOcrPipeline(dataUri);
    } catch (err) {
      setToast({ kind: 'error', msg: `Photo Error: ${err.message}` });
    }
  };

  /* ── OCR run + merge ───────────────────────────────────── */
  /* ★ Operator-controlled scan (owner directive 20-Sep-2026,
     re-scan discussion): the app NEVER auto-bypasses a slot just
     because it already has data — the operator's hour selection IS
     the control. Whatever slots are ticked get (re-)read, and a
     re-scan REPLACES that hour's row wholesale, so a wrong AI
     reading is always fixable by selecting the hour and scanning
     again. गलत reading? उसी घंटे को चुनकर दोबारा 📷 — बस। */
  const handleCroppedPhoto = async (croppedDataUri, hoursOverride) => {
    setCropOpen(false);
    setPendingPhoto(null);

    if (!dateIso) {
      setToast({ kind: 'error', msg: '⚠ पहले Log Date चुनें — बिना तारीख़ scan नहीं चलेगा।' });
      return;
    }
    /* ★ T91: hoursOverride — “खाली घंटे दोबारा पढ़ें” सिर्फ़ उन्हीं slots
       पर scan चलाता है (setState उसी tick में closure में नहीं आता)। */
    const hoursNow = (hoursOverride && hoursOverride.length) ? hoursOverride : hours;
    if (!hoursNow.length) {
      setToast({
        kind: 'error',
        msg: 'पहले कम-से-कम एक समय-स्लॉट चुनें — OCR सिर्फ़ चुने हुए घंटों की rows पढ़ता है।',
      });
      return;
    }
    /* ★ T91: फ़ोटो याद रखो — scan में से कुछ घंटे खाली रह जाएँ तो one-tap
       “दोबारा पढ़ें” इसी फ़ोटो से चलेगा। */
    lastPhotoRef.current = croppedDataUri;
    setEmptySlots([]);
    const scanHours = [...hoursNow].sort((a, b) => a - b);
    const rescanned = scanHours.filter(h => {
      const row = grid[h];
      return row && Object.values(row).some(c => c && c.v !== '' && c.v !== null && c.v !== undefined);
    }).length;

    /* ★ TIER75 PARTS: चुने हुए घंटे (24 हों या custom 03–09) ≤ 6-6 घंटे के
       भागों में पढ़े जाते हैं। हर भाग पूरा होते ही grid में आता है और
       पहला भाग आते ही overlay हटता है — "ERP पर upload" तुरंत चालू।
       हर भाग में AI 2 टुकड़े (~3-3 घंटे) + cross-check — 4 calls,
       पहले के 8 की जगह (कम quota, कम 429/503, ज़्यादा तेज़)।
       ★ T92 (owner का कॉलम-आइडिया): जिन भागों की दूसरी राय
       कॉलम-वार strip-scan दे देती है, उनकी cross-read अपने-आप बच
       जाती है (ocrErpLogSheet का strip-aware gate) — अच्छे दिन पर
       full-day scan: 16 → 8 full-image calls (आधा upload/quota)। */
    const PART_SIZE = 6;
    const nParts = Math.max(1, Math.ceil(scanHours.length / PART_SIZE));
    const parts = [];
    {
      const base = Math.floor(scanHours.length / nParts), extra = scanHours.length % nParts;
      let i = 0;
      for (let p = 0; p < nParts; p++) {
        const size = base + (p < extra ? 1 : 0);
        parts.push(scanHours.slice(i, i + size));
        i += size;
      }
    }
    const hl = (h) => `${String(h).padStart(2, '0')}:00`;
    const partLabel = (part) => `${hl(part[0])}–${hl(part[part.length - 1])}`;

    setOcrLoading(true);
    setAiJamLive(false); // The probe below determines aiJam.
    setToast(null);
    setBgScan(null);
    const agg = { ok: 0, vote: 0, conflict: 0, single: 0 };
    const failedParts = [];
    const shiftReadings = [];
    const stripCache = {};
    let dateAsked = false;
    ocrStatsAccRef.current = null;
    let doneHours = [];
    let prepped = null;
    const scanT0 = Date.now(); /* ★ T88: पूरे photo-scan की master सीमा + log की अवधि */
    /* ★ T93 NET LANES (owner directive — "AI एजेंट्स मोबाइल के नेट का
       मैक्सिमम utilize करें"): scan शुरू होते ही नेट की स्थिति से
       लेन-योजना — धीमे नेट (2g / <1 Mbps) पर uploads एक कतार में,
       एक साथ सिर्फ़ 2-3, ताकि हर AI-call को पूरी उपलब्ध bandwidth
       मिले और अपनी समय-सीमा के भीतर पूरा हो (10-Oct 16:26 की 0/4
       scan 98.3 KB/s पर इसी भीड़ में मरी थी)। तेज़ नेट पर lanes
       unlimited — व्यवहार पहले जैसा। एक ही SHARED lanes सारे
       भागों/टुकड़ों/strips/cross-reads में जाती है। */
    const netInfo = collectNetInfo();
    /* ★ T95 (10-Oct शाम की वीडियो-शिकायत “ये सेक्शन बिखरता जा रहा है”):
       नेट तेज़ था (उसी क्षण speed-test 136.6 Mbps) पर सारे 4 भाग
       deadline पर मरे — असली दोषी Google के AI servers की भीड़ थी,
       और रिपोर्ट ने फ़ोन के नेट को गलत दोष दे दिया। अब scan से
       पहले 12s की नाड़ी-जाँच (text-only बौना call) — स्वस्थ दिन पर
       1-3s का हल्का ओवरहेड; जाम पकड़ा गया तो धैर्य-योजना
       (lanes 2, scan-सीमा 8 मिनट) + ईमानदार सूचना — ऑपरेटर
       स्पिनर के आगे अँधेरे में नहीं बैठेगा। */
    let aiProbe = null;
    if(getOcrProvider()==='gemini'){try { aiProbe = await probeGeminiHealth({ timeoutMs: 12000 }); } catch { aiProbe = null; }}
    const aiJam = !!(aiProbe && aiProbe.jam === true);
    setAiJamLive(aiJam);
    const net = netPlan(netInfo, null, aiJam);
    const uploadLanes = makeUploadLanes(net.lanes);
    const netBadgeTxt = aiJam ? aiJamBadge(net) : netBadge(net);
    if (aiJam) {
      console.warn(`[erp-upload] ★ T95: AI नाड़ी-जाँच जाम पकड़ गई (${aiProbe.ms}ms — ${aiProbe.reason || 'जवाब नहीं आया'}) — धैर्य-योजना: ${net.lanes} लेन, सीमा ${Math.round(net.scanDeadlineMs / 1000)}s`);
    }
    let lastSheetDate = null;
    try {
      prepped = await prepErpImage(croppedDataUri);
      /* ★ TIER83 PARALLEL PARTS: पहले भाग एक के बाद एक चलते थे — 2 भाग
         = 2 × समय, हर भाग अपनी 10-मिनट सीमा लेता था (यही 05-Oct की
         1028-सेकंड अटकन की जड़ थी)। अब सारे भाग साथ-साथ — कुल समय
         लगभग आधा, quota उतनी ही। पहला भाग जो भी निपट जाए, overlay उसी
         सेकंड उतरता है; बाकी पीछे पढ़े जाते हैं। दो सुरक्षा-रोपी:
         (a) Cancel बटन masterAbort से पूरा scan रोक देता है,
         (b) सारी Gemini keys का quota एक साथ मरा हो तो बाकी भागों को
             बेकार जलाने की जगह वहीं रुक जाते हैं — कारण साफ़ दिखता है। */
      const masterCtrl = new AbortController();
      masterOcrCtrlRef.current = masterCtrl;
      let settledParts = 0;
      await Promise.all(parts.map(async (part, p) => {
        if (cancelledRef.current || masterCtrl.signal.aborted) return;
        try {
          const result = await ocrErpLogSheet(prepped.enhanced, {
            hours: part, stripHours: scanHours, stripCache, colorBase64: prepped.color, stripBase64: prepped.strip, zenRacers: zenOn,
            mode: raceOn ? 'race' : 'assign',
            maxChunks: raceOn ? undefined : 2,
            /* ★ T101: हर भाग अपनी अलग key से शुरू — keyBase इसी पर
               बनता है (4 भाग = 4 keys × 3.8-Flash समानांतर)। */
            keySlot: p,
            signal: masterCtrl.signal,
            /* ★ T93: नेट-योजना + SHARED लेन — धीमे नेट पर कुल
               concurrent uploads सारे भागों मिलाकर भी योजना से ऊपर नहीं */
            netInfo, lanes: uploadLanes,
            /* ★ T95: जाम की स्थिति हर भाग तक पहुँचे — पठन-सीमा 360s,
               धैर्यवान strip-लहरें, ईमानदार failure-कारण */
            aiJam,
            ...(aiJam && aiProbe ? { aiProbeMs: aiProbe.ms, aiProbeReason: aiProbe.reason || 'no answer in 12s' } : {}),
            /* ★ T88+T93: सारे parts एक ही समय-window में — तेज़ नेट पर
               180s ही (T92/T88 वाला), धीमे पर योजना के हिसाब से 300/420s */
            scanDeadlineMs: Math.max(30000, net.scanDeadlineMs - (Date.now() - scanT0)),
            onProgress: (pp) => {
              const t = `⚙️ भाग ${p + 1}/${parts.length} (${partLabel(part)})${raceOn ? ' · सारे AI race' : ' · 4 keys × 3.8-Flash (★ T101)'} · टुकड़ा ${pp.chunkIndex}/${pp.chunkCount} ✓ ${pp.racerLabel || ''}${netBadgeTxt ? ' · ' + netBadgeTxt : ''} · v${APP_VERSION}`;
              if (settledParts === 0) setOcrPhase(t);
            },
          });
          if (cancelledRef.current || masterCtrl.signal.aborted) return;
          const nextGrid = enforceCloneRules(applyErpScan(gridRef.current, result)).grid;
          gridRef.current = nextGrid;
          setGrid(nextGrid);
          doneHours = [...doneHours, ...part];
          /* ★ T91: part “निपट” गया मतलब यह नहीं कि सारे घंटे पढ़ गए —
             merge के बाद जिन slots में data आया ही नहीं उनकी सच्ची
             गिनती (09-Oct: 07-09 व 19-21 चुपचाप गायब थे)। */
          const partEmpty = (result.__stats && result.__stats.emptyHours) || [];
          if (partEmpty.length) console.warn(`[erp-upload] भाग ${p + 1}: ${partEmpty.length} slots खाली — ${partEmpty.join(',')}`);
          const s = result.__stats || {};
          shiftReadings.push(...(result.__shiftReadings||[]));
          agg.ok += s.ok || 0; agg.vote += s.vote || 0; agg.conflict += s.conflict || 0; agg.single += s.single || 0;
          const prev73 = ocrStatsAccRef.current || {};
          const sumN = (k) => (Number(prev73[k]) || 0) + (Number(s[k]) || 0);
          /* ★ TIER77: 🏁 report = sum of ALL parts, not just the last one */
          const stats73 = s && typeof s === 'object' ? {
            ...prev73, ...s,
            shiftGate:assessErpShift(shiftReadings),
            ok: agg.ok, vote: agg.vote, conflict: agg.conflict, single: agg.single,
            ...(s.calls !== undefined || prev73.calls !== undefined ? { calls: sumN('calls') } : {}),
            ...(s.ms !== undefined || prev73.ms !== undefined ? { ms: sumN('ms') } : {}),
            scanDate: dateRef.current, parts: parts.length, partsDone: settledParts + 1, hoursDone: doneHours.length,
          } : null;
          ocrStatsAccRef.current = stats73;
          setOcrStats(stats73);
          try {
            localStorage.setItem('erp_last_scan_snap', JSON.stringify({
              at: Date.now(), date: dateRef.current, hours: doneHours, grid: nextGrid, stats: stats73,
            }));
          } catch { /* quota — non-fatal */ }
          if (result.__sheetDate) lastSheetDate = result.__sheetDate;
          if (result.__sheetDate && result.__sheetDate !== dateRef.current && !dateAsked) {
            /* ★ TIER77: ask once per photo; later parts read dateRef (latest) */
            dateAsked = true;
            setSheetDateMismatch({ sheet: result.__sheetDate, selected: dateRef.current });
            setDateModalDone(false);
          }
        } catch (partErr) {
          if (!cancelledRef.current && !masterCtrl.signal.aborted) {
            const pmsg = String(partErr?.message || partErr);
            /* ★ T89: 80 chars में कारण कट जाता था ("Gemini 3.8 Flash: Gemini
               3.8 Fla") — असली वजह deadline थी पर दिखती ही नहीं थी। */
            failedParts.push(`${partLabel(part)} (${pmsg.slice(0, 220)})`);
            /* ★ TIER83: सारी Gemini keys का quota एक साथ मरा — बाकी भागों को
               बेकार जलाना बस समय की बर्बादी है; रोको और कारण दिखाओ। */
            if (isAllKeysQuotaDeathMsg(pmsg)) {
              masterCtrl.abort();
              failedParts.push('Google quota / permission की वजह से बाकी भाग रोक दिए गए — ऊपर वास्तविक कारण और retry समय देखें।');
            }
          }
        } finally {
          settledParts++;
          /* cancel / early-stop के बाद UI शांत रहे — रिपोर्ट cancelOcrScan दे चुका */
          if (cancelledRef.current || masterCtrl.signal.aborted) return;
          if (settledParts === 1) {
            /* पहला भाग निपट गया — overlay उतारो, upload चालू; बाकी पीछे */
            setOcrLoading(false);
            setOcrPhase('');
            if (parts.length > 1) {
              setBgScan({ done: 1, total: parts.length, label: partLabel(parts[1]) });
              setToast({
                kind: failedParts.length ? 'error' : 'success',
                msg: failedParts.length
                  ? `⚠ भाग (${partLabel(part)}) नहीं पढ़ा गया — बाकी भाग चल रहे हैं।`
                  : `✅ भाग (${partLabel(part)}) तैयार — चाहें तो अभी ERP पर upload करें। बाकी भाग पीछे पढ़े जा रहे हैं…`,
              });
            }
          } else if (settledParts < parts.length) {
            setBgScan({ done: settledParts, total: parts.length, label: partLabel(parts[Math.min(settledParts, parts.length - 1)]) });
          }
        }
      }));
      /* ★ T88: हर scan का log — सफल / असफल / रद्द, सब दर्ज होते हैं
         (Scan Logs panel + 📤 share)। Telemetry कभी scan नहीं तोड़ती। */
      try {
        const s73 = ocrStatsAccRef.current || {};
        pushScanLog({
          flow: 'erp',
          at: new Date().toISOString(),
          date: dateIso,
          sheetDate: lastSheetDate,
          hours: scanHours,
          durationMs: Date.now() - scanT0,
          mode: raceOn ? 'race' : 'assign',
          budgetMs: net.scanDeadlineMs, /* ★ T93: नेट-योजना की सीमा दर्ज (तेज़ 180s, धीमे 300/420s; ★ T95: जाम पर 480s) */
          cancelled: cancelledRef.current || masterCtrl.signal.aborted,
          net: { ...(netInfo || {}), netMode: net.mode, netLanes: net.lanes }, /* ★ T89/T93: नेट snapshot + लेन-योजना log में */
          /* ★ T95: नाड़ी-जाँच का नतीजा भी log में — जाम के दिन सबूत रहे कि
             नेट ठीक था, servers व्यस्त थे (मालिक की speed-test शिकायत) */
          aiJam,
          ...(aiProbe ? { aiProbeMs: aiProbe.ms, aiProbeStatus: aiProbe.status, aiProbeReason: aiProbe.reason || null } : {}),
          stats: {
            ok: agg.ok, vote: agg.vote, conflict: agg.conflict, single: agg.single,
            filled: doneHours.length, expected: scanHours.length * ERP_CANONICAL_READINGS.length,
            readersOk: s73.readersOk, racers: s73.racers, totalMs: s73.ms,
          },
          readers: s73.readers || [],
          strip: s73.strip || null,
          errors: failedParts,
        });
      } catch { /* quota/corrupt — non-fatal */ }
      if (cancelledRef.current) return;
      const filled = agg.ok + agg.vote + agg.conflict + agg.single;
      /* ★ T103: इस scan की गड़बड़ियाँ दर्ज — हर फटे भाग का 🔴 error
         (erpOcr के अंदर का all-fail अपने-आप जाता है; यहाँ partial-fail),
         और खाली रह गए घंटों का 🟡 warn — निदान के लिए दोनों सोना हैं। */
      try {
        for (const pmsg of failedParts) {
          recordOcrIssue({
            level: 'error', flow: 'erp', stage: 'भाग fail (partial)',
            message: String(pmsg).slice(0, 400),
            net: { ...(netInfo || {}), netMode: net.mode, netLanes: net.lanes },
            appVersion: APP_VERSION,
          });
        }
      } catch { /* telemetry कभी scan नहीं तोड़ती */ }
      /* ★ T91: सच्ची गिनती — merge हुए grid में जिन चुने slots का data
         बैठ गया (doneHours तो हर निपटे part के सारे घंटे गिनता था —
         “24 घंटे” लिखकर भी 18 घंटे ही फ़ाइल में जाते थे)। */
      const emptyNow = emptyScanHours(scanHours, gridRef.current);
      setEmptySlots(emptyNow);
      const filledCount = scanHours.length - emptyNow.length;
      /* ★ T103: खाली घंटे — warn दर्ज (SAP फ़ाइल में नहीं जाएँगे)। */
      if (emptyNow.length) {
        try {
          recordOcrIssue({
            level: 'warn', flow: 'erp', stage: 'खाली घंटे',
            message: `${emptyNow.length}/${scanHours.length} घंटे खाली रह गए — ये SAP फ़ाइल में नहीं जाएँगे`,
            detail: `खाली: ${emptyNow.map(h => hourLabel(h)).join(', ')}`,
            net: { ...(netInfo || {}), netMode: net.mode, netLanes: net.lanes },
            appVersion: APP_VERSION,
          });
        } catch { /* telemetry कभी scan नहीं तोड़ती */ }
      }
      /* ★ T91: auto-upload सिर्फ़ पूरी scan पर — खाली घंटों वाली फ़ाइल
         चुपचाप SAP पर नहीं जाएगी। */
      const scanAllOk = !failedParts.length && doneHours.length > 0 && emptyNow.length === 0;
      setToast({
        kind: (failedParts.length || emptyNow.length) ? 'error' : 'success',
        msg:
          `📷 OCR ${parts.length - failedParts.length}/${parts.length} भाग पूरे — ${filledCount}/${scanHours.length} घंटे भरे (${filled} readings: ✅ ${agg.ok} मैच, 🗳 ${agg.vote} vote, ⚠ ${agg.conflict} conflict, ~${agg.single} single)।`
          + (emptyNow.length ? ` ❌ ${emptyNow.length} घंटे खाली रह गए (${emptyNow.map(h => hourLabel(h)).join(', ')}) — ये SAP फ़ाइल में नहीं जाएँगे! नीचे 🔁 बटन से सिर्फ़ इन्हीं घंटों को दोबारा पढ़ें।` : '')
          + (failedParts.length ? ` ❌ नहीं पढ़े: ${failedParts.join('; ')} — सिर्फ़ वही घंटे चुनकर दोबारा scan करें।` : '')
          + (rescanned > 0 ? ` ${rescanned} घंटे दोबारा पढ़े गए।` : '')
          + ' नीचे grid जाँचकर ठीक करें।'
          + (scanAllOk && autoUploadAfterScan ? ' 🚀 Auto-Upload शुरू हो रहा है…' : ''),
      });
      /* ★ TIER83: OCR का रिजल्ट भी upload — सब भाग पढ़े, कुछ fail नहीं और
         toggle चालू है → grid state के settle होने दो (800ms) और auto-upload
         चला दो। Ref से latest handleAutoUpload उठाते हैं — setTimeout का
         closure कभी बासी grid state नहीं देखेगा। */
      if (scanAllOk && autoUploadAfterScan && !cancelledRef.current && !masterCtrl.signal.aborted) {
        setTimeout(() => {
          try { autoUploadRef.current && autoUploadRef.current({ fromScan: true }); } catch { /* non-fatal */ }
        }, 800);
      }
    } catch (err) {
      if (!cancelledRef.current) setToast({ kind: 'error', msg: `OCR Error: ${err.message}` });
      /* ★ T88: फटा हुआ scan भी log हो — prep/network गड़बड़ी का सबूत मिले */
      try {
        pushScanLog({
          flow: 'erp', at: new Date().toISOString(), date: dateIso, hours: scanHours,
          durationMs: Date.now() - scanT0, mode: raceOn ? 'race' : 'assign',
          appVersion: APP_VERSION, /* ★ T102: scan-log में version — अब हर log खुद बताएगा किस build पर scan हुई */
          budgetMs: net.scanDeadlineMs, cancelled: cancelledRef.current,
          net: { ...(netInfo || {}), netMode: net.mode, netLanes: net.lanes }, /* ★ T89/T93: नेट snapshot + लेन-योजना भी */
          aiJam, /* ★ T95: जाम-दिन की फटी scan भी सबूत छोड़े */
          ...(aiProbe ? { aiProbeMs: aiProbe.ms, aiProbeStatus: aiProbe.status } : {}),
          errors: [String(err?.message || err).slice(0, 200)],
        });
      } catch { /* non-fatal */ }
      /* ★ T103: पूरी scan फटी — ऐप में + ऑनलाइन (all-readers-fail वाली
         diagnosis erpOcr के अंदर से जा चुकी; यह prep-level exceptions) */
      try {
        recordOcrIssue({
          level: 'error', flow: 'erp', stage: 'scan (prep)',
          message: `ERP scan एरर: ${String(err?.message || err).slice(0, 400)}`,
          net: { ...(netInfo || {}), netMode: net.mode, netLanes: net.lanes },
          appVersion: APP_VERSION,
        });
      } catch { /* telemetry कभी scan नहीं तोड़ती */ }
    } finally {
      setOcrLoading(false);
      setOcrPhase('');
      setBgScan(null);
      setAiJamLive(false); /* ★ T95: अगली scan तक पुराना जाम-बैज न लटके */
      masterOcrCtrlRef.current = null;
    }
  };

  /* ★ TIER83: OCR रद्द करें — overlay का Cancel बटन। masterAbort पूरे
     scan की सारी AI calls रोक देता है; जो भाग पढ़े जा चुके हैं वो grid
     में सुरक्षित रहते हैं। */
  const cancelOcrScan = () => {
    cancelledRef.current = true;
    try { masterOcrCtrlRef.current?.abort(); } catch { /* already aborted */ }
    setOcrLoading(false);
    setOcrPhase('');
    setBgScan(null);
    setToast({ kind: 'info', msg: '⏹ OCR रद्द किया — जो भाग पढ़े जा चुके हैं वो grid में सुरक्षित हैं।' });
  };

  /* ★ T91: खाली slots की scan फिर से — वही फ़ोटो, सिर्फ़ वही घंटे।
     ऑपरेटर का चुनाव भी उन्हीं घंटों पर आ जाता है (दिखता भी साफ़)।
     फ़ोटो बची न हो (app restart आदि) तो ईमानदारी से बताओ। */
  const rescanEmptySlots = () => {
    if (!emptySlots.length) return;
    if (!lastPhotoRef.current) {
      setToast({ kind: 'error', msg: 'फ़ोटो अब उपलब्ध नहीं है — कृपया 📷 से फ़ोटो लेकर सिर्फ़ इन्हीं घंटों को चुनकर scan करें।' });
      return;
    }
    if (masterOcrCtrlRef.current || ocrLoading) {
      setToast({ kind: 'info', msg: '⏳ पिछली scan अभी चल रही है — पूरा होने पर दोबारा try करें।' });
      return;
    }
    setHours([...emptySlots].sort((a, b) => a - b));
    /* ★ T91: hours-override — इसी tick के closure में पुरानी selection
       पड़ी रहती है, इसलिए नई selection साथ ही पास करो। */
    handleCroppedPhoto(lastPhotoRef.current, [...emptySlots].sort((a, b) => a - b));
  };

  /* ★ T91: operator ने खाली घंटे grid में manually भर दिए / नयी scan
     ने भर दिए → banner अपने आप गायब। */
  useEffect(() => {
    if (!emptySlots.length) return;
    const still = emptySlots.filter(h => {
      const row = grid[h];
      return !(row && Object.keys(row).length);
    });
    if (still.length !== emptySlots.length) {
      if (still.length) setEmptySlots(still);
      else setEmptySlots([]);
    }
  }, [grid]);

  /* ★ T91: overlay failsafe — deadline+grace के बाद भी पहला
     भाग नहीं निपटा (धीमा नेटवर्क / server अटकन) तो overlay उतारो,
     भाग background में चलते रहेंगे। 09-Oct की scan 22 मिनट तक overlay
     दिखाती रही थी — ऑपरेटर बाकी चीज़ें देख भी नहीं सकता था।
     ★ T93: सीमा अब नेट-जागरूक — तेज़ नेट पर वही 180s+150s+30s,
     धीमे पर योजना के हिसाब से (300/420s + grace)। */
  useEffect(() => {
    if (!ocrLoading) return;
    const t = setTimeout(() => {
      setOcrLoading(false);
      setOcrPhase('');
      setToast({ kind: 'info', msg: '⏳ scan लंबी चल रही है — overlay हटा दिया, भाग background में पढ़े जा रहे हैं (नीचे नीली पट्टी)। जो grid में आ चुका है वो upload कर सकते हैं।' });
    }, netPlan(collectNetInfo()).scanDeadlineMs + ERP_SCAN_GRACE_MS + 30000);
    return () => clearTimeout(t);
  }, [ocrLoading]);

  /* ── grid cell edits ───────────────────────────────────── */
  const setCell = (h, key, value) => {
    setGrid(prev => {
      const row = { ...(prev[h] || {}) };
      const cell = row[key] || { v: '', s: 'manual' };
      row[key] = { ...cell, v: value, s: 'manual', estimated:false,temperatureEstimate:undefined,source:'manual' };
      return { ...prev, [h]: row };
    });
  };
  const toggleAlt = (h, key) => {
    setGrid(prev => {
      const row = { ...(prev[h] || {}) };
      const cell = row[key];
      if (!cell || cell.alt === undefined) return prev;
      row[key] = { ...cell, v: String(cell.alt), alt: String(cell.v), s: 'manual' };
      return { ...prev, [h]: row };
    });
  };
  const clearHour = (h) => {
    setGrid(prev => { const n = { ...prev }; delete n[h]; return n; });
  };
  const openManualGrid = () => {
    setGrid(prev => {
      const n = { ...prev };
      for (const h of hours) if (!n[h]) n[h] = {};
      return n;
    });
    setToast({ kind: 'success', msg: '✍️ खाली grid तैयार — values सीधे टाइप करें।' });
  };

  /* ── build + share the SAP file ─────────────────────────── */
  const valuesGrid = useMemo(() => gridToValues(grid), [grid]);
  const missingReadings = useMemo(() => collectErpMissingReadings(grid, hours), [grid, hours]);
  const selectMissingCell = (hour, key) => {
    const input = document.getElementById(`erp-reading-${hour}-${key}`);
    if (!input) return;
    // Keep the target to the right of the sticky equipment-name column on
    // narrow phones; centering it can hide the input behind that column.
    input.scrollIntoView({block:'center', inline:'end', behavior:'smooth'});
    input.focus({preventScroll:true});
  };

  const stats = useMemo(() => {
    let ok = 0, vote = 0, conflict = 0, single = 0, warn = 0, manual = 0, constv = 0, temp = 0, fixv = 0, numericZeroReview = 0;
    let zeroWords = 0; /* ★ TIER69: करंट cells में अभी भी पड़े B/D, S/D, TRIP जैसे words */
    for (const hour of [...new Set(hours)]) { const row=grid[hour]||{};
      for (const point of ERP_POINTS) {
        if (point.dayStart || point.active === false || point.required === false) continue;
        const pk = point.key, cell = row[pk];
        if (cell?.s === 'numeric-zero-review') numericZeroReview++;
        if (erpReadingValue(cell) === '') continue;
        if (ERP_CURRENT_POINT_KEYS.has(pk) && isErpZeroWord(cell.v)) zeroWords++;
        if (cell.s === 'ok') ok++;
        else if (cell.s === 'vote') vote++;
        else if (cell.s === 'conflict') conflict++;
        else if (cell.s === 'single') single++;
        else if (cell.s === 'warn') warn++;
        else if (cell.s === 'temp') temp++;
        else if (cell.s === 'fix') fixv++;
        else if (cell.s === 'const') constv++;
        else manual++;
      }
    }
    const expected = missingReadings.expected;
    return { ok, vote, conflict, single, warn, temp, manual, fix: fixv, numericZeroReview, const: constv + missingReadings.autoConstants, filled:missingReadings.filled, expected, missing:missingReadings.total, zeroWords };
  }, [grid, hours, missingReadings]);

  /* ★ TIER55: blocking guard before ANY SAP file is built — a wrong
     date cannot ride silently into the file (owner fix, re-applied
     after the TIER54 build was lost to a sandbox reset). */
  /* ★ T90 — तारीख़-गेट (confirmDateOrAbort की जगह): Promise-आधारित modal।
     09-Oct की घटना: शीट 30-09-2026, चुनाव 30-03-2026 — दो native confirm
     (scan-वाला modal + build-वाला window.confirm) भी OK-दबाने से निकल गए
     और SAP फ़ाइल गलत महीने से बन गई। अब:
     (1) महीने का नाम अंकों की जगह शब्दों में — 9↔3 भ्रम तुरंत पकड़ में;
     (2) 31+ दिन पुरानी/आगे की तारीख़ पर लाल चेतावनी;
     (3) "शीट की तारीख़ पर ठीक करें" — एक tap में date बदलकर build जारी;
     (4) रद्द — कुछ भी नहीं बनता, ऑपरेटर खुद बदलता है। */
  const ensureDateOk = () => new Promise((resolve) => {
    try{assertErpCurrentLimit(gridRef.current,ERP_POINTS,hours)}catch(e){setToast({kind:'error',msg:e.message});resolve(false);return;}
    const sel = dateRef.current;
    const sheetMismatch = (sheetDateMismatch && sheetDateMismatch.sheet && sheetDateMismatch.sheet !== sel)
      ? sheetDateMismatch.sheet : null;
    const selBad = isDateImplausible(sel);
    if (!sheetMismatch && !selBad) { resolve(true); return; }
    setDateGate({ resolve, sheet: sheetMismatch, sel, selBad });
  });

  /* गेट का फ़ैसला लागू करो — fix = शीट की तारीख़ पर तुरंत बदलो */
  const settleDateGate = (decision) => {
    const g = dateGate;
    if (!g) return;
    setDateGate(null);
    if (decision === 'fix' && g.sheet) {
      /* dateRef तुरंत sync (await के बाद का dateForFile ताज़ा रहे) */
      dateRef.current = g.sheet;
      /* ★ T91: date बदलने पर date-effect नयी तारीख़ का saved-set load
         करके fresh-scanned grid को मिटा सकता था (T73 मोडल में यह guard
         था, इस T90 गेट में छूट गया था) — अब यहाँ भी scan बचा रहेगा। */
      keepScanRef.current = true;
      setDateIso(g.sheet);
      setOcrStats(s => (s && typeof s === 'object') ? { ...s, scanDate: g.sheet } : s);
      try {
        const raw = localStorage.getItem('erp_last_scan_snap');
        if (raw) { const snap = JSON.parse(raw); snap.date = g.sheet; localStorage.setItem('erp_last_scan_snap', JSON.stringify(snap)); }
      } catch { /* non-fatal */ }
      setSheetDateMismatch(null);
      setDateModalDone(true);
      setToast({ kind: 'success', msg: `✓ तारीख़ शीट के मुताबिक ${isoToNice(g.sheet)} कर दी — फ़ाइल इसी से बन रही है।` });
      g.resolve(true);
    } else if (decision === 'keep') {
      setDateModalDone(true);
      g.resolve(true);
    } else {
      g.resolve(false);
    }
  };

  /* ★ TIER64: आख़िरी दहाईस — SAP text बनने से ठीक पहले पूरे grid की
     deterministic health-check। 19/25-Sep की दोनों गड़बड़ियाँ (कुंडली
     की जगह 33kV voltage चली जाना, बैटरी में pack-total 120) चुपचाप
     फ़ाइल में नहीं निकलने पाएँगी — confirm modal रोकेगा। ठीक करने
     का फ़ैसला ऑपरेटर के हाथ में (owner directive बरक़रार)। */
  const gridHealthGate = (gridIn) => {
    const g = {};
    let dcvFix = 0, v33wind = 0, rangeFlag = 0;
    const issues = [];
    for (const hourK of Object.keys(gridIn || {})) {
      const src = gridIn[hourK] || {};
      const row = { ...src };
      g[hourK] = row;
      /* (a) बैटरी pack-total — पुराने grid / दोबारा scan बच गए हों तो */
      for (const pk of ['P58', 'P59']) {
        const cell = row[pk];
        if (cell && cell.v !== '' && cell.v !== null && cell.v !== undefined) {
          const fixed = repairDcvPackValue(cell.v);
          if (String(fixed) !== String(cell.v)) {
            row[pk] = { ...cell, v: String(fixed), s: 'fix', alt: String(cell.v) };
            dcvFix++;
          }
        }
      }
      /* (b) कुंडली में 33kV voltage (31-36) का signature — तेल असली temp हो */
      const pairs = [['P24', 'P25'], ['P26', 'P27']];
      for (const [oilK, windK] of pairs) {
        const oc = row[oilK], wc = row[windK];
        const ov = oc ? Number(oc.v) : NaN, wv = wc ? Number(wc.v) : NaN;
        if (Number.isFinite(ov) && Number.isFinite(wv) && ov >= 35 && wv >= 30 && wv <= 36) {
          v33wind++;
          if (wc && wc.s !== 'conflict') row[windK] = { ...wc, s: 'temp' };
          if (oc && oc.s !== 'conflict') row[oilK] = { ...oc, s: 'temp' };
          if (issues.length < 6) issues.push(`${hourLabel(Number(hourK))} कुंडली=${wv} (33kV voltage जैसी) — असली तापमान नहीं`);
        }
      }
      /* (c) range से बाहर values */
      for (const [pk, cell] of Object.entries(row)) {
        if (!cell || cell.v === '' || cell.v === null || cell.v === undefined) continue;
        if (cell.s === 'const' || cell.s === 'conflict') continue;
        const def = ERP_POINT_BY_KEY[pk];
        if (def && !erpValueInRange(def.kind, cell.v)) {
          rangeFlag++;
          if (issues.length < 6) issues.push(`${hourLabel(Number(hourK))} ${def.desc}: ${cell.v} (range बाहर)`);
        }
      }
      /* (d) ★ TIER81: भौतिक-संभावना — 132kV सब 0 पर 33kV load */
    }
    const impossible = physicallyImpossibleHoursP(g);
    const impossibleCount = impossible.length;
    if (impossibleCount && issues.length < 6) {
      issues.push(`${impossible.map(h => hourLabel(h)).join(', ')} पर 132kV सब 0 पर 33kV load`);
    }
    return { grid: g, dcvFix, v33wind, rangeFlag, impossibleHours: impossible, impossibleCount, issues };
  };

  /* ★ TIER77: incompleteHours → visible warning (was computed but never shown) */
  const incompleteMsg = (built) => {
    const inc = (built && built.incompleteHours) || [];
    if (!inc.length) return '';
    return `⚠ ${inc.length} समय-slot अधूरे हैं (हर घंटे ${inc[0].expected} readings चाहिए):\n` +
      inc.slice(0, 8).map(x => `• ${x.time}: ${x.rows}/${x.expected}${x.rows === 0 ? ' (यह घंटा पढ़ा ही नहीं गया)' : ''}`).join('\n') +
      (inc.length > 8 ? '\n… वगैरह' : '');
  };
  const confirmIncomplete = (built) => {
    const m = incompleteMsg(built);
    if (!m) return true;
    return window.confirm(`${m}\n\nखाली cells grid में भर लेना बेहतर है।\nफिर भी अभी आगे बढ़ें?`);
  };
  const [legacyReview, setLegacyReview] = useState([]);
  const pickUploadHours = () => {
    const state = getErpUploadState(dateIso);
    const uncertain = hours.filter(h => state.legacy.includes(h));
    if (uncertain.length) {
      setLegacyReview(uncertain);
      setToast({kind:'info',msg:'पुराने अपलोड की SAP पुष्टि उपलब्ध नहीं है। नीचे घंटे जाँचें।'});
      return [];
    }
    const fresh = hours.filter(h => !state.confirmed.includes(h));
    if (!fresh.length) setToast({kind:'info',msg:'चुने हुए घंटे SAP से पुष्ट हैं; दोबारा नहीं भेजे गए।'});
    return fresh;
  };

  const handleBuild = async () => {
   try {
    if (!dateIso) {
      setToast({ kind: 'error', msg: '⚠ पहले Log Date चुनें — बिना तारीख़ फ़ाइल नहीं बनेगी।' });
      return;
    }
    if (!stats.filled) {
      setToast({ kind: 'error', msg: 'कोई reading भरी नहीं है — फोटो OCR करें या grid में values टाइप करें।' });
      return;
    }
    if (!(await ensureDateOk())) return;
    /* ★ T90: गेट "ठीक करें" चुने तो date बदल चुकी होती है — ref से ताज़ा पढ़ो */
    const dateForFile = dateRef.current;
    /* ★ TIER64: सारी संदिग्ध cells की गिनती + बैटरी pack-total का auto-fix,
       फ़ाइल बनने से पहले आख़िरी दहाईस (गेट + मंज़ूरी) */
    const health = gridHealthGate(enforceCloneRules(grid).grid);
    if (health.dcvFix > 0 || health.v33wind > 0 || health.rangeFlag > 0 || health.impossibleCount > 0) {
      const lines = [
        health.v33wind ? `• 🌡 ${health.v33wind} कुंडली cell में 33kV voltage (30-36) पकड़ ली गई — वो तापमान नहीं है!` : '',
        health.rangeFlag ? `• ${health.rangeFlag} value expected range से बाहर हैं` : '',
        health.dcvFix ? `• 🔋 ${health.dcvFix} बैटरी cell में pack-total मिली — अपने आप आधी (÷2) कर दी गई` : '',
        health.impossibleCount ? `• ⚡ ${health.impossibleCount} घंटे (${health.impossibleHours.map(h => hourLabel(h)).join(', ')}) में 132kV सब 0 है पर 33kV feeders पर load है — शारीरिक रूप से संभव नहीं!` : '',
      ].filter(Boolean).join('\n');
      const ok = window.confirm(
        `⚠️ फ़ाइल बनने से पहले जाँच में ${health.v33wind + health.rangeFlag + health.dcvFix + health.impossibleCount} जगह समस्या मिली:\n${lines}\n${health.issues.length ? '\nजैसे: ' + health.issues.slice(0, 3).join(' · ') : ''}\n\nबेहतर होगा grid में 🌡/⚠️ cells ठीक कर लें।\nफिर भी अभी SAP text बनाएँ?`
      );
      setGrid(health.grid);
      if (!ok) return;
    }
    /* ★ TIER69: करंट (R/Y/B) cells के B/D, S/D, TRIP words → 0 */
    const sz = sanitizeGridZeroWords(health.grid);
    if (sz.conversions.length) setGrid(sz.grid);
    const built = buildErpText(dateForFile, withErpConstants(gridToValues(sz.grid)), { hours, sapLegacy:true, provenance:sz.grid });
    if (built.rowCount && !confirmIncomplete(built)) return;
    if (!built.rowCount) {
      setToast({ kind: 'error', msg: 'चुने हुए घंटों में कोई value नहीं मिली।' });
      return;
    }
    const filename = erpFilename(dateForFile, hours);
    setPreview({
      filename, ...built,
      firstLines: built.text.split(/\r?\n/).slice(0, 4),
    });
    setUploadReport(makeUploadReport('preview', filename, built, { ok: null }));
   }catch(e){setToast({kind:'error',msg:e.message});}
  };

  /* ★ ONE-TAP PUSH (owner request 19-Sep-2026, "AppSavy की तरह — सब कुछ
     एक ही बार में push"): builds the SAP .txt for every filled slot,
     saves the day's set, and fires the share sheet with the file —
     no preview-stop in between. SAP खुद UPPTCL के internal network में
     है (message server 10.x), इसलिए phone से server-direct push तब तक
     नहीं हो सकता जब तक UPPTCL IT WebGUI/API endpoint न दे — तब तक
     one-tap = file तैयार + share (WhatsApp → PC → SAP upload)। */
  const handlePush = async () => {
    if (!dateIso) {
      setToast({ kind: 'error', msg: '⚠ पहले Log Date चुनें — बिना तारीख़ फ़ाइल नहीं बनेगी।' });
      return;
    }
    if (!stats.filled || busy || ocrLoading) {
      if (!stats.filled) setToast({ kind: 'error', msg: 'कोई reading भरी नहीं है — पहले OCR करें या values टाइप करें।' });
      return;
    }
    if (!(await ensureDateOk())) return;
    const dateForFile = dateRef.current;
    setBusy(true);
    try {
      const health = gridHealthGate(enforceCloneRules(grid).grid);
      if (health.dcvFix > 0 || health.v33wind > 0 || health.rangeFlag > 0 || health.impossibleCount > 0) {
        const ok = window.confirm(
          `⚠️ Push से पहले जाँच में ${health.v33wind + health.rangeFlag + health.dcvFix + health.impossibleCount} जगह समस्या मिली:\n` +
          (health.v33wind ? `• 🌡 ${health.v33wind} कुंडली cell में 33kV voltage पकड़ ली गई\n` : '') +
          (health.rangeFlag ? `• ${health.rangeFlag} value range से बाहर\n` : '') +
          (health.dcvFix ? `• 🔋 ${health.dcvFix} बैटरी cell ठीक की गईं (÷2)\n` : '') +
          (health.impossibleCount ? `• ⚡ ${health.impossibleCount} घंटे (${health.impossibleHours.map(h => hourLabel(h)).join(', ')}) में 132kV सब 0 पर 33kV load — संभव नहीं!\n` : '') +
          `\nफिर भी अभी push करें?`
        );
        setGrid(health.grid);
        if (!ok) return;
      }
      /* ★ TIER69: करंट (R/Y/B) cells के B/D, S/D, TRIP words → 0 */
      const sz = sanitizeGridZeroWords(health.grid);
      if (sz.conversions.length) setGrid(sz.grid);
      const hrs = pickUploadHours();
      if (!hrs.length) { setToast({ kind: 'info', msg: 'रोका — सारे घंटे पहले ही भेजे जा चुके हैं।' }); return; }
      const built = buildErpText(dateForFile, withErpConstants(gridToValues(sz.grid)), { hours: hrs, sapLegacy:true, provenance:sz.grid });
      if (!confirmIncomplete(built)) return;
      const filename = erpFilename(dateForFile, hrs);
      await saveErpSet({ date: dateForFile, hours: hrs, grid: sz.grid, filename, rowCount: built.rowCount });
      const r = await deliverErpText(filename, built.text);

      setUploadReport(makeUploadReport('push', filename, built, { ok: r.ok, message: r.ok ? 'फ़ाइल share/download हो गई' : (r.error || 'push नहीं हो सका') }));
      setToast({
        kind: r.ok ? 'success' : 'error',
        msg: r.ok
          ? `🚀 ${filename} push-ready (${built.rowCount} readings, ${built.hourCount} समय-स्लॉट)! अब SAP में upload करें — guide नीचे।`
          : `Push नहीं हो सका: ${r.error}`,
      });
      if (r.ok) refreshHistory();
    } catch (e) {
      setToast({ kind: 'error', msg: `Push Error: ${e.message}` });
    } finally {
      setBusy(false);
    }
  };

  // Export is a file operation only. It must never mark hours as uploaded.
  const handleExportText = async () => {
    if(!dateIso||busy||ocrLoading||gridOcrBusy||!stats.filled)return;
    if(!(await ensureDateOk()))return;
    setBusy(true);
    try {
      const clean=sanitizeGridZeroWords(enforceCloneRules(grid).grid).grid;
      const built=buildErpText(dateRef.current,withErpConstants(gridToValues(clean)),{hours,sapLegacy:true,provenance:clean});
      if(!confirmIncomplete(built))return;
      const result=await deliverErpText(erpFilename(dateRef.current,hours),built.text);
      if(result.ok)await saveErpSet({date:dateRef.current,hours,grid:clean,filename:erpFilename(dateRef.current,hours),rowCount:built.rowCount});
      setToast({kind:result.ok?'success':'error',msg:result.ok?'.txt (TAB Delimited) तैयार है।':result.error||'फ़ाइल नहीं बन सकी।'});
    }catch(e){setToast({kind:'error',msg:e.message})}finally{setBusy(false)}
  };

  /* ── ★ TIER60: WebGUI openers + net-test ── */
  /* ── ★ TIER61: one-tap auto-upload state ─────────────── */
  const [autoLog, setAutoLog] = useState([]);       // [{t, label, stage, info}]
  const [autoRunning, setAutoRunning] = useState(false);

  /* ★ TIER72: wall-clock watchdog — background में Android WebView
     के timers freeze हो जाते हैं, promise कभी resolve नहीं होता और
     "upload चल रहा है" घंटों (12+ घंटे देखा गया) लटका रहता है।
     15 मिनट की मोटी सीमा पार होते ही रोको + साफ़ बताओ। */
  const autoStartRef = useRef(0);
  useEffect(() => {
    if (!autoRunning) return;
    const iv = setInterval(() => {
      if (Date.now() - autoStartRef.current > 15 * 60 * 1000) {
        cancelWebguiAutoUpload('⏱ 15 मिनट से ज़्यादा लग गया — auto-upload रोक दिया गया। browser में screen जाँच लें (शायद पीछे से पूरा हो गया हो), ज़रूरत हो तो दोबारा try करें।');
        setAutoRunning(false);
      }
    }, 20000);
    return () => clearInterval(iv);
  }, [autoRunning]);

  /* ★ TIER63: heartbeats same stage पर बार-बार नई line नहीं —
     उसी line का time/detail refresh (log साफ़ रहता है, पर
     हर 3.6s की ताज़ा जानकारी मिलती रहती है) */
  const pushAutoLog = useCallback((label, stage, info) => {
    const t = new Date().toLocaleTimeString('en-IN', { hour12: false });
    setAutoLog((l) => {
      const last = l[l.length - 1];
      if (info?.hb && last && last.stage === (stage || '') && last.label === label) {
        const next = l.slice();
        next[next.length - 1] = { ...last, t, info };
        return next;
      }
      return [...l.slice(-39), { t, label, stage: stage || '', info }];
    });
  }, []);

  /* ★ TIER63: driver की diagnostics line — कहाँ अटके, वही बताती है */
  const autoLogDetail = (info) => {
    if (!info) return '';
    const bits = [];
    if (info.path) bits.push(`file: ${info.path}`);
    if (info.msg) bits.push(`SAP: ${info.msg}`);
    if (typeof info.fi === 'boolean') bits.push(`file-input ${info.fi ? '\u2713' : '\u2717'}`);
    if (typeof info.eb === 'boolean') bits.push(`Execute ${info.eb ? '\u2713' : '\u2717'}`);
    if (typeof info.inj === 'boolean') bits.push(`inject ${info.inj ? '\u2713' : '\u2717'}`);
    if (typeof info.fm === 'boolean' && !info.fm) bits.push('format नहीं मिला');
    if (info.hint) bits.push(info.hint);
    if (info.error) bits.push(String(info.error).slice(0, 120));
    return bits.join(' \u00b7 ').slice(0, 240);
  };

  /* ★ TIER63: पूरा step-by-step report copy — दिक्कत हो तो यही text
     (WhatsApp से) भेजने पर exact failure-point पता चल जाता है */
  const copyAutoLog = async () => {
    if (!autoLog.length) return;
    const text = autoLog.map(l =>
      `[${l.t}] ${l.label}` + (autoLogDetail(l.info) ? `\n    ${autoLogDetail(l.info)}` : '')
    ).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setToast({ kind: 'success', msg: '📋 Auto-Upload report copy हो गई — WhatsApp आदि में paste कर सकते हैं।' });
    } catch {
      try {
        const { Share } = await import('@capacitor/share');
        await Share.share({ title: 'SAP Auto-Upload report', text });
      } catch {
        setToast({ kind: 'error', msg: 'report copy नहीं हो सकी।' });
      }
    }
  };

  /* ── ★ TIER69: Upload Report — upload के बाद का पूरा हिसाब ── */
  const [uploadReport, setUploadReport] = useState(null);
  const [latestSap,setLatestSap]=useState(null);
  useEffect(()=>{const update=e=>setLatestSap(e.detail);window.addEventListener('kauriram-sap-latest',update);return()=>window.removeEventListener('kauriram-sap-latest',update)},[]);

  const makeUploadReport = (kind, filename, built, extra = {}) => ({
    at: new Date().toISOString(),
    kind,
    filename,
    dateIso,
    hours: hours.slice().sort((a, b) => a - b),
    rowCount: built.rowCount,
    hourCount: built.hourCount,
    perHour: built.perHour || {},
    conversions: built.conversions || [],
    wordWarn: built.wordWarn || [],
    tempFixes: built.tempFixes || [],
    ...extra,
  });

  const UPLOAD_REPORT_KIND = {
    preview: '📄 Preview (अभी upload नहीं हुआ)',
    push: '📤 Push to ERP (share/PC)',
    auto: '⚡ Auto-Upload (WebGUI)',
    webgui: '🚀 Manual (फ़ाइल + browser)',
    share: '📤 Share',
    reshare: '🔁 दोबारा Share',
  };

  const uploadReportText = (r) => [
    `📤 ERP Upload Report — ${r.filename}`,
    `मार्ग: ${UPLOAD_REPORT_KIND[r.kind] || r.kind}`,
    `तारीख़: ${isoToDdmmyyyy(r.dateIso)} · समय: ${r.hours.length ? hourLabel(r.hours[0]) + '–' + hourLabel(r.hours[r.hours.length - 1]) : '-'}`,
    `Readings: ${r.rowCount} · समय-slot: ${r.hourCount}`,
    r.ok === null ? 'स्थिति: preview' : r.ok ? `स्थिति: ✅ ${r.message || 'ठीक'}` : `स्थिति: ❌ ${r.message || 'नाकाम'}`,
    ...Object.entries(r.perHour).map(([hKey, n]) => `${hourLabel(Number(hKey))} → ${n} readings`),
    ...(r.conversions.length ? [`Word→0 (${r.conversions.length}):`] : []),
    ...r.conversions.map(c => `  ${hourLabel(c.hour)} · ${c.label}: '${c.word}' → 0`),
    ...(r.wordWarn.length ? [`⚠ अंक नहीं मिले (${r.wordWarn.length}) — जाँचें:`] : []),
    ...r.wordWarn.map(w => `  ${hourLabel(w.hour)} · ${w.label}: '${w.val}'`),
    ...((r.tempFixes || []).length ? [`🌡 तापमान सुधार (${r.tempFixes.length}):`] : []),
    ...((r.tempFixes || []).map(f => `  ${hourLabel(f.hour)} · ${f.tf}: ${f.from} → ${f.to} (${f.why})`)),
    `बने: ${new Date(r.at).toLocaleString('en-IN', { hour12: false })}`,
  ].join('\n');

  const copyUploadReport = async () => {
    if (!uploadReport) return;
    try {
      await navigator.clipboard.writeText(uploadReportText(uploadReport));
      setToast({ kind: 'success', msg: '📋 Upload report copy हो गई — WhatsApp आदि में paste कर सकते हैं।' });
    } catch {
      setToast({ kind: 'error', msg: 'report copy नहीं हो सकी।' });
    }
  };

  /* ⚡ ONE-TAP AUTO-UPLOAD — app खुद login भरती है, .txt खुद
     WebGUI के file-picker में inject होती है, Text(TAB) radio +
     Execute (F8) खुद दबते हैं; operator सिर्फ़ देखता है।
     कोई step अटके तो वही browser में अपने हाथ से कर दे — file
     Documents/KauriramSAP में पहले से रखी मिलेगी। */
  const handleAutoUpload = async (opts = {}) => {
    setLatestSap(null);
    if (!dateIso) {
      setToast({ kind: 'error', msg: '⚠ पहले Log Date चुनें — बिना तारीख़ फ़ाइल नहीं बनेगी।' });
      return;
    }
    /* ★ TIER83: fromScan (OCR के बाद खुद चला) — इसमें filled की जाँच
       gridRef से (state settle होने का इंतज़ार नहीं)। */
    const filledNow = opts.fromScan
      ? Object.values(gridRef.current || {}).some(row => Object.values(row || {}).some(c => c && c.v !== '' && c.v !== null && c.v !== undefined))
      : stats.filled;
    if (!filledNow || busy || ocrLoading) {
      if (!filledNow) setToast({ kind: 'error', msg: 'कोई reading भरी नहीं है — पहले 📷 OCR करें या values टाइप करें।' });
      return;
    }
    if (!(await ensureDateOk())) return;
    const dateForFile = dateRef.current;
    if (!sapLogin.user || !sapLogin.pass) {
      setToast({ kind: 'error', msg: '⚠ नीचे “SAP PC login details” में User + Password भरा हुआ नहीं है — auto login नहीं हो पाएगा।' });
      return;
    }
    setBusy(true);
    setAutoRunning(true);
    autoStartRef.current = Date.now();
    setAutoLog([]);
    pushAutoLog('⚡ auto-upload शुरू…', 'START');
    try {
      /* ★ TIER69: करंट (R/Y/B) cells के B/D, S/D, TRIP words → 0 */
      const cloned = enforceCloneRules(grid).grid;
      const sz = sanitizeGridZeroWords(cloned);
      if (sz.conversions.length) {
        setGrid(sz.grid);
        pushAutoLog(`🔤 ${sz.conversions.length} करंट cell में word (B/D, S/D, TRIP…) मिला → 0 करके गया`, 'FILE');
      }
      const hrs = pickUploadHours();
      if (!hrs.length) { setToast({ kind: 'info', msg: 'रोका — सारे घंटे पहले ही भेजे जा चुके हैं।' }); return; }
      const built = buildErpText(dateForFile, withErpConstants(gridToValues(sz.grid)), { hours: hrs, sapLegacy:true, provenance:sz.grid });
      if (!confirmIncomplete(built)) return;
      const filename = erpFilename(dateForFile, hrs);
      pushAutoLog(`📄 ${filename} — ${built.rowCount} readings · ${built.hourCount} समय-slot`, 'FILE');
      if (built.wordWarn.length) {
        pushAutoLog(`⚠ ${built.wordWarn.length} cell में अंक नहीं है — SAP की वह line अटक सकती है`, 'FILE');
        const okgo = window.confirm(
          `⚠ फ़ाइल में ${built.wordWarn.length} जगह अंक की जगह कोई और लिखावट है:\n` +
          built.wordWarn.slice(0, 6).map(w => `• ${hourLabel(w.hour)} ${w.label}: '${w.val}'`).join('\n') +
          (built.wordWarn.length > 6 ? `\n… वगैरह` : '') +
          `\n\nSAP upload में ये lines अटक सकती हैं — पहले grid में ठीक करना बेहतर है।\nफिर भी अभी Auto-Upload करें?`
        );
        if (!okgo) { setUploadReport(makeUploadReport('auto', filename, built, { ok: false, message: 'रोक दिया — पहले अंक नहीं वाले cells ठीक करें' })); return; }
      }
      await saveErpSet({ date: dateForFile, hours: hrs, grid: sz.grid, filename, rowCount: built.rowCount });
      /* .txt Documents में भी — manual fallback + picker में दिखे */
      try {
        const saved = await saveErpTxtForWebgui(filename, built.text);
        if (saved.ok) setWebguiFile({ filename, pickPath: saved.pickPath || '', method: saved.method });
      } catch { /* non-fatal */ }
      const r = await startWebguiAutoUpload({
        filename, text: built.text,
        user: sapLogin.user, pass: sapLogin.pass,
        client: webguiPrefs.client || '300', tcode: webguiPrefs.tcode || '',
        sessionReset: true,
        onProgress: (label, info) => pushAutoLog(label, info?.stage, info),
      });
      if (r.ok) {
        try { recordErpSapReceipt(dateForFile, hrs, {...r,filename}); }
        catch { pushAutoLog('SAP सफल है, लेकिन फोन पर receipt नहीं सहेजी गई। दोबारा भेजने से पहले SAP देखें।','RECEIPT'); }
      }
      setToast({
        kind: r.ok ? 'success' : (r.cancelled ? 'info' : 'error'),
        msg: r.ok ? `✅ ${r.message} (${built.rowCount} readings — ${filename})` : r.message,
      });
      pushAutoLog(r.ok ? `✅ ${r.message}` : `⚠ ${r.message}`, r.ok ? 'RESULT' : 'END');
      setUploadReport(makeUploadReport('auto', filename, built, {
        ok: r.ok, cancelled: !!r.cancelled,
        message: r.cancelled ? `${r.message} (आधे में रुकी — बचा हुआ काम browser में अपने हाथ से कर लें)` : r.message,
      }));
      refreshHistory();
    } catch (e) {
      setToast({ kind: 'error', msg: `Auto-Upload Error: ${e.message}` });
      pushAutoLog(`⚠ error: ${e.message}`, 'END');
    } finally {
      setBusy(false);
      setAutoRunning(false);
    }
  };

  const openSapWebgui = async (mode) => {
    /* ★ T100: नया व्यवहार — बटन दबाते ही browser दिखता है (isPresentAfterPageLoad
       false); SAP page background में load होती है। पुराना bug: plugin का लटका
       promise + unbounded close()/open() → दोनों बटन डेड। अब हर रास्ता bounded। */
    setToast({ kind: 'info', msg: '🌐 ब्राउज़र खोल रहा है… (SAP page भारी है — खुलने में थोड़ी देर लग सकती है)' });
    try {
      const r = await openWebgui({
        browser: mode,
        tcode: webguiPrefs.tcode,
        client: webguiPrefs.client,
        /* ★ T85/T100: dialog खुला + page लोड हुई — अब बताएगा कि login शुरू करें */
        onPageLoad: () => setToast({ kind: 'success', msg: '✅ SAP page आ गई — अब login करें (User 4126_KARM, Client 300)।' }),
        onPageError: () => setToast({ kind: 'error', msg: '⚠ SAP page load नहीं हुई (network/cert) — 📶 जाँचें या 🔗 लिंक कॉपी करके Chrome में खोलें।' }),
      });
      if (r.ok && r.method === 'inapp') {
        setToast({ kind: 'success', msg: '🌐 ब्राउज़र खुल गया — SAP page आने तक white screen दिख सकती है (10–60s), रुकें।' });
      } else if (r.ok && r.method === 'external' && r.fallbackReason) {
        setToast({ kind: 'error', msg: `🧭 app-browser इस बार नहीं खुला (${r.fallbackReason}) — Chrome में खोल दिया। वहीं login + upload कर लें।` });
      } else if (r.ok) {
        setToast({ kind: 'success', msg: '🧭 Chrome में खोल दिया — वहीं login करें (User 4126_KARM)।' });
      } else {
        setToast({ kind: 'error', msg: `WebGUI नहीं खुला: ${r.error || 'अनजान कारण'} — 🔗 लिंक कॉपी करके Chrome में paste करें।` });
      }
    } catch (e) {
      setToast({ kind: 'error', msg: `WebGUI Error: ${e.message} — 🔗 लिंक कॉपी करके Chrome में paste करें।` });
    }
  };

  /* ★ T100: 100% fail-proof आख़िरी रास्ता — SAP WebGUI का लिंक clipboard
     में। Browser/plugin/intent सब मरे हों तब भी यह चलेगा। */
  const copyWebguiLink = async () => {
    const url = buildWebguiUrl({ client: webguiPrefs.client });
    let ok = false;
    try {
      if (globalThis.navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        ok = true;
      }
    } catch { /* पुराने WebView — नीचे execCommand fallback */ }
    if (!ok) {
      try {
        const ta = document.createElement('textarea');
        ta.value = url;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch { /* no-op */ }
    }
    setToast(ok
      ? { kind: 'success', msg: '🔗 SAP लिंक copy हो गया — Chrome खोलकर address-bar में paste करें। Certificate warning आए तो Advanced → Proceed दबाएँ।' }
      : { kind: 'error', msg: `Copy नहीं हुआ — यह लिंक नोट करें: ${url}` });
  };

  /* ★ TIER83: auto-upload-after-scan हमेशा latest closure उठाए — हर
     render पर ref ताज़ा (setTimeout का बासी grid कभी न देखे)। */
  useEffect(() => { autoUploadRef.current = handleAutoUpload; });

  const runNetTest = async () => {
    setNetProbing(true);
    try {
      setNetStatus(await probeWebguiReachable(8000));
    } catch (e) {
      setNetStatus({ ok: false, reason: String(e?.message || e) });
    } finally {
      setNetProbing(false);
    }
  };

  /* ONE-TAP (PC-free): फ़ाइल बनाओ → public Documents/KauriramSAP में
     रखो (WebGUI के file-picker तक पहुँच) → WebGUI खोलो।
     operator सिर्फ login + file-select + execute करता है। */
  const handlePushToWebgui = async () => {
    if (!dateIso) {
      setToast({ kind: 'error', msg: '⚠ पहले Log Date चुनें — बिना तारीख़ फ़ाइल नहीं बनेगी।' });
      return;
    }
    if (!stats.filled || busy || ocrLoading) {
      if (!stats.filled) setToast({ kind: 'error', msg: 'कोई reading भरी नहीं है — पहले 📷 OCR करें या values टाइप करें।' });
      return;
    }
    if (!(await ensureDateOk())) return;
    const dateForFile = dateRef.current;
    setBusy(true);
    try {
      /* ★ TIER69: करंट (R/Y/B) cells के B/D, S/D, TRIP words → 0 */
      const sz = sanitizeGridZeroWords(enforceCloneRules(grid).grid);
      if (sz.conversions.length) setGrid(sz.grid);
      const hrs = pickUploadHours();
      if (!hrs.length) { setToast({ kind: 'info', msg: 'रोका — सारे घंटे पहले ही भेजे जा चुके हैं।' }); return; }
      const built = buildErpText(dateForFile, withErpConstants(gridToValues(sz.grid)), { hours: hrs, sapLegacy:true, provenance:sz.grid });
      if (!confirmIncomplete(built)) return;
      const filename = erpFilename(dateForFile, hrs);
      await saveErpSet({ date: dateForFile, hours: hrs, grid: sz.grid, filename, rowCount: built.rowCount });

      const saved = await saveErpTxtForWebgui(filename, built.text);
      if (!saved.ok) throw new Error(saved.error || 'फ़ाइल save नहीं हुई');

      setWebguiFile({ filename, pickPath: saved.pickPath || '', method: saved.method });
      const o = await openWebgui({ browser: 'inapp', tcode: webguiPrefs.tcode, client: webguiPrefs.client });
      setUploadReport(makeUploadReport('webgui', filename, built, {ok:o.ok === false ? false : null,message:'TXT तैयार है; SAP अपलोड की पुष्टि अभी नहीं हुई है।'}));
      setToast({
        kind: 'success',
        msg: `🚀 ${filename} (${built.rowCount} readings) ${saved.method === 'documents' ? `Documents/${SAP_WEBGUI_FOLDER} में रखी गई` : 'share-sheet से दी गई'}${o.ok ? ' + WebGUI खुल गया' : ' — नीचे 🌐 button से खोलें'}।`,
      });
      refreshHistory();
    } catch (e) {
      setToast({ kind: 'error', msg: `WebGUI Push Error: ${e.message}` });
    } finally {
      setBusy(false);
    }
  };

  const confirmShare = async () => {
    if (!preview) return;
    setBusy(true);
    try {
      await saveErpSet({
        date: dateIso, hours, grid, filename: preview.filename, rowCount: preview.rowCount,
      });
      const result = await deliverErpText(preview.filename, preview.text);

      if (result.ok) {
        setToast({
          kind: 'success',
          msg: result.method === 'share'
            ? `📤 ${preview.filename} share-ready! SAP में upload करें (guide नीचे)।`
            : result.method === 'saved-cache'
              ? `💾 ${preview.filename} app-cache में सुरक्षित (share sheet नहीं खुला) — Preview का 📋 Copy इस्तेमाल करें।`
              : `💾 ${preview.filename} downloaded — PC पर ले जाकर SAP में upload करें।`,
        });
        setPreview(null);
        setUploadReport(makeUploadReport('share', preview.filename, preview, { ok: true, message: 'फ़ाइल share/download हो गई' }));
        refreshHistory();
      } else {
        setToast({ kind: 'error', msg: `फ़ाइल नहीं बन सकी: ${result.error}` });
      }
    } catch (e) {
      setToast({ kind: 'error', msg: `Save/Share Error: ${e.message}` });
    } finally {
      setBusy(false);
    }
  };

  const copyText = async () => {
    if (!preview) return;
    try {
      await navigator.clipboard.writeText(preview.text);
      setToast({ kind: 'success', msg: '📋 पूरी फ़ाइल copy हो गई — कहीं भी paste करें।' });
    } catch {
      setToast({ kind: 'error', msg: 'Copy नहीं हो सका — नीचे preview से select करें।' });
    }
  };

  /* ── history actions ───────────────────────────────────── */
  const loadHistorySet = (set) => {
    setDateIso(set.date);
    setHours(migrateHours(set.hours?.length ? set.hours : DEFAULT_ERP_HOURS));
    setGrid(migrateGridKeys(set.grid || {}));
    setOcrStats(null);
    /* ★ TIER73: जो देखा जा रहा है वही वापस आए — snapshot history-set
       पर shift (उसकी report नहीं होती, stats null)। */
    try {
      localStorage.setItem('erp_last_scan_snap', JSON.stringify({
        at: Date.now(), date: set.date,
        hours: migrateHours(set.hours?.length ? set.hours : DEFAULT_ERP_HOURS),
        grid: migrateGridKeys(set.grid || {}), stats: null,
      }));
    } catch { /* non-fatal */ }
    setToast({ kind: 'success', msg: `📂 ${isoToDdmmyyyy(set.date)} का saved grid load हुआ।` });
  };
  const reshareHistorySet = async (set) => {
    try {
      const built = buildErpText(set.date, withErpConstants(gridToValues(migrateGridKeys(set.grid))), { hours: migrateHours(set.hours), sapLegacy:true, provenance:migrateGridKeys(set.grid) });
      const filename = set.filename || erpFilename(set.date, set.hours);
      await saveErpSet({ ...set, filename, rowCount: built.rowCount });
      const r = await deliverErpText(filename, built.text);
      setToast({
        kind: r.ok ? 'success' : 'error',
        msg: r.ok ? `📤 ${filename} दोबारा share-ready।` : `Error: ${r.error}`,
      });
      setUploadReport(makeUploadReport('reshare', filename, built, { ok: r.ok, message: r.ok ? 'दोबारा share-ready' : (r.error || 'नाकाम') }));
    } catch (e) {
      setToast({ kind: 'error', msg: `Re-share Error: ${e.message}` });
    }
  };
  const removeHistorySet = async (date) => {
    try {
      await deleteErpSet(date);
      if (date === dateIso) setGrid({});
      refreshHistory();
      setToast({ kind: 'success', msg: '🗑️ हटा दिया।' });
    } catch (e) {
      setToast({ kind: 'error', msg: `Delete Error: ${e.message}` });
    }
  };

  const grouped = useMemo(() => erpPointsByEquipment(), []);

  /*═════════════════════════════════════════════════════════
     RENDER
   ═════════════════════════════════════════════════════════*/
  return (
    <div className="space-y-4">
      {/* ── Info header ── */}
      <div className="px-1"><h2 className="text-lg font-bold text-slate-800">Upload to ERP</h2><p className="text-xs text-slate-500">घंटे चुनें → फोटो पढ़ें → जाँचकर अपलोड करें।</p></div>

      {legacyReview.length > 0 && <div className="card p-3 border-amber-300 text-sm" data-erp-legacy-review>
        <p>पुराने APK में इन घंटों पर फ़ाइल शेयर और SAP सफलता का एक ही निशान था: {legacyReview.map(hourLabel).join(', ')}। SAP देखकर ही दोबारा भेजें।</p>
        <div className="flex flex-wrap gap-2 mt-2">
          <button className="btn-ghost" onClick={async()=>{try{await openLastMeasuringValues()}catch(e){setToast({kind:'info',msg:e.message})}}}>SAP में देखें</button>
          <button className="btn-ghost" onClick={()=>{
            if (!window.confirm('क्या SAP में जाँच लिया है कि इन घंटों को दोबारा भेजना जरूरी है?')) return;
            reviewLegacyErpHours(dateIso,legacyReview);setLegacyReview([]);
            setToast({kind:'info',msg:'पुराने घंटे समीक्षा के बाद उपलब्ध हैं। अब अपलोड करें।'});
          }}>जाँच लिया — दोबारा भेजना है</button>
          <button className="btn-ghost" onClick={()=>setLegacyReview([])}>अभी नहीं</button>
        </div>
      </div>}
      {/* ── Toolbar: date + hours + camera ── */}
      <div data-workflow-step="photo" className="card p-4 no-print space-y-3">
        <h3 className="font-semibold text-sm">1 · तारीख, घंटे और फोटो</h3>
        <div className="flex flex-wrap gap-3 items-end">
          <div className="min-w-[190px]">
            <label className="label block mb-1">Log Date (DD-MM-YYYY)</label>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={dateIso}
                disabled={gridOcrBusy || ocrLoading}
                onChange={(e) => {
                  const v = e.target.value || '';
                  setDateIso(v);
                  setLegacyReview([]);
                  if (sheetDateMismatch && v === sheetDateMismatch.sheet) setSheetDateMismatch(null);
                }}
                className={'input' + (dateIso ? '' : ' !border-rose-400 !bg-rose-50')}
              />
              <button onClick={() => setDateIso(prevIsoDate(dateIso))} disabled={gridOcrBusy || ocrLoading} className="btn-ghost" title="Previous day">◀</button>
              <button onClick={() => setDateIso(nextIsoDate(dateIso))} disabled={gridOcrBusy || ocrLoading} className="btn-ghost" title="Next day">▶</button>
              <button onClick={() => setDateIso(todayIso())} disabled={gridOcrBusy || ocrLoading} className="btn-ghost" title="Today">Today</button>
            </div>
            {!dateIso && (
              <div className="text-[10px] text-rose-600 mt-1 leading-snug">
                ⚠ पहले तारीख़ चुनें — बिना तारीख़ scan और export दोनों बंद रहेंगे।
              </div>
            )}
            {dateIso && (
              /* ★ T90: चुनी तारीख़ हमेशा महीने के नाम के साथ दिखे — 30-03
                 को "30 मार्च" पढ़कर 9↔3 भ्रम वहीं पकड़ में आ जाता है।
                 31+ दिन पुरानी/future तारीख़ पर लाल चेतावनी। */
              isDateImplausible(dateIso) ? (
                <div className="text-[10px] text-rose-600 mt-1 leading-snug font-medium">
                  ⚠ चुनी तारीख़: {isoToNice(dateIso)} — आज ({isoToNice(todayIso())}) से बहुत पुरानी/आगे की है, एक बार जाँच लें।
                </div>
              ) : (
                <div className="text-[10px] text-slate-500 mt-1 leading-snug">
                  चुनी तारीख़: {isoToNice(dateIso)}
                </div>
              )
            )}
          </div>


          <div className="flex-1 min-w-[220px]">
            <label className="label block mb-1">
              OCR के घंटे चुनें (एक बार में 1–8)
            </label>
            <div className="flex flex-wrap gap-1">
              {FULL_DAY_HOURS.map(h => (
                <button
                  key={h}
                  onClick={() => toggleHour(h)}
                  disabled={gridOcrBusy || ocrLoading}
                  aria-pressed={hours.includes(h)}
                  className={
                    'px-2 py-1 rounded border text-xs font-mono transition ' +
                    (hours.includes(h)
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-500 border-slate-300 hover:border-teal-500')
                  }
                  title={
                    (h === 24 ? '24:00 = दिन की आखिरी (मध्यरात्रि) reading — SAP में 12.00.00 AM' : h < 12 ? `${h}:00 AM slot` : `${h - 12 || 12}:00 PM slot`)
                    + (slotHasData(h) ? ' — data भरा है; दोबारा scan पर नई reading पुरानी जगह ले लेगी' : '')
                  }
                >
                  {String(h).padStart(2, '0')}
                  {slotHasData(h) && <span className={'ml-0.5 text-[8px] leading-none align-middle ' + (hours.includes(h) ? 'text-lime-300' : 'text-emerald-600')}>●</span>}
                </button>
              ))}
            </div>
            <div className="text-[10px] text-slate-400 mt-1 leading-relaxed">
              ● = उस घंटे की data पहले से भरी है · गलत reading मिली? उसी घंटे को चुनकर दोबारा 📷 scan करें — नई values पुरानी की जगह ले लेंगी।
            </div>

            {/* presets */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {[['first','01–08'],['middle','09–16'],['last','17–24'],['full','पूरे 24 घंटे — ERP टेबल']].map(([kind,label])=><button key={kind} onClick={()=>applyPreset(kind)} disabled={gridOcrBusy || ocrLoading} className="px-2 py-0.5 rounded-full border border-slate-300 text-[10px] text-slate-600 hover:border-teal-600 hover:text-teal-800 transition bg-white">{label}</button>)}
            </div>
            <p className="text-xs text-slate-600 mt-2">OCR में ऊपर चुने <b>{hours.length} घंटे</b> अपने आप लगेंगे। एक scan में 1–8 घंटे।</p>

            <details className="text-xs mt-2"><summary className="cursor-pointer">पुराना OCR तरीका और अतिरिक्त विकल्प</summary>
            <label className="flex items-center gap-2 mt-2">फोटो पढ़ने का तरीका<select className="input" aria-label="ERP photo OCR method" value={photoMode} disabled={gridOcrBusy||ocrLoading||!!bgScan} onChange={e=>setPhotoMode(e.target.value)}><option value="grid">ग्रिड के बॉक्स पढ़ें</option><option value="whole">पूरी फोटो वाला पुराना तरीका</option></select></label>
            <p className="text-slate-500 mt-1">एक ही “फोटो चुनें” बटन से चुना तरीका खुलेगा। नीचे के विकल्प केवल पूरी फोटो वाले पुराने तरीके के हैं।</p>
            <p className="text-[11px] text-slate-500 mt-2">पुराना पूरी-फोटो तरीका Gemini 3.8 Flash उपयोग करता है। दूसरे providers और बाकी बॉक्स की जाँच के लिए ग्रिड वाला तरीका चुनें।</p>

            {/* ★ TIER83: OCR का रिजल्ट भी upload — owner request (06-Oct)।
                सारे भाग पढ़े जाते ही app खुद .txt बनाकर WebGUI auto-upload
                चला देती है। Default बंद — पहली बार आप खुद जाँचकर चालू करें। */}
            <label className="flex items-start gap-1.5 text-[11px] text-slate-600 select-none mt-2 cursor-pointer">
              <input type="checkbox" checked={autoUploadAfterScan} onChange={toggleAutoUploadAfterScan} className="accent-teal-700 mt-0.5" />
              <span>
                OCR पूरा होते ही खुद Auto-Upload चलाएँ
                {!autoUploadAfterScan && (
                  <span className="block text-[10px] text-slate-400 leading-snug">
                    बंद (default) = OCR के बाद आप खुद grid जाँचकर Auto-Upload दबाते हैं — सबसे सुरक्षित।
                  </span>
                )}
                {autoUploadAfterScan && (
                  <span className="block text-[10px] text-teal-700 leading-snug">
                    चालू — सारे भाग पढ़े जाते ही app खुद .txt बनाकर WebGUI में भर देगी (नीचे SAP User + Password भरा होना चाहिए)। कोई भाग fail हो तो auto-upload नहीं चलेगा।
                  </span>
                )}
              </span>
            </label>

            {/* ★ TIER57: race-mode toggle — DIVIDE is the default */}
            <label className="flex items-start gap-1.5 text-[11px] text-slate-600 select-none mt-2 cursor-pointer">
              <input type="checkbox" checked={raceOn} onChange={toggleRaceMode} className="accent-teal-700 mt-0.5" />
              <span>
                हर भाग की उपलब्ध Gemini keys से समानांतर जाँच
                {!raceOn && (
                  <span className="block text-[10px] text-slate-400 leading-snug">
                    बंद (default) = हर भाग अपनी अलग जैमिनी key पर साथ-साथ पढ़ता है (4 keys × 3.8-Flash) — कोई monitor नहीं, OCR रिजल्ट FINAL।
                  </span>
                )}
                {raceOn && (
                  <span className="block text-[10px] text-teal-700 leading-snug">
                    चालू = हर भाग कई Gemini calls से पढ़ा जाएगा। इससे अधिक API quota खर्च होगा।
                  </span>
                )}
              </span>
            </label>
            </details>
            {/* ★ TIER72: login→logout→login — दूसरे device के session से छुटकारा */}
            <details className="text-xs mt-2"><summary className="cursor-pointer">SAP session विकल्प</summary>
            <label className="flex items-start gap-1.5 text-[11px] text-slate-600 select-none mt-2 cursor-pointer">
              <input type="checkbox" checked readOnly aria-label="SAP session refresh हमेशा चालू" className="accent-teal-700 mt-0.5" />
              <span>
                🔄 Auto-Upload में login → logout → दोबारा login
                <span className="block text-[10px] text-slate-400 leading-snug">
                  हर upload प्रयास में एक बार session ताज़ा होगा; उसके बाद दोबारा login और upload चलेगा।
                </span>
              </span>
            </label>
            </details>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          <></>
          <button className="btn-ghost text-sm" data-photo-entry="erp" onClick={handlePhotoClick} disabled={gridOcrBusy || ocrLoading || !!bgScan} title="कैमरा या गैलरी से फोटो चुनें; ऊपर चुने घंटों के बॉक्स पढ़ेंगे">
            📷 फोटो लें / चुनें{hours.length ? ` (${hours.length} घंटे)` : ''}
          </button><details className="text-xs"><summary className="cursor-pointer">और विकल्प</summary><div className="flex flex-wrap gap-2 mt-2"><button className="btn-ghost text-sm" onClick={openManualGrid} disabled={ocrLoading}>
            ✍️ Manually भरें
          </button><button className="btn-ghost text-sm" onClick={handleBuild} disabled={ocrLoading || !stats.filled} title="फ़ाइल बनाने से पहले preview देखें">
            👁 Preview
          </button></div></details>
          <></>
          <></>
          <input ref={cameraRef} type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
        </div>

        {/* pending photo strip (survives crop-modal close) */}
        {ocrLoading && <div data-ocr-progress role="status" className="flex items-center justify-between gap-3 my-2 rounded-xl border px-3 py-2 text-sm bg-slate-50"><span>{ocrPhase || 'चुने घंटे पढ़ रहे हैं…'} {aiJamLive?'AI सर्वर व्यस्त है।':ocrSlowHint>0?ocrSlowHint+' सेकंड':''}</span><button type="button" className="btn-ghost text-xs" onClick={cancelOcrScan}>रोकें</button></div>}
      {pendingPhoto && !cropOpen && !ocrLoading && (
          <div className="flex items-center gap-3 border border-dashed border-teal-500 rounded-lg p-2 bg-teal-50/40">
            <img src={pendingPhoto} alt="captured" className="h-14 rounded border" />
            <div className="text-xs text-slate-600 flex-1">फोटो capture हो गई — crop करके OCR चलाएँ।</div>
            <button className="btn-primary text-xs" onClick={() => setCropOpen(true)}>✂️ Crop करें</button>
            <button className="btn-ghost text-xs" onClick={() => setPendingPhoto(null)}>✕ हटाएँ</button>
          </div>
        )}
      </div>

      <OfflineOcrPanel mode="erp" selectedHours={hours} selectedDate={dateIso} onRestoreSelection={restoreGridSelection} onBusyChange={setGridOcrBusy}/>

      {(Object.keys(grid).length > 0 || ocrStats) && <ErpMissingReadingsPanel summary={missingReadings} onSelectCell={selectMissingCell}/>}

      {/* ── OCR stats panel ── */}
      {(stats.filled > 0 || ocrStats) && (
        <details className="card p-3 no-print"><summary className="cursor-pointer text-xs">रीडिंग जाँच: {stats.filled}/{stats.expected} भरी · {stats.missing} खाली · {stats.warn+stats.conflict+stats.temp+stats.numericZeroReview} चेतावनी</summary><div className="card p-3 no-print">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-semibold text-slate-700">जाँच-रिपोर्ट:</span>
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">✅ मैच {stats.ok}</span>
            <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800">🗳 vote {stats.vote}</span>
            <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">⚠ conflict {stats.conflict}</span>
            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">~single {stats.single}</span>
            <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-800">⚠ range {stats.warn}</span>
            <span className="px-2 py-0.5 rounded-full bg-fuchsia-100 text-fuchsia-800">🌡 winding−oil {stats.temp}</span>
            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">⚡ auto (कॉमन) {stats.const}</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">✍ manual {stats.manual}</span>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
              भरी {stats.filled} / {stats.expected} ({stats.missing} खाली)
            </span>
            {(stats.zeroWords > 0 || ocrStats?.wordZeros > 0) && (
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">🔤 word→0 {stats.zeroWords + (ocrStats?.wordZeros || 0)}</span>
            )}
          </div>
          {ocrStats && (
            <div className="mt-2 pt-2 border-t border-slate-100">
              <div className="text-[10px] text-slate-500 font-mono">
                {ocrStats.mode==='grid'?`▦ ${ocrStats.source} · ${ocrStats.slots} स्लॉट · ${ocrStats.chunkCount} भाग · ${Math.round((ocrStats.totalMs||0)/1000)}s${ocrStats.partial?' · अधूरा परिणाम':''}`:<>{'🏁 '}{ocrStats.scanDate && ocrStats.scanDate !== dateIso ? `${isoToDdmmyyyy(ocrStats.scanDate)} की स्कैन की टाइमिंग — ` : 'इस स्कैन की टाइमिंग — '}{ocrStats.readersOk}/{ocrStats.racers || ocrStats.readers?.length || 4} पढ़ पाए · {ocrStats.slots || '?'} स्लॉट · {ocrStats.chunkCount || 1} भाग · {Math.round((ocrStats.totalMs || 0) / 1000)}s · {ocrStats.mode === 'assign' ? 'विभाजन: एक AI = एक भाग' : 'race: सब AI हर भाग पर'}{ocrStats.netMode && ocrStats.netMode !== 'fast' ? ` · नेट: ${ocrStats.netMode === 'slow' ? 'धीमा' : 'बहुत धीमा'} → AI क्रम-वार (${ocrStats.netLanes || '?'} लेन)` : ''}{ocrStats.aiJam ? ` · 🟠 AI servers पर भीड़${ocrStats.aiProbeMs ? ` (नाड़ी-जाँच ${ocrStats.aiProbeMs}ms)` : ''} — नेट ठीक था` : ''}</>}
              </div>
              {(ocrStats.readers || []).map((rd, i) => (
                <div key={i} className={`text-[10px] mt-1 font-mono ${rd.okChunks > 0 ? 'text-slate-600' : 'text-rose-600'}`}>
                  {rd.okChunks > 0
                    ? `✓ ${rd.label} — ` + (ocrStats.mode === 'assign'
                        ? `भाग ${rd.slotsInfo || rd.okChunks}` + (rd.avgMs ? ` · ~${Math.round(rd.avgMs / 1000)}s` : '') + (rd.crossChunks ? ` · +${rd.crossChunks} जाँच` : '') + (rd.fillPct ? ` · मिला ${rd.fillPct}%` : '')
                        : `${rd.okChunks}/${rd.totalChunks} भाग` + (rd.avgMs ? ` · ~${Math.round(rd.avgMs / 1000)}s/भाग` : '') + (rd.fillPct ? ` · मिला ${rd.fillPct}%` : ''))
                    : `✗ ${rd.label} — ${String(rd.error || rd.lastError || 'no grid').split('\n')[0].slice(0, 130)}; 0/${rd.totalChunks} भाग`}
                </div>
              ))}
              {ocrStats.shiftGate&&(ocrStats.shiftGate.errors.length+ocrStats.shiftGate.warnings.length>0)&&(
                <div className="mt-2 text-xs text-orange-800">
                  <b>OCR के समय कॉलम जाँच</b>
                  <ul className="ml-4 list-disc">{[...ocrStats.shiftGate.errors,...ocrStats.shiftGate.warnings].map(issue=><li key={issue.id}>{issue.reason}</li>)}</ul>
                </div>
              )}
            </div>
          )}
          {(stats.conflict > 0 || stats.vote > 0) && (
            <div className="text-xs text-rose-700 mt-2">
              लाल cells पर AI readers अलग value पढ़े थे और नीले-हरे (vote) cells बहुमत से तय हुए — ⭕ बटन दबाकर दूसरी value देखें, या सीधे टाइप करके ठीक करें।
            </div>
          )}
          {stats.numericZeroReview > 0 && (
            <div className="text-xs text-orange-800 mt-2">
              ⚠ {stats.numericZeroReview} खाने में AI ने 0 पढ़ा है। हस्तलिखित 8 भी 0 जैसा दिख सकता है; फोटो देखकर सही अंक भरें। नारंगी खाने खाली हैं और पुष्टि/सुधार तक SAP फ़ाइल में नहीं जाएँगे।
            </div>
          )}
          {stats.temp > 0 && (
            <div className="text-xs text-fuchsia-800 mt-1.5">
              🌡 {stats.temp > 2 ? Math.ceil(stats.temp / 2) + ' समय-स्लॉटों' : 'समय-स्लॉट'} में winding−oil तापमान अंतर सामान्य से बाहर है (63MVA में अंतर अधिकतम 3°C · 40MVA में 5°C होना चाहिए) — अक्सर column बदलकर पढ़ने की OCR गलती होती है। उन cells को जाँचें या value सुधारें।
            </div>
          )}
          {stats.fix > 0 && (
            <div className="text-xs text-indigo-800 mt-1.5">
              🛠 {stats.fix} cell ऐप ने खुद सुधारी (तेल/कुंडली identity, बैटरी ÷2, छूटा decimal) — नीली cells एक बार देख लें, ⭕ से पुरानी value वापस आ सकती है।
            </div>
          )}
          {stats.zeroWords > 0 && (
            <div className="text-xs text-indigo-800 mt-1.5">
              🔤 {stats.zeroWords} करंट (R/Y/B) cell में अभी भी word लिखा है (B/D, S/D, TRIP…) — फ़ाइल बनते समय ये 0 हो जाएँगे (bay उस समय बंद था)। बदलना हो तो सीधे टाइप करें।
            </div>
          )}
          {ocrStats?.trioFixes?.length > 0 && (
            <div className="text-[11px] text-indigo-700 mt-1">
              🛠 TIER64 resolver: {ocrStats.trioFixes.length} स्लॉट में तेल/कुंडली की identity SET से तय हुई (बड़ी = तेल, छोटी = कुंडली, ≈33 वाली = 33kV V)।
            </div>
          )}
          {stats.const > 0 && (
            <div className="text-[11px] text-sky-700 mt-1.5">
              ⚡ फ़िक्स्ड constants backend से भर गए: Frequency 50 Hz · DCDB 3 · Charger load 5 · बरहुआ/TBC/JACK करंट 0 — AI इन cells को नहीं पढ़ता।
            </div>
          )}
        </div></details>
      )}

      {/* ★ T91: खाली slots का banner — scan में जो घंटे गायब रहे वे
          चुपचाप SAP फ़ाइल में नहीं जाएँगे; यह तब तक दिखेगा जब तक वे
          घंटे न भर जाएँ। One-tap 🔁 उन्हीं घंटों को उसी फ़ोटो से दोबारा
          पढ़ता है। */}
      {emptySlots.length > 0 && !ocrLoading && (
        <div className="bg-rose-50 border-2 border-rose-300 rounded-xl p-3 space-y-2">
          <div className="text-sm font-bold text-rose-800">
            ⚠ {emptySlots.length} घंटे खाली रह गए — SAP फ़ाइल में नहीं जाएँगे!
          </div>
          <div className="text-xs text-rose-700 leading-relaxed">
            खाली समय: <b>{emptySlots.map(h => hourLabel(h)).join(', ')}</b> — scan में इन घंटों का data नहीं आया (AI भाग fail / शीट पर row खाली)। इनके बिना दिन की रिपोर्ट अधूरी जाएगी। नीचे 🔁 से सिर्फ़ इन्हीं घंटों को उसी फ़ोटो से दोबारा पढ़ें, या grid में ✏️ manually भरें।
          </div>
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary text-xs" onClick={rescanEmptySlots} disabled={!!bgScan}>
              🔁 सिर्फ़ ये {emptySlots.length} घंटे दोबारा पढ़ें
            </button>
            <button className="btn-ghost text-xs" onClick={() => setEmptySlots([])}>
              ठीक है — grid में खुद भरूँगा
            </button>
          </div>
        </div>
      )}

      {/* ★ T88: हर scan का log — तीनों cameras (ERP/readings/टिप्पणी) की
          entries एक जगह, नई से पुरानी, एक-एक या पूरा log share हो सकता है */}

      {/* ★ T103: OCR की हर गड़बड़ी — 🔴 error / 🟡 warn, ऐप में + ऑनलाइन */}

      {/* ── THE GRID ── */}
      <div data-workflow-step="readings" className="card p-0 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-semibold text-slate-800 text-sm">4 · घंटेवार Readings — {dateIso ? isoToDdmmyyyy(dateIso) : 'तारीख़ चुनें'}</h3>
          <div className="text-[10px] text-slate-500" data-erp-grid-coverage>{stats.filled}/{stats.expected} भरी · {stats.missing} खाली</div>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100">
                <th className="sticky left-0 z-10 bg-slate-100 text-left px-3 py-2 border-b border-r border-slate-200 min-w-[240px]">
                  Equipment — Measuring Point
                </th>
                {hours.map(h => (
                  <th key={h} className="px-2 py-2 border-b border-slate-200 whitespace-nowrap">
                    <div className="font-mono font-semibold text-slate-700">{hourLabel(h)}</div>
                    <div className="text-[9px] text-slate-400 font-normal">{formatErpTime(h)}</div>
                    <button
                      className="text-[9px] text-rose-500 hover:text-rose-700"
                      onClick={() => clearHour(h)}
                      title="इस घंटे की सारी values हटाएँ"
                    >✕</button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grouped.map(({ eq, points }) => (
                <React.Fragment key={eq.num}>
                  <tr className="bg-teal-50/70">
                    <td colSpan={hours.length + 1} className="px-3 py-1.5 font-semibold text-teal-900 border-y border-teal-100">
                      {eq.desc}
                    </td>
                  </tr>
                  {points.map(p => (
                    <tr key={p.key} className="hover:bg-slate-50">
                      <td className="sticky left-0 z-10 bg-white px-3 py-1.5 border-b border-r border-slate-100">
                        <span className="text-slate-700">{p.desc}</span>
                        <span className="text-[9px] text-slate-400 font-mono ml-1">({p.key}·{p.mp})</span>
                      </td>
                      {hours.map(h => {
                        const cell = grid[h]?.[p.key];
                        const zeroReview = cell?.s === 'numeric-zero-review';
                        const st = zeroReview ? 'numeric-zero-review' : cell && cell.v !== '' && cell.v !== null && cell.v !== undefined ? (cell.s || 'manual') : null;
                        const style = st ? CELL_STYLE[st] || CELL_STYLE.manual : 'bg-slate-50 border-slate-200';
                        return (
                          <td key={h} className="border-b border-slate-100 p-0">
                            <div className="flex items-center">
                              <input
                                id={`erp-reading-${h}-${p.key}`}
                                data-erp-grid-cell={`${h}:${p.key}`}
                                aria-label={`${hourLabel(h)} ${eq.desc} ${p.desc}${zeroReview?' — 8/0 जाँच बाकी':''}`}
                                type="text"
                                inputMode="decimal"
                                value={cell?.v ?? ''}
                                onChange={(e) => setCell(h, p.key, e.target.value)}
                                placeholder={zeroReview?'0?':'—'}
                                title={zeroReview?STATUS_HINT[st]:cell?.temperatureEstimate?`तापमान अनुमान: ${cell.temperatureEstimate.referenceKey} ${cell.temperatureEstimate.referenceValue}°C से ${cell.temperatureEstimate.delta}°C`:cell?.estimated?`अनुमानित: ${cell.referencePhase} phase से ±1`:st ? STATUS_HINT[st] : 'खाली'}
                                className={`w-[72px] text-center py-1.5 border font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500/40 ${style}`}
                              />
                              {cell?.estimated&&<span className="text-[9px] text-amber-800" title="अनुमानित; SAP remarks में Estimated">अनुमान</span>}
                              {(st === 'conflict' || st === 'vote' || st === 'fix' || zeroReview && cell?.alt !== undefined) && (
                                <button
                                  onClick={() => toggleAlt(h, p.key)}
                                  className={`ml-0.5 text-[10px] font-bold ${st === 'vote' ? 'text-teal-600 hover:text-teal-800' : st === 'fix' ? 'text-indigo-600 hover:text-indigo-800' : 'text-rose-600 hover:text-rose-800'}`}
                                  title={zeroReview?`AI ने ${cell.suggested||'0'} पढ़ा, दूसरा जवाब ${cell.alt} है। फोटो देखकर सही विकल्प चुनें।`:`AI ने कई values पढीं: ${cell.v} बनाम ${cell.alt} — दबाएँ बदलने के लिए`}
                                >⭕</button>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-3 border-t border-slate-200 flex flex-wrap gap-2 items-center">
          <span className="text-xs text-slate-500 flex-1">
            Cells खाली छोड़ने पर वो SAP फ़ाइल में जाएँगी ही नहीं — सिर्फ़ भरी हुई readings ही upload rows बनती हैं।
          </span>
          <></>
        </div>
      </div>

      {/* ── the SAP login reference card ── */}
      {showGuide && (
        <div className="card p-4 no-print">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold text-slate-800 text-sm">🖥 SAP Logon Details (PC के लिए)</h3>
            <div className="flex gap-2">
              <button className="btn-ghost text-[10px]" onClick={() => setSapEdit(e => !e)}>{sapEdit ? '💾 Save' : '✏️ Edit'}</button>
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-x-4 gap-y-1 mt-2 text-xs">
            {[
              ['System', 'system'], ['System ID (SID)', 'sid'],
              ['Instance No.', 'instance'], ['Group/Server', 'group'],
              ['Message Server', 'msgServer'], ['SAProuter', 'router'],
              ['Username', 'user'],
            ].map(([label, k]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-dashed border-slate-200 py-0.5">
                <span className="text-slate-500">{label}</span>
                {sapEdit ? (
                  <input
                    className="input !py-0 !px-1 text-xs text-right !w-[130px]"
                    value={sapLogin[k] ?? ''}
                    onChange={e => setSapField(k, e.target.value)}
                  />
                ) : (
                  <span className="font-mono text-slate-800">{sapLogin[k] || '—'}</span>
                )}
              </div>
            ))}
            <div className="flex justify-between gap-2 border-b border-dashed border-slate-200 py-0.5">
              <span className="text-slate-500">Password</span>
              {sapEdit ? (
                <input
                  type={sapPassShow ? 'text' : 'password'}
                  className="input !py-0 !px-1 text-xs text-right !w-[130px]"
                  value={sapLogin.pass ?? ''}
                  onChange={e => setSapField('pass', e.target.value)}
                />
              ) : (
                <span className="font-mono text-slate-800">{sapPassShow ? sapLogin.pass : '••••••••••'}</span>
              )}
              <button className="text-[10px] text-teal-700" onClick={() => setSapPassShow(v => !v)}>{sapPassShow ? '🙈 छिपाएँ' : '👁 दिखाएँ'}</button>
            </div>
          </div>
          <div className="text-[10px] text-slate-400 mt-2 leading-relaxed">
            ★ 24-Sep-2026: WebGUI (dashboard.upptcl.org:8041) मोबाइल नेटवर्क से बिना VPN login हो रहा है — इसलिए अब ऊपर 📱 card वाला तरीका primary है। नीचे वाली PC details सिर्फ desktop SAP GUI (backup) के लिए हैं।
          </div>
        </div>
      )}

      {/* ── ★ TIER60: Phone से सीधे SAP — WebGUI bridge ── */}
      <div data-workflow-step="finish" className="card p-4 no-print border-teal-300 bg-gradient-to-br from-teal-50/70 to-white">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-800 text-sm">5 · एक्सपोर्ट और SAP अपलोड</h3>
            <p className="text-xs text-teal-900 mt-1">जाँची readings को SAP में भेजें; अंतिम परिणाम का इंतजार करें।</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-3">
          <ExportMenu formats={['txt']} disabled={ocrLoading||gridOcrBusy||busy||!stats.filled} onExport={handleExportText}/>
          <button className="btn-primary text-sm" onClick={handleAutoUpload} disabled={ocrLoading || busy || !stats.filled} title=".txt बनेगी → browser में login/फ़ाइल/Execute सब अपने आप → SAP का जवाब तक">
            {autoRunning ? '⏳ Auto-Upload चल रहा है…' : `⚡ Auto-Upload${stats.filled ? ` (${stats.filled})` : ''}`}
          </button>
          <></>
          <button className="btn-ghost text-sm" onClick={() => openSapWebgui('inapp')} title="app के अंदर browser">🌐 WebGUI खोलें</button><button className="btn-ghost text-sm" onClick={()=>setShowGuide(g=>!g)}>🔑 SAP login</button><details className="w-full text-xs"><summary className="cursor-pointer">और विकल्प</summary><div className="flex flex-wrap gap-2 mt-2"><button className="btn-ghost text-sm" onClick={handlePushToWebgui} disabled={ocrLoading || busy || !stats.filled} title=".txt बनाकर Documents में रखेगा और SAP browser खोलेगा — बाक़ी अपने हाथ से">
            {busy && !autoRunning ? '⏳ बना रहा है…' : '🚀 Manual (फ़ाइल + browser)'}
          </button><button className="btn-ghost text-sm" onClick={() => openSapWebgui('external')} title="कभी file-picker न खुले तो Chrome से खोलें — वहाँ पक्का चलता है">🧭 Chrome में</button><button className="btn-ghost text-xs" onClick={runNetTest} disabled={netProbing} title="dashboard.upptcl.org:8041 live है?">{netProbing ? '⏳ जाँच…' : '📶 जाँचें'}</button></div></details>
          <></>
          <></>
        </div>

        {autoLog.length > 0 && (
          <div className="mt-2 rounded-lg border border-teal-200 bg-white/80 px-3 py-2 text-xs text-teal-950 leading-relaxed">
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-semibold text-teal-800">
                {autoRunning ? '⏳ Auto-Upload चल रहा है — browser में देखते रहें:' : 'Auto-Upload log:'}
              </span>
              <span className="flex gap-1 shrink-0">
                {autoRunning && (
                  <button className="btn-ghost !py-0.5 !px-2 text-[10px] whitespace-nowrap !text-rose-700" onClick={() => { cancelWebguiAutoUpload('⏹ आपने रोका — browser में आधा काम हो तो अपने हाथ से पूरा कर लें (file Documents/KauriramSAP में मिलेगी)'); setAutoRunning(false); }} title="अटका हुआ upload रोकें">⏹ रोकें</button>
                )}
                <button className="btn-ghost !py-0.5 !px-2 text-[10px] whitespace-nowrap" onClick={copyAutoLog} title="पूरा step-by-step report copy — दिक्कत हो तो यही text भेजें">📋 report copy</button>
              </span>
            </div>
            <div className="max-h-44 overflow-y-auto pr-1">
              {autoLog.map((l, i) => (
                <div key={i} className={l.stage === 'RESULT' ? 'text-emerald-700 font-semibold' : l.stage === 'END' ? 'text-rose-700' : 'text-slate-600'}>
                  <span className="font-mono text-[10px] text-slate-400">{l.t}</span> {l.label}
                  {autoLogDetail(l.info) && (
                    <div className="font-mono text-[10px] text-slate-500 pl-8">{autoLogDetail(l.info)}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {netStatus && (
          <div className={`mt-2 text-xs leading-relaxed ${netStatus.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
            {netStatus.ok
              ? `✅ SAP server reachable${netStatus.status ? ` (HTTP ${netStatus.status})` : ''} — ${netStatus.ms} ms। अब ऊपर वाले button से आगे बढ़ें।`
              : netStatus.certIssue
                ? '⚠️ Server पहुँच रहा है पर certificate problem है — 🧭 Chrome में खोलें और “Advanced → Proceed” करें।'
                : `❌ नहीं जुड़ रहा — ${netStatus.reason || 'network देखें'}. दोबारा 📶 जाँचें या कुछ देर बाद।`}
          </div>
        )}

        {webguiFile && (
          <div className="mt-2 rounded-lg border border-teal-300 bg-white/80 px-3 py-2 text-xs text-teal-900 leading-relaxed">
            📁 <b>{webguiFile.filename}</b> — {webguiFile.pickPath || 'share-sheet से save करें'}। WebGUI के “Select upload file” में यही .txt चुनें, फिर Text (TAB Delimited) → Execute।
          </div>
        )}

        <></>

        <details className="mt-2 text-xs"><summary className="cursor-pointer">SAP कनेक्शन विकल्प</summary><div className="flex flex-wrap items-end gap-2 mt-3 pt-2 border-t border-teal-100">
          <div className="grow min-w-[170px]">
            <label className="label block mb-0.5 text-[10px]" title="★ असली upload T-Code: ZPM_MEASPOINT_COUNT (ZPM_UPLOAD अमान्य है — 500 error)। खाली छोड़ें तो app खुद यही T-Code OkCode field में डालकर upload screen खोल देगी, विफल होने पर menu double-tap भरोसेमंद है।">
              T-code (optional) — upload screen सीधे खुलेगा
            </label>
            <input
              className="input !py-1 text-xs font-mono uppercase"
              placeholder="ZPM_MEASPOINT_COUNT (असली) — खाली = app खुद डालेगी"
              value={webguiPrefs.tcode}
              onChange={e => setWebguiField('tcode', e.target.value.toUpperCase())}
            />
          </div>
          <div className="w-[110px]">
            <label className="label block mb-0.5 text-[10px]" title="WebGUI login screen पर Client field में जो भरते हैं (जैसे 100)। खाली = default।">Client</label>
            <input
              className="input !py-1 text-xs font-mono"
              inputMode="numeric"
              placeholder="—"
              value={webguiPrefs.client}
              onChange={e => setWebguiField('client', e.target.value.replace(/\D/g, '').slice(0, 3))}
            />
          </div>
        </div></details>

        <></>
      </div>

      {/* ── ★ TIER69: Upload Report — upload के बाद का पूरा हिसाब ── */}
      {uploadReport && (
        <div className="card p-4 no-print border-indigo-300 bg-gradient-to-br from-indigo-50/70 to-white">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-semibold text-slate-800 text-sm">📤 Upload Report — {UPLOAD_REPORT_KIND[uploadReport.kind] || uploadReport.kind}</h3>
              <div className="text-[11px] text-slate-500 mt-0.5 font-mono break-all">{uploadReport.filename}</div>
            </div>
            <div className="flex gap-1 shrink-0">
              <button className="btn-ghost !py-0.5 !px-2 text-[10px]" onClick={copyUploadReport} title="पूरी report copy — WhatsApp पर भेज सकते हैं">📋 copy</button>
              <button className="btn-ghost !py-0.5 !px-2 text-[10px]" onClick={() => setUploadReport(null)}>✕</button>
            </div>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-xs">
            <span className={uploadReport.ok === false ? 'text-rose-700 font-semibold' : uploadReport.ok ? 'text-emerald-700 font-semibold' : 'text-slate-600 font-semibold'}>
              {uploadReport.ok === false ? '❌' : uploadReport.ok ? '✅' : '📄'} {uploadReport.rowCount} readings · {uploadReport.hourCount} समय-slot
            </span>
            <span className="text-slate-600">तारीख़: {isoToDdmmyyyy(uploadReport.dateIso)}</span>
            <span className="text-slate-500 font-mono">{new Date(uploadReport.at).toLocaleString('en-IN', { hour12: false })}</span>
          </div>
          {uploadReport.ok&&uploadReport.kind==='auto'&&<button className="btn-primary mt-2" onClick={async()=>{try{await openLastMeasuringValues()}catch(e){setToast({kind:'info',msg:e.message})}}}>ERP पर सारी रीडिंग देखें</button>}
          {uploadReport.ok&&uploadReport.kind==='auto'&&<p data-sap-latest-confirmation className="text-xs mt-2">{latestSap?.filename===uploadReport.filename?latestSap.state==='confirmed'?`SAP तालिका में नवीनतम ${latestSap.matched} measuring points का तारीख, समय और अंक से मिलान हुआ।`:`अपलोड सफल; तालिका में नवीनतम ${latestSap.matched}/${latestSap.expected} points मिले। ${latestSap.state==='unconfirmed'?'बाकी की पुष्टि नहीं हुई; दोबारा अपलोड न करें।':'जाँच जारी है…'}`:'अपलोड की पुष्टि अलग है; SAP तालिका में नई readings का मिलान होने की प्रतीक्षा है।'}</p>}
          {uploadReport.message && (
            <div className={`mt-1 text-xs ${uploadReport.ok === false ? 'text-rose-700' : 'text-emerald-800'}`}>
              {uploadReport.ok === false ? '⚠ ' : ''}{uploadReport.message}
            </div>
          )}

          {Object.keys(uploadReport.perHour).length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {uploadReport.hours.map(hKey => (
                <span key={hKey} className="rounded px-1.5 py-0.5 bg-white border border-indigo-200 font-mono text-[10px] text-slate-600" title="इस समय-slot में फ़ाइल को मिली readings">
                  {hourLabel(hKey)}: {uploadReport.perHour[hKey] ?? 0}
                </span>
              ))}
            </div>
          )}

          {uploadReport.conversions.length > 0 && (
            <div className="mt-2 rounded-lg border border-indigo-200 bg-white/80 px-3 py-2">
              <div className="font-semibold text-indigo-800 text-xs">🔤 Word → 0 ({uploadReport.conversions.length}) — करंट fields में लिखे word फ़ाइल में 0 बनकर गए:</div>
              <div className="max-h-32 overflow-y-auto mt-1">
                {uploadReport.conversions.map((c, i) => (
                  <div key={i} className="text-[11px] text-slate-600">
                    {hourLabel(c.hour)} · {c.label}: <b>'{c.word}'</b> → <b>0</b>
                  </div>
                ))}
              </div>
            </div>
          )}

          {uploadReport.tempFixes && uploadReport.tempFixes.length > 0 && (
            <div className="mt-2 rounded-lg border border-cyan-200 bg-cyan-50/60 px-3 py-2">
              <div className="font-semibold text-cyan-800 text-xs">🌡 तापमान सुधार ({uploadReport.tempFixes.length}) — बुरा पढ़ा तापमान अच्छे वाले से निकाला गया:</div>
              <div className="max-h-32 overflow-y-auto mt-1">
                {uploadReport.tempFixes.map((f, i) => (
                  <div key={i} className="text-[11px] text-slate-600">
                    {hourLabel(f.hour)} · {f.tf === 'TF1' ? '63MVA T/F-1' : '40MVA T/F-2'}: <b>{String(f.from)}</b> → <b>{f.to}</b> <span className="text-slate-400">({f.why})</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {uploadReport.wordWarn.length > 0 && (
            <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50/60 px-3 py-2">
              <div className="font-semibold text-rose-800 text-xs">⚠ अंक नहीं मिले ({uploadReport.wordWarn.length}) — SAP की ये lines अटक सकती हैं:</div>
              <div className="max-h-32 overflow-y-auto mt-1">
                {uploadReport.wordWarn.map((w, i) => (
                  <div key={i} className="text-[11px] text-rose-700">
                    {hourLabel(w.hour)} · {w.label}: '{w.val}'
                  </div>
                ))}
              </div>
              <div className="text-[10px] text-rose-600 mt-1">इन cells को grid में ठीक करके दोबारा upload करें (अंक लिखें या खाली छोड़ें)।</div>
            </div>
          )}
        </div>
      )}


      {/* ── History ── */}
      {history.length > 0 && (
        <div className="card p-4 no-print">
          <h3 className="font-semibold text-slate-800 text-sm mb-2">🕘 Saved ERP sets (दोबारा .txt बनाएँ)</h3>
          <div className="space-y-1.5">
            {history.slice(0, 10).map(set => (
              <div key={set.date} className="flex flex-wrap items-center gap-2 text-xs border border-slate-200 rounded-lg px-3 py-2">
                <span className="font-mono font-semibold text-slate-700">{isoToDdmmyyyy(set.date)}</span>
                <span className="text-slate-400">{(set.hours || []).length} घंटे · {set.rowCount ?? '?'} rows</span>
                <span className="flex-1" />
                <button className="btn-ghost text-xs" onClick={() => loadHistorySet(set)}>📂 खोलें</button>
                <button className="btn-ghost text-xs" onClick={() => reshareHistorySet(set)}>📤 दोबारा Share</button>
                <button className="btn-ghost text-xs text-rose-600" onClick={() => removeHistorySet(set.date)}>🗑️</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── native camera source sheet ── */}
      <PhotoSourceSheet open={ocrSourceSheet} onSelect={runNativeCamera} onPhoto={startOcrPipeline} onClose={() => setOcrSourceSheet(false)} hint="लॉगशीट की साफ फोटो चुनें।" />

      {/* ── crop modal ── */}
      {cropOpen && pendingPhoto && (
        <ImageCropModal
          imageSrc={pendingPhoto}
          onCrop={handleCroppedPhoto}
          onCancel={() => setCropOpen(false)}
        />
      )}

      {/* ── ★ TIER56 blocking date-confirm modal (post-scan) — the
          sheet's printed date vs the operator's selection. A warning
          banner was not enough (the 19-09/22-09 slip went right past
          it); now the UI physically blocks until one date is picked. ── */}
      {sheetDateMismatch && !dateModalDone && (
        /* ★ T90: z-[70] — नीचे वाला लंबा OCR-result toast (z-50, DOM में बाद
           में) इसे ढक देता था, बटन दिखते ही नहीं थे; साथ ही तारीख़ें अब
           महीने के नाम के साथ (9↔3 digit-भ्रम का इलाज) + संभावना-चेतावनी। */
        <div className="fixed inset-0 z-[70] bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-3">
            <div className="font-bold text-slate-800">📅 तारीख़ की पुष्टि करें — शीट और चुनाव अलग हैं</div>
            <div className="text-sm text-slate-600 leading-relaxed space-y-1">
              <div className="bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                📷 शीट पर छपी तारीख़: <b className="text-teal-800">{isoToNice(sheetDateMismatch.sheet)}</b>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                ☑ आपने चुना है: <b>{sheetDateMismatch.selected ? isoToNice(sheetDateMismatch.selected) : 'कोई तारीख़ नहीं'}</b>
              </div>
            </div>
            {isDateImplausible(sheetDateMismatch.sheet) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                ⚠ शीट से पढ़ी तारीख़ {isoToNice(sheetDateMismatch.sheet)} बहुत पुरानी या आगे की लग रही है — शायद AI ने 9↔3 जैसी digit गलती की है। सही लगे तभी नीचे "शीट की तारीख़" चुनें, वरना अपनी चुनी रखें।
              </div>
            )}
            {sheetDateMismatch.selected && isDateImplausible(sheetDateMismatch.selected) && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                ⚠ आपकी चुनी तारीख़ {isoToNice(sheetDateMismatch.selected)} आज ({isoToNice(todayIso())}) से बहुत पुरानी/आगे की है — ग़लती लगे तो Cancel करके ऊपर बदलें।
              </div>
            )}
            <div className="text-xs text-slate-500">SAP फ़ाइल किस तारीख़ की बनेगी?</div>
            {/* ★ T91: शीट की तारीख़ संदिग्ध हो (बहुत पुरानी/आगे — 9↔3 जैसी
                digit-गलती का शक) तो PRIMARY बटन “मेरी चुनी तारीख़” बनता
                है — 09-Oct की incident में शीट पर हाथ से ही 30/03 लिखा
                था; ऊपर वाला हरा “शीट की तारीख़” दबाने से ग़लत महीना
                फिर बैठ जाता था। सही लगे तभी नीचे वाला चुनें। */}
            {(() => {
              const sheetImpl91 = !!isDateImplausible(sheetDateMismatch.sheet);
              const keepBtn = (
                <button
                  className={(sheetImpl91 ? 'btn-primary' : 'btn-ghost') + ' w-full text-sm'}
                  onClick={() => setDateModalDone(true)}
                >
                  {sheetImpl91 ? '✓ ' : ''}मेरी चुनी तारीख़ ही रखें{sheetDateMismatch.selected ? ` (${isoToNice(sheetDateMismatch.selected)})` : ''}
                </button>
              );
              const sheetBtn = (
                <button
                  className={(sheetImpl91 ? 'btn-ghost' : 'btn-primary') + ' w-full text-sm'}
                  onClick={() => {
                    /* ★ TIER73: तारीख़ बदल रहे हैं पर fresh scan का data ही इस
                       तारीख़ का है — saved-set से replace नहीं होगा, 🏁 report
                       की तारीख़ भी अपने आप शीट के मुताबिक, snapshot भी shift। */
                    keepScanRef.current = true;
                    const sh73 = sheetDateMismatch.sheet;
                    dateRef.current = sh73; /* ★ T90: await के पीछे चलने वाले build को तुरंत ताज़ा date मिले */
                    setDateIso(sh73);
                    setOcrStats(s => (s && typeof s === 'object') ? { ...s, scanDate: sh73 } : s);
                    try {
                      const raw = localStorage.getItem('erp_last_scan_snap');
                      if (raw) { const snap = JSON.parse(raw); snap.date = sh73; localStorage.setItem('erp_last_scan_snap', JSON.stringify(snap)); }
                    } catch { /* non-fatal */ }
                    setSheetDateMismatch(null);
                    setDateModalDone(true);
                    setToast({ kind: 'success', msg: `✓ तारीख़ शीट के मुताबिक ${isoToNice(sh73)} — fresh scan, grid और AI रिपोर्ट सुरक्षित हैं।` });
                  }}
                >
                  शीट की तारीख़ ({isoToNice(sheetDateMismatch.sheet)})
                </button>
              );
              return sheetImpl91
                ? <div className="space-y-2">{keepBtn}{sheetBtn}</div>
                : <div className="space-y-2">{sheetBtn}{keepBtn}</div>;
            })()}
            <div className="text-[10px] text-slate-400 text-center leading-snug">
              फ़ाइल बनाते समय एक बार फिर पूछा जाएगा।
            </div>
          </div>
        </div>
      )}

      {/* ★ T90 — आख़िरी दहाईस: फ़ाइल बनने से पहले तारीख़-गेट (window.confirm की
          जगह)। महीने के नाम + संभावना-चेतावनी + एक-tap में शीट की तारीख़ पर ठीक। */}
      {dateGate && (
        <div className="fixed inset-0 z-[75] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 space-y-3">
            <div className="font-bold text-slate-800">🛑 रुकें — तारीख़ जाँचें</div>
            {dateGate.sheet ? (
              <>
                <div className="text-sm text-slate-600 leading-relaxed space-y-1">
                  <div className="bg-teal-50 border border-teal-200 rounded-lg px-3 py-2">
                    📷 शीट पर छपी तारीख़: <b className="text-teal-800">{isoToNice(dateGate.sheet)}</b>
                  </div>
                  <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    ☑ अभी चुनी हुई: <b>{isoToNice(dateGate.sel)}</b>
                  </div>
                </div>
                {isDateImplausible(dateGate.sel) && (
                  <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                    ⚠ चुनी तारीख़ {isoToNice(dateGate.sel)} आज ({isoToNice(todayIso())}) से बहुत पुरानी/आगे की है — शायद 9↔3 जैसी digit गलती हुई है।
                  </div>
                )}
                <div className="text-xs text-slate-500">SAP फ़ाइल किस तारीख़ की बनानी है?</div>
                {/* ★ T91: शीट की तारीख़ संदिग्ध हो तो “मेरी चुनी” primary। */}
                {(() => {
                  const gateImpl91 = !!isDateImplausible(dateGate.sheet);
                  const keepBtn = (
                    <button className={(gateImpl91 ? 'btn-primary' : 'btn-ghost') + ' w-full text-sm'} onClick={() => settleDateGate('keep')}>
                      {gateImpl91 ? '✓ ' : ''}नहीं, मेरी चुनी {isoToNice(dateGate.sel)} से ही बनाएँ
                    </button>
                  );
                  const fixBtn = (
                    <button className={(gateImpl91 ? 'btn-ghost' : 'btn-primary') + ' w-full text-sm'} onClick={() => settleDateGate('fix')}>
                      शीट की तारीख़ पर ठीक करें — {isoToNice(dateGate.sheet)}
                    </button>
                  );
                  return gateImpl91
                    ? <div className="space-y-2">{keepBtn}{fixBtn}</div>
                    : <div className="space-y-2">{fixBtn}{keepBtn}</div>;
                })()}
              </>
            ) : (
              <>
                <div className="text-sm text-slate-600 leading-relaxed bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  ☑ चुनी तारीख़: <b>{isoToNice(dateGate.sel)}</b>
                </div>
                <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 leading-relaxed">
                  {dateGate.selBad?.why === 'future'
                    ? `⚠ यह तारीख़ आज (${isoToNice(todayIso())}) से आगे की है — कल की शीट चुनी गई लगती है।`
                    : `⚠ यह तारीख़ आज (${isoToNice(todayIso())}) से ${dateGate.selBad?.days ?? '?'} दिन पुरानी है — शायद 9↔3 जैसी digit गलती या ग़लत महीना चुना गया है।`}
                </div>
                <button className="btn-primary w-full text-sm" onClick={() => settleDateGate('keep')}>
                  फिर भी इसी तारीख़ से जारी रखें
                </button>
              </>
            )}
            <button className="w-full text-xs text-slate-500 underline underline-offset-2 py-1" onClick={() => settleDateGate('cancel')}>
              रद्द करें — मैं ऊपर तारीख़ बदलूँगा
            </button>
          </div>
        </div>
      )}

      {/* ★ TIER75: बाकी भागों का background progress — upload चालू रहता है */}
      {bgScan && !ocrLoading && (
        <div className="fixed bottom-3 left-3 right-3 z-40 bg-teal-800 text-white text-xs rounded-xl px-3 py-2 shadow-lg flex items-center gap-2">
          <div className="w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin shrink-0" />
          <span>भाग {bgScan.done + 1}/{bgScan.total} ({bgScan.label}) पीछे पढ़ा जा रहा है — पूरे हुए {bgScan.done} भाग अभी ERP पर upload कर सकते हैं।</span>
        </div>
      )}

      {/* ── OCR loading overlay ── */}


      {/* ── preview modal ── */}
      {preview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-bold text-slate-800">📄 SAP Upload File तैयार</div>
                <div className="text-xs text-slate-500 mt-0.5">{preview.filename}</div>
              </div>
              <button className="btn-ghost text-xs" onClick={() => setPreview(null)}>✕</button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="border rounded-lg p-2 bg-slate-50">
                <div className="font-bold text-slate-800 text-base">{preview.rowCount}</div>
                <div className="text-slate-500">rows (readings)</div>
              </div>
              <div className="border rounded-lg p-2 bg-slate-50">
                <div className="font-bold text-slate-800 text-base">{preview.hourCount}</div>
                <div className="text-slate-500">घंटे शामिल</div>
              </div>
              <div className="border rounded-lg p-2 bg-slate-50">
                <div className="font-bold text-slate-800 text-base">{stats.missing}</div>
                <div className="text-slate-500">cells खाली (skip)</div>
              </div>
            </div>

            <div className="border rounded-lg overflow-hidden">
              <div className="bg-slate-100 px-3 py-1 text-[10px] font-semibold text-slate-600">फ़ाइल preview (पहली 4 lines)</div>
              <pre className="p-3 text-[9px] leading-relaxed overflow-x-auto text-slate-700 whitespace-pre">
{preview.firstLines.join('\n')}
              </pre>
            </div>

            <div className="text-[11px] text-slate-500 bg-teal-50 border border-teal-100 rounded-lg p-2 leading-relaxed">
              <b>अगला कदम:</b> Share करें → PC पर रखें → SAP Logon → <i>Measuring Point &amp; Counter Reading</i> →
              Select upload file में यह .txt चुनें → <i>Text (TAB Delimited)</i> → Execute।
            </div>

            <div className="flex flex-wrap gap-2 pt-1">
              <button className="btn-primary text-sm flex-1" onClick={confirmShare} disabled={busy}>
                {busy ? '⏳ बना रहा है…' : '📤 Save + Share करें'}
              </button>
              <button className="btn-ghost text-sm" onClick={copyText}>📋 Copy</button>
            </div>
          </div>
        </div>
      )}

      {/* ── toast ── */}
      {toast && (
        /* ★ T90: tap करने पर बंद — लंबी OCR-error रिपोर्ट स्क्रीन पर चिपकी
           रहती थी और नीचे के बटन/मोडल ढक देती थी। */
        <div onClick={() => setToast(null)} className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 max-w-[94vw] cursor-pointer">
          <div className={
            'px-4 py-2.5 rounded-xl shadow-lg text-xs leading-relaxed border ' +
            (toast.kind === 'error'
              ? 'bg-rose-50 border-rose-300 text-rose-800'
              : 'bg-white border-slate-200 text-slate-700')
          }>
            {toast.msg}
          </div>
        </div>
      )}
    </div>
  );
}

/* helper: grid (with {v,s} cells) → plain values grid */
function gridToValues(grid) {
  const out = {};
  for (const [h, row] of Object.entries(grid || {})) {
    out[h] = {};
    for (const [key, cell] of Object.entries(row || {})) {
      if (cell && cell.v !== '' && cell.v !== null && cell.v !== undefined) out[h][key] = cell.v;
    }
  }
  return out;
}

import {compactRemarksPrompt} from './ocrCompactPrompts.js';
import {validateRemarksTimes,tripsFromRemarksTimeline,excludeTripsInsideComplex} from './remarksTimeGuard.js';
import {normalizeRemarksTimeRows,isAlarmTimestamp} from './remarksTimelineNormalization.js';
/* ============================================================
   LOGSHEET REMARKS PARSER — "LogsheetRemarksParser"
   ------------------------------------------------------------
   Reads the handwritten टिप्पणी/REMARKS section of the daily
   logsheet photo and turns the operators' cursive fault notes
   into STATE-READY duration data for SupplyPosition.jsx.

   Operational grammar (taught by the owner, 03-Sep-2026; fault-type
   granularity refined 04-Sep-2026 — a trip is NEVER generic;
   real-world edge cases added 04-Sep-2026 evening — the 4 Strict
   Directives from the owner's fresh logsheet review):
     • TRIP      — the operator notes WHICH relay flag operated, and
                   that flag IS the tripping class (3 distinct boxes
                   in SupplyPosition / 3 distinct columns in the
                   Monthly Tripping Report):
                     "tried O/C" / "OC flag"   → faultType 'oc'
                     "tried E/F" / "EF flag"   → faultType 'ef'
                     "O/C & E/F" / both flags  → faultType 'ocef'
                   "AT-08:03 33kV feeder tripped on O/C …
                   AT-08:13 attempted to close; it HELD" →
                   duration = trip→held (10 min). If the re-close
                   never holds it is a BREAKDOWN, not a trip. A trip
                   whose relay flag is unreadable is DROPPED — we
                   never guess a fault class.
     • BREAKDOWN — trip that never re-closes (or a surge/jerk trip
                   the operator marked as breakdown). Duration =
                   feeder's FIRST trip of the episode → supply
                   restored (S/D returned) → faultType 'bd' ONLY
                   when NO S/D was taken for the repair.
     • B/D+S/D — the COMMON cascade: trip → re-close FAILED
                   (flagged B/D) → S/D then taken for the repair →
                   supply restored. faultType 'bdsd' (the register's
                   combined B/D+S/D class — NOT plain sd). One event,
                   FIRST trip → final restoration.
     • DAY-START & BREAKER RULES (owner, 03-Oct-2026 — 29-09 sheet
     review): an S/D RETURN is the END of an outage, never its
     start; an outage with no start entry on the day began at
     00:00; a direct S/D on an already-dead feeder (no breaker-
     open remark) counts B/D from 00:00 to the taken time; the
     S/D ends when the BREAKER is put back (or the day does);
     Trip+B/D+S/D of one outage always SUM to the full window.
   • SHUTDOWN  — "AT-13:15 S/D taken … AT-15:50 S/D returned" →
                   faultType 'sd', duration = taken→returned (155).
                   PLAIN sd ONLY when the feeder was running before
                   the S/D (maintenance etc.) — no breakdown, no
                   failed trip.
     • ROSTERING — joint-roasting maintenance window on the feeder
                   ("AT-09:00 roasting … AT-12:30 done"), या ★ T79
                   UFR trip (grid load-shed) → faultType 'roasting'.
                   Lands in bdMinutes with the Rostering dropdown,
                   exactly like bd/sd. (key अभी भी 'roasting' —
                   legacy records compatible)
     • CAP BANK  — REVERSE LOGIC: "AT-18:10 closed (ON) …
                   AT-21:40 opened (OFF)" → isCapBank=true, we
                   record UPTIME (runMins=210), not downtime.

   THE 4 STRICT DIRECTIVES (owner, 04-Sep-2026 evening — verified
   against 5 fresh operator photos WA0144/46/48/49/50):
     D1 BILINGUAL NLP — operators write Hindi/Devanagari mixed with
        English technical terms ("16:15 बजे 40 MVA T/F का S/D वापस
        हुआ एवं चार्ज किया गया |", "तेज हवा व वर्षा के कारण खोला
        गया"). The models are commanded to read Devanagari natively
        and translate the semantics: बजे→Hrs/Time, खोला गया→
        Opened/Tripped, लगाया गया/चार्ज किया गया→Closed/Hold on,
        वापस हुआ→Returned. "(T)" after a JE/name = TRANSMISSION
        side (Trans End — ref photo 2.jpg: "S/D taken by JE
        Amrendar Kr. Yadav (T)"); the remark quote keeps "(T)"
        verbatim. JS mirrors this with Hindi outage-cause
        detection (detectOutageTypeFromText) so a missed field is
        still caught from the verbatim remark.
     D2 MULTI-FEEDER EXPLOSION — operators group feeders in ONE
        sentence ("16:20 बजे 33 के० गजपुर, बासगाँव ट०, बासगाँव
        ग्रामीण व उनवल फिडर…", "Bansgaon 1st + Tehsil feeder S/D
        Return"). The AI MUST emit ONE JSON object PER feeder
        sharing startTime/endTime/durationMins. JS explodes any
        structured multi-feeder output defensively (array feederId/
        feederIds, '+'/','-joined strings → one event per resolved
        feeder; unresolved fragments drop+warn on the existing
        path). Devanagari conjunction splitting (एवं/व/और) is left
        to the models — a bare-'व' split would shatter every Hindi
        word containing the letter.
     D3 WEATHER & UFR MAPPING — outages are not just technical
        faults. Weather causes (तेज हवा व वर्षा / आंधी / storm /
        heavy rain) → outageType "Emergency Rostering"; "UFR
        Testing" → outageType "Scheduled Rostering". outageType is
        a CAUSE classification (schema-enum'd, voted, graded); the
        faultType still follows the log grammar (usually sd — a
        weather-caused opening with no relay flag is an S/D-class
        rostered outage, NOT a dropped generic trip).
     D4 CASCADING FAULTS — a feeder may trip at T1, fail to hold
        (tried & tripped again, flagged B/D), an S/D is then taken
        at T3 for repair, and supply is finally given back at T4.
        This is ONE continuous downtime event: startTime = the
        INITIAL trip T1, endTime = T4 (final restoration),
        faultType = the combined class — 'bdsd' when a B/D was
        declared AND an S/D then taken (owner fix 05-Sep-2026: the
        register's B/D+S/D selection, never plain sd); 'sd' only
        when an S/D was taken with NO breakdown before it; else
        'bd'. The AI is commanded never to fragment the
        lifecycle; JS additionally merges reader fragments that
        overlap/touch on the same feeder (mergeCascadedEvents) so a
        mis-fragmented read cannot double-count the outage.

   ACCURACY ARCHITECTURE (non-negotiable, same philosophy as the
   readings pipeline):
     1. ALL-GEMINI duo race (★ T94: 3.8 anchor chain ∥ 3.1-pro)
        → per-EVENT consensus. An event seen
        by BOTH readers is CONFIRMED; a single-reader event is kept
        but flagged lowConfidence so the operator opts in.
     2. The AI proposes durationMins, but JS is the AUTHORITY:
        whenever startTime+endTime are present the duration is
        recomputed deterministically in this file (midnight
        crossover safe). AI-math mismatches are flagged, never
        trusted.
     3. Fallback tiers mirror ocr.js: gemini-3.1-pro (15s, 8192
        tokens) → Muse Spark 1.2 (last resort, Google APIs dead) →
        MiMo 2.5 emergency. The parser NEVER throws — a failure
        returns { events: [], __error } so the readings scan that
        runs beside it is never disturbed.

   Wiring (04-Sep-2026 night — DEDICATED CAMERA RESTRUCTURE): the
   parser now runs from Supply Position's OWN OCR camera button
   (📷 OCR Trip/B-D/S-D): photo → crop → parseLogsheetRemarks →
   confirm modal (events opt-in) → Apply persists the confirmed
   events to localStorage[PENDING_REMARKS_EVENTS_KEY] + dispatches
   the REMARKS_EVENTS_EVENT window event; SupplyPosition picks them
   up (live listener, on mount, or on date change — the localStorage
   handoff survives the date flip because only ONE tab is mounted at
   a time) and auto-fills ocMin / efMin / ocefMin / bdMinutes +
   bdType dropdown / cap-bank run hours, after which the existing
   logic routes them to the Daily Register, Max/Min Load, Tripping
   Report and Capacitor Running Hours. The Daily Entry camera
   stopped running this parser (readings-only now — one race, no
   remarks prompt, faster), so neither AI call confuses the two
   log sections.
   ============================================================ */

import { SUPPLY_FEEDERS, SUPPLY_NAME_VARIANTS, stationSupplyFeederId } from '../config/supplyFeeders.js';
import {
  withTimeout,
  geminiVisionJson,
  ocrWithZenModel,
  buildAgentReport,
  agentReportLine,
  getFastQuadPlan,
  getRaceKeyPool,
  raceStartKey,
  KEY_RACE_SIZE,
  GEMINI_MODELS,
  MUSE_SPARK_IN_OCR_FLOW,
  nowMs,
  extractJson,
  APP_VERSION,
  /* ★ T104: रास्ता-रुका मोड + हल्की photo + WebView rescue —
     ocr.js के T104 ब्लॉक जैसा ही इलाज यहाँ भी। */
  reencodeBase64Jpeg,
  googleRouteStrangledRecently,
  clearGoogleRouteStrangled,
  markGoogleRouteStrangled,
  RESCUE_DIET_TIMEOUT_MS,
  WEBVIEW_RESCUE_TIMEOUT_MS,
} from './ocr.js';
/* ★ T102: सुपाबेस रिले (owner idea) + नेट-लेन race-cap —
   ocr.js के T102 ब्लॉक जैसा ही गणित यहाँ। */
import { getRelayMode, relayAvailable, relayGeminiText } from './relayOcr.js';
import { netPlan } from './netLane.js';
import { collectNetInfo } from './scanLog.js';
/* ★ T103: टिप्पणी-camera की गड़बड़ियाँ भी ऐप में + ऑनलाइन दर्ज हों। */
import { recordOcrIssue } from './ocrIssues.js';
import { unavailableGeminiError } from './ocrAvailability.js';
import {openRouterVision,offlineRecognize} from './alternativeOcr.js';
import {getOcrProvider} from './ocr.js';
import {needsComplexRemarksRepair,complexRemarksRepairPrompt,applyComplexStationRules,addLiteralReturnOnlyEvents} from './remarksComplexRepair.js';

/* ── Handoff contract (DailyEntry → SupplyPosition) ──────
   The confirm-modal Apply persists the final events under this
   localStorage key AND dispatches this window event. SupplyPosition
   consumes them when the scan date matches the record being viewed
   (live listener / mount / date change), then clears the pending
   entry — exactly-once, and a re-scan of the same sheet can never
   double because the patch SETs totals rather than adding. */
export const PENDING_REMARKS_EVENTS_KEY = 'pendingRemarksEvents';
export const REMARKS_EVENTS_EVENT = 'substation:remarks-events';

/* ── Event type vocabulary ────────────────────────────────
   THE 4 TRIP CLASSES (owner spec 04-Sep-2026 + ★ T80 UFR 05-Oct-2026)
   — a trip is never generic; the relay flag that operated decides
   which of the SupplyPosition duration boxes (and which Monthly
   Tripping Report column) the event belongs to:
     oc   — over-current trip (re-closed)          → ocMin
     ef   — earth-fault trip (re-closed)           → efMin
     ocef — combined O/C & E/F trip (re-closed)    → ocefMin
     ufr  — ★ T80: under-frequency-relay trip      → ufrMin
            (feeder खुद तो trip ही हुई है — Trip में गिनती, बस
            फ्लैग O/C, E/F या O/C & E/F नहीं; Trans End +
            register remark "Tripped due to UFR trip")
   Non-trip major-downtime classes (all land in bdMinutes — the
   bdType toggle distinguishes them; owner taxonomy 05-Sep-2026,
   ★ T79 rename: S/D · B/D+S/D · Rostering):
     sd       — shutdown (S/D taken → S/D returned) — toggle 'sd'
     bd       — breakdown (trip never re-closed; always completes
                via an S/D) — toggle 'bdsd'
     roasting — ROSTERING (UI label) — joint-roasting maintenance
                window (★ T80: UFR trip अब यहाँ नहीं — अपनी
                'ufr' trip class में गया)
   cap — capacitor bank ON→OFF period (recorded as UPTIME). NOT a
   fault: this value is reserved for the cap_bank feeder row only. */
export const FAULT_TYPES = ['oc', 'ef', 'ocef', 'ufr', 'bd', 'bdsd', 'sd', 'roasting', 'cap'];

/* ── Outage-cause vocabulary (Directive 3, owner 04-Sep-2026) ──
   Outages are not just technical faults — there are natural causes
   and system tests. The CAUSE is classified alongside faultType:
     "Emergency Rostering"  — weather-caused outage (तेज हवा व
                             वर्षा / आंधी / storm / heavy rain —
                             verified on WA0146: "S/D taken to heavy
                             Rain and wind")
     "Scheduled Rostering"  — UFR Testing (verified on WA0150:
                             "ट्रांस व चार्ज फीडर पर UFR Testing")
   Normal technical faults carry outageType null/absent. This is a
   CAUSE classification only — the downtime still lands in the
   faultType's box (usually bdMinutes/sd), and the badge is shown
   in the confirm modal so the operator can audit it. */
export const OUTAGE_TYPES = ['Emergency Rostering', 'Scheduled Rostering'];

/* Synonyms the models may emit (Zen path has no schema enum) —
 * normalised through normKey before comparison. */
const OUTAGE_SYNONYMS = {
  'Emergency Rostering': [
    'emergency rostering', 'emergency roster', 'weather', 'storm',
    'heavy rain', 'heavy wind', 'wind and rain', 'rain and wind',
    'havy rain', 'तेज हवा व वर्षा', 'आंधी', 'तूफान', 'वर्षा',
  ],
  'Scheduled Rostering': [
    'scheduled rostering', 'scheduled roster', 'ufr', 'ufr testing',
    'ufr test', 'यूएफआर',
  ],
};

/** Canonicalise a model-emitted outageType. null for normal
 * faults (absent/unknown values never become a rostering class). */
export function normalizeOutageType(raw) {
  if (raw === null || raw === undefined) return null;
  const k = normKey(raw);
  if (!k) return null;
  for (const [t, syns] of Object.entries(OUTAGE_SYNONYMS)) {
    if (syns.map(normKey).includes(k)) return t;
  }
  return null;
}

/* Directive 1+3 backstop: even when the model omits the outageType
 * field, the verbatim remark still carries the cause words. Scan
 * the ORIGINAL text (case-insensitive; Devanagari kept as written).
 * UFR wins over weather — a UFR test window is scheduled even if
 * the remark also mentions the rain it was performed in. */
const UFR_TEXT_RE = /\bufr\b|यूएफआर/i;
const WEATHER_TEXT_RE = /आंधी|आँधी|तेज\s*हवा|वर्षा|तूफान|storm|heavy\s*rain|havy\s*rain|rain\s*(?:and|&|व)\s*wind|wind\s*(?:and|&|व)\s*rain|bad\s*weather/i;

/** Detect the outage cause from the verbatim remark text.
 * @returns {'Emergency Rostering'|'Scheduled Rostering'|null} */
export function detectOutageTypeFromText(text) {
  const s = String(text || '');
  if (!s) return null;
  if (UFR_TEXT_RE.test(s)) return 'Scheduled Rostering';
  if (WEATHER_TEXT_RE.test(s)) return 'Emergency Rostering';
  return null;
}

/* ── ★ T80 — UFR TRIP rule (owner directive 05-Oct-2026, v2) ──
   ★ T79 में UFR trip को ROSTERING गिना गया था — owner ने उसे बदला:
   "फीडर तो UFR के trip होते ही trip हो रहा है — ये TRIP में ही गिना
   जाए, Rostering में नहीं। बस फ्लैग O/C, E/F या O/C & E/F नहीं होना
   चाहिए। ऐसा होना चाहिए: (Trans End + remark 'Tripped due to UFR
   trip')"। ऐसा event:
     • faultType 'ufr' — चौथी TRIP class (ufrMin box + UFR count,
       Tripping Report का UFR column) — Trip family में गिनती होती
       है, B/Rostering में नहीं
     • Trans End (UFR transmission side से खुलती है)
     • register remark: "Tripped due to UFR trip"
   UFR TESTING (planned test window) इससे अलग है — वह पहले की तरह
   S/D + Scheduled Rostering badge रहता है। */
const UFR_TRIP_RE = /\bufr\b|यूएफआर/i;
const UFR_TEST_RE = /\bufr\s*(testing|test)\b|यूएफआर\s*(टेस्ट|परीक्षण)/i;
const TRIP_WORD_RE = /trip|trifed|ट्रिप|त्रिप|खुल\s*गया|खोला\s*गया|open(?:ed)?\b/i;
/** ★ T79: UFR TRIP — did the under-frequency relay actually OPEN the
 *  feeder? (UFR Testing windows return false — different path.)
 *  @returns {boolean} */
export function detectUfrTrip(text) {
  const s = String(text || '');
  if (!s) return false;
  if (UFR_TEST_RE.test(s)) return false;
  return UFR_TRIP_RE.test(s) && TRIP_WORD_RE.test(s);
}

/* ── Restoration-end vocabulary + SHORT-REMARK codes (owner spec,
   05-Sep-2026) ──
   The office register keeps remarks SHORT — instead of writing
   everything in details, every fault event gets a STANDARD code:
     O/C Trip Dist End · O/C Trip Transco End
     E/F Trip Dist End · E/F Trip Transco End
     O/C & E/F Trip Dist End · O/C & E/F Trip Transco End
     S/D taken by JE Dist End · S/D taken by JE (T)
   Restoration end = WHERE supply came back:
     dist    — DISTRIBUTION end (our own 33KV breaker) — the
               DEFAULT, it happens almost every time
     transco — TRANSMISSION end (rare) — signalled by "(T)"
               after the JE's/name ("S/D taken by JE Amrendar Kr.
               Yadav (T)") or the words Transco / Trans End /
               Transmission. "(T)" = the operator's transmission
               marker and stays verbatim in the remark quote.
   JS resolves the end into event.restorationEnd and derives
   event.shortRemark, so every consumer (panel, print, AppSavy
   push, bridge copy) sends the SAME short code. The verbatim
   remark stays on the event for operator verification — the AI
   quote is evidence, the short code is the register language.
   NOTE: transformers never match — "T/F"/"transformer" are not
   transmission markers (the regex is word-bounded). */
export const RESTORATION_ENDS = ['dist', 'transco'];

const TRANSCO_TEXT_RE = /\(\s*T\s*\)|\btransco\b|\btrans(?:mission)?[\s.\-]*(?:end|side)\b|\btransmission\b|ट्रांसमिशन|ट्रांसको|ट्रांस[\s.]*ए(?:ं|ण्)ड/i;

/** Detect the transmission-side marker from the verbatim remark text.
 * @returns {'transco'|null} null = no marker (caller keeps 'dist'). */
export function detectRestorationEndFromText(text) {
  return TRANSCO_TEXT_RE.test(String(text || '')) ? 'transco' : null;
}

/** Canonicalise a model-emitted restorationEnd (synonyms for the
 * Zen path, which has no enum enforcement). null when unknown —
 * the caller back-fills from the remark text, then 'dist'. */
export function normalizeRestorationEnd(raw) {
  if (raw === null || raw === undefined) return null;
  const k = normKey(raw);
  if (!k) return null;
  if (k === 'dist' || k === 'd' || k === 'distribution' || k === 'distend') return 'dist';
  if (k === 'transco' || k === 'trans' || k === 'transmission' || k === 'transend' || k === 't') return 'transco';
  return null;
}

/** Owner's standard short-remark codes. bd keeps the same shape
 * ("B/D Dist End" — not in the owner's list, same convention);
 * roasting likewise. cap-bank events carry no outage remark
 * (internal register data) → null.
 * PRIORITY: a (T)/Transco marker in the verbatim remark ALWAYS
 * wins over the field — the operator's handwriting is ground
 * truth; the model's restorationEnd is its opinion.
 * @param {object} ev canonical event (restorationEnd + remark used)
 * @returns {string|null} */
const TRIP_SHORT_LABELS = { oc: 'O/C', ef: 'E/F', ocef: 'O/C & E/F' };

export function canonicalShortRemark(ev) {
  if (!ev || ev.isCapBank) return null;
  const ft = ev.faultType;
  const transco = ev.restorationEnd === 'transco' ||
    detectRestorationEndFromText(ev.remark) === 'transco';
  switch (ft) {
    case 'oc': case 'ef': case 'ocef':
      return `${TRIP_SHORT_LABELS[ft]} Trip ${transco ? 'Transco End' : 'Dist End'}`;
    case 'ufr':
      /* ★ T80: owner का exact register remark — Trans End info
         restorationEnd field में है (restoration code उसी से बनता
         है: "Restored Transco End") */
      return 'Tripped due to UFR trip';
    case 'sd':
      return transco ? 'S/D taken by JE (T)' : 'S/D taken by JE Dist End';
    case 'bd':
      return transco ? 'B/D Transco End' : 'B/D Dist End';
    case 'bdsd':
      return transco ? 'B/D+S/D Transco End' : 'B/D+S/D Dist End';
    case 'roasting':
      /* ★ T79 rename: office word is ROSTERING (misspelling fixed) */
      return transco ? 'Rostering Transco End' : 'Rostering Dist End';
    default:
      return null;
  }
}

/** Short remark for the RESTORATION form (AppSavy control 151623) —
 * same vocabulary: WHERE supply came back from. */
export function canonicalRestorationRemark(ev) {
  if (!ev) return null;
  const transco = ev.restorationEnd === 'transco' ||
    detectRestorationEndFromText(ev.remark) === 'transco';
  return transco ? 'Restored Transco End' : 'Restored Dist End';
}

/* Fault-type synonyms the models are instructed (and known) to
   emit — normalised here so a stray "O/C", "B/D" or "roasting"
   still lands. A GENERIC "trip"/"tripping" is deliberately NOT a
   synonym of anything → the event is dropped + warned (never
   guess a fault class). */
const FAULT_SYNONYMS = {
  oc:   ['oc', 'o/c', 'o-c', 'over current', 'overcurrent', 'over load', 'overload'],
  ef:   ['ef', 'e/f', 'e-f', 'earth fault', 'earthfault', 'earth-fault'],
  ocef: ['ocef', 'oc+ef', 'oc&ef', 'oc/ef', 'oc and ef', 'oc ef', 'o/c&e/f', 'o/c+e/f'],
  /* ★ T80: UFR trip की अपनी trip class — model 'ufr' भी कह सकता है */
  ufr:  ['ufr', 'ufr trip', 'ufr tripped', 'tripped due to ufr', 'under frequency',
         'underfrequency', 'under-frequency', 'यूएफआर'],
  bd:   ['bd', 'b/d', 'b-d', 'breakdown', 'break down'],
  bdsd: ['bdsd', 'bd+sd', 'bd&sd', 'bd and sd', 'breakdown+shutdown',
         'breakdown and shutdown', 'bd followed by sd', 'b/d+s/d'],
  sd:   ['sd', 's/d', 's-d', 'shutdown', 'shut down'],
  /* ★ T79: 'roasting' legacy-compatible रहता है (पुराने records) —
     नया शब्द ROSTERING है */
  roasting: ['roasting', 'roast', 'joint roasting', 'roasting of joint', 'roasting of joints', 'रोस्टिंग',
             'rostering', 'roster', 'load rostering', 'रॉस्टरिंग'],
  cap:  ['cap', 'capacitor', 'uptime', 'on', 'off', 'run'],
};

/* ── Feeder-ID normalisation ──────────────────────────────
   Cursive feeder names arrive mangled ("Cloyedl Edabli",
   "Bansdih TehsiD", "lineU feedn"). Map them to the canonical
   SUPPLY_FEEDERS ids. Ambiguous names ("बाँसगाँव" alone, a bare
   "10MVA") resolve to NULL — we never guess a feeder, because a
   duration on the wrong feeder is worse than a dropped event. */
const FEEDER_ALIASES = {
  goyal_edibles:  ['goyal edibles', 'goyal edible', 'goyal', 'गोयल', 'गोयल एडिबल'],
  bansgaon_tehsil: ['bansgaon tehsil', 'tehsil', 'तहसील', 'बाँसगाँव तहसील', 'बांसगांव तहसील'],
  bansgaon_1st:   ['bansgaon 1st', 'bansgaon grameen', 'bansgaon rural', 'bansgaon gramim',
                   'grameen', 'gramin', 'ग्रामीण', 'बाँसगाँव ग्रामीण', 'बांसगांव ग्रामीण'],
  gajpur:         ['gajpur', 'gaipur', 'gaypur', 'गजपुर', 'गाजपुर', 'गाइपुर', 'गैपुर'],
  unwal:          ['unwal', 'unval', 'उनवाल', 'उनवल'],
  '10mva_1st':    ['10 mva 1st', '10mva 1st', 'transformer 1st', 't f 1st', 'tf 1st'],
  '10mva_2nd':    ['10 mva 2nd', '10mva 2nd', 'transformer 2nd', 't f 2nd', 'tf 2nd'],
  cap_bank:       ['capacitor bank', 'cap bank', 'संधारित्र', 'capacitor'],
};

const normKey = (s) => String(s ?? '')
  .toLowerCase()
  .replace(/33\s*k?v?\b/g, ' ')
  .replace(/\bkv\b/g, ' ')
  .replace(/[^a-z0-9\u0900-\u097F]+/g, '');

/** Canonical alias lists, longest-first so "goyal edibles" beats
 * "goyal" when both could match. */
const ALIAS_LOOKUP = (() => {
  const rows = [];
  for (const f of SUPPLY_FEEDERS) {
    const keys = [f.id, f.name, ...(FEEDER_ALIASES[f.id] || [])].map(normKey);
    rows.push({ feeder: f, keys });
  }
  // Longest keys first (more specific aliases win ties).
  for (const r of rows) r.keys.sort((a, b) => b.length - a.length);
  rows.sort((a, b) => (b.keys[0] || '').length - (a.keys[0] || '').length);
  return rows;
})();

/**
 * Map ANY handwritten / model-emitted feeder reference onto a
 * canonical SUPPLY_FEEDERS entry.
 * @returns {{id, name, isCapBank}|null} null = unrecognised or
 *          ambiguous (caller drops the event + warns).
 */
export function normalizeFeederId(raw) {
  if (raw === null || raw === undefined) return null;
  raw=String(raw).replace(/ब[ााँं]*सग[ााँं]*व\s*[तट][०॰.]/g,'बांसगांव तहसील').replace(/ब[ााँं]*सग[ााँं]*व\s*ग्रा[०॰.]/g,'बांसगांव ग्रामीण');
  if(/10\s*mva/i.test(raw)){const roman=/(?:t\s*\/?\s*f|transformer)\s*[-:]?\s*(ii|i)\b/i.exec(raw);if(roman)return byId(roman[1].toLowerCase()==='ii'?'10mva_2nd':'10mva_1st')}
  const stationId=stationSupplyFeederId(raw);if(stationId)return byId(stationId);
  const k = normKey(raw);
  if (!k) return null;

  // Capacitor bank — explicit, unambiguous, check first.
  if (/capacitor|capbank|संधारित/.test(k)) {
    return SUPPLY_FEEDERS.find(f => f.isCapBank) || null;
  }

  // Bansgaon pair — needs the discriminator; bare "bansgaon" is
  // ambiguous between Tehsil and Grameen → refuse to guess.
  // /tehsi|tahsi/ (not just tehsil) also catches cursive spellings
  // like "TehsiD" that the models emit from handwriting.
  if (/bansgaon|bansdih|bansighat|बाँसगाँव|बांसगांव|बसगाव/.test(k)) {
    if (/tehsil|tahsil|tehsi|tahsi|bansgaonteh|तहसील/.test(k)) return byId('bansgaon_tehsil');
    if (/1st|ist|first|gramin|grameen|rural|ग्रामीण/.test(k)) return byId('bansgaon_1st');
    return null; // ambiguous — never guess between the two
  }

  // 10MVA transformers — needs 1st/2nd discriminator.
  if (/10mva|transformer|tf\d|10mva\d/.test(k) || /\btf\b/.test(k)) {
    if (/2nd|ii|second|दूसरा/.test(k)) return byId('10mva_2nd');
    if (/1st|ist|first|पहला/.test(k)) return byId('10mva_1st');
    return null; // ambiguous transformer number
  }

  // Exact id / name / alias containment (both directions, with a
  // minimum-length guard so fragments like "go" never match).
  for (const row of ALIAS_LOOKUP) {
    for (const key of row.keys) {
      if (key.length >= 4 && (k === key || k.includes(key) || key.includes(k))) {
        return row.feeder;
      }
    }
  }
  return null;
}

function byId(id) {
  return SUPPLY_FEEDERS.find(f => f.id === id) || null;
}

/* ── Time helpers — JS math is the AUTHORITY ───────────── */

/** AUDIT FIX (04-Sep-2026, MEDIUM): the largest raw negative gap that
 *  is still plausibly a TRANSPOSED start/end pair rather than a real
 *  midnight crossing. Genuine crossings start near 23:xx and end near
 *  00:xx, so their raw gap is huge (-1400+); a swapped pair is off by
 *  minutes. 30 min covers every observed OCR transposition
 *  (10:45 vs 10:43, 21:05 vs 20:58) without eating real crossings. */
const TRANSPOSITION_MAX = 30;

/**
 * Lenient "AT-08:03" / "8.03" / "0830" / "8:3" → canonical
 * "HH:MM" (24h). Returns null when unparseable.
 */
export function normalizeTimeOfDay(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^at[-\s:]*/, '').replace(/[.\u0964]/g, ':').replace(/\s+/g, '');
  if (/^\d{1,2}:\d{1,2}$/.test(s)) {
    const [h, m] = s.split(':').map(Number);
    if (h > 24 || m > 59) return null;
    // AUDIT FIX (04-Sep-2026, LOW): the check was `h > 24`, so h = 24
    // slipped through and "24:30" was accepted as a real time. Only
    // "24:00" (= midnight) is valid and normalises to "00:00".
    if (h === 24) return m === 0 ? '00:00' : null;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  if (/^\d{3,4}$/.test(s)) {
    const m = Number(s.slice(-2));
    const h = Number(s.slice(0, -2));
    if (h > 24 || m > 59) return null;
    if (h === 24) return m === 0 ? '00:00' : null; // "2400"→00:00, "2405"→null
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  return null;
}

/* ★ TIER78 (owner rule 03-Oct-2026): an outage still open at day
   end carries endTime "24:00" — the 1440th minute. The plain
   normaliser folds 24:00 to 00:00 (a generic time), which would
   make a full-day event (00:00→24:00) compute as 0 minutes; the
   END-side normaliser keeps the day-end marker so diffMinutes
   and eventInterval measure up to 1440. */
export function normalizeEndTimeOfDay(raw) {
  const t = normalizeTimeOfDay(raw);
  if (t === '00:00') {
    const s = String(raw ?? '').trim().toLowerCase()
      .replace(/^at[-\s:]*/, '').replace(/[.\u0964]/g, ':').replace(/\s+/g, '');
    if (s === '24:00' || s === '2400') return '24:00';
  }
  return t;
}

/**
 * Minutes between two HH:MM times. MIDNIGHT CROSSOVER SAFE: an
 * end earlier than the start means the event crossed midnight
 * (23:50 → 00:10 = 20 min, not -1430). Returns null if either
 * side is unparseable.
 *
 * AUDIT FIX (04-Sep-2026, MEDIUM): NOT every negative interval is a
 * midnight crossover. OCR routinely transposes the start/end pair
 * (10:45 vs 10:43); the old code turned that -2 into 1438 minutes
 * and — because JS math is the AUTHORITY — silently overrode the
 * AI's correct duration with 23h58m. A SMALL negative gap (≤30 min)
 * is now a suspected transposition → null (unknown); the caller
 * flags the event (timeSwapSuspected) instead of guessing. Genuine
 * midnight crossings keep their large negative raw gap and still
 * resolve correctly. d === 0 (start == end) returns 0 — the caller
 * flags zeroDuration so the operator verifies it.
 */
export function diffMinutes(start, end) {
  const a = normalizeTimeOfDay(start);
  /* ★ TIER78: end "24:00" = the 1440th minute (day-end), NOT a
     midnight-00:00 of the next day — 00:00→24:00 must be 1440. */
  const b = normalizeEndTimeOfDay(end);
  if (!a || !b) return null;
  const [ah, am] = a.split(':').map(Number);
  const [bh, bm] = b.split(':').map(Number);
  const d = (bh * 60 + bm) - (ah * 60 + am);
  if (d === 0) return 0;                              // start == end — caller flags it
  if (d < 0 && d >= -TRANSPOSITION_MAX) return null;  // suspected swapped pair
  if (d < 0) return d + 1440;                         // crossed midnight
  return d;
}

function normalizeFaultType(raw, isCapBank) {
  if (isCapBank) return 'cap';
  const k = normKey(raw);
  if (!k) return null;
  for (const [type, syns] of Object.entries(FAULT_SYNONYMS)) {
    if (type !== 'cap' && syns.map(normKey).includes(k)) return type;
  }
  return null;
}

/* ── Event normalisation (strict) ───────────────────────── */

const numOr = (a, b) => {
  for (const v of [a, b]) {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0 && n <= 1440) return Math.round(n);
  }
  return null;
};

/**
 * Validate + canonicalise ONE raw model event.
 * JS RECOMPUTES the duration whenever both times exist — the AI's
 * durationMins is only a fallback (and a cross-check: a mismatch
 * sets durationMismatch for the warning banner).
 *
 * Directives 1+3 (04-Sep-2026 evening): the event also carries the
 * CAUSE classification — outageType, resolved from the model field
 * and back-filled from the verbatim Hindi/English remark. A
 * weather/UFR-caused outage whose faultType is missing or generic
 * is an S/D-class rostered outage (faultType 'sd'), NOT a dropped
 * guess — the cause is explicit in the log, so the classification
 * is never a guess.
 * @returns canonical event object or null (unusable → caller
 *          drops it and records a warning).
 */
export function normalizeRemarkEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const feeder = normalizeFeederId(ev.feederId ?? ev.feeder ?? ev.feederName);
  if (!feeder) return null;
  const isCapBank = feeder.isCapBank || ev.isCapBank === true;
  // ★ FIX L1 (05-Sep-2026 audit): cause-detection पहले 120-char TRUNCATED
  // remark पर चलता था — लंबी remark के अंत में मौजूद मौसम/UFR शब्द (जब
  // model ने outageType field नहीं दिया) miss हो जाते थे और वीथी-कारण
  // outage generic बन जाता था। अब detection FULL text पर; slice(0,120)
  // सिर्फ storage/display के लिए है।
  const remarkFull = String(ev.remark || '').trim();
  const remark = remarkFull.slice(0, 120);
  let outageType = isCapBank
    ? null
    : (normalizeOutageType(ev.outageType) || detectOutageTypeFromText(remarkFull));
  /* ★ T80 UFR-TRIP v2: feeder खुद trip हुई है → चौथी TRIP class
     'ufr' (Trip में गिनती, Rostering/B-D में नहीं), Trans End,
     register remark "Tripped due to UFR trip"। Model चाहे कुछ भी
     कहे — वास्तविक UFR trip वाले event की classification यहीं fix
     होती है (backstop)। */
  const ufrTrip = !isCapBank && detectUfrTrip(remarkFull);
  let faultType = normalizeFaultType(ev.faultType, isCapBank);
  if (ufrTrip) {
    faultType = 'ufr';
    outageType = null; // Actual relay trip is not a planned UFR test window.
  } else if (!faultType && !isCapBank && outageType) {
    // D3: rostered outage with no relay flag — S/D-class, not a guess.
    faultType = 'sd';
  }
  if (!faultType) faultType = 'unknown'; // Keep identified feeder/time for operator classification.

  const startTime0 = normalizeTimeOfDay(ev.startTime);
  /* ★ TIER78: "24:00" (still open at day end) survives here so the
     recomputed duration runs to the 1440th minute. */
  const endTime0 = normalizeEndTimeOfDay(ev.endTime);
  /* ★ T107a (owner rule 15-Oct-2026) JS BACKSTOP — AI भूले तो भी:
     (1) शटडाउन/BD-family जिसका startTime लिखा है पर endTime नहीं →
         endTime = "24:00" (दिन के अंत तक गिनती);
     (2) सिर्फ़ वापसी लिखी है (startTime नहीं) → startTime = "00:00"
         (आधी रात से गिनती)। Flags वहीं रहते हैं जहाँ शुरू थे —
     startAssumedMidnight / endAssumedDayEnd दोनों review UI और
     evidence में दिखते हैं। */
  let startTime = startTime0;
  let endTime = endTime0;
  let startAssumedMidnight = false;
  let endAssumedDayEnd = endTime==='24:00'&&!!(ev.endAssumedDayEnd||ev.stationDayEnd||ev.timeEvidenceRule==='station-open-bd-sd-day-end');
  if (!isCapBank && BD_FAMILY.has(faultType)) {
    if (!endTime && startTime) { endTime = '24:00'; endAssumedDayEnd = true; }
    else if (!startTime && endTime) { startTime = '00:00'; startAssumedMidnight = true; }
  }
  const aiMins = numOr(ev.durationMins, ev.runMins);

  // Short-remark dimension (owner spec 05-Sep-2026): the (T)/Transco
  // marker in the VERBATIM text wins (handwriting = ground truth),
  // then the model field, then 'dist' default. cap-bank rows carry
  // no restoration end.
  const restorationEnd = isCapBank
    ? null
    : (detectRestorationEndFromText(remarkFull) ||
       /* ★ T79/T80: UFR trip खुलती है TRANSMISSION end से — Trans End
          default (explicit text marker हो तो वही जीतता है) */
       (ufrTrip ? 'transco' : null) ||
       normalizeRestorationEnd(ev.restorationEnd) || 'dist');

  let mins = null;
  let durationFromTimes = false;
  let durationMismatch = false;
  let timeSwapSuspected = false;
  if (startTime && endTime) {
    mins = diffMinutes(startTime, endTime);
    if (mins === null) {
      // AUDIT FIX (MEDIUM): end < start by ≤30 min = suspected
      // transposed times, NOT a midnight crossover. The duration from
      // the times is UNKNOWN — the AI's number (when present) is the
      // only remaining evidence, so it survives as a FALLBACK (not a
      // recompute) and the event carries timeSwapSuspected for the
      // panel warning badge. No AI duration → dropped + warned by
      // normalizeRemarkEvents (never a guessed 1438).
      timeSwapSuspected = true;
      mins = aiMins;
    } else {
      durationFromTimes = true;
      if (aiMins !== null && aiMins !== mins) durationMismatch = true;
    }
  } else {
    mins = aiMins; // times missing → trust the AI's arithmetic
  }
  if ((mins === null && !(faultType==='unknown'&&startTime)) || mins < 0 || mins > 1440) return null;
  // AUDIT FIX (MEDIUM): start == end silently accepted 0 minutes —
  // now flagged so the operator verifies the photo.
  const zeroDuration = durationFromTimes && mins === 0;

  const canonical = {
    feederId: feeder.id,
    feederName: feeder.name,
    isCapBank,
    faultType,
    requiresFaultChoice: faultType === 'unknown',
    outageType,
    restorationEnd,
    startTime,
    endTime,
    durationMins: isCapBank ? null : mins,
    runMins: isCapBank ? mins : null,
    remark,
    durationFromTimes,
    durationMismatch,
    timeSwapSuspected: timeSwapSuspected || undefined,
    zeroDuration: zeroDuration || undefined,
    aiDuration: aiMins,
    startAssumedMidnight: (startAssumedMidnight||isCapBank&&ev.carryInFromMidnight===true) || undefined,
    ...(isCapBank&&ev.carryInFromMidnight===true&&startTime==='00:00'?{carryInFromMidnight:true}:{}),
    endAssumedDayEnd: endAssumedDayEnd || undefined,
    ...(ev.restorationTimeConfirmed===true?{restorationTimeConfirmed:true}:{}),
  };
  // Derived, never stored twice: the office's short code for this
  // event (display/print/push all read this one field).
  canonical.shortRemark = canonicalShortRemark(canonical) || undefined;
  /* ★ T80: 'ufr' class का register remark canonicalShortRemark के
     'ufr' case से ही आता है — "Tripped due to UFR trip" (owner
     directive 05-Oct-2026) */
  return canonical;
}

/* ── Directive 2 — MULTI-FEEDER EXPLOSION (one-to-many) ── */

/*
 * Operators group feeders in one sentence to save time (verified:
 * "16:20 बजे 33 के० गजपुर, बासगाँव ट०, बासगाँव ग्रामीण व उनवल फिडर…"
 * on WA0149; "Bansgaon 1st + Tehsil feeder S/D Return" on WA0146).
 * The prompt commands the models to emit one object per feeder; this
 * JS layer explodes whatever still arrives joined, so the wiring
 * gives EVERY feeder its own duration box entry:
 *   • feederId as an ARRAY, or a feederIds array → one event each
 *   • a STRING joined by '+', ',', ';' or newlines → split, resolve
 *     each fragment, one event per DISTINCT canonical feeder
 *   • unresolved fragments become their own events → they drop +
 *     warn on the existing normalizeRemarkEvent path (never silent)
 * Devanagari conjunctions (एवं / व / और) are NOT split here — a bare
 * 'व' split would shatter every Hindi word containing the letter;
 * sentence-level conjunction parsing is the models' job.
 */
export function explodeMultiFeederEvent(ev) {
  if (!ev || typeof ev !== 'object') return [];
  const raw = ev.feederId ?? ev.feeder ?? ev.feederName;
  let parts;
  if (Array.isArray(raw)) {
    parts = raw.map((x) => String(x ?? '').trim()).filter(Boolean);
  } else if (Array.isArray(ev.feederIds)) {
    parts = ev.feederIds.map((x) => String(x ?? '').trim()).filter(Boolean);
  } else if (typeof raw === 'string') {
    parts = raw.split(/[+,;\n]+/).map((s) => s.trim()).filter(Boolean);
    if (parts.length <= 1) parts = [raw];
  } else {
    parts = [raw];
  }

  // Resolve every fragment; keep unresolved ones as standalone
  // events so the drop+warn path reports them (never silent).
  // ★ TIER35: 132-side fragments NEVER resolve — the alias
  // containment below would otherwise fold "132kv गजपुर" onto the
  // 33kV गजपुर feeder (k.includes("गजपुर") is true!), which is
  // exactly the wrong-feeder attribution the owner reported. Such
  // fragments ride as unresolved raw text and the pipeline's veto
  // drops them with a countable warning.
  const resolved = [];
  const unresolved = [];
  for (const part of parts) {
    if (is132kvSideEntry(part)) { unresolved.push(part); continue; }
    const f = normalizeFeederId(part);
    if (f) {
      if (!resolved.some((r) => r.id === f.id)) resolved.push(f);
    } else {
      unresolved.push(part);
    }
  }
  // Nothing multi about it (single fragment, resolved or not) →
  // pass the event through untouched (canonical id when known).
  if (parts.length === 1) {
    return resolved.length === 1
      ? [{ ...ev, feederId: resolved[0].id }]
      : [ev];
  }
  if (resolved.length === 0 && unresolved.length > 0) return [ev];

  const out = resolved.map((f) => ({ ...ev, feederId: f.id, feederName: f.name }));
  for (const frag of unresolved) {
    out.push({ ...ev, feederId: frag }); // drops + warns downstream
  }
  return out;
}

/**
 * ★ TIER35 (07-Sep-2026, owner directive — टिप्पणी रजिस्टर upload):
 * 132 kV फीडर्स की trip/S/D/B/D reports "सप्लाई पोजीशन" या
 * "Appsavy" को नहीं जातीं — इसलिए AI को कहा गया है कि वे entries
 * पढ़े भी नहीं। यह JS guard उस rule का दूसरा मोर्चा है: कोई model
 * फिर भी 132-केवी-side का event emit कर दे (feederId में "132" /
 * "132kv गजपुर लाइन" / "40 mva" जैसी चीज़), तो उसे वीटो कर देते
 * हैं — गलत फीडर पर duration भरने से बेहतर है drop + warning।
 * सावधानी: सिर्फ़ feederId पर लागू — किसी पहचाने हुए 33kV फीडर के
 * remark में "132 केवी के कारण" लिखा हो सकता है (वह 33kV का असली
 * event है), remark-आधारित फिल्टर उसे गलत तरीके से मार देगा।
 */
export function is132kvSideEntry(feederId) {
  const k = String(feederId ?? '').toLowerCase().replace(/\s+/g, '');
  if (!k) return false;
  // "132" अंक-मात्र से मैच: 132kv / 132 / १३२ — पर "gajpur" यों नहीं टकराता।
  return /(^|[^0-9])132([^0-9]|$)|१३२/.test(k) || /40mva/.test(k);
}

/**
 * Full normalisation pipeline for ONE model reply (Directive 2):
 * explode multi-feeder events → 132kV-side veto → validate each →
 * cascade-merge (Directive 4) → warnings for everything dropped.
 * @returns {{events: Array, warnings: string[]}|null} null when the
 *          reply is not an array (invalid JSON contract).
 */
export function normalizeRemarkEvents(parsed) {
  // Groq's JSON-object mode wraps the same event array; legacy arrays remain valid.
  if (parsed && !Array.isArray(parsed) && Array.isArray(parsed.events)) parsed = parsed.events;
  if (!Array.isArray(parsed)) return null;
  const events = [];
  const warnings = [];
  let skipped132kv = 0;
  for (const raw of parsed) {
    // ★ TIER35 veto level 1 — BEFORE explode: the alias containment
    // in normalizeFeederId would fold "132kv गजपुर" onto "gajpur",
    // silently converting a 132 kV line event into a 33 kV feeder
    // event. The RAW feederId still carries the 132 marker here.
    if (is132kvSideEntry(raw?.feederId)) {
      skipped132kv++;
      continue;
    }
    for (const frag of explodeMultiFeederEvent(raw)) {
      // ★ TIER35 veto level 2 — AFTER explode: unresolved fragments
      // keep their raw text as feederId (132-side by construction).
      if (is132kvSideEntry(frag?.feederId)) {
        skipped132kv++;
        continue;
      }
      const n = normalizeRemarkEvent(frag);
      if (n) events.push(n);
      else warnings.push(`DROPPED unusable event: ${describeRaw(frag)}`);
    }
  }
  if (skipped132kv > 0) {
    warnings.push(
      `132 kV side की ${skipped132kv} entry छोड़ी गई — वे Supply Position / AppSavy को जाती ही नहीं हैं (owner rule 07-Sep-2026)`
    );
    console.log(`[remarksParser] ${skipped132kv} × 132kV-side entry skipped (कभी AppSavy/Supply Position को नहीं जाती)`);
  }
  return { events: mergeCascadedEvents(events), warnings };
}

/* ── Directive 4 — CASCADING FAULTS lifecycle merge ─────── */

const BD_FAMILY = new Set(['bd', 'bdsd', 'sd', 'roasting']);

const toAbsMin = (t) => {
  /* ★ TIER78: canonical day-end endTime '24:00' → 1440 (a chain
     16:30→24:00 must measure 210, and a full day 0→1440). */
  const n = String(t) === '24:00' ? '24:00' : normalizeTimeOfDay(t);
  if (!n) return null;
  const [h, m] = n.split(':').map(Number);
  return h * 60 + m;
};

/** Midnight-safe [start, end] minute interval of an event.
 *  AUDIT FIX (MEDIUM): a small negative gap (≤30 min) is a suspected
 *  transposed pair — the TRUE interval is unknown, so the event gets
 *  NO interval and can never chain into a cascade merge (it passes
 *  through untouched, flagged timeSwapSuspected). Only a large
 *  negative gap is read as a midnight crossing. */
function eventInterval(ev) {
  const s = toAbsMin(ev.startTime);
  const e = toAbsMin(ev.endTime);
  if (s === null || e === null) return null;
  if (e < s) {
    if (s - e <= TRANSPOSITION_MAX) return null; // suspected swap — cannot chain
    return [s, e + 1440];
  }
  return [s, e];
}

/* Terminal class for a merged cascade (event-level
 * classification — owner fix 05-Sep-2026: a lifecycle that
 * declared a B/D AND then took an S/D is the register's COMBINED
 * class 'bdsd' (the B/D+S/D selection), never a plain 'sd' —
 * plain 'sd' is a shutdown on a running feeder with no breakdown;
 * then roasting; a pure bd survives only when the cascade never
 * mentions an S/D). NOTE: this is the CASCADE merge priority,
 * deliberately independent of the Major-Downtime toggle mapping
 * in remarkEventsToSupplyPatch. */
function terminalFaultType(types) {
  const hasBd = types.includes('bd') || types.includes('bdsd');
  const hasSd = types.includes('sd') || types.includes('bdsd');
  if (hasBd && hasSd) return 'bdsd';
  if (types.includes('sd')) return 'sd';
  if (types.includes('roasting')) return 'roasting';
  return 'bd';
}

/**
 * Merge reader-fragmented cascading faults into SINGLE continuous
 * downtime events (Directive 4). A feeder may trip at T1, fail to
 * hold (flagged B/D), have an S/D taken at T3 and supply finally
 * restored at T4 — the true event is T1→T4, class = terminal.
 *
 * Rule (per feeder, caps excluded): cluster events whose intervals
 * OVERLAP or exactly TOUCH (gap ≤ 0); if the cluster has ≥2 events
 * AND at least one bd/sd/roasting member, collapse it into ONE
 * event: startTime = earliest start (the INITIAL trip), endTime =
 * latest end (final restoration), faultType = terminal class,
 * duration recomputed in JS, cascade flag + parts count for the
 * confirm-modal badge. Clusters without a bd-family member (two
 * overlapping trip reads) and disjoint events pass through
 * untouched — separate trips / separate S/Ds stay separate.
 *
 * MIDNIGHT SAFETY: the chain is built on a circular timeline — the
 * event list is rotated so it starts right after the BIGGEST gap
 * on the 24h clock, then walked with a day-shift that grows by
 * 1440 whenever an event's raw start falls before the chain's
 * start. "23:50 trip → 00:05 B/D → 00:40 restored" therefore
 * chains correctly into one 50-minute event instead of two
 * disjoint-looking fragments sorted 00:05 < 23:50.
 *
 * Runs BOTH per-reader (inside extract, so fragmented readers vote
 * the same shape as well-read ones) and post-vote (catches residual
 * cross-reader fragmentation). Confidence of a merged event = the
 * WEAKEST part (all parts must be confirmed; seenBy = union).
 *
 * EDGE (documented): a trip that genuinely HELD exactly when an
 * S/D was taken would also satisfy the touch rule. The prompt's
 * episode rule ("a successful re-close ENDS the episode") keeps
 * the models from fragmenting that case, and the CASCADE badge +
 * opt-in checkbox in the modal is the operator's audit gate.
 */
export function mergeCascadedEvents(events) {
  const list = (events || []).filter((ev) => ev && ev.feederId);
  const caps = list.filter((ev) => ev.isCapBank);
  const byFeeder = new Map();
  for (const ev of list) {
    if (ev.isCapBank) continue;
    if (!byFeeder.has(ev.feederId)) byFeeder.set(ev.feederId, []);
    byFeeder.get(ev.feederId).push(ev);
  }

  const out = [...caps];
  for (const group of byFeeder.values()) {
    // Events without a usable interval go straight through — they
    // cannot chain.
    const items = group.map((ev) => ({ ev, iv: eventInterval(ev) }));
    const noIv = items.filter((x) => !x.iv).map((x) => x.ev);
    const withIv = items.filter((x) => x.iv);

    for (const cl of clusterChain(withIv)) {
      const parts = cl.items;
      const evs = parts.map((p) => p.ev);
      const hasBd = evs.some((e) => BD_FAMILY.has(e.faultType));
      if (parts.length >= 2 && hasBd) {
        out.push(mergeCascadeCluster(parts));
      } else {
        out.push(...evs);
      }
    }
    out.push(...noIv);
  }

  out.sort((a, b) =>
    String(a.startTime).localeCompare(String(b.startTime)) ||
    a.feederId.localeCompare(b.feederId));
  return out;
}

/** Chain same-feeder intervals on the circular 24h clock (see
 * mergeCascadedEvents docs). Each cluster item carries the event
 * plus its DAY-SHIFT-ADJUSTED [start, end] minutes — comparisons
 * and merge-selection must use the adjusted values so a
 * 23:50→00:40 chain is measured correctly. */
function clusterChain(withIv) {
  if (withIv.length === 0) return [];
  const sorted = [...withIv].sort((a, b) => a.iv[0] - b.iv[0]);
  if (sorted.length === 1) {
    return [{ items: [{ ev: sorted[0].ev, adj: sorted[0].iv }] }];
  }
  // Rotate so the chain starts right after the BIGGEST circular
  // gap — that is the day boundary when the log crosses midnight.
  let bestGap = -Infinity, bestIdx = 0;
  for (let i = 0; i < sorted.length; i++) {
    const next = sorted[(i + 1) % sorted.length];
    const nextStart = i === sorted.length - 1 ? next.iv[0] + 1440 : next.iv[0];
    const gap = nextStart - sorted[i].iv[1];
    if (gap > bestGap) { bestGap = gap; bestIdx = (i + 1) % sorted.length; }
  }
  /* ★ TIER78: rotate ONLY when a REAL discontinuity exists
     (bestGap > 0). A full-day coverage chain (00:00→16:30 +
     16:30→24:00) has zero gaps everywhere — the old code still
     rotated (bestGap 0 ≥ every tie) and read 00:00 as a
     next-day wrap, making the merged event start at 16:30.
     Continuous chains keep the natural earliest-first order;
     genuine midnight crossings keep their large positive boundary
     gap and rotate exactly as before. */
  // 00:00 carry-in and explicit 24:00 day-end belong to this SAME log date.
  // A positive daytime supply gap must not rotate them into a fake overnight
  // cascade touching at midnight (e.g. 00–16:20, then 16:30–24:00).
  const boundedDay = sorted[0].iv[0] === 0 && sorted.some(item => item.iv[1] === 1440);
  const rotated = (!boundedDay && bestGap > 0 && bestIdx !== 0)
    ? [...sorted.slice(bestIdx), ...sorted.slice(0, bestIdx)]
    : sorted;

  const clusters = [];
  let dayShift = 0;
  let cur = null;
  for (const item of rotated) {
    let s = item.iv[0] + dayShift;
    // Raw start before the chain's start ⇒ next-day event (the
    // rotation guarantees earlier raw times belong to the wrap).
    if (cur && s < cur.start) {
      dayShift += 1440;
      s += 1440;
    }
    const e = item.iv[1] + dayShift;
    if (!cur || s > cur.end) {
      cur = { items: [{ ev: item.ev, adj: [s, e] }], start: s, end: e };
      clusters.push(cur);
    } else {
      cur.items.push({ ev: item.ev, adj: [s, e] });
      cur.end = Math.max(cur.end, e);
    }
  }
  return clusters;
}

/** Collapse one cascade cluster into a single continuous event.
 * parts = [{ev, adj: [start, end]}] with day-shift-adjusted
 * minutes — the INITIAL trip and FINAL restoration are selected on
 * the adjusted timeline, so midnight chains pick the right events. */
function mergeCascadeCluster(parts) {
  const evs = parts.map((p) => p.ev);
  let startPart = parts[0], endPart = parts[0];
  for (const p of parts) {
    if (p.adj[0] < startPart.adj[0]) startPart = p;
    if (p.adj[1] > endPart.adj[1]) endPart = p;
  }
  const startEv = startPart.ev;
  const endEv = endPart.ev;
  const faultType = terminalFaultType(evs.map((e) => e.faultType));
  // AUDIT FIX (MEDIUM): the merged duration is measured on the
  // DAY-SHIFT-ADJUSTED timeline (clusterChain already resolved the
  // midnight wrap-around), not by re-running diffMinutes on the raw
  // HH:MM pair — a small raw negative between chain parts would
  // otherwise be misread as a midnight crossover and inflate the
  // merged event by ~24h.
  const mins = Math.max(0, endPart.adj[1] - startPart.adj[0]);

  // Union remark (unique, order preserved) — the badge tooltip and
  // the panel quote show the whole lifecycle.
  const remarks = [];
  for (const e of evs) {
    const r = String(e.remark || '').trim();
    if (r && !remarks.includes(r)) remarks.push(r);
  }

  // Confidence = the weakest part; seenBy = union.
  const seenBy = [...new Set(evs.flatMap((e) => e.seenBy || []))];
  const confirmed = evs.every((e) => e.confirmed);
  const typeSplit = evs.some((e) => e.typeSplit);
  const lowConfidence = evs.some((e) => e.lowConfidence);
  const aiDuration = evs.find((e) => e.aiDuration !== null && e.aiDuration !== undefined)?.aiDuration ?? null;
  // AUDIT FIX (MEDIUM): a suspect part poisons the merged event — the
  // operator must verify the whole lifecycle against the photo.
  const timeSwapSuspected = evs.some((e) => e.timeSwapSuspected);
  const zeroDuration = evs.some((e) => e.zeroDuration);

  const merged = {
    ...startEv,
    faultType,
    outageType: evs.map((e) => e.outageType || null).find(Boolean) || null,
    // Lifecycle end: any part's transco FIELD or any part's (T)
    // marker (raw events skip normalisation) → the whole lifecycle
    // is Transco End.
    restorationEnd: evs.some((e) => e.restorationEnd === 'transco' ||
      detectRestorationEndFromText(e.remark) === 'transco') ? 'transco' : 'dist',
    startTime: startEv.startTime,
    endTime: endEv.endTime,
    durationMins: startEv.isCapBank ? null : mins,
    runMins: startEv.isCapBank ? mins : null,
    remark: remarks.join(' | ').slice(0, 120),
    durationFromTimes: true,
    durationMismatch: aiDuration !== null && aiDuration !== mins,
    timeSwapSuspected: timeSwapSuspected || undefined,
    zeroDuration: zeroDuration || undefined,
    aiDuration,
    cascade: true,
    cascadeParts: evs.length,
    seenBy: seenBy.length ? seenBy : undefined,
    confirmed: confirmed || undefined,
    typeSplit: typeSplit || undefined,
    lowConfidence: lowConfidence || undefined,
  };
  // Re-derive the short code from the TERMINAL class + merged end
  // (any (T) part anywhere → the whole lifecycle is Transco End).
  merged.shortRemark = canonicalShortRemark(merged) || undefined;
  return merged;
}

/* ── Event-level consensus (the remarks "vote") ─────────── */

/*
 * An event's consensus identity = feederId + startTime (+ cap flag).
 * NOTE (fault-granularity vote, 04-Sep-2026): the identity does NOT
 * include faultType. With 3 distinct trip classes (oc / ef / ocef)
 * a single reader misreading the relay flag would otherwise SPLIT
 * one real event into TWO phantom events that land in different
 * duration boxes and double the downtime. The faultType is
 * majority-VOTED inside the bucket instead (like endTime); a split
 * type vote flags the event so the operator double-checks it.
 */
const eventKey = (e) => `${e.feederId}|${e.isCapBank ? 'cap' : 'ft'}|${e.startTime ?? '?'}`;

/** Majority vote over a field of the bucket's votes. Ties break to
 * the earliest-priority vote (iteration order = reader priority,
 * so the anchor wins ties). Returns { value, split }. */
function majorityVote(votes, pick) {
  const counts = new Map();
  for (const v of votes) {
    const val = pick(v.event);
    counts.set(val, (counts.get(val) || 0) + 1);
  }
  let bestVal = pick(votes[0].event);
  let bestN = -1;
  for (const v of votes) {
    const c = counts.get(pick(v.event)) || 0;
    if (c > bestN) { bestN = c; bestVal = pick(v.event); }
  }
  return { value: bestVal, split: counts.size > 1 };
}

/**
 * Merge the surviving readers' event arrays into ONE final list.
 * An event's identity = feederId + startTime (the moment the
 * operator logged it — identical across readers even when
 * end-times drift, and stable when one reader misreads the relay
 * flag oc/ef/ocef).
 *   • faultType  → majority vote (split vote → typeSplit flag)
 *   • endTime    → majority vote (ties break to the anchor reader)
 *   • outageType → majority vote, then back-filled from the merged
 *     remark's Hindi/English cause words (D1+D3 backstop)
 *   • seen by ≥2 readers → confirmed
 *   • seen by 1 reader, OR a split type vote → lowConfidence
 *     (operator opts in / double-checks via the confirm modal)
 *   • duration ALWAYS recomputed from the final times in JS.
 * @param {Array<{tag: string, result: Array}>} readers
 *        priority-ordered; readers[0] is the anchor.
 * @returns {Array} final canonical events, sorted by startTime.
 */
export function voteRemarkEvents(readers) {
  const buckets = new Map(); // key → [{model, event}]
  for (const r of readers || []) {
    for (const ev of (r.result || [])) {
      if (!ev || !ev.feederId) continue;
      const k = eventKey(ev);
      if (!buckets.has(k)) buckets.set(k, []);
      buckets.get(k).push({ model: r.tag, event: ev });
    }
  }

  const multi = (readers || []).length > 1;
  const events = [];
  for (const votes of buckets.values()) {
    const typeVote = majorityVote(votes, (e) => e.faultType);
    const endVote  = majorityVote(votes, (e) => e.endTime ?? null);
    const outageVote = majorityVote(votes, (e) => e.outageType ?? null);
    const restEndVote = majorityVote(votes, (e) => e.restorationEnd ?? null);
    // Owner rule (05-Sep-2026): a (T)/Transco marker in ANY reader's
    // verbatim quote is ground truth and beats every field vote.
    const textTransco = votes.some((v) => detectRestorationEndFromText(v.event.remark) === 'transco');

    const base = votes[0].event; // priority-ordered template
    const ev = {
      ...base,
      faultType: typeVote.value,
      endTime: endVote.value,
      outageType: outageVote.value || detectOutageTypeFromText(base.remark) || null,
      restorationEnd: textTransco ? 'transco' : (restEndVote.value || 'dist'),
      typeSplit: typeVote.split,  // readers disagreed on oc vs ef etc.
      seenBy: votes.map(v => v.model),
    };

    // JS math is the authority — recompute from the FINAL times.
    const jsMins = ev.startTime && ev.endTime ? diffMinutes(ev.startTime, ev.endTime) : null;
    if (jsMins !== null) {
      if (ev.isCapBank) ev.runMins = jsMins;
      else ev.durationMins = jsMins;
      ev.durationFromTimes = true;
      ev.durationMismatch = ev.aiDuration !== null && ev.aiDuration !== jsMins;
      // AUDIT FIX (MEDIUM): recompute is authoritative for the flags too —
      // a sane voted pair clears a stale pre-vote flag; 0 minutes sets
      // zeroDuration for the "verify" badge.
      ev.zeroDuration = jsMins === 0;
      ev.timeSwapSuspected = false;
    } else if (ev.startTime && ev.endTime) {
      // AUDIT FIX (MEDIUM): the VOTED pair itself is transposed — keep
      // the already-normalised duration, flag for verification.
      ev.timeSwapSuspected = true;
    }

    ev.confirmed = votes.length >= 2;
    ev.lowConfidence = multi && (!ev.confirmed || ev.typeSplit);
    // The voted end/faultType may differ from the template event's —
    // re-derive the office short code from the FINAL fields.
    ev.shortRemark = canonicalShortRemark(ev) || undefined;
    events.push(ev);
  }

  events.sort((a, b) =>
    String(a.startTime).localeCompare(String(b.startTime)) ||
    a.feederId.localeCompare(b.feederId));
  return events;
}

/**
 * Score ONE reader's events against the FINAL merged list (same
 * honesty rules as the readings scorecard: field names are shared
 * so AgentReportPanel renders both races identically). A reader's
 * event matches the final bucket (same feeder + start time) only
 * when faultType + endTime + duration + outageType ALL agree —
 * with 3 distinct trip classes, misreading the relay flag is a
 * real mismatch, and with 2 rostering causes, missing the weather
 * or UFR words is a real classification miss too.
 */
export function scoreRemarksReader(readerEvents, finalEvents) {
  const finalMap = new Map((finalEvents || []).map(e => [eventKey(e), e]));
  let seen = 0, matched = 0, mismatched = 0;
  for (const ev of readerEvents || []) {
    if (!ev || !ev.feederId) continue;
    const f = finalMap.get(eventKey(ev));
    if (!f) continue; // did not survive into the final list — not graded
    seen++;
    const mine = ev.isCapBank ? ev.runMins : ev.durationMins;
    const theirs = f.isCapBank ? f.runMins : f.durationMins;
    if (ev.faultType === f.faultType &&
        (ev.endTime ?? null) === (f.endTime ?? null) &&
        (ev.outageType ?? null) === (f.outageType ?? null) &&
        mine === theirs) matched++;
    else mismatched++;
  }
  return {
    rowsSeen: seen,
    rowsMatched: matched,
    rowsMismatched: mismatched,
    rowsAbstained: 0,
    accuracy: seen > 0 ? matched / seen : null,
    perfect: seen > 0 && mismatched === 0,
  };
}

/* ── STATE-READY PATCH (the wiring reducer) ─────────────── */

/**
 * Reduce final events into the EXACT SupplyPosition field groups
 * (owner spec, 04-Sep-2026 — 3 distinct trip boxes, never generic):
 *   oc        → ocMin   + oc COUNT    counts feed the Monthly
 *   ef        → efMin   + ef COUNT    Tripping Report columns)
 *   ocef      → ocefMin + ocef COUNT
 *   ufr       → ★ T80: ufrMin + ufr COUNT (चौथी TRIP class —
 *               under-frequency-relay trip; Trip में गिनती होती
 *               है, Rostering/B-D में नहीं)
 *   bd        → bdMinutes, dropdown 'bdsd' (B/D+S/D — owner logic
 *               05-Sep-2026: a B/D-flagged feeder can't be tried
 *               before an S/D + patrolling, so B/D ALWAYS completes
 *               via an S/D)
 *   bdsd      → bdMinutes, dropdown 'bdsd' (the explicit cascade
 *               class — trip → B/D → S/D → restored; owner fix
 *               05-Sep-2026: B/D+S/D selection, never plain sd)
 *   sd        → bdMinutes, dropdown 'sd' (plain S/D — can be taken
 *               on ANY running feeder for maintenance etc.)
 *   roasting  → bdMinutes, dropdown 'roasting' (★ T80: UFR अब नहीं)
 *   cap       → capRunMins total (UPTIME — reverse logic)
 * Sums (not overwrites) so multiple same-type events on one
 * feeder accumulate; SupplyPosition SETs these totals into its
 * state (idempotent — a re-scan of the same sheet never doubles).
 * The bdType dropdown is single-select, so when a feeder has
 * several non-trip classes in one day the priority is
 * bd ('bdsd', most severe) > sd ('sd') > roasting — deterministic,
 * documented.
 * SHORT REMARK (owner spec 05-Sep-2026): p.remark carries the
 * office's standard short code (event.shortRemark — "O/C Trip Dist
 * End" आदि), NOT the verbatim AI quote — the register stays short;
 * the verbatim stays on the event for the confirm-modal check.
 * p.location = 'trans' when ANY event of the feeder resolved a
 * transmission marker ((T)/Transco/Trans End) — the record's
 * existing Dist End / Trans End toggle then auto-fills; 'dist'
 * events never overwrite a manual 'trans' choice (absence of the
 * marker is the default, not a confirmed classification).
 */
export function remarkEventsToSupplyPatch(events) {
  const patch = {};
  for (const ev of events || []) {
    if (!ev || !ev.feederId) continue;
    const p = patch[ev.feederId] || (patch[ev.feederId] = {
      isCapBank: !!ev.isCapBank,
      capRunMins: 0,
      ocMin: 0, efMin: 0, ocefMin: 0, ufrMin: 0, bdMinutes: 0,
      oc: 0, ef: 0, ocef: 0, ufr: 0, bd: 0, sd: 0, roasting: 0,
      bdType: null, remark: '', eventCount: 0,
      outageType: null, // D3 cause badge (first non-null) — display/
                       // future-reporting metadata, NOT a box mapping
      location: undefined, // 'trans' only when a (T)/transco event seen
    });
    p.eventCount++;
    const mins = Number(ev.isCapBank ? ev.runMins : ev.durationMins) || 0;
    if (p.isCapBank) {
      p.capRunMins += mins;
    } else if (ev.faultType === 'oc') {
      p.ocMin += mins; p.oc++;
    } else if (ev.faultType === 'ef') {
      p.efMin += mins; p.ef++;
    } else if (ev.faultType === 'ocef') {
      p.ocefMin += mins; p.ocef++;
    } else if (ev.faultType === 'ufr') {
      /* ★ T80: UFR trip — TRIP box (ufrMin + ufr count) */
      p.ufrMin += mins; p.ufr++;
    } else if (ev.faultType === 'bd' || ev.faultType === 'bdsd') {
      p.bdMinutes += mins; p.bd++;
    } else if (ev.faultType === 'sd') {
      p.bdMinutes += mins; p.sd++;
    } else if (ev.faultType === 'roasting') {
      p.bdMinutes += mins; p.roasting++;
    }
    // SHORT-REMARK: the office code (event.shortRemark) is the
    // register language; verbatim stays on the event only.
    if (!p.remark) p.remark = ev.shortRemark || ev.remark;
    if (!p.outageType && ev.outageType) p.outageType = ev.outageType;
    if (ev.restorationEnd === 'transco') p.location = 'trans';
  }
  for (const p of Object.values(patch)) {
    if (!p.isCapBank && (p.bd > 0 || p.sd > 0 || p.roasting > 0)) {
      // Owner spec 05-Sep-2026: bd/bdsd → 'bdsd' (B/D always
      // completes via S/D; a bd+sd cascade is the COMBINED class),
      // sd → 'sd' (plain shutdown), priority bd > sd > roasting.
      p.bdType = p.bd > 0 ? 'bdsd' : (p.sd > 0 ? 'sd' : 'roasting');
    }
  }
  return patch;
}

/* ── MANUAL (operator) EDIT CANONICALISER — TIER33 (05-Sep-2026) ──
   Owner directive: AI OCR is a DRAFT author, never the publisher.
   Sensitive data (AppSavy push) must come from operator-reviewed /
   operator-corrected events. Every ✏️ edit (OCR-modal row, saved-events
   grid panel, VerifyModal last-chance) routes through THIS function so
   the corrected event gets the same canonical shape the parser emits:
     • times → JS-recomputed duration (the AI's number is discarded)
     • shortRemark / outageType / restorationEnd re-derived
     • confirmed = true, manuallyEdited = true (✎ badge; the ⚠
       low-confidence warnings are resolved — the human IS the proof)
   Throws Error (Hindi) on invalid input; the editor UI pre-validates
   the same rules and shows them inline. */
export function applyManualRemarkEdit(input) {
  if (!input || typeof input !== 'object') {
    throw new Error('event data नहीं मिला');
  }
  const feeder = byId(input.feederId) ||
    normalizeFeederId(input.feederId ?? input.feederName);
  if (!feeder) {
    throw new Error('फ़ीडर पहचान नहीं पाया — सूची से चुनें');
  }
  const isCapBank = feeder.isCapBank || input.isCapBank === true;
  let faultType = isCapBank
    ? 'cap'
    : (FAULT_TYPES.includes(input.faultType)
        ? input.faultType
        : normalizeFaultType(input.faultType, isCapBank));
  /* ★ T80: operator के edit में UFR-trip remark हो और वे trip class
     चुनें तो भी मालिक का नियम लागू — UFR trip = चौथी TRIP class
     'ufr' (Trip में गिनती; फ्लैग O/C, E/F या O/C & E/F नहीं)।
     (स्पष्ट रूप से चुना हुआ 'ufr' जैसा-का-वैसा रहता है।) */
  const ufrTripEdit = !isCapBank && !!faultType &&
    ['oc', 'ef', 'ocef'].includes(faultType) &&
    detectUfrTrip([input.remark, input.verbatimRemark, input.quote].filter(Boolean).join(' '));
  if (ufrTripEdit) faultType = 'ufr';
  if (!faultType && !isCapBank && normalizeOutageType(input.outageType)) {
    faultType = 'sd'; // D3: rostered outage with no relay flag → S/D class
  }
  if (!faultType) {
    throw new Error('fault type चुनें (O/C · E/F · O/C+E/F · UFR Trip · B/D · B/D+S/D · S/D · Rostering)');
  }

  const startTime = normalizeTimeOfDay(input.startTime);
  if (!startTime) {
    throw new Error('start time ज़रूरी है (HH:MM)');
  }
  /* ★ TIER78: operators close an open outage with 24:00 (day end). */
  const endTime = normalizeEndTimeOfDay(input.endTime);
  if (endTime === null && String(input.endTime ?? '').trim() !== '') {
    throw new Error('end time समझ नहीं आया (HH:MM या खाली छोड़ें)');
  }

  const remark = String(input.remark || '').trim().slice(0, 120);
  const restorationEnd = isCapBank
    ? null
    : (input.restorationEnd === 'transco'
        ? 'transco'
        : (detectRestorationEndFromText(remark) || 'dist'));
  const outageType = isCapBank
    ? null
    : (normalizeOutageType(input.outageType) || detectOutageTypeFromText(remark) || null);

  let mins = null;
  let zeroDuration = false;
  if (endTime) {
    mins = diffMinutes(startTime, endTime);
    if (mins === null) {
      throw new Error('end time, start से ≤30 मिनट पहले है — उलटे लगते हैं, दोबारा देखें');
    }
    zeroDuration = mins === 0;
  }

  const ev = {
    feederId: feeder.id,
    feederName: feeder.name,
    isCapBank,
    faultType,
    outageType,
    restorationEnd,
    startTime,
    endTime,            // null → restoration pending (push supports it)
    durationMins: isCapBank ? null : mins,
    runMins: isCapBank ? mins : null,
    remark,
    durationFromTimes: mins !== null,
    durationMismatch: false,
    zeroDuration: zeroDuration || undefined,
    aiDuration: null,   // the AI's arithmetic no longer matters
    // operator-verified → trusted everywhere downstream
    confirmed: true,
    manuallyEdited: true,
    // 'manual' events survive an OCR re-scan Apply (merge in the store)
    source: input.source || undefined,
    seenBy: input.seenBy || undefined,
    cascade: input.cascade || undefined,
    cascadeParts: input.cascadeParts || undefined,
  };
  ev.shortRemark = canonicalShortRemark(ev) || undefined;
  /* ★ T80: manual edit का UFR-trip — 'ufr' class का remark
     canonicalShortRemark से ही "Tripped due to UFR trip" आता है;
     यहाँ बस Trans End की गारंटी (owner rule) */
  if (ufrTripEdit) {
    if (ev.restorationEnd !== 'transco') ev.restorationEnd = 'transco';
  }
  return ev;
}

/* ── Prompt engineering ─────────────────────────────────── */

/** Compact feeder cheat-sheet shared by both prompts. Includes the
 * first Devanagari alias (Directive 1) so the models see the Hindi
 * spellings they will actually meet on the sheet (गजपुर, बाँसगाँव
 * तहसील, ग्रामीण, उनवाल, गोयल). */
export function feederCheatSheet() {
  return SUPPLY_FEEDERS.map(f => {
    const aliases = (FEEDER_ALIASES[f.id] || []);
    const alias = aliases[0] || f.name;
    const hindi = aliases.find(a => /[\u0900-\u097F]/.test(a));
    const extra = [alias !== f.name ? alias : null, hindi]
      .filter(Boolean).filter(x => x !== f.name);
    return f.isCapBank
      ? `${f.id}(Capacitor Bank)`
      : `${f.id}(${[...new Set([f.name, ...extra, ...(SUPPLY_NAME_VARIANTS[f.id]||[])])].join('/')})`;
  }).join(' ');
}

/**
 * System/user prompt for the Gemini racers (schema-enforced).
 * Mirrors the compact bilingual style of the readings prompt.
 * FAULT CLASSIFICATION (owner spec, 04-Sep-2026): trippings are
 * THREE distinct classes — the relay flag the operator wrote
 * decides oc / ef / ocef; a generic "trip" is forbidden.
 * THE 4 STRICT DIRECTIVES (owner, 04-Sep-2026 evening — verified on
 * fresh operator photos):
 *   D1 BILINGUAL (Hindi/Devanagari mixed with English) — the models
 *      are commanded to read Devanagari natively and translate:
 *      बजे→Hrs/Time, खोला गया→Opened/Tripped, लगाया/चार्ज किया
 *      गया→Closed/Hold on, वापस हुआ→Returned.
 *   D2 MULTI-FEEDER — ONE time entry listing several feeders must
 *      be SPLIT into one JSON object per feeder (same times).
 *   D3 WEATHER & UFR — outageType "Emergency Rostering" (weather)
 *      / "Scheduled Rostering" (UFR Testing).
 *   D4 CASCADING — trip → failed re-close (B/D) → S/D → return is
 *      ONE event: initial trip → final restoration, terminal class.
 */
export function buildRemarksPrompt() {
  return 'REMARKS OCR: 132/33KV कौड़ीराम daily logsheet — टिप्पणी/REMARKS section, handwritten cursive English mixed with Hindi/Devanagari.\n'
    + 'This photo is captured SPECIFICALLY from the TRIP / BREAKDOWN (B/D) / SHUTDOWN (S/D) / ROSTERING (roasting) remarks section (Supply Position camera) — timed fault events are your ONLY job.\n'
    + 'Read EVERY operational remark entry. Each starts "AT-HH:MM" or "HH:MM बजे" (24h clock). Extract TIMED fault events ONLY.\n\n'
    + 'BILINGUAL (HINDI/DEVANAGARI — MANDATORY): operators write remarks in Hindi mixed with English technical terms. Read Devanagari seamlessly and TRANSLATE the semantics:\n'
    + '  • "बजे" = Hrs/Time ("16:20 बजे" = AT-16:20) • "एवं/और/तथा" = and • "व" = and (joins feeder lists!) • "के०/ट०" = kV/transformer\n'
    + '  • "खोला गया / खोल दिया गया" = Opened/Tripped • "त्रिप हुआ" = Tripped\n'
    + '  • "लगाया गया / चार्ज किया गया / चालू किया गया / होल्ड पर आया" = Closed/Charged/Hold on (supply restored)\n'
    + '  • "वापस हुआ / वापस दिया गया" = Returned (S/D return) • "के कारण" = due to (cause)\n'
    + '  • "(T)" after a JE/name = TRANSMISSION side (Trans End) — e.g. "S/D taken by JE Amrendar Kr. Yadav (T)" = the shutdown was taken by the TRANSMISSION JE, the event refers to the Trans End. Keep "(T)" verbatim inside the remark quote.\n'
    + '  Example: "16:15 बजे 10 MVA 1st T/F का S/D वापस हुआ एवं चार्ज किया गया" = AT-16:15 the 10 MVA 1st transformer S/D returned and the transformer was charged/closed.\n\n'
    + '★ 132 kV SIDE ENTRIES — SKIP ENTIRELY (owner directive 07-Sep-2026): 132 kV फीडर्स/लाइनों की trip/S-D/B-D reports "सप्लाई पोजीशन" या "Appsavy" को नहीं जातीं। जिस entry में 132 केवी / 132KV / "132 कें लाइन" / 132-side feeder या 40 MVA T/F की अपनी trip/S-D लिखी हो (जैसे "132 kv गजपुर लाइन ट्रिप", "132KV फीडर सिटी लाइन का S/D", GKT/ट्रांशमिशन लाइन trip) — वह entry पढ़ना भी नहीं, उसका event emit न करें — बिना पढ़े आगे बढ़ जाएँ। सिर्फ़ 33 kV फीडर्स (नीचे की 8 IDs) + 10 MVA T/F + capacitor bank के ही timed events निकालें। अगर लाइन में 132 kV और 33 kV दोनों फीडर एक साथ लिखे हों, तो 132-केवी वाले फ़ीडर को छोड़कर सिर्फ़ 33 kV फ़ीडर का event बनाएँ।\n\n'
    + 'FAULT TYPE — STRICT ENUM: faultType must be EXACTLY one of "oc","ef","ocef","ufr","bd","bdsd","sd","roasting" (or "cap" for the capacitor bank ONLY — never anything else):\n'
    + '1. TRIP (feeder tripped, then re-close "tried/hold on" HELD) — classify by the RELAY FLAG the operator wrote:\n'
    + '   • "tried O/C" / "O/C flag" / "tripped on O/C" → faultType "oc"\n'
    + '   • "tried E/F" / "E/F flag" / "tripped on E/F" → faultType "ef"\n'
    + '   • "O/C & E/F" / "O/C+E/F" / "OC and EF" / BOTH flags → faultType "ocef"\n'
    + '   • ★ UFR TRIP (under-frequency relay — "tripped on UFR" / "UFR se trip") → faultType "ufr" — यह भी एक TRIP ही है (Trip में गिनती), बस फ्लैग O/C, E/F या O/C & E/F नहीं; JS layer Trans End + register remark "Tripped due to UFR trip" लगाता है।\n'
    + '   startTime=trip time T1, endTime=LAST successful close T2 (multiple attempts → last one that HELD). If the re-close never held it is a BREAKDOWN (bd), not a trip. If the relay flag is unreadable do NOT guess: keep the feeder and literal trip/restore times with faultType null for operator choice. NEVER emit "trip", "tripping", "oc/ef" or any word outside the enum.\n'
    + '2. BREAKDOWN: trip at T1, re-close FAILED / never held / "breakdown" or heavy surge-jerk trip marked B/D, and NO S/D was ever taken for the repair → faultType "bd", startTime=the FIRST trip of that breakdown episode (the initial trip, NOT the last re-trip), endTime=supply restored (S/D returned / charged / hold on / चार्ज किया गया). If an S/D WAS taken after the B/D use "bdsd" (2b), never "bd".\n'
    + '2b. BREAKDOWN + SHUTDOWN (B/D followed by S/D — VERY COMMON): the feeder tripped, the re-close FAILED (flagged B/D), and an S/D was then taken for repair before supply returned → faultType "bdsd" (B/D+S/D). startTime=the FIRST trip, endTime=final restoration. NEVER classify this lifecycle as plain "sd" — the register has a separate combined B/D+S/D class and the S/D alone box is for maintenance shutdowns on a running feeder.\n'
    + '3. SHUTDOWN — TAKEN: "S/D taken / लिया गया" at T1 → "S/D returned / वापस हुआ" at T2. faultType "sd" ONLY when the feeder was RUNNING before T1 (plain maintenance/CR/CT-PT work, no breakdown, no failed trip). If a breakdown or failed re-close preceded the S/D → "bdsd" (2b).\n'
    + '3a. DIRECT S/D on an ALREADY-DEAD feeder (owner rule 03-Oct-2026 — CRITICAL): the day has NO B/D entry for the feeder and its FIRST event is a direct "S/D taken" at T1 → read the remarks for a BREAKER-OPEN message ("C.B open" / "ब्रेकर खोला गया" / फिर "L.S.I" या "B.S.I" खोला गया): breaker-open found at T0 → the outage started at T0 — startTime=T0, faultType "sd"; NO breaker-open message anywhere → the feeder was DEAD SINCE MIDNIGHT — B/D 00:00→T1 plus S/D T1→restoration = ONE combined event: faultType "bdsd", startTime="00:00", endTime=restoration (rule 3b).\n'
    + '3b. THE S/D ENDS WHEN THE BREAKER IS PUT BACK (owner rule 03-Oct-2026): "S/D returned / वापस हुआ" at T2 is the END of the outage, never its start. If a breaker-close remark follows at T3 ("tried + close होकर" / "ब्रेकर लगाया गया" / "charged / चार्ज किया गया" / "hold on") → endTime=T3, NOT T2. When the return remark itself says "वापस हुआ एवं चार्ज किया गया" → endTime = that remark time. A return with NO close remark after it → endTime = the return time. A "tried" at T3 that TRIPPED does NOT restore supply — the outage is CONTINUOUS: the S/D event ends at T3 and the new trip/breakdown event starts exactly at T3 (never a gap, rule 3e).\n'
    + '3c. S/D RETURN with NO "S/D taken" ANYWHERE on the day (owner rule 03-Oct-2026 — CRITICAL): the outage STARTED BEFORE MIDNIGHT — the feeder was already out at 00:00. startTime="00:00", endTime = breaker-back time (rule 3b) or the return time. faultType "bdsd" when the remark shows a FAULT was attended ("after attending …" / B.D / E/B open / trip repair); "sd" for a clean planned/maintenance return. NEVER use the S/D-return time as startTime — a return is the END of an outage, not its beginning.\n'
    + '3d. STILL OPEN AT DAY END (owner rule 03-Oct-2026, ★ T107a 15-Oct-2026): an S/D taken but never returned by midnight → endTime="24:00" (the outage runs to the end of the day; 00:00→24:00 = 1440 minutes). ★ An S/D TAKEN AT A WRITTEN TIME with NO return entry anywhere in the photo → SAME: endTime="24:00" (open till day end; the app JS backstop also defaults this). A RETURN-ONLY entry (सिर्फ़ "वापस किया गया/returned" लिखा — no taken time, no prior trip) → startTime="00:00", endTime=the return time (rule 3c).\n'
    + '3e. THE SUM INVARIANT (owner rule 03-Oct-2026): for ONE continuous outage, Trip + B/D + S/D durations must SUM to the FULL window — from the initial trip (or 00:00 when the outage predates the day / began without a breaker-open entry, rule 3a/3c) to the final breaker-back. Never leave a gap between a trip and its S/D, never count a restoration twice.\n'
    + '4. ROSTERING (enum key stays "roasting"): joint-roasting / joint-replacement downtime window ("रोस्टिंग") → faultType "roasting", startTime→endTime = the window. ★ T80: UFR TRIP अब "roasting" में नहीं — वह TRIP class "ufr" है (rule 1 की चौथी bullet)। UFR TESTING (planned test window) अलग है: "ट्रांस व चार्ज फीडर पर UFR Testing" → faultType "sd" + outageType "Scheduled Rostering"।\n'
    + '5. CAPACITOR BANK: "closed / charged (ON)" at T1 → "opened (OFF)" at T2 → feederId cap_bank, isCapBank=true, faultType "cap". We record UPTIME (ON→OFF), NOT downtime.\n\n'
    + 'CASCADING FAULTS (Trip → B/D → S/D lifecycle — CRITICAL): a feeder may trip at T1, the re-close attempt FAILS ("tried, tripped again", flagged B/D), an S/D is then taken at T3 for repair, and supply is finally given back at T4. This is ONE SINGLE event: startTime=T1 (the INITIAL trip), endTime=T4 (final restoration), faultType=combined class: "bdsd" when a B/D was declared AND an S/D then taken; "sd" only when an S/D was taken but NO breakdown preceded it; "bd" only when the outage ended with NO S/D at all. durationMins=T4−T1 covering the ENTIRE continuous outage. NEVER emit the intermediate steps (re-trip attempt, B/D declaration, S/D taken) as separate events. A trip that HELD ends the episode — a later trip starts a NEW episode.\n'
    + ' Example: "Tripped 20:00, tried & tripped again 20:15 flagged B/D, S/D taken 21:05, S/D returned 23:10" → ONE event {"faultType":"bdsd","startTime":"20:00","endTime":"23:10","durationMins":190}.\n'
    + ' OWNER SHEET 29-09 (live examples of rules 3a/3b/3c/3d — follow these EXACTLY):\n'
    + ' (i) "AT-06:25 33KV Gaipur Feeder S/D taken by JE" as the day\'s FIRST remark, NO breaker-open message above it → the feeder was dead since midnight: ONE bdsd event startTime "00:00". It returned 16:20, a try at 16:30 TRIPPED (no supply), S/D taken again 20:00, never returned → ONE continuous bdsd 00:00→24:00 durationMins 1440 (B/D 00:00→06:25 + S/D 06:25→16:30 + B/D 16:30→20:00 + S/D 20:00→24:00).\n'
    + ' (ii) "AT-09:20 33/11KV 10MVA Trf Ist + IInd Feeder S/D Return by JE" + "AT-09:25 tried + close होकर" with NO "S/D taken" on the day → both transformers were out since midnight: sd events startTime "00:00" endTime "09:25" durationMins 565 for EACH of 10mva_1st and 10mva_2nd (multi-feeder split, D2).\n'
    + ' (iii) "23:10 hrs 33KV Unwal feeder S/D return by S/E after attending E/B open. L.S.I & B.S.I closed" with no other Unwal remark on the day → out since midnight, a fault was attended → ONE bdsd event startTime "00:00" endTime "23:10" durationMins 1390 (B/D+S/D combined = 23 hours 10 minutes).\n\n'
    + 'MULTI-FEEDER ENTRIES — SPLIT (one-to-many, CRITICAL): operators group several feeders in ONE time entry. If ONE remark/timestamp lists MULTIPLE feeders ("16:20 बजे 33 के० गजपुर, बासगाँव ट०, बासगाँव ग्रामीण व उनवल फिडर खोला गया…" or "Bansgaon 1st + Tehsil feeder S/D Return") you MUST emit ONE JSON object PER feeder, all sharing the SAME startTime, endTime and durationMins. NEVER join multiple feeder names in one feederId string.\n\n'
    + 'RESTORATION END (field restorationEnd — MANDATORY on every fault event): supply returns either at the DISTRIBUTION end (almost always — "dist", the default) or the TRANSMISSION end (rare — "transco").\n'
    + '  • "(T)" after a JE/name (e.g. "S/D taken by JE Amrendar Kr. Yadav (T)") = TRANSMISSION side → "transco" (keep "(T)" verbatim in the remark quote too).\n'
    + '  • Words "Transco" / "Trans End" / "Transmission" in the line → "transco".\n'
    + '  • No marker anywhere → "dist". Never omit the field on fault events.\n'
    + '  OFFICE SHORT CODES (context — the office register keeps remarks SHORT; JS derives these codes from your fields, you do NOT write them): "O/C Trip Dist End" · "O/C Trip Transco End" · "E/F Trip Dist End" · "E/F Trip Transco End" · "O/C & E/F Trip Dist End" · "O/C & E/F Trip Transco End" · "S/D taken by JE Dist End" · "S/D taken by JE (T)" · "B/D+S/D Dist End" · "B/D+S/D Transco End". You still quote the handwritten line verbatim (≤60 chars) in "remark" — the code is derived, the quote is the evidence.\n\n'
    + 'OUTAGE TYPE (cause classification — field outageType): outages are not just technical faults.\n'
    + '  • Weather cause — remark contains "तेज हवा व वर्षा", "आंधी", storm, heavy rain/wind ("S/D taken due to heavy rain and wind") → outageType "Emergency Rostering".\n'
    + '  • "UFR Testing" / UFR test → outageType "Scheduled Rostering".\n'
    + '  • All other (technical) faults → OMIT the outageType field entirely.\n'
    + '  outageType NEVER replaces faultType — the event still gets its faultType by the grammar above (weather/UFR outages are usually "sd"; a weather-caused opening with NO relay flag and NO S/D grammar → faultType "sd" WITH the outageType, never skipped).\n\n'
    + 'MATH (CRITICAL): durationMins = minutes from startTime to endTime. If endTime is EARLIER than startTime the event crossed MIDNIGHT — add 24h. 13:15→15:50=155. 08:03→08:13=10. 23:50→00:10=20. 18:10→21:40=210. 20:00→23:10=190. Compute EXACTLY.\n'
    + 'DIGIT PRECISION (S/D अवधि/duration — owner report 06-Sep-2026: "00:13" को "00:15" पढ़ लेना): जब रजिस्टर में अवधि/duration खुद लिखा हो (00:13 जैसा), वही minutes durationMins में डालें — digit-by-digit पढ़ें, 3 vs 5 और 5 vs 8 की उलझन सबसे आम है (शीर्ष-आधा खुला 3 = 3, बंद ऊपरी-आधा = 5)। फिर endTime−startTime से verify करें — मेल न खाए तो रजिस्टर में लिखे minutes ही रखें और remark में लिखा अवधि quote कर दें। समय भी digit-by-digit: "14:05" को "14:06" या "15:05" न बनाएँ।\n\n'
    + `FEEDER IDs (map cursive/Devanagari names — spelling may be mangled e.g. "Cloyedl Edabli", "Bansdih TehsiD", "Gugpaw"):\n${feederCheatSheet()}\n`
    + 'Bare "Bansgaon" without Tehsil/Grameen or bare "10MVA" without 1st/2nd → copy the name EXACTLY as written into the feederId field (e.g. feederId "Bansgaon") — NEVER pick a variant yourself; the parser resolves it or drops it. For every identifiable feeder use ONLY the 8 IDs above.\n\n'
    + 'IGNORE: meter reading rows, general notes with no time, weather notes with NO feeder+time, ★ और 132 kV side की सारी entries (ऊपर का skip rule — emit ही न करें)। remark = short verbatim quote (≤60 chars, keep the original Hindi/English mix).\n\n'
    + 'JSON array only ([] if no timed events). Example (multi-feeder split + rostering + cascade + (T) transco in one):\n'
    + '[{"feederId":"goyal_edibles","faultType":"oc","restorationEnd":"dist","startTime":"08:03","endTime":"08:13","durationMins":10,"remark":"tried O/C","isCapBank":false},\n'
    + '{"feederId":"gajpur","faultType":"ef","restorationEnd":"dist","startTime":"10:05","endTime":"10:20","durationMins":15,"remark":"tried E/F held","isCapBank":false},\n'
    + '{"feederId":"bansgaon_tehsil","faultType":"ocef","restorationEnd":"dist","startTime":"11:20","endTime":"11:35","durationMins":15,"remark":"O/C & E/F trip","isCapBank":false},\n'
    + '{"feederId":"bansgaon_tehsil","faultType":"sd","restorationEnd":"transco","startTime":"09:10","endTime":"11:40","durationMins":150,"remark":"S/D taken by JE Amrendar Kr. Yadav (T)","isCapBank":false},\n'
    + '{"feederId":"bansgaon_tehsil","faultType":"sd","restorationEnd":"dist","startTime":"13:15","endTime":"15:50","durationMins":155,"remark":"S/D Taken by JE for CT PT meter clearing","isCapBank":false},\n'
    + '{"feederId":"gajpur","faultType":"sd","outageType":"Emergency Rostering","startTime":"16:20","endTime":"17:40","durationMins":80,"remark":"तेज हवा व वर्षा के कारण खोला गया","isCapBank":false},\n'
    + '{"feederId":"bansgaon_tehsil","faultType":"sd","outageType":"Emergency Rostering","startTime":"16:20","endTime":"17:40","durationMins":80,"remark":"तेज हवा व वर्षा के कारण खोला गया","isCapBank":false},\n'
    + '{"feederId":"bansgaon_1st","faultType":"sd","outageType":"Emergency Rostering","startTime":"16:20","endTime":"17:40","durationMins":80,"remark":"तेज हवा व वर्षा के कारण खोला गया","isCapBank":false},\n'
    + '{"feederId":"unwal","faultType":"sd","outageType":"Emergency Rostering","startTime":"16:20","endTime":"17:40","durationMins":80,"remark":"तेज हवा व वर्षा के कारण खोला गया","isCapBank":false},\n'
    + '{"feederId":"10mva_1st","faultType":"sd","outageType":"Scheduled Rostering","startTime":"16:32","endTime":"16:37","durationMins":5,"remark":"UFR Testing","isCapBank":false},\n'
    + '{"feederId":"gajpur","faultType":"ufr","restorationEnd":"transco","startTime":"14:05","endTime":"14:33","durationMins":28,"remark":"tripped on UFR","isCapBank":false},\n'
    + '{"feederId":"unwal","faultType":"roasting","startTime":"09:00","endTime":"12:30","durationMins":210,"remark":"joint roasting done","isCapBank":false},\n'
    + '{"feederId":"gajpur","faultType":"bdsd","restorationEnd":"dist","startTime":"20:00","endTime":"23:10","durationMins":190,"remark":"tripped 20:00, tried again 20:15 B/D, S/D 21:05, returned 23:10","isCapBank":false},\n'
    + '{"feederId":"gajpur","faultType":"bdsd","restorationEnd":"dist","startTime":"00:00","endTime":"24:00","durationMins":1440,"remark":"direct S/D 06:25, returned 16:20, try 16:30 tripped, S/D 20:00, open at day end","isCapBank":false},\n'
    + '{"feederId":"10mva_1st","faultType":"sd","restorationEnd":"dist","startTime":"00:00","endTime":"09:25","durationMins":565,"remark":"S/D Return by JE, tried close 09:25","isCapBank":false},\n'
    + '{"feederId":"10mva_2nd","faultType":"sd","restorationEnd":"dist","startTime":"00:00","endTime":"09:25","durationMins":565,"remark":"S/D Return by JE, tried close 09:25","isCapBank":false},\n'
    + '{"feederId":"unwal","faultType":"bdsd","restorationEnd":"dist","startTime":"00:00","endTime":"23:10","durationMins":1390,"remark":"S/D return after attending E/B open, LSI BSI closed","isCapBank":false},\n'
    + '{"feederId":"cap_bank","isCapBank":true,"faultType":"cap","startTime":"18:10","endTime":"21:40","durationMins":210,"runMins":210,"remark":"Closed to normal volt"}]';
}

/**
 * Zen variant (OpenCode Zen has NO responseSchema enforcement —
 * the output contract must live inside the prompt). The strict
 * faultType enum + the 4 directives are repeated here because Zen
 * models can emit ANY string otherwise; JS-side normalisation
 * drops what slips past.
 */
export function buildRemarksZenPrompt() {
  return 'You are a precise OCR engine for electricity substation fault registers. '
    + buildRemarksPrompt()
    + '\n\nOUTPUT CONTRACT (STRICT — no schema enforcement, follow exactly):\n'
    + '1. Reply with the JSON array ONLY — no markdown, no ``` fences, no text before/after.\n'
    + '2. faultType must be EXACTLY one of "oc","ef","ocef","ufr","bd","bdsd","sd","roasting" (or "cap" for the capacitor bank) — classify trips by the relay flag (O/C → oc, E/F → ef, both → ocef, UFR trip → "ufr" — यह भी TRIP ही है, बस फ्लैग अलग); B/D followed by an S/D → "bdsd" (B/D+S/D); never "trip" or any other word.\n'
    + '3. outageType (when present) must be EXACTLY "Emergency Rostering" (weather: तेज हवा व वर्षा/आंधी) or "Scheduled Rostering" (UFR Testing); omit it for normal technical faults.\n'
    + '4. ONE time entry listing multiple feeders → ONE object PER feeder with the SAME startTime/endTime/durationMins.\n'
    + '5. Cascading faults (trip → tried again B/D → S/D taken → S/D returned) = ONE event from the INITIAL trip to the FINAL restoration, faultType = "bdsd" (B/D+S/D — never plain "sd" when a B/D preceded the S/D).\n'
    + '6. Times = "HH:MM" 24h with leading zero (8:3 → "08:03"; "16:20 बजे" → "16:20").\n'
    + '7. durationMins and runMins = plain integers (minutes). रजिस्टर में अवधि खुद लिखी हो (00:13) तो वही minutes — digit-by-digit पढ़ें (3 vs 5 confusion), endTime−startTime से verify करें।\n'
    + '8. restorationEnd = "dist" (default) or "transco" — "(T)" after a JE/name, or the words Transco/Trans End/Transmission → "transco"; every fault event carries it.\n'
    + '9. 132 kV side की entries (132 kv लाइन/फीडर, 40 MVA T/F की खुद की trip/S-D) — emit ही न करें, बिना पढ़े आगे बढ़ जाएँ (वे Supply Position/AppSavy को नहीं जातीं)। सिर्फ़ 33 kV फीडर्स + 10 MVA T/F + cap bank के events।\n'
    + '10. Empty remarks section → [].\n'
    + '11. DAY-START & BREAKER RULES (owner 03-Oct-2026 — mandatory):\n'
    + ' (a) "S/D returned/वापस हुआ" is the END of an outage, NEVER its startTime.\n'
    + ' (b) S/D return with NO "S/D taken" on the day → the feeder was out since midnight: startTime="00:00", endTime = the breaker-close remark that follows (tried+close/charged/hold) else the return time; faultType "bdsd" when a fault was attended ("after attending…", B.D, E/B open), else "sd".\n'
    + ' (c) Direct "S/D taken" as the feeder\'s FIRST event with NO earlier trip/B.D: breaker-open message (C.B open/ब्रेकर खोला गया/LSI/BSI) at T0 → "sd" from T0; NO breaker-open message → dead since midnight → "bdsd" with startTime="00:00" (B/D 00:00→taken + S/D onward).\n'
    + ' (d) An S/D never returned by midnight → endTime="24:00" (00:00→24:00 = 1440 minutes). ★ T107a: S/D taken at a written time with NO return entry anywhere → endTime "24:00"; a RETURN-ONLY line (no taken time/trip) → startTime "00:00" (app JS backstop also defaults both).\n'
    + ' (e) Trip + B/D + S/D of one continuous outage SUM to the full window (initial trip or 00:00 → final breaker-back) — no gaps, no double counts.';
}

/** Strict Gemini responseSchema for the event array. The enums are
 * the single source of truth shared with the prompt — the model
 * physically cannot emit a generic "trip" or a free-text outageType
 * on the Gemini path. outageType is OPTIONAL (not in required):
 * absent = normal technical fault; when present it must be one of
 * the two rostering causes (Directive 3). restorationEnd is
 * likewise OPTIONAL: absent → JS backfills 'dist' and re-detects
 * the (T)/Transco marker from the verbatim remark. */
export function buildRemarksResponseSchema() {
  return {
    type: 'ARRAY',
    items: {
      type: 'OBJECT',
      properties: {
        feederId:     { type: 'STRING' },
        faultType:    { type: 'STRING', enum: [...FAULT_TYPES] },
        outageType:   { type: 'STRING', enum: [...OUTAGE_TYPES] },
        restorationEnd: { type: 'STRING', enum: [...RESTORATION_ENDS] },
        startTime:    { type: 'STRING' },
        endTime:      { type: 'STRING' },
        durationMins: { type: 'NUMBER' },
        runMins:      { type: 'NUMBER' },
        remark:       { type: 'STRING' },
        isCapBank:    { type: 'BOOLEAN' },
      },
      required: ['feederId', 'faultType', 'startTime', 'endTime', 'durationMins', 'remark', 'isCapBank'],
    },
  };
}

/* ── THE RACE — parseLogsheetRemarks ────────────────────── */

const describeRaw = (ev) => {
  try {
    return JSON.stringify(ev).slice(0, 90);
  } catch {
    return String(ev).slice(0, 90);
  }
};

/**
 * Run the ALL-GEMINI 4-way race on the logsheet photo's remarks
 * section. NEVER THROWS — a total failure returns
 * { events: [], __error } so the parallel readings scan is never
 * disturbed (remarks are an enhancement, readings are the core).
 *
 * @param {string} base64jpeg cropped logsheet photo (same one the
 *        readings OCR consumes).
 * @param {object} opts { date? } — scan date, telemetry only.
 * @returns {{events: Array, __agents: Array, __race: Object,
 *            __warnings: string[], __error: string|null}}
 */
export async function parseLogsheetRemarks(base64jpeg, opts = {}) {
  const started=Date.now();
  const selected=getOcrProvider();
  if(selected==='offline'){
    try{const raw=await offlineRecognize(base64jpeg);return offlineRemarksFromText(raw.text)}
    catch(e){return {events:[],__error:e.message,__warnings:[]}}
  }
  try {
    const {cloudVision}=await import('./cloudVision.js');
    const request=opts.request||cloudVision;
    const reply=await request(base64jpeg,{provider:selected,prompt:compactRemarksPrompt(feederCheatSheet()),extract:parsed=>{
      if(!parsed||!Array.isArray(parsed.events)||!Array.isArray(parsed.timeRows))return null;
      const timeRows=normalizeRemarksTimeRows(parsed.timeRows,normalizeFeederId);
      const timeline=tripsFromRemarksTimeline(timeRows);
      // Simple trip/cap times are paired locally. Cloud event interpretation
      // is used only for complex shutdown/breakdown lifecycles.
      const allNormalized=normalizeRemarkEvents(parsed.events);
      const stationComplex=addLiteralReturnOnlyEvents(applyComplexStationRules(allNormalized.events.filter(e=>['bd','bdsd','sd','roasting'].includes(e.faultType)),timeRows),timeRows,new Set(SUPPLY_FEEDERS.map(f=>f.id)));
      const complexNormalized=normalizeRemarkEvents(stationComplex);
      complexNormalized.events=complexNormalized.events.map(e=>stationComplex.some(s=>s.stationDayEnd&&s.feederId===e.feederId&&s.startTime===e.startTime)?{...e,endAssumedDayEnd:true,timeEvidenceRule:'station-open-bd-sd-day-end'}:e);
      const separate=excludeTripsInsideComplex(timeline.events,complexNormalized.events);
      const normalized=normalizeRemarkEvents([...complexNormalized.events,...separate.events.map(e=>({...e,restorationEnd:e.faultType==='ufr'?'transco':undefined}))]);
      if(!normalized)return null;
      const checked=validateRemarksTimes(normalized.events,timeRows);
      return {__events:checked.events.map(e=>({...e,lowConfidence:true})),__complexEvents:complexNormalized.events,__timeRows:timeRows,__timelineComplete:timeline.complete,__warnings:[...complexNormalized.warnings,...normalized.warnings,...timeline.warnings,...separate.warnings,...checked.warnings]};
    },maxTokens:8192,timeoutMs:90000,signal:opts.signal,onProviderChange:opts.onProviderChange,onProviderWait:opts.onProviderWait});
    const remaining=90000-(Date.now()-started);
    if(remaining>=10000&&needsComplexRemarksRepair(reply.__timeRows,reply.__complexEvents)){
      try{
        opts.onProviderChange?.(reply.__source||selected);
        const repair=await request(base64jpeg,{provider:reply.__source||selected,prompt:complexRemarksRepairPrompt(feederCheatSheet()),maxTokens:4096,timeoutMs:Math.min(45000,remaining),signal:opts.signal,extract:parsed=>Array.isArray(parsed?.events)?{events:parsed.events}:null});
        if(opts.signal?.aborted)throw new DOMException('Scan cancelled','AbortError');
        const normalized=normalizeRemarkEvents(repair.events),complex=[...(reply.__complexEvents||[])];
        for(const e of normalized.events.filter(e=>['bd','bdsd','sd','roasting'].includes(e.faultType)))if(!complex.some(c=>c.feederId===e.feederId&&c.startTime===e.startTime&&c.endTime===e.endTime))complex.push(e);
        const stationComplex=applyComplexStationRules(complex,reply.__timeRows),guarded=normalizeRemarkEvents(stationComplex).events.map(e=>stationComplex.some(s=>s.stationDayEnd&&s.feederId===e.feederId&&s.startTime===e.startTime)?{...e,endAssumedDayEnd:true,timeEvidenceRule:'station-open-bd-sd-day-end'}:e);
        const timeline=tripsFromRemarksTimeline(reply.__timeRows),separate=excludeTripsInsideComplex(timeline.events,guarded),checked=validateRemarksTimes([...guarded,...separate.events],reply.__timeRows);
        reply.__events=checked.events.map(e=>({...e,lowConfidence:true}));reply.__complexRepair=true;
        reply.__warnings=[...new Set([...reply.__warnings,...normalized.warnings,...separate.warnings,...checked.warnings])];
      }catch(error){if(opts.signal?.aborted)throw error;reply.__warnings.push(`S/D/B/D की अतिरिक्त जाँच अधूरी: ${error.message}`)}
    }
    return {...finish(reply.__events,buildAgentReport([{tag:reply.__model,role:'reader',status:'ok',result:reply}],{mode:'fallback',votedWith:1}),reply.__warnings,null),__timeRows:reply.__timeRows,__timelineComplete:reply.__timelineComplete,__complexRepair:!!reply.__complexRepair,__source:reply.__source,__model:reply.__model,__providerWarnings:reply.__providerWarnings};
  }catch(error){
    if(opts.signal?.aborted)throw error;
    try{recordOcrIssue({level:'error',flow:'remarks',stage:'Provider fallback',message:'टिप्पणी OCR अधूरा',detail:String(error.message).slice(0,900),ms:Date.now()-started,appVersion:APP_VERSION});}catch{}
    return {events:[],__error:error.message,__warnings:[]};
  }
}

export function offlineRemarksFromText(text){
  const events=[],unparsed=[],pending=new Map();
  const lines=String(text||'').replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d)).split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const groups=[];for(const line of lines){const hasTime=[...line.matchAll(/\b(\d{1,2})[:.](\d{2})\b/g)].some(m=>normalizeTimeOfDay(`${m[1]}:${m[2]}`));if(hasTime||!groups.length)groups.push(line);else groups[groups.length-1]+=' '+line;}
  const emit=(data,end,remark)=>{const event=normalizeRemarkEvent({...data,endTime:end,remark});if(event)events.push({...event,lowConfidence:true});else unparsed.push(remark)};
  for(const line of groups){
    const times=[...line.matchAll(/\b(\d{1,2})[:.](\d{2})\b/g)].map(m=>normalizeTimeOfDay(`${m[1]}:${m[2]}`)).filter(t=>t&&!isAlarmTimestamp(line,t));
    if(!times.length){unparsed.push(line);continue}
    const feeders=[...new Map(line.split(/[,;+&()]|\band\b/i).map(s=>normalizeFeederId(s)).filter(Boolean).map(f=>[f.id,f])).values()];
    /* ★ T107a: वापस-कीवर्ड restore-regex में — "वापस किया गया" भी
       restoration ही है। returnOnly = इस line में सिर्फ़ वापसी लिखी
       है (कोई लेने/trip का ज़िक्र नहीं) — ऐसी entry 00:00 से चलेगी। */
    const restore=/held|hold|restor|charged|closed|close\b|बहाल|चालू|वापस/i.test(line)&&!/not\s+(?:held|hold|closed)/i.test(line);
    const returnOnly=/वापस|return(?:ed|ing)?|restor|बहाल/i.test(line);
    // "Above feeders held" refers only to the explicitly pending group.
    if(restore&&pending.size&&(/above|\ball\b|सभी|उपरोक्त/i.test(line)||feeders.length)){
      const ids=feeders.length?feeders.map(f=>f.id):[...pending.keys()].filter(id=>!pending.get(id).isCapBank);
      let closed=0;for(const id of ids){const p=pending.get(id);if(p){emit(p,times[0],p.remark+'; '+line);pending.delete(id);closed++}}if(closed)continue;
    }
    if(!feeders.length){unparsed.push(line);continue}
    let understood=false;
    for(const feeder of feeders){
      if(feeder.isCapBank&&/open|off|खोल|बंद/i.test(line)){const p=pending.get(feeder.id);if(p){emit(p,times[0],p.remark+'; '+line);pending.delete(feeder.id);understood=true}continue}
      const faultType=feeder.isCapBank?'cap':detectUfrTrip(line)?'ufr':/O\s*\/\s*C.*E\s*\/\s*F/i.test(line)?'ocef':/O\s*\/\s*C/i.test(line)?'oc':/E\s*\/\s*F/i.test(line)?'ef':/B\s*\/\s*D/i.test(line)?'bd':/S\s*\/\s*D|shutdown|शट\s*डाउन|rostering/i.test(line)?'sd':null;
      if(!faultType)continue;
      /* ★ T107a return-only branch — "...का शटडाउन JE द्वारा वापस किया
         गया" (लेने का समय/event नहीं लिखा): startTime बिना emit →
         normalizeRemarkEvent का backstop इसे 00:00 से चलाता है।
         B/D / E/B / attend लिखा हो तो bdsd, वरना वही class। */
      if(['sd','bd','bdsd'].includes(faultType)&&returnOnly&&!pending.has(feeder.id)&&!times[1]){
        const ft2=/B\s*\/\s*D|E\s*\/\s*B|attend/i.test(line)?'bdsd':faultType;
        emit({feederId:feeder.id,faultType:ft2,isCapBank:false,remark:line},times[0],line);
        understood=true;
        continue;
      }
      const data={feederId:feeder.id,startTime:times[0],faultType,isCapBank:!!feeder.isCapBank,remark:line};
      if(times[1])emit(data,times[1],line);else if(!pending.has(feeder.id))pending.set(feeder.id,data);else unparsed.push('पिछली बहाली का समय नहीं मिला: '+line);
      understood=true;
    }
    if(!understood)unparsed.push(line);
  }
  /* ★ T107a tail default — BD-family की खुली entries (लिया
     गया, वापसी नहीं लिखी) भी event बनती हैं endTime=null के साथ;
     normalizeRemarkEvent का backstop इन्हें 24:00 तक गिनता है।
     बाक़ी classes के लिए पहले जैसा unparsed warning। */
  for(const p of pending.values())['bd','bdsd','sd','roasting'].includes(p.faultType)?emit(p,null,p.remark):unparsed.push('End time की पुष्टि बाकी: '+p.remark);
  const unique=[...new Map(events.map(e=>[[e.feederId,e.faultType,e.startTime,e.endTime].join('|'),e])).values()];
  return {...finish(unique,buildAgentReport([{tag:'Offline ML Kit',role:'reader',status:'ok',result:{events:unique}}],{mode:'offline',votedWith:1}),['Offline draft: feeder, relay, start/end time फोटो से जाँचें।',...unparsed.map(s=>'नहीं समझा: '+s.slice(0,160))],null),__rawText:text,__source:'offline',__unparsed:unparsed};
}

async function parseGeminiRemarks(base64jpeg, opts = {}) {
  const prompt = buildRemarksPrompt();
  const zenPrompt = buildRemarksZenPrompt();
  const schema = buildRemarksResponseSchema();

  // Validator/normaliser for ONE model reply. An ARRAY is the
  // contract (empty = valid — a clean sheet has no events);
  // anything else is invalid JSON → the attempt chain moves on.
  // D2: multi-feeder events are exploded BEFORE validation;
  // D4: each reader's own cascade fragments are merged BEFORE the
  // vote so fragmented readers vote the same shape as well-read
  // ones (a fragmented read then agrees with a well-read one
  // instead of creating phantom split buckets).
  const extract = (parsed) => {
    const norm = normalizeRemarkEvents(parsed);
    if (norm === null) return null;
    return { __events: norm.events, __warnings: norm.warnings };
  };

  // Same ALL-GEMINI lineup as the readings race (Google-First
  // strategy; ★ T94 duo): 3.8 anchor chain ∥ 3.1-pro color racer.
  // Event arrays + verbatim remarks need a bigger output budget
  // than the lean reading rows → 2048 tokens for flash tiers.
  // ★ T79: सब racers premium key से शुरू — race pool की सारी keys
  // 429 पर घूमती हैं, वही load spread जैसा readings race में।
  const plan = getFastQuadPlan();
  const keyPool = getRaceKeyPool();
  const tokenBudget = (tag) => /-pro/.test(tag) ? 8192 : 2048;

  /* ════════════════════════════════════════════════════════
     ★ T101 4-KEY PARALLEL RACE (owner directive 12-Oct-2026) —
     DEFAULT (single-anchor config): 4 keys × gemini-3.8-flash
     एक साथ टिप्पणी-sheet पढ़ती हैं; पहली वैध पढ़ाई = FINAL (कोई
     vote/monitor नहीं — "ocr किया हुआ रिजल्ट ही final होगा")।
     Duo (Settings restore) पर नीचे का पुराना vote-वाला दौर।
     ════════════════════════════════════════════════════════ */
  if (plan.readers.length === 1) {
    const anchorR = plan.readers[0];
    const chain = [anchorR.tag, ...GEMINI_MODELS.filter((m) => m !== anchorR.tag)];
    /* ★ T102: धीमे नेट पर race लेनों तक + रिले-पहला में worker 1
       (विवरण ocr.js के T102 ब्लॉक में — वही गणित यहाँ भी)। */
    const netLanes = (() => {
      try {
        const p = netPlan(collectNetInfo());
        return Number.isFinite(p.lanes) && p.lanes > 0 ? p.lanes : KEY_RACE_SIZE;
      } catch { return KEY_RACE_SIZE; }
    })();
    const relayFirst = getRelayMode() === 'first' && (await relayAvailable());
    /* ★ T104 रास्ता-रुका मोड — पिछली scan का पूरा ladder फटा (≤30 मिनट)
       तो 1 worker + हल्की photo (ocr.js के T104 ब्लॉक जैसा)। */
    const strangledMode = !relayFirst && googleRouteStrangledRecently();
    const racePayload = strangledMode
      ? ((await reencodeBase64Jpeg(base64jpeg)) || base64jpeg)
      : base64jpeg;
    const nWorkers = relayFirst
      ? 1
      : strangledMode
        ? 1
        : Math.max(1, Math.min(KEY_RACE_SIZE, keyPool.length, netLanes));
    const acs = Array.from({ length: nWorkers }, () => new AbortController());
    const keyShort = (k) => k ? 'configured key' : '?';
    const startKeys = Array.from({ length: nWorkers }, (_, i) => raceStartKey(i));
    console.log(
      `[remarks] ${anchorR.tag}: ${nWorkers} fallback workers; direct requests are serialized by model ` +
      `(start keys: ${startKeys.map(keyShort).join(' ∥ ')}); ` +
      (relayFirst ? 'रिले-पहला: worker 1 ही — चार keys की race सुपाबेस relay में (T102); ' : '') +
      (strangledMode ? '★ T104 रास्ता-रुका मोड — हल्की photo, 1 worker; ' : '') +
      `पहली वैध पढ़ाई FINAL — कोई vote/monitor नहीं`
    );
    const t0 = nowMs();
    const wSettled = new Array(nWorkers).fill(null);
    let winnerIdx = -1;
    let finished = 0;
    let resolveAll = null;
    const allDone = new Promise((res) => { resolveAll = res; });
    const checkDone = () => { if (winnerIdx >= 0 || finished === nWorkers) resolveAll(); };
    for (let i = 0; i < nWorkers; i++) {
      const start = nowMs();
      withTimeout(
        geminiVisionJson(racePayload, {
          prompt, schema,
          modelChain: chain,
          maxOutputTokens: tokenBudget(anchorR.tag),
          preferKey: startKeys[i],
          extract,
          signal: acs[i].signal,
        }),
        anchorR.timeoutMs, `remarks: ${anchorR.tag} key-worker #${i + 1} (${keyShort(startKeys[i])})`,
        () => acs[i].abort()
      ).then(
        (value) => {
          /* ★ T103: timedOut फ़्लैग — टाइम-आउट पर withTimeout null resolve
             करता है; reason नहीं होता। पहले यही "undefined" बनकर छपता था। */
          wSettled[i] = { ok: !!value, value: value || null, ms: nowMs() - start, timedOut: !value };
          finished++;
          if (value && winnerIdx < 0) {
            winnerIdx = i;
            for (let j = 0; j < nWorkers; j++) {
              if (j !== i) { try { acs[j].abort(); } catch { /* never break the race */ } }
            }
            console.log(`[remarks] ★ T101 key-worker #${winnerIdx + 1} पहली वैध पढ़ाई (${((nowMs() - t0) / 1000).toFixed(1)}s) — FINAL`);
          }
          checkDone();
        },
        (reason) => {
          wSettled[i] = { ok: false, reason, ms: nowMs() - start };
          finished++;
          checkDone();
        }
      );
    }
    await allDone;
    const totalMs = nowMs() - t0;
    let raceInfo = { mode: 'fast-remarks', totalMs, votedWith: 1 };

    if (winnerIdx >= 0) {
      const res = wSettled[winnerIdx].value;
      const entries = wSettled.map((w, i) => {
        if (i === winnerIdx) {
          return { tag: res.__model || anchorR.tag, role: 'key-worker', status: 'ok', ms: w.ms,
            detail: `★ T101 key #${i + 1} (${keyShort(startKeys[i])}) — पहली वैध पढ़ाई = FINAL` };
        }
        if (!w || String(w.reason?.name) === 'AbortError') {
          return { tag: anchorR.tag, role: 'key-worker', status: 'superseded', ms: w ? w.ms : null,
            detail: 'winner आते ही abort — quota बचा' };
        }
        if (w.timedOut) {
          return { tag: anchorR.tag, role: 'key-worker', status: 'timeout', ms: w.ms,
            detail: `समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार — टाइम-आउट` };
        }
        return { tag: anchorR.tag, role: 'key-worker', status: 'error', ms: w.ms,
          detail: (w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 100) };
      });
      const report = buildAgentReport(entries, raceInfo);
      console.log(`[remarks] agent scorecard — ★ T101 4-key race:\n` +
        report.agents.map(a => '• ' + agentReportLine(a)).join('\n'));
      /* ★ T104: पढ़ाई आ गई — रास्ता जी गया, रुका-हुआ flag साफ़। */
      if (strangledMode) clearGoogleRouteStrangled();
      return finish(res.__events || [], report, collectWarnings([res]), null);
    }

    /* सारे workers fail → rescue → Tier-2 → ईमानदार empty (remarks
       कभी throw नहीं करती — readings scan बिखरता नहीं)।
       ★ T101: Zen tiers RETIRE (owner: हर OCR 3.8-flash से)। */
    const failures = wSettled.map((w, i) => {
      if (!w) return `key-worker #${i + 1} (${keyShort(startKeys[i])}): winner-wait abort`;
      /* ★ T103: टाइम-आउट अब ईमानदारी से दिखेगा — "undefined" नहीं */
      if (w.timedOut) return `key-worker #${i + 1} (${keyShort(startKeys[i])}): समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार — टाइम-आउट (नेट धीमा/AI व्यस्त)`;
      return `key-worker #${i + 1} (${keyShort(startKeys[i])}): ${(w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 120)}`;
    });
    /* ★ T103: पुराना चेक (w.ok && !w.value) कभी true नहीं होता था —
       rescue अब तक कभी चला ही नहीं था। अब timedOut फ़्लैग से। */
    const allTimedOut = wSettled.every(w => w && w.timedOut);
    const unavailable = unavailableGeminiError(getRaceKeyPool());
    if (unavailable) {
      clearGoogleRouteStrangled();
      const report = buildAgentReport(wSettled.map(w => ({ tag: anchorR.tag,
        role: 'key-worker', status: 'error', ms: w?.ms,
        detail: unavailable.message })), { mode: 'fast', totalMs: nowMs() - t0, degraded: true });
      return finish([], report, [], unavailable.message);
    }
    /* ★ T104: सारे rescue-रास्ते हल्की photo से (ocr.js जैसा)। */
    const dietB64 = await reencodeBase64Jpeg(base64jpeg);
    const dietPayload = dietB64 || base64jpeg;
    if (allTimedOut) {
      console.warn(`[remarks] सारे ${nWorkers} key-workers TIMEOUT — ★ T104 diet rescue (हल्की photo, ${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s)`);
      const rescueAc = new AbortController();
      try {
        const res = await withTimeout(
          geminiVisionJson(dietPayload, {
            prompt, schema, modelChain: chain,
            maxOutputTokens: tokenBudget(anchorR.tag),
            preferKey: raceStartKey(0), extract,
            signal: rescueAc.signal,
          }),
          RESCUE_DIET_TIMEOUT_MS, 'remarks: T104 diet rescue (हल्की photo, key #1)', () => rescueAc.abort()
        );
        if (res) {
          raceInfo = { ...raceInfo, degraded: true, votedWith: 1, rescued: true };
          const report = buildAgentReport(
            [
              ...wSettled.map((w, i) => ({ tag: anchorR.tag, role: 'key-worker', status: 'timeout',
                ms: w ? w.ms : null, detail: `समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार` })),
              { tag: res.__model || anchorR.tag, role: 'anchor', status: 'rescue', ms: null,
                detail: `★ T104 diet rescue — हल्की photo, अकेला read ${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s` },
            ], raceInfo);
          clearGoogleRouteStrangled();
          return finish(res.__events || [], report, collectWarnings([res]), null);
        }
        failures.push(`rescue (हल्की photo, ${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s): timed out — रास्ता अब भी रुका है`);
      } catch (rescueErr) {
        failures.push(`rescue: ${(rescueErr?.message || String(rescueErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    /* ★ T104: Tier-2 अब हल्की photo + ≥20s (रुके रास्ते पर 15s भारी
       photo के साथ व्यर्थ था)। */
    const t2TimeoutMs = Math.max(Number(plan.fallback.timeoutMs) || 0, 20000);
    for (const fbModel of plan.fallback.altTags) {
      try {
        const fbAc = new AbortController();
        const res = await withTimeout(
          geminiVisionJson(dietPayload, {
            prompt, schema, forceModel: fbModel,
            maxOutputTokens: plan.fallback.maxOutputTokens, extract,
            signal: fbAc.signal,
          }),
          t2TimeoutMs, `remarks: ${fbModel} (Tier-2 retry)`, () => fbAc.abort()
        );
        if (res) {
          raceInfo = { ...raceInfo, degraded: true, votedWith: 1 };
          const report = buildAgentReport(
            [
              ...wSettled.map((w, i) => ({ tag: anchorR.tag, role: 'key-worker',
                status: (w && w.reason) ? 'error' : 'timeout', ms: w ? w.ms : null,
                detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार` })),
              { tag: fbModel, role: 'proFallback', status: 'pro-fallback', ms: null,
                detail: 'Tier-2 retry (8192 budget) — सारे key-workers fail होने पर' },
            ], raceInfo);
          clearGoogleRouteStrangled();
          return finish(res.__events || [], report, collectWarnings([res]), null);
        }
        failures.push(`${fbModel}: Tier-2 timed out — abstained`);
      } catch (fbErr) {
        failures.push(`${fbModel}: Tier-2 ${(fbErr?.message || String(fbErr)).split('\n')[0].slice(0, 120)}`);
      }
    }

    /* ════════════════════════════════════════════════════════
       ★ T104: WEBVIEW RESCUE — native रास्ता रुका हो तो एक कोशिश
       WebView के Chromium network-stack से (विवरण ocr.js के T104
       ब्लॉक में — वही निदान, वही इलाज)।
       ════════════════════════════════════════════════════════ */
    try {
      const wvAc = new AbortController();
      const res = await withTimeout(
        geminiVisionJson(dietPayload, {
          prompt, schema, modelChain: chain,
          maxOutputTokens: tokenBudget(anchorR.tag),
          preferKey: raceStartKey(0), extract,
          signal: wvAc.signal,
          forceWebView: true, /* ★ T104 — Chromium stack */
        }),
        WEBVIEW_RESCUE_TIMEOUT_MS, 'remarks: T104 WebView rescue (Chromium रास्ता)', () => wvAc.abort()
      );
      if (res) {
        raceInfo = { ...raceInfo, degraded: true, votedWith: 1, webviewRescue: true };
        const report = buildAgentReport(
          [
            ...wSettled.map((w, i) => ({ tag: anchorR.tag, role: 'key-worker',
              status: (w && w.reason) ? 'error' : 'timeout', ms: w ? w.ms : null,
              detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार` })),
            { tag: res.__model || anchorR.tag, role: 'webview-rescue', status: 'rescue', ms: null,
              detail: `★ T104 WebView rescue — हल्की photo, Chromium stack से ${Math.round(WEBVIEW_RESCUE_TIMEOUT_MS / 1000)}s` },
          ], raceInfo);
        console.log('[remarks] ★ T104 WebView rescue — Chromium रास्ते से पढ़ाई बची');
        clearGoogleRouteStrangled();
        return finish(res.__events || [], report, collectWarnings([res]), null);
      }
      failures.push(`WebView rescue (Chromium रास्ता, ${Math.round(WEBVIEW_RESCUE_TIMEOUT_MS / 1000)}s): जवाब नहीं आया`);
    } catch (wvErr) {
      failures.push(`WebView rescue: ${(wvErr?.message || String(wvErr)).split('\n')[0].slice(0, 120)}`);
    }
    /* ★ T102 (owner idea 13-Oct-2026): सुपाबेस RELAY RESCUE —
       readings race जैसा ही तराश़ुआ (विवरण ocr.js में)। Relay ग़ायब
       → चुपचाप skip — नीचे ईमानदार empty return वही। */
    if (getRelayMode() !== 'off') {
      try {
        const rel = await relayGeminiText({
          /* ★ T104: हल्की photo — Supabase upload छोटा = जल्दी जवाब। */
          base64jpeg: dietPayload, prompt,
          maxOutputTokens: tokenBudget(anchorR.tag),
          timeoutMs: 120000,
        });
        if (rel && rel.text && rel.finishReason !== 'MAX_TOKENS') {
          const res = extract(extractJson(rel.text));
          if (res && res.__events) {
            raceInfo = { ...raceInfo, degraded: true, votedWith: 1, relayRescue: true };
            const report = buildAgentReport(
              [
                ...wSettled.map((w, i) => ({ tag: anchorR.tag, role: 'key-worker',
                  status: (w && w.reason) ? 'error' : 'timeout', ms: w ? w.ms : null,
                  detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार` })),
                { tag: 'gemini-3.8-flash · सुपाबेस रिले', role: 'relay', status: 'relay', ms: rel.ms || null,
                  detail: 'direct race fail के बाद सुपाबेस से बचाव — चार keys वहाँ race (T102)' },
              ], raceInfo);
            console.log('[remarks] ★ T102 relay rescue — सुपाबेस से पढ़ाई बच गई');
            clearGoogleRouteStrangled();
            return finish(res.__events || [], report, collectWarnings([res]), null);
          }
          failures.push('relay rescue: जवाब valid नहीं आया');
        } else {
          failures.push('relay rescue: relay deploy नहीं है या जवाब नहीं आया');
        }
      } catch (relErr) {
        failures.push(`relay rescue: ${(relErr?.message || String(relErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    const report = buildAgentReport(
      wSettled.map((w, i) => ({ tag: anchorR.tag, role: 'key-worker',
        status: (w && w.reason) ? 'error' : (w ? 'timeout' : 'superseded'),
        ms: w ? w.ms : null,
        detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : (w ? `समय-सीमा ${Math.round(anchorR.timeoutMs / 1000)}s पार` : 'no settle') })),
      raceInfo);
    /* ★ T104: सब-टाइम-आउट = फ़ोन→Google रास्ता रुका — याद रखो
       (अगली टिप्पणी-scan हल्की photo, 1 worker से)। */
    if (allTimedOut) markGoogleRouteStrangled();
    try {
      recordOcrIssue({ level: 'error', flow: 'remarks', stage: '4-key race (सारे fail)',
        message: `सप्लाई पोजीशन टिप्पणी का OCR नहीं हो सका — ${nWorkers} key-workers fail`,
        detail: failures.join('\n').slice(0, 900), ms: nowMs() - t0, net: collectNetInfo(),
        extra: {
          workers: String(nWorkers), model: anchorR.tag,
          ...(allTimedOut ? { routeStrangled: 'हाँ — सब timeout; नेट तेज़ हो सकता है, फ़ोन→Google रुका' } : {}),
        },
        appVersion: APP_VERSION });
    } catch { /* telemetry कभी नहीं तोड़ती */ }
    return finish([], report, [],
      failures.join('\n') +
      (allTimedOut ? `\n⚠ सब "timed out" पर WhatsApp/YouTube चल रहा है? — फ़ोन का नेट ठीक है, फ़ोन से Google का रास्ता रुका है।` : '') +
      `\n🔁 ऐप ने याद रख लिया है — अगली scan हल्की photo से एक ही worker पर अपने-आप try करेगी।` +
      `\n📱 ऐप v${APP_VERSION} (T104)`);
  }

  // ★ A1 FIX (05-Sep-2026 full-audit): every racer owns an
  // AbortController — withTimeout's onTimeout hook aborts the chain
  // the moment that racer's budget expires, so a timed-out reader
  // stops consuming keys/quota in the background (same fix as the
  // readings race in ocr.js). Vote/telemetry semantics unchanged.
  const jobs = plan.readers.map((r, i) => ({
    ...r,
    run: () => {
      const ac = new AbortController();
      return withTimeout(
        geminiVisionJson(base64jpeg, {
          prompt,
          schema,
          forceModel: r.provider === 'gemini-chain' ? undefined : r.tag,
          // ★ TIER35: custom anchor name rides ABOVE the stock chain
          // (default tag → byte-identical stock chain, no change).
          modelChain: r.provider === 'gemini-chain'
            ? [r.tag, ...GEMINI_MODELS.filter((m) => m !== r.tag)]
            : undefined,
          maxOutputTokens: tokenBudget(r.tag),
          preferKey: raceStartKey(i),
          extract,
          signal: ac.signal,
        }),
        r.timeoutMs, `remarks: ${r.tag}`, () => ac.abort()
      );
    },
  }));

  console.log(
    `[remarks] ALL-GEMINI race — ${jobs.length} readers ` +
    `(${jobs.map(j => `${j.tag} ≤${Math.round(j.timeoutMs / 1000)}s`).join(' ∥ ')}); ` +
    `premium-key start (${keyPool.length} keys under each); ` +
    `gemini-3.1-pro fallback + Muse Spark last-resort + MiMo emergency stand by`
  );

  const t0 = nowMs();
  const timed = jobs.map(j => {
    const start = nowMs();
    return j.run().then(
      value => ({ ok: true, value, ms: nowMs() - start }),
      reason => ({ ok: false, reason, ms: nowMs() - start })
    );
  });
  const outcomes = await Promise.allSettled(timed);
  const totalMs = nowMs() - t0;

  const readers = [];
  const failures = [];
  const statusByJob = [];
  outcomes.forEach((o, i) => {
    const w = o.value;
    if (w.ok && w.value) {
      readers.push({ role: jobs[i].role, tag: w.value.__model || jobs[i].tag, result: w.value, jobIndex: i, ms: w.ms });
      statusByJob[i] = 'ok';
    } else if (w.ok) {
      statusByJob[i] = 'timeout';
      failures.push(`${jobs[i].tag}: timed out after ${Math.round(jobs[i].timeoutMs / 1000)}s — abstained`);
    } else {
      statusByJob[i] = 'error';
      failures.push(`${jobs[i].tag}: ${(w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 120)}`);
    }
  });

  // Honest-vote guard — identical to the readings race: if the
  // anchor chain degraded onto a forced racer's model, that pair
  // is one model twice; drop the duplicate from the tally.
  if (readers.length >= 2) {
    const anchor = readers.find(r => r.role === 'anchor');
    if (anchor && anchor.result.__model) {
      for (let i = readers.length - 1; i >= 1; i--) {
        if (readers[i].result.__model === anchor.result.__model) {
          failures.push(`${readers[i].tag}: duplicate of anchor model — dropped from tally`);
          statusByJob[readers[i].jobIndex] = 'duplicate';
          readers.splice(i, 1);
        }
      }
    }
  }

  const entriesFor = (extra = {}) => jobs.map((j, i) => {
    const w = outcomes[i].value;
    let status = statusByJob[i];
    let detail = null;
    let result = null;
    if (status === 'ok' || status === 'single') {
      result = w.value;
      if (extra.singleJobIndex === i) {
        status = 'single';
        detail = 'sole survivor — race degraded to a single read';
      }
    } else if (status === 'timeout') {
      detail = `abstained at ${Math.round(j.timeoutMs / 1000)}s budget`;
    } else if (status === 'error') {
      detail = (w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 100);
    } else if (status === 'duplicate') {
      detail = 'anchor chain fell back to this model — duplicate dropped';
    }
    return {
      tag: result ? (result.__model || j.tag) : j.tag,
      role: j.role,
      status, ms: w.ms, result, detail,
    };
  });

  let events = [];
  let raceInfo = { mode: 'fast-remarks', totalMs, votedWith: readers.length };

  if (readers.length === 0) {
    // ★ TIER68 SLOW-NETWORK RESCUE (mirrors ocr.js): when EVERY
    // remarks racer abstained on pure TIMEOUT (slow network — no
    // API errors), one sequential anchor read retries alone with a
    // generous budget before the pro fallback fires. Remarks never
    // throw, so the readings scan beside it is never disturbed.
    const allTimedOut = jobs.length > 0 && jobs.every((j, i) => statusByJob[i] === 'timeout');
    if (allTimedOut) {
      console.warn(
        `[remarks] all ${jobs.length} racers abstained on TIMEOUT — slow network suspected; ` +
        `TIER68 rescue: single sequential anchor read at 75s (no upload contention)`
      );
      const rescueAc = new AbortController();
      try {
        const res = await withTimeout(
          geminiVisionJson(base64jpeg, {
            prompt,
            schema,
            forceModel: undefined,
            modelChain: [plan.readers[0].tag, ...GEMINI_MODELS.filter((m) => m !== plan.readers[0].tag)],
            maxOutputTokens: tokenBudget(plan.readers[0].tag),
            preferKey: raceStartKey(0),
            extract,
            signal: rescueAc.signal,
          }),
          75000, 'remarks: slow-network rescue (anchor)', () => rescueAc.abort()
        );
        if (res) {
          events = res.__events || [];
          raceInfo = { ...raceInfo, degraded: true, votedWith: 1, rescued: true };
          const report = buildAgentReport(
            [
              ...entriesFor(),
              { tag: res.__model || plan.readers[0].tag, role: 'anchor', status: 'rescue', ms: null,
                detail: 'slow-network rescue — single read at 75s after both racers timed out' },
            ],
            raceInfo
          );
          console.log(`[remarks] slow-network rescue read succeeded with ${res.__model || plan.readers[0].tag}`);
          return finish(events, report, collectWarnings([res]), null);
        }
        failures.push(`rescue: timed out after 75s — network बहुत slow, pro fallback की कोशिश जारी`);
      } catch (rescueErr) {
        failures.push(`rescue: ${(rescueErr?.message || String(rescueErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    // TIER 2 — gemini-3.1-pro (strict 15s, 8192-token budget).
    console.warn(`[remarks] सभी racers failed — pro fallback engaged:\n${failures.join('\n')}`);
    for (const proModel of plan.fallback.altTags) {
      try {
        // ★ A1 FIX: pro-fallback attempt abortable — budget expiry
        // kills the chain instead of letting it burn in the background.
        const proAc = new AbortController();
        const res = await withTimeout(
          geminiVisionJson(base64jpeg, {
            prompt, schema, forceModel: proModel,
            maxOutputTokens: plan.fallback.maxOutputTokens, extract,
            signal: proAc.signal,
          }),
          plan.fallback.timeoutMs, `remarks: ${proModel} (fallback tier)`, () => proAc.abort()
        );
        if (res) {
          events = res.__events || [];
          raceInfo = { ...raceInfo, degraded: true, votedWith: 1 };
          const report = buildAgentReport(
            [
              ...entriesFor(),
              { tag: proModel, role: 'proFallback', status: 'pro-fallback', ms: null,
                detail: 'engaged after the 4-way flash race failed — single source, no vote' },
            ],
            raceInfo
          );
          console.log(`[remarks] pro-fallback succeeded with ${proModel} — ${events.length} events`);
          return finish(events, report, collectWarnings([res]), null);
        }
        failures.push(`${proModel}: timed out after ${Math.round(plan.fallback.timeoutMs / 1000)}s (fallback tier)`);
      } catch (proErr) {
        failures.push(`${proModel}: ${(proErr?.message || String(proErr)).split('\n')[0].slice(0, 120)}`);
      }
    }

    // TIER 3 + 4 — ZEN last resorts. Muse Spark 1.2 (Tier-3, owner
    // spec 05-Sep-2026 — MUSE_SPARK_IN_OCR_FLOW=true) fires only
    // when the Google APIs failed completely (flash race + pro
    // fallback both dead); MiMo 2.5 is the Tier-4 absolute
    // emergency after it. Same chain as the readings race.
    console.warn(`[remarks] flash race + pro fallback failed — ` +
      `${MUSE_SPARK_IN_OCR_FLOW ? 'Zen last resorts' : 'MiMo absolute-emergency'} engaged:\n${failures.join('\n')}`);
    const zenTiers = [
      MUSE_SPARK_IN_OCR_FLOW && {
        model: plan.lastResort.tag, role: 'lastResort', status: 'last-resort',
        detail: 'engaged after the Google APIs failed completely',
        zopts: { prompt: zenPrompt, extract, timeoutMs: plan.lastResort.timeoutMs, reasoningEffort: plan.lastResort.reasoningEffort } },
      {
        model: plan.emergency.tag, role: 'emergency', status: 'emergency',
        detail: 'absolute final option — engaged after the Google fallbacks all failed (may take 60-90s)',
        zopts: { prompt: zenPrompt, extract } },
    ].filter(Boolean);
    for (const tier of zenTiers) {
      try {
        const res = await ocrWithZenModel(base64jpeg, null, null, null, tier.model, tier.zopts);
        events = res.__events || [];
        raceInfo = { ...raceInfo, degraded: true, lastResortUsed: true, votedWith: 1 };
        const report = buildAgentReport(
          [
            ...entriesFor(),
            { tag: tier.model, role: tier.role, status: tier.status, ms: null, detail: tier.detail },
          ],
          raceInfo
        );
        console.log(`[remarks] ${tier.status} succeeded with ${tier.model} — ${events.length} events`);
        return finish(events, report, collectWarnings([res]), null);
      } catch (zenErr) {
        failures.push(`${tier.model}: ${(zenErr?.message || String(zenErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    // Total failure — REMARKS ONLY. Never throw: the readings scan
    // that runs beside this parser must not be disturbed.
    const report = buildAgentReport(entriesFor(), raceInfo);
    return finish([], report, [], failures.join('\n'));
  }

  if (readers.length === 1) {
    console.warn(`[remarks] race degraded to single read (${readers[0].tag})`);
    events = readers[0].result.__events || [];
    raceInfo = { ...raceInfo, degraded: true, votedWith: 1 };
    const report = buildAgentReport(
      entriesFor({ singleJobIndex: readers[0].jobIndex }),
      raceInfo
    );
    return finish(events, report, collectWarnings([readers[0].result]), null);
  }

  // ≥2 survivors → event-level consensus vote…
  let voted = voteRemarkEvents(readers.map(r => ({ tag: r.tag, result: r.result.__events || [] })));
  // …then D4 residual cascade merge — catches cross-reader
  // fragmentation (e.g. one reader read the whole lifecycle as a
  // single event while another split trip/bd into two touching
  // events: the vote keeps both buckets, this merge collapses them
  // back into ONE continuous event so the downtime is never
  // double-counted across boxes).
  const cascadesBefore = voted.filter(e => e.cascade).length;
  events = mergeCascadedEvents(voted);
  const cascadesMerged = events.filter(e => e.cascade).length;
  raceInfo = {
    ...raceInfo, votedWith: readers.length,
    cascades: cascadesMerged,
    rosteringEvents: events.filter(e => e.outageType).length,
  };
  const report = buildAgentReport(entriesFor(), raceInfo);

  // Remarks-specific scoring — buildAgentReport leaves the row
  // counters null (no prev/curr map to grade), so we fill them
  // here against the final event list. Same honesty rules: solo /
  // fallback reads keep accuracy null (no vote to grade against).
  for (const a of report.agents) {
    if (a.status === 'ok') {
      const src = (entriesFor().find(e => e.tag === a.tag && e.status === 'ok'))?.result;
      if (src?.__events) {
        const s = scoreRemarksReader(src.__events, events);
        a.rowsSeen = s.rowsSeen;
        a.rowsMatched = s.rowsMatched;
        a.rowsMismatched = s.rowsMismatched;
        a.rowsAbstained = s.rowsAbstained;
        a.accuracy = s.accuracy;
        a.perfect = s.perfect;
      }
    }
  }

  const warnings = collectWarnings(readers.map(r => r.result));
  const mismatches = events.filter(e => e.durationMismatch).length;
  const confirmed = events.filter(e => e.confirmed).length;
  const typeSplits = events.filter(e => e.typeSplit).length;
  const rostering = events.filter(e => e.outageType).length;
  console.log(
    `[remarks] ALL-GEMINI vote [${readers.map(r => r.tag).join(', ')}]: ` +
    `${events.length} events (${confirmed} confirmed ≥2 readers, ` +
    `${events.length - confirmed} single-reader, ${typeSplits} split fault-type, ` +
    `${rostering} rostering-class, ${cascadesMerged} cascade lifecycle)` +
    (cascadesMerged !== cascadesBefore
      ? ` — D4 merge collapsed ${voted.length - events.length + cascadesMerged - cascadesBefore} fragment(s)`
      : '')
  );
  if (mismatches > 0) {
    console.warn(`[remarks] JS duration recompute overrode the AI's arithmetic on ${mismatches} event(s)`);
  }
  console.log(
    `[remarks] agent scorecard — who read the remarks perfectly:\n` +
    report.agents.map(a => '• ' + agentReportLine(a)).join('\n')
  );
  return finish(events, report, warnings, null);
}

function collectWarnings(readerResults) {
  const out = [];
  for (const r of readerResults || []) {
    for (const w of (r?.__warnings || [])) out.push(w);
  }
  return out;
}

function finish(events, report, warnings, error) {
  /* ★ T103 (13-Oct-2026, owner directive "इश्यू ऑनलाइन + ऐप पर दिखे"):
     टिप्पणी-camera का हर नतीजा यहीं से एक जगह दर्ज — error आया →
     🔴 error (ऐप panel + सुपाबेस row); या race किसी कठिन रास्ते
     (rescue / relay / Tier-2) से बची → 🟡 warn — निदान का सोना।
     सामान्य सफल race कुछ नहीं लिखती (शोर नहीं)। */
  try {
    const race = (report && report.race) || {};
    if (error) {
      recordOcrIssue({
        level: 'error', flow: 'remarks', stage: 'टिप्पणी OCR',
        message: 'सप्लाई पोजीशन टिप्पणी का OCR नहीं हो सका (सारे key-workers fail)',
        detail: String(error).slice(0, 900),
        ms: Number.isFinite(Number(race.totalMs)) ? Number(race.totalMs) : null,
        net: collectNetInfo(),
        appVersion: APP_VERSION,
      });
    } else if (race.degraded) {
      recordOcrIssue({
        level: 'warn', flow: 'remarks',
        stage: race.relayRescue ? 'सुपाबेस रिले' : (race.rescued ? 'rescue (धीमा नेट)' : 'Tier-2 fallback'),
        message: `टिप्पणी पढ़ी गई पर कठिन रास्ते से — ${(events || []).length} events`,
        detail: (report.agents || []).map(a => `${a.tag || a.role} (${a.status})`).slice(0, 8).join(' · '),
        ms: Number.isFinite(Number(race.totalMs)) ? Number(race.totalMs) : null,
        net: collectNetInfo(),
        appVersion: APP_VERSION,
      });
    }
  } catch { /* telemetry कभी scan नहीं तोड़ती */ }
  return {
    events: events || [],
    __agents: report.agents,
    __race: report.race,
    __warnings: warnings || [],
    __error: error || null,
  };
}

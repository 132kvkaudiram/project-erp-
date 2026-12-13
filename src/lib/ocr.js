import {enhanceOcrCanvas,highQualityDrawing} from './ocrImageQuality.js';
import {compactDailyPrompt} from './ocrCompactPrompts.js';
/* ============================================================
   OCR ENGINE — Multi-provider (Gemini + MiMo/Muse via OpenCode Zen)
   ------------------------------------------------------------
   Provider priority is controlled by getOcrProvider():
     "auto"    → ALL-GEMINI FAST RACE (03-Sep-2026, "Google-First"
                 strategy per owner spec). ★ T94 (10-Oct-2026):
                 Antigravity model-picker + Google deprecation mail —
                 3.7/3.6/3.1-pro सब "Leaving Soon", long-term बचेगा
                 सिर्फ 3.8 Flash। TWO Gemini readers race the photo
                 in PARALLEL via Promise.allSettled, each individually
                 capped by a hard timeout:
                   1. gemini-3.8-flash — PRIMARY ANCHOR (25s, full
                                      key/model chain underneath)
                   2. gemini-3.1-pro — quality racer #2 (35s),
                                      reads the ORIGINAL COLOR photo
                 Then a per-row MAJORITY VOTE decides what fills
                 each input box (2/2 agree → verified auto-fill;
                 weaker → flagged + one-tap pick).
                 FALLBACK TIERS (sequential, engaged only when the
                 Tier-1 race fails or returns invalid JSON):
                   Tier 2: gemini-3.1-pro — strict 15s cap + 8192-
                           token budget (thinking tokens can't
                           truncate the JSON)
                   Tier 3: Muse Spark 1.2 (OpenCode Zen) — last
                           resort, only if the Google APIs fail
                           completely
                   Tier 4: MiMo 2.5 — absolute final emergency
                           (60-90s), where slow beats no answer.
     "gemini"  → dual-read vote (2 Gemini models)
     "mimo"    → MiMo (OpenCode Zen) chain only

   BUG-1 FIXES:
   1. CORS — https://opencode.ai/zen/v1 does NOT send
      `Access-Control-Allow-Origin`, so browser `fetch()` from a
      web/Capacitor-WebView origin fails with "Failed to fetch".
      We now use @capacitor-community/http on Android (native fetch,
      no CORS) and fall back to fetch() on web with a clear error
      message explaining the CORS limitation.
   2. Timeout — 90s AbortController (was 60s) + retry-once on
      network errors.
   3. Request shape — MiMo's free tier rejects `image_url` with
      data-URI on most models ("Upstream request failed"). We still
      send the OpenAI-standard `image_url` data-URI shape; if the
      upstream rejects it, we surface the provider's error verbatim
      so the user knows vision isn't supported for that model.
   4. Reasoning models — `mimo-v2.5-free` is a reasoning model that
      burns the entire `max_tokens` budget on `reasoning_tokens` and
      returns `content: null`. We send `max_tokens: 4096` and extract
      content from `reasoning` if `content` is null.
   5. Clear error messages — user-friendly Hindi/English explaining
      CORS / quota / network / invalid-key causes.

   Usage:
     import { ocrLogSheet } from '../lib/ocr.js';
     const readings = await ocrLogSheet(base64jpeg, feeders);
     // readings = { 'f_132_gola::import': { prev: 1493834, curr: 1494504 }, ... }
   ============================================================ */

// ── Gemini model chain ─────────────────────────────────────
// Live-probed 01-Sep-2026 against BOTH bundled AI Studio keys
// (probe script: scripts/probe_gemini_vision.mjs, real logsheet photo):
//   ✅ gemini-3.8-flash        — PRIMARY ANCHOR (03-Sep-2026 owner
//                                spec, "recently launched 3.8 Flash").
//                                ★ T94: Antigravity picker में इकलौता
//                                warning-free Gemini — भविष्य की पूरी
//                                race इसी पर टिकी है।
//   ⛔ gemini-3.7-flash        — ★ T93 (10-Oct-2026): Google का मेल —
//                                "[Deprecation] Gemini 3.7 Flash has
//                                been deprecated and auto-redirected" —
//                                सारा traffic अपने-आप 3.8 पर जाता है।
//                                यानी chain/race में 3.7 का step बस
//                                3.8 का ही duplicate था (वही दोबारा
//                                upload) — chain और race दोनों से निकाला।
//   ⛔ gemini-3.6-flash        — ★ T94 (10-Oct-2026): Antigravity
//                                model-picker में "Leaving Soon" —
//                                race/chain से RETIRED।
//   ⛔ gemini-3.5-flash / -lite, 3.1-flash-lite, 3-flash-preview —
//                                ★ T94: पुरानी पीढ़ी, चेन से RETIRED
//                                (उन पर गिरना बंद 3.8-redirect की
//                                duplicate-upload बीमारी लौटाता)।
//   ✅ gemini-3.1-pro(-preview) — ★ T94 दूसरा — और आख़िरी बचा —
//                                Gemini एजेंट (owner directive 10-Oct:
//                                "दो ही एजेंट रह जायेंगे जैमिनी के
//                                3.8 फ्लैश और 3.1 pro")। Racer #2
//                                (35s) + Tier-2 sequential fallback
//                                (strict 15s + 8192-token budget)।
//                                Antigravity में इसके भी आगे "Leaving
//                                Soon" चिन्ह था — जब तक जवाब देता
//                                है quality vote के लिए बेहतरीन;
//                                बंद हो तो honest-vote guard इसे race
//                                से ख़ुद-ब-ख़ुद गिरा देगा और 3.8+
//                                Muse/MiMo ladder चलती रहेगी।
//   ⛔ Nano Banana family (gemini-3.1-flash-image / -lite-image /
//      gemini-3-pro-image) — image-GENERATION models: they OUTPUT images,
//      not JSON text, and their tiny free quota is already 429 on both
//      keys → wrong tool for reading EXTRACTION (needs text-out).
//   ⛔ live / tts / live-translate / transcribe / omni — wrong modality
//      (WebSocket-only or audio-first) → API rejects image input.
// Muse Spark 1.2 + MiMo 2.5 (OpenCode Zen) are BOTH out of the race
// (03-Sep-2026 "Google-First" spec) — Muse Spark is the Tier-3 last
// resort (Google APIs failed completely) and MiMo 2.5 the Tier-4
// absolute emergency. See getFastQuadPlan() / ocrWithQuadConsensus().
// ★ TIER35: exported so the audit suite can pin the aiModelSettings
// defaults against these single sources (no silent drift).
export const GEMINI_MODELS = [
  'gemini-3.8-flash',       // ★ T99 SINGLE-ANCHOR — इकलौता ज़िंदा long-term safe Gemini
];
/* ★ T102: ऐप का version — failure-messages में ईमानदारी से दिखे ताकि
   पुराने build पर हुई scan की गड़बड़ी नए build के सिर न मढ़े
   (T96 की सीख — scan-log बिना version के अधूरा सबूत था)। */
export const APP_VERSION = '1.4.17';
// ★ T99 (11-Oct-2026, PC live-test का नतीजा): gemini-3.1-pro HTTP 404
//    "model not found" दे रहा है — Google ने उसे API से हटा दिया।
//    T94 का duo (3.8 Flash + 3.1 Pro) अब नहीं चल सकता: मरा racer
//    हर scan पर फिरता, 404 पर वही photo दोबारा 3.8 पर चढ़ती (T93
//    duplicate-upload बीमारी)। Race अब SINGLE-ANCHOR — 3.8 Flash,
//    उसके नीचे key-rotation chain + Tier-2 retry + Zen ladder।
//    Racer #2 कभी लौटे (restore) तो Settings → AI racers से जोड़ें
//    (validation 1-2 racers स्वीकारती है) — GEMINI_FAST_SECOND वह
//    legacy नाम है जिसे Owner ने पिछले duo में इस्तेमाल किया था।
export const GEMINI_FAST_SECOND = 'gemini-3.1-pro'; // ★ T99: legacy racer-#2 name (404 — restore हेतु reference only)
// Tier-2 fallback models — race fail/invalid JSON पर IN ORDER।
// ★ T99: 3.1-pro मर चुका है (404) — Tier-2 अब 3.8-flash retry है
//    (नए key से, strict 15s, 8192-token budget वही)।
export const GEMINI_PRO_FALLBACK = ['gemini-3.8-flash'];
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// ── API keys — injected from `.env` at build time or Settings ──
// Never hardcode API keys in source; configure `.env` locally
// (see `.env.example`) or enter keys at runtime via Settings.
const BUILD_OCR_KEYS = typeof __KAURIRAM_OCR_KEYS__ === 'undefined' ? {} : __KAURIRAM_OCR_KEYS__;
const GEMINI_BUNDLED_KEYS = [...new Set((BUILD_OCR_KEYS.gemini || []).map((k) => String(k || '').trim()).filter(Boolean))];

// ── OpenCode Zen config (MiMo + fallback vision models) ────
const MIMO_BASE        = 'https://opencode.ai/inference/v1';
// Vision-capable free models — tried in order, first success wins.
// mimo-v2.5-free is primary; muse-spark and deepseek are fallbacks
// in case mimo rejects image input or quota is exhausted.
const MIMO_MODELS = [
  'mimo-v2.5-free',                  // Primary — reasoning model with vision
  'muse-spark-1.3-contributor-free', // Fallback #1 — Muse Spark 1.3 (vision)
];
// ── Fast-race Zen readers (OpenCode Zen) ────────────────
// Muse Spark 1.3 — Tier-3 LAST RESORT of the "auto" race (03-Sep-2026
// "Google-First" spec): engaged only when the 4-way Gemini flash race
// AND the gemini-3.1-pro fallback both fail ("Google APIs fail
// completely"). Non-reasoning → answers in seconds once engaged; the
// "xhigh" effort rides along as reasoning_effort (with a one-shot
// retry without it if the gateway 400s on the param). Country-blocked
// from non-India egress IPs but production-proven from India devices —
// the call runs ON-DEVICE via native HTTP (no CORS proxy, direct hop
// from the India runtime), so it is both reachable and fast there.
export const MUSE_SPARK_MODEL = 'muse-spark-1.3-contributor-free';
const ZEN_MUSE_EFFORT = 'xhigh';
// ── OWNER SPEC (05-Sep-2026 follow-up): the Tier-1 race stays
// pure Google (2 Gemini racers — ★ T94: 3.8 anchor + 3.1-pro;
// Muse Spark is
// NEVER a racer), and Muse Spark is RE-ENGAGED as the Tier-3 LAST
// RESORT in BOTH races (readings + remarks): it fires only after
// the 4-way flash race AND the gemini-3.1-pro fallback both fail
// ("Google APIs fail completely"). MiMo 2.5 stays the Tier-4
// absolute emergency after it. Exported so remarksParser.js +
// contract tests pin the current behaviour.
export const MUSE_SPARK_IN_OCR_FLOW = true;
// MiMo 2.5 free — Tier-4 ABSOLUTE EMERGENCY (60-90s reasoning
// latency). Engaged only when the flash race, the pro fallback AND
// Muse Spark are all dead, where slow beats nothing.
export const MIMO_LAST_RESORT = 'mimo-v2.5-free';

// ── Fast-race timeout budgets (ms) ──────────────────────
// Hard wall-clock caps per reader. A reader that exceeds its budget
// resolves null (ABSTAINS) — it can never hold the consensus race
// hostage, so the operator never waits on a hanged model.
const RACE_TIMEOUT = {
  anchor: 45000,    // ★ T105: 25→45s — mobile 4G uplink पर 250KB photo upload + AI inference; 25s बहुत कम था (13-Oct issue report: सारे workers timeout)
  pro: 50000,       // gemini-3.1-pro racer #2 — heavy model, 50s (★ T94→T105)
  proFallback: 30000, // ★ T105: 15→30s — Tier-2 sequential retry; 15s में photo upload ही नहीं होता था mobile पर
  muse: 30000,      // Tier-3 Muse Spark last resort — bounded queue headroom
};
/* ★ TIER68 SLOW-NETWORK RESCUE (27-Sep-2026 owner report): daily-
   entry scan at 11:17 died completely — all 4 flash racers AND both
   pro fallbacks TIMED OUT inside their 15-25s spec budgets (तब के
   4-racer युग की घटना; ★ T94 दो-reader race में भी यह rescue वही
   काम करती है — दोनों racers शुद्ध timeout पर मरें तो अकेला
   sequential anchor read), then the
   Zen last-resorts NPE'd on the torn-down connection. Root cause:
   the phone network was too slow that morning; 4 parallel image
   uploads sharing one thin uplink cannot fit 15-25s. The fast-wave
   budgets stay EXACTLY per owner spec — but when EVERY racer
   abstains on TIMEOUT (pure slowness, zero API errors), ONE
   sequential anchor read now retries alone on the whole pipe with
   this generous budget. Fast networks never see the rescue; slow
   networks get a working scan instead of a dead one. */
const RESCUE_TIMEOUT_MS = 75000; // single upload + model time on a slow pipe
/* ══════════════════════════════════════════════════════════
   ★ T104 ROUTE-GUARD (13-Oct-2026 फटी scan का निदान):
   status-bar meter 0-19 KB/s पूरी scan के दौरान, पर उसी
   फ़ोन से Supabase (issue-report) 271 KB/s पर गया और 4 घंटे
   बाद speedtest 160 Mbps — यानी नेट तेज़ था, बस फ़ोन से Google
   के server तक का रास्ता (uplink) उस सुबह रुका था। चारों
   key-workers एक ही photo की 4 प्रतिलिपियाँ उसी मरी हुई pipe
   पर चढ़ा रहे थे (1024px ≈ 250-400KB × 4) — सबकी समय-सीमा
   upload में ही फटी। इलाज:
     1. हल्की photo (diet) — rescue के रास्तों पर 896px q0.62
        re-encode (~60-70% छोटा payload)
     2. WebView (Chromium) रास्ता — native OkHttp रुका हो तो
        दूसरा network-stack एक कोशिश
     3. रास्ता-रुका याद रखना — पूरा ladder फटे तो flag; अगली
        scan (≤30 मिनट) 1 ही worker + हल्की photo से शुरू
     (साथ में aiModelSettings में मरे models का auto-retire)
   ══════════════════════════════════════════════════════════ */
const ROUTE_STRANGLED_KEY = 'kauriram_google_route_strangled_at';
export const ROUTE_STRANGLED_TTL_MS = 30 * 60 * 1000; // tests पिन करते हैं
/** ★ T104: पूरा direct ladder फटा — रास्ता रुका याद रखो। */
export function markGoogleRouteStrangled() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(ROUTE_STRANGLED_KEY, String(Date.now()));
    }
  } catch { /* private-mode — चुपचाप */ }
}
export function clearGoogleRouteStrangled() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(ROUTE_STRANGLED_KEY);
  } catch { /* never throws */ }
}
/** ★ T104: क्या पिछली scan (TTL के भीतर) रास्ता-रुका मोड में मरी थी? */
export function googleRouteStrangledRecently(ttlMs = ROUTE_STRANGLED_TTL_MS) {
  try {
    if (typeof localStorage === 'undefined') return false;
    const t = Number(localStorage.getItem(ROUTE_STRANGLED_KEY));
    return Number.isFinite(t) && t > 0 && (Date.now() - t) < ttlMs;
  } catch { return false; }
}
/* ★ T104 diet: rescue-रास्तों पर photo का re-encode — 896px q0.62
   (meter digits अब भी साफ़ पढ़े जाते हैं; healthy नेट की primary
   race इसे कभी नहीं छूती — पूरी क्वालिटी वही रहती है)। */
export const OCR_DIET = Object.freeze({ maxPx: 896, quality: 0.62 });
export const RESCUE_DIET_TIMEOUT_MS = 75000;   /* ★ T105: 45→75s — हल्की photo, अकेला read; mobile 4G पर ज़रूरत */
export const WEBVIEW_RESCUE_TIMEOUT_MS = 60000; /* ★ T105: 40→60s — Chromium stack, एक कोशिश */
/* ★ T101 (owner directive 12-Oct-2026): "अपने पास जैमिनी की 4 keys
   हैं जिसमे एक प्रीमियम है बाकी 3 जनरल — हर key के लिए अलग
   अलग जैमिनी 3.8 फ्लैश से OCR — एक साथ चार गुना काम"। Readings +
   टिप्पणी (remarks) races में इतने parallel key-workers एक ही
   photo पर दौड़ते हैं — पहली वैध पढ़ाई FINAL (कोई vote/monitor
   नहीं), बाक़ी workers उसी क्षण abort। ERP भाग इसी सूचकांक से
   अपनी key पाते हैं (raceStartKey)। */
export const KEY_RACE_SIZE = 2; // Owner: Primary + Secondary active; remaining keys fallback only.
/* Headroom over the request timeout before a core-plugin call is
   declared "hung" — the core plugin carries its own native
   connect/read timeouts, so anything slower than the caller's own
   budget is the network, not a broken bridge (TIER68 fix: the old
   flat 10s sanity race false-positived on every slow request). */
const CORE_SANITY_HEADROOM_MS = 5000;


/* ============================================================
   Provider selection
   ============================================================ */
import {normalizeOcrProvider,assertOcrScanProvider} from './ocrProviderSelection.js';
export function getOcrProvider() {
  if (typeof localStorage === 'undefined') return 'gemini';
  const p = localStorage.getItem('ocr_scan_choice') || 'gemini';
  return normalizeOcrProvider(p);
}
export function setOcrProvider(p) {
  assertOcrScanProvider(p);
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem('ocr_scan_choice',p);
  globalThis.window?.dispatchEvent(new Event('kauriram-ocr-provider-changed'));
}

/* ============================================================
   Gemini key management
   ============================================================ */
/* ── ★ T92 MULTI-KEY POOL (owner directive 10-Oct-2026: "सुधार के
   लिए हम और प्रीमियम key, जैमिनी key दे सकते हैं") — Settings में
   अब एक साथ कई keys डाली जा सकती हैं (एक लाइन में एक)।
   • पहली key = प्राथमिक (पुराना 'gemini_api_key' slot — हर मौजूदा
     consumer वैसा ही चलता रहता है)
   • ≥2 user keys → हर racer/strip अपनी key पर बँटता है (round-robin
     spread) — एक key पर 429/RPM का ढेर नहीं गिरता, कई keys का
     जल्दाबिन एक साथ खर्च होता है
   • कोई user key नहीं → T79 वाला व्यवहार (bundled premium key सब
     racers की पहली key) — बिल्कुल अपरिवर्तित
   • हर key की अपनी chain में बाक़ी सारी keys घूमती रहती हैं (429 पर
     fallback), इसलिए spread से resilience कम नहीं होता। */
const LS_GEMINI_KEYS = 'gemini_api_keys';
export function getGeminiKeys() {
  const out = [];
  const push = (k) => {
    const s = String(k || '').trim();
    if (s && !out.includes(s)) out.push(s);
  };
  if (typeof localStorage !== 'undefined') {
    try {
      const arr = JSON.parse(localStorage.getItem(LS_GEMINI_KEYS) || '[]');
      if (Array.isArray(arr)) arr.forEach(push);
    } catch { /* corrupt array — ignore, fall back to legacy slot */ }
    const legacy = (localStorage.getItem('gemini_api_key') || '').trim();
    if (legacy && !out.includes(legacy)) out.unshift(legacy);
  }
  return out;
}
/** कई keys सेव करो (textarea की लाइनें / array)। पहली key legacy
 *  slot में भी लिखी जाती है ताकि getGeminiKey() के सारे पुराने
 *  consumers बिना बदले वही primary देखें। @returns {string[]} */
export function saveGeminiKeys(input) {
  resetOcrAvailability();
  preflightUntil = 0;
  const lines = Array.isArray(input) ? input : String(input || '').split(/[\n,;]+/);
  const keys = [...new Set(lines.map((s) => String(s || '').trim()).filter(Boolean))];
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(LS_GEMINI_KEYS, JSON.stringify(keys));
    localStorage.setItem('gemini_api_key', keys[0] || '');
  }
  return keys;
}
export function getGeminiKey() {
  return GEMINI_BUNDLED_KEYS[0] || getGeminiKeys()[0] || '';
}
/* ── RACE KEY POOL — 4-key load spread (TIER59, 24-Sep-2026:
   premium key leads; owner directive 04-Sep-2026 "तीनों keys एक साथ
   काम में लें" carried forward — every baked key works TOGETHER so
   the token load is spread and no single key is hammered).
   The ACTIVE key (user's Settings override or the bundled PRIMARY)
   leads, followed by the remaining bundled keys in chain order.
   Both races assign the racers round-robin from this pool — with
   4 bundled keys the 4 racers go [K1, K2, K3, K4], so EVERY racer
   starts on its OWN key (premium anchor + one legacy key each); with
   a user key set, the spread rotates behind it. Every racer still
   rotates onto the FULL chain inside its own attempt list (429 on
   its starting key → next key), so the spread costs zero resilience.
   ★ T92: user की अतिरिक्त keys pool में primary के ठीक बाद जुड़ती
   हैं (429-rotation में पहले वे आती हैं, bundled बाद में)। */
export function getRaceKeyPool() {
  const users = getGeminiKeys();
  return [...new Set([...GEMINI_BUNDLED_KEYS, ...users])];
}
/** ★ T101 (owner directive 12-Oct-2026): हर key अपना अलग OCR-worker —
 *  round-robin spread सदा-सदा के लिए लाइव। पुराना T79 "सब प्रीमियम
 *  key से शुरू" retire: चारों baked keys (premium + 3 जनरल) एक ही
 *  पल पर साथ चलती हैं, हर worker की शुरुआती key अलग — 4×3.8-flash
 *  साथ-साथ, RPM बँटती है, एक key पर भीड़ नहीं पड़ती। हर worker की
 *  chain में बाक़ी keys वैसे भी 429 पर घूमती रहती हैं (resilience
 *  वही, load-spread अब हमेशा)।
 *  ★ T92 विरासत: user की अपनी keys pool में सबसे ऊपर — owner की
 *  keys पहले, bundled बाद में। */
export function raceStartKey(i) {
  const pool = getRaceKeyPool().slice(0, 2);
  if (!pool.length) return '';
  return pool[((i % pool.length) + pool.length) % pool.length];
}
export function saveGeminiKey(key) {
  if (typeof localStorage !== 'undefined') localStorage.setItem('gemini_api_key', key.trim());
}
export function hasGeminiKey() {
  const k = getGeminiKey();
  return !!k && (k.startsWith('AIza') || k.startsWith('AQ.'));
}

/* ============================================================
   MiMo key management
   ============================================================ */
export function getMimoKey() {
  return getMimoKeys()[0] || '';
}
export function getMimoKeys() {
  const saved = typeof localStorage !== 'undefined' ? localStorage.getItem('mimo_api_key') : '';
  return [...new Set([saved, ...(BUILD_OCR_KEYS.zen || [])].map((k) => String(k || '').trim()).filter(Boolean))];
}
export function saveMimoKey(key) {
  if (typeof localStorage !== 'undefined') localStorage.setItem('mimo_api_key', key.trim());
}
export function hasMimoKey() {
  return !!getMimoKey();
}

/* ============================================================
   Native HTTP via @capacitor-community/http
   ------------------------------------------------------------
   ★ TIER35 (07-Sep-2026): the shared bridge-health machine lives
   in src/lib/httpBridge.js — when the native plugin is missing or
   hangs (broken APK build), every call now (a) skips the native
   path instantly after the FIRST failure/hang, (b) never lets a
   hanged plugin call burn a full racer timeout, and (c) says so
   once, loudly, in Hindi. Symptom this kills: OCR camera spinning
   3-4 minutes with every agent "failing" because each Http.post
   hung until its budget.
   ============================================================ */
import {
  isNativeHttpBroken,
  markNativeHttpBroken,
  NATIVE_BRIDGE_SANITY_MS,
} from './httpBridge.js';
/* ★ T102 (13-Oct-2026, owner idea "photo सुपाबेस पर, जैमिनी वहाँ से"):
   relay = photo एक बार सुपाबेस India-edge पर, चारों keys की race
   वहाँ server-side। Modes + व्यवहार relayOcr.js में। netLane +
   scanLog से race की चौड़ाई नेट के हिसाब से (धीमे पर 4 नहीं, 2-3)। */
import { getRelayMode, relayAvailable, relayGeminiText } from './relayOcr.js';
import { netPlan } from './netLane.js';
import { collectNetInfo } from './scanLog.js';
/* ★ T103 (13-Oct-2026, owner directive): OCR की हर गड़बड़ी ऐप में
   (🩺 OCR इश्यू panel) + ऑनलाइन (system_config row) दर्ज हो — ताकि
   निदान के लिए स्क्रीनशॉट का इंतज़ार न करना पड़े। */
import { recordOcrIssue } from './ocrIssues.js';
// ★ TIER35: operator-editable racer model names (Settings card).
// One-direction import — aiModelSettings mirrors the default names
// itself; the audit suite pins both sides stay equal.
import { getAiRacerConfig } from './aiModelSettings.js';
import {openRouterVision} from './alternativeOcr.js';
import {dailyContextPrompt,checkDailyMeterContext} from './dailyOcrContext.js';
import { boundedCall, noteGeminiUnavailable, keyUnavailable, unavailableGeminiError, resetOcrAvailability } from './ocrAvailability.js';
import { createGeminiRequestPolicy } from './geminiRequestPolicy.js';

const isNativeAndroid = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  !!window.Capacitor.isNativePlatform?.();

/* ============================================================
   ★ TIER47 (21-Sep-2026) — core CapacitorHttp transport
   ------------------------------------------------------------
   ROOT CAUSE of the owner's "opencode ai NOT working" report: the
   ONLY native HTTP link was the @capacitor-community/http plugin,
   which lives in node_modules — an APK built without it (the TIER35
   broken-build episode) leaves every OpenCode Zen call CORS-dead
   INSIDE the APK ("network fetch block" while Gemini kept working,
   because generativelanguage.googleapis.com sends CORS headers but
   opencode.ai does NOT). @capacitor/core ships CapacitorHttp COMPILED
   INTO the Capacitor Android runtime itself — it cannot be missing
   from any Capacitor 6 APK. Native order is now:
     1. core CapacitorHttp   (guaranteed — first link)
     2. @capacitor-community/http (legacy second link)
     3. web fetch()           (CORS applies — last resort)
   ============================================================ */
let _coreHttpCache; // undefined = not probed yet, null = unavailable
async function coreCapacitorHttp() {
  if (_coreHttpCache !== undefined) return _coreHttpCache;
  try {
    const mod = await import('@capacitor/core');
    _coreHttpCache = (mod && mod.CapacitorHttp && typeof mod.CapacitorHttp.request === 'function')
      ? { http: mod.CapacitorHttp }
      : null;
  } catch { _coreHttpCache = null; }
  return _coreHttpCache;
}
function safeJsonParse(s) {
  try { return JSON.parse(s); } catch { return null; }
}
/** POST via core CapacitorHttp. Returns null (unavailable) or a
 * fetch-like { ok, status, text(), json() } — never hangs silently
 * thanks to the sanity race in the caller. */
async function coreHttpPost(url, headers, body, timeoutMs) {
  const bridge = await coreCapacitorHttp();
  const Http = bridge?.http;
  if (!Http) return null;
  const resp = await Http.request({
    url,
    method: 'POST',
    headers,
    // object body → the native layer serializes JSON itself; a plain
    // string body rides through raw. Both shapes are accepted.
    data: typeof body === 'string' ? (safeJsonParse(body) ?? body) : body,
    responseType: 'text',
    connectTimeout: Math.min(timeoutMs, 15000),
    readTimeout: timeoutMs,
  });
  return {
    ok: resp.status >= 200 && resp.status < 300,
    status: resp.status,
    headers: new Headers(resp.headers||{}),
    text: () => Promise.resolve(typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data)),
    json: () => Promise.resolve(typeof resp.data === 'string' ? safeJsonParse(resp.data) ?? JSON.parse(resp.data) : resp.data),
  };
}
/** GET via core CapacitorHttp (models verification etc.). */
async function coreHttpGet(url, headers, timeoutMs) {
  const bridge = await coreCapacitorHttp();
  const Http = bridge?.http;
  if (!Http) return null;
  const resp = await Http.request({
    url, method: 'GET', headers,
    responseType: 'text', connectTimeout: Math.min(timeoutMs, 15000), readTimeout: timeoutMs,
  });
  return {
    ok: resp.status >= 200 && resp.status < 300,
    status: resp.status,
    headers: new Headers(resp.headers||{}),
    text: () => Promise.resolve(typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data)),
    json: () => Promise.resolve(typeof resp.data === 'string' ? safeJsonParse(resp.data) ?? JSON.parse(resp.data) : resp.data),
  };
}
/** Race ANY native call against the bridge sanity budget — mirrors
 * the TIER35 hang-guard, returns { hung:true } instead of throwing.
 * ★ TIER68: budget is now a PARAMETER. The core plugin call uses
 * timeoutMs + CORE_SANITY_HEADROOM_MS — core CapacitorHttp is
 * compiled into every APK and honors its own native connect/read
 * timeouts, so a request slower than the FLAT 10s default is a slow
 * network, not a dead bridge. The old flat-10s verdict exiled the
 * whole session to WebView fetch on the first slow request. The
 * community-plugin path keeps the flat 10s (missing-plugin
 * protection). */
async function nativeSanityRace(callPromise, budgetMs = NATIVE_BRIDGE_SANITY_MS) {
  try { return await boundedCall(callPromise, budgetMs); }
  catch (e) { if (e.name === 'TimeoutError') return { hung: true }; throw e; }
}

/**
 * Universal HTTP POST that works on Android (native, no CORS) and web.
 * ★ A1 FIX (05-Sep-2026 full-audit): optional external AbortSignal — a
 * timed-out racer now tears down its in-flight web fetch AND never
 * starts a fresh attempt after the budget expired. The native
 * Capacitor plugin cannot abort an in-flight request, but the
 * pre-check + the chain-level loop guard (geminiVisionJson) stop the
 * background key/quota burn between attempts.
 * @returns {Promise<{ok: boolean, status: number, text: string, json: any}>}
 */
export async function httpPost(url, headers, body, timeoutMs = 90000, externalSignal = null, forceWebView = false) {
  const deadline = Date.now() + timeoutMs;
  const remaining = () => Math.max(1, deadline - Date.now());
  const checkBudget = () => {
    if (externalSignal?.aborted) throw Object.assign(new Error('aborted — race budget expired'), { name: 'AbortError' });
    if (Date.now() >= deadline) throw Object.assign(new Error('request deadline exceeded'), { name: 'TimeoutError' });
  };
  checkBudget();
  // Native Android path — core CapacitorHttp FIRST, then the
  // community plugin, then web fetch (TIER47 transport ladder).
  /* ★ T104: forceWebView — native (OkHttp) रास्ता रुका हो (सारे
     key-workers timeout, net तेज़) तो एक कोशिश दूसरे network-stack
     (WebView Chromium) से — DNS/IPv6/Happy-Eyeballs वहाँ अलग
     चलते हैं। सिर्फ rescue-tier इस्तेमाल करता है; दूसरे सब
     callers के लिए व्यवहार पहले जैसा। */
  if (!forceWebView && isNativeAndroid() && !isNativeHttpBroken()) {
    // ★ A1 FIX: budget already expired — do not even start this attempt.
    if (externalSignal?.aborted) {
      const err = new Error('aborted — race budget expired');
      err.name = 'AbortError';
      throw err;
    }
    // 1) core CapacitorHttp — compiled into every Capacitor 6 APK,
    //    cannot be missing. A hang here falls through instantly.
    //    ★ TIER68: sanity budget = request timeout + headroom (a
    //    slow network is NOT a broken bridge — see nativeSanityRace).
    try {
      const viaCore = await boundedCall(
        coreHttpPost(url, headers, body, timeoutMs),
        remaining(), externalSignal
      );
      if (viaCore && !viaCore.hung && viaCore.status !== undefined) return viaCore;
      if (viaCore && viaCore.hung) console.warn('[ocr] core CapacitorHttp did not answer in sanity budget — trying community plugin');
    } catch (e) {
      if (e.name === 'AbortError' || e.name === 'TimeoutError') throw e;
      console.warn('[ocr] core CapacitorHttp failed, trying community plugin:', e?.message || e);
    }
    checkBudget();
    try {
      const { Http } = await import('@capacitor-community/http');
      const opts = {
        method: 'POST',
        url,
        headers,
        data: typeof body === 'string' ? body : JSON.stringify(body),
        responseType: 'text',
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      };
      // ★ TIER35: a MISSING native plugin can leave this promise
      // pending FOREVER (the exact 3-4-minute OCR hang the owner
      // reported). Race it against a short sanity budget — a hang
      // marks the bridge broken (session) and falls to fetch NOW.
      opts.connectTimeout = Math.min(remaining(), 15000);
      opts.readTimeout = remaining();
      const resp = await boundedCall(Http.post(opts), Math.min(remaining(), NATIVE_BRIDGE_SANITY_MS), externalSignal);
      return {
        ok: resp.status >= 200 && resp.status < 300,
        status: resp.status,
    headers: new Headers(resp.headers||{}),
        text: () => Promise.resolve(typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data)),
        json: () => Promise.resolve(typeof resp.data === 'string' ? JSON.parse(resp.data) : resp.data),
      };
    } catch (e) {
      if (e.name === 'AbortError') throw e;
      // ★ TIER68: classify the community-plugin failure honestly.
      // A HANG (missing native side — broken APK build) or a
      // not-implemented reject marks the bridge broken for the
      // session. A NETWORK reject (NullPointerException / connect
      // reset / timeout) means the bridge is FINE and the network
      // failed — marking broken here used to exile every later
      // call (Gemini included) to WebView fetch for the whole
      // session on one bad network moment.
      const isHang = !!e?.hung;
      const isMissingPlugin = /not implemented|no plugin|unregistered/i.test(String(e?.message || e));
      if (isHang || isMissingPlugin) {
        markNativeHttpBroken(isHang ? 'Http.post hang — no answer in 10s' : String(e?.message || e).slice(0, 200));
      }
      console.warn(
        '[ocr] Capacitor HTTP plugin failed (bridge ' + (isHang || isMissingPlugin ? 'broken' : 'ok — network error') + '), falling back to fetch:', e
      );
    }
  }

  // Web path — fetch() with AbortController
  checkBudget();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), remaining());
  // ★ A1 FIX: the external race-budget signal aborts the in-flight
  // fetch too (per-attempt timeout semantics unchanged otherwise).
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onExternalAbort);
  }
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
      signal: controller.signal,
    });
    const responseBody = await boundedCall(response.text(), remaining(), externalSignal);
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      text: () => Promise.resolve(responseBody),
      json: () => Promise.resolve(JSON.parse(responseBody)),
    };
  } catch (error) {
    if (controller.signal.aborted && !externalSignal?.aborted) {
      throw Object.assign(new Error('OCR HTTP request timeout'), { name: 'TimeoutError', availability: 'busy' });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
    if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
  }
}

/**
 * Universal HTTP GET (for /models verification).
 */
async function httpGet(url, headers, timeoutMs = 30000) {
  if (isNativeAndroid() && !isNativeHttpBroken()) {
    try {
      // ★ TIER68: same slow-network-safe sanity budget as POST.
      const viaCore = await nativeSanityRace(
        coreHttpGet(url, headers, timeoutMs),
        timeoutMs + CORE_SANITY_HEADROOM_MS
      );
      if (viaCore && !viaCore.hung && viaCore.status !== undefined) return viaCore;
      if (viaCore && viaCore.hung) console.warn('[ocr] core CapacitorHttp GET did not answer in sanity budget — trying community plugin');
    } catch (e) {
      console.warn('[ocr] core CapacitorHttp GET failed, trying community plugin:', e?.message || e);
    }
    try {
      const { Http } = await import('@capacitor-community/http');
      const resp = await Promise.race([
        Http.get({ url, headers, responseType: 'text', readTimeout: timeoutMs }),
        new Promise((_, reject) => {
          setTimeout(() => {
            const e = new Error('native HTTP plugin did not answer (bridge broken — falling back to web fetch)');
            e.hung = true;
            reject(e);
          }, NATIVE_BRIDGE_SANITY_MS);
        }),
      ]);
      return {
        ok: resp.status >= 200 && resp.status < 300,
        status: resp.status,
    headers: new Headers(resp.headers||{}),
        text: () => Promise.resolve(typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data)),
        json: () => Promise.resolve(typeof resp.data === 'string' ? JSON.parse(resp.data) : resp.data),
      };
    } catch (e) {
      // ★ TIER68: same honest classification as the POST path — only
      // hang / missing-plugin marks the bridge broken; a network
      // reject keeps the bridge alive for the next call.
      const isHang = !!e?.hung;
      const isMissingPlugin = /not implemented|no plugin|unregistered/i.test(String(e?.message || e));
      if (isHang || isMissingPlugin) {
        markNativeHttpBroken(isHang ? 'Http.get hang — no answer in 10s' : String(e?.message || e).slice(0, 200));
      }
      console.warn(
        '[ocr] Capacitor HTTP GET failed (bridge ' + (isHang || isMissingPlugin ? 'broken' : 'ok — network error') + '), falling back to fetch:', e
      );
    }
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { method: 'GET', headers, signal: controller.signal });
    return {
      ok: response.ok,
      status: response.status,
      headers: response.headers,
      text: () => response.text(),
      json: () => response.json(),
    };
  } finally {
    clearTimeout(timeout);
  }
}

const pendingGeminiRequests = new Map();
const guardedGeminiRequest = createGeminiRequestPolicy();
async function geminiPost(url, headers, body, timeoutMs, signal, forceWebView) {
  const signature = `${forceWebView ? 'web' : 'native'}\u0000${url}\u0000${headers['x-goog-api-key'] || ''}\u0000${body}`;
  if (pendingGeminiRequests.has(signature)) return boundedCall(pendingGeminiRequests.get(signature), timeoutMs, signal);
  const model = url.match(/\/models\/([^/:?]+)/)?.[1] || 'gemini';
  const pending = guardedGeminiRequest(model,
    remaining => httpPost(url, headers, body, remaining, signal, forceWebView), { timeoutMs, signal }).then(async response => {
      // A shared fetch body is consumable once. Cache text once so concurrent
      // callers receive independent parsers, including the WebView transport.
      const text = await response.text();
      return { ok: response.ok, status: response.status, headers: response.headers,
        text: async () => text, json: async () => JSON.parse(text) };
    });
  pendingGeminiRequests.set(signature, pending);
  try { return await pending; } finally { if (pendingGeminiRequests.get(signature) === pending) pendingGeminiRequests.delete(signature); }
}

async function zenPostWithKeys(url, headers, body, timeoutMs, signal = null) {
  let response;
  for (const key of getMimoKeys()) {
    response = await httpPost(url, { ...headers, Authorization: `Bearer ${key}` }, body, timeoutMs, signal);
    if (![401, 402, 403, 429].includes(response.status)) return response;
    const text = await response.text();
    if (/FreeTierError|free tier can only be used from within OpenCode/i.test(text)) return response;
  }
  return response;
}

/* ============================================================
   Image resize + preprocessing for optimal OCR accuracy
   ============================================================ */

/**
 * Apply auto-contrast + grayscale + unsharp mask to canvas image data.
 * This makes faint handwritten numbers much more legible for AI OCR.
 */
function enhanceImage(canvas, ctx) {
  try { enhanceOcrCanvas(canvas,{contrast:15}); }
  catch(e) { console.warn('[ocr] Image enhancement failed (non-fatal):',e); }
}

/* ============================================================
   WebP encode capability (TIER34 speed round, 05-Sep-2026)
   ------------------------------------------------------------
   Grayscale 1024px WebP q0.82 is ~40-50% smaller than the JPEG
   q0.78 equivalent → 2-4s upload savings per scan on slow rural
   networks ×2 racers. Capability-sniffed ONCE: a few old WebViews
   silently return PNG when asked for WebP — the prefix check
   (`data:image/webp`) catches that and we fall back to JPEG.
   Gemini v1beta accepts image/webp inline_data; the Zen body uses
   the matching data-URI mime. Stateless mime detection on the
   encoded base64 (RIFF 'UklGR' header) keeps callers dumb.
   ============================================================ */
let __webpEncodeOk = null;
/** Encode a canvas to the smallest supported OCR payload. Returns
 *  { b64, mime }. JPEG fallback keeps old-WebView safety. */
function encodeCanvasForOcr(canvas, jpegQ = 0.78) {
  if (__webpEncodeOk !== false) {
    try {
      const webpUrl = canvas.toDataURL('image/webp', Math.max(0.82,jpegQ));
      if (webpUrl.startsWith('data:image/webp')) {
        __webpEncodeOk = true;
        return { b64: webpUrl.split(',')[1], mime: 'image/webp' };
      }
      // Engine ignored the type (returned PNG/JPEG) — mark unsupported
      __webpEncodeOk = false;
    } catch { __webpEncodeOk = false; }
  }
  return { b64: canvas.toDataURL('image/jpeg', jpegQ).split(',')[1], mime: 'image/jpeg' };
}
/** Stateless mime detect from base64 payload (RIFF header = WebP).
 *  Exported for contract tests + request builders. */
export function detectImageMime(b64) {
  if(typeof b64==='string'&&b64.startsWith('iVBORw0KGgo'))return 'image/png';
  return typeof b64 === 'string' && b64.startsWith('UklGR') ? 'image/webp' : 'image/jpeg';
}

export async function resizeImageToBase64(dataUri, maxPx = 1280, opts = {}) {
  const enhance = opts.enhance !== false; // default: grayscale+unsharp OCR variant
  // Color variant (racer #3 decorrelation): no grayscale/unsharp so its
  // digit-mistakes don't correlate with the enhanced-image readers.
  /* ★ T104: opts.quality — diet/re-encode रास्तों के लिए JPEG/WebP
     quality override। न दिया हो तो पुराना व्यवहार जस का तस (0.78 /
     color 0.86) — मौजूदा callers को शून्य-फ़र्क़। */
  const qOverride = (Number.isFinite(Number(opts.quality)) && opts.quality > 0 && opts.quality <= 1)
    ? Number(opts.quality) : null;
  const encode = (canvas, q) => encodeCanvasForOcr(canvas, qOverride !== null ? qOverride : (enhance ? q : 0.86));
  // Try the modern, faster path first
  if (typeof createImageBitmap !== 'undefined') {
    let bmp;
    try {
      const blob = await (await fetch(dataUri)).blob();
      bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
      let { width, height } = bmp;
      if (width > maxPx || height > maxPx) {
        if (width > height) { height = Math.round((height * maxPx) / width); width = maxPx; }
        else { width = Math.round((width * maxPx) / height); height = maxPx; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = highQualityDrawing(canvas.getContext('2d'));
      ctx.drawImage(bmp, 0, 0, width, height);
      // Auto-contrast + grayscale + unsharp-mask enhancement for better OCR
      if (enhance) enhanceImage(canvas, ctx);
      const { b64 } = encode(canvas, 0.78);
      return b64;
    } catch {
      // fall through to legacy Image() path
    } finally { bmp?.close?.(); }
  }
  // Legacy path
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxPx || height > maxPx) {
        if (width > height) { height = Math.round((height * maxPx) / width); width = maxPx; }
        else { width = Math.round((width * maxPx) / height); height = maxPx; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width; canvas.height = height;
      const ctx = highQualityDrawing(canvas.getContext('2d'));
      ctx.drawImage(img, 0, 0, width, height);
      if (enhance) enhanceImage(canvas, ctx);
      const { b64 } = encode(canvas, 0.78);
      resolve(b64);
    };
    img.onerror = reject;
    img.src = dataUri;
  });
}

/** ★ T104 (diet): पहले से base64 पड़ी हुई photo को छोटे maxPx/q पर
 *  re-encode करो — rescue-रास्तों (धीमे/रुके रास्ते) के लिए हल्का
 *  payload। Rang बनाए रखता है (enhance:false), canvas न मिले (Node
 *  tests) या decode फटे तो null — caller मूल photo से आगे बढ़ता है। */
export async function reencodeBase64Jpeg(base64, maxPx = OCR_DIET.maxPx, quality = OCR_DIET.quality) {
  try {
    if (!base64 || typeof base64 !== 'string') return null;
    const dataUri = `data:${detectImageMime(base64)};base64,${base64}`;
    const out = await resizeImageToBase64(dataUri, maxPx, { enhance: false, quality });
    return (out && typeof out === 'string' && out.length > 64) ? out : null;
  } catch {
    return null;
  }
}

/* ============================================================
   Portrait orientation normalizer (31-Aug-2026, hardened)
   ------------------------------------------------------------
   The log sheet is a PORTRAIT document. Photos that arrive
   landscape make every AI model read the sheet sideways.
   CRITICAL: always force portrait before OCR.
   ============================================================ */

/**
 * Ensure an OCR photo is portrait-oriented.
 * CRITICAL: the energy log register is ALWAYS a portrait (tall) document.
 * Any landscape photo MUST be rotated to portrait before OCR — otherwise
 * the AI reads sideways and maps digits to wrong rows.
 *
 * @param {string} dataUri photo as data URI
 * @returns {Promise<{dataUri: string, rotated: boolean}>}
 */
export async function normalizeOrientationForOcr(dataUri) {
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('image decode failed'));
      i.src = dataUri;
    });
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return { dataUri, rotated: false };

    // Already portrait (or square) — pass through untouched.
    if (w <= h) {
      console.log(`[ocr] Photo is portrait (${w}×${h}) — no rotation needed.`);
      return { dataUri, rotated: false };
    }

    // Landscape — rotate 90° clockwise to portrait.
    console.log(`[ocr] Photo is LANDSCAPE (${w}×${h}) — rotating 90° CW to portrait (${h}×${w}).`);
    const canvas = document.createElement('canvas');
    canvas.width = h;
    canvas.height = w;
    const ctx = canvas.getContext('2d');
    ctx.translate(h, 0);
    ctx.rotate(Math.PI / 2);
    ctx.drawImage(img, 0, 0);
    return { dataUri: canvas.toDataURL('image/jpeg', 0.92), rotated: true };
  } catch (e) {
    // Never block the OCR flow on a normalisation hiccup.
    console.warn('[ocr] portrait normalise failed — using original photo:', e);
    return { dataUri, rotated: false };
  }
}

/* ============================================================
   Prompt builder (shared by Gemini + MiMo)
   ------------------------------------------------------------
   COMPACT prompt — short = faster inference + fewer tokens.
   Only essential info: orientation, columns, row map, rules.
   Includes arrow/swap detection for when operators write
   readings in wrong rows and draw arrows to correct placement.

   Context (3rd arg, optional) = { prevDayReadings } — yesterday's
   stored readings map. Powers two accuracy features:
     • DP tags  — decimal-place hints on PREV (models were DROPPING
       the decimal point in curr when prev had one: 871246 instead
       of 871.246). DP=3 tells the model curr MUST carry 3 decimals.
     • ≈ anchors — for blank rows, yesterday's curr as a magnitude
       hint (same digit count, small increase) to resolve ambiguous
       handwriting (4/9, 0/6, dropped/extra digit).
   ============================================================ */
export function buildPrompt(feeders, existingReadings, context) {
  // Decimal places in a value (870.851 → 3, 871 → 0).
  const dpOf = (v) => {
    if (v === null || v === undefined || v === '') return 0;
    const s = String(v);
    const i = s.indexOf('.');
    return i === -1 ? 0 : s.length - i - 1;
  };
  const prevDay = context?.prevDayReadings || {};

  // Build compact row list with pre-fill status
  const rows = feeders
    .filter(f => f.lines.some(l => l.dir !== 'reference'))
    .flatMap(f =>
      f.lines
        .filter(l => l.dir !== 'reference')
        .map(l => {
          const key = f.id + '::' + l.dir;
          const ex = existingReadings?.[key];
          const hasPrev = ex && ex.prev !== '' && ex.prev !== null && ex.prev !== undefined;
          const hasCurr = ex && ex.curr !== '' && ex.curr !== null && ex.curr !== undefined;
          let tag = '';
          if (hasPrev && hasCurr) tag = ' SKIP';
          else if (hasPrev) {
            // Decimal-place hint: models drop the decimal in curr when
            // prev has one (870.851 → they read 871246). DP=N forbids that.
            const dp = dpOf(ex.prev);
            tag = ' PREV=' + ex.prev + (dp > 0 ? ' DP=' + dp : '');
          } else {
            // Blank row — yesterday's reading as a magnitude anchor.
            // Meters count upward, so ≈N stays fresh (pulled from data,
            // never hardcoded) and pins the expected digit count.
            const y = prevDay[key];
            const anchor = y && y.curr !== '' && y.curr !== null && y.curr !== undefined ? y.curr : null;
            if (anchor !== null) {
              const dp = dpOf(anchor);
              tag = ' ≈' + anchor + (dp > 0 ? ' DP=' + dp : '');
            }
          }
          // 13-Sep-2026: register rows are a mix of Devanagari and
          // English handwriting (the new 33/0.4 KV Station T/F row is
          // written in ENGLISH). Show BOTH names so the vision models
          // can match either script — MF remains the tie-breaker.
          const label =
            f.nameEn && f.nameEn !== f.name ? f.name + ' / ' + f.nameEn : f.name;
          const meter=context?.meterContext?.[key];
          return key + ' "' + label + '" MF=' + l.mf + tag+(meter?.dp!==null&&meter?.dp!==undefined?' EXPECTED_DP='+meter.dp:'');
        })
    );

  const refRows = feeders
    .filter(f => f.lines.some(l => l.dir === 'reference'))
    .flatMap(f =>
      f.lines
        .filter(l => l.dir === 'reference')
        .map(l => {
          const label =
            f.nameEn && f.nameEn !== f.name ? f.name + ' / ' + f.nameEn : f.name;
          return f.id + '::' + l.dir + ' "' + label + '" Ref';
        })
    );

  const rowList = rows.concat(refRows).map((r, i) => (i + 1) + '. ' + r).join('\n');

  return 'SCOPE (owner directive 05-Sep-2026): DAILY ENERGY register ONLY — feeder names (text) + meter readings (numerical values) for editing. Trip/S-D/B-D/remarks = the SEPARATE Supply Position scan, never here.\n'
    + 'OCR: 132/33KV कौड़ीराम energy register. PORTRAIT photo. Read handwritten meter readings.\n'
    + 'Columns L→R: पिछली(prev)=LEFT, वर्तमान(curr)=RIGHT. Never swap.\n'
    + 'Match each row by Hindi feeder name + MF. हिंदी digits ०-९→0-9. Decimals exact. Blank→null.\n'
    + 'PREV=X → keep X, read curr only. SKIP → null/null. Prev already filled → don\'t touch.\n'
    + 'DECIMAL CHECK: DP=N / EXPECTED_DP=N indicates that meter\'s decimal-place convention. Inspect faint dots carefully. Preserve the literal photographed digits; if uncertain return null, never insert a point or digits just to fit the hint. Trailing zeros may be omitted in stored history.\n'
    + '≈N is a previous stored reading for cross-check only. Do not substitute it for unreadable photographed digits or infer a small increase.\n'
    + dailyContextPrompt(feeders.flatMap(f=>f.lines.map(l=>({key:f.id+"::"+l.dir}))),context?.meterContext)+'\n'
    + 'तीर/Arrow: If operator wrote reading in wrong row and drew arrow(↑↓) to correct row, follow the arrow — assign reading to the row the arrow points to.\n\n'
    + 'ROWS (top→bottom):\n'
    + rowList + '\n\n'
    + 'बाँसगाँव फीडर I = DISCONTINUED, skip. Only read तहसील(MF=2) & ग्रामीण(MF=2).\n'
    + 'MF mismatch → wrong row, re-match.\n\n'
    + 'JSON only: {"key":{"prev":<number|null>,"curr":<number|null>},...}';
}

function buildResponseSchema(feeders) {
  const props = {};
  feeders.forEach(f => f.lines.forEach(l => {
    const key = `${f.id}::${l.dir}`;
    props[key] = {
      type: 'object',
      properties: {
        prev: { type: 'number', nullable: true },
        curr: { type: 'number', nullable: true },
      },
      required: ['prev', 'curr'],
    };
  }));
  return {
    type: 'object',
    properties: props,
    required: Object.keys(props),
  };
}

/* ============================================================
   Gemini generation config — per-tier OUTPUT-TOKEN budget
   ------------------------------------------------------------
   PRO-TIER GUARD (fast-mode spec): gemini-3.1-pro-preview is a
   thinking model whose reasoning tokens eat into maxOutputTokens.
   At the old 768/1024 budgets the JSON rows silently truncate
   (finishReason MAX_TOKENS). Pro models therefore get an 8192-
   token budget; flash/flash-lite get 1024 (TIER34: 768 was one
   verbose row away from deterministic truncation).
   thinkingBudget:0 applies to ALL models now (TIER34 — the old
   '2.5-pro' matcher never matched a racing model). Exported for
   contract tests.
   ============================================================ */
export function buildGeminiGenerationConfig(model, schema) {
  const isProTier = model.includes('-pro');
  const generation = model.match(/^gemini-(\d+)(?:\.(\d+))?/);
  const fixedSampling = generation && (Number(generation[1]) >= 4 || Number(generation[1]) === 3 && Number(generation[2] || 0) >= 6);
  const gc = {
    // Gemini 3.6+ ignores custom sampling; omit deprecated parameters.
    ...(!fixedSampling ? {temperature: 0.0} : {}),
    // ★ TIER34: flash 768 → 1024. The 19-row readings JSON sits at
    // ~500-700 output tokens — 768 was one bad row away from a
    // deterministic MAX_TOKENS truncation (see truncation-skip in
    // geminiVisionJson: a truncated model is never re-run on other
    // keys — same input, temperature 0, same truncation).
    maxOutputTokens: isProTier ? 8192 : 1024,
    responseMimeType: 'application/json',
    // ★ ERP 400-fix (20-Sep-2026): schema is OPTIONAL — callers
    // with a huge/untested responseSchema (the ERP canonical OCR)
    // pass null and rely on JSON-mime + prompt example instead.
    ...(schema ? { responseSchema: schema } : {}),
    thinkingConfig: model === 'gemini-3.8-flash'
      ? { thinkingLevel: 'low' } : { thinkingBudget: 0 },
  };
  return gc;
}

/* ============================================================
   SEPARATE ZEN prompt (MiMo / Muse Spark) — 01-Sep-2026
   ------------------------------------------------------------
   OpenCode Zen speaks the OpenAI chat format with NO responseSchema
   enforcement, so the output contract must live entirely inside the
   prompt: raw JSON only, no fences, no commentary, plus a worked
   example. Reuses buildPrompt() for the row map (single source of
   truth for rows / PREV / SKIP / DP / ≈ tags) and appends the
   strict ZEN output contract on top.
   ============================================================ */
export function buildMiMoPrompt(feeders, existingReadings, context) {
  const base = buildPrompt(feeders, existingReadings, context);
  return 'You are a precise OCR engine for electricity meter registers. '
    + base
    + '\n\n'
    + 'OUTPUT CONTRACT (STRICT — you have no schema enforcement, so follow these rules exactly):\n'
    + '1. Reply with the JSON object ONLY — no markdown, no ``` fences, no text before or after it.\n'
    + '2. EVERY row key from ROWS must appear exactly once. Unreadable or blank → null.\n'
    + '3. Numbers = plain digits only (with decimal point when the sheet shows one) — never words, never comma separators.\n'
    + '4. Match the decimal places shown on the sheet exactly (DP=N rows have N decimals).\n'
    + '5. Example of a perfect reply: {"f_132_gola::import":{"prev":1493834,"curr":1494504},"f_33_x::export":{"prev":null,"curr":871.246}}';
}

/* ============================================================
   JSON extraction (shared)
   ------------------------------------------------------------
   Handles fenced/raw JSON for BOTH shapes we consume:
     • reading maps  — {"key":{"prev":…,"curr":…}}
     • event arrays  — [{"feederId":…},…]  (LogsheetRemarksParser)
   Order: direct parse → fenced strip → {…} regex → […] regex.
   Backward compatible: object responses resolve exactly as before.
   ============================================================ */
export function extractJson(rawText) {
  if (rawText === null || rawText === undefined) return null;
  let jsonStr = String(rawText).trim();
  if (!jsonStr) return null;
  const tryParse = (s) => { try { return JSON.parse(s); } catch { return null; } };
  // 1. Direct parse — pure-JSON replies (responseMimeType path).
  const direct = tryParse(jsonStr);
  if (direct !== null && (typeof direct === 'object')) return direct;
  // 2. Strip markdown fences if present.
  const fenceMatch = jsonStr.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) {
    const inner = tryParse(fenceMatch[1].trim());
    if (inner !== null && typeof inner === 'object') return inner;
    jsonStr = fenceMatch[1].trim();
  }
  // 3. Object regex (legacy behaviour — prose around a {...}).
  const jsonMatch = jsonStr.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    const obj = tryParse(jsonMatch[0]);
    if (obj !== null) return obj;
  }
  // 4. Array regex — prose around a [...] (event arrays).
  const arrMatch = jsonStr.match(/\[[\s\S]*\]/);
  if (arrMatch) {
    const arr = tryParse(arrMatch[0]);
    if (Array.isArray(arr)) return arr;
  }
  return null;
}

function normalizeReadings(parsed) {
  if (!parsed) return null;
  const result = {};
  const number=v=>{if(v===null||v===''||v===undefined)return '';const text=String(v).trim().replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d));return /^\d{1,12}(?:\.\d{1,6})?$/.test(text)&&Number.isFinite(Number(text))?Number(text):'';};
  for (const [k, val] of Object.entries(parsed)) {
    if (val && typeof val === 'object'&&!Array.isArray(val)&&!k.startsWith('__')) {
      const row={prev:number(val.prev),curr:number(val.curr)};
      if(row.prev!==''||row.curr!=='')result[k]=row;
    }
  }
  return Object.keys(result).length?result:null;
}

/* ============================================================
   GEMINI provider
   ------------------------------------------------------------
   forceModel: when set, the attempt list is restricted to that ONE
   model (still tried on both keys for quota). Used by the consensus
   double-read to run a second, DIFFERENT model in parallel.
   The winning model name is stamped on the result as __model so
   consensus can skip comparison when the chain degraded both reads
   onto the same model (self-agreement proves nothing).
   ============================================================ */
export function buildGeminiAttemptList(primaryKey, forceModel, models = GEMINI_MODELS) {
  // Key-rotation chain: the ACTIVE primary first (the user's Settings
  // override or the bundled PRIMARY_KEY), then every OTHER bundled key
  // in order (FALLBACK #1 → #2). A key-specific quota/auth error
  // engages the next key. Model-wide overload is handled once before
  // provider failover; rotating keys cannot remove shared server load.
  // For key-specific failures each model is retried on all
  // keys before the chain gives up. Custom user keys still rotate onto
  // the full bundled chain after their own slot.
  // ★ TIER35: `models` (optional) lets the anchor racer PREPEND the
  // operator's configured anchor name above the stock chain — a
  // renamed/omitted model then falls through to the stock list, not
  // to an error.
  // ★ T92: बहु-key pool — user की अतिरिक्त keys primary के ठीक बाद
  // घूमती हैं (429 पर पहले owner की keys मिलती हैं, bundled बाद में)।
  const userExtras = getGeminiKeys().filter((k) => k && k !== primaryKey);
  const rest = [...new Set([...GEMINI_BUNDLED_KEYS, ...userExtras])].filter(k => k !== primaryKey);
  const keys = [primaryKey, ...rest].filter(Boolean);
  const list = forceModel ? [forceModel] : models;
  return keys.flatMap((k) => list.map((m) => ({ key: k, model: m })));
}

/* ============================================================
   geminiVisionJson — GENERIC Gemini vision→JSON engine
   ------------------------------------------------------------
   One parameterised code path for EVERY Gemini JSON consumer:
     • the meter-readings OCR (ocrWithGemini → readings map)
     • the LogsheetRemarksParser (remarks → fault-event array)
     • the Tier-2 pro fallback tiers of both races
   Walks the same attempt list (race-assigned key → remaining keys
   × model chain, or ONE forced model), applies the same
   429/404/400/403 policy, validates the reply with the caller's
   `extract` callback (null → "invalid JSON response" → next
   attempt) and stamps the winning model as __model.
   opts:
     prompt         — full user-prompt text (required)
     schema         — Gemini responseSchema object (OPTIONAL since
                      the ERP 400-fix: pass null for prompt-shaped
                      JSON-mime requests — no responseSchema rides)
     forceModel     — restrict attempts to this ONE model
     maxOutputTokens— override the per-tier budget (remarks events
                      need more room than lean reading rows)
     timeoutMs      — per-HTTP-attempt cap (default 60s)
     preferKey      — STARTING key for this call (4-key race
                      spread; defaults to the active primary). The
                      remaining keys still rotate behind it, so a
                      429 on the assigned key degrades exactly like
                      the old single-primary behaviour.
     extract        — (parsed) => result|null validator/normaliser
                      (default: normalizeReadings)
     signal         — optional AbortSignal (★ A1 FIX, 05-Sep-2026
                      full-audit): aborted = no new attempt starts +
                      the in-flight web fetch is torn down — a
                      timed-out racer stops burning keys/quota in the
                      background.
   Exported for remarksParser.js + contract tests.
   ============================================================ */
let preflightUntil = 0;
let preflightPromise = null;

export async function ensureGeminiAvailable({ _transport = null, force = false } = {}) {
  if (!_transport && !isNativeAndroid()) return;
  const pool = getRaceKeyPool();
  const unavailable = unavailableGeminiError(pool);
  if (unavailable && !force) throw unavailable;
  if (!force && Date.now() < preflightUntil) return;
  if (preflightPromise) return preflightPromise;
  const post = _transport || httpPost;
  preflightPromise = (async () => {
    // Tokenizer check, not generation. This cannot establish remaining
    // inference quota; only a real OCR response can. It detects key/access
    // problems without consuming a separate inference for every scan.
    for (const key of pool) {
      if (!force && keyUnavailable(key)) continue;
      try {
        const res = await post(`${GEMINI_BASE}/gemini-3.8-flash:countTokens`,
          { 'Content-Type': 'application/json', 'x-goog-api-key': key },
          JSON.stringify({ contents: [{ parts: [{ text: 'OCR connectivity' }] }] }), 8000);
        if ([400, 401, 403].includes(res.status)) {
          let error = {}; try { error = JSON.parse(await res.text()).error || {}; } catch { /* non-JSON */ }
          noteGeminiUnavailable(key, res.status, error);
        }
      } catch { /* transport/503 uncertainty: actual bounded OCR may still succeed */ }
    }
    const blocked = unavailableGeminiError(pool);
    if (blocked) throw blocked;
    preflightUntil = Date.now() + 10 * 60 * 1000;
  })();
  try { await preflightPromise; } finally { preflightPromise = null; }
}

export async function geminiVisionJson(base64jpeg, {
  prompt, schema, forceModel, maxOutputTokens, timeoutMs = 60000,
  preferKey, extract = normalizeReadings, signal = null, modelChain = null,
  forceWebView = false,
} = {}) {
  const apiKey = preferKey || getGeminiKey();
  if (!apiKey) {
    throw new Error('Gemini API key नहीं मिली!\n\nSettings → "Gemini AI — OCR Photo Key" में key डालें।');
  }
  if (!prompt) {
    throw new Error('geminiVisionJson: prompt is required');
  }
  // No countTokens preflight during scanning: it cannot establish inference
  // quota and used to send six extra simultaneous calls before one OCR page.
  // The actual response below establishes access/quota and drives failover.
  const deadline = Date.now() + timeoutMs;
  const remaining = () => {
    if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
    const ms = deadline - Date.now();
    if (ms <= 0) throw Object.assign(new Error('Gemini OCR request deadline exceeded'), { name: 'TimeoutError', terminal: true, availability: 'busy' });
    return ms;
  };
  const keyPool = getRaceKeyPool();
  const blocked = unavailableGeminiError(keyPool);
  if (blocked) throw blocked;
  /* ★ T102 (owner idea 13-Oct-2026): रिले-पहला mode — photo एक बार
     सुपाबेस India-edge पर चढ़े, चारों जैमिनी keys × 3.8-flash की
     race relay-function ख़ुद server-side चलाए। फ़ोन की पतली pipe
     पर 4× upload की जगह सिर्फ़ 1×। Relay ग़ायब/फेल → नीचे वाला
     direct chain वैसा ही चलता है (no-op — कोई व्यवहार-बदलाव
     नहीं)। */
  if (getRelayMode() === 'first') {
    const rel = await relayGeminiText({
      base64jpeg, prompt,
      maxOutputTokens: maxOutputTokens || 1024,
      timeoutMs: remaining(),
      signal,
    });
    if (rel && rel.text && rel.finishReason !== 'MAX_TOKENS') {
      const parsed = extractJson(rel.text);
      const result = extract(parsed);
      if (result) {
        result.__model = 'gemini-3.8-flash · सुपाबेस रिले';
        return result;
      }
      console.log('[ocr] ★ T102 relay का जवाब valid नहीं — direct chain पर गिर रहे हैं');
    }
  }
  let lastError = null;
  let quotaHitCount = 0;
  // ★ TIER55 (22-Sep-2026): 429 (quota) and 503 (server overload) are
  // DIFFERENT failures. Yesterday's on-device "सभी keys का quota ख़त्म"
  // scare was actually gemini-3.7/3.6 returning 503 "high demand"
  // (Google-side load spike — retrying later worked fine the next
  // morning). Counting them together made the final error lie.
  const attempts = buildGeminiAttemptList(apiKey, forceModel, modelChain || GEMINI_MODELS);
  // ★ TIER34: models that returned finishReason MAX_TOKENS. With
  // temperature 0.0 + identical prompt/image, truncation is
  // DETERMINISTIC — re-running the SAME model on ANOTHER key wastes
  // 5-10s and a quota call to produce the same truncated JSON. Such
  // models are skipped for the rest of THIS chain (other models
  // still get their turn; the caller's budget/token overrides may
  // make them fit).
  const truncatedModels = new Set();
  // ★ TIER34: models that 400'd while thinkingConfig was attached —
  // retried ONCE without the param in the same iteration, then
  // remembered so we don't ping-pong.
  const noThinkingRetryDone = new Set();

  for (const { key, model } of attempts) {
    if (keyUnavailable(key)) continue;
    // ★ TIER34 truncation-skip: same model + same deterministic
    // input = same truncation. Never re-run a truncated model.
    if (truncatedModels.has(model)) continue;
    // ★ A1 FIX: budget already expired — stop the chain instead of
    // starting fresh background attempts (native path guard).
    if (signal?.aborted) {
      throw Object.assign(
        new Error('aborted — race budget expired (attempt chain stopped)'),
        { name: 'AbortError' }
      );
    }
    try {
      const isAqKey = key.startsWith('AQ.');
      const url = isAqKey
        ? `${GEMINI_BASE}/${model}:generateContent`
        : `${GEMINI_BASE}/${model}:generateContent?key=${key}`;
      const headers = {
        'Content-Type': 'application/json',
        ...(isAqKey ? { 'x-goog-api-key': key } : {}),
      };
      let genConfig = buildGeminiGenerationConfig(model, schema);
      if (maxOutputTokens) genConfig.maxOutputTokens = maxOutputTokens;
      // ★ TIER34: a few model generations reject thinkingConfig with
      // HTTP 400. One cheap in-place retry WITHOUT the param beats
      // losing the whole model from the chain (the retry is fast —
      // 400s return before inference starts).
      const buildBody = (gc) => JSON.stringify({
        contents: [{
          parts: [
            { text: prompt },
            // ★ TIER34: WebP payloads declare their real mime (RIFF
            // sniff — stateless); JPEG base64 stays image/jpeg.
            { inline_data: { mime_type: detectImageMime(base64jpeg), data: base64jpeg } },
          ],
        }],
        generationConfig: gc,
      });
      let body = buildBody(genConfig);

      /* ★ T104: forceWebView — यह attempt पूरा WebView (Chromium)
         fetch से जाएगा (native OkHttp छोड़कर)। */
      let response = await geminiPost(url, headers, body, remaining(), signal, forceWebView);
      // Read-once cache for THIS response's error text (a fetch
      // Response body can't be read twice — the retry path below
      // may already have consumed it).
      let responseText = null;

      // ★ TIER34: 400 + thinkingConfig present + not yet retried for
      // this model → strip the param and retry the SAME model+key.
      if (response.status === 400 && genConfig.thinkingConfig && !noThinkingRetryDone.has(model)) {
        noThinkingRetryDone.add(model);
        if (responseText === null) responseText = await response.text().catch(() => '');
        let is400OnThinking = false;
        try {
          const eo = JSON.parse(responseText);
          const em = String(eo?.error?.message || '');
          is400OnThinking = /thinking|thinkingConfig|thinkingBudget|unknown name|invalid JSON payload|Unknown field|invalid argument/i.test(em);
        } catch { /* non-JSON body — retry anyway (cheap) */ is400OnThinking = true; }
        if (is400OnThinking) {
          console.warn(`[ocr] ${model}: 400 with thinkingConfig — retrying same model without the param`);
          const { thinkingConfig, ...gcNoThinking } = genConfig;
          genConfig = gcNoThinking;
          body = buildBody(genConfig);
          response = await geminiPost(url, headers, body, remaining(), signal, forceWebView);
          responseText = null; // fresh response — reset the cache
        }
      }

      if (!response.ok) {
        if (responseText === null) responseText = await response.text().catch(() => '');
        const errText = responseText;
        let errObj = {};
        try { errObj = JSON.parse(errText); } catch {}
        const errMsg = errObj?.error?.message || errText.slice(0, 200);

        if (response.status === 429) {
          noteGeminiUnavailable(key, response.status, errObj.error || { message: errMsg }, Date.now(), response.headers);
          quotaHitCount++;
          lastError = `${model}: quota/rate limit (429) — ${errMsg.slice(0, 100)}`;
          continue;
        }
        if (response.status === 404) {
          lastError = `${model}: not available (404)`;
          continue;
        }
        if (response.status === 400) {
          if (/API key not valid|API_KEY_INVALID/i.test(errMsg)) {
            noteGeminiUnavailable(key, response.status, errObj.error || { message: errMsg });
            lastError = 'API key गलत है (400) — बाकी keys की कोशिश';
            continue;
          }
          if (/location is not supported/i.test(errMsg)) {
            lastError = `${model}: location-restricted (skip)`;
            continue;
          }
          // ★ 400-fix (20-Sep-2026): 100 → 300 chars — the generic
          // "Request contains an invalid argument" body carries
          // fieldViolations AFTER the first 100 chars; truncating
          // there made on-device failures undiagnosable.
          lastError = `${model}: bad request (400) — ${errMsg.slice(0, 300)}`;
          continue;
        }
        if (response.status === 403 || response.status === 401) {
          if (/location is not supported/i.test(errMsg)) {
            lastError = `${model}: location-restricted (skip)`;
            continue;
          }
          noteGeminiUnavailable(key, response.status, errObj.error || { message: errMsg });
          lastError = `API key को permission नहीं है (${response.status}): ${errMsg.slice(0, 200)}`;
          continue;
        }
        lastError = `${model}: HTTP ${response.status} — ${errMsg.slice(0, 100)}`;
        continue;
      }

      const data = await response.json();
      const feedback = data?.promptFeedback;
      if (feedback?.blockReason) {
        lastError = `${model}: blocked (${feedback.blockReason})`;
        continue;
      }
      const parts = data?.candidates?.[0]?.content?.parts || [];
      const rawText = parts.filter(p => !p?.thought).map(p => p?.text || '').join('');
      const finishReason = data?.candidates?.[0]?.finishReason;
      if (finishReason === 'SAFETY') {
        lastError = `${model}: safety filter`;
        continue;
      }
      if (finishReason === 'MAX_TOKENS') {
        lastError = `${model}: output truncated (MAX_TOKENS)`;
        // ★ TIER34: mark the model — the chain never re-runs it on
        // another key (deterministic truncation = same waste again).
        truncatedModels.add(model);
        continue;
      }
      const parsed = extractJson(rawText);
      const result = extract(parsed);
      if (!result) {
        // ★ TIER58 (24-Sep-2026): the model ANSWERED but its reply
        // wasn't a usable grid. Keep the first ~80 chars of what it
        // actually said — "I cannot see a log sheet in this photo"
        // versus a fenced-JSON quirk is a completely different fix,
        // and the owner's all-failed popup used to hide it behind a
        // bare "invalid JSON response".
        const snippet = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 80);
        lastError = `${model}: invalid JSON response${snippet ? ` — "…${snippet}…"` : ' (model returned no text)'}`;
        continue;
      }
      // Stamp the winning model (consumed by the consensus vote + the
      // '__'-prefixed keys are ignored by the row-apply loops).
      result.__model = model;
      return result;
    } catch (e) {
      if (e.name === 'AbortError') {
        // ★ A1 FIX: AbortError के दो मतलब — per-attempt HTTP timeout
        // (chain आगे बढ़ता है, पुराना semantics) बनाम external race-
        // budget abort (chain यहीं रुकता है — key/quota बचता है)।
        if (signal?.aborted) throw e;
        throw Object.assign(new Error(`${model}: request timeout — provider समय-सीमा में जवाब नहीं दे पाया।`), { terminal: true, availability: 'busy' });
      }
      if (e.terminal) throw e;
      lastError = e.message;
    }
  }

  const unavailable = unavailableGeminiError(keyPool);
  if (unavailable) throw unavailable;
  if (quotaHitCount >= attempts.length) {
    throw new Error(
      `सभी Gemini keys का free-tier quota ख़त्म है (429)।\n\n` +
      `Solution: Google AI Studio (https://aistudio.google.com/apikey) पर जाकर ` +
      `अपनी खुद की FREE API key बनाएँ और Settings → "Gemini AI — OCR Photo Key" में paste करें।\n\n` +
      `(Last error: ${lastError})`
    );
  }
  throw new Error(`Gemini OCR नहीं हो सका।\n(${lastError})`);
}

/* ============================================================
   ★ T95 — AI NAAṚĪ-JĀNCH (AI-liveness probe)
   ------------------------------------------------------------
   10-Oct शाम की वीडियो-शिकायत: "ये सेक्शन सुधरने की बजाय बिखरता
   जा रहा है" — scan 330s तक चला, सारे 4 भाग "कोई भी reader नहीं
   चला" पर मरे, रिपोर्ट ने फ़ोन के नेटवर्क को दोषी ठहराया — जबकि
   उसी क्षण Chrome का speed-test 136.6 Mbps down / 13.2 Mbps up
   दिखा रहा था। जड़: Google के AI servers पर भीड़ (3.7-बंदी का
   सारा traffic 3.8 पर redirect + शाम का लोड) — upload तो 0.3s
   में चढ़ गया, पर inference मिनटों तक रुकी रही; ऐप ने अंधाधुंध
   इंतज़ार किया और deadline पर सब कुछ मार दिया।

   इलाज: भारी scan चलाने से पहले एक बौनी नाड़ी-जाँच — text-only
   "Reply OK" call, ~200 bytes payload, 8 tokens जवाब, 12s की
   सीमा। स्वस्थ server पर 1-3s में लौटती है। जवाब नहीं आया /
   503 आया → AI-JAM मोड (ErpUpload तब धैर्य-योजना + ईमानदार
   सूचना अपनाता है)। 429/quota को जाम नहीं कहते — वह "server
   ज़िंदा, quota की अलग बीमारी" है और उसका इलाज पहले से मौजूद
   चेन में है। इसलिए 429 → ok:true (server ने जवाब दिया)।
   ============================================================ */
export async function probeGeminiHealth({
  timeoutMs = 12000,
  signal = null,
  _transport = null, /* tests inject a fake transport */
} = {}) {
  const t0 = Date.now();
  const post = _transport || ((url, headers, body, ms, sig) => httpPost(url, headers, body, ms, sig));
  const key = raceStartKey(0);
  const model = GEMINI_MODELS[0] || 'gemini-3.8-flash';
  const isAqKey = String(key || '').startsWith('AQ.');
  const url = isAqKey
    ? `${GEMINI_BASE}/${model}:generateContent`
    : `${GEMINI_BASE}/${model}:generateContent?key=${key}`;
  const headers = {
    'Content-Type': 'application/json',
    ...(isAqKey ? { 'x-goog-api-key': key } : {}),
  };
  const body = JSON.stringify({
    contents: [{ parts: [{ text: 'Reply with exactly: OK' }] }],
  });
  let status = null;
  let errText = '';
  try {
    const res = await post(url.replace(':generateContent', ':countTokens'), headers, body, timeoutMs, signal);
    status = Number(res && res.status);
    if (status === 200) {
      return { ok: true, jam: false, ms: Date.now() - t0, status, model };
    }
    if (status === 429) return { ok: false, jam: false, ms: Date.now() - t0, status, model, note: 'quota', reason: 'Google quota (429), network answered' };
    if (status === 503) {
      return { ok: false, jam: true, ms: Date.now() - t0, status, model, reason: 'server overload (503)' };
    }
    /* 400/401/404 … — server ने जवाब दे दिया; जाम नहीं। असली
       calls अपनी चेन में इन्हें ठीक से समझती हैं। */
    return { ok: false, jam: false, ms: Date.now() - t0, status, model, reason: `Google HTTP ${status}; network answered` };
  } catch (e) {
    errText = String((e && e.message) || e);
    /* timeout/network — यही असली जाम की तस्वीर है: फ़ोन का नेट
       ठीक हो सकता है, पर AI server जवाब ही नहीं दे रहा */
    return { ok: false, jam: true, ms: Date.now() - t0, status: null, model, reason: errText.slice(0, 120) };
  }
}

async function ocrWithGemini(base64jpeg, feeders, existingReadings, context, forceModel, preferKey, signal = null, chainModels = null, forceWebView = false) {
  return geminiVisionJson(base64jpeg, {
    prompt: buildPrompt(feeders, existingReadings, context),
    schema: buildResponseSchema(feeders),
    forceModel, preferKey,
    extract: normalizeReadings,
    signal,
    // ★ TIER35: custom anchor name rides ABOVE the stock chain
    // (null → stock GEMINI_MODELS chain, byte-identical to before).
    modelChain: chainModels,
    // ★ T104: WebView (Chromium) से भेजने का rescue-switch।
    forceWebView,
  });
}

/* ============================================================
   withTimeout — NON-BLOCKING race guard (fast mode)
   ------------------------------------------------------------
   Races `promise` against a timer. If the timer wins, resolves to
   null — the caller treats null as "abstain" and the consensus
   race moves on WITHOUT the slow reader. Rejections pass through
   untouched (Promise.allSettled records them as failed readers).
   ★ A1 FIX (05-Sep-2026 full-audit): NEW optional 4th arg
   `onTimeout` — the race caller passes its AbortController's
   abort() so the timed-out racer's underlying attempt-chain is
   TORN DOWN instead of silently burning keys/quota in the
   background (anchor worst case: 4 keys × 7 models of attempts
   after the vote had already moved on). Never blocks the abstain.
   Exported for tests.
   ============================================================ */
export function withTimeout(promise, ms, label = 'job', onTimeout = null) {
  let timer;
  const guard = new Promise((resolve) => {
    timer = setTimeout(() => {
      console.warn(`[ocr] ${label}: exceeded ${ms}ms budget — abstaining (race continues without it)`);
      try { onTimeout?.(); } catch { /* never block the abstain */ }
      resolve(null);
    }, ms);
  });
  return Promise.race([promise, guard]).finally(() => clearTimeout(timer));
}

/* ============================================================
   AGENT TELEMETRY — per-scan scorecard ("who read perfectly?")
   ------------------------------------------------------------
   The race already KNOWS who answered, how long each
   reader took, and what every reader saw row-by-row — it just
   never shipped that knowledge anywhere. These pure helpers
   turn a race outcome into a serializable scorecard attached
   to the reading map:
     __agents — one entry per planned reader, in race order:
                tag, role, status ('ok' | 'timeout' | 'error' |
                'duplicate' | 'single' | 'last-resort'), ms,
                rowsSeen/Matched/Mismatched/Abstained vs the
                FINAL merged values, accuracy (0-1 | null),
                perfect (bool), detail (failure reason / note).
     __race   — { mode, totalMs, votedWith, lastResortUsed,
                  degraded }.
   "Perfect" = every row the reader SAW matches the merged
   majority value (abstained rows don't count against it —
   the reader couldn't see them). A lone survivor or a
   last-resort read has no vote to grade against → accuracy
   stays null rather than a fake 100%.
   Rendered by OcrConfirmModal (AgentReportPanel), Settings
   (Last AI Scan Report card) and console-logged per scan.
   All keys start with '__' so voteReadings / compareReadings /
   sanityCheckOcrResult / applyOcrReadings ignore them.
   ============================================================ */

/** Monotonic-ish clock for race timing (performance.now when
 *  available, Date.now fallback for older webviews/tests).
 *  Exported for remarksParser.js + contract tests. */
export const nowMs = () =>
  (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();

/**
 * Pure row-by-row score of ONE reader's raw result against the
 * FINAL merged reading map. Exported for tests.
 * @param {Object} readerResult one reader's raw reading map
 * @param {Object} mergedResult the merged/voted reading map
 * @returns {{rowsSeen, rowsMatched, rowsMismatched, rowsAbstained,
 *            accuracy: number|null, perfect: boolean}}
 */
export function scoreReaderAgreement(readerResult, mergedResult) {
  const norm = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  let seen = 0, matched = 0, mismatched = 0, abstained = 0;
  for (const key of Object.keys(mergedResult || {})) {
    if (key.startsWith('__')) continue;
    const m = mergedResult[key] || {};
    const mPrev = norm(m.prev), mCurr = norm(m.curr);
    if (mPrev === null && mCurr === null) continue; // final row empty — nothing to grade
    const r = readerResult?.[key];
    const rPrev = norm(r?.prev), rCurr = norm(r?.curr);
    if (rPrev === null && rCurr === null) { abstained++; continue; } // reader never saw this row
    seen++;
    if (rPrev === mPrev && rCurr === mCurr) matched++;
    else mismatched++;
  }
  const graded = matched + mismatched;
  return {
    rowsSeen: seen,
    rowsMatched: matched,
    rowsMismatched: mismatched,
    rowsAbstained: abstained,
    accuracy: graded > 0 ? matched / graded : null,
    perfect: graded > 0 && mismatched === 0,
  };
}

/**
 * Pure scorecard builder. `entries` = one per planned reader:
 *   { tag, role, status, ms, result?, detail? }
 * status ∈ 'ok' | 'timeout' | 'error' | 'duplicate' | 'single' |
 * 'last-resort'. Only status 'ok' entries get scored against
 * raceInfo.merged — a lone / last-resort read has no vote to
 * grade against, so its accuracy stays null (honest telemetry).
 * @param {Array<Object>} entries per-reader outcome rows
 * @param {{merged?: Object, mode?: string, totalMs?: number,
 *          votedWith?: number, lastResortUsed?: boolean,
 *          degraded?: boolean}} raceInfo
 * @returns {{agents: Array<Object>, race: Object}}
 */
export function buildAgentReport(entries, raceInfo = {}) {
  const merged = raceInfo.merged || null;
  const agents = (entries || []).map(e => {
    const a = {
      tag: e.tag,
      role: e.role || null,
      status: e.status || 'ok',
      ms: (typeof e.ms === 'number' && Number.isFinite(e.ms)) ? Math.round(e.ms) : null,
      detail: e.detail || null,
      rowsSeen: null, rowsMatched: null, rowsMismatched: null, rowsAbstained: null,
      accuracy: null, perfect: false,
    };
    if (a.status === 'ok' && merged) {
      const s = scoreReaderAgreement(e.result, merged);
      a.rowsSeen = s.rowsSeen;
      a.rowsMatched = s.rowsMatched;
      a.rowsMismatched = s.rowsMismatched;
      a.rowsAbstained = s.rowsAbstained;
      a.accuracy = s.accuracy;
      a.perfect = s.perfect;
    }
    return a;
  });
  return {
    agents,
    race: {
      mode: raceInfo.mode || 'fast',
      totalMs: (typeof raceInfo.totalMs === 'number' && Number.isFinite(raceInfo.totalMs))
        ? Math.round(raceInfo.totalMs) : null,
      votedWith: (typeof raceInfo.votedWith === 'number')
        ? raceInfo.votedWith : agents.filter(x => x.status === 'ok').length,
      lastResortUsed: !!raceInfo.lastResortUsed,
      degraded: !!raceInfo.degraded,
    },
  };
}

/**
 * One-line console format for a single agent entry. Exported
 * for tests; used by the scorecard log after every race.
 */
export function agentReportLine(a) {
  const secs = (a && a.ms !== null && a.ms !== undefined) ? `${(a.ms / 1000).toFixed(1)}s` : '—';
  switch (a?.status) {
    case 'ok':
      /* ★ T101: 4-key race के winner के पास vote नहीं होता (वही
         FINAL है) — rowsSeen null रहता है; ईमानदार line दिखाओ। */
      if (a.rowsSeen === null || a.rowsSeen === undefined) {
        return `${a.tag}: FIRST-VALID ★ — पहली वैध पढ़ाई = FINAL (4-key race) · ${secs}`;
      }
      return `${a.tag}: ${a.perfect ? 'PERFECT' : 'PARTIAL'} — ${a.rowsMatched}/${a.rowsSeen} rows match the vote` +
        (a.rowsMismatched ? ` (${a.rowsMismatched} off)` : '') + ` · ${secs}`;
    case 'timeout':
      return `${a.tag}: TIMED OUT — abstained · ${secs}`;
    case 'aborted':
      return `${a.tag}: ABORTED — unanimous early-exit (3 identical reads, quota saved) · ${secs}`;
    case 'error':
      return `${a.tag}: ERROR — ${a.detail || 'failed'}`;
    case 'duplicate':
      return `${a.tag}: DUPLICATE — dropped from tally`;
    case 'single':
      return `${a.tag}: SOLE SURVIVOR — single read, no vote · ${secs}`;
    case 'superseded':
      /* ★ T101: winner आ चुका था — यह worker उसी क्षण abort हुआ */
      return `${a.tag}: SUPERSEDED — winner पहले आ चुका था, abort (quota बचा) · ${secs}`;
    case 'rescue':
      return `${a.tag}: RESCUE — slow-network single read (all racers had timed out) · ${secs}`;
    case 'relay':
      /* ★ T102: direct race fail के बाद सुपाबेस relay से बचाव */
      return `${a.tag}: RELAY RESCUE ★ — photo सुपाबेस से गई, चार keys की race वहाँ (फ़ोन से 1× upload) · ${a.detail || ''}`;
    case 'relay-first':
      /* ★ T102: रिले-पहला mode की जीत */
      return `${a.tag}: RELAY FIRST ★ — photo सुपाबेस से, चार keys वहाँ race (T102) · ${secs}`;
    case 'pro-fallback':
      return `${a.tag}: PRO FALLBACK — Tier-2 answer after the flash race failed`;
    case 'last-resort':
      return `${a.tag}: LAST-RESORT — engaged after the Google APIs failed completely`;
    case 'emergency':
      return `${a.tag}: EMERGENCY — absolute final option after Muse Spark also failed`;
    default:
      return `${a?.tag || '?'}: ${a?.status || 'unknown'}`;
  }
}

/** Attach the scorecard to a reading map. Telemetry must NEVER
 *  break the read itself — hence the try/catch. */
function attachAgentReport(result, report) {
  try {
    if (result && typeof result === 'object') {
      result.__agents = report.agents;
      result.__race = report.race;
    }
  } catch (e) {
    console.warn('[ocr] agent report attach failed (non-fatal):', e);
  }
}

/* ============================================================
   CONSENSUS READING (accuracy multiplier)
   ------------------------------------------------------------
   MULTIPLE AI readers read the same photo in parallel, then a
   per-row MAJORITY VOTE decides what fills each input box:
     • "gemini" provider → 2 readers (full chain + forced Flash-Lite)
     • "auto"    provider → 4 FAST Gemini flash readers (all
                           timeout-capped, 4-key round-robin spread);
                           all four failing → gemini-3.1-pro →
                           Muse Spark → MiMo sequential tiers
   Different model families make uncorrelated digit mistakes, so:
     • ≥75% agree (★ T94 duo: 2/2 — पहले 4/4, 3/4 भी गिनते थे) → row is
                                    near-certain (__verified,
                                    green ✓ badge in the preview)
     • weaker vote (2/4, 2-2 …)   → winner still fills the box, but
                                    the row is flagged (__warnings
                                    banner + structured __conflict
                                    carrying EVERY reader's vote for
                                    one-tap pick in the preview modal)
   Wall-clock cost ≈ slowest single reader (parallel, not sequential).
   Free-tier API cost = N calls per photo. Failed readers simply
   abstain — the vote proceeds with the survivors.
   ============================================================ */

/**
 * Pure row-by-row comparison of two normalized reading maps.
 * Exported for tests. Returns { verified: [keys], conflicts: [...] }.
 * Rows where both models returned null/null are neither verified nor
 * conflicting — there is nothing to verify.
 */
export function compareReadings(a, b) {
  const verified = [];
  const conflicts = [];
  const norm = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const key of keys) {
    if (key.startsWith('__')) continue;
    const ra = a?.[key], rb = b?.[key];
    if (!ra || !rb) continue;
    const pa = norm(ra.prev), ca = norm(ra.curr);
    const pb = norm(rb.prev), cb = norm(rb.curr);
    const sawData = pa !== null || ca !== null || pb !== null || cb !== null;
    if (!sawData) continue;
    if (pa === pb && ca === cb) {
      verified.push(key);
    } else {
      conflicts.push({ key, a: { prev: pa, curr: ca }, b: { prev: pb, curr: cb } });
    }
  }
  return { verified, conflicts };
}

/**
 * N-READER VOTE — the "one input box" resolver (01-Sep-2026).
 *
 * When multiple AIs read the same photo, the value that lands in the
 * app's single input box is chosen by MAJORITY VOTE, row by row:
 *   • ≥75% agreement (★ T94 duo: 2/2) → winner auto-fills the box,
 *     row marked __verified (green ✓ badge, no banner needed).
 *   • weaker vote (2/4, 2-1-1, 2-2, all-split — या duo का 1-1 split) → best candidate fills
 *     the box AND the row goes to __conflict with EVERY reader's vote
 *     attached, so the operator can one-tap swap to a dissenting
 *     candidate in the preview modal before Apply.
 * Ties (2-2 / all-split) are broken at ZERO API cost, in order:
 *   1. the pair matching the FORM's already-stored prev
 *   2. the pair matching YESTERDAY's curr (meters count upward, so
 *      today's prev is a carry-over of yesterday's curr)
 *   3. the anchor reader (readers[0] — primary Gemini, best track
 *      record on this sheet format)
 * Rows where every reader abstained (blank/SKIP) pass through as
 * null/null — neither verified nor conflicting. A row seen by only
 * ONE reader also passes through silently (nothing to vote against).
 *
 * @param {Array<{tag: string, result: Object}>} readers fulfilled reads,
 *        ordered by priority — readers[0] is the anchor.
 * @returns merged reading map + __verified / __conflict / __warnings /
 *          __consensus metadata.
 */
export function voteReadings(readers, existingReadings, context) {
  const norm = (v) => (v === '' || v === null || v === undefined ? null : Number(v));
  const verified = [];
  const conflicts = [];
  const warnings = [];

  // Union of row keys across all readers ('__' metadata keys excluded).
  const keySet = new Set();
  for (const r of readers) {
    for (const k of Object.keys(r.result || {})) {
      if (!k.startsWith('__')) keySet.add(k);
    }
  }

  const merged = {};
  for (const key of keySet) {
    // Each reader's vote on this row. A reader that returned no data
    // for the row (null/null) abstains — it does not count toward the
    // tally (it couldn't read the row, that is not a "blank" opinion).
    const votes = [];
    for (const r of readers) {
      const val = r.result?.[key];
      if (!val || typeof val !== 'object') continue;
      const prev = norm(val.prev);
      const curr = norm(val.curr);
      if (prev === null && curr === null) continue; // abstain
      votes.push({ model: r.tag, prev, curr });
    }
    if (votes.length === 0) {
      merged[key] = { prev: null, curr: null };
      continue;
    }
    if (votes.length === 1) {
      // Lone reader saw this row — nothing to vote against; pass its
      // value through silently (matches the old dual-read behavior).
      merged[key] = { prev: votes[0].prev, curr: votes[0].curr };
      continue;
    }

    // Group votes into identical (prev,curr) pairs; rank by count.
    const groups = new Map(); // pairKey → { prev, curr, models: [] }
    for (const v of votes) {
      const pk = `${v.prev}|${v.curr}`;
      if (!groups.has(pk)) groups.set(pk, { prev: v.prev, curr: v.curr, models: [] });
      groups.get(pk).models.push(v.model);
    }
    const ranked = [...groups.values()].sort((x, y) => y.models.length - x.models.length);
    const top = ranked[0];
    const tie = ranked.length > 1 && ranked[1].models.length === top.models.length;
    const n = votes.length;
    const agreeFrac = top.models.length / n;

    let winner = top;
    let tieBrokenBy = null;
    if (tie) {
      const tied = ranked.filter(g => g.models.length === top.models.length);
      // Zero-cost tiebreaks: form prev, then yesterday's curr.
      const formPrev = norm(existingReadings?.[key]?.prev);
      const ydCurr = norm(context?.prevDayReadings?.[key]?.curr);
      const byRef = tied.filter(g =>
        g.prev !== null && ((formPrev !== null && g.prev === formPrev) || (ydCurr !== null && g.prev === ydCurr))
      );
      if (byRef.length >= 1) {
        winner = byRef[0];
        tieBrokenBy = (formPrev !== null && byRef[0].prev === formPrev) ? 'form-prev' : 'prev-chain';
      } else {
        // Anchor preference: the group containing the anchor reader's
        // own vote (readers are priority-ordered, anchor = readers[0]).
        const anchorTag = readers[0].tag;
        const anchorVote = votes.find(v => v.model === anchorTag);
        winner = tied.find(g => anchorVote && g.prev === anchorVote.prev && g.curr === anchorVote.curr) || top;
        tieBrokenBy = 'anchor';
      }
    }

    merged[key] = { prev: winner.prev, curr: winner.curr };

    if (!tie && agreeFrac >= 0.75) {
      // Strong consensus — 3/4 or better (or 2/2). Auto-fill with
      // confidence; no banner, green badge in the preview.
      verified.push(key);
    } else {
      // Weak vote — winner fills the box, but flag it with ALL votes
      // so the operator can one-tap swap to a dissenting candidate.
      conflicts.push({
        key,
        chosen: { prev: winner.prev, curr: winner.curr },
        votes: votes.map(v => ({ model: v.model, prev: v.prev, curr: v.curr })),
        tieBrokenBy,
      });
      const dissent = votes
        .filter(v => !(v.prev === winner.prev && v.curr === winner.curr))
        .map(v => `${v.model}: ${v.prev !== null ? v.prev : 'null'}/${v.curr !== null ? v.curr : 'null'}`);
      warnings.push(
        `VOTE SPLIT ${key}: ${winner.models.length}/${n} models picked prev=${winner.prev} curr=${winner.curr}` +
        (dissent.length ? ` — बाकी models ने पढ़ा [${dissent.join(' | ')}]` : '') +
        (tie ? ` (tie-break: ${tieBrokenBy})` : '') +
        ' — ज़रूर जाँचें।'
      );
    }
  }

  merged.__verified = verified;
  merged.__conflict = conflicts;
  merged.__warnings = warnings;
  merged.__consensus = {
    readers: readers.map(r => r.tag),
    agreed: verified.length,
    conflicted: conflicts.length,
  };
  return merged;
}

/**
 * ★ T99 — provider "gemini" (Gemini-only mode): SINGLE full-chain
 * read। पुराना dual-read (full chain + forced 3.1-pro) retire —
 * 3.1-pro HTTP 404 मर चुका है (11-Oct PC live-test), forced 2nd read
 * बस एक wasted 404 call था। Chain के अंदर ही key-rotation है;
 * ocrWithGemini के अंदर का retry-ladder व timeouts वही हैं।
 * Vote नहीं — दूसरा ज़िंदा Gemini model नहीं बचा (restore हो
 * तो "auto" mode + Settings racer #2 ही वोट का रास्ता है)।
 */
async function ocrWithGeminiConsensus(base64jpeg, feeders, existingReadings, context) {
  const t0 = nowMs();
  const start = () => nowMs() - t0;
  const res = await ocrWithGemini(base64jpeg, feeders, existingReadings, context);
  const report = buildAgentReport(
    [{
      tag: res.__model || 'gemini-chain', role: 'anchor',
      status: 'ok', ms: start(), result: res,
      detail: null,
    }],
    { mode: 'dual', totalMs: start(), votedWith: 1 }
  );
  attachAgentReport(res, report);
  return res;
}

/* ============================================================
   ALL-GEMINI FAST RACE (provider "auto") — 2 readers, 1 answer
   ------------------------------------------------------------
   Owner strategy (03-Sep-2026, "Google-First"; ★ T94 10-Oct duo):
   the race is a FULLY Gemini 2-way parallel Promise.allSettled,
   each racer individually capped by withTimeout() so a hanged
   model can never block the vote:
     1. gemini-3.8-flash — ANCHOR, full key+model chain intact (25s)
     2. gemini-3.1-pro — quality racer, ORIGINAL COLOR photo (35s)
   voteReadings() then decides, per row, what fills the single
   input box: both agree → verified auto-fill; disagreement →
   best candidate + both votes surfaced for one-tap resolution.
   Wall-clock ≈ slowest SURVIVING racer, bounded by the biggest
   race budget (35s worst case, typically a few seconds).
   Sequential FALLBACK TIERS when the race fails or returns invalid
   JSON (owner spec): Tier-2 gemini-3.1-pro (strict 15s, 8192-token
   budget) → Tier-3 Muse Spark 1.2 (only if the Google APIs fail
   completely) → Tier-4 MiMo 2.5 absolute emergency (60-90s).
   ============================================================ */

/**
 * The Fast-Mode reader plan — single source of truth for the
 * parallel race (ocrWithQuadConsensus) and for the contract tests.
 * No Zen models among the parallel racers (Google-First); Muse
 * Spark is the Tier-3 last resort and MiMo 2.5 the Tier-4 emergency.
 *
 * ★ TIER35 (07-Sep-2026): the racer MODEL NAMES (and their
 * order), the Tier-2 pro fallback names and the Muse/MiMo tags now
 * come from the operator's Settings ("AI racers — model के नाम
 * बदलें") when a valid config is saved — Google renaming a model
 * no longer needs a code change. With no saved config the plan is
 * byte-for-byte the previous constants (tests pin this). Slot
 * semantics (anchor 25s / pro 35s, providers, notes) are ROLE
 * properties and never change with renaming/reordering.
 *
 * ★ T94 (10-Oct-2026): दो-एजेंट भविष्य — reader list अब anchor +
 * pro ही return करती है (Antigravity picker में बाक़ी सब Gemini
 * "Leaving Soon"/deprecated)। Function का नाम getFastQuadPlan
 * compatibility के लिए वैसा ही है — सारे callers और tests इसी
 * export पर टिके हैं।
 */
export function getFastQuadPlan() {
  // ★ TIER35: operator-editable names — a valid saved config wins,
  // anything else falls back to the code constants below.
  let cfg = null;
  try { cfg = getAiRacerConfig(); } catch { /* corrupt — defaults */ }
  /* ★ T99: 1 racer (single-anchor default) या 2 (duo restore) — दोनों valid। */
  const racers = ['gemini-3.8-flash']; // Owner-authorized logsheet model.
  const proNames = ['gemini-3.8-flash'];
  const museTag = (cfg?.museSpark && String(cfg.museSpark).trim()) || MUSE_SPARK_MODEL;
  const mimoTag = (cfg?.mimo && String(cfg.mimo).trim()) || MIMO_LAST_RESORT;
  /* ★ T99 SINGLE-ANCHOR: default race में सिर्फ anchor है — 3.1-pro
     404 मरा है, हर scan पर उसे फिराना duplicate-upload ही था।
     Racer #2 केवल तब जब Settings में operator ने नाम दिया हो। */
  const readers = [
    {
      role: 'anchor', tag: racers ? racers[0] : GEMINI_MODELS[0], provider: 'gemini-chain',
      timeoutMs: RACE_TIMEOUT.anchor,
      note: 'full chain under it (key+model fallback), both keys',
    },
  ];
  /* ★ T99: duo केवल explicit 2-racer config पर (Settings restore)।
     Default (1 racer) और exception (null cfg) — दोनों single-anchor:
     GEMINI_MODELS में अब ज़िंदा model सिर्फ 3.8-flash है। */
  if (racers && racers.length > 1) {
    readers.push({
      role: 'pro', tag: racers[1], provider: 'gemini',
      timeoutMs: RACE_TIMEOUT.pro,
      note: 'racer #2 — quality vote on the COLOR variant (duo restore via Settings)',
    });
  }
  return {
    mode: 'fast',
    // TIER 1 — ★ T99 SINGLE-ANCHOR (default 1 racer; 2 = restore):
    //   Racer 1 [anchor] 25s (full key+model chain under it)
    //   Racer 2 [pro] 35s — केवल Settings से restore होने पर
    readers,
    // TIER 2 — sequential fallback when the race fails / returns
    // invalid JSON: pro tier, strict 15s, 8192-token budget.
    fallback: {
      tag: proNames[0], altTags: proNames,
      provider: 'gemini',
      timeoutMs: RACE_TIMEOUT.proFallback, maxOutputTokens: 8192,
      note: 'pro tier — engaged when the Tier-1 race fails or returns invalid JSON',
    },
    // TIER 3 — last resort, ONLY if the Google APIs fail completely.
    lastResort: {
      tag: museTag, provider: 'zen',
      timeoutMs: RACE_TIMEOUT.muse, reasoningEffort: ZEN_MUSE_EFFORT,
      note: 'Muse Spark (OpenCode Zen) — engaged when Google APIs fail completely',
    },
    // TIER 4 — absolute emergency (60-90s), where slow beats nothing.
    emergency: {
      tag: mimoTag, provider: 'zen',
      note: 'MiMo (OpenCode Zen) — engaged only when the race + pro + Muse are all dead',
    },
  };
}

/** ★ TIER34 unanimous early-exit helper: are two normalized
 *  reading maps row-identical (same keys, same prev/curr incl.
 *  nulls)? Exported for tests. '__' metadata keys ignored. */
export function identicalReadingMaps(a, b) {
  if (!a || !b) return false;
  const norm = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isNaN(n) ? 'NaN' : n; // NaN → comparable sentinel
  };
  const keysA = Object.keys(a).filter(k => !k.startsWith('__'));
  const keysB = Object.keys(b).filter(k => !k.startsWith('__'));
  if (keysA.length !== keysB.length) return false;
  return keysA.every(k => {
    const ra = a[k], rb = b[k];
    if (!ra || !rb) return !ra && !rb;
    return norm(ra.prev) === norm(rb.prev) && norm(ra.curr) === norm(rb.curr);
  });
}

async function ocrWithQuadConsensus(base64jpeg, feeders, existingReadings, context) {
  const plan = getFastQuadPlan();
  /* ★ T99 SINGLE-ANCHOR: readers अब dynamic हैं — default 1 (anchor
     only), Settings restore पर 2। proP null हो सकता है — नीचे हर
     प्रयोग proP guard से गुज़रता है। */
  const anchorP = plan.readers[0];
  const proP = plan.readers.length > 1 ? plan.readers[1] : null;
  /* ★ T79 (owner directive 05-Oct-2026): सारे racers PREMIUM (active)
     key से शुरू — पुराना 04-Sep round-robin spread retire (premium की
     quota-limit नहीं). हर racer की chain में fallback keys 429 पर
     अपने आप घूमती हैं। */
  const keyPool = getRaceKeyPool();
  const k1 = raceStartKey(0);
  const k2 = raceStartKey(1);
  // ★ A1 FIX (05-Sep-2026 full-audit): every racer owns an
  // AbortController — withTimeout's onTimeout hook aborts the chain
  // the moment that racer's budget expires, so a timed-out reader
  // stops consuming keys/quota in the background. Vote semantics,
  // statuses ('timeout'/'abstain'), telemetry and the fallback tiers
  // are ALL unchanged — only the background burn dies with the
  // budget now.
  const ac1 = new AbortController();
  const ac2 = new AbortController();
  // ★ TIER34 COLOR RACER (T94 में racer #2 पर उतरा): racer #2
  // reads the ORIGINAL COLOR photo (no grayscale/unsharp) when the
  // caller supplies context.colorBase64 — preprocessing artifact
  // पर decorrelated राय। ★ T99: racer #2 अब optional है —
  // single-anchor में यह variant इस्तेमाल ही नहीं होता।
  const proImage = (context && context.colorBase64) || base64jpeg;

  /* ════════════════════════════════════════════════════════
     ★ T101 4-KEY PARALLEL RACE (owner directive 12-Oct-2026)
     ------------------------------------------------------------
     DEFAULT (single-anchor config): हर key अपना अलग OCR-worker —
     4 keys (1 प्रीमियम + 3 जनरल) × एक ही ज़िंदा model
     (gemini-3.8-flash), सब एक साथ photo पर चढ़ते हैं। पहली वैध
     पढ़ाई = FINAL — उसी क्षण बाक़ी workers abort (कोई vote नहीं,
     कोई monitor नहीं — owner directive: "ocr किया हुआ रिजल्ट ही
     final होगा")। एक key धीमी/429/मरी हो तो बाक़ी तीन अपने-आप
     बचा लेती हैं — "किसी भी सेक्शन में OCR काम नहीं कर रहा" वाला
     दिन ख़त्म। हर worker की chain में बाक़ी keys 429 पर घूमती
     रहती हैं (buildGeminiAttemptList)।
     Duo (Settings → Racer 2 restore) हो तो नीचे का पुराना
     vote-वाला दौर वैसा ही चलता है।
     ════════════════════════════════════════════════════════ */
  if (!proP) {
    const anchorTag = plan.readers[0].tag;
    const chain = [anchorTag, ...GEMINI_MODELS.filter((m) => m !== anchorTag)];
    /* ★ T102: (a) धीमे नेट पर race की चौड़ाई netLane की लेनों तक —
       पतली uplink पर 4 workers एक ही photo 4× चढ़ाकर आपस में
       लड़ते हैं, तब 2-3 ही चलें ताकि हर worker को पूरी pipe मिले
       (T93 की लेन-सीख को इस race तक लाया गया)। (b) रिले-पहला
       mode में worker सिर्फ़ 1 — relay ख़ुद server-side चार keys
       race करता है, फ़ोन से 4× upload बेकार है (owner idea T102)। */
    const netLanes = (() => {
      try {
        const p = netPlan(collectNetInfo());
        return Number.isFinite(p.lanes) && p.lanes > 0 ? p.lanes : KEY_RACE_SIZE;
      } catch { return KEY_RACE_SIZE; }
    })();
    const relayFirst = getRelayMode() === 'first' && (await relayAvailable());
    /* ★ T104 रास्ता-रुका मोड (13-Oct की फटी scan का सबूत: नेट तेज़,
       फ़ोन→Google uplink रुका था): पिछली scan का पूरा ladder फटा
       हो (≤30 मिनट) तो अब 4 workers वही photo 4× मरी pipe पर नहीं
       चढ़ाएँगे — 1 worker + हल्की photo (896px q0.62 re-encode)
       से शुरू। रास्ता ठीक हो गया तो पढ़ाई आ जाएगी और flag ख़ुद
       साफ़ हो जाएगा (अगली scan फिर 4-worker)। */
    const strangledMode = !relayFirst && googleRouteStrangledRecently();
    const racePayload = strangledMode
      ? ((await reencodeBase64Jpeg((context && context.colorBase64) || base64jpeg)) || base64jpeg)
      : base64jpeg;
    const nWorkers = relayFirst
      ? 1
      : strangledMode
        ? 1
        : Math.max(1, Math.min(KEY_RACE_SIZE, keyPool.length, netLanes));
    const acs = Array.from({ length: nWorkers }, () => new AbortController());
    const keyShort = (k) => (k ? `${String(k).slice(0, 12)}…` : '?');
    const startKeys = Array.from({ length: nWorkers }, (_, i) => raceStartKey(i));
    console.log(
      `[ocr] ★ T101 4-KEY PARALLEL — ${nWorkers} × ${anchorTag} workers एक साथ ` +
      `(start keys: ${startKeys.map(keyShort).join(' ∥ ')}); ` +
      (relayFirst ? 'रिले-पहला: worker 1 ही — चार keys की race सुपाबेस relay में (फ़ोन से 1× upload); ' : '') +
      (strangledMode ? '★ T104 रास्ता-रुका मोड — हल्की photo, 1 worker (पिछली scan फटी थी); ' : '') +
      (!relayFirst && !strangledMode && nWorkers < Math.min(KEY_RACE_SIZE, keyPool.length) ? `धीमा नेट — लेन ${netLanes} तक race घटी; ` : '') +
      `पहली वैध पढ़ाई FINAL — कोई vote/monitor नहीं`
    );
    const t0 = nowMs();
    const wSettled = new Array(nWorkers).fill(null); // {ok, value?, reason?, ms}
    let winnerIdx = -1;
    let finished = 0;
    let resolveAll = null;
    const allDone = new Promise((res) => { resolveAll = res; });
    const checkDone = () => { if (winnerIdx >= 0 || finished === nWorkers) resolveAll(); };
    for (let i = 0; i < nWorkers; i++) {
      const start = nowMs();
      withTimeout(
        ocrWithGemini(racePayload, feeders, existingReadings, context, undefined,
          startKeys[i], acs[i].signal, chain),
        anchorP.timeoutMs,
        `${anchorTag} key-worker #${i + 1} (${keyShort(startKeys[i])})`,
        () => acs[i].abort()
      ).then(
        (value) => {
          /* ★ T103: timedOut फ़्लैग — withTimeout टाइम-आउट पर null
             RESOLVE करता है (reject नहीं), इसलिए ऐसे worker के पास
             reason होता ही नहीं। पुराना कोड w.reason पढ़कर "undefined"
             छाप रहा था (12-Oct की स्क्रीनशॉट वाली गड़बड़)। */
          wSettled[i] = { ok: !!value, value: value || null, ms: nowMs() - start, timedOut: !value };
          finished++;
          if (value && winnerIdx < 0) {
            winnerIdx = i;
            /* FIRST VALID = FINAL → बाक़ी workers की chains उसी
               क्षण बंद (keys/quota/upload बचा)। */
            for (let j = 0; j < nWorkers; j++) {
              if (j !== i) { try { acs[j].abort(); } catch { /* never break the race */ } }
            }
            console.log(
              `[ocr] ★ T101 key-worker #${winnerIdx + 1} पहली वैध पढ़ाई ले आया ` +
              `(${((nowMs() - t0) / 1000).toFixed(1)}s) — FINAL; बाक़ी ${nWorkers - 1} abort`
            );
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

    /* पहली वैध पढ़ाई मिली — वही FINAL। Scorecard: winner 'ok' (एक
       ही source — accuracy null), बाक़ी superseded/timeout/error
       ईमानदारी से दिखते हैं। */
    if (winnerIdx >= 0) {
      const res = wSettled[winnerIdx].value;
      const entries = wSettled.map((w, i) => {
        if (i === winnerIdx) {
          return {
            tag: res.__model || anchorTag, role: 'key-worker', status: 'ok', ms: w.ms, result: res,
            detail: `★ T101 key #${i + 1} (${keyShort(startKeys[i])}) — पहली वैध पढ़ाई = FINAL`,
          };
        }
        if (!w) {
          return { tag: anchorTag, role: 'key-worker', status: 'superseded', ms: null,
            detail: 'winner आते ही abort — quota बचा' };
        }
        if (w.ok && w.value) {
          return { tag: w.value.__model || anchorTag, role: 'key-worker', status: 'superseded', ms: w.ms,
            detail: 'पढ़ाई तो पूरी हुई पर winner पहले आ चुका था' };
        }
        if (w.timedOut) {
          return { tag: anchorTag, role: 'key-worker', status: 'timeout', ms: w.ms,
            detail: `समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार — टाइम-आउट (नेट धीमा/AI व्यस्त)` };
        }
        if (String(w.reason?.name) === 'AbortError') {
          return { tag: anchorTag, role: 'key-worker', status: 'superseded', ms: w.ms,
            detail: 'winner आते ही abort — quota बचा' };
        }
        return { tag: anchorTag, role: 'key-worker', status: 'error', ms: w.ms,
          detail: (w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 100) };
      });
      const report = buildAgentReport(entries, { mode: 'fast', totalMs, degraded: false, votedWith: 1 });
      attachAgentReport(res, report);
      console.log(
        `[ocr] agent scorecard — ★ T101 4-key race:\n` +
        report.agents.map(a => '• ' + agentReportLine(a)).join('\n')
      );
      /* ★ T104: पढ़ाई आ गई — रास्ता जी गया, रुका-हुआ flag साफ़
         (अगली scan फिर पूरी 4-worker race पर)। */
      if (strangledMode) clearGoogleRouteStrangled();
      return res;
    }

    /* सारे workers fail — failures ईमानदारी से जुटाओ, फिर:
       (1) सब pure-timeout → TIER68 rescue (75s अकेला sequential read),
       (2) Tier-2 retry (8192 budget — truncation इलाज),
       (3) ईमानदार error। ★ T101: Zen (Muse/MiMo) tiers RETIRE —
       owner directive "हर OCR जैमिनी 3.8 फ्लैश से" + Zen free
       models तीसरे-पक्ष apps से 403 ही देते हैं (T96/T99 प्रमाणित)। */
    const failures = wSettled.map((w, i) => {
      if (!w) return `key-worker #${i + 1} (${keyShort(startKeys[i])}): winner-wait abort`;
      /* ★ T103: टाइम-आउट वाला worker अब ईमानदारी से बताएगा कि वह
         समय-सीमा पर मरा — "undefined" नहीं। */
      if (w.timedOut) return `key-worker #${i + 1} (${keyShort(startKeys[i])}): समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार — टाइम-आउट (नेट धीमा/AI व्यस्त)`;
      return `key-worker #${i + 1} (${keyShort(startKeys[i])}): ${(w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 120)}`;
    });
    /* ★ T103: पुराना चेक (w.ok && !w.value) कभी true ही नहीं हो सकता
       था — ok = !!value है! इसलिए धीमे नेट का TIER68 rescue अब तक
       कभी चला ही नहीं था। अब टाइम-आउट = timedOut फ़्लैग से पहचाना
       जाता है (withTimeout resolve-null पर फ़्लैग लगाता है)। */
    const allTimedOut = wSettled.every(w => w && w.timedOut);
    const unavailable = unavailableGeminiError(getRaceKeyPool());
    if (unavailable) {
      clearGoogleRouteStrangled();
      recordOcrIssue({ level: 'error', flow: 'readings', stage: 'Google quota / permission',
        message: unavailable.message, ms: totalMs, net: collectNetInfo(), appVersion: APP_VERSION });
      throw unavailable;
    }
    /* ★ T104: rescue ladder के सारे रास्ते हल्की photo से चलेंगे —
       एक ही re-encode, तीनों tiers (diet-rescue / Tier-2 /
       WebView) reuse करते हैं। रंगीन variant तरजीह (मूल photo की
       सबसे ज़्यादा जानकारी), नहीं तो enhanced base64। canvas न
       मिले (tests/पुराना WebView) तो null — मूल photo से आगे। */
    const dietB64 = await reencodeBase64Jpeg((context && context.colorBase64) || base64jpeg);
    const dietPayload = dietB64 || base64jpeg;
    if (allTimedOut) {
      console.warn(
        `[ocr] सारे ${nWorkers} key-workers TIMEOUT पर — ★ T104 diet rescue: ` +
        `हल्की photo (${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s) अकेला read, फिर WebView रास्ता`
      );
      const rescueAc = new AbortController();
      try {
        const res = await withTimeout(
          ocrWithGemini(dietPayload, feeders, existingReadings, context, undefined,
            raceStartKey(0), rescueAc.signal, chain),
          RESCUE_DIET_TIMEOUT_MS, 'T104 diet rescue (हल्की photo, key #1)', () => rescueAc.abort()
        );
        if (res) {
          const report = buildAgentReport(
            [
              ...wSettled.map((w, i) => ({
                tag: anchorTag, role: 'key-worker', status: (w && w.reason) ? 'error' : 'timeout', ms: w ? w.ms : null,
                detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार`,
              })),
              { tag: res.__model || anchorTag, role: 'anchor', status: 'rescue', ms: null,
                detail: `★ T104 diet rescue — हल्की photo (896px), अकेला read ${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s (सारे key-workers timeout के बाद)` },
            ],
            { mode: 'fast', totalMs: nowMs() - t0, degraded: true, votedWith: 1 }
          );
          attachAgentReport(res, report);
          console.log(`[ocr] ★ T104 diet rescue read succeeded with ${res.__model || anchorTag}`);
          /* ★ T103: readings बच गई पर कठिन रास्ते से — निदान के लिए warn दर्ज। */
          try {
            recordOcrIssue({ level: 'warn', flow: 'readings', stage: 'rescue (हल्की photo — T104)',
              message: `सारे ${nWorkers} key-workers टाइम-आउट पर थे — हल्की photo (${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s) वाले rescue से पढ़ाई बची`,
              detail: failures.slice(0, 6).join('\n'), ms: nowMs() - t0, net: collectNetInfo(),
              appVersion: APP_VERSION });
          } catch { /* telemetry कभी नहीं तोड़ती */ }
          /* ★ T104: रास्ता जी गया — flag साफ़। */
          clearGoogleRouteStrangled();
          return res;
        }
        failures.push(`rescue (हल्की photo, ${Math.round(RESCUE_DIET_TIMEOUT_MS / 1000)}s): timed out — रास्ता अब भी रुका है`);
      } catch (rescueErr) {
        failures.push(`rescue: ${(rescueErr?.message || String(rescueErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    /* Tier-2 — 8192-token budget retry (truncation/MAX_TOKENS इलाज);
       altTags अब भी 3.8-flash ही (T99 से)। ★ T104: payload अब हल्की
       photo (रुके रास्ते पर 15s पुराने भारी photo के साथ व्यर्थ था)
       और समय-सीमा कम-से-कम 20s। */
    const t2TimeoutMs = Math.max(Number(plan.fallback.timeoutMs) || 0, 20000);
    for (const fbModel of plan.fallback.altTags) {
      try {
        const fbAc = new AbortController();
        const res = await withTimeout(
          ocrWithGemini(dietPayload, feeders, existingReadings, context, fbModel,
            raceStartKey(0), fbAc.signal),
          t2TimeoutMs, `${fbModel} (Tier-2 retry, 8192 budget)`, () => fbAc.abort()
        );
        if (res) {
          const report = buildAgentReport(
            [
              ...wSettled.map((w, i) => ({
                tag: anchorTag, role: 'key-worker', status: (w && w.reason) ? 'error' : 'timeout',
                ms: w ? w.ms : null,
                detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार`,
              })),
              { tag: res.__model || fbModel, role: 'proFallback', status: 'pro-fallback', ms: null,
                detail: 'Tier-2 retry (8192 budget) — सारे key-workers fail होने पर' },
            ],
            { mode: 'fast', totalMs: nowMs() - t0, degraded: true, votedWith: 1 }
          );
          attachAgentReport(res, report);
          console.log(`[ocr] Tier-2 retry read succeeded with ${res.__model || fbModel}`);
          /* ★ T103: degraded सफलता — warn दर्ज। */
          try {
            recordOcrIssue({ level: 'warn', flow: 'readings', stage: `Tier-2 (${fbModel})`,
              message: `सारे key-workers fail के बाद Tier-2 retry से पढ़ाई बची`,
              detail: failures.slice(0, 6).join('\n'), ms: nowMs() - t0, net: collectNetInfo(),
              appVersion: APP_VERSION });
          } catch { /* telemetry कभी नहीं तोड़ती */ }
          /* ★ T104: रास्ता जी गया — flag साफ़। */
          clearGoogleRouteStrangled();
          return res;
        }
        failures.push(`${fbModel}: Tier-2 timed out after ${Math.round(t2TimeoutMs / 1000)}s — abstained`);
      } catch (fbErr) {
        failures.push(`${fbModel}: Tier-2 ${(fbErr?.message || String(fbErr)).split('\n')[0].slice(0, 120)}`);
      }
    }

    /* ════════════════════════════════════════════════════════
       ★ T104 (13-Oct-2026): WEBVIEW RESCUE — तीसरा रास्ता।
       native (OkHttp) stack से पूरा ladder फट चुका है — अब एक
       कोशिश WebView के CHROMIUM network-stack से (अलग DNS
       resolver, IPv6/Happy-Eyeballs, अपना retry-लॉजिक)। 13-Oct
       की फटी scan में नेट तेज़ था पर फ़ोन→Google upload 0-19 KB/s
       पर रुका था — अगर रुकावट OkHttp के रास्ते की है तो यह कोशिश
       वही पढ़ाई ले आएगी। CORS ठीक है (generativelanguage headers
       भेजता है — TIER47 ladder का तीसरा step यही है)।
       ════════════════════════════════════════════════════════ */
    try {
      const wvAc = new AbortController();
      const res = await withTimeout(
        ocrWithGemini(dietPayload, feeders, existingReadings, context, undefined,
          raceStartKey(0), wvAc.signal, chain, true /* ★ T104 forceWebView — Chromium stack */),
        WEBVIEW_RESCUE_TIMEOUT_MS, 'T104 WebView rescue (Chromium रास्ता)', () => wvAc.abort()
      );
      if (res) {
        const report = buildAgentReport(
          [
            ...wSettled.map((w, i) => ({
              tag: anchorTag, role: 'key-worker', status: (w && w.reason) ? 'error' : 'timeout',
              ms: w ? w.ms : null,
              detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार`,
            })),
            { tag: res.__model || anchorTag, role: 'webview-rescue', status: 'rescue', ms: null,
              detail: `★ T104 WebView rescue — हल्की photo, Chromium network-stack से ${Math.round(WEBVIEW_RESCUE_TIMEOUT_MS / 1000)}s (native रास्ता रुका था)` },
          ],
          { mode: 'fast', totalMs: nowMs() - t0, degraded: true, votedWith: 1 }
        );
        attachAgentReport(res, report);
        console.log(`[ocr] ★ T104 WebView rescue read succeeded with ${res.__model || anchorTag}`);
        try {
          recordOcrIssue({ level: 'warn', flow: 'readings', stage: 'WebView rescue (Chromium — T104)',
            message: `native रास्ता रुका था — WebView (Chromium) से हल्की photo की पढ़ाई बच गई`,
            detail: failures.slice(0, 6).join('\n'), ms: nowMs() - t0, net: collectNetInfo(),
            appVersion: APP_VERSION });
        } catch { /* telemetry कभी नहीं तोड़ती */ }
        clearGoogleRouteStrangled();
        return res;
      }
      failures.push(`WebView rescue (Chromium रास्ता, ${Math.round(WEBVIEW_RESCUE_TIMEOUT_MS / 1000)}s): जवाब नहीं आया`);
    } catch (wvErr) {
      failures.push(`WebView rescue: ${(wvErr?.message || String(wvErr)).split('\n')[0].slice(0, 120)}`);
    }

    /* ★ T102 (owner idea 13-Oct-2026): सुपाबेस RELAY RESCUE — direct
       chain (चार keys + rescue + Tier-2) सब fail। अब वही photo एक बार
       सुपाबेस India-edge पर — relay-function चारों keys × 3.8-flash
       की race server-side चलाता है, फ़ोन को सिर्फ़ 1× upload +
       छोटा जवाब। 'first' mode में relay पहले ही try हो चुका होगा —
       फिर भी दूसरी कोशिश सस्ती है (cold-start पहली बार फट सकता
       है)। Relay deploy नहीं हुआ → 404 → चुपचाप skip — नीचे का
       ईमानदार error वही रहता है। */
    if (getRelayMode() !== 'off') {
      try {
        const rel = await relayGeminiText({
          /* ★ T104: हल्की photo — Supabase का रास्ता जीवित हो तो भी
             upload छोटा = relay जल्दी जवाब देगा। */
          base64jpeg: dietPayload,
          prompt: buildPrompt(feeders, existingReadings, context),
          maxOutputTokens: 1024,
          timeoutMs: 120000,
        });
        if (rel && rel.text && rel.finishReason !== 'MAX_TOKENS') {
          const result = normalizeReadings(extractJson(rel.text));
          if (result) {
            result.__model = 'gemini-3.8-flash · सुपाबेस रिले';
            const report = buildAgentReport(
              [
                ...wSettled.map((w, i) => ({
                  tag: anchorTag, role: 'key-worker', status: (w && w.reason) ? 'error' : 'timeout',
                  ms: w ? w.ms : null,
                  detail: w && w.reason ? String(w.reason?.message || w.reason).split('\n')[0].slice(0, 90) : `समय-सीमा ${Math.round(anchorP.timeoutMs / 1000)}s पार`,
                })),
                { tag: 'gemini-3.8-flash · सुपाबेस रिले', role: 'relay', status: 'relay', ms: rel.ms || null,
                  detail: 'direct race fail के बाद सुपाबेस से बचाव — चार keys वहाँ race (T102)' },
              ],
              { mode: 'fast', totalMs: nowMs() - t0, degraded: true, votedWith: 1 }
            );
            attachAgentReport(result, report);
            console.log('[ocr] ★ T102 relay rescue — सुपाबेस से पढ़ाई बच गई');
            /* ★ T103: relay-rescue सफलता — warn दर्ज। */
            try {
              recordOcrIssue({ level: 'warn', flow: 'readings', stage: 'सुपाबेस रिले (rescue)',
                message: `direct 4-key race fail के बाद सुपाबेस रिले से पढ़ाई बची (server key #${(rel.keyIndex ?? 0) + 1})`,
                detail: failures.slice(0, 6).join('\n'), ms: nowMs() - t0, net: collectNetInfo(),
                appVersion: APP_VERSION });
            } catch { /* telemetry कभी नहीं तोड़ती */ }
            /* ★ T104: रास्ता जी गया — flag साफ़। */
            clearGoogleRouteStrangled();
            return result;
          }
          failures.push('relay rescue: जवाब valid नहीं आया');
        } else {
          failures.push('relay rescue: relay deploy नहीं है या जवाब नहीं आया');
        }
      } catch (relErr) {
        failures.push(`relay rescue: ${(relErr?.message || String(relErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    /* ★ T103: फटी readings-scan — पूरी diagnosis ऐप में + ऑनलाइन दर्ज।
       यही वह जगह है जहाँ 12-Oct वाली "undefined" वाली गड़बड़ी छिपी थी। */
    /* ★ T104: सब-टाइम-आउट + नेट तेज़ = फ़ोन→Google का रास्ता रुका —
       याद रखो (अगली scan हल्की photo, 1 worker से शुरू)। */
    const routeStrangled = allTimedOut;
    if (routeStrangled) markGoogleRouteStrangled();
    try {
      recordOcrIssue({ level: 'error', flow: 'readings', stage: '4-key race (सारे fail)',
        message: `दैनिक ऊर्जा readings का OCR नहीं हो सका — ${nWorkers} key-workers fail`,
        detail: failures.join('\n').slice(0, 900), ms: nowMs() - t0, net: collectNetInfo(),
        extra: {
          workers: String(nWorkers), model: anchorTag,
          ...(routeStrangled ? { routeStrangled: 'हाँ — सब timeout; नेट तेज़ हो सकता है, फ़ोन→Google रुका' } : {}),
        },
        appVersion: APP_VERSION });
    } catch { /* telemetry कभी नहीं तोड़ती */ }
    throw new Error(
      `★ T101 4-key race — सारे ${nWorkers} workers (हर key पर ${anchorTag}) fail हो गए।\n\n` +
      failures.map(f => '• ' + f).join('\n') +
      `\n\nकुछ देर बाद दोबारा try करें या Settings में अपनी Gemini keys जाँचें।` +
      (routeStrangled
        ? `\n⚠ ऊपर सब "timed out" हैं पर WhatsApp/YouTube चल रहा है? — फ़ोन का नेट ठीक है, फ़ोन से Google के server का रास्ता रुका है (13-Oct की सुबह वैसा ही था — speedtest 160 Mbps पर भी scan फटी थी)।`
        : `\n⚠ अगर ऊपर सब "timed out" या "network" दिख रहे हैं तो phone का network/WiFi slow या कटा हुआ है — signal ठीक करके दोबारा try करें।`) +
      `\n🔁 ऐप ने याद रख लिया है — अगली scan हल्की photo से एक ही worker पर अपने-आप try करेगी।` +
      `\n📱 ऐप v${APP_VERSION} (T104)`
    );
  }

  /* ★ T99: anchor job हमेशा; pro job केवल तब जब racer #2 मौजूद हो। */
  const jobs = [
    { ...anchorP, run: () => withTimeout(
        // ★ TIER35: custom anchor name rides ABOVE the stock chain —
        // with the DEFAULT anchor tag this list is byte-identical to
        // GEMINI_MODELS, so nothing changes for existing devices.
        ocrWithGemini(base64jpeg, feeders, existingReadings, context, undefined, k1, ac1.signal,
          [anchorP.tag, ...GEMINI_MODELS.filter((m) => m !== anchorP.tag)]),
        anchorP.timeoutMs, 'gemini-chain (anchor)', () => ac1.abort()) },
  ];
  if (proP) {
    jobs.push({ ...proP, run: () => withTimeout(
      ocrWithGemini(proImage, feeders, existingReadings, context, proP.tag, k2, ac2.signal),
      proP.timeoutMs, `${proP.tag}${proImage !== base64jpeg ? ' (color)' : ''}`, () => ac2.abort()) });
  }
  console.log(
    `[ocr] ALL-GEMINI consensus — ★ T99 ${jobs.length === 1 ? 'SINGLE-ANCHOR' : 'duo'} (${jobs.length} reader${jobs.length > 1 ? 's' : ''}) ` +
    `(${jobs.map(j => `${j.tag} ≤${Math.round(j.timeoutMs / 1000)}s`).join(' ∥ ')}); ` +
    `premium-key start (${keyPool.length} keys under each); ` +
    (proP && proImage !== base64jpeg ? 'racer #2 on the COLOR variant; ' : '') +
    `${plan.fallback.tag} retry fallback + Muse Spark last-resort + MiMo emergency stand by (Google-First strategy)`
  );

  // TELEMETRY: every runner is wrapped so EACH outcome — success,
  // timeout-abstain, or rejection — carries its own wall-clock ms.
  // (A timed-out reader's ms equals its budget: withTimeout
  // resolves null the moment the budget expires.) Powers the
  // __agents scorecard the preview modal renders after the scan.
  // Wrappers never reject → allSettled is always fulfilled.
  //
  // ★ TIER34 UNANIMOUS EARLY-EXIT — ★ T94 NOTE: यह guard 4-racer
  // युग का गणित था (3 identical → 4th mathematically fixed)। दो
  // readers में ऐसा कोई बिंदु नहीं — एक पढ़ाई के बाद भी दूसरी
  // merged vote बदल सकती है, इसलिए oks.length !== 3 कभी संतुष्ट
  // नहीं होगा और यह block silent-dormant है (defense-in-depth अगर
  // कभी reader list फिर बढ़े)।
  const t0 = nowMs();
  /* ★ T99: controllers भी jobs के हिसाब से — single-anchor में बेकार
     दूसरा controller नहीं बनता-रहता। */
  const controllers = jobs.length > 1 ? [ac1, ac2] : [ac1];
  const wrappers = new Array(jobs.length).fill(null);
  let earlyExitInfo = null; // { jobIndex, atMs }
  const onWrapperSettle = (i, w) => {
    wrappers[i] = w;
    if (earlyExitInfo) return;
    const oks = [];
    for (let x = 0; x < wrappers.length; x++) {
      if (wrappers[x] && wrappers[x].ok && wrappers[x].value) oks.push(x);
    }
    if (oks.length !== 3) return; // exactly 3 good reads → the 4th is decidable
    const pending = wrappers.findIndex((x) => !x);
    if (pending === -1) return; // everyone settled — nothing to abort
    if (
      identicalReadingMaps(wrappers[oks[0]].value, wrappers[oks[1]].value) &&
      identicalReadingMaps(wrappers[oks[1]].value, wrappers[oks[2]].value)
    ) {
      earlyExitInfo = { jobIndex: pending, atMs: nowMs() - t0 };
      console.log(
        `[ocr] unanimous early-exit — 3 identical reads at ${((earlyExitInfo.atMs) / 1000).toFixed(1)}s; ` +
        `aborting racer #${pending + 1} (${jobs[pending].tag}) — merged vote is mathematically fixed, quota saved`
      );
      try { controllers[pending].abort(); } catch { /* never break the race */ }
    }
  };
  const timed = jobs.map((j, i) => {
    const start = nowMs();
    return j.run().then(
      value => { const w = { ok: true, value, ms: nowMs() - start }; onWrapperSettle(i, w); return w; },
      reason => { const w = { ok: false, reason, ms: nowMs() - start }; onWrapperSettle(i, w); return w; }
    );
  });
  const outcomes = await Promise.allSettled(timed);
  const totalMs = nowMs() - t0;

  // Priority-ordered survivors (job order = anchor → pro), each
  // tagged with the model that actually answered. A reader that
  // exceeded its timeout budget resolved null — it ABSTAINED, which
  // is exactly the non-blocking behaviour demanded.
  const readers = [];
  const failures = [];
  const statusByJob = [];
  outcomes.forEach((o, i) => {
    const w = o.value; // { ok, value?/reason?, ms }
    if (w.ok && w.value) {
      readers.push({ role: jobs[i].role, tag: w.value.__model || jobs[i].tag, result: w.value, jobIndex: i, ms: w.ms });
      statusByJob[i] = 'ok';
    } else if (w.ok) {
      statusByJob[i] = 'timeout';
      failures.push(
        `${jobs[i].tag}: timed out after ${Math.round(jobs[i].timeoutMs / 1000)}s — abstained (did not block the race)`
      );
    } else if (earlyExitInfo && earlyExitInfo.jobIndex === i && w.reason?.name === 'AbortError') {
      // ★ TIER34: this racer was aborted by the unanimous early-exit —
      // NOT an error, NOT a timeout. Distinct status so the scorecard
      // says the truth (quota saved, race mathematically decided).
      statusByJob[i] = 'aborted';
    } else {
      statusByJob[i] = 'error';
      failures.push(`${jobs[i].tag}: ${(w.reason?.message || String(w.reason)).split('\n')[0].slice(0, 120)}`);
    }
  });

  // Honest-vote guard: if the anchor chain degraded onto the SAME model
  // as one of the forced single-model readers (primary quota-failed
  // mid-chain), that pair is one model twice — drop the duplicate so it
  // cannot double-weight the tally.
  if (readers.length >= 2) {
    const anchor = readers.find(r => r.role === 'anchor');
    if (anchor && anchor.result.__model) {
      for (let i = readers.length - 1; i >= 1; i--) {
        if (readers[i].result.__model === anchor.result.__model) {
          console.log(
            `[ocr] fast race — dropping duplicate Gemini read (chain degraded to ${anchor.result.__model})`
          );
          failures.push(`${readers[i].tag}: duplicate of anchor model — dropped from tally`);
          statusByJob[readers[i].jobIndex] = 'duplicate';
          readers.splice(i, 1);
        }
      }
    }
  }

  // Scorecard entry builder shared by all three exit paths below.
  // `singleJobIndex` relabels the sole survivor as 'single' (its read
  // IS the answer — no vote to grade against, accuracy stays null).
  const entriesFor = (opts = {}) => jobs.map((j, i) => {
    const w = outcomes[i].value;
    let status = statusByJob[i];
    let detail = null;
    let result = null;
    if (status === 'ok' || status === 'single') {
      result = w.value;
      if (opts.singleJobIndex === i) {
        status = 'single';
        detail = 'sole survivor — race degraded to a single read';
      }
    } else if (status === 'timeout') {
      detail = `abstained at ${Math.round(j.timeoutMs / 1000)}s budget`;
    } else if (status === 'aborted') {
      detail = 'unanimous early-exit — 3 identical reads, 4th aborted (quota saved)';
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

  if (readers.length === 0) {
    // ★ TIER68 SLOW-NETWORK RESCUE — owner report 27-Sep-2026
    // 11:17: ALL racers timed out (25/35s), both pro
    // fallbacks timed out (15s), Zen NPE'd. The phone network was
    // simply too slow that morning — 4 parallel image uploads on
    // one thin uplink can't fit those budgets. When EVERY racer
    // abstained on pure TIMEOUT (no API errors — keys fine), ONE
    // sequential anchor read now retries ALONE on the whole pipe
    // with a generous 75s budget. Fast networks never reach this
    // code; slow networks get a working scan instead of a dead
    // one. Mixed error/timeout races skip it (API-side trouble —
    // the existing pro/Muse/MiMo ladder owns those).
    const allTimedOut = jobs.length > 0 && jobs.every((j, i) => statusByJob[i] === 'timeout');
    if (allTimedOut) {
      console.warn(
        `[ocr] all ${jobs.length} racers abstained on TIMEOUT — slow network suspected; ` +
        `TIER68 rescue: single sequential anchor read at ${RESCUE_TIMEOUT_MS / 1000}s (no upload contention)`
      );
      const rescueAc = new AbortController();
      try {
        const res = await withTimeout(
          ocrWithGemini(base64jpeg, feeders, existingReadings, context, undefined, raceStartKey(0), rescueAc.signal,
            [anchorP.tag, ...GEMINI_MODELS.filter((m) => m !== anchorP.tag)]),
          RESCUE_TIMEOUT_MS, 'slow-network rescue (anchor)', () => rescueAc.abort()
        );
        if (res) {
          const report = buildAgentReport(
            [
              ...entriesFor(),
              { tag: res.__model || anchorP.tag, role: 'anchor', status: 'rescue', ms: null,
                detail: `slow-network rescue — single read at ${RESCUE_TIMEOUT_MS / 1000}s after both racers timed out` },
            ],
            { mode: 'fast', totalMs, degraded: true, votedWith: 1 }
          );
          attachAgentReport(res, report);
          console.log(`[ocr] slow-network rescue read succeeded with ${res.__model || anchorP.tag}`);
          return res;
        }
        failures.push(`rescue: timed out after ${RESCUE_TIMEOUT_MS / 1000}s — network बहुत slow, प्रो fallback की कोशिश जारी`);
      } catch (rescueErr) {
        failures.push(`rescue: ${(rescueErr?.message || String(rescueErr)).split('\n')[0].slice(0, 120)}`);
      }
    }

    // TIER 2 — gemini-3.1-pro FALLBACK (owner spec 03-Sep-2026): the
    // 4-way flash race failed or returned invalid JSON. Strict 15s cap
    // + 8192-token budget so thinking tokens can't truncate the rows.
    console.warn(
      `[ocr] सभी racers failed — gemini-3.1-pro fallback engaged:\n` +
      failures.join('\n')
    );
    for (const proModel of plan.fallback.altTags) {
      try {
        // ★ A1 FIX: pro-fallback attempts are abortable too — a 15s
        // budget expiry no longer leaves the pro chain burning keys
        // in the background while the next tier is already running.
        const proAc = new AbortController();
        const res = await withTimeout(
          ocrWithGemini(base64jpeg, feeders, existingReadings, context, proModel, undefined, proAc.signal),
          plan.fallback.timeoutMs, `${proModel} (fallback tier)`, () => proAc.abort()
        );
        if (res) {
          const report = buildAgentReport(
            [
              ...entriesFor(),
              { tag: proModel, role: 'proFallback', status: 'pro-fallback', ms: null,
                detail: 'engaged after the 4-way flash race failed — single source, no vote' },
            ],
            { mode: 'fast', totalMs, degraded: true, votedWith: 1 }
          );
          attachAgentReport(res, report);
          console.log(`[ocr] pro-fallback read succeeded with ${proModel}`);
          return res;
        }
        failures.push(
          `${proModel}: timed out after ${Math.round(plan.fallback.timeoutMs / 1000)}s (fallback tier) — abstained`
        );
      } catch (proErr) {
        failures.push(`${proModel}: ${(proErr?.message || String(proErr)).split('\n')[0].slice(0, 120)}`);
      }
    }

    // TIER 3 + 4 — ZEN last resorts. Muse Spark 1.2 (Tier-3, owner
    // spec 05-Sep-2026) fires only when the Google APIs failed
    // completely — the flash race AND the gemini-3.1-pro fallback
    // are both dead. MiMo 2.5 (60-90s) is the Tier-4 absolute
    // final option, where an answer beats an error no matter the
    // wait.
    console.warn(
      `[ocr] Gemini flash race + pro fallback both failed — ` +
      `${MUSE_SPARK_IN_OCR_FLOW ? 'Zen last resorts' : 'MiMo absolute-emergency'} engaged:\n` +
      failures.join('\n')
    );
    const zenTiers = [
      MUSE_SPARK_IN_OCR_FLOW && {
        model: plan.lastResort.tag, role: 'lastResort', status: 'last-resort',
        detail: 'engaged after the Google APIs failed completely',
        opts: { timeoutMs: plan.lastResort.timeoutMs, reasoningEffort: plan.lastResort.reasoningEffort },
      },
      {
        model: plan.emergency.tag, role: 'emergency', status: 'emergency',
        detail: 'absolute final option — engaged after the Google fallbacks all failed (may take 60-90s)',
        opts: {},
      },
    ].filter(Boolean);
    for (const tier of zenTiers) {
      try {
        const res = await ocrWithZenModel(
          base64jpeg, feeders, existingReadings, context, tier.model, tier.opts
        );
        const report = buildAgentReport(
          [
            ...entriesFor(),
            { tag: tier.model, role: tier.role, status: tier.status, ms: null,
              detail: tier.detail },
          ],
          { mode: 'fast', totalMs, lastResortUsed: true, degraded: true }
        );
        attachAgentReport(res, report);
        return res;
      } catch (zenErr) {
        failures.push(`${tier.model}: ${(zenErr?.message || String(zenErr)).split('\n')[0].slice(0, 120)}`);
      }
    }
    throw new Error(
      `सभी AI readers fail हो गए — 4 Gemini flash racers + gemini-3.1-pro fallback` +
      `${MUSE_SPARK_IN_OCR_FLOW ? ' + Muse Spark' : ''} + MiMo last-resort।\n\n` +
      failures.map(f => '• ' + f).join('\n') +
      '\n\nकुछ देर बाद दोबारा try करें या Settings में अपनी API keys जाँचें।' +
      '\n⚠ अगर ऊपर सब "timed out" या "network" दिख रहे हैं तो phone का network/WiFi slow या कटा हुआ है — signal ठीक करके दोबारा try करें।'
    );
  }

  if (readers.length === 1) {
    console.warn(
      `[ocr] fast race degraded to single read (${readers[0].tag}) — other reader failed:\n` +
      failures.join('\n')
    );
    const res = readers[0].result;
    const report = buildAgentReport(
      entriesFor({ singleJobIndex: readers[0].jobIndex }),
      { mode: 'fast', totalMs, degraded: true, votedWith: 1 }
    );
    attachAgentReport(res, report);
    return res;
  }

  const voted = voteReadings(readers, existingReadings, context);
  const report = buildAgentReport(
    entriesFor(),
    { mode: 'fast', merged: voted, totalMs, votedWith: readers.length }
  );
  attachAgentReport(voted, report);
  console.log(
    `[ocr] ALL-GEMINI duo vote [${readers.map(r => r.tag).join(', ')}]: ` +
    `${voted.__consensus.agreed} rows verified (both readers agree — ★ T94 duo), ` +
    `${voted.__consensus.conflicted} split — flagged for review`
  );
  console.log(
    `[ocr] agent scorecard — who read perfectly:\n` +
    report.agents.map(a => '• ' + agentReportLine(a)).join('\n')
  );
  if (failures.length > 0) {
    console.warn(`[ocr] fast race readers that failed (vote used the survivors):\n${failures.join('\n')}`);
  }
  return voted;
}

/* ============================================================
   MIMO (OpenCode Zen) provider — single-model reader + chain
   ------------------------------------------------------------
   ocrWithZenModel — ONE model, ONE request. Carries the SEPARATE
                     ZEN prompt since OpenCode Zen has no
                     responseSchema enforcement. opts:
                       timeoutMs       — HTTP cap (default 90s)
                       reasoningEffort — Muse xhigh effort flag
                       prompt          — OVERRIDE the readings prompt
                                         (LogsheetRemarksParser sends
                                         its own remarks prompt here)
                       extract         — OVERRIDE the readings
                                         normaliser (parsed → result|
                                         null); null → invalid-JSON
                     Used by the Tier-3/4 last resorts of BOTH races
                     and by the provider-"mimo" chain below. THROWS
                     on failure — never falls back silently, so the
                     vote tally stays honest.
   buildZenRequestBody — exported request-body builder (contract
                     tests assert the Muse xhigh shape).
   ocrWithMimo     — MIMO_MODELS chain, first success wins
                     (provider "mimo" mode).
   ============================================================ */
export function buildZenRequestBody(model, prompt, base64jpeg, opts = {}) {
  if (/^muse-spark/.test(model)) {
    return {
      model,
      input: [{ role: 'user', content: [
        { type: 'input_text', text: prompt },
        { type: 'input_image', image_url: `data:${detectImageMime(base64jpeg)};base64,${base64jpeg}` },
      ] }],
      max_output_tokens: opts.maxTokens || 8192,
      ...(opts.reasoningEffort ? { reasoning: { effort: opts.reasoningEffort } } : {}),
    };
  }
  return {
    model,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt },
        // ★ TIER34: WebP payloads ride their true mime (RIFF sniff);
        // JPEG base64 keeps image/jpeg — stateless, no contract break.
        { type: 'image_url', image_url: { url: `data:${detectImageMime(base64jpeg)};base64,${base64jpeg}` } },
      ],
    }],
    max_tokens: opts.maxTokens || 8192,
    temperature: 0.05,
    ...(opts.reasoningEffort ? { reasoning_effort: opts.reasoningEffort } : {}),
  };
}

export function zenEndpoint(model) {
  return `${MIMO_BASE}/${/^muse-spark/.test(model) ? 'responses' : 'chat/completions'}`;
}

export function zenResponseText(data, model) {
  if (/^muse-spark/.test(model)) {
    if (data.status === 'incomplete' || data.error) throw new Error(`${model}: incomplete response — ${data.incomplete_details?.reason || data.error?.message || 'unknown'}`);
    const text = data.output_text || (data.output || [])
      .filter(item => item.type === 'message')
      .flatMap(item => item.content || []).filter(item => item.type === 'output_text').map(item => item.text || '').join('');
    if (!text) throw new Error(`${model}: empty response (no output_text)`);
    return text;
  }
  const choice = data?.choices?.[0];
  if (!choice) throw new Error(`${model}: empty response (no choices)`);
  if (choice.finish_reason === 'length') throw new Error(`${model}: output truncated (max_tokens)`);
  if (!choice.message?.content) throw new Error(`${model}: empty response (no content)`);
  return choice.message.content;
}

/** ★ TIER68: honest Hindi diagnosis when the Zen TRANSPORT itself
 * dies. Owner report 27-Sep-2026: the last-resort tiers surfaced a
 * bare "(NullPointerException)" / "Failed to fetch" the operator
 * could not act on. Reality: native NullPointerException on
 * Android = the connection was torn down mid-flight (slow/dropping
 * network); "Failed to fetch" = the WebView fallback hit a wall
 * (CORS or no network). Both mean CHECK SIGNAL / RETRY — not "key
 * गलत है". AbortError (race budget) passes through untouched.
 * Exported for the T68 guard suite. */
export function wrapZenTransportError(model, e) {
  const raw = String(e?.message || e);
  if (e?.name === 'AbortError' || /aborted/i.test(raw)) return e;
  if (/NullPointer/i.test(raw)) {
    return new Error(
      `${model}: network कनेक्शन टूट गया (native NullPointerException) — ` +
      'signal/WiFi जाँचकर दोबारा try करें।'
    );
  }
  if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) {
    return new Error(
      `${model}: network से request पहुँच नहीं पाया — ` +
      'signal/WiFi जाँचकर दोबारा try करें।'
    );
  }
  return e;
}

export async function ocrWithZenModel(base64jpeg, feeders, existingReadings, context, model, opts = {}) {
  const timeoutMs = opts.timeoutMs || 90000;
  const apiKey = getMimoKey();
  if (!apiKey) {
    throw new Error('OpenCode Zen API key नहीं मिली!\n\nSettings → "MiMo (OpenCode Zen) Key" में key डालें।');
  }

  const prompt = opts.prompt || buildMiMoPrompt(feeders, existingReadings, context);
  const url = zenEndpoint(model);
  const headers = {
    'Authorization': `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
  };

  console.log(
    `[ocr] OpenCode Zen single-model read: ${model}` +
    (opts.reasoningEffort ? ` (effort ${opts.reasoningEffort}, ≤${Math.round(timeoutMs / 1000)}s)` : ` (≤${Math.round(timeoutMs / 1000)}s)`)
  );
  let body = JSON.stringify(buildZenRequestBody(model, prompt, base64jpeg, opts));
  // ★ TIER68: same honest transport diagnosis as zenVisionJson —
  // NPE / fetch-death surfaces as a network message, not a bare
  // "Failed to fetch" the operator can't act on.
  let response;
  try {
    response = await zenPostWithKeys(url, headers, body, timeoutMs);
  } catch (transportErr) {
    throw wrapZenTransportError(model, transportErr);
  }

  // reasoning_effort fallback — some gateways 400 on params they don't
  // know. One cheap retry without the flag beats losing the reader.
  if (response.status === 400 && opts.reasoningEffort) {
    console.warn(
      `[ocr] ${model}: HTTP 400 with reasoning_effort=${opts.reasoningEffort} — retrying without it`
    );
    body = JSON.stringify(buildZenRequestBody(model, prompt, base64jpeg, {}));
    try {
      response = await zenPostWithKeys(url, headers, body, timeoutMs);
    } catch (transportErr) {
      throw wrapZenTransportError(model, transportErr);
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    let errObj = {};
    try { errObj = JSON.parse(errText); } catch {}
    const errMsg = errObj?.error?.message || errObj?.message || errText.slice(0, 200);

    if (/free tier can only be used from within OpenCode/i.test(errMsg)) {
      throw new Error(`${model}: OpenCode का free tier केवल उसके official client में उपलब्ध है (403 FreeTierError)। यह गलत key या धीमा नेटवर्क नहीं है।`);
    }
    if (response.status === 410) throw new Error(`${model}: retired (410) — ${errMsg}`);
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        `OpenCode Zen API key गलत है या permission नहीं (HTTP ${response.status})।\n` +
        `Settings → "MiMo (OpenCode Zen) Key" में सही key डालें।\n(${errMsg.slice(0, 150)})`
      );
    }
    if (response.status === 429) {
      throw new Error(`${model}: quota/rate limit (429) — ${errMsg.slice(0, 120)}`);
    }
    if (response.status === 400) {
      if (/No endpoints found that support image input/i.test(errMsg)) {
        throw new Error(`${model}: no vision support`);
      }
      if (/Upstream request failed/i.test(errMsg)) {
        throw new Error(`${model}: upstream rejected`);
      }
      throw new Error(`${model}: bad request (400) — ${errMsg.slice(0, 100)}`);
    }
    if (response.status === 404) {
      throw new Error(`${model}: not found (404)`);
    }
    throw new Error(`${model}: HTTP ${response.status} — ${errMsg.slice(0, 150)}`);
  }

  const data = await response.json();
  const rawText = zenResponseText(data, model);

  const parsed = extractJson(rawText);
  const result = opts.extract ? opts.extract(parsed) : normalizeReadings(parsed);
  if (!result) {
    throw new Error(`${model}: invalid JSON response`);
  }
  // Stamp the winning model — the vote uses it as the reader tag.
  result.__model = model;
  console.log(`[ocr] OpenCode Zen success with model: ${model}`);
  return result;
}

/* ============================================================
   zenVisionJson — GENERIC OpenCode Zen vision→JSON engine
   ------------------------------------------------------------
   ★ TIER47 (21-Sep-2026): the ERP logsheet race sends Muse Spark
   and MiMo through this one parameterised path (the Zen twin of
   geminiVisionJson). Transport = the TIER47 ladder (core
   CapacitorHttp → community plugin → fetch). Live-verified against
   the real gateway 21-Sep-2026: the bundled key is VALID (auths,
   lists all 74 models) but OpenCode now gates every "-free" /
   "-contributor-free" model to its OWN client — third-party API
   keys get 403 {"type":"FreeTierError","message":"OpenCode's free
   tier can only be used from within OpenCode"} (mimo-v2.5-free,
   muse-spark-1.3-contributor-free, big-pickle, nemotron — all of
   them). Muse additionally returns RegionError off India egress.
   The racers keep TRYING every scan (policy may flip back / owner
   may add Zen credits), but the failure is surfaced honestly with
   the actionable reason instead of a bare "network fetch block".
   opts:
     base64jpeg    — image base64 (no data: prefix)
     prompt        — full user-prompt text (required)
     model         — zen model id (required)
     timeoutMs     — per-request cap (default 90s)
     reasoningEffort — optional reasoning_effort (muse 'xhigh')
     maxTokens     — max_tokens (default 16384 — reasoning models
                     burn the budget on thinking before content)
     extract       — (parsed) => result|null validator
     signal        — optional AbortSignal (race budget)
   ============================================================ */
export async function zenVisionJson({
  base64jpeg, prompt, model, timeoutMs = 90000, reasoningEffort = null,
  maxTokens = 16384, extract = normalizeReadings, signal = null,
} = {}) {
  if (!model) throw new Error('zenVisionJson: model is required');
  if (!prompt) throw new Error('zenVisionJson: prompt is required');
  // Zen has NO CORS headers — browser fetch can NEVER reach it. Only
  // the native transport can. On web, fail fast with the honest
  // reason instead of burning a 60-90s timeout on a doomed fetch.
  if (!isNativeAndroid()) {
    throw new Error(
      `${model}: network fetch block — OpenCode Zen सिर्फ़ APK (native HTTP) से चलता है; ` +
      'web/browser fetch पर CORS से बंद है। Android APK में चलाएँ।'
    );
  }
  const apiKey = getMimoKey();
  if (!apiKey) {
    throw new Error('OpenCode Zen API key नहीं मिली!\n\nSettings → "MiMo (OpenCode Zen) Key" में key डालें।');
  }
  if (signal?.aborted) {
    throw Object.assign(new Error('aborted — race budget expired'), { name: 'AbortError' });
  }

  const url = zenEndpoint(model);
  const headers = { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json' };
  const buildBody = (effort) => JSON.stringify(buildZenRequestBody(model, prompt, base64jpeg, {
    ...(effort ? { reasoningEffort: effort } : {}),
    maxTokens,
  }));

  // ★ TIER68: transport death gets the honest Hindi reason (native
  // NullPointerException = connection torn down mid-flight on
  // Android; "Failed to fetch" = the WebView fallback hit CORS).
  // The owner sees "network" and checks signal — not "key गलत".
  let response;
  try {
    response = await zenPostWithKeys(url, headers, buildBody(reasoningEffort), timeoutMs, signal);
  } catch (transportErr) {
    throw wrapZenTransportError(model, transportErr);
  }

  // some gateways 400 on unknown params — one cheap retry without
  // reasoning_effort beats losing the reader entirely.
  if (response.status === 400 && reasoningEffort) {
    console.warn(`[ocr] ${model}: HTTP 400 with reasoning_effort=${reasoningEffort} — retrying without it`);
    try {
      response = await zenPostWithKeys(url, headers, buildBody(null), timeoutMs, signal);
    } catch (transportErr) {
      throw wrapZenTransportError(model, transportErr);
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    let errObj = {};
    try { errObj = JSON.parse(errText); } catch { /* non-JSON body */ }
    const errMsg = String(errObj?.error?.message || errObj?.message || errText).slice(0, 300);

    // ★ honest, actionable mapping of the two CURRENT gateway policies
    if (/free tier can only be used from within OpenCode/i.test(errMsg)) {
      throw new Error(
        `${model}: OpenCode ने free models सिर्फ़ अपने official client तक सीमित कर दिए हैं (403 FreeTierError) — key सही है। ` +
        'Zen पर credits डालें (opencode.ai/zen → billing) या Gemini racers का इस्तेमाल करें।'
      );
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(`${model}: key/permission या region block (HTTP ${response.status}) — ${errMsg.slice(0, 140)}`);
    }
    if (response.status === 429) {
      throw new Error(`${model}: quota/rate limit (429) — ${errMsg.slice(0, 140)}`);
    }
    if (response.status === 410) throw new Error(`${model}: retired (410) — ${errMsg}`);
    if (response.status === 400) {
      if (/No endpoints found that support image input/i.test(errMsg)) throw new Error(`${model}: no vision support`);
      if (/Upstream request failed/i.test(errMsg)) throw new Error(`${model}: upstream rejected`);
      throw new Error(`${model}: bad request (400) — ${errMsg.slice(0, 160)}`);
    }
    if (response.status === 404) throw new Error(`${model}: not found (404)`);
    throw new Error(`${model}: HTTP ${response.status} — ${errMsg.slice(0, 160)}`);
  }

  const data = await response.json();
  const rawText = zenResponseText(data, model);
  const parsed = extractJson(rawText);
  const result = extract(parsed);
  if (!result) {
    // ★ TIER58: same honest-snippet rule as the Gemini engine — the
    // model's own words (first ~80 chars) travel with the error.
    const snippet = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    throw new Error(`${model}: invalid JSON response${snippet ? ` — "…${snippet}…"` : ''}`);
  }
  result.__model = model;
  return result;
}

async function ocrWithMimo(base64jpeg, feeders, existingReadings, context) {
  let lastError = null;

  // Try each vision model in order — first success wins
  for (const model of MIMO_MODELS) {
    try {
      return await ocrWithZenModel(base64jpeg, feeders, existingReadings, context, model);
    } catch (e) {
      if (e.name === 'AbortError') {
        lastError = `${model}: timeout (90s)`;
        continue;
      }
      // Auth errors are fatal — don't try the next model
      if (/API key गलत|permission/i.test(e.message)) throw e;
      if (/Failed to fetch|NetworkError|ERR_NETWORK|Load failed/i.test(e.message)) {
        if (!isNativeAndroid()) {
          throw new Error(
            'OpenCode Zen OCR वेब पर नहीं चलता — CORS block।\n' +
            'Android APK में try करें या Gemini provider चुनें।'
          );
        }
        lastError = `${model}: network error — ${e.message}`;
        continue;
      }
      lastError = e.message;
      console.warn(`[ocr] ${model} failed, trying next ZEN model — ${e.message}`);
    }
  }

  throw new Error(
    'MiMo OCR नहीं हो सका।\n' +
    'वेब पर CORS की वजह से fail हो सकता है — Android APK में try करें।\n' +
    'अगर अभी भी fail हो तो Gemini provider चुनें (Settings → OCR Provider → Gemini)।\n' +
    `(Last error: ${lastError})`
  );
}

/* ============================================================
   Post-OCR sanity check
   ------------------------------------------------------------
   Extended (accuracy pass) with two new zero-API-cost checks:
   • PREV-CHAIN — for rows whose prev the AI actually read from the
     photo (form was blank), compare against yesterday's stored curr.
     Meters count upward, so they must match; a mismatch is almost
     always a digit mis-read.
   • DECIMAL-DROP — the reference prev (form value, OCR prev, or
     yesterday's curr) has decimals but the AI's curr is an integer:
     classic dropped decimal point (871246 instead of 871.246).
     If curr/10^dp lands near the reference, we say so.
   Exported for tests. Returns { warnings, verified }.
   ============================================================ */
export function sanityCheckOcrResult(result, feeders, existingReadings, context) {
  if (!result || typeof result !== 'object') return { warnings: [], verified: [] };
  const feederById = Object.fromEntries(feeders.map(f => [f.id, f]));
  const warnings = [];
  const verified = [];
  const prevDay = context?.prevDayReadings || {};

  for (const [key, val] of Object.entries(result)) {
    if (key.startsWith('__')) continue;
    if (!val || typeof val !== 'object') continue;
    const { prev, curr } = val;
    if (prev === '' || prev === null || prev === undefined) continue;
    if (curr === '' || curr === null || curr === undefined) continue;
    if (typeof prev !== 'number' || typeof curr !== 'number') continue;
    if (!Number.isFinite(prev) || !Number.isFinite(curr)) continue;

    const [feederId, dir] = key.split('::');
    const feeder = feederById[feederId];
    if (!feeder) continue;
    const line = feeder.lines.find(l => l.dir === dir);
    if (!line) continue;
    const mf = typeof line.mf === 'number' ? line.mf : 1;

    if (prev === 0 && curr === 0) continue;
    if (line.dir === 'reference') continue;

    const rawDelta = curr - prev;
    const meterDelta = rawDelta * mf;

    if (meterDelta < -1 && prev > 0) {
      const pct = (meterDelta / (prev * mf)) * 100;
      if (pct < -10) {
        warnings.push(`${key}: meter went BACKWARD by ${pct.toFixed(1)}% (prev=${prev}, curr=${curr}, MF=${mf}). Possible OCR swap or mis-read.`);
      } else {
        warnings.push(`${key}: meter went BACKWARD by ${meterDelta.toFixed(2)} units (prev=${prev}, curr=${curr}, MF=${mf}). Possible OCR swap or mis-read.`);
      }
    }
    if (prev > 0 && meterDelta > 0) {
      // ★ TIER34 — ADAPTIVE BASELINE first: per-feeder rolling
      // median ± 4×MAD from the last 7 stored days (context.
      // adaptiveBaselines, built by buildAdaptiveBaselines). Catches
      // the 2000→2900 class of 2↔9 mis-reads the blunt ratio>5
      // check can never see. Falls back to the ratio check when no
      // baseline exists (first week / sparse data).
      const base = context?.adaptiveBaselines?.[key];
      let flagged = false;
      let why = '';
      if (base && Number.isFinite(base.median) && base.median > 0 && Number.isFinite(base.mad)) {
        const band = Math.max(4 * base.mad, base.median * 0.5); // floor: 50% of median
        if (meterDelta > base.median + band) {
          flagged = true;
          why = `today ${meterDelta.toFixed(1)} units vs 7-day median ${base.median.toFixed(1)} (±${(4 * base.mad).toFixed(1)})`;
        }
      } else {
        const ratio = (curr * mf) / (prev * mf);
        if (ratio > 5 && curr > 100) {
          flagged = true;
          why = `jumped ${ratio.toFixed(1)}x`;
        }
      }
      if (flagged) {
        warnings.push(`${key}: ${why} (prev=${prev}, curr=${curr}, MF=${mf}). Possible digit mis-read.`);
      }
    }
  }

  // ── PREV-CHAIN + DECIMAL-DROP (accuracy pass) ─────────
  for (const [key, val] of Object.entries(result)) {
    if (key.startsWith('__')) continue;
    if (!val || typeof val !== 'object') continue;

    const ex = existingReadings?.[key];
    const prevInForm = ex && ex.prev !== '' && ex.prev !== null && ex.prev !== undefined;
    const yd = prevDay[key];
    const ydCurr = yd && yd.curr !== '' && yd.curr !== null && yd.curr !== undefined
      ? Number(yd.curr) : null;

    // 1) PREV-CHAIN: the AI read a prev where the form was blank — it
    //    must equal yesterday's stored curr (meters count upward).
    if (!prevInForm && typeof val.prev === 'number' && ydCurr !== null && Number.isFinite(ydCurr)) {
      if (val.prev === ydCurr) {
        verified.push(key);
      } else {
        warnings.push(
          `${key}: OCR prev=${val.prev} ≠ yesterday's curr=${ydCurr} — possible digit mis-read (meter readings carry over). Check this row.`
        );
      }
    }

    // 2) DECIMAL-DROP: reference prev has decimals, AI's curr doesn't.
    const refPrev = prevInForm ? Number(ex.prev)
      : (typeof val.prev === 'number' ? val.prev : ydCurr);
    if (refPrev !== null && refPrev !== undefined && Number.isFinite(refPrev)) {
      const refStr = String(refPrev);
      const dot = refStr.indexOf('.');
      const dp = dot === -1 ? 0 : refStr.length - dot - 1;
      if (dp > 0 && typeof val.curr === 'number' && Number.isInteger(val.curr)) {
        const scaled = val.curr / Math.pow(10, dp);
        const plausible = refPrev > 0 && scaled > refPrev * 0.5 && scaled < refPrev * 3;
        warnings.push(
          `${key}: curr=${val.curr} has NO decimal but prev=${refPrev} has ${dp} — decimal point likely dropped` +
          (plausible ? ` (probably ${scaled.toFixed(dp)})` : '') + '. Verify.'
        );
      }
    }
  }

  // Bansgaon cross-feeder swap detection
  // ★ FIX L3 (05-Sep-2026 audit): the old detector watched the REMOVED
  // f_33_bansgaon1 row (struck off the register config on 31-Aug-2026),
  // so both checks silently ran on undefined — zero protection ever
  // since. Re-targeted to the LIVE
  // pair f_33_bansgaon_tehsil ↔ f_33_bansgaon_gramin (both MF=2):
  //   Signal 1 — cross-match: each row's prev better matches the OTHER
  //   feeder's yesterday-curr than its own (rows swapped on the sheet).
  //   Signal 2 — mirrored deltas: one row jumps while the other runs
  //   backwards (classic swapped handwriting).
  try {
    const tKey = 'f_33_bansgaon_tehsil::export';
    const gKey = 'f_33_bansgaon_gramin::export';
    const t = result[tKey];
    const g = result[gKey];
    const ydT = Number(prevDay[tKey]?.curr);
    const ydG = Number(prevDay[gKey]?.curr);
    const hasT = t && typeof t.prev === 'number' && typeof t.curr === 'number';
    const hasG = g && typeof g.prev === 'number' && typeof g.curr === 'number';

    if (hasT && hasG && Number.isFinite(ydT) && Number.isFinite(ydG)) {
      const direct = Math.abs(t.prev - ydT) + Math.abs(g.prev - ydG);
      const crossed = Math.abs(t.prev - ydG) + Math.abs(g.prev - ydT);
      if (crossed < direct * 0.5 && crossed <= 100) {
        warnings.push(
          `BANSGAON SWAP SUSPECT: ${tKey} prev=${t.prev} ≈ yesterday's gramin curr=${ydG} and ${gKey} prev=${g.prev} ≈ yesterday's tehsil curr=${ydT} — rows likely swapped. Verify manually.`
        );
      }
    }
    if (hasT && hasG) {
      const dT = t.curr - t.prev;
      const dG = g.curr - g.prev;
      if (((dT > 0 && dG <= 0) || (dG > 0 && dT <= 0)) && Math.max(dT, dG) >= 100) {
        warnings.push(
          `BANSGAON SWAP SUSPECT: tehsil raw delta=${dT >= 0 ? '+' : ''}${dT} but gramin raw delta=${dG >= 0 ? '+' : ''}${dG}. Verify manually.`
        );
      }
    }
  } catch (e) {
    console.warn('[ocr] Bansgaon cross-check failed (non-fatal):', e);
  }

  if (warnings.length > 0) {
    console.warn(
      `%c[ocr] ${warnings.length} suspicious reading(s) — review before applying:`,
      'color: #b45309; font-weight: bold'
    );
    warnings.forEach(w => console.warn('  ' + w));
  }
  return { warnings, verified };
}

/* ============================================================
   Main entry — provider selection (+ consensus voting)
   ------------------------------------------------------------
   Provider routing (owner spec 05-Sep-2026; ★ T99 11-Oct single):
     "auto"    → FAST RACE: ★ T99 SINGLE-ANCHOR — 1 Gemini reader
                 (3.8-flash, full chain, 25s)। Settings में racer
                 #2 मिले (duo restore) तो 2 readers + vote। सब fail
                 → Tier-2 3.8-flash retry (15s, 8192-token budget)
                 → Tier-3 Muse Spark 1.3 (Google APIs dead) →
                 Tier-4 MiMo 2.5 absolute emergency.
     "gemini"  → single full-chain read (T99 — forced 2nd model
                 retire: 3.1-pro 404)
     "mimo"    → ZEN chain (MiMo → Muse Spark), first success wins

   4th arg `context` = { prevDayReadings } (optional) — yesterday's
   stored readings; feeds ≈ magnitude hints into BOTH prompts, the
   vote tiebreaks, and the prev-chain / decimal-drop sanity checks.
   ============================================================ */
export async function ocrLogSheet(base64jpeg, feeders, existingReadings, context) {
  const selected=getOcrProvider();
  assertOcrScanProvider(selected);
  try {
  const started=Date.now();
  const {cloudVision}=await import('./cloudVision.js');
  const result=await cloudVision(base64jpeg,{provider:selected,prompt:compactDailyPrompt(feeders,existingReadings,context),schema:buildResponseSchema(feeders),extract:normalizeReadings,timeoutMs:90000,maxTokens:4096});
  const meterFields=Object.entries(result).filter(([key])=>!key.startsWith('__')).flatMap(([key,row])=>['prev','curr'].filter(field=>row?.[field]!==null&&row?.[field]!==undefined).map(field=>({key,field,value:String(row[field])})));
  for(const checked of checkDailyMeterContext(meterFields,context?.meterContext))if(checked.value===''){
    result.__warnings=[...(result.__warnings||[]),`${checked.key}: ${checked.reason} (OCR ${checked.suggested})`];
    result[checked.key][checked.field]=null;
  }
  attachAgentReport(result,buildAgentReport([{tag:result.__model||'gemini-3.8-flash',role:'reader',status:'ok',result}],{mode:'single',votedWith:1,totalMs:Date.now()-started}));

  // Non-blocking sanity check (prev-chain + decimal-drop + legacy
  // backward/jump/Bansgaon checks). MERGE into any consensus
  // warnings already attached — previously this REPLACED them.
  try {
    const sc = sanityCheckOcrResult(result, feeders, existingReadings, context);
    if (sc) {
      if (sc.warnings && sc.warnings.length > 0) {
        result.__warnings = [...(result.__warnings || []), ...sc.warnings];
      }
      if (sc.verified && sc.verified.length > 0) {
        result.__verified = [...new Set([...(result.__verified || []), ...sc.verified])];
      }
    }
  } catch (e) {
    console.warn('[ocr] Sanity check failed (non-fatal):', e);
  }

  return result;
  } catch(error) {
    throw error;
  }
}

/* ============================================================
   TLS pre-warm (TIER34 speed round)
   ------------------------------------------------------------
   Rural first-hop latency to googleapis is 0.5-2s (DNS + TCP +
   TLS). Fire a tiny no-cors request the moment the OCR camera
   button is pressed — by the time the photo is taken, cropped and
   resized, the connection is warm and the first racer's upload
   starts immediately. One-shot per session; never blocks, never
   throws, consumes zero generate quota (origin root, not an API
   route).
   ============================================================ */
let __geminiPrewarmed = false;
export function warmupGeminiConnection() {
  if (__geminiPrewarmed) return;
  __geminiPrewarmed = true;
  try {
    const origin = GEMINI_BASE.replace(/\/v1beta\/models$/, '');
    fetch(origin, { method: 'HEAD', mode: 'no-cors' }).catch(() => {});
  } catch { /* never block the camera */ }
}

/* ============================================================
   PHOTO QUALITY GATE (TIER34 — capture-side accuracy guard)
   ------------------------------------------------------------
   A blurry / glare-blown / dark photo makes both racers mis-read
   the SAME way — the vote then confirms the error (correlated
   failure), which is the worst accuracy mode. This gate analyses
   the photo ON-DEVICE (<300ms at 512px, zero API cost) BEFORE the
   crop modal and surfaces a Hindi warning when quality is bad.
   NON-BLOCKING by design: the crop modal stays open — the operator
   can retake, crop tighter, or continue anyway (their call —
   review-first philosophy, we warn we don't forbid).
   Checks (conservative thresholds to avoid false alarms):
     • BLUR  — Laplacian variance < 60 → edges too soft to read
     • GLARE — ≥45% of the frame at luminance ≥253 → blown blobs
     • DARK  — mean luminance < 70 → shot needs light
   Exported for contract tests.
   ============================================================ */
export const PHOTO_QUALITY_THRESHOLDS = {
  blurLaplacianVar: 60,   // below → blurry
  glareFraction: 0.45,    // above → specular blowout
  darkMeanLum: 70,        // below → too dark
  analyzePx: 512,         // downscale for speed
};

/** Laplacian variance of a grayscale downscale (sharpness proxy). */
function laplacianVariance(lum, w, h) {
  if (w < 3 || h < 3) return 0;
  let sum = 0, sumSq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      // 3×3 Laplacian kernel (4-neighbour)
      const lap = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w];
      sum += lap; sumSq += lap * lap; n++;
    }
  }
  if (n === 0) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

/**
 * Assess one photo's OCR-readiness. PURE-ISH (canvas + decode
 * only) — returns { issues: string[], blurry, glare, dark,
 * laplacianVar, glareFrac, meanLum }. Never throws.
 * @param {string} dataUri photo (data URI)
 */
export async function assessPhotoQuality(dataUri) {
  const out = { issues: [], blurry: false, glare: false, dark: false, laplacianVar: null, glareFrac: null, meanLum: null };
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = () => rej(new Error('decode failed'));
      i.src = dataUri;
    });
    const T = PHOTO_QUALITY_THRESHOLDS;
    const scale = Math.min(1, T.analyzePx / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const w = Math.max(3, Math.round((img.naturalWidth || 3) * scale));
    const h = Math.max(3, Math.round((img.naturalHeight || 3) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const lum = new Float32Array(w * h);
    let sum = 0, blown = 0;
    for (let p = 0, i = 0; p < lum.length; p++, i += 4) {
      const l = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      lum[p] = l; sum += l;
      if (l >= 253) blown++;
    }
    const meanLum = sum / lum.length;
    const glareFrac = blown / lum.length;
    const lapVar = laplacianVariance(lum, w, h);
    out.laplacianVar = Math.round(lapVar);
    out.glareFrac = Number(glareFrac.toFixed(3));
    out.meanLum = Math.round(meanLum);
    if (lapVar < T.blurLaplacianVar) { out.blurry = true; out.issues.push('blur'); }
    if (glareFrac > T.glareFraction) { out.glare = true; out.issues.push('glare'); }
    if (meanLum < T.darkMeanLum) { out.dark = true; out.issues.push('dark'); }
  } catch (e) {
    console.warn('[ocr] photo quality assessment failed (non-fatal):', e);
  }
  return out;
}

/* ============================================================
   ADAPTIVE BASELINES (TIER34 — sanity-layer accuracy pass)
   ------------------------------------------------------------
   The legacy jump-detector flags curr/prev ratio > 5 — a 2→9
   digit mis-read (2000 → 2900) sails through. Per-feeder rolling
   statistics from the LAST 7 STORED DAYS catch it: each row's
   daily meter-units delta is very stable for a fixed feeder, so
   |delta − median| > 4×MAD is a strong mis-read signal.
   PURE + SYNC (contract-preserving): the caller loads the last 7
   day-records and passes { adaptiveBaselines } inside context;
   sanityCheckOcrResult keeps its signature and falls back to the
   ratio check when no baseline exists (first week / sparse data).
   ============================================================ */
/**
 * Build per-row baselines from stored day records.
 * @param {Array<Object>} dayRecords stored records with rows
 *   {rows: {key: {prev, curr}}} — most recent LAST (any length ≥2)
 * @param {Array<Object>} feeders feeder config (for MF lookup)
 * @returns {{key: {median: number, mad: number, n: number}}}
 */
export function buildAdaptiveBaselines(dayRecords, feeders) {
  const mfByKey = {};
  for (const f of feeders || []) {
    for (const l of f?.lines || []) mfByKey[`${f.id}::${l.dir}`] = typeof l.mf === 'number' ? l.mf : 1;
  }
  const deltas = {};
  for (const rec of dayRecords || []) {
    const rows = rec?.rows;
    if (!rows || typeof rows !== 'object') continue;
    for (const [key, val] of Object.entries(rows)) {
      if (key.startsWith('__')) continue;
      const prev = Number(val?.prev), curr = Number(val?.curr);
      if (!Number.isFinite(prev) || !Number.isFinite(curr)) continue;
      const d = (curr - prev) * (mfByKey[key] ?? 1);
      if (!Number.isFinite(d) || d <= 0) continue; // backward/zero days carry no signal
      (deltas[key] = deltas[key] || []).push(d);
    }
  }
  const median = (arr) => {
    const s = [...arr].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const out = {};
  for (const [key, arr] of Object.entries(deltas)) {
    if (arr.length < 2) continue; // need ≥2 days for a spread
    const med = median(arr);
    const mad = median(arr.map((v) => Math.abs(v - med)));
    if (med > 0) out[key] = { median: Number(med.toFixed(4)), mad: Number(mad.toFixed(4)), n: arr.length };
  }
  return out;
}


export async function verifyGeminiKey(apiKey) {
  if (!apiKey) return { ok: false, message: 'Key खाली है।' };
  const isAqKey = apiKey.startsWith('AQ.');
  const verifyModel = 'gemini-3.8-flash';
  const url = isAqKey
    ? `${GEMINI_BASE}/${verifyModel}:generateContent`
    : `${GEMINI_BASE}/${verifyModel}:generateContent?key=${apiKey}`;
  try {
    const response = await httpPost(
      url,
      { 'Content-Type': 'application/json', ...(isAqKey ? { 'x-goog-api-key': apiKey } : {}) },
      JSON.stringify({
        contents: [{ parts: [{ text: 'Reply with the single word: OK' }] }],
        generationConfig: { maxOutputTokens: 10 },
      }),
      30000
    );
    if (response.ok) return { ok: true, message: '✅ Key valid' };
    if (response.status === 429) return { ok: false, message: '⚠ Google ने key पहचानी, लेकिन quota ख़त्म (429) — इस समय OCR नहीं चलेगा।' };
    if (response.status === 400 || response.status === 401 || response.status === 403) {
      const errText = await response.text().catch(() => '');
      // ★ A3 FIX (05-Sep-2026 full-audit): geo-gate ≠ गलत key। Non-India
      // egress / VPN से valid key भी "location is not supported" भेज सकती
      // है — auth पहले ही PASS हो चुका था (geminiVisionJson इसी को
      // skip-मात्र मानता है)। पहले यहाँ "Key गलत है" कह देता था → operator
      // अपनी सही key को बदल देता था। India device पर कोई फर्क नहीं पड़ता।
      if (/location is not supported/i.test(errText)) {
        return {
          ok: true,
          message: '✅ Key valid — पर इस network location (VPN / non-India) से Gemini block है; India network पर चलेगी',
        };
      }
      let reason = errText;
      try { reason = JSON.parse(errText).error?.message || errText; } catch { /* plain response */ }
      return { ok: false, message: `❌ Google HTTP ${response.status}: ${String(reason).slice(0, 240)}` };
    }
    return { ok: false, message: `HTTP ${response.status}` };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

export async function verifyMimoKey(apiKey) {
  if (!apiKey) return { ok: false, message: 'Key खाली है।' };
  try {
    const response = await httpGet(
      `${MIMO_BASE}/models`,
      { 'Authorization': `Bearer ${apiKey}` },
      30000
    );
    if (response.ok) {
      const statuses = await Promise.all([
        { model: MIMO_LAST_RESORT, data: { model: MIMO_LAST_RESORT, messages: [{ role: 'user', content: 'Reply OK' }], max_tokens: 32 } },
        { model: MUSE_SPARK_MODEL, data: { model: MUSE_SPARK_MODEL, input: 'Reply OK', reasoning: { effort: 'xhigh' }, max_output_tokens: 32 } },
      ].map(async ({ model, data }) => {
        try {
          const result = await httpPost(zenEndpoint(model), { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' }, data, 15000);
          const raw = await result.text(); let reason = '';
          try { reason = JSON.parse(raw).error?.message || ''; } catch { /* plain response */ }
          return { ok: result.ok, message: `${model}: HTTP ${result.status}${reason ? ' — ' + reason.slice(0, 180) : ''}` };
        } catch (e) { return { ok: false, message: `${model}: ${e.message}` }; }
      }));
      return { ok: statuses.every(s => s.ok), message: 'Key authentication सफल। मॉडल उपलब्धता:\n' + statuses.map(s => s.message).join('\n') };
    }
    if (response.status === 401 || response.status === 403) return { ok: false, message: '❌ Key गलत है' };
    return { ok: false, message: `HTTP ${response.status}` };
  } catch (e) {
    if (/Failed to fetch|NetworkError/i.test(e.message) && !isNativeAndroid()) {
      return { ok: false, message: '❌ Web पर CORS block — Android app में verify करें' };
    }
    return { ok: false, message: e.message };
  }
}

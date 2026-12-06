/* ============================================================
   AI racer model settings — TIER35 (07-Sep-2026)
   ------------------------------------------------------------
   OWNER REQUEST (07-Sep-2026): "AI एजेंट की सेटिंग लगता है गड़बड़
   हो गई है" + "AI order बदलने का विकल्प + हर model का नाम एडिट
   करने का विकल्प चाहिए — अगर Google किसी model का नाम बदल दे तो
   user बिना कोड बदले उसे ठीक कर सके।"

   This module owns the OPERATOR-EDITABLE view of the race plan:
     • 2 racer slots (★ T94: जैमिनी के बस दो एजेंट — order matters,
       slot 1 = anchor with the full fallback chain under it, 25s;
       slot 2 = pro racer 35s)
     • Tier-2 pro fallback model names (tried in order)
     • Tier-3 Muse Spark (OpenCode Zen) last-resort model name
     • Tier-4 MiMo (OpenCode Zen) emergency model name

   Stored in localStorage key 'ai_racer_models' as JSON:
     { racers: [m1, m2],
       proFallback: [p1, p2?],
       museSpark: 'muse-…',
       mimo: 'mimo-…' }

   CONTRACTS (pinned by scripts/test_tier35_bridge_settings.mjs):
     • DEFAULT config is EXACTLY ocr.js's current constants —
       fresh installs and existing devices see zero change.
     • Corrupt / partial / duplicate / empty saves NEVER reach
       the race — validation falls back to the matching default
       field-by-field.
     • ★ T99: 1-2 unique non-empty racer names valid (default 1 —
       single-anchor); ≥1 unique non-empty pro fallback; non-empty
       muse + mimo when given.
   ============================================================ */

/* Default names — MIRRORED from ocr.js's race constants. ocr.js
   imports THIS module (one direction, no cycle); the audit suite
   (test_tier35_bridge_settings.mjs) pins the equality of these
   defaults with ocr.js's GEMINI_MODELS[0] / GEMINI_FAST_* /
   GEMINI_PRO_FALLBACK / MUSE_SPARK_MODEL / MIMO_LAST_RESORT so a
   rename on either side fails the build, never the race. */
/* Default names — MIRRORED from ocr.js's race constants. ocr.js
   imports THIS module (one direction, no cycle); the audit suite
   (test_tier35_bridge_settings.mjs) pins the equality of these
   defaults with ocr.js's GEMINI_MODELS[0] / GEMINI_PRO_FALLBACK /
   MUSE_SPARK_MODEL / MIMO_LAST_RESORT so a rename on either side
   fails the build, never the race.
   ★ T99 (11-Oct-2026): DEFAULT = SINGLE-ANCHOR (1 racer —
   gemini-3.8-flash)। 3.1-pro HTTP 404 मर चुका है (PC live-test) —
   DEFAULTS में उसका नाम रखना हर fresh install पर मरा racer
   फिराना होता। Racer #2 का slot Settings से ADD होता है (1-2
   valid) — दोबारा कोई ज़िंदा model आए (जैसे gemini-4.x) तो
   वहीं से restore, code-change नहीं। */
const DEFAULTS = Object.freeze({
  racers: Object.freeze([
    'gemini-3.8-flash',       // ★ T99 SINGLE-ANCHOR — इकलौता racer
  ]),
  proFallback: Object.freeze(['gemini-3.8-flash']),
  museSpark: 'muse-spark-1.3-contributor-free',
  mimo: 'mimo-v2.5-free',
});

export const AI_MODEL_SETTINGS_KEY = 'ai_racer_models';

/* ★ T104 (13-Oct-2026): मरे हुए models — T93 (Google का मेल: 3.7 बंद,
   traffic 3.8 पर redirect), T94 (3.6 "Leaving Soon"), T99 (3.1-pro
   HTTP 404 live-test) में प्रमाणित। Owner के Settings में इनका नाम
   पड़ा रह जाए (13-Oct की फटी scan में anchor gemini-3.7-flash था
   — निदान-रिपोर्ट से सबूत) तो हर scan की पहली कोशिश मरे model पर
   जाती थी। अब getAiRacerConfig पढ़ते ही auto-retire → default
   anchor (3.8-flash) + persist + एक warn। नया ज़िंदा model (3.9/4.x)
   owner ख़ुद डाले तो यह सूची उसे कभी नहीं छूती। */
export const DEAD_GEMINI_MODELS = Object.freeze([
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.1-pro',
  'gemini-3.0-pro',
  'gemini-2.9-pro',
]);

/** ★ T104: एक नाम मरा है या नहीं (tests + Settings hint)। */
export function isDeadGeminiModel(name) {
  return DEAD_GEMINI_MODELS.includes(String(name || '').trim().toLowerCase());
}

/* ★ T104: मरे नाम → default; racers में duplicate बने तो dedupe।
   बदलाव हो तो persist + true return (caller सूचित करे)। कभी throw
   नहीं होता, localStorage न हो तो सिर्फ़ in-memory retire। */
function retireDeadRacerNames(cfg) {
  try {
    if (!cfg || typeof cfg !== 'object' || !Array.isArray(cfg.racers)) return cfg;
    const def = getDefaultAiRacerConfig();
    const aliveRacers = cfg.racers.map((m) => (isDeadGeminiModel(m) ? def.racers[0] : m));
    const proFallback = Array.isArray(cfg.proFallback) ? cfg.proFallback : [];
    const alivePro = proFallback.map((m) => (isDeadGeminiModel(m) ? def.proFallback[0] : m));
    const changed = JSON.stringify(aliveRacers) !== JSON.stringify(cfg.racers)
      || JSON.stringify(alivePro) !== JSON.stringify(proFallback);
    if (!changed) return cfg;
    const next = {
      ...cfg,
      racers: [...new Set(aliveRacers)], /* ['3.7','3.8'] → ['3.8'] */
      proFallback: [...new Set(alivePro)],
    };
    const v = validateAiRacerConfig(next);
    const finalCfg = v.ok ? v.config : def;
    let persisted = false;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AI_MODEL_SETTINGS_KEY, JSON.stringify(finalCfg));
        persisted = true;
      }
    } catch { /* private-mode — in-memory retire ही काफ़ी */ }
    console.warn(
      `[aiModelSettings] ★ T104 मरा model auto-retire: ` +
      `${cfg.racers.join(', ')} → ${finalCfg.racers.join(', ')}` +
      (persisted ? ' (सेव — Settings अब सही नाम दिखाएगा)' : ' (सेव नहीं हुआ — इस session के लिए)')
    );
    return finalCfg;
  } catch {
    return cfg;
  }
}

export function getDefaultAiRacerConfig() {
  // Deep-enough copy (arrays cloned, strings immutable).
  return {
    racers: [...DEFAULTS.racers],
    proFallback: [...DEFAULTS.proFallback],
    museSpark: DEFAULTS.museSpark,
    mimo: DEFAULTS.mimo,
  };
}

const cleanName = (s) => String(s ?? '').trim().replace(/\s+/g, '-').toLowerCase();

/** Validate a candidate config (already object-shaped).
 * Returns { ok: true, config } or { ok: false, error } — never throws. */
export function validateAiRacerConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'config object नहीं मिला' };
  }
  const def = getDefaultAiRacerConfig();
  const racers = Array.isArray(raw.racers) ? raw.racers.map(cleanName) : [];
  /* ★ T99: 1 racer (single-anchor) या 2 (duo restore) — दोनों valid। */
  if (racers.length < 1 || racers.length > 2 || racers.some((m) => !m)) {
    return { ok: false, error: 'कम-से-कम 1 racer का नाम ज़रूरी है (अधिकतम 2)' };
  }
  if (new Set(racers).size !== racers.length) {
    return { ok: false, error: 'रacer नाम duplicate हैं — हर racer का नाम अलग होना चाहिए' };
  }
  const pro = (Array.isArray(raw.proFallback) ? raw.proFallback : []).map(cleanName).filter(Boolean);
  if (pro.length < 1) {
    return { ok: false, error: 'Tier-2 pro fallback का नाम ज़रूरी है' };
  }
  if (new Set(pro).size !== pro.length) {
    return { ok: false, error: 'pro fallback नाम duplicate हैं' };
  }
  const museSpark = cleanName(raw.museSpark);
  if (!museSpark) {
    return { ok: false, error: 'Tier-3 Muse Spark का नाम ज़रूरी है' };
  }
  const mimo = cleanName(raw.mimo);
  if (!mimo) {
    return { ok: false, error: 'Tier-4 MiMo का नाम ज़रूरी है' };
  }
  // Cross-tier duplicates are pointless (same model twice in the
  // ladder) but not dangerous — allow, the vote drops duplicates.
  return {
    ok: true,
    config: {
      racers,
      proFallback: pro.slice(0, 2),
      museSpark,
      mimo,
    },
  };
}

/** Read + validate + field-wise fallback to defaults. Never throws. */
export function getAiRacerConfig() {
  const def = getDefaultAiRacerConfig();
  if (typeof localStorage === 'undefined') return { ...def };
  let raw = null;
  try {
    raw = JSON.parse(localStorage.getItem(AI_MODEL_SETTINGS_KEY) || 'null');
  } catch { /* corrupt JSON → defaults */ }
  if (!raw) return { ...def };
  const v = validateAiRacerConfig(raw);
  /* ★ T104: valid config में भी मरे नाम छुपे हो सकते हैं (13-Oct की
     फटी scan का anchor gemini-3.7-flash था) — पढ़ते ही retire। */
  if (v.ok) return retireDeadRacerNames(v.config);
  console.warn('[aiModelSettings] गड़बड़ saved config — default field-wise इस्तेमाल होगा:', v.error);
  // Field-wise rescue: keep every VALID piece, default the rest.
  /* ★ T99: rescue अब 1-2 racers स्वीकारता है — saved single-anchor
     कभी "length!==2" पर मिटने न पाए। */
  const rescued = {
    racers: (Array.isArray(raw.racers) && raw.racers.length >= 1 && raw.racers.length <= 2
      ? raw.racers.map((m, i) => cleanName(m) || (def.racers[i] || def.racers[0]))
      : def.racers.slice()),
    proFallback: (Array.isArray(raw.proFallback) && raw.proFallback.some((m) => cleanName(m))
      ? raw.proFallback.map(cleanName).filter(Boolean).slice(0, 2)
      : def.proFallback.slice()),
    museSpark: cleanName(raw.museSpark) || def.museSpark,
    mimo: cleanName(raw.mimo) || def.mimo,
  };
  if (new Set(rescued.racers).size !== rescued.racers.length) rescued.racers = def.racers.slice();
  /* ★ T104: rescue-रास्ते में भी मरे नाम नहीं बचने चाहिए। */
  return retireDeadRacerNames(rescued);
}

/** Persist a validated config. Returns { ok, error? } — never throws. */
export function saveAiRacerConfig(config) {
  const v = validateAiRacerConfig(config);
  if (!v.ok) return v;
  if (typeof localStorage === 'undefined') return { ok: false, error: 'localStorage नहीं मिला' };
  try {
    localStorage.setItem(AI_MODEL_SETTINGS_KEY, JSON.stringify(v.config));
    return { ok: true };
  } catch (e) {
    return { ok: false, error: 'सेव नहीं हुआ: ' + (e?.message || e) };
  }
}

export function resetAiRacerConfig() {
  if (typeof localStorage === 'undefined') return;
  try { localStorage.removeItem(AI_MODEL_SETTINGS_KEY); } catch { /* ignore */ }
}

/* ============================================================
   Native HTTP Bridge health — TIER35 (07-Sep-2026)
   ------------------------------------------------------------
   OWNER DEVICE REPORT: OCR camera spun 3-4 minutes without any
   extraction; every AI agent failed; AppSavy login showed
   "Failed to fetch". Screenshot root-cause: the installed APK was
   built WITHOUT the @capacitor-community/http native plugin —
   every Http.post() call then either throws (plugin not
   implemented / NullPointerException) or, worse, HANGS as a
   forever-pending promise. httpPost()'s catch-fallback only helps
   when the plugin call REJECTS; a hanging call drags every racer
   through its full timeout and the whole fallback ladder burns
   25s + 2×15s + 25s + 90s ≈ 3-4 minutes before the user sees an
   error. That is exactly the reported symptom.

   This module gives httpPost/httpGet (ocr.js) and the Settings
   bridge-test card a shared, session-scoped verdict machine:

   • pluginBroken()      — true once the native plugin has failed
                           (throw OR hang past the sanity budget);
                           callers then skip the native path
                           instantly and go straight to fetch().
   • markNativeHttpBroken(reason) — record the verdict + one
                           console warning (Hindi, actionable).
   • resetNativeHttpBridge()      — fresh install / re-test hook.
   • probeNativeHttpBridge()      — LIVE test for the Settings card:
                           (a) is the plugin importable+callable at
                           all, (b) does a real endpoint answer
                           through it. Never throws; returns a
                           plain report object.

   Pure state (no React, no localStorage) — unit-test friendly.
   ============================================================ */

// Session-scoped verdict. NOT persisted: a fresh app start deserves
// a fresh probe (the user may have installed a fixed APK).
const bridgeState = {
  broken: false,
  reason: null,
  checkedAt: 0,   // ms timestamp of last probe (0 = never probed)
};

/** How long a native plugin call may take before we declare the
 * bridge dead. Generous for a slow first call (class loading),
 * but 1000× faster than burning a full racer timeout on a hang. */
export const NATIVE_BRIDGE_SANITY_MS = 10000;

export function isNativeHttpBroken() {
  return bridgeState.broken;
}

export function getNativeHttpBridgeState() {
  return { ...bridgeState };
}

export function resetNativeHttpBridge() {
  bridgeState.broken = false;
  bridgeState.reason = null;
  bridgeState.checkedAt = 0;
}

let warnedOnce = false;
export function markNativeHttpBroken(reason) {
  bridgeState.broken = true;
  bridgeState.reason = reason ? String(reason).slice(0, 200) : 'unknown';
  bridgeState.checkedAt = Date.now();
  if (!warnedOnce) {
    warnedOnce = true;
    console.warn(
      '[httpBridge] Native HTTP plugin टूटा/गायब है (' + bridgeState.reason + ') — ' +
      'अब सारे AI/AppSavy requests सीधे web fetch से जाएँगे।\n' +
      'FIX: यह APK पुराने/टूटे build से बना है — Settings → "Native HTTP Bridge" ' +
      'में 🧪 Bridge Test चलाएँ, और नया APK लें (README: install से पहले Backup & Restore ' +
      'से JSON export कर लें)।'
    );
  }
}

/** Are we inside a native Android WebView at all? (Shared with
 * ocr.js's own isNativeAndroid — kept here so the probe and the
 * transport share one definition of "native".) */
export function isNativeAndroidEnv() {
  return typeof window !== 'undefined' &&
    !!window.Capacitor &&
    !!window.Capacitor.isNativePlatform?.();
}

/** Race a native plugin promise against the sanity budget —
 * returns { hung: true } when the call never settled in time.
 * Never throws. Exported for tests. */
export async function raceWithSanity(promise, budgetMs = NATIVE_BRIDGE_SANITY_MS) {
  let timer = null;
  try {
    const settled = await Promise.race([
      Promise.resolve(promise).then(
        () => ({ hung: false }),
        (error) => ({ hung: false, error })
      ),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve({ hung: true }), budgetMs);
      }),
    ]);
    return settled;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * ★ TIER35 transport wrapper for every `Http.request/post/get`
 * call site outside ocr.js (appsavyOtpLogin / appsavyPush /
 * appsavyNativeLogin). Same semantics as ocr.js's inline race:
 * resolves with the plugin's value, or THROWS an Error with
 * .hung = true once the sanity budget expires (marking the bridge
 * broken so every later call skips the native path instantly).
 * A plugin that REJECTS simply rethrows untouched — the caller's
 * existing catch already handles that path.
 */
export async function nativeHttpRace(callPromise, budgetMs = NATIVE_BRIDGE_SANITY_MS) {
  let timer = null;
  try {
    return await Promise.race([
      callPromise,
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const e = new Error('native HTTP plugin did not answer (bridge broken — falling back to web fetch)');
          e.hung = true;
          markNativeHttpBroken('Http call hang — no answer in ' + Math.round(budgetMs / 1000) + 's');
          reject(e);
        }, budgetMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * LIVE bridge probe for the Settings card ("🧪 Bridge Test चलाएँ").
 * Steps:
 *   1. not native (web)      → { ok: false, kind: 'web', ... }  (not an error — informative)
 *   2. plugin import fails   → mark broken; kind 'plugin-missing'
 *   3. Http.request hangs    → mark broken; kind 'hang'
 *   4. Http.request throws   → mark broken; kind 'error' (message)
 *   5. real endpoint answers → { ok: true, kind: 'alive', ms }
 * Never throws. On ANY failure also refresh bridgeState so the
 * transport (httpPost) skips the native path from now on.
 */
export async function probeNativeHttpBridge() {
  const started = Date.now();
  if (!isNativeAndroidEnv()) {
    return {
      ok: false,
      kind: 'web',
      ms: 0,
      message: 'यह web build है (Android APK नहीं) — native bridge यहाँ काम नहीं करेगा, चलना भी नहीं चाहिए। APK में test करें।',
    };
  }
  let Http;
  try {
    ({ Http } = await import('@capacitor-community/http'));
  } catch (e) {
    markNativeHttpBroken('import failed: ' + (e?.message || e));
    return {
      ok: false,
      kind: 'plugin-missing',
      ms: Date.now() - started,
      message: 'Native HTTP (plugin @capacitor-community/http) नहीं मिला: ' +
        (e?.message || e) + ' — यह APK टूटे build से बना है। नया APK लें (README देखें)।',
    };
  }
  if (typeof Http?.request !== 'function' && typeof Http?.post !== 'function') {
    markNativeHttpBroken('plugin JS present but no request/post method');
    return {
      ok: false,
      kind: 'plugin-missing',
      ms: Date.now() - started,
      message: 'Plugin module मिला पर request method नहीं मिला — APK build टूटा है। नया APK लें।',
    };
  }
  try {
    const call = (Http.request
      ? Http.request({ url: 'https://1912.uppcl.org', method: 'GET', responseType: 'text', readTimeout: 8000 })
      : Http.post({ url: 'https://1912.uppcl.org/api/AppsavyServices/Menu', method: 'POST', responseType: 'text', readTimeout: 8000 }));
    const race = await raceWithSanity(call, 12000);
    if (race.hung) {
      markNativeHttpBroken('probe hang — plugin call never settled (12s)');
      return {
        ok: false,
        kind: 'hang',
        ms: Date.now() - started,
        message: 'Native HTTP plugin call जवाब ही नहीं देता (12s hang) — build टूटा है। ' +
          'अब तक इसी वजह से AI agents 3-4 मिनट घूमते रहते थे। नया APK लें।',
      };
    }
    if (race.error) throw race.error;
    // Plugin callable + endpoint reachable through it (any HTTP
    // status counts — we only needed transport proof, not auth).
    resetNativeHttpBridge();
    return {
      ok: true,
      kind: 'alive',
      ms: Date.now() - started,
      message: '✅ Native HTTP bridge जीवित है — plugin मौजूद, request भी पहुँच गया। AI race + AppSavy push native से चलेंगे।',
    };
  } catch (e) {
    markNativeHttpBroken('probe error: ' + (e?.message || e));
    return {
      ok: false,
      kind: 'error',
      ms: Date.now() - started,
      message: 'Native HTTP (plugin @capacitor-community/http) नहीं मिला: ' +
        (e?.message || e) + ' — network गिरा है या build टूटा है; नया APK लें!',
    };
  }
}

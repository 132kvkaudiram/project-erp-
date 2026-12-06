/* ============================================================
   APPSAVY SEMI-AUTO LOGIN (Tier-2.3 — Session Capture)
   ------------------------------------------------------------
   REALITY (verified live from the portal's own JS):
   The portal login page (https://1912.uppcl.org/) — ★ T79 (T48):
   www.appsavy.com बंद, नया domain 1912.uppcl.org (same backend)
   shows a CAPTCHA on every login. A 100% silent auto-login is
   therefore IMPOSSIBLE — the captcha image must be read by a
   human. Earlier fully-silent attempts failed for exactly this
   reason.

   This module implements the honest, working flow:

     1. App opens the AppSavy login page in the InAppBrowser
        (@capgo/inappbrowser — Capacitor 6 compatible).
     2. App PRE-FILLS mobile + password automatically.
     3. Operator types ONLY the captcha and taps LOGIN
        (~10 seconds, happens rarely — only when the session
        expires).
     4. On success the portal redirects to /UI/Form?FormId=…
        (detected via urlChangeEvent).
     5. App injects a capture script into the loaded form page
        that reads:
            #xcode hidden input        → session token
            window.key / window.iv     → portal AES key/iv
            window.IUVLOGIN            → login id
            window.ROLE_ID             → role id
        and posts them back via window.mobileApp.postMessage().
     6. App reads cookies via the plugin's getCookies() (this
        includes HttpOnly cookies such as .AspNetCore.Session).
     7. Everything is saved to the Supabase session vault,
        the browser closes, and all 5-6 devices sync.

   Triggered from Settings ("Login & Capture Session") and
   automatically before a 🚀 push when the session is missing.
   ============================================================ */

import {
  syncSessionFromVault,
  upsertSession,
  ensureSessionReady,
  canAutoLogin,
} from './appsavySessionVault.js';

const APPSAVY_LOGIN_URL   = 'https://1912.uppcl.org/';
const APPSAVY_HOST        = 'https://1912.uppcl.org';
const DASHBOARD_PATTERNS  = ['UI/Form?FormId=', 'UI/Form&FormId='];
const LOGIN_WAIT_TIMEOUT_MS = 5 * 60 * 1000; // 5 min to solve captcha

// FIXED (TIER62): variable + @vite-ignore हटा — bare specifier WebView
// में resolve नहीं होता था। Literal से Vite अलग chunk बनाता है।
async function loadInAppBrowser() {
  try {
    const mod = await import('@capgo/inappbrowser');
    return { plugin: mod.InAppBrowser };
  } catch (e) {
    console.warn('[appsavyAutoLogin] @capgo/inappbrowser not available:', e?.message || e);
    return null;
  }
}

/**
 * Semi-automatic login + session capture.
 * @param {object} options - { onProgress: (msg) => void }
 * @returns {Promise<{ok: boolean, message: string, session?: object, cancelled?: boolean}>}
 */
export async function performAutoLogin({ onProgress } = {}) {
  const log = (msg) => {
    console.log('[appsavyAutoLogin]', msg);
    onProgress?.(msg);
  };

  const canLogin = await canAutoLogin();
  if (!canLogin) {
    return {
      ok: false,
      message: 'पहले Settings में AppSavy mobile + password डालें',
    };
  }
  const session = await syncSessionFromVault();

  const InAppBrowser = (await loadInAppBrowser())?.plugin;
  if (!InAppBrowser) {
    return {
      ok: false,
      message: 'InAppBrowser plugin उपलब्ध नहीं — यह feature सिर्फ Android app में चलता है',
    };
  }

  log('AppSavy login page खोल रहे हैं …');

  let finished = false;
  let urlListener = null;
  let msgListener = null;
  let closeListener = null;
  let pageLoadListener = null;
  let capturedPayload = null;
  let captureTimer = null;
  let overallTimer = null;

  const cleanup = async () => {
    if (overallTimer) clearTimeout(overallTimer);
    if (captureTimer) clearTimeout(captureTimer);
    for (const l of [urlListener, msgListener, closeListener, pageLoadListener]) {
      if (l) { try { await l.remove(); } catch { /* already removed */ } }
    }
    urlListener = msgListener = closeListener = pageLoadListener = null;
  };

  return new Promise(async (resolve) => {
    const finish = async (result) => {
      if (finished) return;
      finished = true;
      await cleanup();
      try { await InAppBrowser.close(); } catch { /* not open */ }
      resolve(result);
    };

    // Overall guard — operator has 5 minutes to type the captcha.
    overallTimer = setTimeout(() => {
      finish({
        ok: false,
        cancelled: true,
        message: 'समय समाप्त (5 मिनट) — कृपया दोबारा try करें',
      });
    }, LOGIN_WAIT_TIMEOUT_MS);

    try {
      await InAppBrowser.openWebView({
        url: APPSAVY_LOGIN_URL,
        toolbarType: 'navigation',
        backgroundColor: 'white',
        isPresentAfterPageLoad: false,
      });
    } catch (e) {
      finish({ ok: false, message: `Browser नहीं खुला: ${e?.message || e}` });
      return;
    }

    // When operator closes the browser manually before logging in.
    try {
      closeListener = await InAppBrowser.addListener('closeEvent', () => {
        if (capturedPayload) return; // capture already done
        finish({
          ok: false,
          cancelled: true,
          message: 'Login बंद कर दिया गया — session capture नहीं हुआ',
        });
      });
    } catch { /* listener optional */ }

    // After every page load: pre-fill credentials on the login form.
    try {
      pageLoadListener = await InAppBrowser.addListener('browserPageLoaded', () => {
        prefillLogin(InAppBrowser, session, log);
      });
    } catch { /* listener optional */ }

    // Data posted back by the injected capture script.
    try {
      msgListener = await InAppBrowser.addListener('messageFromWebview', async (event) => {
        const detail = event?.detail ?? event;
        if (detail?.type === 'appsavy_capture' && detail.data) {
          capturedPayload = detail.data;
          log('✓ Session data मिल गया — cookies पढ़ रहे हैं …');
          await saveCapturedSession(InAppBrowser, session, capturedPayload, log, finish);
        }
      });
    } catch { /* listener optional */ }

    // Watch for the post-login redirect to a form/dashboard page.
    try {
      urlListener = await InAppBrowser.addListener('urlChangeEvent', async (ev) => {
        const url = String(ev?.url || '');
        if (!DASHBOARD_PATTERNS.some((p) => url.includes(p))) return;
        log('✓ Login सफल दिख रहा है — session capture हो रहा है …');
        // Give the form page a moment to finish loading, then capture.
        if (captureTimer) clearTimeout(captureTimer);
        captureTimer = setTimeout(() => {
          injectCaptureScript(InAppBrowser, log);
          // Retry once more shortly after, in case the page was still busy.
          setTimeout(() => { if (!capturedPayload) injectCaptureScript(InAppBrowser, log); }, 4000);
        }, 1500);
      });
    } catch { /* listener optional */ }

    // First pre-fill attempt.
    setTimeout(() => prefillLogin(InAppBrowser, session, log), 2500);
  });
}

/* ── Inject: pre-fill username + password on the login form ── */
async function prefillLogin(InAppBrowser, session, log) {
  const code = `(function() {
    try {
      var u = document.getElementById('txtUserName');
      var p = document.getElementById('txtPassword');
      if (!u || !p) return;
      if (u.value === '' && p.value === '') {
        u.value = ${JSON.stringify(session.mobileNo)};
        p.value = ${JSON.stringify(session.password)};
        try { u.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { p.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      }
    } catch (e) {}
  })();`;
  try {
    await InAppBrowser.executeScript({ code });
    log('✓ Mobile + password भर दिए गए — अब सिर्फ captcha टाइप करके LOGIN दबाएँ');
  } catch (e) {
    console.warn('[appsavyAutoLogin] prefill failed:', e?.message || e);
  }
}

/* ── Inject: read xcode / key / iv / IUVLOGIN / ROLE_ID from the
      logged-in form page and postMessage() them back to the app ── */
async function injectCaptureScript(InAppBrowser, log) {
  const code = `(function() {
    try {
      var el = document.getElementById('xcode');
      var xcode = el ? (el.value || el.getAttribute('value') || '') : '';
      if (!xcode) {
        var cand = document.querySelector('input[name="xcode"], input#xcode, input[type="hidden"][id*="xcode" i]');
        if (cand) xcode = cand.value || cand.getAttribute('value') || '';
      }
      // Serialize the page's CryptoJS key/iv WordArrays back to UTF-8 secrets.
      var keyStr = '', ivStr = '';
      try {
        if (typeof key !== 'undefined' && key) {
          keyStr = (typeof CryptoJS !== 'undefined' && key.toString)
            ? key.toString(CryptoJS.enc.Utf8) : String(key);
        }
      } catch (e) {}
      try {
        if (typeof iv !== 'undefined' && iv) {
          ivStr = (typeof CryptoJS !== 'undefined' && iv.toString)
            ? iv.toString(CryptoJS.enc.Utf8) : String(iv);
        }
      } catch (e) {}
      var data = {
        xcode: xcode,
        aesKey: keyStr,
        aesIv: ivStr,
        iuvLogin: (typeof IUVLOGIN !== 'undefined') ? String(IUVLOGIN) : '',
        roleId: (typeof ROLE_ID !== 'undefined') ? String(ROLE_ID) : '',
        pageUrl: window.location.href,
      };
      if (window.mobileApp && window.mobileApp.postMessage) {
        window.mobileApp.postMessage({ detail: { type: 'appsavy_capture', data: data } });
      }
    } catch (e) {
      try {
        window.mobileApp.postMessage({ detail: { type: 'appsavy_capture', data: { error: String(e) } } });
      } catch (e2) {}
    }
  })();`;
  try {
    await InAppBrowser.executeScript({ code });
  } catch (e) {
    log(`⚠ Capture inject नहीं हो सका: ${e?.message || e}`);
  }
}

/* ── Persist the captured session (+cookies) to the vault ── */
async function saveCapturedSession(InAppBrowser, session, payload, log, finish) {
  if (!payload || payload.error || !payload.xcode) {
    finish({
      ok: false,
      message: payload?.error
        ? `Capture error: ${payload.error}`
        : 'Login page पर session token (xcode) नहीं मिला — एक बार फिर try करें',
    });
    return;
  }

  // Read cookies from the WebView cookie store (includes HttpOnly).
  let cookies = '';
  try {
    const jar = await InAppBrowser.getCookies({ url: APPSAVY_HOST });
    if (jar && typeof jar === 'object') {
      cookies = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
    }
  } catch (e) {
    console.warn('[appsavyAutoLogin] getCookies failed:', e?.message || e);
  }
  if (!cookies) {
    try {
      const resp = await InAppBrowser.executeScript({ code: 'document.cookie' });
      // executeScript returns void on @capgo — cookies only via getCookies.
      void resp;
    } catch { /* ignore */ }
  }

  const updated = await upsertSession({
    mobileNo: session.mobileNo,
    password: session.password,
    token:    payload.xcode,
    aesKey:   payload.aesKey || null,
    aesIv:    payload.aesIv || null,
    iuvLogin: payload.iuvLogin || session.mobileNo,
    roleId:   payload.roleId || null,
    cookies:  cookies || null,
  });

  log('✓ Session save हो गया — browser बंद हो रहा है');
  finish({
    ok: true,
    message: '✓ AppSavy session capture हो गया! 🚀 पुश तैयार है।',
    session: updated,
  });
}

/**
 * Ensure a valid session — semi-auto login if missing/expired.
 * Called before every push (and from Settings).
 *
 * ★ TIER38 `stopBeforeBrowser: true` — session valid न हो तो
 * InAppBrowser मत खोलो, सिर्फ़ {state:'login'} लौटा दो। Caller
 * (VerifyModal) फिर in-app CaptchaLoginCard दिखाता है — कोई
 * plugin dependency नहीं, operator सिर्फ़ captcha टाइप करता है।
 * पुराना browser-wala रास्ता default=false पर वैसे ही चलता रहेगा।
 *
 * @param {object} options - { onProgress, force: boolean, stopBeforeBrowser: boolean }
 * @returns {Promise<{state: 'ready'|'login', session?: object, message?: string}>}
 */
export async function ensureValidSession({ onProgress, force = false, stopBeforeBrowser = false } = {}) {
  if (!force) {
    const ready = await ensureSessionReady();
    if (ready.state === 'ready') {
      return { state: 'ready', session: ready.session };
    }
  }
  if (stopBeforeBrowser) {
    return {
      state: 'login',
      message: 'Session नहीं है / expire — नीचे captcha login करें (userID+password भरे मिलेंगे)',
    };
  }
  const canLogin = await canAutoLogin();
  if (!canLogin) {
    return {
      state: 'login',
      message: 'Settings में mobile + password डालें — फिर login & capture करें',
    };
  }
  const r = await performAutoLogin({ onProgress });
  if (r.ok) {
    return { state: 'ready', session: r.session, message: r.message };
  }
  return { state: 'login', message: r.message };
}

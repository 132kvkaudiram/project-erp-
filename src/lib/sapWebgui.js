/* ============================================================
   SAP WEBGUI BRIDGE — "Phone से सीधे SAP upload" (TIER-60)
   ------------------------------------------------------------
   OWNER LIVE-VERIFIED (24-Sep-2026):
   https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui
   सबस्टेशन के मोबाइल-नेटवर्क से बिना VPN login हो रहा है।
   (sandbox/foreign IPs से port 8041 filtered था — India/mobile
   network से open।)

   मतलब पूरा PC-free flow अब संभव है:

     app में OCR + जाँच  →  .txt (TAB delimited) बनती है  →
     उसी phone के browser में WebGUI खुलता है (same station
     ID 4126_KARM, same user-menu, same upload transaction)  →
     "Select upload file" से वही .txt चुनें  →  Text (TAB
     Delimited)  →  Execute  →  readings सर्वर पर online।

   यह module उसका plumbing है:
     1. buildWebguiUrl()      — base URL + optional ~transaction
                               deep-link (T-code पता हो तो upload
                               screen सीधे खुलेगा)
     2. openWebgui()          — @capgo/ln InAppBrowser (AppSavy
                               वाला ही plugin, app के अंदर) या
                               system Chrome (file-picker 100%)
     3. saveErpTxtForWebgui() — .txt को PUBLIC Documents/KauriramSAP
                               में लिखता है ताकि WebGUI के
                               file-picker तक पहुँचे; न हो तो
                               पुराना share-sheet fallback
     4. probeWebguiReachable()— 📶 network chip: 8041 live है?
     5. SAP_WEBGUI_STEPS      — operator के लिए हिंदी guide data

   NOTE (v2 roadmap): InAppBrowser.executeScript + DataTransfer
   से पूरा auto-upload भी संभव है — उसके लिए WebGUI upload screen
   का एक live HTML capture चाहिए (AppSavy tier-2.6 जैसा)।
   तब तक: file app बनाती है, browser खोलती है, operator सिर्फ
   login + file-select + execute करता है।
   ============================================================ */

export const SAP_WEBGUI_BASE =
  'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui';

/** वही public folder जिसमें .txt लिखी जाती है (file-picker यहीं दिखेगा) */
export const SAP_WEBGUI_FOLDER = 'KauriramSAP';

/* ★ TIER70 (02-Oct-2026): दूसरे developer की Playwright probe (Oct-2026)
   ने SAP पर असली T-Code ढूँढा — ZPM_UPLOAD अमान्य है (500 "Invalid
   transaction code ZPM_UPLOAD"), असली transaction है
   ZPM_MEASPOINT_COUNT (screen ZPMR_010_MP_READING_COUNTING/1000)।
   Driver अब login के बाद OkCode field (#ToolbarOkCode) में यही
   डालकर upload screen सीधे खोलती है — menu double-tap fallback
   वैसे ही रहता है। */
export const SAP_UPLOAD_TCODE = 'ZPM_MEASPOINT_COUNT';

/* ------------------------------------------------------------
   1. URL builder (pure — Node-testable)
   ------------------------------------------------------------ */

/**
 * WebGUI URL — optional deep-link सीधे transaction पर।
 * @param {object} opts
 *   tcode    — 'ZPM_...' जैसा transaction code (optional; खाली
 *              तो SAP Easy Access खुलेगा और operator favorite
 *              double-tap करेगा — PC वाली आदत)
 *   client   — sap-client (optional; WebGUI login screen पर
 *              default client पहले से भरा आता है)
 *   language — sap-language (optional; खाली = SAP का default)
 */
export function buildWebguiUrl({ tcode, client, language } = {}) {
  // NOTE: manual query build — URLSearchParams '~' को %7E कर देता है;
  // SAP ITS को literal `~transaction` ही चाहिए।
  const parts = [];
  const tc = String(tcode || '').trim().toUpperCase();
  if (tc) {
    if (!/^[A-Z0-9_/]{1,30}$/.test(tc)) {
      throw new Error(`Invalid T-code: "${tc}" (A-Z, 0-9, _ / ही चलेंगे)`);
    }
    parts.push(`~transaction=${tc}`);
  }
  const cl = String(client || '').trim();
  if (cl && /^\d{3}$/.test(cl)) parts.push(`sap-client=${cl}`);
  const lang = String(language || '').trim().toUpperCase();
  if (lang) parts.push(`sap-language=${lang}`);
  return parts.length ? `${SAP_WEBGUI_BASE}?${parts.join('&')}` : SAP_WEBGUI_BASE;
}

/** Operator के WebGUI prefs (tcode + client)।
    Client का default अब 300 — owner के live WebGUI URL से confirm
    (24-Sep-2026): …webgui?sap-client=300&sap-language=EN
    ★ TIER82: tcode sanitize — saved value में space/hyphen आदि घुस जाए
    (जैसे "ZPM MEASPOINT COUNT") तो वह कभी WebGUI खोलने ही नहीं देता था;
    अब invalid chars हटाकर valid बचे तो वही, वरना खाली (Easy Access)। */
const PREFS_KEY = 'erp_sap_webgui';
const sanitizeTcode = (t) => {
  const tc = String(t || '').trim().toUpperCase().replace(/[^A-Z0-9_/]/g, '');
  return /^[A-Z0-9_/]{1,30}$/.test(tc) ? tc : '';
};
export function loadWebguiPrefs() {
  try {
    const raw = globalThis.localStorage?.getItem?.(PREFS_KEY);
    const p = raw ? JSON.parse(raw) : {};
    return {
      tcode: sanitizeTcode(typeof p.tcode === 'string' ? p.tcode : ''),
      client: typeof p.client === 'string' && p.client ? p.client : '300',
    };
  } catch {
    return { tcode: '', client: '300' };
  }
}
export function saveWebguiPrefs(prefs = {}) {
  try {
    const next = { ...loadWebguiPrefs(), ...prefs };
    globalThis.localStorage?.setItem?.(PREFS_KEY, JSON.stringify(next));
    return next;
  } catch { return { ...loadWebguiPrefs(), ...prefs }; }
}

/* ------------------------------------------------------------
   2. Browser openers
   ------------------------------------------------------------ */

const isNativeAndroid = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  !!window.Capacitor.isNativePlatform?.();

// FIXED (TIER62): पहले variable + @vite-ignore था — Vite उसे bundle
// में runtime bare import छोड़ देता था, WebView में resolve नहीं होता।
// Literal specifier से Vite अलग chunk bundle करता है — device पर चलेगा।
async function loadInAppBrowser() {
  try {
    const mod = await import('@capgo/inappbrowser');
    return { plugin: mod.InAppBrowser }; // Native plugin Proxy must not be an async return value.
  } catch (e) {
    console.warn('[sapWebgui] InAppBrowser plugin नहीं मिला:', e?.message || e);
    return null;
  }
}

/* ★ T100 (11-Oct-2026): जड़-कारण पकड़ा गया — @capgo/inappbrowser
   6.15.0 के Android source (InAppBrowserPlugin.java / WebViewDialog.java)
   में openWebView का JS-promise resolve होने के सिर्फ़ दो रास्ते हैं:
     (a) isPresentAfterPageLoad:false → dialog show() + resolve तुरंत
     (b) isPresentAfterPageLoad:true  → केवल onPageFinished पर
   SAP WebGUI page (कई MB + धीमा SAPRouter path) 25s+ में भी
   onPageFinished नहीं देती → (b) में promise हमेशा pending।
   इसके ऊपर पुराना fallback chain unbounded था — लटके openWebView
   के बाद close()/open() के bare await भी hang → WebGUI और Chrome
   दोनों बटन पूरी तरह डेड (owner video: "25 सेकंड इंतज़ार के बाद भी
   कुछ भी एक्शन नहीं")।

   T100 का इलाज — हर रास्ता bounded, हर स्तर fallback:
     1. isPresentAfterPageLoad वापस false — dialog तुरंत दिखता है
        (white screen भी "browser खुला है" का साफ़ सबूत है);
        page-load की सूचना browserPageLoaded listener से toast में।
     2. WEBGUI_OPEN_TIMEOUT_MS अब 12s — show() sync होना चाहिए;
        12s भी cross हो तो plugin इस device पर unusable = सीधे
        Chrome chain।
     3. Chrome बटन (browser:'external') अब कभी openWebView में
        नहीं गिरता — सीधे तीन-स्तरीय intent chain।
     4. सब fail हो तो UI का "🔗 लिंक कॉपी" बटन — 100% fail-proof। */
export const WEBGUI_OPEN_TIMEOUT_MS = 12000;

/** ★ T100: किसी भी promise को ms में bound करो — लटका plugin-call
    पूरे flow को कभी रोकने न पाए। अब हर plugin/bridge इस्तेमाल यहीं से। */
function withTimeout(fn, ms, label) {
  let timer = null;
  return Promise.race([
    Promise.resolve().then(fn),
    new Promise((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${label} — ${Math.round(ms / 1000)}s में जवाब नहीं (plugin लटका)`)),
        ms,
      );
    }),
  ]).finally(() => { if (timer) clearTimeout(timer); });
}

/**
 * ★ T100: तीन-स्तरीय system-Chrome chain — @capgo से पूरी तरह आज़ाद
 * पहला स्तर (@capacitor/browser official plugin = अलग native class =
 * अलग failure-domain)। हर स्तर race-bounded (default 8s) — कोई भी
 * unbounded await नहीं।
 * @returns {Promise<{ok:boolean, method:'capacitor-browser'|'custom-tabs'|'window-open'|'none', url:string, error?:string, diag?:Array}>}
 */
export async function openInChromeTab(url, timeoutMs = 8000) {
  const diag = [];
  // 1) official @capacitor/browser — Custom Tabs intent (native)
  try {
    const { Browser } = await import('@capacitor/browser');
    await withTimeout(() => Browser.open({ url }), timeoutMs, 'browser-plugin');
    return { ok: true, method: 'capacitor-browser', url, diag };
  } catch (e) {
    diag.push({ step: 'capacitor-browser', reason: String(e?.message || e) });
  }
  // 2) @capgo open() — Custom Tabs (plugin-load fail भी यहीं पकड़ा)
  try {
    const inapp = (await loadInAppBrowser())?.plugin;
    if (inapp) {
      await withTimeout(() => inapp.open({ url }), timeoutMs, 'custom-tabs');
      return { ok: true, method: 'custom-tabs', url, diag };
    }
    diag.push({ step: 'custom-tabs', reason: 'plugin लोड नहीं हुआ' });
  } catch (e) {
    diag.push({ step: 'custom-tabs', reason: String(e?.message || e) });
  }
  // 3) आख़िरी हथियार — window.open (async context में popup-block हो
  //    सकता है, पर कोशिश तो होती है)
  try {
    if (typeof window !== 'undefined' && window.open(url, '_blank', 'noopener')) {
      return { ok: true, method: 'window-open', url, diag };
    }
  } catch (e) {
    diag.push({ step: 'window-open', reason: String(e?.message || e) });
  }
  return { ok: false, method: 'none', url, error: 'तीनों browser-रास्ते fail', diag };
}

/**
 * ★ TIER82→T100: InAppBrowser खोलने की पूरी defensive chain —
 *   (a) ignoreUntrustedSSLError:true — SAP dashboard का certificate
 *       untrusted है (Chrome में owner "Advanced → Proceed" दबाता है)।
 *   (b) toolbar teal (#0f766e) + white icons — browser खुलना साफ़ दिखे।
 *   (c) 12s timeout (T100) — hang पर bounded Chrome-chain fallback।
 *   (d) fallback अब खुद तीन-स्तरीय और हर स्तर bounded (openInChromeTab)।
 *   (e) stale-dialog close भी 2.5s में bounded — close() का hang अब
 *       fallback को नहीं रोक सकता (पुरानी chain की जड़-गाँठ)।
 * injection-friendly: tests fake plugin/opener डालकर हर path जाँचते हैं।
 */
export async function openInappBrowser({
  url,
  openWebView,            /* injectable: plugin का openWebView */
  openExternal,           /* ★ T100: injectable — (url) => Promise<{ok, method?, error?}> */
  closeWebView,           /* injectable: stale dialog बंद करने के लिए */
  timeoutMs = WEBGUI_OPEN_TIMEOUT_MS,
} = {}) {
  const call = openWebView || (async () => {
    throw new Error('InAppBrowser plugin उपलब्ध नहीं');
  });

  let timer = null;
  try {
    const r = await Promise.race([
      call({
        url,
        toolbarType: 'navigation',
        backgroundColor: 'white',
        toolbarColor: '#0f766e',
        toolbarTextColor: '#ffffff',
        isPresentAfterPageLoad: false,  /* ★ T100 (वापस false): true रखने पर
                                          plugin-promise सिर्फ़ onPageFinished
                                          पर resolve होता था — SAP की भारी page
                                          पर हमेशा के लिए pending। */
        ignoreUntrustedSSLError: true,   /* ★ SAP का cert — WebView block हटाओ */
      }),
      new Promise((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error(`app-browser ${Math.round(timeoutMs / 1000)}s में नहीं खुला`)),
          timeoutMs,
        );
      }),
    ]);
    return { ok: true, method: 'inapp', url, result: r };
  } catch (e) {
    const reason = String(e?.message || e);
    /* ★ T100: stale dialog बंद की कोशिश — bounded 2.5s। close() खुद
       लटका हो तो भी fallback आगे बढ़ेगा (पहले यहीं सारी chain मरती थी)। */
    if (closeWebView) {
      try { await withTimeout(closeWebView, 2500, 'stale-close'); } catch { /* no-op */ }
    }
    /* ★ T100: fallback = तीन-स्तरीय Chrome chain — @capacitor/browser →
       @capgo open() → window.open; कोई unbounded await नहीं। */
    const openExt = openExternal || ((u) => openInChromeTab(u));
    let ext = null;
    try { ext = await openExt(url); } catch (e2) { ext = { ok: false, error: String(e2?.message || e2) }; }
    if (ext?.ok) {
      return { ok: true, method: 'external', url, fallbackReason: reason, chromeMethod: ext.method || '' };
    }
    return {
      ok: false, method: 'inapp', url,
      error: reason + (ext?.error ? ` | Chrome-chain भी fail: ${ext.error}` : ''),
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * WebGUI खोलें।
 * @param {object} opts
 *   browser — 'inapp' (default: app के अंदर, @capgo/ln) | 'external'
 *             (system Chrome — वहाँ file-picker पक्का चलता है)
 *   tcode / client / language — buildWebguiUrl को जाते हैं
 * @returns {Promise<{ok:boolean, method:'inapp'|'external'|'web', url:string, fallbackReason?:string, error?:string}>}
 */
export async function openWebgui({
  browser = 'inapp', tcode, client, language,
  onPageLoad,            /* ★ T85: SAP page लोड होते ही callback (toast) */
  onPageError,           /* ★ T85: page load fail पर callback (toast) */
} = {}) {
  /* ★ TIER82: tcode पहले sanitize — bad save बटन को dead नहीं बना सकता */
  // Login first. Saved transaction URL parameters can return SAP 500 before
  // the user even sees login; the upload driver navigates using OkCode/menu.
  const url = buildWebguiUrl({ client, language });
  if (typeof window === 'undefined') return { ok: false, method: 'inapp', url, error: 'no window' };

  if (browser === 'external' || !isNativeAndroid()) {
    if (isNativeAndroid()) {
      /* ★ T100: Chrome बटन अब कभी hidden-WebView (openWebView) में नहीं
         गिरता — सीधे bounded तीन-स्तरीय intent chain (browser-plugin →
         custom-tabs → window-open)। पहले ये रास्ता fail होकर openWebView
         में गिरता था, जहाँ लटका plugin promise दोनों बटन मार देता था। */
      const r = await openInChromeTab(url);
      return r.ok
        ? { ok: true, method: 'external', url, chromeMethod: r.method }
        : { ok: false, method: 'external', url, error: r.error || 'Chrome नहीं खुला' };
    } else {
      // web preview — नया tab
      try {
        const w = window.open(url, '_blank', 'noopener');
        if (w) return { ok: true, method: 'external', url };
      } catch (e) { /* fall through to inapp */ }
    }
  }

  const InAppBrowser = (await loadInAppBrowser())?.plugin;
  /* ★ T85: page-load events — dialog खुलने के बाद SAP page आई कि नहीं,
     यह owner को साफ़ दिखे। Listeners पहले register (race से बचने),
     event आते ही खुद remove (90s बाद वैसे भी — leak guard)। */
  const handles = [];
  let eventsDone = false;
  let eventTimer = null;
  const finishEvents = (fn) => {
    if (eventsDone) return;
    eventsDone = true;
    if (eventTimer) clearTimeout(eventTimer);
    try { fn?.(); } catch { /* callback error UI का धंधा */ }
    for (const h of handles) { try { Promise.resolve(h?.remove?.()).catch(() => {}); } catch { /* no-op */ } }
  };
  const register = (event, fn) => {
    const pending = InAppBrowser.addListener(event, fn).then(handle => {
      if (eventsDone) { Promise.resolve(handle.remove()).catch(() => {}); return null; }
      handles.push(handle);
      return handle;
    });
    return withTimeout(() => pending, 1000, 'page-listener').catch(() => null);
  };
  if (isNativeAndroid() && InAppBrowser && (onPageLoad || onPageError)) {
    try {
      await Promise.all([
        register('browserPageLoaded', () => finishEvents(onPageLoad)),
        register('pageLoadError', () => finishEvents(onPageError)),
      ]);
      eventTimer = setTimeout(() => finishEvents(onPageError), 60000);
    } catch (e) {
      console.warn('[sapWebgui] page-load listeners नहीं लगे:', e?.message || e);
    }
  }
  const result = await openInappBrowser({
    url,
    openWebView: InAppBrowser
      ? ((opts) => InAppBrowser.openWebView(opts))
      : null,
    closeWebView: InAppBrowser ? (async () => { try { await InAppBrowser.close(); } catch { /* no-op */ } }) : null,
    openExternal: (u) => openInChromeTab(u),   /* ★ T100: bounded 3-layer fallback */
  });
  if (!result.ok || result.method !== 'inapp') finishEvents(null);
  return result;
}

/* ------------------------------------------------------------
   3. .txt को file-picker की पहुँच में रखना
   ------------------------------------------------------------
   Capacitor Directory.Documents = ANDROID PUBLIC Documents —
   WebGUI का <input type="file"> picker (SAF) इसे browse कर
   सकता है। न लिख पाए (किसी ROM ने block किया हो) तो पुराना
   share-sheet route — operator "Files/फ़ाइल मैनेजर" में save
   करके picker से वही चुन लेता है। */

/**
 * @returns {Promise<{ok:boolean, method:'documents'|'share'|'download'|'saved-cache', pickPath?:string, error?:string}>}
 */
export async function saveErpTxtForWebgui(filename, text) {
  const {assertErpTextCurrentLimit}=await import('./erpTemplate.js');assertErpTextCurrentLimit(text);
  if (!filename || typeof text !== 'string') {
    return { ok: false, error: 'filename/text ज़रूरी है' };
  }
  if (isNativeAndroid()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const base64 = btoa(unescape(encodeURIComponent(text)));
      const path = `${SAP_WEBGUI_FOLDER}/${filename}`;
      await Filesystem.writeFile({
        path,
        data: base64,
        directory: Directory.Documents,
        recursive: true,
      });
      return {
        ok: true,
        method: 'documents',
        pickPath: `Documents/${path}`,
        hint: 'WebGUI के file-picker में Documents → ' + SAP_WEBGUI_FOLDER,
      };
    } catch (e) {
      console.warn('[sapWebgui] public Documents write failed — share fallback:', e?.message || e);
    }
  }
  // Fallback: cache + share sheet (WhatsApp / Files / Gmail …)
  try {
    const { deliverErpText } = await import('./erpStore.js');
    const r = await deliverErpText(filename, text);
    return {
      ...r,
      pickPath: r.ok ? 'जहाँ share किया (Files में save करें)' : undefined,
      hint: 'Share sheet से "Files / फ़ाइल मैनेजर" में save करें, फिर WebGUI picker में वही .txt चुनें',
    };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

/* ------------------------------------------------------------
   4. Reachability probe (📶 chip)
   ------------------------------------------------------------ */

/**
 * @returns {Promise<{ok:boolean, status?:number, ms:number, certIssue?:boolean, reason?:string}>}
 */
export async function probeWebguiReachable(timeoutMs = 8000) {
  const t0 = Date.now();
  if (isNativeAndroid()) {
    try {
      const { CapacitorHttp } = await import('@capacitor/core');
      const resp = await CapacitorHttp.request({
        method: 'GET',
        url: SAP_WEBGUI_BASE,
        headers: { Accept: 'text/html' },
        responseType: 'text',
        connectTimeout: timeoutMs,
        readTimeout: timeoutMs,
      });
      return {
        ok: resp.status >= 200 && resp.status < 500,
        status: resp.status,
        ms: Date.now() - t0,
      };
    } catch (e) {
      const msg = String(e?.message || e);
      const certIssue = /cert|ssl|tls|trust|handshake/i.test(msg);
      return { ok: false, ms: Date.now() - t0, certIssue, reason: msg.slice(0, 140) };
    }
  }
  // web preview — opaque fetch: reject नहीं हुआ तो host reachable है
  try {
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), timeoutMs);
    await fetch(SAP_WEBGUI_BASE, { mode: 'no-cors', signal: ctl.signal });
    clearTimeout(tm);
    return { ok: true, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, reason: String(e?.message || e).slice(0, 140) };
  }
}

/* ------------------------------------------------------------
   5. OPERATOR GUIDE DATA (rendered by the ErpUpload UI)
   ------------------------------------------------------------ */

export const SAP_WEBGUI_STEPS = [
  {
    icon: '🔐',
    title: 'Login (हर session में एक बार)',
    body: 'WebGUI button दबाते ही app के अंदर browser खुल जाएगा — पहले white/खाली screen दिखेगी (SAP page भारी है — 10–60 second रुकें, बंद न करें), फिर SAP का login screen आएगा — बिल्कुल PC जैसा। User = 4126_KARM, Password = वही जो desktop SAP GUI में लगता है, Client = 300, Language = EN, फिर Log On। ⚠️ certificate warning आए तो "Advanced → Proceed to dashboard.upptcl.org" दबाएँ। Browser न खुले तो 🔗 लिंक कॉपी करके Chrome में paste करें। (⚡ Auto-Upload में यह भी अपने आप भर जाता है।)',
  },
  {
    icon: '🧭',
    title: 'Measuring Point & Counter Reading',
    body: 'SAP Easy Access खुलेगा — वही User Menu for 4126 132kV KAURIRAM। सूची में "Measuring Point & Counter Reading" पर double-tap करें। (T-code save करा है तो upload screen सीधे खुलेगा — यह step skip।)',
  },
  {
    icon: '📄',
    title: 'Select upload file',
    body: '"Select upload file" के सामने फ़ाइल-चुनने का बटन दबाएँ → picker में Documents → KauriramSAP → LOGSHEET KAURIRAM …txt चुनें। (फ़ाइल app ने अपने आप वहीं रखी है।)',
  },
  {
    icon: '⬆️',
    title: 'Text (TAB Delimited) + Execute',
    body: 'नीचे File Format में "Text(TAB Delimited)" ही चुना हो (Excel नहीं), Processing Mode = Background, Upload Mode = Measuring Point Reading — फिर Execute (सबुज ⏵) दबाएँ।',
  },
  {
    icon: '✅',
    title: 'Readings online',
    body: 'कुछ ही सेकंड में readings SAP server पर ऑनलाइन दिखने लगेंगी — बिल्कुल PC वाले तरीके की तरह। हो जाने पर browser बंद करके app में वापस आ जाएँ।',
  },
];

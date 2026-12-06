import {scheduleLastValuesNavigation,stopLastValuesNavigation} from './sapLastValues.js';
import {assertErpTextCurrentLimit} from './erpTemplate.js';
/* ============================================================
   SAP WEBGUI AUTO-UPLOAD (TIER-61/62/65) — "एक tap में readings SAP पर"
   ------------------------------------------------------------
   OWNER LIVE DOM MAP (24-Sep probe + 26-Sep-2026 Puppeteer DOM dump):

     login screen   → ITS logon form (Puppeteer dump से पक्का):
                      input#sap-user (maxlength 12), input#sap-password,
                      input#sap-client (value 300), #sysid readonly S4P,
                      hidden #sap-language=EN + XSRF token
                      (sap-login-XSRF) form#SL__FORM [name=loginForm]
                      ★ "Log On" button <input type=submit> नहीं —
                      <div id="LOGON_BUTTON" ct="B" role="button"
                      lsevents="Press" ...> है! (TIER65: सीधे ID से click)
     upload screen  → <input type="file" id="webgui_filebrowser_file_upload">
                      (छुपा file-picker — इसी में File inject होगी)
     path field     → input#M0:46:::0:34 [name=InputField]
                      (value में …LOGSHEET….txt दिखता है)
     Execute        → div[id$="::btn[8]"]  "Execute Emphasized" (=F8)
     upload radios  → "Measuring Point Reading" (upload mode) +
                      "Background" (processing mode) — असली <input> नहीं,
                      LS custom span/div (TIER65: ensureUploadMode)
     format radio   → clickable span, text "Text(TAB Delimited)"
                      (असली <input> नहीं है — LS custom render)
     message area   → #msgarea / #sbar
     ★ TIER70 (developer Playwright probe Oct-2026): असली T-Code
                      ZPM_MEASPOINT_COUNT है (ZPM_UPLOAD अमान्य — 500)।
                      file input initial load पर नहीं होता — browse icon
                      (span#ls-inputfieldhelpbutton) दबाने पर बनता है।
                      Upload screen text से पहचानो ("Select upload
                      file"), input से नहीं। Multiple-logon popup को
                      Continue दबाकर हटाओ। Post-login 8s render-wait।

   ARCHITECTURE (@capgo executeScript returns void — value वापस
   नहीं आती, इसलिए AppSavy वाला proven postMessage pattern):

     1. App WebGUI InAppBrowser में खोलता है
     2. हर page-load पर DRIVER script inject होती है
        (browserPageLoaded event; guard window.__KAURIRAM_AUTO__)
     3. Driver page के अंदर state-machine चलाती है:
        login भरो → logout → login → upload screen पहचानो → Android
        native callback से तैयार TXT चुनो → Text(TAB) radio दबाओ →
        Execute (btn[8]) दबाओ → result message पढ़ो
        हर step पर window.mobileApp.postMessage() से app को
        खबर भेजती है + page पर हिंदी banner दिखाती है
     4. Controller (यही module) messages सुनता है, timeout
        संभालता है, onProgress callbacks देता है

   मानवीय fallback: driver का कोई भी step fail हो जाए तो
   operator वही browser में अपने हाथ से कर सकता है — file
   Documents/KauriramSAP में पहले से रखी मिलेगी (TIER60 flow)।
   ============================================================ */

import {locateSapUploadControls} from './sapUploadControls.js';
import { SAP_WEBGUI_BASE, buildWebguiUrl, SAP_UPLOAD_TCODE } from './sapWebgui.js';

/* हर stage का हिंदी label (controller → UI) */
export const WEBGUI_AUTO_STAGE_LABELS = {
  OPENING: '🌐 WebGUI खोल रहे हैं…',
  BOOT: '🔎 page पहचान रहे हैं…',
  LOGIN: '🔐 login भरा जा रहा है…',
  LOGIN_WAIT: '🔐 login हो रहा है…',
  LOGIN_FAIL: '⚠ login नहीं हुआ — browser में password देखकर खुद Log On दबाएँ',
  EASY_ACCESS: '🧭 SAP मेनू खुला है — "Measuring Point & Counter Reading" खोज रहे हैं…',
  EASY_ACCESS_NAV: '🧭 मेनू से "Measuring Point & Counter Reading" खोलने की कोशिश…',
  TCODE_NAV: '🧭 T-Code ZPM_MEASPOINT_COUNT डालकर upload screen खोल रहे हैं…',
  POPUP: '🔔 SAP का popup (Continue) बंद कर रहे हैं…',
  SESSION_RESET: '🔄 पुराना session हटा रहे हैं (logout) — दोबारा login होगा…',
  SESSION_RESET_DONE: '✓ SAP ने logout की पुष्टि की — दोबारा login…',
  SESSION_RESET_FAILED: '⚠ SAP logout की पुष्टि नहीं मिली — browser में जाँचें।',
  VARIANT_SCREEN: '↩ गलत Variant स्क्रीन से upload पर वापस आ रहे हैं…',
  BROWSE: '📁 file-picker (browse) खोल रहे हैं…',
  F4: '⌨ F4 (value-help) से SAP का file-picker खोल रहे हैं…',
  PROCESSING: '⏳ SAP upload process कर रहा है…',
  UPLOAD_READY: '📤 upload screen मिल गया — .txt भरी जा रही है…',
  UPLOAD_MODE: '🔘 upload mode (Measuring Point Reading + Background) तय कर रहे हैं…',
  FILE_WAIT: '⏳ फ़ाइल SAP server तक जा रही है…',
  FILE_CONFIRM: '✓ फ़ाइल चुनी — SAP की पुष्टि आने दें…',
  INJECT_RETRY: '↻ फ़ाइल दोबारा भरने की कोशिश…',
  MANUAL_FALLBACK: '⚠ auto-भरना नहीं चला — आप उसी browser में अपने हाथ से कर सकते हैं (file Documents/KauriramSAP में है)',
  FORMAT: '📄 Text (TAB Delimited) चुना जा रहा है…',
  EXEC: '⏳ Execute (F8) दबाया जा रहा है…',
  RESULT_WAIT: '⏳ SAP का जवाब आने का इंतज़ार…',
  AFTER_EXEC: '⏳ upload चल रहा है — SAP का status देख रहे हैं…',
  RESULT: '✅ पूरा हुआ',
};

const MSG_TYPE = 'webgui_auto';
const OVERALL_TIMEOUT_MS = 12 * 60 * 1000;  // login सहित कुल 12 मिनट (v8: process 3-5 min)
const RESULT_TIMEOUT_MS = 8 * 60 * 1000;    // Execute के बाद 8 मिनट (1336 records ≈ 224s)
const HB_STABLE_FOR_FINISH = 3;             // एक ही status-text 3 heartbeat तक stable

/* FIXED (TIER62): पहले variable + @vite-ignore था — Vite उसे bundle
   में runtime bare import("@capgo/inappbrowser") छोड़ देता था,
   WebView में resolve नहीं होता ("plugin उपलब्ध नहीं")। Literal
   specifier से Vite अब अलग chunk bundle करता है — device पर चलेगा।
   Node tests वैसे ही capgo-mock-loader से intercept करते हैं। */
async function loadInAppBrowser() {
  try {
    const mod = await import('@capgo/inappbrowser');
    return { plugin: mod.InAppBrowser }; // Avoid Promise assimilation calling native then().
  } catch (e) {
    console.warn('[sapWebguiAuto] @capgo/inappbrowser not available:', e?.message || e);
    return null;
  }
}

/* ------------------------------------------------------------
   1. DRIVER — page के अंदर चलने वाली script (string)
   ------------------------------------------------------------ */

/**
 * Driver JS बनाओ — SAP page के Android WebView context में
 * evaluateJavascript से चलेगी; shared DOM detector भी embedded है।
 * @param {object} cfg { filename, text, user, pass, client }
 * @returns {string} पूरा JS source
 */
export function buildDriverCode(cfg = {}) {
  const conf = JSON.stringify({
    filename: String(cfg.filename || 'LOGSHEET.txt'),
    content: String(cfg.text || ''),
    user: String(cfg.user || ''),
    pass: String(cfg.pass || ''),
    client: String(cfg.client || '300'),
    runId: String(cfg.runId || ''),
    navtcode: String(cfg.navtcode || ''),
    /* ★ TIER72: login→logout→login cycle (owner rule 02-Oct) —
       दूसरे device के session से छुटकारा */
    sessionReset: cfg.sessionReset !== false,
    nativeKeys: !!cfg.nativeKeys,
    nativeFile: !!cfg.nativeFile,
  });
  return `(function () {
  if (window.__KAURIRAM_AUTO__) { return 'already-running'; }
  window.__KAURIRAM_AUTO__ = true;
  var CFG = ${conf};
  var locateUploadControls = ${locateSapUploadControls.toString()};
  var uploadControlCache=null;
  function uploadControls() { return uploadControlCache||(uploadControlCache=locateUploadControls(document)); }
  var S = { stage: 'BOOT', t0: Date.now(), injected: false, formatClicked: false,
            formatAt: 0, formatNotFound: false,
            execClicked: 0, prePath: null, lastMsg: '', msgStable: 0,
            lastExecClick: 0, submittedLogin: false, fileAt: 0, loginTicks: 0,
            navTries: 0, lastNavAt: 0, manualFbPosted: false,
            uploadModeClicked: false, formSubmitted: false,
            okCodeTried: false, okCodeTries: 0, okCodeAt: 0, easyAt: 0,
            browseTries: 0, lastBrowseAt: 0, popupAt: 0,
            f4Tries: 0, lastF4At: 0, loadingSeen: false,
            lastProcAt: 0, loadingGoneAt: 0,
            textScanAt: 0, textScreen: false, popups: 0 };
  window.__KAURIRAM_NATIVE_KEY_FAILURE__=function(key,field,value){
    if(field==='ToolbarOkCode'&&value==='/nex'&&!resetDone()){
      S.resetNativeFailures=(S.resetNativeFailures||0)+1;
      try{sessionStorage.removeItem('kr_reset_pending_'+CFG.runId)}catch(e){}
      if(S.resetNativeFailures>=3){S.resetFailed=true;post('SESSION_RESET_FAILED',{});return;}
      S.stage='BOOT';S.resetRetryAt=Date.now()+1200;
    }else if(key==='F4'){S.lastF4At=0;}
    else if(field==='ToolbarOkCode'){S.okCodeAt=0;}
  };

  function post(stage, detail) {
    /* NOTE: सिर्फ़ message भेजता है — S.stage मत बदलो (FILE_WAIT /
       FORMAT जैसे transient labels state-machine को मार देते थे);
       stage-transitions tick() में explicitly set होते हैं */
    try {
      window.mobileApp.postMessage({ detail: {
        type: '${MSG_TYPE}', stage: stage, detail: detail || {} } });
    } catch (e) {}
  }
  function q(sel) { try { return document.querySelector(sel); } catch (e) { return null; } }
  function byText(re, sel) {
    try {
      var els = document.querySelectorAll(sel || 'span,div,td,label,a,button');
      for (var i = 0; i < els.length; i++) {
        var t = (els[i].textContent || '').trim().replace(/\\s+/g, ' ');
        if (re.test(t)) return els[i];
      }
    } catch (e) {}
    return null;
  }
  /* ★ TIER70: innermost (deepest) match — developer probe: broad
     match पर parent container मिलता है और dblclick असर नहीं करता;
     सबसे छोटा textContent = innermost leaf, वही दबाओ */
  function byTextDeepest(re, sel) {
    try {
      var els = document.querySelectorAll(sel || 'span,div,td,a,label,li');
      var best = null, bestLen = 100000;
      for (var i = 0; i < els.length; i++) {
        var t = (els[i].textContent || '').trim().replace(/\\s+/g, ' ');
        if (re.test(t) && t.length < bestLen && t.length < 200) { best = els[i]; bestLen = t.length; }
      }
      return best;
    } catch (e) { return null; }
  }
  function banner(msg, color) {
    try {
      var b = document.getElementById('__kr_banner');
      if (!b) {
        b = document.createElement('div');
        b.id = '__kr_banner';
        b.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483647;' +
          'color:#fff;font:bold 13px system-ui,sans-serif;padding:9px 10px;' +
          'box-shadow:0 2px 8px rgba(0,0,0,.35);line-height:1.4;text-align:center';
        (document.body || document.documentElement).appendChild(b);
      }
      b.style.background = color || '#0f766e';
      b.textContent = msg;
    } catch (e) {}
  }

  function execDoneFlag() {
    try { return sessionStorage.getItem('kr_exec_run') || ''; } catch (e) { return ''; }
  }
  function markExecDone() {
    try { sessionStorage.setItem('kr_exec_run', CFG.runId); } catch (e) {}
  }

  /* ★ TIER72: दूसरे device वाली login गुत्थी का इलाज — एक बार
     login करके logout, फिर दोबारा login (owner rule)। flag
     sessionStorage में — page-reload पर fresh driver loop न करे */
  function resetDone() {
    try { return sessionStorage.getItem('kr_reset_' + CFG.runId) === '1'; } catch (e) { return true; }
  }
  function backNavDone() {
    try { return sessionStorage.getItem('kr_backed_' + CFG.runId) === '1'; } catch (e) { return true; }
  }
  function resetRequestedAt() {
    try { return Number(sessionStorage.getItem('kr_reset_pending_' + CFG.runId)) || 0; } catch (e) { return 0; }
  }
  function revealCommandField(f) {
    if (!f || f.getBoundingClientRect().width) return;
    var wrappers=[f.parentElement,document.getElementById('ToolbarOkCode-tr')];
    for(var wi=0;wi<wrappers.length;wi++){var wrapper=wrappers[wi];if(!wrapper)continue;
      wrapper.style.setProperty('display','inline-flex','important');
      wrapper.style.setProperty('visibility','visible','important');
      if(wrapper.classList)wrapper.classList.remove('lsControl--invisible');
    }
  }
  function doSessionReset() {
    var command=document.getElementById('ToolbarOkCode');
    if(!command)return false;
    revealCommandField(command);if(!command.getBoundingClientRect().width)return false;
    if(resetRequestedAt())return true;
    try { sessionStorage.setItem('kr_reset_pending_' + CFG.runId, String(Date.now())); } catch (e) {}
    try { sessionStorage.setItem('kr_back_' + CFG.runId, String(location.href)); } catch (e) {}
    S.stage='SESSION_RESET_WAIT';
    post('SESSION_RESET', {});
    banner('🔄 session ताज़ा — logout करके दोबारा login…', '#7c2d12');
    // This SAP server disables /sap/public/icf/logoff. Its own /nex
    // command returns the authoritative "You have been logged off" page.
    command.focus();command.value='/nex';
    if(CFG.nativeKeys)post('NATIVE_KEY',{key:'Enter',fieldId:command.id,value:'/nex'});
    else {
      var ke={bubbles:true,cancelable:true,key:'Enter',keyCode:13,which:13};
      command.dispatchEvent(new KeyboardEvent('keydown',ke));
      command.dispatchEvent(new KeyboardEvent('keyup',ke));
    }
    return true;
  }
  function goBackToWebgui() {
    var u = '';
    try { u = sessionStorage.getItem('kr_back_' + CFG.runId) || ''; } catch (e) {}
    if (!u) return false;
    try { sessionStorage.setItem('kr_backed_' + CFG.runId, '1'); } catch (e) {}
    // SAP keeps the logoff response at the WebGUI URL. A hash-only/same-URL
    // assignment does not fetch a new login page; force a new GET.
    u=u.split('#')[0];
    try { location.href = u+(u.indexOf('?')>=0?'&':'?')+'kr_restart='+Date.now(); } catch (e) {}
    return true;
  }

  /* --- page पहचान --- */
  function loginForm() {
    return q('#sap-password') || q('input[name="sap-password"]') ||
           q('input[type="password"]');
  }
  /* ★ TIER70: upload-screen दो तरीकों से — (1) छुपा file input,
     (2) screen का text ("Select upload file" / "Program for
     Measuring Point…")। Developer probe: file input initial
     load पर मौजूद नहीं होता — browse icon दबाने पर बनता है।
     Text-scan 2.5s cache (भारी DOM पर हल्का रहे)। */
  function looksLikeUploadText() { return uploadControls().ready; }
  function hasUploadScreen() {
    return !uploadControls().variant && (uploadControls().ready || !!fileInputEl());
  }
  function pathField() { return uploadControls().path; }
  function pathValue() { var f = pathField(); return f ? String(f.value || '') : ''; }
  function execButton() { return uploadControls().execute; }
  function statusText() {
    var out = [];
    ['msgarea', 'sbar', 'c13-lb-r-tt'].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) { var t = (el.textContent || '').trim(); if (t) out.push(t); }
    });
    return out.join(' | ').slice(0, 300);
  }
  /* ★ TIER70: SAP जवाब में गिनती ढूँढो ("N measuring points /
     records…") — upload report में दिखेगी */
  function resultCount() {
    try {
      var b = document.body;
      var t = b && b.innerText ? String(b.innerText).slice(0, 8000) : '';
      var m = t.match(/(\\d+)\\s*(?:measuring\\s*points?|records?|entries|readings?|lines?)/i);
      return m ? m[1] : '';
    } catch (e) { return ''; }
  }
  /* ★ TIER71 (v8 probe): loading overlay की असली visibility —
     #ur-loading-box ("Stop Application" ●●●) हमेशा DOM में रहता
     है (छुपा) — innerText-based check झूठा positive देता है।
     getComputedStyle + offsetWidth से ही पकड़ो। */
  function isLoadingVisible() {
    try {
      var lb = document.getElementById('ur-loading-box');
      if (!lb) return false;
      var st = window.getComputedStyle ? window.getComputedStyle(lb) : null;
      if (!st) return lb.offsetWidth > 0;
      return lb.offsetWidth > 0 && st.display !== 'none' &&
             st.visibility !== 'hidden' &&
             parseFloat(st.opacity || '1') > 0.1;
    } catch (e) { return false; }
  }
  /* ★ TIER71 (v8 probe): result screen parse — Execute के बाद
     SAP हरे/लाल dots वाला log screen दिखाता है। Chrome/UI
     lines हटाकर गिनती + पहली error lines निकालो। */
  function parseResultScreen() {
    try {
      var b = document.body;
      var t = b && b.innerText ? String(b.innerText) : '';
      if (t.length < 100 || /select upload file/i.test(t)) return null;
      var lines = t.split('\\n');
      var chrome = /^(Menu|Exit|Save as|Get Variant|S4P|Client|User|Screen|Transaction|E2E Time|WebGUI|Emphasized|Previous Action|Next Action|Positive|Negative|To open|Press Enter|Split Button|To edit|To select|Arrow|System|300|4126|Log Off|Hold|Cancel|OK|\\d{2}\\.\\d{2}\\.\\d{4})/i;
      var ok = 0, err = 0, warn = 0, errs = [];
      for (var i = 0; i < lines.length; i++) {
        var ln = lines[i].replace(/^\\s+/, '').replace(/\\s+$/, '');
        if (!ln || ln.length < 4 || chrome.test(ln)) continue;
        if (/error|fail|invalid|reject|not found|cannot|future|denied|enter a measurement reading/i.test(ln)) {
          err++; if (errs.length < 10) errs.push(ln.slice(0, 150));
        } else if (/warning|skip|ignore/i.test(ln)) { warn++; }
        else if (/created|saved|uploaded|processed|success|records? inserted/i.test(ln)) { ok++; }
      }
      var errorIcons = document.querySelectorAll('[title="Error"]');
      if (errorIcons.length > err) err = errorIcons.length;
      /* counter line: 🟢 N (successes) 🔴 N (errors) 🟡 N (warnings) */
      var gn = t.match(/\ud83d\udfe2\s*(\d+)/);
      var rn = t.match(/\ud83d\udd34\s*(\d+)/);
      if (gn) { var g = parseInt(gn[1], 10); if (g > ok) ok = g; }
      if (rn) { var r2 = parseInt(rn[1], 10); if (r2 > err) err = r2; }
      var rc = t.match(/(\\d+)\\s*(?:records?|readings?|measuring\\s*points?|entries)/i);
      var pageCount = t.match(/\\bof\\s+(\\d+)\\b/i);
      var rec = rc ? rc[1] : (pageCount ? pageCount[1] : '');
      var counters = t.match(/(?:^|\\n)\\s*(\\d+)\\s*\\n\\s*(\\d+)\\s*\\n\\s*(\\d+)\\s*\\n\\s*(\\d+)\\s*\\n\\s*x\\s*\\n/);
      if(counters){var a=+counters[1],e=+counters[2],w=+counters[3],info=+counters[4];err=Math.max(err,a+e);warn=Math.max(warn,w);rec=String(a+e+w+info);}
      if (ok + err + warn === 0 && !rec) return null;
      return { ok: ok > 0 && err === 0, n: ok, err: err, warn: warn,
               errs: errs, rec: rec };
    } catch (e) { return null; }
  }
  /* ★ TIER70: multiple-logon popup (developer probe) — login के
     तुरंत बाद "Continue/Yes/OK" वाला dialog आ सकता है; न दबाएँ
     तो पूरा flow वहीं अटक जाता है। हर 6s एक कोशिश। */
  function dismissPopup() {
    var now = Date.now();
    if (now - S.popupAt < 6000) return false;
    S.popupAt = now;
    try {
      var cands = document.querySelectorAll(
        '[class*="Popup"],[role="dialog"],[id*="popup"],.urPopup,.lsDialog,[class*="Dialog"]');
      for (var i = 0; i < cands.length; i++) {
        var btns = cands[i].querySelectorAll('div,span,button,input,a');
        for (var j = 0; j < btns.length; j++) {
          var t = (btns[j].textContent || btns[j].value || '').trim();
          if (/^(continue|yes|ok)$/i.test(t)) {
            lsClick(btns[j]);
            S.popups++;
            post('POPUP', { btn: t, n: S.popups });
            return true;
          }
        }
      }
    } catch (e) {}
    return false;
  }
  function clickDialogConfirm() {
    /* ★ TIER63: LS filebrowser overlay ka confirm button. Pehle
       seedhe known IDs (SAP ITS filebrowser = Open/Upload), phir
       har dialog/container ke andar text-se — 'Open' TIER62 me
       regex se chhoota tha (ok|yes|upload|continue|start) aur
       filebrowser overlay kabhi confirm nahi hota tha. */
    try {
      var direct = document.getElementById('webgui_filebrowser_open') ||
                   document.getElementById('webgui_filebrowser_upload') ||
                   document.getElementById('webgui_filebrowser_ok') ||
                   document.getElementById('UpDownDialogChoose');
      if (direct) {
        if(direct.disabled||direct.getAttribute('aria-disabled')==='true'||isLoadingVisible())return false;
        if(S.confirmAt&&Date.now()-S.confirmAt<2500)return false;
        S.confirmAt=Date.now();
        if(CFG.nativeKeys)post('NATIVE_KEY',{key:'Tap',fieldId:direct.id});else lsClick(direct);
        post('FILE_CONFIRM',{});return true;
      }
      var dialogs = document.querySelectorAll(
        '[id*="filebrowser"],[class*="Dialog"],[class*="Popup"],.urPopup,[role="dialog"],.lsDialog');
      for (var i = 0; i < dialogs.length; i++) {
        var btns = dialogs[i].querySelectorAll('div,span,button,input,a');
        for (var j = 0; j < btns.length; j++) {
          var t = (btns[j].textContent || btns[j].value || '').trim();
          if (/^(ok|open|yes|upload(\\s+file)?|continue|start|choose|select(\\s+file)?)$/i.test(t)) {
            btns[j].click();
            return true;
          }
        }
      }
    } catch (e) {}
    return false;
  }
  function fileNameOk(v) {
    if (!/\\.txt/i.test(v)) return false;
    if (S.prePath !== null && v === S.prePath && S.injected) {
      /* अभी तक पुरानी value है — नई आने दो */
      return false;
    }
    return true;
  }

  /* ★ TIER65: login-attempt counter (sessionStorage) — force-fill
     के साथ wrong-password infinite loop न बने। SAP failed login
     पर logon page दोबारा serve करता है, fresh driver फिर fill+click
     करती — 3 attempts के बाद रुकके operator को बताओ। login
     success पर reset (tick में)। */
  function loginAttempts() {
    try { return parseInt(sessionStorage.getItem('kr_login_tries') || '0', 10) || 0; }
    catch (e) { return 0; }
  }
  function markLoginAttempt() {
    try { sessionStorage.setItem('kr_login_tries', String(loginAttempts() + 1)); } catch (e) {}
  }
  function resetLoginAttempts() {
    try { sessionStorage.removeItem('kr_login_tries'); } catch (e) {}
  }

  /* ★ TIER65: LS-framework "Press" के लिए पूरा mouse-sequence —
     SAP के custom buttons कुछ सिर्फ़ .click() पर चुपचाप ignore
     कर देते हैं (lsevents mousedown/mouseup माँगते हैं) */
  function lsClick(el) {
    if (!el) return false;
    try {
      var o = { bubbles: true, cancelable: true, view: window };
      try { el.dispatchEvent(new MouseEvent('mousedown', o)); } catch (e) {}
      try { el.dispatchEvent(new MouseEvent('mouseup', o)); } catch (e) {}
      try { el.click(); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }

  /* ★ TIER70: असली dblclick event — SAP के tree items click+click
     को हमेशा double-tap की तरह नहीं पहचानते (developer probe) */
  function lsDblclick(el) {
    if (!el) return false;
    try {
      var o = { bubbles: true, cancelable: true, view: window };
      try { el.dispatchEvent(new MouseEvent('mousedown', o)); } catch (e) {}
      try { el.dispatchEvent(new MouseEvent('mouseup', o)); } catch (e) {}
      try { el.dispatchEvent(new MouseEvent('dblclick', o)); } catch (e) {}
      try { el.click(); } catch (e) {}
      return true;
    } catch (e) { return false; }
  }
  /* --- actions --- */
  function fillLogin() {
    var u = q('#sap-user') || q('input[name="sap-user"]') ||
            q('input[name="user"]') || byText(/^user$/i, 'label');
    var p = loginForm();
    if (!u || !p) return false;

    /* ★ TIER65: 3 से ज़्यादा auto-attempts हो चुके — wrong
       password पर infinite fill-click loop से बचाव (हर page-reload
       पर fresh driver दौड़ी चलती है, counter ही ढुँढा लगाता है) */
    if (loginAttempts() >= 3) {
      post('LOGIN_FAIL', { tries: loginAttempts() });
      banner('⚠ Login कभी बार fail — password browser में देखकर खुद Log On दबाएँ', '#b91c1c');
      return false;
    }

    /* ★ TIER65 FORCE-FILL: browser autocomplete / stale session ने
       गलत value भरी हो सकती है — app credentials मौजूद हों तो
       ALWAYS overwrite (पुराना !u.value guard सिर्फ़ empty फ़ील्ड भरता था —
       junk value के साथ login fail हो जाता था; Puppeteer dump ने पुष्टि की) */
    var filled = false;
    if (CFG.user) {
      u.value = CFG.user;
      try { u.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      try { u.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      filled = true;
    }
    if (CFG.pass) {
      p.value = CFG.pass;
      try { p.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      try { p.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      filled = true;
    }
    var cl = q('#sap-client') || q('input[name="sap-client"]');
    if (cl && CFG.client) { cl.value = CFG.client; filled = true; }
    var lg = q('#sap-language') || q('input[name="sap-language"]');
    if (lg && !lg.value) { lg.value = 'EN'; }
    if (!filled) {
      /* कोई credentials नहीं मिले — operator खुद भरे */
      banner('🔐 User/Password browser में खुद भरें फिर Log On दबाएँ');
      return false;
    }

    /* ★ TIER65: असली logon DOM (Puppeteer dump 26-Sep) —
       "Log On" यहाँ <div id="LOGON_BUTTON" role="button"> है,
       input[type=submit] कभी नहीं होता। सीधे ID से पहले,
       LS "Press" के लिए पूरा mouse-sequence (lsClick)। */
    var btn = document.getElementById('LOGON_BUTTON') ||
              q('input[type="submit"]') || q('button[type="submit"]') ||
              byText(/^log\\s*on$/i, 'input,button,a,div,span');
    if (btn) {
      markLoginAttempt();
      lsClick(btn);
      S.submittedLogin = true;
      S.stage = 'LOGIN_WAIT';
      post('LOGIN_WAIT', { tries: loginAttempts() });
      banner('🔐 Login भरा — Log On दबाया जा रहा है…');
    } else {
      banner('🔐 Password भर दिया — Log On button दबाएँ');
    }
    return true;
  }

  /* ★ TIER65: upload-screen के radio buttons — SAP LS custom render
     में असले <input type=radio> नहीं होते। लेबल-टेक्स्ट से element
     ढूँढो, parents पर walk कर role=radio/button वाला clickable
     ancestor पर lsClick — "Measuring Point Reading" (अपलोड mode)
     + "Background" (processing mode), page-reload reset से बचाव */
  function radioByLabel(re) {
    var controls=uploadControls(), choices=[controls.measuring,controls.background,controls.format];
    for(var i=0;i<choices.length;i++)if(choices[i]&&re.test((choices[i].textContent||choices[i].getAttribute('aria-label')||'').trim()))return choices[i];
    return null;
  }
  function radioSelected(el) { return !!el && (el.checked === true || el.getAttribute('aria-checked') === 'true' || /(?:^|\\s)lsRadioButton--selected(?:$|\\s)/.test(el.className||'')); }
  function ensureUploadMode() {
    if(S.uploadModeClicked)return true;
    var controls=uploadControls();if(!controls.ready)return false;
    resetLoginAttempts();
    // These are SAP radio controls, never arbitrary button ancestors.
    if(!radioSelected(controls.measuring)){controls.measuring.click();return false;}
    if(!radioSelected(controls.background)){controls.background.click();return false;}
    S.uploadModeClicked=true;post('UPLOAD_MODE',{mp:true,bg:true});return true;
  }
  function fileInputEl() {
    var inp = document.getElementById('webgui_filebrowser_file_upload');
    if (!inp) {
      try {
        var list = document.querySelectorAll('input[type="file"]');
        for (var i = 0; i < list.length; i++) { inp = list[i]; break; }
      } catch (e) {}
    }
    return inp;
  }
  function injectFile() {
    var inp = fileInputEl();
    if (!inp) return false;
    if(CFG.nativeFile && !(inp.files && inp.files.length)){
      if(!S.nativeChooseAt){S.nativeChooseAt=Date.now();try{sessionStorage.setItem('kr_file_'+CFG.runId,CFG.filename)}catch(e){}if(!clickDialogConfirm())inp.click();post('FILE_WAIT',{filename:CFG.filename});}
      else if(Date.now()-S.nativeChooseAt>2500)clickDialogConfirm();
      if(Date.now()-S.nativeChooseAt>45000&&!S.manualFbPosted){S.stage='MANUAL_FALLBACK';S.manualFbPosted=true;post('MANUAL_FALLBACK',{hint:'SAP native file selection timed out'});}
      return true;
    }
    S.prePath = pathValue();
    S.fileAt = Date.now();
    try {
      if(!CFG.nativeFile){
        var dt = new DataTransfer();
        var f = new File([CFG.content], CFG.filename, { type: 'text/plain' });
        dt.items.add(f);
        inp.files = dt.files;
      }
      try { sessionStorage.setItem('kr_file_'+CFG.runId,CFG.filename); } catch(e){}
      if(!CFG.nativeFile){
        try { inp.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
        try { inp.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      }
      S.injected = true;
      uploadControlCache=null;
      post('FILE_WAIT', { filename: CFG.filename });
      banner('📤 ' + CFG.filename + ' भरी जा रही है…');
      // Confirm a ready file dialog immediately; do not wait for the path
      // field (which only reappears after this confirmation).
      if(!CFG.nativeFile)clickDialogConfirm();
      return true;
    } catch (e) {
      post('INJECT_ERROR', { error: String(e) });
      banner('⚠ फ़ाइल auto-भरने में दिक्कत — अपने हाथ से Select upload file दबाएँ', '#b91c1c');
      return false;
    }
  }
  function ensureFormat() {
    var el=uploadControls().format;
    if(!el){S.formatNotFound=true;return false;}
    S.formatNotFound=false;
    if(radioSelected(el)){S.formatClicked=true;return true;}
    if(S.formatAt&&Date.now()-S.formatAt<2400)return false;
    el.click();S.formatAt=Date.now();S.formatClicked=true;
    post('FORMAT',{found:true});return false;
  }
  function pressF4FileBrowser() {
    if (S.f4Tries >= 2) return false;
    var pf = pathField();
    if (!pf) return false;
    var now = Date.now();
    if (now - S.lastF4At < 9000) return false;
    S.lastF4At = now; S.f4Tries++;
    try { pf.focus(); } catch (e) {}
    if (CFG.nativeKeys) { post("NATIVE_KEY", {key:"F4",fieldId:pf.id}); return true; }
    var sent = false;
    var ke = { bubbles: true, cancelable: true, key: 'F4',
               code: 'F4', keyCode: 115, which: 115 };
    try { pf.dispatchEvent(new KeyboardEvent('keydown', ke)); sent = true; } catch (e) {}
    try { pf.dispatchEvent(new KeyboardEvent('keyup', ke)); } catch (e) {}
    post('F4', { tries: S.f4Tries });
    banner('⌨ F4 से SAP का file-picker खोल रहे हैं…');
    return sent;
  }
  /* ★ TIER70: browse icon दबाओ — developer probe: upload screen के
     initial load पर <input type=file> मौजूद नहीं होता; यह
     span#ls-inputfieldhelpbutton (\ud83d\udcc1) दबाने पर बनता है।
     उसके बाद injectFile() पुराना DataTransfer रास्ता लेती है। */
  function openFileBrowser() {
    if (S.browseTries >= 3) return false;
    var now = Date.now();
    if (now - S.lastBrowseAt < 10000) return false;
    S.lastBrowseAt = now; S.browseTries++;
    var icon = document.getElementById('ls-inputfieldhelpbutton');
    if (!icon) {
      try {
        var list = document.querySelectorAll('[id*="inputfieldhelpbutton"]');
        for (var i = 0; i < list.length; i++) { icon = list[i]; break; }
      } catch (e) {}
    }
    if (!icon) {
      var pf = pathField();
      if (pf && pf.parentElement) {
        try { icon = pf.parentElement.querySelector('[id*="inputfieldhelpbutton"],[title*="Browse"],[title*="Choose"],[title*="F4"]'); } catch (e) {}
      }
    }
    if (!icon) return false;
    lsClick(icon);
    post('BROWSE', { tries: S.browseTries });
    banner('📁 file-picker खोल रहे हैं…');
    return true;
  }
  function clickExecute() {
    var now = Date.now();
    if (S.execClicked || now - S.lastExecClick < 8000) return true;
    var b = execButton();
    if (!b) return false;
    S.lastExecClick = now;
    try { b.click(); S.execClicked = 1; markExecDone(); } catch (e) { return false; }
    post('EXEC', {});
    banner('⏳ Execute (F8) दबा दिया — SAP का जवाब आ रहा है…', '#1d4ed8');
    return true;
  }

  /* ★ TIER63: Easy Access पर favourite menu-item खुद खोलने की
     कोशिश — "Measuring Point & Counter Reading" text वाला tree
     element double-click. मिले तो upload screen सीधे खुल जाएगा;
     नहीं मिले तो पुराना manual banner ही रहेगा (operator खुद
     double-tap करेगा)। ज़्यादा-से-ज़्यादा 3 कोशिश (render देर
     से होती है), हर 5s पर एक। */
  /* ★ TIER70 STRATEGY 0 — OkCode field में असली T-Code (developer
     probe: ZPM_MEASPOINT_COUNT valid, ZPM_UPLOAD नहीं — 500)।
     Menu dblclick से कहीं ज़्यादा भरोसेमंद — field header में रहता
     है, tree-render का इंतज़ार नहीं। एक ही बार। */
  function tryOkCodeNav() {
    if (!CFG.navtcode || S.okCodeTries >= 3 || (S.okCodeAt && Date.now()-S.okCodeAt<12000)) return false;
    var f = document.getElementById('ToolbarOkCode');
    if (!f) {
      try {
        var list = document.querySelectorAll('input[name*="okcd"],input[id*="okcd"]');
        for (var i = 0; i < list.length; i++) { f = list[i]; break; }
      } catch (e) {}
    }
    if (!f) return false;
    // SAP responsive toolbar hides only the OkCode wrapper (display:none)
    // on the phone. A hidden input cannot own keyboard focus, so Enter was
    // going to the menu tree. Reveal this control before asking Android.
    revealCommandField(f);
    if (!f.getBoundingClientRect().width) { post('TCODE_HIDDEN', {}); return false; }
    S.okCodeTried = true; S.okCodeTries++; S.okCodeAt = Date.now();
    var command = CFG.navtcode.slice(0,2).toLowerCase() === '/n' ? CFG.navtcode : '/n' + CFG.navtcode;
    try {
      f.value = command;
      try { f.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
      try { f.dispatchEvent(new Event('change', { bubbles: true })); } catch (e) {}
      try { f.focus(); } catch (e) {}
      if (CFG.nativeKeys) { post("NATIVE_KEY", {key:"Enter",fieldId:f.id,value:command}); post("TCODE_NAV", {tcode:CFG.navtcode}); return true; }
      var ke = { bubbles: true, cancelable: true, key: 'Enter',
                 keyCode: 13, which: 13 };
      try { f.dispatchEvent(new KeyboardEvent('keydown', ke)); } catch (e) {}
      try { f.dispatchEvent(new KeyboardEvent('keyup', ke)); } catch (e) {}
      try { f.dispatchEvent(new KeyboardEvent('keypress', ke)); } catch (e) {}
      post('TCODE_NAV', { tcode: CFG.navtcode });
      banner('🧭 T-Code ' + CFG.navtcode + ' — upload screen खोल रहे हैं…', '#7c2d12');
      return true;
    } catch (e) { return false; }
  }

  /* ★ TIER63 → TIER70: favourite menu-item — अब innermost match +
     असली dblclick + 5 कोशिशें × 8s (developer probe: navigation
     intermittent — छोटी window में सारी कोशिशें render से पहले
     खत्म हो जाती थीं) */
  function tryEasyAccessNav() {
    if (S.navTries >= 5) return false;
    var now = Date.now();
    if (now - S.lastNavAt < 8000) return false;
    S.lastNavAt = now; S.navTries++;
    try {
      var el = byTextDeepest(/measuring\\s*point\\s*(&|and)?\\s*counter\\s*reading/i,
                      'span,div,td,a,label,li');
      if (!el) {
        post('EASY_ACCESS_NAV', { found: false, tries: S.navTries });
        return false;
      }
      var target = el;
      for (var k = 0; k < 6 && target && target !== document.body; k++) {
        var role = target.getAttribute && target.getAttribute('role');
        if (role === 'button' || role === 'link' || role === 'treeitem' ||
            /^(A|BUTTON)$/i.test(target.tagName || '')) break;
        target = target.parentElement;
      }
      var clickEl = el; // SAP needs the innermost exact menu text.
      lsDblclick(clickEl);
      setTimeout(function () { try { clickEl.click(); } catch (e) {} }, 350);
      post('EASY_ACCESS_NAV', { found: true, tries: S.navTries,
        text: (el.textContent || '').trim().slice(0, 60) });
      banner('🧭 menu-item मिला — खोल रहे हैं…', '#7c2d12');
      return true;
    } catch (e) { return false; }
  }

  /* --- main loop --- */
  var ticks = 0;
  var timer = setInterval(function () {
    ticks++;
    try { tick(); } catch (e) { /* जारी रखो */ }
    if (Date.now() - S.t0 > 10 * 60 * 1000) {
      clearInterval(timer);
      try { banner('⏱ समय समाप्त — browser बंद कर दोबारा try करें', '#b91c1c'); } catch (e) {}
    }
  }, 1200);

  function tick() {
    uploadControlCache=null;
    if(S.resetFailed||(S.resetRetryAt&&Date.now()<S.resetRetryAt))return;
    if(S.stage!=='RESULT_WAIT' && isLoadingVisible())return;
    // A logout attempt is not success. Wait for SAP's acknowledgement
    // before returning to login, including after a document reload.
    var resetAt=resetRequestedAt();
    if(CFG.sessionReset&&!resetDone()&&resetAt){
      var loggedOff=/you have been logged off|logoff successful/i.test(document.body&&document.body.innerText||'');
      if(loggedOff||loginForm()){
        var acknowledgement=loggedOff?'You have been logged off':'Login form after logout request';
        try { sessionStorage.setItem('kr_reset_'+CFG.runId,'1');sessionStorage.setItem('kr_reset_ack_'+CFG.runId,acknowledgement);sessionStorage.removeItem('kr_reset_pending_'+CFG.runId); } catch(e){}
        post('SESSION_RESET_DONE',{acknowledgement:acknowledgement});S.stage='BOOT';
        if(loggedOff){goBackToWebgui();return;}
      } else {
        if(Date.now()-resetAt>25000&&S.stage!=='SESSION_RESET_FAILED'){
          S.stage='SESSION_RESET_FAILED';post('SESSION_RESET_FAILED',{});
          banner('⚠ SAP logout की पुष्टि नहीं मिली — browser में जाँचकर दोबारा प्रयास करें।','#b91c1c');
        }
        return;
      }
    }
    // SAP can replace its login DOM without a top-level navigation. A driver
    // injected while the page was blank must reclassify when login appears.
    if(loginForm()&&S.stage!=='LOGIN'&&S.stage!=='LOGIN_WAIT'&&S.stage!=='LOGIN_FAIL'){
      S.stage='LOGIN';S.loginTicks=0;S.submittedLogin=false;S.formSubmitted=false;
      post('LOGIN',{});fillLogin();return;
    }
    // Refresh even when SAP opens directly on an authenticated upload form.
    // The run-scoped sessionStorage flag prevents repeated logout loops.
    if(CFG.sessionReset && !resetDone() && !loginForm() &&
       (hasUploadScreen() || document.getElementById('ToolbarOkCode'))){
      doSessionReset();return;
    }
    // Handle the file dialog before waiting for upload-form radios/path.
    // Those controls disappear while SAP's Open File page is displayed.
    if(S.stage!=='RESULT_WAIT'){
      var selectedForRun=false;
      try { selectedForRun=sessionStorage.getItem('kr_file_'+CFG.runId)===CFG.filename; } catch(e){}
      var readyWithFile=selectedForRun&&uploadControls().ready&&pathValue().toLowerCase().slice(-CFG.filename.length)===CFG.filename.toLowerCase();
      if(readyWithFile){S.injected=true;S.prePath=null;}
      else if(fileInputEl()){
        if(S.stage==='MANUAL_FALLBACK' && !(fileInputEl().files && fileInputEl().files.length))return;
        S.stage='UPLOAD_READY';
        if(!S.injected)injectFile();else clickDialogConfirm();
        return;
      }
      else if(document.getElementById('UpDownDialogChoose')&&(S.injected||selectedForRun)){
        S.injected=true;S.stage='UPLOAD_READY';clickDialogConfirm();return;
      }
    }
    if(uploadControls().variant && S.stage!=='RESULT_WAIT'){
      if(!S.variantAt){S.variantAt=Date.now();S.stage='EASY_ACCESS';S.easyAt=Date.now()-8000;post('VARIANT_SCREEN',{});banner('↩ Variant स्क्रीन खुली है — upload स्क्रीन पर लौट रहे हैं…','#7c2d12');}
      if(tryOkCodeNav())return;
      return;
    }
    S.variantAt=0;
    /* heartbeat — app-side stability-count के लिए + ★TIER63
       diagnostics: page पर क्या दिख रहा है (file-input, execute
       button, format, injection) — report में यही बताता है कि
       कहाँ अटके हैं */
    if (ticks % 3 === 0) {
      post(S.stage === 'BOOT' ? 'BOOT' : S.stage, {
        hb: true, url: String(location.href).slice(0, 90),
        msg: statusText(), path: pathValue().slice(0, 80),
        fi: hasUploadScreen(), eb: !!execButton(),
        inj: S.injected, fm: S.formatClicked && !S.formatNotFound });
    }

    /* stage transitions */
    if (S.stage === 'BOOT') {
      if (hasUploadScreen()) {
        /* पिछले इसी run में Execute दब चुका (page reload के बाद
           fresh driver) — दोबारा upload नहीं, सिर्फ़ status */
        if (execDoneFlag() === CFG.runId) {
          S.stage = 'RESULT_WAIT';
          banner('⏳ Execute हो चुका — SAP का status देख रहे हैं…', '#1d4ed8');
          post('RESULT_WAIT', { resumed: true });
          return;
        }
        /* already upload screen — file पहले से भरी? */
        if (!selectedForRun && fileNameOk(pathValue()) && S.prePath === null && /\\.txt/i.test(pathValue())) {
          S.prePath = pathValue();
          S.injected = false;
          /* पुरानी value — fresh inject ज़रूरी */
        }
        S.stage = 'UPLOAD_READY';
        banner('📤 upload screen मिला — फ़ाइल भरी जा रही है…');
        post('UPLOAD_READY', {});
      } else if (loginForm()) {
        S.stage = 'LOGIN';
        post('LOGIN', {});
        banner('🔐 SAP login भरा जा रहा है…');
        fillLogin();
      } else {
        /* ★ TIER72: logoff के बाद की page — वापस webgui URL पर
           (वहाँ login form मिलेगा → दूसरा login) */
        if (CFG.sessionReset && resetDone() && !backNavDone() && goBackToWebgui()) return;
        S.stage = 'EASY_ACCESS';
        S.easyAt = Date.now();
        post('EASY_ACCESS', {});
        banner('🧭 T-Code से upload screen खोल रहे हैं…', '#7c2d12');
      }
      return;
    }

    if (S.stage === 'LOGIN' || S.stage === 'LOGIN_WAIT' || S.stage === 'LOGIN_FAIL') {
      if (hasUploadScreen()) {
        /* ★ TIER65: login सफल — नया session के लिए counter reset */
        resetLoginAttempts();
        S.stage = 'UPLOAD_READY'; banner('✓ login हो गया'); post('UPLOAD_READY', {}); return;
      }
      if (!loginForm()) {
        /* login के बाद कोई सामान्य SAP screen — ★ TIER70: पहले
           multiple-logon popup हटाओ (developer probe), फिर nav */
        dismissPopup();
        resetLoginAttempts();
        S.stage = 'EASY_ACCESS';
        if (!S.easyAt) S.easyAt = Date.now();
        banner('🧭 T-Code से upload screen खोल रहे हैं…', '#7c2d12');
        post('EASY_ACCESS', {});
        return;
      }
      /* ★ TIER65: button-click चुप रहा हो (पेज़ page-reload नहीं हुआ
         — LS "Press" नहीं चला) तो classic form-POST fallback
         (XSRF token form में पहले से hidden है, POST साथ चला
         जाएगा) — मात्र एक बार, attempt-cap के अंदर */
      if (S.submittedLogin && !S.formSubmitted && S.loginTicks > 4 &&
          loginAttempts() < 3) {
        var lf = null;
        try {
          lf = (document.forms && (document.forms.loginForm ||
                document.forms['loginForm'])) ||
               document.getElementById('SL__FORM');
        } catch (e) {}
        if (lf && typeof lf.submit === 'function') {
          S.formSubmitted = true;
          markLoginAttempt();
          try { lf.submit(); } catch (e) {}
          banner('🔑 Log On button नहीं चला — form से submit कर रहे हैं…', '#1d4ed8');
          return;
        }
      }
      /* fields देर से render हुए हों तो एक बार और भरने की कोशिश */
      S.loginTicks++;
      if (!S.submittedLogin && S.loginTicks <= 3) fillLogin();
      if (S.submittedLogin && S.loginTicks > 8) {
        post('LOGIN_FAIL', {});
        banner('⚠ Login नहीं हुआ — password देखकर Log On दबाएँ', '#b91c1c');
      }
      return;
    }

    if (S.stage === 'EASY_ACCESS' || S.stage === 'UPLOAD_READY') {
      if (!hasUploadScreen()) {
        if (S.stage === 'UPLOAD_READY') S.stage = 'EASY_ACCESS';
        if (S.stage === 'EASY_ACCESS') {
          /* ★ TIER72: एक बार login→logout — दूसरे device का पुराना
             session साफ़, फिर ताज़ा login से upload (owner rule) */
          if (CFG.sessionReset && !resetDone()) { doSessionReset(); return; }
          /* ★ TIER70: popup हटाओ → OkCode T-Code (strategy 0) → 12s
             बाद menu dblclick fallback (developer probe: nav के लिए
             render-time दो, छोटी window में सब खत्म हो जाता था) */
          dismissPopup();
          if (Date.now() - S.easyAt < 8000) return; /* SAP login canvas needs at least 8s to bind controls. */
          if (tryOkCodeNav()) return;
          if (!S.okCodeAt || Date.now() - S.okCodeAt >= 12000) {
            tryEasyAccessNav();
          }
        }
        return;
      }
      if (S.stage === 'EASY_ACCESS') {
        S.stage = 'UPLOAD_READY';
        banner('📤 upload screen मिला');
        post('UPLOAD_READY', {});
      }
      /* ★ TIER65: पहले upload/processing-mode radios पक्का —
         फ़ाइल भरने से पहले (page-reload/session-reset पर
         ग़लत mode में upload होने से बचाव) */
      // SAP replaces the entire form with Open File, reinjecting a fresh
      // driver. Its radios return only after the file dialog is confirmed.
      if(uploadControls().ready && !ensureUploadMode())return;
      if (!S.injected) {
        /* ★ TIER71: F4 (v8 PROVEN) → 9s observation → browse icon
           fallback → manual। file input initial load पर नहीं
           होता — F4 दबाने पर SAP खुद बनाता है। */
        if (!fileInputEl()) {
          if (pressF4FileBrowser()) return;
          /* F4 के बाद कम-से-कम 9s रुको — SAP को input बनाने दो
             (v8: 1-3s लगते हैं); जल्दी browse दबाने से ग़लत menu
             खुल जाता है */
          if (S.lastF4At && Date.now() - S.lastF4At < 9000) return;
          // Unrelated SAP help/toolbar icons can open Variant or System Info.
          // After two targeted F4 requests, give a bounded manual fallback.
          if (S.f4Tries >= 2) S.browseTries = 3;
          if (S.f4Tries >= 2 && S.browseTries >= 3) {
            S.stage = 'MANUAL_FALLBACK';
            if (!S.manualFbPosted) {
              S.manualFbPosted = true;
              post('MANUAL_FALLBACK', { hint: 'Select upload file दबाएँ → Documents/KauriramSAP से .txt → Text(TAB) → Execute' });
            }
            banner('⚠ file-picker नहीं खुला — Select upload file दबाकर खुद चुनें', '#b91c1c');
          }
          return;
        }
        injectFile(); return;
      }
      if (fileNameOk(pathValue())) {
        if(!ensureFormat())return;
        /* ★ TIER63: Execute, format-radio के click के ~2.4s बाद ही —
           TIER62 में एक ही tick में दोनों दबते थे (SAP पुरानी
           format के साथ चल पड़ता था) */
        var fmtSettled = S.formatAt ? (Date.now() - S.formatAt >= 2400) : true;
        if (fmtSettled && clickExecute()) { S.stage = 'RESULT_WAIT'; }
      } else {
        clickDialogConfirm(); /* अगर कोई confirm modal / filebrowser
           overlay खुला हो (Open/Upload बटन) */
        if (S.injected && S.fileAt && Date.now() - S.fileAt > 45000) {
          S.injectFails = (S.injectFails || 0) + 1;
          if (S.injectFails >= 2) {
            post('INJECT_ERROR', { error: 'फ़ाइल field दो कोशिशों के बाद भी नहीं भरा' });
            banner('⚠ फ़ाइल field नहीं भरा — अपने हाथ से Select upload file दबाएँ', '#b91c1c');
            S.injected = false; /* दोबारा कोशिश रोको */
            S.stage = 'MANUAL_FALLBACK';
            if (!S.manualFbPosted) {
              S.manualFbPosted = true;
              post('MANUAL_FALLBACK', { hint: 'Select upload file → Documents/KauriramSAP से .txt → Text(TAB) → Execute' });
            }
          } else {
            /* एक बार और — नए सिरे से (SAP overlay का state बदलता है) */
            post('INJECT_RETRY', { attempt: S.injectFails });
            banner('↻ फ़ाइल दोबारा भरने की कोशिश…');
            S.injected = false; S.prePath = null; S.fileAt = 0;
          }
        }
      }
      return;
    }

    /* ★ TIER63: MANUAL_FALLBACK — auto छोड़ चुके, पर operator अभी भी
       उसी browser में manually कर रहा है। Result का इंतज़ार जारी:
       status में upload से जुड़ा नया text आ और stable रहा → RESULT। */
    if (S.stage === 'MANUAL_FALLBACK') {
      var stFb = statusText();
      if (stFb && /measur|upload|read|record|error|invalid|specif|saved|entr|line|file/i.test(stFb)) {
        if (stFb === S.lastMsg) { S.msgStable++; } else { S.lastMsg = stFb; S.msgStable = 0; }
        if (S.msgStable >= 3) {
          post('RESULT', { msg: stFb, ok: !/error|invalid|fail/i.test(stFb), count: resultCount() });
          banner('✅ ' + stFb, '#15803d');
          clearInterval(timer);
          return;
        }
      }
      return;
    }

    if (S.stage === 'RESULT_WAIT') {
      // The completed SAP log is authoritative. Its off-screen loading
      // placeholder can retain nonzero CSS dimensions on Android.
      if (/display logs/i.test(document.title || '')) {
        var finalLog = parseResultScreen();
        if(finalLog){
          var finalMsg = finalLog.ok ? (finalLog.rec || finalLog.n) + ' measurement documents created' : finalLog.err + ' error';
          post('RESULT',{msg:finalMsg,ok:finalLog.ok,count:String(finalLog.rec||finalLog.n||''),errs:finalLog.errs});
          banner((finalLog.ok?'✅ ':'⚠ ')+finalMsg,finalLog.ok?'#15803d':'#b91c1c');clearInterval(timer);return;
        }
      }
      /* ★ TIER71 (v8 probe): Execute के बाद SAP loading overlay
         (●●● + "Stop Application") दिखाता है — 1-5 मिनट चल सकता
         है (1336 records ≈ 224s)। Overlay के दौरान stale status
         कभी "नतीजा" नहीं बन सकता। */
      if (isLoadingVisible()) {
        S.loadingSeen = true; S.loadingGoneAt = 0;
        if (Date.now() - S.lastProcAt >= 15000) {
          S.lastProcAt = Date.now();
          var secs = Math.round((Date.now() - S.lastExecClick) / 1000);
          post('PROCESSING', { sec: secs });
          banner('⏳ SAP upload process कर रहा है (' + secs + 's)…', '#1d4ed8');
        }
        return;
      }
      if (S.loadingSeen && !S.loadingGoneAt) S.loadingGoneAt = Date.now();
      {
        /* overlay गया → result screen की पहचान (🟢/🔴 lines) */
        var pr = parseResultScreen();
        if (pr) {
          var pmsg = (pr.n ? (pr.ok && pr.rec ? pr.rec : pr.n) + ' measurement documents created' : 'result screen') +
                     (pr.err ? ' — ' + pr.err + ' error' : '');
          post('RESULT', { msg: pmsg, ok: pr.ok,
                           count: String(pr.rec || pr.n || ''),
                           errs: pr.errs });
          banner(pr.ok ? '✅ ' + pmsg : '⚠ ' + pmsg,
                 pr.ok ? '#15803d' : '#b91c1c');
          clearInterval(timer);
          return;
        }
        if (S.loadingSeen && Date.now() - S.loadingGoneAt < 8000) return; /* settle */
      }
      var st = statusText();
      /* ★ TIER70: Execute के 10s तक पुराना status stable भी हो तो
         नतीजा न मानो (developer probe: SAP को process करने का
         समय चाहिए; stale message पहले stable हो जाता था) */
      var quiet = !S.lastExecClick || (Date.now() - S.lastExecClick >= 10000);
      if (st && st === S.lastMsg) { S.msgStable++; } else { S.lastMsg = st; S.msgStable = 0; }
      if (st && quiet && S.msgStable >= 2 && /created|successfully|records? inserted|error|invalid|cannot|future|denied/i.test(st)) {
        post('RESULT', { msg: st, ok: !/error|invalid|fail|cannot|future|denied/i.test(st), count: resultCount() });
        banner('✅ ' + st, '#15803d');
        clearInterval(timer);
        return;
      }
      /* page reload से driver fresh चल रही है और result screen
         पर हैं (file input गायब) — app-side AFTER_EXEC संभालेगा */
      if (!hasUploadScreen() && st && /created|successfully|records? inserted|error|invalid|cannot|future|denied/i.test(st)) {
        post('AFTER_EXEC', { msg: st });
        clearInterval(timer);
        return;
      }
      if (Date.now() - S.lastExecClick > 8 * 60 * 1000) {
        post('RESULT_TIMEOUT', {});
        banner('⏱ SAP का जवाब नहीं आया — screen खुद जाँच लें', '#b91c1c');
        clearInterval(timer);
      }
      return;
    }
  }

  banner('⚡ Kauriram Auto-Upload शुरू — ' + CFG.filename);
  post('BOOT', { hb: false, url: String(location.href).slice(0, 90) });
  /* तुरंत एक tick — 1.2s इंतज़ार किए बिना classify हो जाए */
  try { tick(); } catch (e) {}
  return 'driver-started';
})();`;
}

/* ------------------------------------------------------------
   2. Message parse (pure — Node-testable)
   ------------------------------------------------------------ */

/**
 * webview event → {type, stage, detail} | null
 * @param {*} ev addListener('messageFromWebview') का event
 */
export function parseWebguiAutoEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const d = ev.type === MSG_TYPE ? ev
    : (ev.detail && ev.detail.type === MSG_TYPE ? ev.detail : null);
  if (!d) return null;
  return { stage: String(d.stage || ''), detail: d.detail || {} };
}
export function verifySapResultCount(text,detail,sawExec){
 const expected=String(text||'').trimEnd().split(/\r?\n/).slice(1).filter(line=>{const c=line.split('\t');return c.length===11&&/^\d+$/.test(c[0])}).length;
 if(!expected)return {verified:false,expected:0,actual:null};
 const raw=String(detail?.count||'').replace(/,/g,''),actual=/^\d+$/.test(raw)?Number(raw):null;
 return {verified:!!sawExec&&actual===expected,expected,actual};
}

/* ------------------------------------------------------------
   3. CONTROLLER — browser खोलो, driver inject करो, सुनो
   ------------------------------------------------------------ */

/**
 * One-tap auto-upload चलाओ।
 * @param {object} opts
 *   filename, text — .txt जो upload करनी है
 *   user, pass     — SAP station login (sapLogin से)
 *   client, tcode  — WebGUI prefs
 *   onProgress     — (label, info) => void  (हर stage पर)
 *   onDone         — ({ok, cancelled, message}) => void (optional)
 * @returns {Promise<{ok:boolean, cancelled?:boolean, message:string}>}
 */
/* ★ TIER72: चालू run का handle — UI से रोकने के लिए (12+ घंटे
   लटके upload का इलाज: background में WebView के timers freeze
   हो जाते हैं और promise कभी resolve नहीं होता; wall-clock guard
   या operator का ⏹ बटन यहीं से रोकता है) */
let ACTIVE_RUN = null;
export function cancelWebguiAutoUpload(reason = '⏹ auto-upload रोक दिया गया') {
  const run = ACTIVE_RUN;
  if (run && typeof run.finish === 'function') {
    try { run.finish({ ok: false, cancelled: true, message: reason }); } catch (e) { /* already finished */ }
    return true;
  }
  return false;
}

export async function startWebguiAutoUpload(opts = {}) {
  const {
    filename, text, user = '', pass = '', client = '300', tcode = '',
    sessionReset = true,
    onProgress = () => {}, onDone = () => {},
  } = opts;
  /* ★ TIER70: driver का navigation T-Code — operator pref, वरना
     असली upload transaction (developer Playwright probe Oct-2026:
     ZPM_UPLOAD अमान्य/500, ZPM_MEASPOINT_COUNT valid) */
  const savedTcode = String(tcode || '').trim().toUpperCase();
  const navTcode = savedTcode && savedTcode !== 'ZPM_UPLOAD' ? savedTcode : SAP_UPLOAD_TCODE;

  if (!filename || typeof text !== 'string' || !text.length) {
    return { ok: false, message: 'filename/text ज़रूरी है' };
  }

  try{assertErpTextCurrentLimit(text)}catch(e){return {ok:false,message:e.message}}
  if (!verifySapResultCount(text,{},false).expected) return {ok:false,message:'SAP TXT में वैध 11-column reading rows नहीं मिलीं। फ़ाइल दोबारा बनाएँ।'};

  /* web preview में browser खुल जाएगा पर plugin नहीं होगा — honest
     fail-fast (Node tests में window नहीं होता, वहाँ यह guard skip
     होकर mock-plugin flow चलता है) */
  if (typeof window !== 'undefined' && window.Capacitor &&
      !window.Capacitor.isNativePlatform?.()) {
    return { ok: false, message: 'Auto-Upload सिर्फ़ Android app में चलता है — यह web preview है' };
  }

  const url = buildWebguiUrl({ tcode, client: client || '300' });

  const InAppBrowser = (await loadInAppBrowser())?.plugin;
  if (!InAppBrowser) {
    /* ★ TIER63: plugin न मिले तो कम-से-कम system Chrome तो खोलो —
       operator वहीं manually कर सकता है (file पहले से Documents में) */
    try { if (typeof window !== 'undefined') window.open(url, '_blank', 'noopener'); } catch { /* non-fatal */ }
    return {
      ok: false,
      message: '⚠ app के अंदर का browser इस बार नहीं खुला — Chrome में खोल दिया। वहीं login करके file Documents/KauriramSAP से चुनें।',
    };
  }

  /* हर auto-upload run का unique id — page-reload के बाद fresh driver
     पहचाने कि Execute इसी run में दब चुका है (double-upload रोकना) */
  await stopLastValuesNavigation();
  const runId = `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const t0 = Date.now(); /* ★ TIER72: wall-clock belt */
  const nativeFile = typeof globalThis.Capacitor?.nativePromise==='function';
  const driverCode = buildDriverCode({ filename, text, user, pass, client: client || '300', runId, navtcode: navTcode, sessionReset, nativeKeys: true, nativeFile });
  const log = (stage, extra) => {
    const label = WEBGUI_AUTO_STAGE_LABELS[stage] || stage;
    // Persist a bounded, non-secret stage trail across the browser dialog.
    // Credentials, transaction command values and session URLs are excluded.
    try {const prior=JSON.parse(localStorage.getItem('kauriram_sap_auto_last')||'null');const safe={};for(const k of ['msg','path','fi','eb','inj','fm','key','sent','fieldId','fieldPrepared','expectedRows','successes','errors'])if(extra?.[k]!==undefined)safe[k]=extra[k];localStorage.setItem('kauriram_sap_auto_last',JSON.stringify({runId,filename,events:[...(prior?.runId===runId?prior.events:[]).slice(-99),{at:Date.now(),stage,...safe}]}));}catch{/* diagnostics never block upload */}
    onProgress(label, { stage, ...(extra || {}) });
  };

  let finished = false;
  let execAt = 0;
  let lastMsg = '';
  let msgStable = 0;
  let msgListener = null, closeListener = null, loadListener = null;
  let overallTimer = null, resultTimer = null, reinjectTimer = null;
  let sawExec = false;

  const cleanup = async () => {
    if(nativeFile)try{await globalThis.Capacitor.nativePromise('InAppBrowser','clearSapUploadFile',{})}catch{/* old bridge */}
    if (overallTimer) clearTimeout(overallTimer);
    if (resultTimer) clearTimeout(resultTimer);
    if (reinjectTimer) clearInterval(reinjectTimer);
    for (const l of [msgListener, closeListener, loadListener]) {
      if (l) { try { await l.remove(); } catch { /* already removed */ } }
    }
    msgListener = closeListener = loadListener = null;
  };

  return new Promise(async (resolve) => {
    const finish = async (result) => {
      if (finished) return;
      finished = true;
      if (ACTIVE_RUN && ACTIVE_RUN.finish === finish) ACTIVE_RUN = null;
      await cleanup();
      if(result.ok&&!result.cancelled&&sawExec)try{await scheduleLastValuesNavigation(InAppBrowser,{text,filename})}catch(e){log('LAST_VALUES_UNAVAILABLE',{msg:e.message})}
      onDone(result);
      resolve(result);
    };
    /* ★ TIER72: यह run अब रोका जा सकता है */
    ACTIVE_RUN = { finish };

    overallTimer = setTimeout(() => {
      finish({ ok: false, cancelled: true, message: '⏱ समय समाप्त (8 मिनट) — दोबारा try करें' });
    }, OVERALL_TIMEOUT_MS);

    try {
      if(nativeFile)await globalThis.Capacitor.nativePromise('InAppBrowser','stageSapUploadFile',{filename,text});
      let openTimer;
      try { await Promise.race([InAppBrowser.openWebView({
        url,
        toolbarType: 'navigation',
        backgroundColor: 'white',
        toolbarColor: '#0f766e',
        toolbarTextColor: '#ffffff',
        isPresentAfterPageLoad: false,
        ignoreUntrustedSSLError: true,   /* ★ TIER82: SAP का cert untrusted — बिना इसके page silently block */
      }), new Promise((_, reject) => {
        openTimer = setTimeout(() => reject(new Error('WebGUI browser 12s में नहीं खुला')), 12000);
      })]); } finally { clearTimeout(openTimer); }
    } catch (e) {
      /* ★ TIER63: inappbrowser fail → कम-से-कम system Chrome —
         operator वहीं manually कर सकता है */
      try { window.open(url, '_blank', 'noopener'); } catch { /* non-fatal */ }
      finish({ ok: false, message: `Browser नहीं खुला (${e?.message || e}) — Chrome में खोल दिया, वहीं अपने हाथ से करें।` });
      return;
    }
    log('OPENING');

    /* user ने browser बंद किया */
    try {
      closeListener = await InAppBrowser.addListener('closeEvent', () => {
        finish(finished ? { ok: true, message: 'browser बंद कर दिया गया' }
          : { ok: false, cancelled: true, message: 'browser बंद कर दिया गया — अधूरा रहा' });
      });
    } catch { /* optional */ }

    /* हर page load पर driver दोबारा inject (SPA round-trips
       पर guard ही बचाता है, full reload पर यह event चलता है) */
    const inject = async () => {
      try { await InAppBrowser.executeScript({ code: driverCode }); } catch (e) {
        console.warn('[sapWebguiAuto] inject failed:', e?.message || e);
      }
    };
    try {
      loadListener = await InAppBrowser.addListener('browserPageLoaded', () => { inject(); });
    } catch { /* optional */ }

    /* safety-net: interval reinject — guard duplicate रोकता है */
    reinjectTimer = setInterval(() => { inject(); }, 6000);
    setTimeout(() => { inject(); }, 1500);
    setTimeout(() => { inject(); }, 4000);

    /* driver के messages */
    try {
      msgListener = await InAppBrowser.addListener('messageFromWebview', async (ev) => {
        const m = parseWebguiAutoEvent(ev);
        if (!m) return;
        /* ★ TIER72: wall-clock belt — background-freeze से जागने पर
           पुराना run तुरंत खत्म (overallTimer देर से जागता है) */
        if (Date.now() - t0 > OVERALL_TIMEOUT_MS) {
          finish({ ok: false, cancelled: true, message: '⏱ समय समाप्त — browser में screen खुद जाँच लें (शायद पूरा हो गया हो)' });
          return;
        }
        const { stage, detail } = m;
        if (stage === 'SESSION_RESET_FAILED') {
          log(stage, detail);
          finish({ ok: false, message: 'SAP logout की पुष्टि नहीं मिली। WebGUI में session जाँचकर फिर Auto-Upload चलाएँ; फ़ाइल execute नहीं की गई।' });
          return;
        }
        if (stage === 'NATIVE_KEY') {
          const retryKey=async()=>{try{await InAppBrowser.executeScript({code:`window.__KAURIRAM_NATIVE_KEY_FAILURE__?.(${JSON.stringify(detail?.key)},${JSON.stringify(detail?.fieldId)},${JSON.stringify(detail?.value)})`})}catch{}};
          try {const args={key:detail?.key,fieldId:detail?.fieldId,value:detail?.value};const bridge=globalThis.Capacitor;const sent=typeof bridge?.nativePromise==='function'?await bridge.nativePromise('InAppBrowser','sendSapKey',args):await InAppBrowser.sendSapKey(args);log('NATIVE_KEY_SENT',{key:detail?.key,fieldId:detail?.fieldId,sent:!!sent?.sent,fieldPrepared:!!sent?.fieldPrepared});if(!sent?.sent)await retryKey();} catch(e) { log('NATIVE_KEY_ERROR',{msg:e.message});await retryKey(); }
          return;
        }

        if ((stage === 'EXEC'||stage==='RESULT_WAIT'&&detail?.resumed) && !sawExec) {
          sawExec = true;
          execAt = Date.now();
          resultTimer = setTimeout(() => {
            finish({
              ok: false,
              message: '⏳ Execute के बाद 8 मिनट में SAP का संदेश नहीं मिला — ' +
                       'browser में screen खुद जाँचें (शायद upload हो गया हो)',
            });
          }, RESULT_TIMEOUT_MS);
        }

        if (stage === 'RESULT') {
          const verified=verifySapResultCount(text,detail,sawExec);
          if(!verified.verified){log('RESULT_UNVERIFIED',{msg:`SAP count ${verified.actual??'?'} / file ${verified.expected}; waiting for this upload's result.`});if(sawExec&&verified.actual!==null)finish({ok:false,message:`SAP की result count (${verified.actual}) फ़ाइल की ${verified.expected} readings से अलग है। सफल चिह्न नहीं लगाया गया; result log जाँचें।`});return;}
          const t = String(detail?.msg || '').trim();
          /* ★ TIER70: SAP के status में गिनती नहीं थी और screen पर
             मिली ("N records…") तो जोड़ दो — report में दिखेगी */
          const n = String(detail?.count || '').trim();
          const cnt = n && !t.includes(n) ? ` (${n} readings)` : '';
          /* ★ TIER71: result-screen की लाल lines (v8 parse) —
             operator को एक नज़र में पता चले क्या fail हुआ */
          const errs = Array.isArray(detail?.errs) ? detail.errs.filter(Boolean) : [];
          const errTxt = errs.length
            ? ` — ⚠ ${errs.length} error: ${errs.slice(0, 3).join(' | ').slice(0, 220)}` : '';
          finish({
            ok: !!detail?.ok && !errTxt && /created|success|uploaded|processed|records? inserted/i.test(t) && !/error|invalid|fail|cannot|future|denied/i.test(t),
            sapConfirmed:verified.verified, readingCount:verified.actual,
            message: t ? `SAP: ${t}${cnt}${errTxt}` : ('upload पूरा हुआ (SAP संदेश खाली था)' + errTxt),
          });
          return;
        }

        if (stage === 'RESULT_TIMEOUT' || stage === 'INJECT_ERROR') {
          finish({
            ok: false,
            message: stage === 'INJECT_ERROR'
              ? `⚠ फ़ाइल auto-भरने में दिक्कत: ${detail?.error || 'अनजान'} — browser में अपने हाथ से Select upload file → Documents/KauriramSAP से .txt चुनें`
              : '⏳ SAP का जवाब नहीं आया — screen खुद जाँचें',
          });
          return;
        }

        /* heartbeat stability — RESULT/AFTER_EXEC का विकल्प */
        if (detail?.hb && typeof detail.msg === 'string' && detail.msg) {
          if (detail.msg === lastMsg) msgStable++; else { lastMsg = detail.msg; msgStable = 0; }
          if ((sawExec || stage === 'AFTER_EXEC') && msgStable >= HB_STABLE_FOR_FINISH && /error|invalid|fail|cannot|future|denied/i.test(detail.msg)) {
            finish({
              ok: false,
              message: `SAP: ${detail.msg}`,
            });
            return;
          }
        }

        if (stage === 'AFTER_EXEC' && detail?.msg && /created|successfully|records? inserted|error|invalid|fail|cannot|future|denied/i.test(detail.msg)) {
          if(!/error|invalid|fail|cannot|future|denied/i.test(detail.msg)&&!verifySapResultCount(text,detail,sawExec).verified){log(stage,detail);return;}
          finish({
            ok: /created|successfully|records? inserted/i.test(detail.msg) && !/error|invalid|fail|cannot|future|denied/i.test(detail.msg),
            sapConfirmed:verifySapResultCount(text,detail,sawExec).verified, readingCount:verifySapResultCount(text,detail,sawExec).actual,
            message: `SAP: ${detail.msg}`,
          });
          return;
        }

        log(stage, detail);
      });
    } catch (e) {
      finish({ ok: false, message: `messageFromWebview listener नहीं लगा: ${e?.message || e}` });
    }
  });
}

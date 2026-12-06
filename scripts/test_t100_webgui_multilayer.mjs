#!/usr/bin/env node
/* ============================================================
   T100 — WEBGUI MULTI-LAYER CHAIN (v1.3.44)
   ------------------------------------------------------------
   जड़-कारण (owner video: "25 सेकंड इंतज़ार के बाद भी कुछ भी एक्शन
   नहीं"): @capgo/inappbrowser 6.15.0 में openWebView का promise
   केवल onPageFinished पर resolve होता है (isPresentAfterPageLoad:true
   होने पर) — SAP की भारी page पर हमेशा pending; उसके बाद close()/open()
   के unbounded await भी hang → दोनों बटन डेड।

   इस suite का काम:
     1. हर रास्ता bounded है — closeWebView hang तो भी fallback चले
     2. Chrome बटन कभी openWebView में नहीं गिरता (source pin)
     3. openInChromeTab के तीनों स्तर source में सही क्रम में मौजूद
     4. UI: 🔗 लिंक कॉपी बटन + नए toasts
     5. Auto-update: Settings बटन ↔ AutoUpdater event-bridge
     6. version pins 1.3.44 / vc51 + @capacitor/browser dependency
   ============================================================ */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const {
  SAP_WEBGUI_BASE,
  openInappBrowser, openWebgui, WEBGUI_OPEN_TIMEOUT_MS,
} = await import('../src/lib/sapWebgui.js');

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};
const atest = (name, fn) =>
  fn().then(() => { passed++; console.log(`  ✓ ${name}`); })
    .catch((e) => { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; });

/* ── 1. bounded close — hang करता closeWebView भी fallback नहीं रोकेगा ── */
console.log('T100 — bounded close (जड़-गाँठ का इलाज)');
await atest('closeWebView hang (never settles) → फिर भी external fallback पूरा चले', async () => {
  const t0 = Date.now();
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: () => new Promise(() => { /* hang */ }),
    closeWebView: () => new Promise(() => { /* यह भी hang — पुराने build में यहीं सब मरता था */ }),
    openExternal: () => ({ ok: true, method: 'test' }),
    timeoutMs: 80,
  });
  const ms = Date.now() - t0;
  assert.ok(r.ok && r.method === 'external', JSON.stringify(r));
  assert.ok(ms < 4000, `close का bound नहीं कटा (${ms}ms — 2.5s race नहीं लगा)`);
  assert.ok(/app-browser/.test(r.fallbackReason || ''), r.fallbackReason);
});
await atest('openExternal खुद throw करे → भी crash नहीं, ईमानदार ok:false', async () => {
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: async () => { throw new Error('boom'); },
    openExternal: async () => { throw new Error('ext-crash'); },
    timeoutMs: 5000,
  });
  assert.ok(!r.ok, JSON.stringify(r));
  assert.ok(/boom/.test(r.error) && /ext-crash/.test(r.error), r.error);
});
check('timeout pin: 12s (T100)', () => {
  assert.equal(WEBGUI_OPEN_TIMEOUT_MS, 12000);
});

/* ── 2. Chrome बटन कभी openWebView में नहीं गिरता ───────────── */
console.log('T100 — Chrome बटन plugin-independent');
await atest('openWebgui(external) web-path: window.open sync जाते ही ok', async () => {
  let opened = null;
  globalThis.window = { open: (u) => { opened = u; return { ok: 1 }; } };
  try {
    const r = await openWebgui({ browser: 'external', tcode: 'ZPM_MEASPOINT_COUNT', client: '300' });
    assert.ok(r.ok && r.method === 'external', JSON.stringify(r));
    assert.equal(opened, r.url);
    assert.ok(!('fallbackReason' in r), 'web-path में fallbackReason नहीं होना चाहिए');
  } finally { delete globalThis.window; }
});

/* ── 3. openInChromeTab — तीन स्तर, सही क्रम ──────────────────── */
console.log('T100 — तीन-स्तरीय chain (source pins)');
check('स्तर 1: @capacitor/browser (official) सबसे पहले', () => {
  const src = read('src/lib/sapWebgui.js');
  const iCap = src.indexOf("await import('@capacitor/browser')");
  const iCapgo = src.indexOf('await loadInAppBrowser()');
  const iWin = src.indexOf("window.open(url, '_blank', 'noopener')");
  assert.ok(iCap > 0, '@capacitor/browser import गायब');
  assert.ok(iCapgo > iCap, 'capgo स्तर capacitor-browser के बाद हो');
  assert.ok(iWin > iCapgo, 'window.open आख़िरी हो');
});
check('withTimeout helper हर रास्ते में (unbounded await गायब)', () => {
  const src = read('src/lib/sapWebgui.js');
  assert.ok(/function withTimeout/.test(src), 'withTimeout helper गायब');
  assert.ok(/withTimeout\(\(\) => Browser\.open/.test(src), 'Browser.open unbounded है');
  assert.ok(/withTimeout\(\(\) => inapp\.open/.test(src), 'capgo open unbounded है');
  assert.ok(/withTimeout\(closeWebView, 2500/.test(src), 'stale-close 2.5s bound गायब');
});
check('isPresentAfterPageLoad: false (manual path) + auto path अपरिवर्तित', () => {
  const w = read('src/lib/sapWebgui.js');
  const iCall = w.indexOf('call({');
  const iFlag = w.indexOf('isPresentAfterPageLoad: false', iCall);
  assert.ok(iFlag > 0 && iFlag < iCall + 900, 'manual openWebView call में false गायब');
  const a = read('src/lib/sapWebguiAuto.js');
  assert.ok(/isPresentAfterPageLoad:\s*!1|isPresentAfterPageLoad:\s*false/.test(a),
    'auto-upload path का !1 (by-design) बदल गया');
});
check('openWebgui external-branch: openInChromeTab से return — openWebView में fall-through नहीं', () => {
  const src = read('src/lib/sapWebgui.js');
  const iExt = src.indexOf("browser === 'external'");
  const block = src.slice(iExt, iExt + 1200);
  assert.ok(/await openInChromeTab\(url\)/.test(block), 'external branch openInChromeTab call गायब');
  assert.ok(!/openSystemChrome/.test(src), 'पुराना openSystemChrome अब भी बचा है (हटाना था)');
});

/* ── 4. UI — 🔗 लिंक कॉपी + नए toasts ─────────────────────────── */
console.log('T100 — UI (ErpUpload)');
check('🔗 लिंक कॉपी बटन + copyWebguiLink (clipboard + execCommand fallback)', () => {
  const src = read('src/components/ErpUpload.jsx');
  assert.ok(/const copyWebguiLink/.test(src), 'copyWebguiLink गायब');
  assert.ok(/navigator\.clipboard\?\.writeText/.test(src) || /navigator\.clipboard\.\w+/.test(src), 'clipboard API गायब');
  assert.ok(/execCommand\('copy'\)/.test(src), 'execCommand fallback गायब');
  assert.ok(/🔗 लिंक कॉपी/.test(src), 'बटन label गायब');
  assert.ok(/buildWebguiUrl\(\{ tcode: webguiPrefs\.tcode/.test(src), 'URL builder से लिंक नहीं बनता');
});
check('नए toasts: ब्राउज़र खोल रहा है / खुल गया / white screen 10–60s / लिंक-कॉपी रास्ता', () => {
  const src = read('src/components/ErpUpload.jsx');
  assert.ok(src.includes('ब्राउज़र खोल रहा है'));
  assert.ok(src.includes('ब्राउज़र खुल गया'));
  assert.ok(src.includes('white screen दिख सकती है'));
  assert.ok(src.includes('लिंक कॉपी करके Chrome में paste करें'));
});
check('operator guide (SAP_WEBGUI_STEPS) का पहला step नए व्यवहार पर', () => {
  const src = read('src/lib/sapWebgui.js');
  assert.ok(/दबाते ही app के अंदर browser खुल जाएगा/.test(src), 'नया step-1 text गायब');
  assert.ok(/10–60 second रुकें/.test(src), 'धैर्य-सीमा टेक्स्ट गायब');
  assert.ok(!/10–25 second रुकें/.test(src), 'पुराना T99 टेक्स्ट अब भी बचा है');
});

/* ── 5. Auto-update event-bridge (Settings ↔ AutoUpdater) ────── */
console.log('T100 — ऑटो-अपडेट bridge');
check('AutoUpdater: update-check सुनता है + update-status भेजता है', () => {
  const src = read('src/components/AutoUpdater.jsx');
  assert.ok(/addEventListener\('kauriram:update-check'/.test(src), 'check listener गायब');
  assert.ok(/dispatchEvent\(new CustomEvent\('kauriram:update-status'/.test(src), 'status broadcast गायब');
  assert.ok(/status\.hasUpdate/.test(src) && /status\.currentVersion/.test(src), 'status object नहीं बनता');
});
check('Settings: 🔄 अभी जाँचें बटन + failsafe + नतीजा line', () => {
  const src = read('src/components/Settings.jsx');
  assert.ok(/checkAppUpdate/.test(src) && /kauriram:update-check/.test(src), 'check dispatch गायब');
  assert.ok(/kauriram:update-status/.test(src), 'status listener गायब');
  assert.ok(/अभी जाँचें/.test(src), 'बटन label गायब');
  assert.ok(/आप latest version/.test(src), 'up-to-date संदेश गायब');
  assert.ok(/Install unknown apps/.test(src), 'install-permission hint गायब');
});
check('Settings card शीर्षक ऑटो-अपडेट साफ़ बताए', () => {
  const src = read('src/components/Settings.jsx');
  assert.ok(/App Update \(ऑटो-अपडेट\)/.test(src), 'card heading गायब');
});

/* ── 6. version + dependency pins ─────────────────────────────── */
console.log('T100 — version pins');
check('package.json 1.3.44 + @capacitor/browser dependency', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.strictEqual(pkg.version, '1.3.44');
  assert.ok(pkg.dependencies['@capacitor/browser'], 'dependency गायब — cap sync इसके बिना plugin native नहीं जुड़ेगा');
});
check('gradle vc51 / 1.3.44', () => {
  const gradle = read('android/app/build.gradle');
  assert.ok(/versionCode 51/.test(gradle));
  assert.ok(/versionName "1\.3\.44"/.test(gradle));
});
check('capacitor.plugins.json में browser-plugin प्रविष्टि (cap sync बाद) — build से पहले', () => {
  const pj = read('android/app/src/main/assets/capacitor.plugins.json');
  assert.ok(/capacitor\/browser/.test(pj) || /capacitor-browser/.test(pj),
    '⚠ capacitor.plugins.json में @capacitor/browser नहीं — build से पहले npx cap sync android चलाना ज़रूरी');
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);

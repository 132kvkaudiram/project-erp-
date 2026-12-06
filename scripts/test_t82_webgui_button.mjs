// TIER82 — "WebGUI खोलें" button reliability tests
// Run: node scripts/test_t82_webgui_button.mjs
//
// Owner report: "Upload to ERP सेक्शन में WebGUI खोले बटन काम नहीं करता —
// click पर कोई एक्शन नहीं होता।"
//
// Root causes covered here:
//   (a) SAP dashboard का certificate untrusted है — @capgo/inappbrowser
//       में ignoreUntrustedSSLError default false → WebView page को
//       SILENTLY block करता था → white-on-white blank screen।
//   (b) कोई feedback नहीं था — plugin hang/reject पर बटन dead लगता था।
//   (c) saved tcode में invalid chars हों तो buildWebguiUrl throw करता था।
// Fix: openInappBrowser() defensive chain — cert-flag + 10s timeout-race +
// Chrome fallback + honest result shape; prefs sanitize; UI toasts।
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const {
  SAP_WEBGUI_BASE,
  buildWebguiUrl, loadWebguiPrefs, saveWebguiPrefs,
  openInappBrowser, openWebgui, WEBGUI_OPEN_TIMEOUT_MS,
} = await import('../src/lib/sapWebgui.js');

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};
const atest = (name, fn) => {
  return fn().then(() => { passed++; console.log(`  ✓ ${name}`); })
    .catch((e) => { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; });
};

/* ────────────────────────────────────────────────────────────
   1. openInappBrowser — plugin options (cert flag ★)
   ──────────────────────────────────────────────────────────── */
console.log('T82 — openInappBrowser plugin options');

let captured = null;
await atest('passes ignoreUntrustedSSLError:true (★ root-cause fix)', async () => {
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: async (opts) => { captured = opts; return { done: 1 }; },
    openExternal: () => ({ ok: true, method: 'test' }),
  });
  assert.ok(r.ok && r.method === 'inapp', JSON.stringify(r));
  assert.equal(captured.ignoreUntrustedSSLError, true, 'cert flag missing');
  assert.equal(captured.isPresentAfterPageLoad, false, 'T100: dialog तुरंत दिखे — page-load इंतज़ार plugin-promise को हमेशा के लिए लटकाता था');
  assert.equal(captured.toolbarType, 'navigation');
});

await atest('toolbar teal + white icons — browser खुलना साफ़ दिखे', async () => {
  assert.equal(captured.toolbarColor, '#0f766e');
  assert.equal(captured.toolbarTextColor, '#ffffff');
  assert.equal(captured.backgroundColor, 'white');
});

await atest('url passed through unchanged to plugin', async () => {
  assert.equal(captured.url, SAP_WEBGUI_BASE);
});

/* ────────────────────────────────────────────────────────────
   2. timeout-race — hang पर Chrome fallback
   ──────────────────────────────────────────────────────────── */
console.log('T82 — hang/reject → Chrome fallback');

await atest('plugin hang: timeout-race में timeout → external fallback', async () => {
  let extUrl = null;
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: () => new Promise(() => { /* never settles — hang */ }),
    openExternal: (u) => { extUrl = u; return { ok: true, method: 'test' }; },
    timeoutMs: 80,
  });
  assert.ok(r.ok, JSON.stringify(r));
  assert.equal(r.method, 'external');
  assert.equal(extUrl, SAP_WEBGUI_BASE);
  assert.ok(/app-browser/.test(r.fallbackReason), r.fallbackReason);
  assert.ok(/सेकंड|s में/.test(r.fallbackReason), r.fallbackReason);
});

check('timeout value: 12 seconds (T100 — show() sync होना चाहिए; 12s cross = plugin unusable, सीधे Chrome chain)', () => {
  assert.equal(WEBGUI_OPEN_TIMEOUT_MS, 12000);
});

await atest('plugin reject (जैसे not-implemented) → external fallback + reason', async () => {
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: async () => { throw new Error('not implemented on android'); },
    openExternal: () => ({ ok: true, method: 'test' }),
    timeoutMs: 5000,
  });
  assert.ok(r.ok && r.method === 'external', JSON.stringify(r));
  assert.equal(r.fallbackReason, 'not implemented on android');
});

await atest('fallback भी न खुले तो ईमानदार ok:false + error (दोनों वजहें समेत)', async () => {
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: async () => { throw new Error('boom'); },
    openExternal: () => ({ ok: false, error: 'nope' }),
    timeoutMs: 5000,
  });
  assert.ok(!r.ok, JSON.stringify(r));
  assert.ok(/^boom/.test(r.error) && /nope/.test(r.error), r.error);
  assert.equal(r.method, 'inapp');
});

await atest('plugin गायब (null inject) → default throw → fallback chain', async () => {
  const r = await openInappBrowser({
    url: SAP_WEBGUI_BASE,
    openWebView: null,
    openExternal: () => ({ ok: true, method: 'test' }),
    timeoutMs: 5000,
  });
  assert.ok(r.ok && r.method === 'external', JSON.stringify(r));
  assert.ok(/plugin उपलब्ध नहीं/.test(r.fallbackReason), r.fallbackReason);
});

/* ────────────────────────────────────────────────────────────
   3. tcode sanitize — bad save बटन को dead नहीं बना सकता
   ──────────────────────────────────────────────────────────── */
console.log('T82 — tcode sanitize (prefs + openWebgui)');

check('prefs: saved "ZPM MEASPOINT COUNT" (spaces) → valid part बचता है', () => {
  saveWebguiPrefs({ tcode: 'ZPM MEASPOINT COUNT' });
  assert.equal(loadWebguiPrefs().tcode, 'ZPMMEASPOINTCOUNT');
});

check('prefs: pure-junk tcode → खाली (Easy Access), throw नहीं', () => {
  saveWebguiPrefs({ tcode: '!!! ???' });
  assert.equal(loadWebguiPrefs().tcode, '');
});

check('prefs: valid tcode untouched', () => {
  saveWebguiPrefs({ tcode: 'ZPM_MEASPOINT_COUNT' });
  assert.equal(loadWebguiPrefs().tcode, 'ZPM_MEASPOINT_COUNT');
});

check('prefs: 31+ chars → खाली (SAP limit के बाहर)', () => {
  saveWebguiPrefs({ tcode: 'A'.repeat(35) });
  assert.equal(loadWebguiPrefs().tcode, '');
});

check('buildWebguiUrl का अपना validation अब भी strict (contract अपरिवर्तित)', () => {
  assert.throws(() => buildWebguiUrl({ tcode: 'BAD CODE;DROP' }));
});

await atest('openWebgui: bad tcode के साथ भी dead नहीं — sanitize होकर URL बनता है', async () => {
  globalThis.window = { open: (u) => ({ url: u }) };   /* web-preview path */
  try {
    const r = await openWebgui({ browser: 'inapp', tcode: 'ZPM MEASPOINT COUNT', client: '300' });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(r.url.includes('~transaction=ZPMMEASPOINTCOUNT'), r.url);
    assert.ok(r.url.includes('sap-client=300'), r.url);
  } finally { delete globalThis.window; }
});

await atest('openWebgui: खाली tcode → base URL + client (Easy Access)', async () => {
  globalThis.window = { open: (u) => ({ url: u }) };
  try {
    const r = await openWebgui({ browser: 'inapp', tcode: '!!!', client: '300' });
    assert.ok(r.ok, JSON.stringify(r));
    assert.ok(!r.url.includes('~transaction'), r.url);
  } finally { delete globalThis.window; }
});

/* ────────────────────────────────────────────────────────────
   4. source-level wiring — sapWebguiAuto + ErpUpload UI
   ──────────────────────────────────────────────────────────── */
console.log('T82 — source wiring (auto-upload + UI feedback)');

check('sapWebguiAuto.js का openWebView भी cert-flag ले चुका है', () => {
  const src = fs.readFileSync(path.join(root, 'src/lib/sapWebguiAuto.js'), 'utf8');
  assert.ok(/ignoreUntrustedSSLError:\s*true/.test(src), 'auto-upload में cert flag गायब');
  const callAt = src.indexOf('await InAppBrowser.openWebView({');
  const callBlock = src.slice(callAt, callAt + 400);
  assert.ok(callAt >= 0 && /ignoreUntrustedSSLError:\s*true/.test(callBlock),
    'cert flag openWebView call के अंदर नहीं है');
});

check('ErpUpload.jsx: बटन press होते ही feedback toast (T100 नया टेक्स्ट)', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(src.includes('ब्राउज़र खोल रहा है'), 'immediate feedback missing');
});

check('ErpUpload.jsx: Chrome-fallback का ईमानदार toast (कारण समेत)', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(src.includes('app-browser इस बार नहीं खुला'), 'fallback toast missing');
  assert.ok(src.includes('fallbackReason'), 'fallbackReason नहीं पढ़ा जा रहा');
});

check('ErpUpload.jsx: inapp success toast (white-screen धैर्य + login hint)', () => {
  const src = fs.readFileSync(path.join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(src.includes('ब्राउज़र खुल गया'), 'success toast missing');
  assert.ok(src.includes('white screen दिख सकती है'), 'T100: white-screen धैर्य-इशारा missing');
});

/* ────────────────────────────────────────────────────────────
   5. version pin
   ──────────────────────────────────────────────────────────── */
console.log('T82 — version pin');

check('versionCode 51 / versionName 1.3.44 (T100 — multi-layer WebGUI chain)', () => {
  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle));
  assert.ok(/versionName "1\.3\.44"/.test(gradle));
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);

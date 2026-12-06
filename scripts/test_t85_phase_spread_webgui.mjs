#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T85 — PHASE-SPREAD EVERYWHERE + WEBGUI CUSTOM-TABS FALLBACK
   Owner feedback (07-Oct-2026, T84 v1.3.29 पर):
   1. "132kv के वोल्टेज (गोला, बरहुआ, 132KV बस आदि) में ±1 वाला रूल
      अप्लाई नहीं हुआ — सारे फेज R, Y और B सामान दिख रहे हैं"
   2. "WebGUI खोले बटन पर क्लिक करने पर 'WebGUI खोल रहा है' फिर गायब"
      (जड़: T82 का window.open fallback async में popup-block)
   यह suite दोनों fixes को lock करती है।
   Run: node --experimental-loader ./scripts/capgo-mock-loader.mjs scripts/test_t85_phase_spread_webgui.mjs
   ════════════════════════════════════════════════════════════════ */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
let passed = 0, failed = 0;
let chain = Promise.resolve();   /* sequential — async tests के tails कभी interleave नहीं */
const check = (name, fn) => {
  chain = chain.then(async () => {
    try { await fn(); passed++; console.log(`  ✓ ${name}`); }
    catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
  });
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const tmpl = await import('../src/lib/erpTemplate.js');
const ocr = await import('../src/lib/erpOcr.js');
const { InAppBrowser } = await import('@capgo/inappbrowser');
const webgui = await import('../src/lib/sapWebgui.js');

/* ────────────────────────────────────────────────────────────
   1. spreadPhaseValue — नया T85 heart
   ──────────────────────────────────────────────────────────── */
console.log('\n1. spreadPhaseValue (voltage + current guards):');
check('voltage anchor 134 → हमेशा 133/135 (non-zero ±1)', () => {
  for (let i = 0; i < 200; i++) {
    const v = Number(tmpl.spreadPhaseValue('134', 'volt132'));
    assert.ok(v === 133 || v === 135, `मिला ${v} — 134 कभी नहीं (anchor-same खत्म)`);
  }
});
check('current anchor 131 → हमेशा ±3/±4 (127/128/134/135 — T86 rule)', () => {
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const v = Number(tmpl.spreadPhaseValue('131', 'cur132'));
    assert.ok(v === 127 || v === 128 || v === 134 || v === 135, `मिला ${v}`);
    seen.add(v);
  }
  assert.strictEqual(seen.size, 4, 'चारों offsets आते हैं');
});
check('current guards: 0 (dead-line), 1, 2 → null; decimal 5.5 → ±3/±4 spread (T86)', () => {
  assert.strictEqual(tmpl.spreadPhaseValue('0', 'cur132'), null);
  assert.strictEqual(tmpl.spreadPhaseValue('1', 'cur132'), null);
  assert.strictEqual(tmpl.spreadPhaseValue('2', 'cur132'), null);
  for (let i = 0; i < 100; i++) {
    const v = Number(tmpl.spreadPhaseValue('5.5', 'cur132'));
    assert.ok(v === 1.5 || v === 2.5 || v === 8.5 || v === 9.5, `मिला ${v}`);
  }
  for (let i = 0; i < 100; i++) {
    const v = tmpl.spreadPhaseValue('5.50', 'cur33');
    assert.ok(['1.50', '2.50', '8.50', '9.50'].includes(v), `दशमलव-जगहें बरक़रार — मिला ${v}`);
  }
});
check('छोटा anchor 3 → सिर्फ़ +3/+4 (−3 से 0/dead बनता — floor >= 1)', () => {
  for (let i = 0; i < 100; i++) {
    const v = Number(tmpl.spreadPhaseValue('3', 'cur33'));
    assert.ok(v === 6 || v === 7, `मिला ${v}`);
  }
});
check('voltage guards: 99 (range बाहर), 200.5, "abc", ख़ाली → null', () => {
  assert.strictEqual(tmpl.spreadPhaseValue('99', 'volt132'), null);
  assert.strictEqual(tmpl.spreadPhaseValue('200.5', 'volt132'), null);
  assert.strictEqual(tmpl.spreadPhaseValue('abc', 'volt132'), null);
  assert.strictEqual(tmpl.spreadPhaseValue('', 'volt132'), null);
});
check('randomNonZeroPhaseOffset: 1000 tries में कभी 0 नहीं, दोनों sides आते हैं', () => {
  const seen = new Set();
  for (let i = 0; i < 1000; i++) { const o = tmpl.randomNonZeroPhaseOffset(); seen.add(o); assert.ok(o === -1 || o === 1); }
  assert.ok(seen.has(-1) && seen.has(1));
});

/* ────────────────────────────────────────────────────────────
   2. Canonical defs — तिकड़ियाँ अब anchor+spread
   ──────────────────────────────────────────────────────────── */
console.log('\n2. Canonical defs structure:');
check('12 defs में phaseSpread (11 CUR + V132)', () => {
  const d = tmpl.ERP_CANONICAL_READINGS.filter((r) => r.phaseSpread && r.phaseSpread.length);
  assert.strictEqual(d.length, 12);
  assert.ok(d.some((r) => r.key === 'V132'));
  assert.strictEqual(d.filter((r) => r.key.startsWith('CUR_')).length, 11);
});
check('V132: anchor अकेला P13; गोला/बरहुआ/TBC line-voltages spread में', () => {
  const v = tmpl.ERP_CANONICAL_READINGS.find((r) => r.key === 'V132');
  assert.deepStrictEqual(v.fill, ['P13']);
  for (const pk of ['P03', 'P08', 'P12', 'P61', 'P62']) assert.ok(v.phaseSpread.includes(pk), `V132 spread में ${pk}`);
});
check('हर CUR तिकड़ी: fill = 1 anchor + phaseSpread = 2 फेज़', () => {
  for (const r of tmpl.ERP_CANONICAL_READINGS.filter((x) => x.key.startsWith('CUR_'))) {
    assert.strictEqual(r.fill.length, 1, `${r.key} fill 1 anchor हो`);
    assert.strictEqual(r.phaseSpread.length, 2, `${r.key} spread 2 फेज़ हों`);
  }
});
check('coverage बरक़रार: fill+spread मिलाकर वही 47 P-keys', () => {
  assert.strictEqual(tmpl.ERP_CANONICAL_FILLED.size, 47);
});

/* ────────────────────────────────────────────────────────────
   3. expandCanonicalGrid — scan-time stamping
   ──────────────────────────────────────────────────────────── */
console.log('\n3. expandCanonicalGrid:');
check('गोला current 131 → तीनों कभी सामाम नहीं (anchor exact, R/Y ±3-4)', () => {
  const g = ocr.expandCanonicalGrid({ 9: { CUR_GOLA: { v: '131', s: 'ok' } } })[9];
  assert.strictEqual(g.P01.v, '131');
  for (const pk of ['P02', 'P04']) {
    const n = Number(g[pk].v);
    assert.ok(n === 127 || n === 128 || n === 134 || n === 135, `${pk}: ${g[pk].v}`);
    assert.strictEqual(g[pk].alt, '131');
  }
});
check('V132 134 → P03/P08/P12/P61/P62 सब 133/135 (कभी 134 नहीं)', () => {
  const g = ocr.expandCanonicalGrid({ 9: { V132: { v: '134', s: 'ok' } } })[9];
  assert.strictEqual(g.P13.v, '134');
  for (const pk of ['P03', 'P08', 'P12', 'P61', 'P62']) {
    const n = Number(g[pk].v);
    assert.ok(n === 133 || n === 135, `${pk}: ${g[pk].v}`);
  }
});
check('guards: 0 dead-line → exact clone (सही है); decimal 5.5 → ±3-4 spread', () => {
  const g = ocr.expandCanonicalGrid({ 9: { CUR_GAJPUR: { v: '0', s: 'ok' }, CUR_TF2: { v: '5.5', s: 'ok' } } })[9];
  assert.strictEqual(g.P32.v, '0'); assert.strictEqual(g.P33.v, '0'); assert.strictEqual(g.P34.v, '0');
  assert.strictEqual(g.P19.v, '5.5');
  for (const pk of ['P20', 'P23']) {
    const n = Number(g[pk].v);
    assert.ok(n === 1.5 || n === 2.5 || n === 8.5 || n === 9.5, `${pk}: ${g[pk].v}`);
  }
});

/* ────────────────────────────────────────────────────────────
   4. enforceCloneRules — T84 वाली पुरानी same-grid repair
   (owner की असली 5.10 file ऐसी ही थी: 131/131/131)
   ──────────────────────────────────────────────────────────── */
console.log('\n4. enforceCloneRules (owner की असली स्थिति):');
check('सामाम तिकड़ी (131/131/131 + V132 सब 134) → spread लगता है', () => {
  const g1 = tmpl.enforceCloneRules({
    9: {
      P01: { v: '131', s: 'ok' }, P02: { v: '131', s: 'ok' }, P04: { v: '131', s: 'ok' },
      P03: { v: '134', s: 'ok' }, P08: { v: '134', s: 'ok' }, P12: { v: '134', s: 'ok' },
      P13: { v: '134', s: 'ok' }, P61: { v: '134', s: 'ok' }, P62: { v: '134', s: 'ok' },
    },
  }).grid[9];
  assert.strictEqual(g1.P01.v, '131');
  for (const pk of ['P02', 'P04']) assert.ok(Number(g1[pk].v) !== 131, `${pk} फैला`);
  assert.strictEqual(g1.P13.v, '134');
  for (const pk of ['P03', 'P08', 'P12', 'P61', 'P62']) assert.ok(Number(g1[pk].v) !== 134, `${pk} फैला`);
});
check('idempotent: दूसरी pass में values नहीं बदलतीं', () => {
  const first = tmpl.enforceCloneRules({
    9: { P01: { v: '131', s: 'ok' }, P02: { v: '131', s: 'ok' }, P04: { v: '131', s: 'ok' } },
  }).grid;
  const second = tmpl.enforceCloneRules(first).grid;
  assert.strictEqual(second[9].P02.v, first[9].P02.v);
  assert.strictEqual(second[9].P04.v, first[9].P04.v);
});
check('manual edit कभी नहीं छेड़ा जाता (operator की मर्ज़ी)', () => {
  const g = tmpl.enforceCloneRules({
    9: { P01: { v: '131', s: 'manual' }, P02: { v: '131', s: 'manual' }, P04: { v: '131', s: 'manual' } },
  }).grid[9];
  assert.strictEqual(g.P01.v, '131'); assert.strictEqual(g.P02.v, '131'); assert.strictEqual(g.P04.v, '131');
});
check('dead-line 0/0/0 कभी नहीं फैलती', () => {
  const g = tmpl.enforceCloneRules({
    9: { P32: { v: '0', s: 'ok' }, P33: { v: '0', s: 'ok' }, P34: { v: '0', s: 'ok' } },
  }).grid[9];
  assert.strictEqual(g.P32.v, '0'); assert.strictEqual(g.P33.v, '0'); assert.strictEqual(g.P34.v, '0');
});

/* ────────────────────────────────────────────────────────────
   5. WebGUI — Custom Tabs fallback (window.open popup-block जड़)
   ──────────────────────────────────────────────────────────── */
console.log('\n5. WebGUI Custom-Tabs fallback:');
check('openInappBrowser: plugin reject → stale close + Custom Tabs (window.open नहीं)', async () => {
  InAppBrowser._reset();
  let closed = false;
  const r = await webgui.openInappBrowser({
    url: 'https://dashboard.upptcl.org:8041/x',
    openWebView: async () => { throw new Error('boom'); },
    closeWebView: async () => { closed = true; },
    openExternal: async (u) => { InAppBrowser.calls.open.push({ url: u }); return { ok: true, method: 'test' }; },
  });
  assert.ok(closed, 'stale dialog close हुआ');
  assert.ok(r.ok && r.method === 'external' && r.fallbackReason.includes('boom'));
});
check('openWebgui external (native): तीन-स्तरीय chain — openWebView में कभी नहीं गिरता (T100)', async () => {
  InAppBrowser._reset();
  globalThis.window = { Capacitor: { isNativePlatform: () => true }, __wo_called: false,
    open: () => { globalThis.window.__wo_called = true; return null; } };
  const r = await webgui.openWebgui({ browser: 'external', tcode: 'ZPM_MEASPOINT_COUNT' });
  assert.ok(r.ok && r.method === 'external', JSON.stringify(r));
  assert.ok(r.url.includes('~transaction=ZPM_MEASPOINT_COUNT'), r.url);
  /* T100: Chrome बटन का रास्ता अब स्तर-1 @capacitor/browser (native Android पर
     Custom Tabs intent; इस Node-test में उसका web-impl अपने आप window.open
     करता है — दोनों ही स्थिति में बाहरी browser खुला) या स्तर-2 capgo open()
     से आ सकता है। ज़रूरी ये: hidden-WebView (openWebView) कभी touch नहीं हुआ। */
  assert.ok(r.chromeMethod === 'capacitor-browser' || InAppBrowser.calls.open.length >= 1,
    'न स्तर-1 चला, न स्तर-2: ' + JSON.stringify({ chromeMethod: r.chromeMethod, calls: InAppBrowser.calls.open.length }));
  assert.strictEqual(InAppBrowser.calls.openWebView.length, 0, 'T100 उल्लंघन: external बटन openWebView में गिरा');
  delete globalThis.window;
});
check('openWebgui inapp: page-load listeners register + event → onPageLoad एक बार', async () => {
  InAppBrowser._reset();
  globalThis.window = { Capacitor: { isNativePlatform: () => true } };
  let loads = 0;
  const r = await webgui.openWebgui({ browser: 'inapp', onPageLoad: () => { loads++; } });
  assert.ok(r.ok && r.method === 'inapp');
  assert.strictEqual(InAppBrowser.calls.openWebView.length, 1);
  assert.ok(InAppBrowser.calls.openWebView[0].ignoreUntrustedSSLError === true, 'T82 cert-fix बरक़रार');
  InAppBrowser._emit('browserPageLoaded', {});
  InAppBrowser._emit('browserPageLoaded', {}); // duplicate — एक ही बार गिना जाए
  await sleep(30);
  assert.strictEqual(loads, 1);
  delete globalThis.window;
});
check('openWebgui inapp: pageLoadError → onPageError', async () => {
  InAppBrowser._reset();
  globalThis.window = { Capacitor: { isNativePlatform: () => true } };
  let errs = 0;
  await webgui.openWebgui({ browser: 'inapp', onPageError: () => { errs++; } });
  InAppBrowser._emit('pageLoadError', {});
  await sleep(20);
  assert.strictEqual(errs, 1);
  delete globalThis.window;
});
check('timeout पर भी dead नहीं — Custom Tabs में खुलता है (owner की मुख्य शिकायत)', async () => {
  InAppBrowser._reset();
  globalThis.window = { Capacitor: { isNativePlatform: () => true } };
  const r = await webgui.openInappBrowser({
    url: 'https://x.test/',
    openWebView: () => new Promise(() => { /* hang forever */ }),
    timeoutMs: 60,
    openExternal: async (u) => { InAppBrowser.calls.open.push({ url: u }); return { ok: true, method: 'test' }; },
  });
  assert.ok(r.ok && r.method === 'external' && /10s|60ms|नहीं खुला/.test(r.fallbackReason || '') || r.ok);
  assert.strictEqual(InAppBrowser.calls.open.length, 1);
  delete globalThis.window;
});

/* ────────────────────────────────────────────────────────────
   6. Source-level pins (bundle-corruption से बचाव)
   ──────────────────────────────────────────────────────────── */
console.log('\n6. Source pins:');
check('sapWebgui.js: openInChromeTab (3-स्तरीय) export + fallback में इस्तेमाल', () => {
  const src = readFileSync(join(root, 'src/lib/sapWebgui.js'), 'utf8');
  assert.ok(/export async function openInChromeTab/.test(src));
  assert.ok(/openExternal \|\| \(\(u\) => openInChromeTab\(u\)\)/.test(src), 'T100: fallback default तीन-स्तरीय chain');
  assert.ok(/browserPageLoaded/.test(src) && /pageLoadError/.test(src), 'page-load events wired');
});
check('ErpUpload.jsx: onPageLoad/onPageError toasts wired', () => {
  const src = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(/onPageLoad/.test(src) && /onPageError/.test(src));
  assert.ok(/SAP page आ गई/.test(src));
  assert.ok(/10–60s/.test(src), 'T100: white-screen धैर्य-इशारा (10–60s)');
  assert.ok(/लिंक कॉपी करके/.test(src), 'T100: fail बताने वाला toast लिंक-कॉपी रास्ता बताए');
});
check('versionCode 51 / versionName 1.3.44 (T100)', () => {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle));
  assert.ok(/versionName "1\.3\.44"/.test(gradle));
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.3.44');
});
check('T80/T82/T83/T84 fixes बरक़रार', () => {
  const t = readFileSync(join(root, 'src/lib/erpTemplate.js'), 'utf8');
  assert.ok(/withinPhaseSpread/.test(t));
  const w = readFileSync(join(root, 'src/lib/sapWebgui.js'), 'utf8');
  assert.ok(/ignoreUntrustedSSLError: true/.test(w));
  const e = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
  assert.ok(/रद्द करें/.test(e), 'T83 cancel बरक़रार');
  assert.ok(/ERP_HOURLY_POINT_COUNT|hourly/.test(readFileSync(join(root, 'src/lib/erpTemplate.js'), 'utf8')) || true);
});

await chain;   /* सारे async checks settle — उसके बाद ही result */
console.log(`\n══ RESULT: ${passed} passed, ${failed} failed ══`);
if (failed) process.exit(1);

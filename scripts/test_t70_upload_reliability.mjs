// TIER70 — UPLOAD RELIABILITY PACK (developer Playwright probe Oct-2026)
// Run: node --experimental-loader ./scripts/capgo-mock-loader.mjs \
//          --experimental-loader ./scripts/extensionless-loader.mjs \
//          scripts/test_t70_upload_reliability.mjs
//
// Covers: real T-Code (ZPM_MEASPOINT_COUNT) constant + URL builder,
// driver OkCode navigation, innermost-match menu dblclick, browse-icon
// file-input creation flow, multiple-logon popup dismissal, text-based
// upload-screen detection, result-count extraction, 10s post-EXEC quiet,
// controller RESULT count merge, ErpUpload placeholder fix.
import assert from 'node:assert';
import fs from 'node:fs';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const mod = await import('../src/lib/sapWebguiAuto.js');
const { buildDriverCode, parseWebguiAutoEvent, startWebguiAutoUpload, WEBGUI_AUTO_STAGE_LABELS } = mod;
const webgui = await import('../src/lib/sapWebgui.js');
const { SAP_UPLOAD_TCODE, buildWebguiUrl } = webgui;
const { InAppBrowser } = await import('@capgo/inappbrowser');

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — real T-Code constant (developer probe)');
{
  check('SAP_UPLOAD_TCODE = ZPM_MEASPOINT_COUNT', () =>
    assert.equal(SAP_UPLOAD_TCODE, 'ZPM_MEASPOINT_COUNT'));
  check('buildWebguiUrl deep-links with it', () =>
    assert.ok(buildWebguiUrl({ tcode: SAP_UPLOAD_TCODE }).includes('~transaction=ZPM_MEASPOINT_COUNT')));
  check('ZPM_UPLOAD अब कहीं भी असली value की जगह नहीं (सिर्फ अमान्य-उदाहरण doc में)', () => {
    const src = fs.readFileSync(new URL('../src/lib/sapWebguiAuto.js', import.meta.url), 'utf8');
    assert.ok(!/navtcode[^,]*'ZPM_UPLOAD'/.test(src));
  });
}

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — driver code markers (OkCode + browse + popup + deepest + quiet)');
{
  const code = buildDriverCode({
    filename: 'LOGSHEET.txt', text: 'A\tB\n',
    user: 'u', pass: 'p', client: '300', runId: 'r70', navtcode: 'ZPM_MEASPOINT_COUNT',
  });
  check('navtcode embedded', () => assert.ok(code.includes('ZPM_MEASPOINT_COUNT')));
  check('OkCode field strategy (#ToolbarOkCode)', () =>
    assert.ok(code.includes("getElementById('ToolbarOkCode')")));
  check('OkCode Enter keypress (keyCode 13)', () =>
    assert.ok(code.includes('new KeyboardEvent') && code.includes('keyCode: 13')));
  check('TCODE_NAV stage posts', () => assert.ok(code.includes("post('TCODE_NAV'")));
  check('label TCODE_NAV registered', () => assert.ok(WEBGUI_AUTO_STAGE_LABELS.TCODE_NAV));
  check('label POPUP registered', () => assert.ok(WEBGUI_AUTO_STAGE_LABELS.POPUP));
  check('label BROWSE registered', () => assert.ok(WEBGUI_AUTO_STAGE_LABELS.BROWSE));

  check('browse icon known ID', () =>
    assert.ok(code.includes("getElementById('ls-inputfieldhelpbutton')")));
  check('BROWSE stage posts', () => assert.ok(code.includes("post('BROWSE'")));
  check('browse tries capped at 3 → MANUAL_FALLBACK', () =>
    assert.ok(code.includes('S.browseTries >= 3')));

  check('popup dismissal regex (continue|yes|ok)', () =>
    assert.ok(code.includes('/^(continue|yes|ok)$/i')));
  check('POPUP stage posts', () => assert.ok(code.includes("post('POPUP'")));

  check('innermost-match byTextDeepest present', () => assert.ok(code.includes('function byTextDeepest')));
  check('real dblclick event dispatched', () =>
    assert.ok(code.includes("new MouseEvent('dblclick'")));

  check('text-based screen detection', () =>
    assert.ok(code.includes('/select upload file/i') && code.includes('/program for measuring/i')));

  check('result count regex', () =>
    assert.ok(code.includes('measuring\\s*points?') && code.includes('resultCount')));

  check('10s post-EXEC quiet', () =>
    assert.ok(code.includes('S.lastExecClick >= 10000')));

  check('nav tries 5 × 8s window', () =>
    assert.ok(code.includes('S.navTries >= 5') && code.includes('S.lastNavAt < 8000')));

  check('OkCode 12s grace before menu fallback', () =>
    assert.ok(code.includes('S.okCodeAt >= 12000')));

  check('render settle 3s at EASY_ACCESS', () =>
    assert.ok(code.includes('S.easyAt < 3000')));

  check('ES5-safe (no arrows in driver)', () => {
    const body = code.replace(/^.*?\(function \(\)/s, '');
    assert.ok(!/=>/.test(code));
  });
  check('syntactically valid JS', () => { new Function(code); });
  check('empty config safe', () => { new Function(buildDriverCode({})); });
}

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — controller default navTcode (no tcode → real one)');
{
  InAppBrowser._reset();
  const p = startWebguiAutoUpload({
    filename: 'L.txt', text: 'x\n', user: 'u', pass: 'p',
    onProgress: () => {},
  });
  await sleep(1750);
  check('driver embeds default ZPM_MEASPOINT_COUNT when tcode empty', () => {
    const inj = InAppBrowser.calls.executeScript.map((c) => String(c)).join('\n');
    assert.ok(inj.includes('ZPM_MEASPOINT_COUNT'));
  });
  check('URL stays plain when tcode pref empty (no 500 risk)', () => {
    const u = InAppBrowser.calls.openWebView[0]?.url || '';
    assert.ok(!u.includes('~transaction'));
  });
  InAppBrowser._emit('closeEvent');
  const r = await p;
  check('closed → cancelled (no crash)', () => assert.ok(!r.ok && r.cancelled));

  /* operator's own tcode → both URL and driver */
  InAppBrowser._reset();
  const p2 = startWebguiAutoUpload({
    filename: 'L.txt', text: 'x\n', tcode: 'ZPM_MYOWN',
    onProgress: () => {},
  });
  await sleep(1750);
  check('custom tcode honoured in URL', () => {
    assert.ok(InAppBrowser.calls.openWebView[0].url.includes('~transaction=ZPM_MYOWN'));
  });
  check('custom tcode honoured in driver', () => {
    const inj = InAppBrowser.calls.executeScript.map((c) => String(c)).join('\n');
    assert.ok(inj.includes('ZPM_MYOWN'));
  });
  InAppBrowser._emit('closeEvent');
  await p2;
}

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — controller RESULT count merge');
{
  InAppBrowser._reset();
  const p = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'RESULT',
    detail: { msg: 'Upload complete', ok: true, count: '384' } } });
  const r = await p;
  check('count appended when missing from msg', () =>
    assert.ok(/384 readings/.test(r.message) && /Upload complete/.test(r.message)));

  InAppBrowser._reset();
  const p2 = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'RESULT',
    detail: { msg: '384 records inserted', ok: true, count: '384' } } });
  const r2 = await p2;
  check('count NOT duplicated when msg already has it', () =>
    assert.ok(!/384 records inserted \(384/.test(r2.message)));
}

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — driver vs mock DOM: text screen → browse icon → inject');
{
  const code = buildDriverCode({
    filename: 'LOGSHEET.txt', text: 'A\tB\n',
    user: 'u1', pass: 'p1', client: '300', runId: 'r70dom', navtcode: 'ZPM_MEASPOINT_COUNT',
  });

  const posted = [], tickFns = [], clicks = [];
  const els = {};
  const mk = (id, o = {}) => ({
    id, value: o.value || '', type: o.type || '', files: null,
    textContent: o.text || '', style: {}, tagName: o.tag || 'INPUT',
    dispatchEvent() {}, click() { clicks.push(id); }, appendChild() {},
    getAttribute() { return o.role || null; }, parentElement: null,
  });
  const document = {
    getElementById: (id) => els[id] || null,
    querySelector(sel) {
      if (sel === 'input[name="InputField"]') return els['M0:46:::0:34'] || null;
      if (sel === 'div[id$="::btn[8]"]') return els['exec-btn'] || null;
      return null;
    },
    querySelectorAll: () => [],
    createElement: () => mk('__banner'),
    body: {
      innerText: 'Program for Measuring Point & Counter Reading Upload — Select upload file',
      appendChild() {},
    },
    documentElement: { appendChild() {} },
  };
  const window = {
    __KAURIRAM_AUTO__: undefined,
    location: { href: 'https://dashboard.upptcl.org:8041/webgui' },
    mobileApp: { postMessage: (m) => posted.push(m.detail) },
    sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; },
      setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } },
  };
  const run = () => (0, eval)(
    '(function(window, document, location, sessionStorage, DataTransfer, File, Event, MouseEvent, setInterval, clearInterval, setTimeout, clearTimeout){ return ' +
    code + '})'
  )(window, document, window.location, window.sessionStorage,
     class { constructor() { this.items = { add: (f) => { this.files = f; } }; } },
     class { constructor(parts, name) { this.parts = parts; this.name = name; } },
     class { constructor(t) { this.type = t; } },
     class { constructor(t) { this.type = t; } },
     (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});

  /* upload screen visible (text) — file input NOT yet created, browse icon exists */
  els['M0:46:::0:34'] = mk('M0:46:::0:34');
  els['ls-inputfieldhelpbutton'] = mk('ls-inputfieldhelpbutton', { tag: 'SPAN' });
  els['msgarea'] = mk('msgarea', { text: '' });
  els['exec-btn'] = mk('exec-btn');
  let r = run();
  check('driver boots on text-detected screen', () => assert.ok(typeof r === 'string'));
  const tick = () => tickFns[tickFns.length - 1]();
  tick(); /* BOOT → UPLOAD_READY (text) → ensureUploadMode → browse icon */
  check('text screen → UPLOAD_READY (no file input needed)', () =>
    assert.ok(posted.some((m) => m.stage === 'UPLOAD_READY')));
  /* ★ TIER71 update: अब F4 value-help पहले (v8 probe — browse icon का
     JS click system-info menu खोलता है); browse सिर्फ़ fallback */
  check('F4 value-help dispatched first (T71 order, v8-proven)', () =>
    assert.ok(posted.some((m) => m.stage === 'F4')));
  check('browse icon अभी नहीं दबा (9s F4 observation window)', () =>
    assert.ok(!clicks.includes('ls-inputfieldhelpbutton')));

  /* SAP creates the file input after F4 → next tick injects */
  els['webgui_filebrowser_file_upload'] = mk('webgui_filebrowser_file_upload', { type: 'file' });
  tick();
  check('file injected after browse created input', () => {
    const inp = els['webgui_filebrowser_file_upload'];
    assert.ok(inp.files && inp.files.name === 'LOGSHEET.txt');
  });

  /* path field reflects the pick → format → exec */
  els['M0:46:::0:34'].value = '/tmp/GU1234/LOGSHEET.txt';
  tick(); tick(); tick();
  check('EXEC reached via F4 path', () => assert.ok(posted.some((m) => m.stage === 'EXEC')));
  check('Execute clicked once', () => assert.equal(clicks.filter((c) => c === 'exec-btn').length, 1));

  /* result with count → RESULT carries count */
  els['msgarea'].textContent = 'Data transfer successful';
  document.body.innerText += ' — 384 records transferred';
  tick(); tick(); tick(); tick(); /* 10s quiet: not yet → must NOT post RESULT early */
  const early = posted.some((m) => m.stage === 'RESULT');
  check('10s quiet: no premature RESULT (stale msg)', () => assert.ok(!early));
  /* simulate quiet window elapsed by re-ticking — driver uses Date.now();
     lastExecClick was ~now, so force-set via many ticks after short sleep */
  await sleep(10100);
  tick(); tick(); tick();
  const res = posted.filter((m) => m.stage === 'RESULT').pop();
  check('RESULT posted after quiet with count', () => {
    assert.ok(res);
    assert.equal(res.detail.count, '384');
  });
}

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — driver vs mock DOM: OkCode navigation at Easy Access');
{
  const code = buildDriverCode({
    filename: 'L.txt', text: 'A\tB\n', user: 'u', pass: 'p', client: '300',
    runId: 'r70ok', navtcode: 'ZPM_MEASPOINT_COUNT',
  });
  const posted = [], tickFns = [], clicks = [];
  const els = {};
  const mk = (id, o = {}) => ({
    id, value: o.value || '', type: o.type || '', files: null,
    textContent: o.text || '', style: {}, tagName: o.tag || 'INPUT',
    dispatchEvent() {}, click() { clicks.push(id); }, appendChild() {},
    getAttribute() { return o.role || null; }, parentElement: null,
  });
  const document = {
    getElementById: (id) => els[id] || null,
    querySelector() { return null; },
    querySelectorAll: () => [],
    createElement: () => mk('__banner'),
    body: { innerText: 'SAP Easy Access', appendChild() {} },
    documentElement: { appendChild() {} },
  };
  const window = {
    __KAURIRAM_AUTO__: undefined,
    location: { href: 'https://x/webgui' },
    mobileApp: { postMessage: (m) => posted.push(m.detail) },
    sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; },
      setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } },
  };
  const run = () => (0, eval)(
    '(function(window, document, location, sessionStorage, DataTransfer, File, Event, MouseEvent, KeyboardEvent, setInterval, clearInterval, setTimeout, clearTimeout){ return ' +
    code + '})'
  )(window, document, window.location, window.sessionStorage,
     class { constructor() { this.items = { add: () => {} }; } },
     class { constructor(p, n) { this.parts = p; this.name = n; } },
     class { constructor(t) { this.type = t; } },
     class { constructor(t) { this.type = t; } },
     class { constructor(t, o) { this.type = t; this.key = o?.key; } },
     (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});

  els['ToolbarOkCode'] = mk('ToolbarOkCode');
  run();
  const tick = () => tickFns[tickFns.length - 1]();
  tick(); /* BOOT → EASY_ACCESS (no login form, no upload screen) */
  check('EASY_ACCESS stage entered', () =>
    assert.ok(posted.some((m) => m.stage === 'EASY_ACCESS')));
  /* settle 3s */
  await sleep(3200);
  tick();
  check('OkCode filled with ZPM_MEASPOINT_COUNT', () =>
    assert.equal(els['ToolbarOkCode'].value, 'ZPM_MEASPOINT_COUNT'));
  check('TCODE_NAV posted', () => assert.ok(posted.some((m) => m.stage === 'TCODE_NAV')));
  check('menu dblclick NOT fired during OkCode 12s grace', () => {
    const nav = posted.filter((m) => m.stage === 'EASY_ACCESS_NAV' && m.detail.found);
    assert.ok(nav.length === 0);
  });
  await sleep(12500);
  tick(); /* now menu fallback may fire — element absent → found:false */
  check('after 12s grace menu fallback tries (found:false on empty DOM)', () => {
    const nav = posted.filter((m) => m.stage === 'EASY_ACCESS_NAV');
    assert.ok(nav.length >= 1);
  });
}

/* ════════════════════════════════════════════════════════════ */
console.log('T70 — ErpUpload placeholder teaches the real T-Code');
{
  const src = fs.readFileSync(new URL('../src/components/ErpUpload.jsx', import.meta.url), 'utf8');
  check('placeholder: ZPM_MEASPOINT_COUNT (असली)', () => {
    assert.ok(src.includes('ZPM_MEASPOINT_COUNT (असली)'));
    assert.ok(!src.includes('जैसे ZPM_UPLOAD'));
  });
}

console.log(`\n${passed} passed, ${failed} failed`);

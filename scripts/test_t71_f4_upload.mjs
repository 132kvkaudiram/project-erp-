// TIER71 — F4-UPLOADER + GREEN-DOT RESULT pack (developer v8 probe Oct-2026)
// Run: node --experimental-loader ./scripts/capgo-mock-loader.mjs \
//          --experimental-loader ./scripts/extensionless-loader.mjs \
//          scripts/test_t71_f4_upload.mjs
//
// Covers: F4 value-help method (keyCode 115), F4-first fallback chain,
// loading-overlay CSS visibility check (Stop Application false-positive),
// PROCESSING heartbeat during 1-5 min SAP processing, green/red result
// screen parse with counts + errs, Execute once, controller errs merge.
import assert from 'node:assert';
import fs from 'node:fs';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mod = await import('../src/lib/sapWebguiAuto.js');
const { buildDriverCode, parseWebguiAutoEvent, startWebguiAutoUpload, WEBGUI_AUTO_STAGE_LABELS } = mod;

const code = buildDriverCode({
  filename: 'LOGSHEET.txt', text: 'A\tB\n',
  user: 'u', pass: 'p', client: '300', runId: 'r71', navtcode: 'ZPM_MEASPOINT_COUNT',
});

// 1. markers
for (const m of [
  "post('F4'", 'keyCode: 115', 'function isLoadingVisible',
  'window.getComputedStyle', 'offsetWidth > 0',
  'function parseResultScreen', "post('PROCESSING'",
  'function fileInputEl', 'pressF4FileBrowser',
  'S.f4Tries >= 2 && S.browseTries >= 3',
  'S.lastF4At < 9000',
  "getElementById('ur-loading-box')",
  'st.opacity || \\\'1\\\'',
]) {
  assert.ok(code.includes(m.replace(/\\'/g, "'")), `marker missing: ${m}`);
}
console.log('✓ सभी T71 driver markers मौजूद');

// 2. driver string valid JS + ES5
new Function(code);
assert.ok(!/=>/.test(code), 'driver must be ES5 (no arrows)');
console.log('✓ driver valid + ES5-safe');

// 3. mock-DOM: F4 → input बना → inject → exec → loading → result
const posted = [], tickFns = [], keyEvents = [], clicks = [];
const els = {};
const mk = (id, o = {}) => ({
  id, value: o.value || '', type: o.type || '', files: null,
  textContent: o.text || '', style: {}, tagName: o.tag || 'INPUT',
  offsetWidth: o.w ?? 0,
  focus() { els.__focused = id; },
  dispatchEvent(ev) {
    if (ev.type === 'keydown' || ev.type === 'keyup') keyEvents.push({ id, t: ev.type, k: ev.key, kc: ev.keyCode });
  },
  click() { clicks.push(id); }, appendChild() {},
  getAttribute() { return null; }, parentElement: null,
});
const document = {
  getElementById: (id) => els[id] || null,
  querySelector(sel) {
    if (sel === 'input[name="InputField"]') return els['M0:46:::0:34'] || null;
    if (sel === 'div[id$="::btn[8]"]') return els['exec-btn'] || null;
    return null;
  },
  querySelectorAll: (sel) => (sel === 'input[type="file"]' ? (els.__anyfile || []) : []),
  createElement: () => mk('__banner'),
  body: {
    innerText: 'Program for Measuring Point & Counter Reading Upload — Select upload file',
    appendChild() {},
  },
  documentElement: { appendChild() {} },
};
const __gcs = (el) => els.__styles && els.__styles[el.id] ? els.__styles[el.id] : { display: 'block', visibility: 'visible', opacity: '1' };
const window = {
  __KAURIRAM_AUTO__: undefined,
  getComputedStyle: (el) => __gcs(el),
  location: { href: 'https://dashboard.upptcl.org:8041/webgui' },
  mobileApp: { postMessage: (m) => posted.push(m.detail) },
  sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; },
    setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } },
};
const run = () => (0, eval)(
  '(function(window, document, location, sessionStorage, DataTransfer, File, Event, MouseEvent, KeyboardEvent, setInterval, clearInterval, setTimeout, clearTimeout){ return ' +
  code + '})'
)(window, document, window.location, window.sessionStorage,
   class { constructor() { this.items = { add: (f) => { this.files = f; } }; } },
   class { constructor(parts, name) { this.parts = parts; this.name = name; } },
   class { constructor(t) { this.type = t; } },
   class { constructor(t) { this.type = t; } },
   class { constructor(t, init) { this.type = t; Object.assign(this, init || {}); } },
   (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});
const tick = () => tickFns[tickFns.length - 1]();

// upload screen (text), pathField मौजूद, file input नहीं
els['M0:46:::0:34'] = mk('M0:46:::0:34');
els['msgarea'] = mk('msgarea', { text: '' });
els['exec-btn'] = mk('exec-btn');
let r = run();
check('driver boots (text screen)', () => assert.equal(typeof r, 'string'));
tick(); // BOOT → UPLOAD_READY → F4
check('F4 keydown (115) से file-picker — browse icon नहीं दबा', () => {
  assert.ok(posted.some((m) => m.stage === 'F4'), 'F4 posted');
  assert.ok(keyEvents.some((e) => e.t === 'keydown' && e.kc === 115), 'F4 keydown 115 dispatched');
  assert.ok(!clicks.includes('ls-inputfieldhelpbutton'), 'browse icon अभी नहीं दबा (9s window)');
});

// SAP ने input बना दिया (F4 के बाद)
els['webgui_filebrowser_file_upload'] = mk('webgui_filebrowser_file_upload', { type: 'file' });
tick();
assert.ok(els['webgui_filebrowser_file_upload'].files, 'file injected');
els['M0:46:::0:34'].value = 'Z:\\temp\\LOGSHEET.txt'; // v8: server-side path
tick(); tick(); tick();
check('inject → Z:\\ path → Execute एक ही बार (v8: double-press cancel)', () => {
  assert.ok(posted.some((m) => m.stage === 'EXEC'), 'EXEC reached');
  assert.equal(clicks.filter((c) => c === 'exec-btn').length, 1, 'Execute एक ही बार');
});

// loading overlay दिखा (v8: ●●● + Stop Application)
els['ur-loading-box'] = mk('ur-loading-box', { w: 300 });
els.__styles = { 'ur-loading-box': { display: 'block', visibility: 'visible', opacity: '1' } };
document.body.innerText = 'Program … Select upload file'; // form अभी भी पीछे है
tick();
check('loading के दौरान PROCESSING heartbeat, premature RESULT नहीं', () => {
  assert.ok(posted.some((m) => m.stage === 'PROCESSING'), 'PROCESSING heartbeat');
  assert.ok(!posted.some((m) => m.stage === 'RESULT'), 'loading के दौरान कोई RESULT नहीं');
});
tick(); tick();
check('loading जारी रहे तो भी कोई RESULT नहीं', () => {
  assert.ok(!posted.some((m) => m.stage === 'RESULT'), 'अभी भी कोई RESULT नहीं');
});

// loading गया → result screen (हरी lines + records गिनती)
els['ur-loading-box'].offsetWidth = 0;
els.__styles['ur-loading-box'] = { display: 'none', visibility: 'hidden', opacity: '0' };
document.body.innerText = [
  'Display logs', 'S4P 300 4126_KARM', 'Menu Exit Save as Get Variant',
  'Measuring document 1000121 created', 'Measuring document 1000122 created',
  'Measuring document 1000123 created', '1336 records transferred',
  'Transaction ZPM_MEASPOINT_COUNT', 'WebGUI', 'Previous Action',
].join('\n');
tick();
check('result parse: 1336 records, हरी lines, ok=true', () => {
  const res = posted.filter((m) => m.stage === 'RESULT').pop();
  assert.ok(res, 'RESULT posted');
  assert.equal(res.detail.count, '1336', 'records count');
  assert.equal(res.detail.ok, true, 'ok (no errors)');
  assert.deepEqual(res.detail.errs, [], 'no errs');
});

// error case — लाल line
posted.length = 0; tickFns.length = 0; window.__KAURIRAM_AUTO__ = undefined;
els['webgui_filebrowser_file_upload'] = undefined;
delete els['webgui_filebrowser_file_upload'];
els['M0:46:::0:34'].value = '';
document.body.innerText = 'Program … Select upload file';
run();
els['webgui_filebrowser_file_upload'] = mk('fb2', { type: 'file' });
tick();
els['M0:46:::0:34'].value = 'Z:\\temp\\LOGSHEET.txt';
tick(); tick(); tick();
els['ur-loading-box'] = mk('ur-loading-box', { w: 300 });
els.__styles['ur-loading-box'] = { display: 'block', visibility: 'visible', opacity: '1' };
tick();
els['ur-loading-box'].offsetWidth = 0;
els.__styles['ur-loading-box'] = { display: 'none', visibility: 'hidden', opacity: '0' };
document.body.innerText = [
  'Display logs', 'S4P 300', 'Menu Exit',
  'Measuring document 1000121 created',
  'Error: measuring point 11138126 not found',
  'Entry 11138199 invalid', 'WebGUI',
].join('\n');
tick();
check('error case: ok=false + errs captured (लाल lines)', () => {
  const res2 = posted.filter((m) => m.stage === 'RESULT').pop();
  assert.ok(res2, 'RESULT posted (error case)');
  assert.equal(res2.detail.ok, false, 'ok=false जब error line हो');
  assert.equal(res2.detail.errs.length, 2, 'दो error lines पकड़ीं');
  assert.ok(res2.detail.errs[0].includes('11138126'), 'पहली error detail में');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T71 — controller: RESULT errs merge + PROCESSING non-finish');
{
  const { InAppBrowser } = await import('@capgo/inappbrowser');

  // RESULT with errs → message में errors, ok=false
  InAppBrowser._reset();
  const p1 = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'RESULT',
    detail: { msg: '1336 records', ok: false, count: '1336',
      errs: ['Error: measuring point 11138126 not found', 'Entry 11138199 invalid'] } } });
  const r1 = await p1;
  check('RESULT errs → message में error lines', () => {
    assert.ok(/11138126/.test(r1.message) && /11138199/.test(r1.message), r1.message);
    assert.equal(r1.ok, false);
    assert.ok(/1336/.test(r1.message)); /* msg में पहले से है — duplicate नहीं (T70 rule) */
  });

  // RESULT ok + count (T70 behaviour बरकरार)
  InAppBrowser._reset();
  const p2 = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'RESULT',
    detail: { msg: 'Data transfer successful', ok: true, count: '384', errs: [] } } });
  const r2 = await p2;
  check('RESULT ok + count अब भी सही (T70 regression नहीं)', () => {
    assert.equal(r2.ok, true);
    assert.ok(/384 readings/.test(r2.message));
    assert.ok(!/⚠/.test(r2.message));
  });

  // PROCESSING event → promise finish नहीं
  InAppBrowser._reset();
  let done1 = null;
  const p3 = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  const p3watch = p3.then((r) => { done1 = r; return r; });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'PROCESSING',
    detail: { sec: 45 } } });
  await sleep(400);
  check('PROCESSING के दौरान promise resolve नहीं होती', () => assert.equal(done1, null));
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'RESULT',
    detail: { msg: '1336 records', ok: true, count: '1336' } } });
  const r3 = await p3watch;
  check('RESULT के बाद resolve', () => assert.equal(r3.ok, true));

  // F4 event → progress log, finish नहीं
  InAppBrowser._reset();
  const stages = [];
  let done2 = null;
  const p4 = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n',
    onProgress: (label, info) => stages.push(info?.stage || label) });
  const p4watch = p4.then((r) => { done2 = r; return r; });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'F4',
    detail: { tries: 1 } } });
  await sleep(300);
  check('F4 progress label मिला', () => assert.ok(stages.includes('F4')));
  check('F4 के बाद भी finish नहीं', () => assert.equal(done2, null));
  InAppBrowser._emit('closeEvent');
  await p4watch;
}

/* ════════════════════════════════════════════════════════════ */
console.log(`\nT71: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

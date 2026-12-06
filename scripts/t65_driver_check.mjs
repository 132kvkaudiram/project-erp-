// TIER65 driver validation — syntax + markers + behavior micro-test
import { buildDriverCode } from '../src/lib/sapWebguiAuto.js';
import assert from 'node:assert';

const code = buildDriverCode({ filename: 'T.txt', text: 'x', user: 'u1', pass: 'p1', client: '300', runId: 'rT65' });
new Function(code); // throws if syntax bad
console.log('driver code: syntactically VALID,', code.length, 'bytes');

console.log('markers:', {
  logonBtn: code.includes("getElementById('LOGON_BUTTON')"),
  forceFill: code.includes('if (CFG.user)') && !code.includes('!u.value && CFG.user'),
  lsClick: code.includes('lsClick'),
  attempts: code.includes('kr_login_tries'),
  uploadMode: code.includes('ensureUploadMode') && code.includes('measuring\\s*point\\s*reading'),
  bgRadio: code.includes('^background$'),
  formFallback: code.includes('forms.loginForm') || code.includes('SL__FORM'),
  es5: !/=>/.test(code),
});

// --- behavior micro-test against REAL logon DOM shape (from Puppeteer dump) ---
const posted = []; const tickFns = []; const clicks = [];
const els = {};
const mk = (id, o = {}) => ({
  id, value: o.value || '', type: o.type || '', files: null, style: {},
  textContent: o.text || '', tagName: o.tag || 'INPUT',
  click() { clicks.push(id); },
  dispatchEvent() {},
  getAttribute() { return o.role || null; },
  appendChild() {},
});
// real DOM: user field PRE-FILLED with autocomplete junk '4126_OLD'
els['sap-user'] = mk('sap-user', { value: '4126_OLD' });
els['sap-password'] = mk('sap-password', { type: 'password' });
els['sap-client'] = mk('sap-client', { value: '001' });
els['LOGON_BUTTON'] = mk('LOGON_BUTTON', { tag: 'DIV', role: 'button' });

const document = {
  getElementById: (id) => els[id] || null,
  querySelector(sel) {
    if (sel === '#sap-user' || sel === 'input[name="sap-user"]' || sel === 'input[name="user"]') return els['sap-user'] || null;
    if (sel === '#sap-password' || sel === 'input[name="sap-password"]' || sel === 'input[type="password"]') return els['sap-password'] || null;
    if (sel === '#sap-client' || sel === 'input[name="sap-client"]') return els['sap-client'] || null;
    return null; // NO input[type=submit] — like the real server
  },
  querySelectorAll: () => [],
  createElement: () => mk('__banner'),
  body: { appendChild() {} },
  documentElement: { appendChild() {} },
  forms: { loginForm: { submit() { clicks.push('form-submit'); } } },
};
const window = {
  __KAURIRAM_AUTO__: undefined,
  location: { href: 'https://dashboard.upptcl.org:8041/webgui' },
  mobileApp: { postMessage: (m) => posted.push(m.detail) },
  sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } },
};
const run = () => (0, eval)(
  '(function(window, document, location, sessionStorage, DataTransfer, File, Event, MouseEvent, setInterval, clearInterval, setTimeout, clearTimeout){ return ' + code + '})'
)(window, document, window.location, window.sessionStorage,
  class { constructor() { this.items = { add: () => {} }; } },
  class { constructor(p, n) { this.parts = p; this.name = n; } },
  class { constructor(t) { this.type = t; } },
  class { constructor(t) { this.type = t; } },
  (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});

run();
assert.ok(clicks.includes('LOGON_BUTTON'), 'LOGON_BUTTON was clicked');
assert.ok(clicks.every((c) => c !== 'form-submit'), 'form fallback NOT fired on first tick');
assert.equal(els['sap-user'].value, 'u1', 'junk user value FORCE-OVERWRITTEN');
assert.equal(els['sap-password'].value, 'p1', 'pass filled');
assert.equal(els['sap-client'].value, '300', 'client FORCE-OVERWRITTEN (001→300)');
assert.equal(window.sessionStorage.getItem('kr_login_tries'), '1', 'attempt counted');
console.log('behavior: LOGON_BUTTON clicked, force-fill OK, attempt=1 ✓');

// 3 failed attempts later → no more auto-submit
window.sessionStorage._s['kr_login_tries'] = '3';
window.__KAURIRAM_AUTO__ = undefined; clicks.length = 0;
run();
assert.ok(!clicks.includes('LOGON_BUTTON'), 'attempt cap: no click when tries>=3');
const lf = posted.find((p) => p.stage === 'LOGIN_FAIL');
assert.ok(lf && lf.detail.tries === 3, 'LOGIN_FAIL posted with tries=3');
console.log('behavior: attempt cap blocks 4th submit, LOGIN_FAIL posted ✓');

// login success path resets counter (simulate: upload screen present)
window.sessionStorage._s['kr_login_tries'] = '2';
window.__KAURIRAM_AUTO__ = undefined; clicks.length = 0;
els['sap-user'] = null; els['sap-password'] = null; els['LOGON_BUTTON'] = null;
els['webgui_filebrowser_file_upload'] = mk('webgui_filebrowser_file_upload', { type: 'file', tag: 'INPUT' });
els['M0:46:::0:34'] = mk('M0:46:::0:34');
els['msgarea'] = mk('msgarea', { text: '' });
run();
const tick = () => tickFns[tickFns.length - 1]();
tick();
assert.equal(window.sessionStorage.getItem('kr_login_tries'), null, 'counter reset on login success');
assert.ok(posted.some((p) => p.stage === 'UPLOAD_MODE'), 'UPLOAD_MODE posted on upload screen');
assert.ok(posted.some((p) => p.stage === 'FILE_WAIT'), 'file inject still happens');
console.log('behavior: counter reset + UPLOAD_MODE + inject flow ✓');
console.log('ALL TIER65 DRIVER CHECKS PASSED');

// debug the T72 driver mock crash
import fs from 'node:fs';
const _ls = {};
globalThis.localStorage = { getItem: (k) => _ls[k] ?? null, setItem: (k, v) => { _ls[k] = String(v); }, removeItem: (k) => { delete _ls[k]; } };
const { buildDriverCode } = await import('../src/lib/sapWebguiAuto.js');
const drvCode = buildDriverCode({ filename: 'L.txt', text: 'x\n', user: 'u', pass: 'p', client: '300', runId: 'r72', navtcode: 'ZPM_MEASPOINT_COUNT', sessionReset: true });

const posted = [], tickFns = [], navs = [];
const els = {};
const mk = (id, o = {}) => ({
  id, value: o.value || '', type: o.type || '', files: null,
  textContent: o.text || '', style: {}, tagName: o.tag || 'INPUT', offsetWidth: 0,
  focus() {}, dispatchEvent() {}, click() { els.__clicked = id; }, appendChild() {},
  getAttribute() { return null; }, parentElement: null,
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
  body: { innerText: 'S4P 300 — Easy Access', appendChild() {} },
  documentElement: { appendChild() {} },
};
const winLocation = { _h: 'https://dashboard.upptcl.org:8041/webgui?~transaction=ZPM' };
Object.defineProperty(winLocation, 'href', { get() { return this._h; }, set(v) { navs.push(v); }, configurable: true });
const window = {
  getComputedStyle: () => ({ display: 'none', visibility: 'hidden', opacity: '0' }),
  location: winLocation,
  mobileApp: { postMessage: (m) => posted.push(m.detail) },
  sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } },
};
const run = () => (0, eval)(
  '(function(window, document, location, sessionStorage, DataTransfer, File, Event, MouseEvent, KeyboardEvent, setInterval, clearInterval, setTimeout, clearTimeout){ return ' + drvCode + '})'
)(window, document, winLocation, window.sessionStorage,
   class { constructor() { this.items = { add: () => {} }; } },
   class { constructor(p, n) { this.parts = p; this.name = n; } },
   class { constructor(t) { this.type = t; } },
   class { constructor(t) { this.type = t; } },
   (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});

els['sap-user'] = mk('sap-user');
els['sap-password'] = mk('sap-password', { type: 'password' });
els['LOGON_BUTTON'] = mk('LOGON_BUTTON', { tag: 'DIV' });
try {
  const r = run();
  console.log('run() →', r, '| tickFns:', tickFns.length, '| posted:', posted.map(p => p.stage));
} catch (e) {
  console.log('RUN THREW:', e.message);
  console.log(e.stack.split('\n').slice(0, 6).join('\n'));
}

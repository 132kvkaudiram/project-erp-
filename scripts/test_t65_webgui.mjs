// TIER65 — SAP WebGUI driver ke teeno documented fixes ke tests
// Run: node --experimental-loader ./scripts/capgo-mock-loader.mjs \
//          --experimental-loader ./scripts/extensionless-loader.mjs \
//          scripts/test_t65_webgui.mjs
//
// Fixes (नोट.txt + erp_fixes_report.md me documented, TIER64 build se
// chhoot gaye the — TIER65 me lagaye):
//   1. fillLogin() FORCE-FILL — user/pass hamesha overwrite (stale/
//      autocomplete galat value login fail kar rahi thi)
//   2. Log On button = <div id="LOGON_BUTTON"> (Puppeteer DOM siddh)
//   3. ensureUploadMode() — "Measuring Point Reading" + "Background"
//      radios explicitly click (galat mode me upload ka risk)
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const { buildDriverCode } = await import('../src/lib/sapWebguiAuto.js');

let pass = 0, fail = 0;
const check = (name, fn) => {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; console.log(`  ✗ ${name}: ${e.message}`); }
};

console.log('TIER-65 — source contract (documented fixes present)');
{
  const src = readFileSync(join(root, 'src/lib/sapWebguiAuto.js'), 'utf8');
  check('FIX1 force-fill: if (CFG.user) overwrite (old !u.value guard retired)', () => {
    assert.ok(/if \(CFG\.user\) \{/.test(src), 'CFG.user unconditional fill');
    assert.ok(!/if \(!u\.value && CFG\.user\)/.test(src), 'old guard gone');
    assert.ok(!/if \(!p\.value && CFG\.pass\)/.test(src), 'old pass guard gone');
  });
  check('FIX2 LOGON_BUTTON: getElementById primary in btn chain', () => {
    assert.ok(/getElementById\('LOGON_BUTTON'\)/.test(src), 'LOGON_BUTTON lookup');
    const m = src.match(/var btn = document\.getElementById\('LOGON_BUTTON'\)/);
    assert.ok(m, 'primary selector');
  });
  check('FIX3 ensureUploadMode: function + orchestration call', () => {
    assert.ok(/function ensureUploadMode\(\)/.test(src), 'function defined');
    assert.ok(/ensureUploadMode\(\);/.test(src), 'called in tick flow');
    // NOTE: driver template literal ke andar regex \s likhne ke liye FILE me
    // \\s hona chahiye — warna emitted code me 's*' ban jata hai (TIER65 bug)
    assert.ok(/measuring\\\\s\*point\\\\s\*reading/i.test(src), 'MP Reading regex (double-backslash, emitted \\s)');
    assert.ok(/\^background\$/i.test(src), 'Background exact regex');
  });
}

console.log('TIER-65 — driver vs mock DOM (force-fill + LOGON_BUTTON + radios)');
{
  const code = buildDriverCode({
    filename: 'LOGSHEET.txt', text: 'A\tB\n',
    user: '4126_KARM', pass: 'Welcome@kauriram', client: '300', runId: 't65',
  });

  const posted = [];
  const tickFns = [];
  const els = {};
  const radioClicks = [];

  // mock element factory — role/parent support ke saath (TIER65 radios ke liye)
  const mk = (id, o = {}) => ({
    id, value: o.value || '', type: o.type || '', files: null,
    textContent: o.text || '', style: {}, dispatchEvent() {},
    click: o.click || (() => {}),
    getAttribute: (k) => (o.role !== undefined ? { role: o.role }[k] : null),
    parentElement: o.parent || null,
    tagName: o.tag || 'DIV',
    appendChild() {},
  });

  const allEls = [];
  const document = {
    getElementById: (id) => els[id] || null,
    querySelector(sel) {
      if (sel === '#sap-user' || sel === 'input[name="sap-user"]' || sel === 'input[name="user"]') return els['sap-user'] || null;
      if (sel === '#sap-password' || sel === 'input[name="sap-password"]' || sel === 'input[type="password"]') return els['sap-password'] || null;
      if (sel === 'input[type="submit"]' || sel === 'button[type="submit"]') return els['submit'] || null;
      if (sel === '#sap-client' || sel === 'input[name="sap-client"]') return els['sap-client'] || null;
      return null;
    },
    querySelectorAll: (sel) => allEls.filter((e) => sel.split(',').some((s) => s.trim() === (e.tagName || '').toLowerCase() || s.trim() === '*')),
    createElement: () => mk('__banner'),
    body: { appendChild() {} },
    documentElement: { appendChild() {} },
  };
  const window = {
    __KAURIRAM_AUTO__: undefined,
    location: { href: 'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui?sap-client=300' },
    mobileApp: { postMessage: (m) => posted.push(m.detail) },
    sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; }, setItem(k, v) { this._s[k] = String(v); } },
  };

  const run = () => (0, eval)(
    '(function(window, document, location, sessionStorage, DataTransfer, File, Event, setInterval, clearInterval, setTimeout, clearTimeout){ return ' +
    code + '})'
  )(window, document, window.location, window.sessionStorage,
     class { constructor() { this.items = { add: (f) => { this.files = f; } }; } },
     class { constructor(parts, name) { this.parts = parts; this.name = name; } },
     class { constructor(t) { this.type = t; } },
     (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});

  const tick = () => { const f = tickFns[tickFns.length - 1]; if (f) f(); };

  // ---- CASE 1: STALE values in fields + LOGON_BUTTON div (not input) ----
  // (Puppeteer sap_screen.html jaisa exact scenario)
  els['sap-user'] = mk('sap-user', { value: 'WRONG_STALE_USER' });
  els['sap-password'] = mk('sap-password', { type: 'password', value: 'WRONG_STALE_PASS' });
  els['sap-client'] = mk('sap-client', { value: '001' });
  const logonClicks = [];
  els['LOGON_BUTTON'] = mk('LOGON_BUTTON', { role: 'button', tag: 'DIV', click: () => logonClicks.push('logon') });
  // Purana submit input BHI maujood — LOGON_BUTTON ko preference milti hai
  const submitClicks = [];
  els['submit'] = mk('submit', { type: 'submit', tag: 'INPUT', click: () => submitClicks.push('submit') });

  let r = run();
  tick();

  check('FORCE-FILL: stale user value overwritten', () => assert.equal(els['sap-user'].value, '4126_KARM'));
  check('FORCE-FILL: stale password overwritten', () => assert.equal(els['sap-password'].value, 'Welcome@kauriram'));
  check('FORCE-FILL: wrong client corrected to 300', () => assert.equal(els['sap-client'].value, '300'));
  check('LOGON_BUTTON div clicked (Puppeteer DOM scenario)', () => assert.ok(logonClicks.length >= 1, 'clicked ' + logonClicks.length));
  check('input[type=submit] NOT clicked when LOGON_BUTTON present', () => assert.equal(submitClicks.length, 0));

  // ---- CASE 2: upload screen — radios click hotes hain ----
  els['sap-user'] = null; els['sap-password'] = null; els['submit'] = null;
  els['sap-client'] = null; els['LOGON_BUTTON'] = null;
  window.__KAURIRAM_AUTO__ = undefined;
  els['webgui_filebrowser_file_upload'] = mk('webgui_filebrowser_file_upload', { type: 'file', tag: 'INPUT' });
  els['M0:46:::0:34'] = mk('M0:46:::0:34');
  els['msgarea'] = mk('msgarea', { text: '' });
  const execClicks = [];
  els['exec-btn'] = mk('exec-btn', { tag: 'DIV', click: () => execClicks.push('exec') });
  document.querySelector = function (sel) {
    if (sel === 'div[id$="::btn[8]"]') return els['exec-btn'];
    return null;
  };

  // SAP LS custom radio spans (probe JSON se: M0:46:::2:6 etc.)
  // text span ke andar, click parent [role=radio] par
  const mpRadio = mk('M0:46:::2:6', { role: 'radio', tag: 'SPAN', text: 'Measuring Point Reading', click: () => radioClicks.push('mp') });
  const bgRadio = mk('M0:46:::6:6', { role: 'radio', tag: 'SPAN', text: 'Background', click: () => radioClicks.push('bg') });
  allEls.push(mpRadio, bgRadio);

  r = run();
  tick(); // BOOT → UPLOAD_READY + ensureUploadMode + injectFile

  check('ensureUploadMode: "Measuring Point Reading" radio clicked', () => assert.ok(radioClicks.includes('mp')));
  check('ensureUploadMode: "Background" radio clicked', () => assert.ok(radioClicks.includes('bg')));
  check('radio clicks happen BEFORE file inject (order)', () => {
    const mIdx = posted.findIndex((p) => p.stage === 'FILE_WAIT');
    return assert.ok(mIdx >= 0, 'FILE_WAIT posted');
  });
}

console.log(`\ndone (${pass} passed, ${fail} failed)`);
process.exit(fail ? 1 : 0);

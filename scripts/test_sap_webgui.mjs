// SAP WEBGUI BRIDGE — TIER-60 tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_sap_webgui.mjs
//
// Pure-logic coverage: URL builder (base / tcode / client / language /
// validation), prefs round-trip, steps-data shape. Browser + filesystem
// calls are runtime-only (lazy imports) — nothing here needs Android.
import assert from 'node:assert';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const {
  SAP_WEBGUI_BASE, SAP_WEBGUI_FOLDER,
  buildWebguiUrl, loadWebguiPrefs, saveWebguiPrefs,
  SAP_WEBGUI_STEPS,
} = await import('../src/lib/sapWebgui.js');

let passed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

console.log('SAP WEBGUI — buildWebguiUrl');
check('bare URL = base (no params)', () => {
  assert.equal(buildWebguiUrl(), SAP_WEBGUI_BASE);
  assert.equal(buildWebguiUrl({}), SAP_WEBGUI_BASE);
});
check('tcode deep-link: ?~transaction=ZPM_UPLOAD', () => {
  assert.equal(
    buildWebguiUrl({ tcode: 'zpm_upload' }),
    `${SAP_WEBGUI_BASE}?~transaction=ZPM_UPLOAD`
  );
});
check('client + language params', () => {
  assert.equal(
    buildWebguiUrl({ tcode: 'IK41', client: '100', language: 'en' }),
    `${SAP_WEBGUI_BASE}?~transaction=IK41&sap-client=100&sap-language=EN`
  );
});
check('client junk ignored (3-digit rule)', () => {
  const u = buildWebguiUrl({ client: '1a0' });
  assert.ok(!u.includes('sap-client'), u);
});
check('invalid tcode rejected', () => {
  assert.throws(() => buildWebguiUrl({ tcode: 'BAD CODE;DROP' }));
});

console.log('SAP WEBGUI — prefs round-trip');
check('default prefs: client 300 (owner live URL), tcode empty', () => {
  const p = loadWebguiPrefs();
  assert.equal(p.tcode, ''); assert.equal(p.client, '300');
});
check('saveWebguiPrefs persists + merges', () => {
  saveWebguiPrefs({ tcode: 'ZMPR_UPLOAD' });
  saveWebguiPrefs({ client: '100' });
  const p = loadWebguiPrefs();
  assert.equal(p.tcode, 'ZMPR_UPLOAD');
  assert.equal(p.client, '100');
});

console.log('SAP WEBGUI — guide data shape');
check('5 operator steps, all with icon/title/body', () => {
  assert.equal(SAP_WEBGUI_STEPS.length, 5);
  for (const s of SAP_WEBGUI_STEPS) {
    assert.ok(s.icon && s.title && s.body, JSON.stringify(s).slice(0, 60));
    assert.ok(s.body.length > 40, `body too thin: ${s.title}`);
  }
});
check('steps mention the exact SAP flow words', () => {
  const all = SAP_WEBGUI_STEPS.map(s => s.title + ' ' + s.body).join(' ');
  for (const word of ['4126_KARM', 'Measuring Point & Counter Reading', 'Select upload file', 'TAB Delimited', 'Execute']) {
    assert.ok(all.includes(word), `missing: ${word}`);
  }
});
check('folder name exported for UI hints', () => {
  assert.equal(typeof SAP_WEBGUI_FOLDER, 'string');
  assert.ok(SAP_WEBGUI_FOLDER.length > 3);
});

console.log(`\n${passed} checks passed${process.exitCode ? ' (WITH FAILURES)' : ''}`);

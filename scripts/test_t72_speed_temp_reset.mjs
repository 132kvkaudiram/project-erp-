// TIER72 — SPEED + SESSION-CYCLE + WATCHDOG + TEMP-RECONCILE pack (owner 4-issue, 02-Oct-2026)
// Run: node --experimental-loader ./scripts/capgo-mock-loader.mjs \
//          --experimental-loader ./scripts/extensionless-loader.mjs \
//          scripts/test_t72_speed_temp_reset.mjs
//
// Covers:
//  A. Temp bands (TF1 रात 2/दिन 3, TF2 रात 3/दिन 4) + varied ±1 + 65° plausibility
//  B. reconcileTempCells (vote-aware layer) — 70° winding derive, gap fix, missing side, both-bad
//  C. reconcileErpTemps + buildErpText layer — saved sets भी cover, tempFixes report
//  D. RACE parallel + strip 8-batch key-rotation (structural)
//  E. SAP session cycle — driver login→logout→login (ES5, logoff URL, backNav)
//  F. cancelWebguiAutoUpload + wall-clock belt (controller)
//  G. ErpUpload watchdog/⏹/toggle/honest-hint (source markers)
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

const erpTpl = await import('../src/lib/erpTemplate.js');
const { expectedTempDiff, variedTempDiff, implausibleErpTemp, tempGapOk,
        reconcileErpTemps, buildErpText } = erpTpl;
const { reconcileTempCells, tempDiffValidate } = await import('../src/lib/erpOcr.js');
const { buildDriverCode, startWebguiAutoUpload, cancelWebguiAutoUpload } = await import('../src/lib/sapWebguiAuto.js');

/* ════════════════════════════════════════════════════════════ */
console.log('T72-A — temp bands (owner rule 02-Oct-2026)');

check('TF1 (63MVA): रात 2° / दिन 3°', () => {
  assert.equal(expectedTempDiff('TF1', 3), 2, '03:00 रात');
  assert.equal(expectedTempDiff('TF1', 7), 2, '07:00 रात');
  assert.equal(expectedTempDiff('TF1', 8), 3, '08:00 दिन');
  assert.equal(expectedTempDiff('TF1', 20), 3, '20:00 दिन');
  assert.equal(expectedTempDiff('TF1', 21), 2, '21:00 रात');
  assert.equal(expectedTempDiff('TF1', 0), 2, '00:00 रात');
});
check('TF2 (40MVA): रात 3° / दिन 4°', () => {
  assert.equal(expectedTempDiff('TF2', 1), 3, '01:00 रात');
  assert.equal(expectedTempDiff('TF2', 7), 3, '07:00 रात');
  assert.equal(expectedTempDiff('TF2', 8), 4, '08:00 दिन');
  assert.equal(expectedTempDiff('TF2', 15), 4, 'दोपहर');
  assert.equal(expectedTempDiff('TF2', 23), 3, '23:00 रात');
});
check('variedTempDiff: हमेशा base या base+1 — कभी fix नहीं (deterministic)', () => {
  for (const [tf, h] of [['TF1', 3], ['TF1', 12], ['TF2', 2], ['TF2', 14]]) {
    const base = expectedTempDiff(tf, h);
    const seen = new Set();
    for (let anchor = 40; anchor <= 55; anchor++) {
      const d = variedTempDiff(tf, h, anchor);
      assert.ok(d === base || d === base + 1, `${tf} h${h}: ${d} बैंड से बाहर (base ${base})`);
      seen.add(d);
    }
    assert.ok(seen.size >= 2, `${tf} h${h}: variation नहीं मिली (हमेशा fix ${base})`);
    assert.equal(variedTempDiff(tf, h, 50), variedTempDiff(tf, h, 50), 'deterministic');
  }
});
check('implausibleErpTemp: 70° = गलत (trip हो जाता), 50° = ठीक', () => {
  assert.ok(implausibleErpTemp(70), '70 गलत');
  assert.ok(implausibleErpTemp(66), '66 गलत');
  assert.ok(!implausibleErpTemp(65), '65 अभी ठीक');
  assert.ok(!implausibleErpTemp(50) && !implausibleErpTemp(40), 'सामान्य ठीक');
  assert.ok(implausibleErpTemp(3), '3 गलत');
  assert.ok(implausibleErpTemp('B/D') && implausibleErpTemp('') && implausibleErpTemp(null), 'word/खाली गलत');
});
check('tempGapOk: बैंड + ढील (TF1 दिन 1–5, रात 1–4)', () => {
  assert.ok(tempGapOk('TF1', 12, 3) && tempGapOk('TF1', 12, 1) && tempGapOk('TF1', 12, 5));
  assert.ok(!tempGapOk('TF1', 12, 6) && !tempGapOk('TF1', 12, 0) && !tempGapOk('TF1', 12, -2));
  assert.ok(tempGapOk('TF2', 12, 5) && tempGapOk('TF2', 3, 4));
  assert.ok(!tempGapOk('TF2', 12, 7));
});

/* ════════════════════════════════════════════════════════════ */
console.log('T72-B — reconcileTempCells (vote-aware)');

const cell = (v, s = 'ok') => ({ v, s });
check('70° winding → तेल (50) से गणना, चिप नीला 🛠 (fix + alt)', () => {
  const g = { 14: { OIL_TF1: cell(50), WIND_TF1: cell(70), OIL_TF2: cell(52), WIND_TF2: cell(48) } };
  const fixes = reconcileTempCells(g);
  assert.equal(fixes.length, 1, 'एक ही fix');
  const f = fixes[0];
  assert.equal(f.key, 'WIND_TF1');
  assert.equal(f.from, 70);
  const base = expectedTempDiff('TF1', 14); /* 3 */
  assert.ok(f.to === 50 - base || f.to === 50 - base - 1, `to=${f.to} 50−(${base}|${base + 1})`);
  assert.equal(g[14].WIND_TF1.s, 'fix', 'review chip नीला');
  assert.equal(g[14].WIND_TF1.alt, '70', 'पुरानी value alt में');
});
check('अंतर बहुत ज़्यादा (52/44) → winding दोबारा निकली', () => {
  const g = { 3: { OIL_TF2: cell(52), WIND_TF2: cell(44) } }; /* gap 8 > 5 */
  const fixes = reconcileTempCells(g);
  assert.equal(fixes.length, 1);
  const base = expectedTempDiff('TF2', 3); /* 3 */
  assert.ok(Number(g[3].WIND_TF2.v) === 52 - base || Number(g[3].WIND_TF2.v) === 52 - base - 1);
});
check('winding अच्छे से पढ़ी, oil गायब → oil = winding + अंतर (तेल ऊपर)', () => {
  const g = { 22: { WIND_TF2: cell(49) } };
  const fixes = reconcileTempCells(g);
  assert.equal(fixes.length, 1);
  assert.equal(fixes[0].key, 'OIL_TF2');
  const base = expectedTempDiff('TF2', 22); /* 3 */
  assert.ok(Number(g[22].OIL_TF2.v) === 49 + base || Number(g[22].OIL_TF2.v) === 49 + base + 1, `oil=${g[22].OIL_TF2.v}`);
});
check('दोनों ही बुरे (दोनों 70°) → कुछ गढ़ा नहीं (चेतावनी परत का काम)', () => {
  const g = { 10: { OIL_TF1: cell(70), WIND_TF1: cell(72) } };
  const fixes = reconcileTempCells(g);
  assert.equal(fixes.length, 0);
  assert.equal(g[10].OIL_TF1.v, 70, 'unchanged');
});
check('अच्छी जोड़ी (50/47) बिना छेड़े छूटी', () => {
  const g = { 12: { OIL_TF1: cell(50), WIND_TF1: cell(47), OIL_TF2: cell(53), WIND_TF2: cell(49) } };
  assert.equal(reconcileTempCells(g).length, 0);
  assert.equal(g[12].WIND_TF1.v, 47);
});
check('vote-status से भरोसेमंद चुनाव: oil conflict (0) vs wind ok (4) → wind पर भरोसा', () => {
  const g = { 12: { OIL_TF1: cell(50, 'conflict'), WIND_TF1: cell(58, 'ok') } }; /* gap -8 */
  const fixes = reconcileTempCells(g);
  assert.equal(fixes.length, 1);
  assert.equal(fixes[0].key, 'OIL_TF1', 'खराब vote वाला oil बदला');
  const base = expectedTempDiff('TF1', 12); /* 3 */
  assert.ok(Number(g[12].OIL_TF1.v) === 58 + base || Number(g[12].OIL_TF1.v) === 58 + base + 1);
});
check('wind ऊपर (उल्टा) → हमेशा ठीक (owner ground truth: तेल ऊपर)', () => {
  const g = { 15: { OIL_TF1: cell(50), WIND_TF1: cell(55) } }; /* gap -5 */
  reconcileTempCells(g);
  const wv = Number(g[15].WIND_TF1.v);
  assert.ok(wv < 50, `winding अब नीचे (${wv})`);
});
check('tempDiffValidate का बैंड TF1=4 — derived (base+1) value flag नहीं होती', () => {
  const g = { 12: { OIL_TF1: cell(50), WIND_TF1: cell(46), OIL_TF2: cell(53), WIND_TF2: cell(48) } }; /* gap 4, 5 */
  const v = tempDiffValidate(g);
  assert.equal(v.length, 0, 'gap 4 (TF1) और 5 (TF2) अब सामान्य');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T72-C — buildErpText final layer (saved sets भी)');

check('buildErpText: 70° winding वाली grid से फ़ाइल बने तो derive + tempFixes report', () => {
  /* canonical cells → plain values (gridToValues ErpUpload का local है) */
  const grid = { 14: { OIL_TF1: '50', WIND_TF1: '70', OIL_TF2: '52', WIND_TF2: '48' } };
  const built = buildErpText('2026-10-02', grid, { hours: [14] });
  assert.ok(built.tempFixes && built.tempFixes.length === 1, 'tempFixes में entry');
  assert.equal(built.tempFixes[0].key, 'WIND_TF1');
  assert.equal(built.tempFixes[0].from, '70');
  assert.ok(/4[6-7]/.test(String(built.tempFixes[0].to)), `to=${built.tempFixes[0].to}`);
  assert.ok(!/\t70\t/.test(built.text), 'फ़ाइल में 70 नहीं गया');
});
check('reconcileErpTemps: oil गायब वाला saved set → oil बना (तेल ऊपर)', () => {
  const grid = { 2: { WIND_TF2: '49' } };
  const fixes = reconcileErpTemps(grid, [2]);
  assert.equal(fixes.length, 1);
  const base = expectedTempDiff('TF2', 2); /* 3 */
  assert.ok(grid[2].OIL_TF2 === '52' || grid[2].OIL_TF2 === '53', `oil=${grid[2].OIL_TF2} (49+${base})`);
});
check('रेंज गार्ड: oiltemp/windtemp की सीमा अब 65 (70° चुपचाप नहीं निकलता)', () => {
  const src = fs.readFileSync('src/lib/erpTemplate.js', 'utf-8');
  assert.ok(/oiltemp:\s*\[15, 65,/.test(src), 'oiltemp 15–65');
  assert.ok(/windtemp:\s*\[15, 65,/.test(src), 'windtemp 15–65');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T72-D — OCR speed (parallel race + strip waves)');

check('RACE mode: सारे chunks एक साथ (sequential for-loop गया)', () => {
  const src = fs.readFileSync('src/lib/erpOcr.js', 'utf-8');
  assert.ok(src.includes('TIER72-PARALLEL-RACE'), 'marker');
  assert.ok(src.includes('await Promise.all(chunks.map(async (chunk, ci)'), 'parallel map');
  assert.ok(!/for \(let ci = 0; ci < chunks\.length; ci\+\+\)/.test(src), 'sequential loop हटा');
});
check('strip-scan: लहरें + हर strip अपनी key (T72 की 8 → T92 की 12 एक-लहर)', () => {
  const src = fs.readFileSync('src/lib/erpStripScan.js', 'utf-8');
  assert.ok(src.includes('stripBatches(scanBlocks, batchN)'), 'T93: stripBatches लहर अब नेट-योजना के batchSize से (तेज़ 12 · धीमे 4 · बहुत-धीमे 2)');
  assert.ok(/preferKey: raceStartKey\(scanBlocks\.indexOf\(b\)\)/.test(src), 'key rotation (global index)');
});
check('prompt: 65° से ऊपर = गलत पढ़ (AI को source पर बताया)', () => {
  const src = fs.readFileSync('src/lib/erpOcr.js', 'utf-8');
  assert.ok(/25–65/.test(src) && /TF SELF-CHECK/.test(src), 'prompt guard (T78 phrase)');
  assert.ok(!/25–80/.test(src), 'पुराना 80 हटा');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T72-E — SAP session cycle (login → logout → login)');

const drvCode = buildDriverCode({
  filename: 'L.txt', text: 'x\n', user: 'u', pass: 'p', client: '300',
  runId: 'r72', navtcode: 'ZPM_MEASPOINT_COUNT', sessionReset: true,
});
check('driver: sessionReset flag + logoff URL + ES5', () => {
  assert.ok(drvCode.includes('sessionReset'), 'CFG flag');
  assert.ok(drvCode.includes('/sap/public/icf/logoff'), 'ICF logoff endpoint');
  assert.ok(drvCode.includes('kr_reset_'), 'page-reload पर loop नहीं (sessionStorage)');
  assert.ok(drvCode.includes("post('SESSION_RESET'"), 'stage post');
  new Function(drvCode);
  assert.ok(!/=>/.test(drvCode), 'ES5-safe');
});
check('sessionReset: false → cycle बंद', () => {
  const c2 = buildDriverCode({ filename: 'a', text: 'b', runId: 'x', sessionReset: false });
  assert.ok(c2.includes('"sessionReset":false') || c2.includes("'sessionReset':false"), 'flag false');
});

/* mock-DOM: login → logged-in screen → SESSION_RESET + logoff nav */
{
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
      if (sel === '#sap-user') return els['sap-user'] || null;
      if (sel === '#sap-password') return els['sap-password'] || null;
      if (sel === '#sap-client') return els['sap-client'] || null;
      if (sel === 'input[name="InputField"]') return els['M0:46:::0:34'] || null;
      if (sel === 'div[id$="::btn[8]"]') return els['exec-btn'] || null;
      return null;
    },
    querySelectorAll: () => [],
    createElement: () => mk('__banner'),
    body: { innerText: 'S4P 300 — Easy Access', appendChild() {} },
    documentElement: { appendChild() {} },
  };
  const winLocation = { href: 'https://dashboard.upptcl.org:8041/webgui?~transaction=ZPM' };
  Object.defineProperty(winLocation, 'href', {
    get() { return 'https://dashboard.upptcl.org:8041/webgui?~transaction=ZPM'; },
    set(v) { navs.push(v); },
    configurable: true,
  });
  const window = {
    getComputedStyle: () => ({ display: 'none', visibility: 'hidden', opacity: '0' }),
    location: winLocation,
    mobileApp: { postMessage: (m) => posted.push(m.detail) },
    sessionStorage: { _s: {}, getItem(k) { return this._s[k] ?? null; },
      setItem(k, v) { this._s[k] = String(v); }, removeItem(k) { delete this._s[k]; } },
  };
  const run = () => (0, eval)(
    '(function(window, document, location, sessionStorage, DataTransfer, File, Event, MouseEvent, KeyboardEvent, setInterval, clearInterval, setTimeout, clearTimeout){ return ' +
    drvCode + '})'
  )(window, document, winLocation, window.sessionStorage,
     class { constructor() { this.items = { add: () => {} }; } },
     class { constructor(p, n) { this.parts = p; this.name = n; } },
     class { constructor(t) { this.type = t; } },
     class { constructor(t) { this.type = t; } },
     class { constructor(t, init) { this.type = t; Object.assign(this, init || {}); } },
     (fn) => { tickFns.push(fn); return tickFns.length; }, () => {}, () => 1, () => {});
  const tick = () => tickFns[tickFns.length - 1]();

  /* login form मौजूद */
  els['sap-user'] = mk('sap-user');
  els['sap-password'] = mk('sap-password', { type: 'password' });
  els['LOGON_BUTTON'] = mk('LOGON_BUTTON', { tag: 'DIV' });
  run();
  tick(); /* BOOT → LOGIN → fillLogin → LOGIN_WAIT */
  check('पहला login भरा गया', () => {
    assert.ok(posted.some((m) => m.stage === 'LOGIN_WAIT'));
    assert.equal(els['sap-user'].value, 'u');
  });
  /* login सफल — form गया, SAP की सामान्य screen आई */
  delete els['sap-user']; delete els['sap-password']; delete els['LOGON_BUTTON'];
  tick(); /* LOGIN_WAIT → EASY_ACCESS */
  tick(); /* EASY_ACCESS → SESSION_RESET (logout) */
  check('login सफल → SESSION_RESET (logout) तुरंत — दोबारा login वाला cycle', () => {
    assert.ok(posted.some((m) => m.stage === 'SESSION_RESET'), 'SESSION_RESET posted');
    assert.ok(navs.some((n) => String(n).includes('/sap/public/icf/logoff')), 'logoff navigation: ' + navs[0]);
    assert.ok(window.sessionStorage.getItem('kr_reset_r72') === '1', 'flag set — fresh driver loop नहीं करेगा');
    assert.ok(window.sessionStorage.getItem('kr_back_r72'), 'webgui URL संभाला (backNav के लिए)');
  });
  /* logoff के बाद fresh driver — page पर न login form, न upload screen
     (logoff message page) → वापस webgui URL पर जाओ */
  tickFns.length = 0; window.__KAURIRAM_AUTO__ = undefined;
  document.body.innerText = 'Logoff message page';
  run(); tick();
  check('logoff page से वापस webgui URL (वहाँ से दूसरा login)', () => {
    assert.ok(navs.some((n) => String(n).includes('webgui')), 'backNav to webgui');
    assert.ok(window.sessionStorage.getItem('kr_backed_r72') === '1', 'backNav एक ही बार');
  });
  /* दूसरा login: webgui URL पर login form आई → fresh driver → fillLogin */
  tickFns.length = 0; window.__KAURIRAM_AUTO__ = undefined;
  document.body.innerText = 'S4P logon page';
  els['sap-user'] = mk('sap-user');
  els['sap-password'] = mk('sap-password', { type: 'password' });
  els['LOGON_BUTTON'] = mk('LOGON_BUTTON', { tag: 'DIV' });
  run(); tick();
  check('दूसरा login भरा गया', () => {
    assert.equal(els['sap-user'].value, 'u', 'user दोबारा fill');
    assert.ok(posted.filter((m) => m.stage === 'LOGIN_WAIT').length >= 2, 'दो LOGIN_WAIT');
  });
  /* दूसरा login सफल → अब cycle नहीं, सीधे nav */
  delete els['sap-user']; delete els['sap-password']; delete els['LOGON_BUTTON'];
  const stagesAfter = posted.length;
  tick(); tick();
  check('दूसरे login के बाद cycle नहीं — सीधा T-Code nav', () => {
    const resets = posted.filter((m) => m.stage === 'SESSION_RESET').length;
    assert.equal(resets, 1, 'कुल एक ही SESSION_RESET');
    assert.ok(posted.slice(stagesAfter).some((m) => m.stage === 'TCODE_NAV' || m.stage === 'EASY_ACCESS'), 'nav आगे बढ़ा');
  });
}

/* ════════════════════════════════════════════════════════════ */
console.log('T72-F — controller: cancel + wall-clock belt');

{
  const { InAppBrowser } = await import('@capgo/inappbrowser');
  InAppBrowser._reset();
  let done = null;
  const p = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  const pw = p.then((r) => { done = r; return r; });
  await sleep(1750);
  check('रन चालू है, cancel से पहले finish नहीं', () => assert.equal(done, null));
  const okCancel = cancelWebguiAutoUpload('⏹ टेस्ट रोका');
  const r = await pw;
  check('cancelWebguiAutoUpload → promise तुरंत resolve (cancelled)', () => {
    assert.ok(okCancel, 'cancel return true');
    assert.equal(r.ok, false);
    assert.equal(r.cancelled, true);
    assert.ok(/टेस्ट रोका/.test(r.message), r.message);
  });
  check('खत्म run का cancel → false (कोई error नहीं)', () => {
    assert.equal(cancelWebguiAutoUpload(), false);
  });
  /* नया run — RESULT अब भी काम करता है (regression guard) */
  InAppBrowser._reset();
  const p2 = startWebguiAutoUpload({ filename: 'L.txt', text: 'x\n', onProgress: () => {} });
  await sleep(1750);
  InAppBrowser._emit('messageFromWebview', { detail: { type: 'webgui_auto', stage: 'RESULT',
    detail: { msg: '384 records', ok: true, count: '384' } } });
  const r2 = await p2;
  check('cancel के बाद नया run सामान्य (RESULT ok)', () => {
    assert.equal(r2.ok, true);
    assert.ok(/384/.test(r2.message));
  });
}

/* ════════════════════════════════════════════════════════════ */
console.log('T72-G — ErpUpload watchdog / ⏹ / toggle / honest hint (source)');

{
  const src = fs.readFileSync('src/components/ErpUpload.jsx', 'utf-8');
  check('watchdog: 15 मिनट wall-clock + cancel', () => {
    assert.ok(src.includes('15 * 60 * 1000'), '15 min guard');
    assert.ok(src.includes('autoStartRef'), 'start ref');
    assert.ok(src.includes("cancelWebguiAutoUpload('⏱ 15 मिनट"), 'auto-cancel call');
  });
  check('⏹ रोकें बटन बना', () => {
    assert.ok(src.includes('⏹ रोकें'), 'button label');
    assert.ok(src.includes('autoRunning && ('), 'सिर्फ़ चालू होने पर');
  });
  check('session toggle: default ON + localStorage', () => {
    assert.ok(src.includes('erp_sap_reset'), 'key');
    assert.ok(src.includes('sapResetOn'), 'state');
    assert.ok(src.includes('sessionReset: sapResetOn'), 'controller को pass');
  });
  check('झूठा "network धीमा" गया — अनंत elapsed सेकंड', () => {
    assert.ok(!src.includes('धीमा network है — AI को और समय'), 'पुराना संदेश हटा');
    assert.ok(src.includes('सेकंड</b> से जारी'), 'elapsed display');
    assert.ok(src.includes('AI servers का load'), 'honest cause');
  });
  check('Upload Report में 🌡 तापमान सुधार section', () => {
    assert.ok(src.includes('tempFixes'), 'report data');
    assert.ok(src.includes('🌡 तापमान सुधार'), 'render block');
  });
  check('version pin: vc 50 / 1.3.44 (T95)', () => {
    const gradle = fs.readFileSync('android/app/build.gradle', 'utf-8');
    assert.ok(/versionCode 51/.test(gradle));
    assert.ok(/versionName "1\.3\.44"/.test(gradle));
  });
}

/* ════════════════════════════════════════════════════════════ */
console.log(`\nT72: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

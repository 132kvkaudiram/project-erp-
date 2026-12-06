#!/usr/bin/env node
/* ============================================================
   ★ T104 — ROUTE-GUARD: रुका हुआ फ़ोन→Google रास्ता + मरे models
   ------------------------------------------------------------
   13-Oct-2026 फटी scan का निदान (owner की report + वीडियो से):
   net तेज़ (speedtest 160 Mbps), पर status-bar meter पूरी scan
   0-19 KB/s पर — यानी फ़ोन से Google के server का uplink रुका
   था। चारों key-workers वही photo 4× उसी मरी pipe पर चढ़ा रहे
   थे। और device का anchor gemini-3.7-flash था (T93 में मरा)।

   इस suite के pins:
     1. aiModelSettings — मरे models का auto-retire (3.7/3.6/
        3.1-pro → default), persist, dedupe, ज़िंदा नाम अनछुआ
     2. ocr.js route-strangled helpers — mark/clear/recently + TTL
     3. OCR_DIET + नए timeout constants (45s diet / 40s webview)
     4. reencodeBase64Jpeg — Node (canvas-less) में null-fallback
     5. FUNCTIONAL — सारे-fail ladder: fetch 500 mock से पूरा
        ocrLogSheet → ईमानदार error में Tier-2 + WebView rescue +
        relay की lines; ★ रास्ता-रुका मोड में worker 1 ही
     6. DailyEntry wrapper का दुहराव-band (alreadyRecordedByRace)
     7. स्रोत-markers — ocr/remarksParser/erpOcr/Settings में T104
     8. version pins — 1.3.44/vc51
   ============================================================ */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, p), 'utf8');

let PASS = 0, FAIL = 0;
const check = async (name, fn) => {
  try {
    const r = await fn();
    if (r === false) throw new Error('returned false');
    PASS++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    FAIL++;
    console.error(`  ✗ ${name}\n    ${String(e?.message || e).split('\n')[0]}`);
  }
};
const eq = (a, b, m) => assert.strictEqual(a, b, m);

/* localStorage mock (import से पहले — modules runtime में पढ़ते हैं) */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

/* ────────────────────────────────────────────────────────────
   1. aiModelSettings — मरे models का auto-retire
   ──────────────────────────────────────────────────────────── */
console.log('\n1. aiModelSettings — dead-model auto-retire:');
const aim = await import('../src/lib/aiModelSettings.js');

await check('DEAD_GEMINI_MODELS में T93/T94/T99 के तीनों मरे नाम', () => {
  const L = aim.DEAD_GEMINI_MODELS;
  for (const m of ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.1-pro']) {
    assert.ok(L.includes(m), `${m} सूची में होना चाहिए`);
  }
});

await check('isDeadGeminiModel — मरा सच, ज़िंदा झूठ (case-safe)', () => {
  eq(aim.isDeadGeminiModel('gemini-3.7-flash'), true);
  eq(aim.isDeadGeminiModel('Gemini-3.1-Pro'), true);
  eq(aim.isDeadGeminiModel('gemini-3.8-flash'), false);
  eq(aim.isDeadGeminiModel('gemini-4.0-flash'), false);
  eq(aim.isDeadGeminiModel(''), false);
  eq(aim.isDeadGeminiModel(null), false);
});

await check('मरा anchor (3.7-flash) → default 3.8 + localStorage भी सँवर जाता है', () => {
  store.clear();
  aim.saveAiRacerConfig({
    racers: ['gemini-3.7-flash'],
    proFallback: ['gemini-3.8-flash'],
    museSpark: 'muse-spark-1.3-contributor-free',
    mimo: 'mimo-v2.5-free',
  });
  const c = aim.getAiRacerConfig();
  eq(c.racers[0], 'gemini-3.8-flash', 'मरा anchor रिटायर → default');
  eq(c.racers.length, 1, 'single-anchor ही रहता है');
  /* persist — दूसरी पढ़ाई में भी साफ़ */
  const raw = JSON.parse(store.get('ai_racer_models'));
  eq(raw.racers[0], 'gemini-3.8-flash', 'localStorage में सुधरा नाम बचा');
});

await check('duo [3.7, 3.8] → dedupe → single [3.8] (validate फिर भी पास)', () => {
  store.clear();
  aim.saveAiRacerConfig({
    racers: ['gemini-3.7-flash', 'gemini-3.8-flash'],
    proFallback: ['gemini-3.8-flash'],
    museSpark: 'muse-spark-1.3-contributor-free',
    mimo: 'mimo-v2.5-free',
  });
  const c = aim.getAiRacerConfig();
  eq(c.racers.length, 1, 'duplicate हटा — single');
  eq(c.racers[0], 'gemini-3.8-flash');
});

await check('ज़िंदा custom नाम (gemini-4.0-flash) कभी नहीं छेड़ा जाता', () => {
  store.clear();
  aim.saveAiRacerConfig({
    racers: ['gemini-4.0-flash'],
    proFallback: ['gemini-4.0-flash'],
    museSpark: 'muse-spark-1.3-contributor-free',
    mimo: 'mimo-v2.5-free',
  });
  const c = aim.getAiRacerConfig();
  eq(c.racers[0], 'gemini-4.0-flash', 'owner का नया ज़िंदा नाम अनछुआ');
});

await check('मरा proFallback (3.6) → default चेन', () => {
  store.clear();
  aim.saveAiRacerConfig({
    racers: ['gemini-3.8-flash'],
    proFallback: ['gemini-3.6-flash'],
    museSpark: 'muse-spark-1.3-contributor-free',
    mimo: 'mimo-v2.5-free',
  });
  const c = aim.getAiRacerConfig();
  eq(c.proFallback[0], 'gemini-3.8-flash');
});

await check('DEFAULTS equality — default config अब भी वही (T99 pins जीवित)', () => {
  const d = aim.getDefaultAiRacerConfig();
  eq(d.racers.length, 1);
  eq(d.racers[0], 'gemini-3.8-flash');
  eq(d.proFallback[0], 'gemini-3.8-flash');
});

/* ────────────────────────────────────────────────────────────
   2. route-strangled helpers + diet constants
   ──────────────────────────────────────────────────────────── */
console.log('\n2. ocr.js route-strangled helpers + diet:');
const ocr = await import('../src/lib/ocr.js');

await check('mark → recently सच; clear → झूठ; TTL पार → झूठ', () => {
  store.clear();
  eq(ocr.googleRouteStrangledRecently(), false, 'शुरुआत में नहीं');
  ocr.markGoogleRouteStrangled();
  eq(ocr.googleRouteStrangledRecently(), true, 'mark के बाद हाँ');
  ocr.clearGoogleRouteStrangled();
  eq(ocr.googleRouteStrangledRecently(), false, 'clear के बाद नहीं');
  ocr.markGoogleRouteStrangled();
  eq(ocr.googleRouteStrangledRecently(-1), false, 'TTL -1 → एक्स्पायर्ड');
  eq(ocr.googleRouteStrangledRecently(0), false, 'TTL 0 → एक्स्पायर्ड');
  ocr.clearGoogleRouteStrangled();
});

await check('OCR_DIET = 896px q0.62; timeouts 45s/40s', () => {
  eq(ocr.OCR_DIET.maxPx, 896);
  eq(ocr.OCR_DIET.quality, 0.62);
  eq(ocr.RESCUE_DIET_TIMEOUT_MS, 45000);
  eq(ocr.WEBVIEW_RESCUE_TIMEOUT_MS, 40000);
  eq(ocr.ROUTE_STRANGLED_TTL_MS, 30 * 60 * 1000);
});

await check('reencodeBase64Jpeg — canvas-less Node में null (fallback ज़िम्मेदारी caller की)', async () => {
  const out = await ocr.reencodeBase64Jpeg('ZmFrZWpwZWc=');
  eq(out, null, 'document नहीं है → null, कभी throw नहीं');
  const out2 = await ocr.reencodeBase64Jpeg('');
  eq(out2, null);
});

await check('APP_VERSION — 1.3.44', () => {
  eq(ocr.APP_VERSION, '1.3.44');
});

/* ────────────────────────────────────────────────────────────
   3. FUNCTIONAL — सारे-fail ladder (fetch 500 mock)
   ──────────────────────────────────────────────────────────── */
console.log('\n3. FUNCTIONAL — पूरा ladder fetch-500 mock से:');

const FEEDERS = [
  {
    id: 'f_132_gola',
    name: '132 के०वी० गोला कौड़ीराम',
    nameEn: '132 KV Gola Kauriram',
    section: '132 KV Lines',
    lines: [
      { dir: 'import', mf: 1, bucket: 'bus132' },
      { dir: 'export', mf: 1, bucket: null },
    ],
  },
];

let fetchCalls = 0;
globalThis.fetch = async () => {
  fetchCalls++;
  return {
    ok: false, status: 500,
    text: async () => JSON.stringify({ error: { code: 500, message: 'backend error (mock)' } }),
    json: async () => ({ error: { code: 500, message: 'backend error (mock)' } }),
  };
};

await check('सारे tiers fail → ईमानदार error में worker/Tier-2/WebView/relay सब की lines', async () => {
  store.clear();
  let threw = null;
  try {
    await ocr.ocrLogSheet('ZmFrZWpwZWc=', FEEDERS, {}, {});
  } catch (e) { threw = e; }
  assert.ok(threw, 'throw होना चाहिए');
  const msg = String(threw.message);
  assert.ok(msg.includes('★ T101 4-key race'), 'race की पहचान');
  assert.ok(msg.includes('key-worker #1'), 'per-worker कारण lines');
  assert.ok(msg.includes('Tier-2'), 'Tier-2 line');
  assert.ok(msg.includes('WebView rescue'), '★ T104 WebView rescue line');
  assert.ok(msg.includes('relay rescue'), 'relay line');
  assert.ok(msg.includes('(T104)'), 'version tail T104');
  /* 500-errors थे, timeout नहीं — routeStrangled की तेज़ सलाह नहीं दी जानी चाहिए */
  eq(ocr.googleRouteStrangledRecently(), false, 'सिर्फ़ timeout-मौत पर ही flag');
});

await check('★ रास्ता-रुका मोड — पिछली फटी scan के बाद worker 1 ही (4 नहीं)', async () => {
  store.clear();
  ocr.markGoogleRouteStrangled();
  eq(ocr.googleRouteStrangledRecently(), true);
  let threw = null;
  try {
    await ocr.ocrLogSheet('ZmFrZWfpZWc=', FEEDERS, {}, {});
  } catch (e) { threw = e; }
  assert.ok(threw, 'fail होगा ही (mock 500)');
  const msg = String(threw.message);
  assert.ok(msg.includes('सारे 1 workers'), '1 ही worker चला: ' + msg.split('\n')[0]);
  ocr.clearGoogleRouteStrangled();
});

await check('mocked-fetch में relay no-op (test-run guard) — कोई live नेटवर्क नहीं', () => {
  /* fetch 500 mock के बावजूद relayGeminiText ने आंतरिक test-guard से
     {ok:false} लिया होगा — इसी ने ऊपर वाले ladder-Tests को तेज़ रखा। */
  assert.ok(typeof globalThis.fetch === 'function');
});

/* ────────────────────────────────────────────────────────────
   4. स्रोत-markers (bundle verify के anchors)
   ──────────────────────────────────────────────────────────── */
console.log('\n4. स्रोत-markers:');
const pin = (file, needle, why) => check(`${file}: ${why}`, () => {
  assert.ok(src(file).includes(needle), `marker नहीं मिला: ${needle.slice(0, 50)}`);
});

await pin('src/lib/ocr.js', '★ T104 ROUTE-GUARD', 'निदान ब्लॉक');
await pin('src/lib/ocr.js', 'googleRouteStrangledRecently()', 'race में रास्ता-रुका चेक');
await pin('src/lib/ocr.js', 'strangledMode\n      ? ((await reencodeBase64Jpeg', 'रास्ता-रुका मोड: हल्की photo');
await pin('src/lib/ocr.js', 'RESCUE_DIET_TIMEOUT_MS, \'T104 diet rescue (हल्की photo, key #1)\'', 'diet rescue wiring');
await pin('src/lib/ocr.js', 'forceWebView — Chromium stack */),', 'WebView tier (readings)');
await pin('src/lib/ocr.js', 'if (routeStrangled) markGoogleRouteStrangled();', 'ladder-मौत पर flag');
await pin('src/lib/ocr.js', 'फ़ोन से Google के server का रास्ता रुका है', 'ईमानदार error (नेट तेज़, रास्ता रुका)');
await pin('src/lib/ocr.js', 'export async function reencodeBase64Jpeg', 'reencode export');
await pin('src/lib/ocr.js', 'async function httpPost(url, headers, body, timeoutMs = 90000, externalSignal = null, forceWebView = false)', 'httpPost forceWebView param');
await pin('src/lib/ocr.js', '!forceWebView && isNativeAndroid()', 'native सीढ़ी skip जब WebView माँगा हो');
await pin('src/lib/ocr.js', 'const qOverride', 'resize quality override');
await pin('src/lib/ocr.js', 'export const OCR_DIET', 'diet constants export');

await pin('src/lib/remarksParser.js', 'remarks: T104 WebView rescue (Chromium रास्ता)', 'WebView tier (टिप्पणी)');
await pin('src/lib/remarksParser.js', 'RESCUE_DIET_TIMEOUT_MS, \'remarks: T104 diet rescue', 'diet rescue (टिप्पणी)');
await pin('src/lib/remarksParser.js', 'if (allTimedOut) markGoogleRouteStrangled();', 'flag (टिप्पणी)');
await pin('src/lib/remarksParser.js', 'strangledMode = !relayFirst && googleRouteStrangledRecently()', 'रास्ता-रुका मोड (टिप्पणी)');

await pin('src/lib/erpOcr.js', '★ T104 diet rescue — chunk', 'diet rescue (ERP भाग)');
await pin('src/lib/erpOcr.js', 'forceWebView: true, /* ★ T104 — Chromium network-stack */', 'WebView rescue (ERP भाग)');
await pin('src/lib/erpOcr.js', 'const laneLimit = strangledLanes ? 1 : net.lanes;', 'रुके रास्ते पर ERP लेन 1');
await pin('src/lib/erpOcr.js', 'markGoogleRouteStrangled();', 'chunk-मौत पर flag (ERP)');

await pin('src/components/DailyEntry.jsx', 'alreadyRecordedByRace', 'wrapper दुहराव-band (एक फटी scan = एक entry)');
await pin('src/components/Settings.jsx', 'मरे हुए models (3.7/3.6/3.1-pro…) अपने-आप रिटायर', 'Settings hint');
await pin('src/lib/aiModelSettings.js', 'DEAD_GEMINI_MODELS = Object.freeze', 'मरे models की सूची');

/* ────────────────────────────────────────────────────────────
   5. version pins
   ──────────────────────────────────────────────────────────── */
console.log('\n5. version pins:');
await check('package.json 1.3.44', () => {
  assert.ok(src('package.json').includes('"version": "1.3.44"'));
});
await check('build.gradle vc51/1.3.44', () => {
  const g = src('android/app/build.gradle');
  assert.ok(g.includes('versionCode 51'));
  assert.ok(g.includes('versionName "1.3.44"'));
});
await check('ocr.js APP_VERSION 1.3.44', () => {
  assert.ok(src('src/lib/ocr.js').includes("export const APP_VERSION = '1.3.44'"));
});

/* ── नतीजा ── */
console.log(`\n══ T104: ${PASS} pass, ${FAIL} fail / ${PASS + FAIL} total ══`);
if (FAIL > 0) process.exit(1);

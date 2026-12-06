#!/usr/bin/env node
/* ============================================================
   ★ T102 — OCR UPTIME + सुपाबेस रिले + आइकन फ़िक्स (13-Oct-2026)
   ------------------------------------------------------------
   Owner की तीन शिकायतें, तीनों के pins:
     1. "कोई ocr नहीं हो रहा — थोड़ी देर चलने के बाद एरर"
        → धीमे नेट पर 4-worker race लेनों तक (netLane से), रिले
           rescue, version-ईमानदारी हर error में
     2. "आप ने apk बिल्ड करते समय icon नहीं लगायी है क्या?"
        → adaptive लेयर फिर से बने (इम्बलम 62% सुरक्षित सर्कल में),
           XML से 16.7% इनसेट हटे, legacy/round आइकन भी
     3. "फोटो सुपाबेस पर जाए और जेमिनी वहां से ocr निकाले तो?"
        → relayOcr.js (auto/first/off) + edge-function deliverable +
           relay-first में worker 1 ही (चार keys वहाँ race करती हैं)
   ============================================================ */
import { readFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import assert from 'node:assert/strict';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, p), 'utf8');

let PASS = 0, FAIL = 0;
const _log = console.log.bind(console);
const _err = console.error.bind(console);
const check = async (name, fn) => {
  try {
    const r = await fn();
    if (r === false) throw new Error('returned false');
    PASS++; _log(`  ✓ ${name}`);
  } catch (e) {
    FAIL++; _err(`  ✗ ${name}\n    → ${e.message?.split('\n')[0] || e}`);
  }
};
const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg || 'equal?'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

/* localStorage mock — import से पहले */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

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
const READINGS = {
  'f_132_gola::import': { prev: 100, curr: 200 },
  'f_132_gola::export': { prev: 50, curr: 75 },
};

console.log('\n── T102-1: relayOcr.js इकाई — modes + transport ──');
const relay = await import('../src/lib/relayOcr.js');
const ocr = await import('../src/lib/ocr.js');

await check('default mode = auto (localStorage खाली)', () => {
  store.clear();
  eq(relay.getRelayMode(), 'auto', 'default');
});
await check('setRelayMode first/off round-trip', () => {
  relay.setRelayMode('first'); eq(relay.getRelayMode(), 'first');
  relay.setRelayMode('off'); eq(relay.getRelayMode(), 'off');
  relay.setRelayMode('auto'); eq(relay.getRelayMode(), 'auto');
});
await check('invalid mode चुपचाप reject', () => {
  relay.setRelayMode('nonsense');
  eq(relay.getRelayMode(), 'auto', 'अपरिवर्तित');
});
await check('RELAY_MODES = [auto, first, off]', () => {
  eq(JSON.stringify(relay.RELAY_MODES), JSON.stringify(['auto', 'first', 'off']));
});

let relayCalls = 0;
const mkTransport = (status, text) => async (url, headers, body, ms) => {
  relayCalls++;
  /* contract: {ok, status, text: string} — relayOcr का _post */
  return { ok: status === 200, status, text };
};

await check('relayAvailable: 404 (deploy नहीं) → false', async () => {
  relay._setRelayTransportForTests(mkTransport(404, 'not found'));
  eq(await relay.relayAvailable({ force: true }), false);
});
await check('relayAvailable: 200 → true + 10min cache (दूसरी कॉल free)', async () => {
  relayCalls = 0;
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({ ok: true, pong: true })));
  eq(await relay.relayAvailable({ force: true }), true);
  eq(await relay.relayAvailable(), true);
  eq(relayCalls, 1, 'कैश से दूसरी कॉल नहीं');
});
await check('relayGeminiText: ok=true जवाब parse', async () => {
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({
    ok: true, text: JSON.stringify(READINGS), finishReason: 'STOP', keyIndex: 2,
  })));
  const r = await relay.relayGeminiText({ base64jpeg: 'QUJD', prompt: 'पढ़ो', maxOutputTokens: 1024 });
  eq(r.keyIndex, 2);
  eq(r.finishReason, 'STOP');
  assert(r.text.includes('f_132_gola'));
});
await check('relayGeminiText: ok=false → null (कोई throw नहीं)', async () => {
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({ ok: false, error: 'all keys failed' })));
  eq(await relay.relayGeminiText({ base64jpeg: 'QUJD', prompt: 'x' }), null);
});
await check('relayGeminiText: HTTP 502 → null', async () => {
  relay._setRelayTransportForTests(mkTransport(502, 'bad gateway'));
  eq(await relay.relayGeminiText({ base64jpeg: 'QUJD', prompt: 'x' }), null);
});
await check('relayGeminiText: transport throw → null (चुपचाप)', async () => {
  relay._setRelayTransportForTests(async () => { throw new Error('network down'); });
  eq(await relay.relayGeminiText({ base64jpeg: 'QUJD', prompt: 'x' }), null);
});

console.log('\n── T102-2: geminiVisionJson रिले-पहला branch (functional) ──');
let googleCalls = 0;
globalThis.fetch = async (url) => {
  if (String(url).includes('generativelanguage.googleapis.com')) { googleCalls++; }
  return { ok: false, status: 500, text: async () => '', json: async () => ({}) };
};

await check('mode=first + relay जीत → __model "सुपाबेस रिले", Google को 0 कॉल', async () => {
  store.clear(); relay.setRelayMode('first');
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({
    ok: true, text: JSON.stringify(READINGS), finishReason: 'STOP', keyIndex: 1,
  })));
  googleCalls = 0;
  const res = await ocr.geminiVisionJson('QUJD', { prompt: 'पढ़ो' });
  assert(res && res.__model && res.__model.includes('सुपाबेस रिले'), 'model tag: ' + res?.__model);
  assert(res['f_132_gola::import'] && res['f_132_gola::import'].curr === 200, 'readings आईं');
  eq(googleCalls, 0, 'direct Google call नहीं हुआ');
});
await check('mode=first + relay फेल → direct chain पर गिरता है', async () => {
  relay._setRelayTransportForTests(mkTransport(404, 'no function'));
  googleCalls = 0;
  try {
    await ocr.geminiVisionJson('QUJD', { prompt: 'पढ़ो' });
    assert(false, '500-mock पर direct chain को throw करना चाहिए था');
  } catch (e) {
    assert(String(e.message).includes('Gemini OCR नहीं हो सका'), 'ईमानदार direct error: ' + e.message.slice(0, 60));
  }
  assert(googleCalls > 0, 'relay fail पर direct chain चला (' + googleCalls + ' calls)');
});

console.log('\n── T102-3: पूरा ocrLogSheet रिले-पहला + रिले rescue (functional) ──');
const { setOcrProvider, getOcrProvider } = ocr;
await check('ocrLogSheet first-mode: race में 1 worker, जीत रिले से', async () => {
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({
    ok: true, text: JSON.stringify(READINGS), finishReason: 'STOP', keyIndex: 3,
  })));
  googleCalls = 0;
  const logs = [];
  const origLog = console.log; console.log = (...a) => logs.push(a.join(' '));
  try {
    const res = await ocr.ocrLogSheet('QUJD', FEEDERS);
    assert(res.__model && res.__model.includes('सुपाबेस रिले'), 'model: ' + res.__model);
    const raceLine = logs.find(l => l.includes('T101 4-KEY PARALLEL')) || '';
    assert(raceLine.includes('1 × gemini-3.8-flash workers'), '1 worker: ' + raceLine.slice(0, 80));
    assert(raceLine.includes('रिले-पहला'), 'रिले-पहला लेबल: ' + raceLine.slice(0, 120));
  } finally { console.log = origLog; }
  eq(googleCalls, 0, 'पूरे flow में Google को 0 कॉल — सब सुपाबेस से');
});
await check('ocrLogSheet auto-mode सब direct फेल → रिले rescue से बचती है', async () => {
  store.clear(); relay.setRelayMode('auto');
  googleCalls = 0;
  const res = await ocr.ocrLogSheet('QUJD', FEEDERS);
  assert(googleCalls > 0, 'direct पहले चला (' + googleCalls + ' calls)');
  assert(res.__model && res.__model.includes('सुपाबेस रिले'), 'rescue ने जीता: ' + res.__model);
  assert(res.__agents && res.__agents.some(a => String(a.tag).includes('सुपाबेस रिले')), 'scorecard में relay लाइन');
});
await check('mode=off → रिले कभी नहीं (सब direct, ईमानदार throw)', async () => {
  relay.setRelayMode('off');
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({ ok: true, text: '{}' })));
  relayCalls = 0;
  try {
    await ocr.ocrLogSheet('QUJD', FEEDERS);
    assert(false, 'throw होना चाहिए था');
  } catch (e) {
    assert(String(e.message).includes('fail हो गए'), 'ईमानदार race error');
    assert(String(e.message).includes('v1.3.44'), 'version भी बताई');
  }
  eq(relayCalls, 0, 'off में relay transport छुआ तक नहीं');
});

console.log('\n── T102-4: धीमा नेट → race की चौड़ाई लेनों तक ──');
const ocrSrc = src('src/lib/ocr.js');
const rpSrc = src('src/lib/remarksParser.js');
await check('ocr.js: nWorkers = min(KEY_RACE_SIZE, keyPool, netLanes)', () => {
  assert(ocrSrc.includes('Math.min(KEY_RACE_SIZE, keyPool.length, netLanes)'), 'lane-cap गणित');
  assert(ocrSrc.includes('netPlan(collectNetInfo())'), 'netLane जुड़ा');
});
await check('remarksParser.js: वही lane-cap', () => {
  assert(rpSrc.includes('Math.min(KEY_RACE_SIZE, keyPool.length, netLanes)'), 'lane-cap गणित');
});
await check('Node (नेट-जानकारी नहीं) → fast → 4 workers ही (T101 जैसा)', async () => {
  store.clear(); relay.setRelayMode('auto');
  relay._setRelayTransportForTests(mkTransport(200, JSON.stringify({ ok: true, text: JSON.stringify(READINGS) })));
  const logs = [];
  const origLog = console.log; console.log = (...a) => logs.push(a.join(' '));
  try { await ocr.ocrLogSheet('QUJD', FEEDERS); } finally { console.log = origLog; }
  const raceLine = logs.find(l => l.includes('T101 4-KEY PARALLEL')) || '';
  assert(raceLine.includes('4 × gemini-3.8-flash workers'), 'fast net = 4 workers: ' + raceLine.slice(0, 60));
});

console.log('\n── T102-5: तीनों सेक्शन के source-pins ──');
const erpSrc = src('src/lib/erpOcr.js');
const upSrc = src('src/components/ErpUpload.jsx');
const setSrc = src('src/components/Settings.jsx');
await check('erpOcr.js: per-chunk रिले rescue + signal-guard', () => {
  assert(erpSrc.includes('T102: RELAY RESCUE'), 'rescue block');
  assert(erpSrc.includes('if (signal && signal.aborted) throw err;'), 'deadline-पार rescue skip');
});
await check('erpOcr.js: ईमानदार error में version', () => {
  assert(erpSrc.includes('ऐप v${APP_VERSION} (T103)') || erpSrc.includes('ऐप v'), 'version line');
});
await check('ErpUpload.jsx: scan-log में appVersion + overlay में v1.3.44', () => {
  assert(upSrc.includes('appVersion: APP_VERSION'), 'scan-log appVersion');
  assert(upSrc.includes('· v${APP_VERSION}'), 'overlay version');
});
await check('Settings.jsx: रिले card (3 modes + जाँच बटन)', () => {
  assert(setSrc.includes('सुपाबेस रिले — photo सुपाबेस से पढ़ाई'), 'card title');
  assert(setSrc.includes('रिले जाँचें'), 'probe button');
  assert(setSrc.includes('RELAY_MODES.map'), 'तीन modes');
});
await check('remarksParser.js: रिले rescue + version line', () => {
  assert(rpSrc.includes('★ T102 (owner idea 13-Oct-2026): सुपाबेस RELAY RESCUE'), 'rescue block');
  /* ★ T104: version tail अब T104 (route-guard) पर। */
  assert(rpSrc.includes('ऐप v${APP_VERSION} (T104)'), 'version line');
});
await check('relayOcr.js: endpoint + env-based anon-key + secret', () => {
  const rsrc = src('src/lib/relayOcr.js');
  assert(rsrc.includes('functions/v1/ocr-relay'), 'endpoint');
  assert(rsrc.includes('VITE_SUPABASE_'), 'anon key env');
  assert(rsrc.includes('VITE_OCR_RELAY_SECRET'), 'secret env');
});

console.log('\n── T102-6: आइकन फ़िक्स (owner शिकायत #2) ──');
const res = (p) => join(root, 'android/app/src/main/res', p);
await check('adaptive foreground सभी densities में मौजूद + सही आकार', () => {
  const px = { mdpi: 108, hdpi: 162, xhdpi: 216, xxhdpi: 324, xxxhdpi: 432 };
  for (const [dpi, size] of Object.entries(px)) {
    const p = res(`mipmap-${dpi}/ic_launcher_foreground.png`);
    assert(existsSync(p), p + ' गायब');
    const st = statSync(p);
    assert(st.size > 2000, `${dpi} foreground बहुत छोटा (${st.size}B) — खाली लगता`);
    /* PNG dims IHDR से */
    const b = readFileSync(p);
    const w = b.readUInt32BE(16), h = b.readUInt32BE(20);
    eq(w, size, dpi + ' width'); eq(h, size, dpi + ' height');
  }
});
await check('adaptive XML: इनसेट हटे (16.7% नहीं)', () => {
  for (const f of ['ic_launcher.xml', 'ic_launcher_round.xml']) {
    const x = readFileSync(res('mipmap-anydpi-v26/' + f), 'utf8');
    assert(!x.includes('16.7%'), f + ' में अभी भी पुराना inset');
    assert(x.includes('inset="0%"'), f + ' inset 0%');
  }
});
await check('background = सफेद रंग (values backup)', () => {
  const x = readFileSync(res('values/ic_launcher_background.xml'), 'utf8');
  assert(x.includes('#FFFFFF'), 'white');
});
await check('legacy ic_launcher.png सभी densities में', () => {
  const px = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 };
  for (const [dpi, size] of Object.entries(px)) {
    for (const f of ['ic_launcher.png', 'ic_launcher_round.png']) {
      const p = res(`mipmap-${dpi}/${f}`);
      assert(existsSync(p), p + ' गायब');
      const b = readFileSync(p);
      eq(b.readUInt32BE(16), size, `${dpi}/${f} width`);
    }
  }
});
await check('Capacitor स्रोत संसाधन भी ताज़ा (icon-foreground/background)', () => {
  for (const f of ['icon-foreground.png', 'icon-background.png', 'icon-square.png']) {
    assert(existsSync(join(root, 'resources', f)), f + ' गायब');
  }
});

console.log('\n── T102-7: edge-function deliverable ──');
await check('supabase/functions/ocr-relay/index.ts मौजूद + env-configured secrets', () => {
  const f = join(root, 'supabase/functions/ocr-relay/index.ts');
  assert(existsSync(f), f + ' गायब');
  const t = readFileSync(f, 'utf8');
  assert(t.includes('gemini-3.8-flash'), 'model');
  assert(t.includes("Deno.env.get('RELAY_SECRET')"), 'relay secret env');
  assert(t.includes('Promise.allSettled'), 'first-valid race');
  assert(t.includes("Deno.env.get('GEMINI_KEYS')"), 'gemini keys env');
  assert(t.includes('x-relay-secret'), 'secret check');
});
await check('relayOcr + edge-function दोनों env secrets का उपयोग करते हैं', () => {
  const t = readFileSync(join(root, 'supabase/functions/ocr-relay/index.ts'), 'utf8');
  const r = src('src/lib/relayOcr.js');
  assert(t.includes("Deno.env.get('RELAY_SECRET')"), 'edge function secret env');
  assert(r.includes('VITE_OCR_RELAY_SECRET'), 'client secret env');
});

console.log('\n── T102-8: संस्करण pins ──');
await check('package.json 1.3.44 + build.gradle vc51/1.3.44', () => {
  eq(JSON.parse(src('package.json')).version, '1.3.44');
  const g = src('android/app/build.gradle');
  assert(g.includes('versionCode 51'), 'vc51');
  assert(g.includes('versionName "1.3.44"'), '1.3.44');
});
await check('ocr.js APP_VERSION = 1.3.44', () => {
  eq(ocr.APP_VERSION, '1.3.44');
});

console.log(`\n══ T102: ${PASS} pass, ${FAIL} fail / ${PASS + FAIL} total ══`);
process.exit(FAIL > 0 ? 1 : 0);

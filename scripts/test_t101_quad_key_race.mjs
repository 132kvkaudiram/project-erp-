#!/usr/bin/env node
/* ============================================================
   ★ T101 — 4-KEY × GEMINI-3.8-FLASH PARALLEL OCR (12-Oct-2026)
   ------------------------------------------------------------
   Owner directive (शब्दशः):
     "अपने पास जैमिनी की 4 keys हैं जिसमे एक प्रीमियम है बाकी 3
      जनरल keys. तो हर key के लिए हम अलग अलग जैमिनी 3.8 फ्लैश से
      ओसीआर कराएं तो? एक साथ जैमिनी के 4 x3.8 flash मॉडल काम
      करेंगे — एक साथ चार गुना काम होगा। हर ocr के लिए जैमिनी
      3.8 फ्लैश से ओसीआर कराते हैं। कोई मॉनिटर नहीं। ocr किया
      हुआ रिजल्ट ही final होगा।"

   इलाज (यह suite इन्हें pin करती है):
     1. raceStartKey(i) — हमेशा round-robin (T79 "सब प्रीमियम
        से" retire) — 4 slots = 4 अलग keys
     2. Readings (Daily Energy) race: 4 key-workers समानांतर,
        पहली वैध पढ़ाई FINAL — बाक़ी उसी क्षण abort
     3. Remarks (Supply Position) race: वही 4-key parallel
     4. ERP (Upload to ERP): हर भाग अपनी key से (keySlot/keyBase),
        cross-check + strip-scan अब DEFAULT OFF (कोई मॉनिटर नहीं)
     5. Zen tiers (Muse/MiMo) auto-ladder से RETIRE — हर OCR
        3.8-flash से
     6. ईमानदार गिनती/labels नए ढंग के
   ============================================================ */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, p), 'utf8');

let PASS = 0, FAIL = 0;
const check = (name, fn) => {
  try {
    const r = fn();
    if (r === false) throw new Error('returned false');
    PASS++; console.log(`  ✓ ${name}`);
  } catch (e) {
    FAIL++; console.error(`  ✗ ${name}\n    → ${e.message?.split('\n')[0] || e}`);
  }
};
const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg || 'equal?'}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`); };

/* localStorage mock — ocr.js import से पहले */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const PREMIUM = 'AQ.Test-premium-key-0000000000000000000000000000000';
const K1 = 'AQ.Test-fallback-key1-000000000000000000000000000000';
const K2 = 'AQ.Test-fallback-key2-000000000000000000000000000000';
const K3 = 'AQ.Test-fallback-key3-000000000000000000000000000000';
globalThis.__KAURIRAM_OCR_KEYS__ = { gemini: [PREMIUM, K1, K2, K3] };

const ocr = await import('../src/lib/ocr.js');
const erpOcr = await import('../src/lib/erpOcr.js');
const aiModelSettings = await import('../src/lib/aiModelSettings.js');

const ocrSrc = src('src/lib/ocr.js');
const rpSrc = src('src/lib/remarksParser.js');
const erpSrc = src('src/lib/erpOcr.js');
const upSrc = src('src/components/ErpUpload.jsx');
const settingsSrc = src('src/components/Settings.jsx');

console.log('\n── 1. KEY_RACE_SIZE + round-robin spread ──');

check('KEY_RACE_SIZE export है (= 4)', () => {
  eq(ocr.KEY_RACE_SIZE, 4, 'KEY_RACE_SIZE');
});

check('raceStartKey: 4 slots = 4 अलग keys (premium + 3 जनरल)', () => {
  const got = [0, 1, 2, 3].map((i) => ocr.raceStartKey(i));
  eq(got[0], PREMIUM, 'worker #1 premium');
  eq(got[1], K1); eq(got[2], K2); eq(got[3], K3);
  eq(new Set(got).size, 4, 'चारों distinct');
});

check('raceStartKey: wrap-around — slot 4 फिर premium पर', () => {
  eq(ocr.raceStartKey(4), ocr.raceStartKey(0));
});

check('raceStartKey: negative slot भी safe', () => {
  const k = ocr.raceStartKey(-1);
  if (typeof k !== 'string' || !k.startsWith('AQ.')) throw new Error('key नहीं लौटी');
});

check('हर worker की chain में बाक़ी 3 keys 429 पर घूमती हैं (resilience)', () => {
  const a = ocr.buildGeminiAttemptList(K2);
  const keys = [...new Set(a.map((x) => x.key))];
  eq(keys.length, 4, '4 keys');
  eq(keys[0], K2, 'अपनी start key पहले');
  eq(new Set(keys).size, 4, 'सब distinct');
  a.forEach((x) => eq(x.model, 'gemini-3.8-flash', 'हर OCR 3.8-flash से'));
});

console.log('\n── 2. ocr.js — readings race: 4-KEY PARALLEL, पहली वैध पढ़ाई FINAL ──');

check('T101 block मौजूद (owner directive comment)', () => {
  if (!ocrSrc.includes('★ T101 4-KEY PARALLEL RACE (owner directive 12-Oct-2026)')) throw new Error('block header गायब');
});

check('default (single-anchor) race-width: min(keys, netLanes) + रिले-पहला/रास्ता-रुका में 1 worker (★ T102/T104)', () => {
  /* ★ T104: बीच में strangledMode की 1-worker गाड़ी जुड़ी — रुके रास्ते
     पर 4 प्रतिलिपियाँ नहीं चढ़तीं (13-Oct की फटी scan का इलाज)। */
  if (!/const nWorkers = relayFirst\s*\?\s*1\s*:\s*strangledMode\s*\?\s*1\s*:\s*Math\.max\(1, Math\.min\(KEY_RACE_SIZE, keyPool\.length, netLanes\)\)/.test(ocrSrc)) {
    throw new Error('nWorkers formula (T102+T104) गायब');
  }
  if (!/netPlan\(collectNetInfo\(\)\)/.test(ocrSrc)) throw new Error('netLane wiring गायब');
  if (!/googleRouteStrangledRecently\(\)/.test(ocrSrc)) throw new Error('★ T104 रास्ता-रुका चेक गायब');
});

check('हर worker अपनी start key लेता है (raceStartKey(i) → startKeys[i])', () => {
  if (!/const startKeys = Array\.from\(\{ length: nWorkers \}, \(_, i\) => raceStartKey\(i\)\)/.test(ocrSrc)) {
    throw new Error('startKeys spread गायब');
  }
});

check('पहली वैध पढ़ाई = FINAL — winner latch + बाक़ी workers का abort', () => {
  if (!/if \(value && winnerIdx < 0\) \{/.test(ocrSrc)) throw new Error('winner latch गायब');
  if (!/acs\[j\]\.abort\(\)/.test(ocrSrc)) throw new Error('loser abort गायब');
  if (!/पहली वैध पढ़ाई = FINAL/.test(ocrSrc)) throw new Error('FINAL semantics comment गायब');
});

check('कोई vote नहीं — T101 path में voteReadings नहीं बुलाता', () => {
  /* winner block return होता है — नीचे duo-wala vote path केवल proP
     (Settings duo restore) पर पहुँचता है */
  const t101 = ocrSrc.slice(
    ocrSrc.indexOf('★ T101 4-KEY PARALLEL RACE'),
    ocrSrc.indexOf('/* ★ T99: anchor job हमेशा')
  );
  if (t101.includes('voteReadings(')) throw new Error('T101 path में vote बुला रहा है');
  if (!t101.includes('buildAgentReport')) throw new Error('scorecard telemetry गायब');
});

check('★ T101: Zen tiers (Muse/MiMo) auto-ladder से RETIRE — T101 path में ocrWithZenModel नहीं', () => {
  const t101 = ocrSrc.slice(
    ocrSrc.indexOf('★ T101 4-KEY PARALLEL RACE'),
    ocrSrc.indexOf('/* ★ T99: anchor job हमेशा')
  );
  if (t101.includes('ocrWithZenModel(')) throw new Error('Zen tier अब भी T101 path में');
  if (!t101.includes('Zen (Muse/MiMo) tiers RETIRE')) throw new Error('retire comment गायब');
});

check('superseded scorecard status + agentReportLine case', () => {
  if (!/status: 'superseded'/.test(ocrSrc)) throw new Error("status: 'superseded' गायब");
  if (!/case 'superseded':/.test(ocrSrc)) throw new Error('agentReportLine case गायब');
});

check('slow-network rescue + Tier-2 retry (8192) अब भी T101 failure-path में', () => {
  const t101 = ocrSrc.slice(
    ocrSrc.indexOf('★ T101 4-KEY PARALLEL RACE'),
    ocrSrc.indexOf('/* ★ T99: anchor job हमेशा')
  );
  if (!t101.includes('RESCUE_TIMEOUT_MS')) throw new Error('rescue गायब');
  if (!t101.includes('plan.fallback.altTags')) throw new Error('Tier-2 retry गायब');
});

check('default plan अब भी single-racer (T99 विरासत — duo केवल Settings से)', () => {
  const plan = ocr.getFastQuadPlan();
  eq(plan.readers.length, 1, 'default readers');
  eq(plan.readers[0].tag, 'gemini-3.8-flash');
});

console.log('\n── 3. remarksParser.js — टिप्पणी race: वही 4-key parallel ──');

check('T101 block मौजूद', () => {
  if (!rpSrc.includes('★ T101 4-KEY PARALLEL RACE (owner directive 12-Oct-2026)')) throw new Error('block गायब');
});

check('KEY_RACE_SIZE import हुआ', () => {
  if (!/KEY_RACE_SIZE,\n/.test(rpSrc)) throw new Error('import गायब');
});

check('पहली वैध पढ़ाई FINAL — winner latch + abort + finish(events)', () => {
  if (!/winnerIdx < 0\) \{/.test(rpSrc)) throw new Error('winner latch गायब');
  if (!/acs\[j\]\.abort\(\)/.test(rpSrc)) throw new Error('loser abort गायब');
  if (!/return finish\(res\.__events \|\| \[\], report, collectWarnings\(\[res\]\), null\)/.test(rpSrc)) {
    throw new Error('winner finish गायब');
  }
});

check('remarks T101 path में Zen tiers नहीं (हर OCR 3.8-flash)', () => {
  const t101 = rpSrc.slice(
    rpSrc.indexOf('★ T101 4-KEY PARALLEL RACE'),
    rpSrc.indexOf('// ★ A1 FIX (05-Sep-2026 full-audit): every racer owns an')
  );
  if (t101.includes('ocrWithZenModel(')) throw new Error('Zen tier T101 path में है');
});

check('remarks race पर rescue (★ T104 हल्की photo) + Tier-2 वहीं हैं', () => {
  const t101 = rpSrc.slice(
    rpSrc.indexOf('★ T101 4-KEY PARALLEL RACE'),
    rpSrc.indexOf('// ★ A1 FIX (05-Sep-2026 full-audit): every racer owns an')
  );
  /* ★ T104: 75s भारी photo rescue की जगह हल्की photo (896px) वाला
     45s diet rescue + WebView tier। */
  if (!t101.includes('RESCUE_DIET_TIMEOUT_MS')) throw new Error('★ T104 diet rescue गायब');
  if (!t101.includes('WEBVIEW_RESCUE_TIMEOUT_MS')) throw new Error('★ T104 WebView tier गायब');
  if (!t101.includes('plan.fallback.altTags')) throw new Error('Tier-2 गायब');
});

console.log('\n── 4. erpOcr.js — हर भाग अपनी key + कोई मॉनिटर नहीं ──');

check('keySlot (global part index) → keyBase — readChunk slot में जुड़ता है', () => {
  if (!/Number\(opts\.keySlot\)/.test(erpSrc)) throw new Error('keySlot opt गायब');
  if (!/racerReadChunk\(racer, img, chunk, keyBase \+ slot, sig\)/.test(erpSrc)) throw new Error('keyBase+slot wiring गायब');
});

check('racerReadChunk: preferKey raceStartKey(slot) — अब global slot से', () => {
  if (!/preferKey: raceStartKey\(slot\)/.test(erpSrc)) throw new Error('preferKey wiring बदला');
});

check('★ कोई मॉनिटर नहीं: cross-check DEFAULT OFF (explicit === true ही)', () => {
  if (!/const crossCheck = opts\.crossCheck === true && racerState\.length > 1;/.test(erpSrc)) {
    throw new Error('cross-check default-off wiring गायब');
  }
});

check('★ कोई मॉनिटर नहीं: strip-scan DEFAULT OFF (explicit === true ही)', () => {
  if (!/opts\.stripScan === true && opts\.stripBase64/.test(erpSrc)) {
    throw new Error('strip-scan default-off wiring गायब');
  }
});

check('voteCell single-value → s:"single" — OCR रिजल्ट FINAL semantics', () => {
  eq(erpOcr.voteCell([137]).s, 'single', 'एक राय = single (final)');
  eq(erpOcr.voteCell([137]).v, 137, 'value वही');
});

check('ERP racer वही single g38 (3.8-flash) + zen off default', () => {
  const racers = erpOcr.activeErpRacers(false);
  eq(racers.length, 1, 'zen बंद = 1 racer');
  eq(racers[0].model, 'gemini-3.8-flash');
  eq(racers[0].fallbackModel, null, 'मरे model पर गिरावट नहीं (T99)');
});

check('ERP read/scan deadlines वही (T90/T89): 240s/180s', () => {
  eq(erpOcr.ERP_READ_DEADLINE_MS, 240000);
  eq(erpOcr.ERP_SCAN_DEADLINE_MS, 180000);
});

console.log('\n── 5. ErpUpload.jsx — wiring + ईमानदार labels ──');

check('हर भाग keySlot: p के साथ चढ़ता है', () => {
  if (!/keySlot: p,/.test(upSrc)) throw new Error('keySlot wiring गायब');
});

check('overlay label: "4 keys × 3.8-Flash (★ T101)"', () => {
  if (!upSrc.includes("' · 4 keys × 3.8-Flash (★ T101)'")) throw new Error('overlay label गायब');
});

check('helper text: 4 keys × Gemini 3.8 Flash + कोई monitor नहीं — FINAL', () => {
  if (!/4 keys × Gemini 3\.8 Flash आपके चुने हुए/.test(upSrc)) throw new Error('helper text गायब');
  if (!/कोई monitor नहीं — OCR रिजल्ट FINAL/.test(upSrc)) throw new Error('FINAL semantics गायब');
});

check('race-toggle note अपडेटेड (T101)', () => {
  if (!/हर भाग अपनी अलग जैमिनी key पर साथ-साथ पढ़ता है \(4 keys × 3\.8-Flash\) — कोई monitor नहीं, OCR रिजल्ट FINAL/.test(upSrc)) {
    throw new Error('race-toggle note गायब');
  }
});

console.log('\n── 6. Settings.jsx — नई ईमानदार बतात ──');

check('Auto option: "★ T101: 4 Keys × 3.8-Flash Parallel"', () => {
  if (!settingsSrc.includes('Auto (★ T101: 4 Keys × 3.8-Flash Parallel)')) throw new Error('option label गायब');
});

check('description: पहली वैध पढ़ाई FINAL (कोई vote/monitor नहीं)', () => {
  if (!/पहली वैध पढ़ाई = FINAL \(कोई vote\/monitor नहीं\)/.test(settingsSrc)) throw new Error('description गायब');
});

console.log('\n── 7. Version — 1.3.44 / vc51 ──');

check('package.json version 1.3.44', () => {
  const pkg = JSON.parse(src('package.json'));
  eq(pkg.version, '1.3.44');
});

check('build.gradle: versionCode 51 + versionName 1.3.44', () => {
  const gradle = src('android/app/build.gradle');
  if (!/versionCode 51/.test(gradle)) throw new Error('versionCode 51 गायब');
  if (!/versionName "1\.3\.44"/.test(gradle)) throw new Error('versionName 1.3.44 गायब');
});

console.log('\n── 8. DEFAULTS mirror (aiModelSettings ↔ ocr.js) ──');

check('DEFAULTS.racers अब भी [gemini-3.8-flash] (T99 विरासत)', () => {
  const def = aiModelSettings.getDefaultAiRacerConfig();
  eq(def.racers.length, 1);
  eq(def.racers[0], 'gemini-3.8-flash');
});

/* ── summary ── */
console.log(`\n══ T101 4-KEY PARALLEL: ${PASS} pass, ${FAIL} fail ══`);
if (FAIL) process.exit(1);
console.log('✅ सारे contracts पक्के — 4 keys × 3.8-Flash समानांतर, कोई मॉनिटर नहीं, OCR रिजल्ट FINAL');

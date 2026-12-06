#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T92 — कॉलम-बूस्ट tier (owner directive 10-Oct-2026)
   Owner का आइडिया: "घंटे वाला कालम + एक और कालम — जितने कालम उतने
   AI एजेंट। और प्रीमियम/जैमिनी/opencode keys दे सकते हैं।"

   इलाज (चार टुकड़ों में, बिना accuracy गिराए):
   1. MULTI-KEY POOL — Settings में एक साथ कई Gemini keys;
      ≥2 user keys → हर racer/strip अपनी key पर (round-robin
      spread) — owner की दी हुई keys अब rebuild के बिना जुड़ती हैं
   2. STRIP-AWARE CROSS-CHECK — जिन भागों की दूसरी राय कॉलम-वार
      strip-scan दे दे, उनकी full-image cross-read बचती है
      (16 → 8 calls; धीमे नेट पर ~40% कम upload)
   3. ONE-WAVE STRIPS — 12 scannable blocks अब एक ही लहर में
      (पहले 8+4 दो लहरें) — strip की wall-time आधी
   4. RACE REPORT — stats.crossSaved दिखता है कि कितनी बचीं
   Run: node scripts/test_t92_column_boost.mjs
   ════════════════════════════════════════════════════════════════ */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const root = new URL('..', import.meta.url).pathname;
let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};
const acheck = async (name, fn) => {
  try { await fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

/* ── localStorage mock (पहले, ताकि ocr.js import पर ही मिले) ── */
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const ocr = await import('../src/lib/ocr.js');
const erpOcr = await import('../src/lib/erpOcr.js');
const strip = await import('../src/lib/erpStripScan.js');

const upSrc = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');
const settingsSrc = readFileSync(join(root, 'src/components/Settings.jsx'), 'utf8');
const erpOcrSrc = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf8');
const stripSrc = readFileSync(join(root, 'src/lib/erpStripScan.js'), 'utf8');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');

const PREMIUM = 'AQ.Test-premium-key-0000000000000000000000000000000';
const K1 = 'AIzaTest-key-111';
const K2 = 'AIzaTest-key-222';
const K3 = 'AQ.Test-premium-333';

/* ────────────────────────────────────────────────────────────
   1. MULTI-KEY POOL (owner: "और प्रीमियम key, जैमिनी key दे सकते हैं")
   ──────────────────────────────────────────────────────────── */
console.log('\n1. Multi-key pool (जितनी keys उतने racers पर बँटें):');

localStorage.clear();
check('बिना user key: getGeminiKeys खाली, getGeminiKey = bundled premium', () => {
  assert.deepStrictEqual(ocr.getGeminiKeys(), []);
  assert.strictEqual(ocr.getGeminiKey(), PREMIUM);
});

check('saveGeminiKeys: multiline textarea → साफ़ array + पहली key legacy slot में', () => {
  const saved = ocr.saveGeminiKeys(`  ${K1} \n\n${K2}\n${K1}, ${K3}\n`);
  assert.deepStrictEqual(saved, [K1, K2, K3], `dedupe+trim फेल: ${JSON.stringify(saved)}`);
  assert.strictEqual(localStorage.getItem('gemini_api_key'), K1, 'पहली key legacy slot में नहीं गई');
  assert.deepStrictEqual(JSON.parse(localStorage.getItem('gemini_api_keys')), [K1, K2, K3]);
});

check('getGeminiKeys: legacy single key वापस मिले भी (पुराना user, upgrade पर)', () => {
  localStorage.clear();
  localStorage.setItem('gemini_api_key', K2);
  assert.deepStrictEqual(ocr.getGeminiKeys(), [K2]);
  assert.strictEqual(ocr.getGeminiKey(), K2);
});

check('getRaceKeyPool: 3 user keys → [K1, K2, K3, ...bundled बाक़ी]', () => {
  ocr.saveGeminiKeys([K1, K2, K3]);
  const pool = ocr.getRaceKeyPool();
  assert.strictEqual(pool[0], K1);
  assert.strictEqual(pool[1], K2);
  assert.strictEqual(pool[2], K3);
  assert.ok(pool.includes(PREMIUM), 'bundled premium pool में रहनी चाहिए (fallback)');
  assert.strictEqual(new Set(pool).size, pool.length, 'pool में duplicates हैं');
  assert.ok(pool.length >= 7, `pool छोटा: ${pool.length}`);
});

check('raceStartKey T101: 0/1 user key → round-robin (हर slot अपनी key)', () => {
  localStorage.clear();
  assert.strictEqual(ocr.raceStartKey(0), PREMIUM);
  assert.notStrictEqual(ocr.raceStartKey(3), PREMIUM, 'slot 3 अब premium नहीं — अपनी key');
  ocr.saveGeminiKeys([K1]);
  assert.strictEqual(ocr.raceStartKey(0), K1);
  assert.strictEqual(ocr.raceStartKey(5), K1, 'एक ही user key + 4 bundled = pool wrap पर K1 फिर आएगी');
});

check('raceStartKey T92 spread: 3 user keys → round-robin [K1,K2,K3,K1,...]', () => {
  ocr.saveGeminiKeys([K1, K2, K3]);
  assert.strictEqual(ocr.raceStartKey(0), K1);
  assert.strictEqual(ocr.raceStartKey(1), K2);
  assert.strictEqual(ocr.raceStartKey(2), K3);
  assert.strictEqual(ocr.raceStartKey(3), PREMIUM, '4th slot अब pool की अगली key (premium) — T101 wrap');
  assert.strictEqual(ocr.raceStartKey(7), K1, 'pool (7 keys) wrap — slot 7 फिर पहली key पर');
  const pool7 = ocr.getRaceKeyPool();
  assert.strictEqual(ocr.raceStartKey(11), pool7[11 % pool7.length], 'T101: pool-wide round-robin — कोई भी slot pool से ही');
});

check('buildGeminiAttemptList: user keys primary के ठीक बाद घूमती हैं', () => {
  ocr.saveGeminiKeys([K1, K2, K3]);
  const attempts = ocr.buildGeminiAttemptList(K1, 'gemini-3.8-flash');
  assert.strictEqual(attempts[0].key, K1);
  /* अगली दो keys user की होनी चाहिए (429-rotation पहले owner की keys
     मिलती हैं, bundled बाद में) */
  const keyOrder = [...new Set(attempts.map((a) => a.key))];
  assert.strictEqual(keyOrder[1], K2);
  assert.strictEqual(keyOrder[2], K3);
  assert.ok(keyOrder.includes(PREMIUM), 'bundled fallback बरकरार');
});

/* ────────────────────────────────────────────────────────────
   2. STRIP COVERAGE + CROSS-READ का फ़ैसला (owner का कॉलम-आइडिया)
   ──────────────────────────────────────────────────────────── */
console.log('\n2. Strip-कवरेज और cross-read gate:');

const fullRow = {};
for (let i = 0; i < 21; i++) fullRow[`K${i}`] = 50 + i; /* strip max 21 cells (DCV कभी नहीं) */
const tfFailRow = {};
for (let i = 0; i < 16; i++) tfFailRow[`K${i}`] = 50 + i; /* एक TF strip fail = 16 cells */

check('stripCoversChunk: null/खाली grid → false', () => {
  assert.strictEqual(erpOcr.stripCoversChunk(null, [1, 2, 3]), false);
  assert.strictEqual(erpOcr.stripCoversChunk({}, [1, 2, 3]), false);
  assert.strictEqual(erpOcr.stripCoversChunk({ 1: fullRow }, [1, 2, 3]), false, 'घंटा 2 गायब — कवर नहीं');
});

check('stripCoversChunk: 21 cells/hour → true; TF-fail 16 → false (cross जलेगा)', () => {
  const g = { 1: { ...fullRow }, 2: { ...fullRow }, 3: { ...fullRow } };
  assert.strictEqual(erpOcr.stripCoversChunk(g, [1, 2, 3]), true);
  const g2 = { 1: { ...tfFailRow }, 2: { ...fullRow }, 3: { ...fullRow } };
  assert.strictEqual(erpOcr.stripCoversChunk(g2, [1, 2, 3]), false, 'TF strip fail होने पर भी covered मान लिया');
});

check('STRIP_COVER_MIN_CELLS = 18 (TF-fail पकड़ता है, छोटे fail सहन करता है)', () => {
  assert.strictEqual(erpOcr.STRIP_COVER_MIN_CELLS, 18);
});

await acheck('decideCrossRead: main fail → तुरंत fire (rescue)', async () => {
  const t0 = Date.now();
  const v = await erpOcr.decideCrossRead({
    mainPromise: Promise.resolve(false),
    stripPromise: sleep(10_000).then(() => ({ 1: fullRow })), /* strip लटकी रहे */
    chunk: [1, 2, 3],
  });
  assert.strictEqual(v, 'fire');
  assert.ok(Date.now() - t0 < 2000, 'main-fail पर strip का इंतज़ार नहीं होना चाहिए');
});

await acheck('decideCrossRead: strip बिना coverage → तुरंत fire', async () => {
  const t0 = Date.now();
  const v = await erpOcr.decideCrossRead({
    mainPromise: sleep(10_000).then(() => true), /* main लटका रहे */
    stripPromise: Promise.resolve(null),
    chunk: [1, 2, 3],
  });
  assert.strictEqual(v, 'fire');
  assert.ok(Date.now() - t0 < 2000, 'strip-abstain पर main का इंतज़ार नहीं');
});

await acheck('decideCrossRead: main ok + strip covered → skip (T92 की बचत)', async () => {
  const v = await erpOcr.decideCrossRead({
    mainPromise: sleep(20).then(() => true),
    stripPromise: sleep(20).then(() => ({ 1: { ...fullRow }, 2: { ...fullRow }, 3: { ...fullRow } })),
    chunk: [1, 2, 3],
  });
  assert.strictEqual(v, 'skip');
});

await acheck('decideCrossRead: main ok + strip pending → crossWaitMs बाद fire', async () => {
  const t0 = Date.now();
  const v = await erpOcr.decideCrossRead({
    mainPromise: sleep(20).then(() => true),
    stripPromise: sleep(5000).then(() => null), /* strip 5s पर fail होगी — पर wait 120ms */
    chunk: [1, 2, 3],
    crossWaitMs: 120,
  });
  assert.strictEqual(v, 'fire');
  const dt = Date.now() - t0;
  assert.ok(dt >= 120 && dt < 1500, `bounded wait टूटा: ${dt}ms`);
});

await acheck('decideCrossRead: main ok → strip का इंतज़ार → covered आई → skip', async () => {
  const v = await erpOcr.decideCrossRead({
    mainPromise: sleep(20).then(() => true),
    stripPromise: sleep(150).then(() => ({ 1: { ...fullRow }, 2: { ...fullRow }, 3: { ...fullRow } })),
    chunk: [1, 2, 3],
    crossWaitMs: 5000,
  });
  assert.strictEqual(v, 'skip');
});

check('erpOcr source: secondReads अब decideCrossRead से गुज़रता है', () => {
  assert.ok(erpOcrSrc.includes('const verdict = await decideCrossRead({'), 'decideCrossRead call गायब');
  assert.ok(erpOcrSrc.includes("if (verdict === 'skip')"), 'skip branch गायब');
  assert.ok(erpOcrSrc.includes('strip-कवरेज ✓ — cross-check बचाया'), 'बचत का log गायब');
});

check('ERP_CROSS_WAIT_MS = 40s और stats.crossSaved मौजूद', () => {
  assert.strictEqual(erpOcr.ERP_CROSS_WAIT_MS, 40000);
  assert.ok(erpOcrSrc.includes('crossSaved: crossSaved.n'), 'stats में crossSaved गायब');
});

/* ────────────────────────────────────────────────────────────
   3. ONE-WAVE STRIPS (12 blocks एक ही लहर में)
   ──────────────────────────────────────────────────────────── */
console.log('\n3. Strip-scan एक लहर में:');

check('STRIP_SCAN_TUNING.batchSize = 12', () => {
  assert.strictEqual(strip.STRIP_SCAN_TUNING.batchSize, 12);
});

check('stripBatches: 12 blocks → ठीक 1 लहर', () => {
  const blocks = Array.from({ length: 12 }, (_, i) => ({ id: `B${i}` }));
  const waves = strip.stripBatches(blocks);
  assert.strictEqual(waves.length, 1);
  assert.strictEqual(waves[0].length, 12);
});

check('stripBatches: 20 blocks → 12+8 दो लहरें; खाली → खाली', () => {
  const blocks = Array.from({ length: 20 }, (_, i) => ({ id: `B${i}` }));
  const waves = strip.stripBatches(blocks);
  assert.deepStrictEqual(waves.map((w) => w.length), [12, 8]);
  assert.deepStrictEqual(strip.stripBatches([]), []);
});

check('orchestrator अब stripBatches() चलाता है (★ T93: batchN नेट-योजना से)', () => {
  assert.ok(stripSrc.includes('for (const batch of stripBatches(scanBlocks, batchN))'), 'stripBatches loop गायब');
  assert.ok(!/for \(let i = 0; i < scanBlocks\.length; i \+= 8\)/.test(stripSrc), 'पुराना 8-batch loop अब भी है');
});

check('ERP_BLOCKS: scannable (keys वाले) blocks = 12 — एक लहर पूरी तरह काफ़ी', () => {
  const scannable = strip.ERP_BLOCKS.filter((b) => b.keys && b.keys.length);
  assert.strictEqual(scannable.length, 12, `scannable blocks ${scannable.length} हैं, 12 चाहिए`);
});

/* ────────────────────────────────────────────────────────────
   4. SETTINGS multi-key UI + ErpUpload label + version pins
   ──────────────────────────────────────────────────────────── */
console.log('\n4. UI wiring और version:');

check('Settings: textarea (multi-key) + Save Keys + Verify सब', () => {
  assert.ok(settingsSrc.includes('saveGeminiKeys(geminiKey)'), 'saveGeminiKeys call गायब');
  assert.ok(/<textarea/.test(settingsSrc), 'textarea गायब');
  assert.ok(settingsSrc.includes('Verify सब'), 'multi-verify button गायब');
  assert.ok(settingsSrc.includes('getGeminiKeys().join'), 'state init multi-key नहीं');
  assert.ok(!/saveGeminiKey\(/.test(settingsSrc.replace(/saveGeminiKeys\(/g, '')), 'पुराना single saveGeminiKey call अब भी है');
});

check('ErpUpload: overlay label अब "4 keys × 3.8-Flash (★ T101)"', () => {
  assert.ok(upSrc.includes("' · 4 keys × 3.8-Flash (★ T101)'"), 'नया label गायब');
  assert.ok(!upSrc.includes("' · AI + कॉलम-जाँच'"), 'पुराना label अब भी है');
});

check('version: package.json 1.3.41 / build.gradle vc51', () => {
  assert.strictEqual(pkg.version, '1.3.44');
  assert.ok(gradle.includes('versionCode 51'));
  assert.ok(gradle.includes('versionName "1.3.44"'));
});

check('ErpUpload comment: T92 कॉलम-आइडिया दर्ज (16 → 8 calls)', () => {
  assert.ok(upSrc.includes('★ T92 (owner का कॉलम-आइडिया)'), 'T92 comment गायब');
  assert.ok(upSrc.includes('16 → 8 full-image calls'), 'बचत का आँकड़ा गायब');
});

console.log(`\n══ T92 कॉलम-बूस्ट: ${passed}/${passed + failed} ${failed ? '✗ FAILURES' : '✓ ALL PASS'} ══`);
process.exit(failed ? 1 : 0);

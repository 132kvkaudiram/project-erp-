/* ============================================================
   test_t95_ai_jam.mjs — ★ T95 (10-Oct-2026, शाम)
   Owner की वीडियो-शिकायत: "ये सेक्शन सुधरने की बजाय बिखरता
   जा रहा है — कोई बेटर सलूशन हो तो सुझाएँ"

   10-Oct ~19:52 की scan की पूरी कहानी (Drive वीडियो):
   • scan 285→330s तक चली; नेट-मीटर 0.00–2.00 KB/s
   • उसी क्षण Chrome speed-test: 136.6 Mbps down / 13.2 up /
     29ms — नेट ही तेज़ था
   • सारे 4 भाग "कोई भी reader नहीं चला" — हर reader
     "scan की कुल समय-सीमा पार" (180s + 150s अनुग्रह = 330s
     तेज़-नेट सीमा ने जाम के दिन सब मार दिया)
   • Strip-scan "केवल 1 grid-line मिली" पर abstain — स्थानीय
     पहचान फेल (हल्की स्याही), Google का दोष नहीं
   • रिपोर्ट ने गलती से फ़ोन के नेट को दोष दे दिया — जबकि
     दोषी Google के AI servers की भीड़ थी

   इस suite की जाँचें:
     1. probeGeminiHealth — नाड़ी-जाँच का वर्गीकरण
        (200/429 → ज़िंदा; 503/timeout → जाम; 400 → ज़िंदा)
     2. netLane — aiJam योजना (lanes 2, सीमा 480s, बैज)
     3. erpOcr — jam wiring (readDeadline 360s, ईमानदार tail,
        stats fields)
     4. erpStripScan — soft-ink rescue pass (हल्की स्याही)
     5. ErpUpload — probe call + jam wiring + ईमानदार modal
     6. Version — 1.3.44 / vc51
   ============================================================ */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => readFileSync(join(root, f), 'utf8');

let pass = 0, fail = 0;
const fails = [];
const pending = []; /* async checks — summary से पहले settle हों */
function check(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      const p = r.then(() => { pass++; console.log(`  ✓ ${name}`); })
        .catch((e) => { fail++; fails.push([name, e?.message || e]); console.log(`  ✗ ${name}\n    → ${e?.message || e}`); });
      pending.push(p);
      return p;
    }
    pass++; console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++; fails.push([name, e?.message || e]);
    console.log(`  ✗ ${name}\n    → ${e?.message || e}`);
  }
}

console.log('── 1. probeGeminiHealth — नाड़ी-जाँच का वर्गीकरण ──');
const ocrMod = await import('../src/lib/ocr.js');
const { probeGeminiHealth } = ocrMod;

check('200 OK तेज़ → server ज़िंदा, जाम नहीं', async () => {
  const r = await probeGeminiHealth({ timeoutMs: 12000, _transport: async () => ({ status: 200, text: async () => '{"candidates":[]}' }) });
  assert.equal(r.ok, true);
  assert.equal(r.jam, false);
  assert.equal(r.status, 200);
  assert.ok(r.ms >= 0);
});

check('429 quota → server ज़िंदा माना जाता है (जाम नहीं — quota की इलाज अलग चेन में)', async () => {
  const r = await probeGeminiHealth({ timeoutMs: 12000, _transport: async () => ({ status: 429, text: async () => '{"error":{}}' }) });
  assert.equal(r.ok, true);
  assert.equal(r.jam, false);
  assert.equal(r.note, 'quota');
});

check('503 overload → जाम (Google की भीड़ का सीधा सबूत)', async () => {
  const r = await probeGeminiHealth({ timeoutMs: 12000, _transport: async () => ({ status: 503, text: async () => '{"error":{"message":"high demand"}}' }) });
  assert.equal(r.ok, false);
  assert.equal(r.jam, true);
  assert.equal(r.status, 503);
  assert.match(r.reason, /overload/i);
});

check('timeout/throw → जाम (नेट ठीक हो सकता है, server जवाब नहीं दे रहा)', async () => {
  const r = await probeGeminiHealth({ timeoutMs: 50, _transport: async () => { throw new Error('network timeout (50s)'); } });
  assert.equal(r.ok, false);
  assert.equal(r.jam, true);
  assert.match(r.reason, /timeout/i);
});

check('400 bad-request → server ने जवाब दिया — ज़िंदा (असली calls चेन में संभालेंगे)', async () => {
  const r = await probeGeminiHealth({ timeoutMs: 12000, _transport: async () => ({ status: 400, text: async () => '{"error":{}}' }) });
  assert.equal(r.ok, true);
  assert.equal(r.jam, false);
});

check('probe body — text-only बौना call (image नहीं, 8 tokens की छत)', async () => {
  let seen = null;
  await probeGeminiHealth({ timeoutMs: 12000, _transport: async (url, headers, body) => { seen = { url, body: JSON.parse(body) }; return { status: 200, text: async () => '{}' }; } });
  assert.ok(seen, 'transport called');
  assert.match(seen.url, /generateContent/);
  assert.ok(!JSON.stringify(seen.body).includes('inline_data'), 'प्रोब में image नहीं होनी चाहिए');
  assert.equal(seen.body.generationConfig.maxOutputTokens <= 16, true, 'जवाब की छत बौनी रहे');
});

console.log('── 2. netLane — AI-जाम योजना ──');
const { netClass, netPlan, netBadge, aiJamBadge, makeUploadLanes, NET_PLANS } = await import('../src/lib/netLane.js');

check('तेज़ नेट + जाम → lanes 2, सीमा 480s (धैर्य), बैज ईमानदार', () => {
  const p = netPlan({ downlink: 10, rtt: 50 }, null, true);
  assert.equal(p.aiJam, true);
  assert.equal(p.netModeWas, 'fast');
  assert.equal(p.lanes, 2);
  assert.equal(p.scanDeadlineMs, 480000);
  assert.ok(p.stripBatch <= 4);
  assert.match(aiJamBadge(p), /AI servers पर भीड़/);
  assert.match(aiJamBadge(p), /नेट ठीक/);
});

check('बहुत-धीमा नेट + जाम → सबसे सख़्त सीमा जीतती है (420s vs 480s → 480s), lanes 2', () => {
  const p = netPlan({ effectiveType: 'slow-2g', downlink: 0.05, rtt: 3000 }, null, true);
  assert.equal(p.aiJam, true);
  assert.equal(p.netModeWas, 'crawling');
  assert.equal(p.lanes, 2);
  assert.equal(p.scanDeadlineMs, 480000);
});

check('जाम नहीं → योजनाएँ पहले जैसी (T93 से कोई बदलाव नहीं)', () => {
  const pFast = netPlan(null);
  assert.equal(pFast.lanes, Infinity);
  assert.equal(pFast.scanDeadlineMs, 180000);
  assert.equal(pFast.aiJam, undefined);
  const pSlow = netPlan({ effectiveType: '2g' });
  assert.equal(pSlow.lanes, 3);
  assert.equal(pSlow.scanDeadlineMs, 300000);
  assert.equal(aiJamBadge(pFast), '');
});

check('netPlan का तीसरा param सिर्फ true पर जाम लाता है (string/undefined → नहीं)', () => {
  assert.equal(netPlan(null, null, false).aiJam, undefined);
  assert.equal(netPlan(null, null, undefined).aiJam, undefined);
  assert.equal(netPlan(null, null, 'yes').aiJam, undefined);
  assert.equal(netPlan(null, null, true).aiJam, true);
});

console.log('── 3. erpOcr — जाम wiring + ईमानदार failure-tail ──');
const erpOcr = src('src/lib/erpOcr.js');

check('jam योजना अपनाई गई: netPlan(netInfo, null, opts.aiJam === true)', () => {
  assert.match(erpOcr, /netPlan\(netInfo,\s*null,\s*opts\.aiJam === true\)/);
});

check('जाम पर पठन-सीमा 360s (तेज़-नेट की 240s नहीं — तीसरे प्रयास को जगह)', () => {
  assert.match(erpOcr, /opts\.aiJam === true \? 360000 : ERP_READ_DEADLINE_MS/);
});

check('ईमानदार tail: तेज़ नेट पर सब timeout → दोष AI servers की भीड़, फ़ोन के नेट का नहीं', () => {
  assert.match(erpOcr, /यह फ़ोन का नेटवर्क नहीं, AI servers की भीड़ है/);
  assert.match(erpOcr, /नाड़ी-जाँच में भी जाम पकड़ा गया था/);
  assert.match(erpOcr, /netWasFast/);
});

check('stats में जाम का ईमानदार रिकॉर्ड (aiJam + नाड़ी-जाँच का ms)', () => {
  assert.match(erpOcr, /aiJam: net\.aiJam === true \|\| opts\.aiJam === true/);
  assert.match(erpOcr, /aiProbeMs/);
});

check('जाम पर netLanes "∞" नहीं दिखाएगा', () => {
  assert.match(erpOcr, /net\.mode === 'fast' && net\.aiJam !== true \? '∞' : net\.lanes/);
});

console.log('── 4. erpStripScan — soft-ink rescue ──');
const stripSrc = src('src/lib/erpStripScan.js');

check('चौथा pass: मुलायम binarise (c=6) से हल्की स्याही की रेखाएँ', () => {
  assert.match(stripSrc, /binarise\(toGray\(sdata, work\.w, work\.h\), work\.w, work\.h, 31, 6\)/);
  assert.match(stripSrc, /softink/);
});

check('binarise की sensitivity c=6 सच में हल्की स्याही पकड़ती है (pure test)', async () => {
  const { binarise } = await import('../src/lib/erpStripScan.js');
  const w = 40, h = 40;
  const gray = new Float64Array(w * h).fill(200); // कागज़
  // हल्की स्याही: कागज़ से सिर्फ़ 8 अंधेरी — c=12 इसे नहीं पकड़ता, c=6 पकड़ता है
  for (let y = 0; y < h; y++) gray[y * w + 20] = 192;
  const b12 = binarise(gray, w, h, 31, 12);
  const b6 = binarise(gray, w, h, 31, 6);
  assert.equal(b12[20 * w + 20], 0, 'c=12: हल्की रेखा अदृश्य');
  assert.equal(b6[20 * w + 20], 1, 'c=6: वही रेखा दृश्य');
});

console.log('── 5. ErpUpload — नाड़ी-जाँच + जाम wiring ──');
const erpUpload = src('src/components/ErpUpload.jsx');

check('scan से पहले 12s की नाड़ी-जाँच', () => {
  assert.match(erpUpload, /probeGeminiHealth\(\{\s*timeoutMs: 12000\s*\}\)/);
});

check('जाम → धैर्य-योजना + जाम-बैज (नेट-बैज की जगह)', () => {
  assert.match(erpUpload, /netPlan\(netInfo, null, aiJam\)/);
  assert.match(erpUpload, /aiJam \? aiJamBadge\(net\) : netBadge\(net\)/);
});

check('जाम की स्थिति हर भाग के opts तक + नाड़ी-जाँच का रिकॉर्ड', () => {
  assert.match(erpUpload, /aiJam,\s*\n\s*\.\.\.\(aiJam && aiProbe/);
});

check('overlay में जाम की ईमानदार सूचना (नेट ठीक है, servers व्यस्त)', () => {
  assert.match(erpUpload, /aiJamLive &&/);
  assert.match(erpUpload, /AI servers पर भीड़ है \(आपका नेट ठीक है\)/);
});

check('ईमानदार गिनती: ★ T101 — 4 keys × 3.8-Flash बताती है (कोई मॉनिटर नहीं)', () => {
  assert.match(erpUpload, /4 keys × Gemini 3\.8 Flash आपके चुने हुए/);
  assert.ok(!/\{\(zenOn \? 4 : 2\)\} AI आपके चुने हुए/.test(erpUpload), 'पुराना दो-racer text हट गया');
  assert.ok(!/\{zenOn \? 6 : 4\} AI/.test(erpUpload), 'पुराना गलत text हट गया');
});

check('scan-log में जाम + नाड़ी-जाँच का नतीजा (सबूत रहे)', () => {
  assert.match(erpUpload, /aiJam,\s*\n\s*\.\.\.\(aiProbe \? \{ aiProbeMs: aiProbe\.ms, aiProbeStatus/);
});

check('race-report में जाम लाइन: "🟠 AI servers पर भीड़ — नेट ठीक था"', () => {
  assert.match(erpUpload, /ocrStats\.aiJam \? ` · 🟠 AI servers पर भीड़/);
  assert.match(erpUpload, /नेट ठीक था/);
});

check('scan बंद होने पर जाम-बैज reset (अगली scan तक न लटके)', () => {
  assert.match(erpUpload, /setAiJamLive\(false\)/);
});

console.log('── 6. Version pins ──');
check('package.json → 1.3.44', () => {
  assert.match(src('package.json'), /"version": "1\.3\.44"/);
});
check('build.gradle → versionCode 51 + versionName 1.3.44', () => {
  assert.match(src('android/app/build.gradle'), /versionCode 51/);
  assert.match(src('android/app/build.gradle'), /versionName "1\.3\.44"/);
});

console.log(`\n${'='.repeat(56)}`);
await Promise.all(pending);
console.log(`T95 AI-जाम रक्षा: ${pass}/${pass + fail} pass`);
if (fail) {
  console.log('FAILURES:');
  fails.forEach(([n, m]) => console.log(`  ✗ ${n}: ${m}`));
  process.exit(1);
}

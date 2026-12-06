#!/usr/bin/env node
/* ============================================================
   T94 → ★ T99 — SINGLE-ANCHOR जैमिनी भविष्य (11-Oct-2026)
   ------------------------------------------------------------
   T94 (10-Oct): duo — 3.8 Flash (anchor) ∥ 3.1 Pro (racer #2)।
   ★ T99 (11-Oct, PC live-test का नतीजा): gemini-3.1-pro HTTP
   404 "model not found" — Google ने API से हटा दिया। मरा racer
   हर scan पर फिरता और उसकी fallback-chain वही photo 3.8 पर
   दोबारा चढ़ाती (T93 duplicate-upload बीमारी)।

   इलाज (यह suite इन्हें pin करता है):
     1. DEFAULT race अब SINGLE-ANCHOR — सिर्फ 3.8-flash
        (readings + ERP + strips सब जगह)
     2. Tier-2 = 3.8-flash retry (15s, 8192 tokens) —
        मरे 3.1-pro की जगह
     3. duo RESTORE का दरवाज़ा: Settings → AI racers में
        ＋ बटन (validation 1-2 racers स्वीकारती है)
     4. Zen ladder (Muse/MiMo) वही — Google मरे तो ज़िंदा रहे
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

/* section-2 के restore-check के लिए sync access — ESM top-level import
   node:module createRequire से (localStorage mock पहले लगाते हैं) */
import { createRequire } from 'node:module';
const require_aiModelSettings = () => createRequire(import.meta.url)('../src/lib/aiModelSettings.js');

console.log('── 1. ocr.js — ★ T99 single-anchor chain ──');
const ocr = await import('../src/lib/ocr.js');
const ocrSrc = src('src/lib/ocr.js');

check('GEMINI_MODELS = ★ T99 इकलौता एजेंट [3.8-flash]', () => {
  eq(ocr.GEMINI_MODELS.length, 1, 'chain length');
  eq(ocr.GEMINI_MODELS[0], 'gemini-3.8-flash', 'anchor');
});
check('चेन में कोई "Leaving Soon"/deprecated model नहीं (3.7/3.6/3.5/lite)', () => {
  for (const legacy of ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3-flash-preview']) {
    eq(ocr.GEMINI_MODELS.indexOf(legacy), -1, `${legacy} chain में है`);
  }
});
check('GEMINI_FAST_SECOND = 3.1-pro · THIRD/LITE exports retired', () => {
  eq(ocr.GEMINI_FAST_SECOND, 'gemini-3.1-pro');
  eq(ocr.GEMINI_FAST_THIRD, undefined);
  eq(ocr.GEMINI_FAST_LITE, undefined);
});
check('Tier-2 fallback chain = ★ T99 3.8-flash retry (मरा 3.1-pro हटा)', () =>
  JSON.stringify(ocr.GEMINI_PRO_FALLBACK) === JSON.stringify(['gemini-3.8-flash']));

console.log('\n── 2. getFastQuadPlan — ★ T99 single reader ──');
check('plan: fast mode · ★ T99 ठीक 1 reader (single-anchor)', () => {
  const p = ocr.getFastQuadPlan();
  if (p.mode !== 'fast') throw new Error('mode');
  eq(p.readers.length, 1, 'readers');
});
check('slot 1 = 3.8 anchor · gemini-chain provider · 25s', () => {
  const r = ocr.getFastQuadPlan().readers[0];
  eq(r.tag, 'gemini-3.8-flash');
  eq(r.role, 'anchor');
  eq(r.provider, 'gemini-chain');
  eq(r.timeoutMs, 25000);
});
check('★ T99 default में slot 2 नहीं (duo केवल Settings restore से)', () => {
  const rs = ocr.getFastQuadPlan().readers;
  if (rs.length > 1) throw new Error('default में pro reader मिला');
});
check('fallback tiers वही: ★ T99 3.8-retry 15s/8192 → Muse xhigh → MiMo', () => {
  const p = ocr.getFastQuadPlan();
  eq(p.fallback.tag, 'gemini-3.8-flash');
  eq(p.fallback.timeoutMs, 15000);
  eq(p.fallback.maxOutputTokens, 8192);
  eq(p.lastResort.tag, 'muse-spark-1.3-contributor-free');
  eq(p.lastResort.reasoningEffort, 'xhigh');
  eq(p.emergency.tag, 'mimo-v2.5-free');
});
check('★ T99 duo restore: 2-racer config पर plan में racer #2 लौटता है', () => {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const ams2 = require_aiModelSettings();
  ams2.saveAiRacerConfig({ racers: ['gemini-3.8-flash', 'gemini-4.0-pro'], proFallback: ['gemini-3.8-flash'], museSpark: 'muse-spark-1.3-contributor-free', mimo: 'mimo-v2.5-free' });
  const p2 = ocr.getFastQuadPlan();
  ams2.resetAiRacerConfig();
  eq(p2.readers.length, 2, 'restore readers');
  eq(p2.readers[1].tag, 'gemini-4.0-pro', 'racer #2 saved नाम');
  eq(p2.readers[1].role, 'pro', 'role');
  eq(p2.readers[1].timeoutMs, 35000, 'pro budget');
});

console.log('\n── 3. ocrWithQuadConsensus — ★ T99 dynamic race body ──');
check('race jobs अब dynamic — anchor हमेशा, pro केवल जब racer #2 मौजूद', () => {
  if (!/const proP = plan\.readers\.length > 1 \? plan\.readers\[1\] : null;/.test(ocrSrc)) throw new Error('proP guard नहीं मिला');
  if (!/if \(proP\) \{[\s\S]*?jobs\.push/.test(ocrSrc)) throw new Error('conditional pro job नहीं मिला');
  if (/const k3 = raceStartKey\(2\)/.test(ocrSrc)) throw new Error('k3 अभी भी है');
  if (/const ac3 = new AbortController\(\)/.test(ocrSrc)) throw new Error('ac3 अभी भी है');
  if (!/const controllers = jobs\.length > 1 \? \[ac1, ac2\] : \[ac1\];/.test(ocrSrc)) throw new Error('T99 controllers pair नहीं');
});
check('★ pro racer को ORIGINAL COLOR photo (restore पर वही TIER34 decorrelation)', () => {
  if (!/const proImage = \(context && context\.colorBase64\) \|\| base64jpeg;/.test(ocrSrc)) throw new Error('proImage गायब');
  if (!/ocrWithGemini\(proImage, feeders, existingReadings, context, proP\.tag, k2, ac2\.signal\)/.test(ocrSrc)) throw new Error('pro racer color variant पर नहीं चल रहा');
});
check('★ T99 log line सच बोलती है (SINGLE-ANCHOR बनाम duo)', () =>
  /ALL-GEMINI consensus — ★ T99 \$\{jobs\.length === 1 \? 'SINGLE-ANCHOR' : 'duo'\}/.test(ocrSrc));
check('TIER68 rescue अब भी ज़िंदा (दोनों timeout पर अकेला anchor read 75s)', () =>
  /const allTimedOut = jobs\.length > 0 && jobs\.every\(\(j, i\) => statusByJob\[i\] === 'timeout'\);/.test(ocrSrc) &&
  /RESCUE_TIMEOUT_MS = 75000/.test(ocrSrc));

console.log('\n── 4. duo vote semantics (voteReadings) ──');
const { voteReadings } = ocr;
const R = (prev, curr) => ({ prev, curr });
check('2/2 agree → verified (दोनों बड़े models की सहमति)', () => {
  const v = voteReadings([
    { tag: 'gemini-3.8-flash', result: { k: R(100, 200) } },
    { tag: 'gemini-3.1-pro', result: { k: R(100, 200) } },
  ], {}, {});
  if (v.k.curr !== 200) throw new Error('winner');
  if (!v.__verified.includes('k')) throw new Error('verified नहीं');
  if (v.__conflict.length !== 0) throw new Error('conflict नहीं होना चाहिए');
});
check('1-1 split → conflict + दोनों votes surfaced (one-tap pick)', () => {
  const v = voteReadings([
    { tag: 'gemini-3.8-flash', result: { k: R(100, 200) } },
    { tag: 'gemini-3.1-pro', result: { k: R(100, 203) } },
  ], {}, {});
  if (v.__conflict.length !== 1) throw new Error('conflict नहीं');
  if (v.__conflict[0].votes.length !== 2) throw new Error('दोनों votes नहीं');
  if (!v.__warnings.some(w => w.includes('VOTE SPLIT'))) throw new Error('warning नहीं');
});
check('1-1 split का tie-break anchor (3.8) को तरजीह देता है', () => {
  const v = voteReadings([
    { tag: 'gemini-3.8-flash', result: { k: R(100, 200) } },
    { tag: 'gemini-3.1-pro', result: { k: R(100, 203) } },
  ], {}, {});
  if (v.k.curr !== 200) throw new Error('anchor value नहीं चुनी गई');
  if (v.__conflict[0].tieBrokenBy !== 'anchor') throw new Error('anchor tie-break नहीं');
});
check('anchor chain 3.1-pro पर गिरे + pro racer भी वही → duplicate गिरा (honest vote)', () => {
  const v = voteReadings([
    { tag: 'gemini-3.1-pro', result: { k: R(1, 2) } },
    { tag: 'gemini-3.1-pro', result: { k: R(1, 3) } },
  ], {}, {});
  if (v.__consensus.readers.length !== 2) throw new Error('readers');
});

console.log('\n── 5. erpOcr.js — ERP log-sheet race ──');
const erp = await import('../src/lib/erpOcr.js');
const erpSrc = src('src/lib/erpOcr.js');

check('ERP_RACE_RACERS: ★ T99 3 entries — 1 Gemini (single-anchor) + Muse + MiMo', () => {
  eq(erp.ERP_RACE_RACERS.length, 3);
  eq(erp.ERP_RACE_RACERS.filter(r => r.provider === 'gemini').length, 1);
  eq(erp.ERP_RACE_RACERS.filter(r => r.provider === 'zen').length, 2);
});
check('activeErpRacers(false) = [3.8-flash] — zen बंद', () => {
  const rs = erp.activeErpRacers(false);
  eq(rs.length, 1);
  eq(rs[0].model, 'gemini-3.8-flash');
});
check('★ T99 g38 की chain में मरा model नहीं (fallbackModel null)', () => {
  const g38 = erp.ERP_RACE_RACERS.find(r => r.id === 'g38');
  eq(g38.model, 'gemini-3.8-flash');
  eq(g38.fallbackModel, null);
  if (erp.ERP_RACE_RACERS.some(r => r.id === 'g31p')) throw new Error('मरा g31p racer अभी भी lineup में');
});
check('ERP source में कोई 3.6/3.5 racer नहीं (Leaving Soon दौर बंद)', () => {
  if (/id: 'g36'/.test(erpSrc)) throw new Error('g36 अभी भी है');
  if (/id: 'g35'/.test(erpSrc)) throw new Error('g35 अभी भी है');
});
check('orientation modelChain भी ★ T99 single: [3.8-flash]', () =>
  /modelChain: \['gemini-3\.8-flash'\]/.test(erpSrc));

console.log('\n── 6. erpStripScan.js — strips की chain ──');
const stripSrc = src('src/lib/erpStripScan.js');
check('strip modelChain default = ★ T99 [3.8-flash]', () =>
  /modelChain: opts\.modelChain \|\| \['gemini-3\.8-flash'\]/.test(stripSrc));

console.log('\n── 7. aiModelSettings.js — operator-editable view ──');
const ams = await import('../src/lib/aiModelSettings.js');
check('DEFAULTS racers = ★ T99 [3.8-flash] single-anchor (ocr.js mirror)', () => {
  const def = ams.getDefaultAiRacerConfig();
  eq(def.racers.length, 1);
  eq(def.racers[0], 'gemini-3.8-flash');
});
check('validate: ★ T99 1-2 racers — 3 reject, 1 accept', () => {
  if (ams.validateAiRacerConfig({ racers: ['a', 'b', 'c'] }).ok !== false) throw new Error('3 slots accept हो गए');
  if (ams.validateAiRacerConfig({ racers: ['a'], proFallback: ['x'], museSpark: 'm', mimo: 'z' }).ok !== true) throw new Error('T99: single racer reject हो गया');
  const ok = ams.validateAiRacerConfig({ racers: ['gemini-4.0-flash', 'gemini-3.9-pro'], proFallback: ['gemini-3.1-pro'], museSpark: 'muse-x', mimo: 'mimo-x' });
  if (ok.ok !== true) throw new Error('valid 2-slot config reject हो गया: ' + ok.error);
});

console.log('\n── 8. Settings UI — ★ T99 add/remove racer दिखावा ──');
const settingsSrc = src('src/components/Settings.jsx');
check('racer editor: slot labels वही (anchor/pro semantics)', () =>
  /i === 0 \? ' \(anchor — पूर्ण chain, 25s\)' : ' \(pro — quality vote, 35s\)'/g.test(settingsSrc));
check('★ T101 helper text 4-key parallel default बताती है', () =>
  settingsSrc.includes('Default (★ T101)'));
check('★ T99 ＋ Racer 2 जोड़ें बटन मौजूद (duo restore का दरवाज़ा)', () =>
  settingsSrc.includes('＋ Racer 2 जोड़ें (duo restore)'));
check('★ T99 removeRacer guard मौजूद (इकलौता anchor हट नहीं सकता)', () =>
  /removeRacer = \(i\) => \{[\s\S]*?racerCfg\.racers\.length <= 1[\s\S]*?return;/.test(settingsSrc));

console.log('\n── 9. remarksParser.js — remarks race भी duo ──');
const rpSrc = src('src/lib/remarksParser.js');
check('remarks race ocr.js का ही plan चलाती है (getFastQuadPlan import)', () =>
  /getFastQuadPlan/.test(rpSrc) && !/GEMINI_FAST_THIRD/.test(rpSrc));

console.log('\n── 10. verifyGeminiKey — 3.5 की जगह 3.8 से जाँच ──');
check('verifyModel = gemini-3.8-flash (मरते हुए model से नहीं)', () =>
  /const verifyModel = 'gemini-3\.8-flash';/.test(ocrSrc));

console.log('\n── 11. बचा-खुचा audit ──');
check('src में कहीं भी THIRD/LITE racer constants नहीं', () => {
  for (const f of ['src/lib/ocr.js', 'src/lib/erpOcr.js', 'src/lib/remarksParser.js', 'src/lib/aiModelSettings.js']) {
    const s = src(f);
    if (/GEMINI_FAST_THIRD|GEMINI_FAST_LITE/.test(s)) throw new Error(`${f} में पुराना constant`);
  }
});
check('★ T99 bandwidth गणित: ERP race अब हर chunk पर 1 upload (पहले 2) — धीमे नेट पर पूरा bandwidth इकलौते reader को', () => {
  const rs = erp.activeErpRacers(false);
  eq(rs.length, 1, 'racers');
});

console.log(`\n${'═'.repeat(52)}`);
console.log(`T99 single-anchor भविष्य: ${PASS}/${PASS + FAIL} checks passed`);
console.log('═'.repeat(52));
if (FAIL > 0) { console.error(`\n❌ ${FAIL} checks FAILED`); process.exit(1); }
console.log('✅ सारे contracts पक्के — 3.8 Flash single-anchor + duo-restore दरवाज़ा तैयार');

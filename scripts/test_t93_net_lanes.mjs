/* ============================================================
   test_t93_net_lanes.mjs — ★ T93 (10-Oct-2026)
   Owner directive: "आप एप में ही कुछ सुधार करे जिससे AI एजेंट्स
   मोबाइल के नेट का मैक्सिमम utrilize कर सकें"

   10-Oct 16:26 की फटी scan की जड़: 98.3 KB/s पर 4 भाग ×
   (main + cross) + 12 strips = 20+ uploads एक साथ — हर upload को
   4-5 KB/s मिला और सब deadline पर मर गए। साथ ही Google का
   deprecation-mail: 3.7-Flash अब 3.8 पर auto-redirect (duplicate
   upload)।

   इस suite की जाँचें:
     1. netLane.js — नेट-वर्ग, तीन योजनाएँ, badge
     2. makeUploadLanes — concurrency सीमा का व्यवहार (live)
     3. erpOcr.js — 3.7 बाहर/3.5 अंदर + lanes wiring
     4. ocr.js — daily-race chain से 3.7 बाहर
     5. erpStripScan.js — batchSize + lanes
     6. ErpUpload.jsx — shared lanes + नेट-योजना deadline + badge
     7. scanLog.js — netMode/netLanes whitelist + रेंडर
     8. Version — 1.3.41 / vc51
   ============================================================ */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (f) => readFileSync(join(root, f), 'utf8');

let pass = 0, fail = 0;
const fails = [];
function check(name, fn) {
  try {
    const r = fn();
    if (r && typeof r.then === 'function') {
      return r.then(() => { pass++; console.log(`  ✓ ${name}`); })
        .catch((e) => { fail++; fails.push([name, e?.message || e]); console.log(`  ✗ ${name}\n    → ${e?.message || e}`); });
    }
    pass++; console.log(`  ✓ ${name}`);
  } catch (e) {
    fail++; fails.push([name, e?.message || e]);
    console.log(`  ✗ ${name}\n    → ${e?.message || e}`);
  }
}

console.log('── 1. netLane.js — नेट-वर्ग + योजनाएँ ──');
const netLane = await import('../src/lib/netLane.js');
const { netClass, netPlan, netBadge, makeUploadLanes, NET_PLANS } = netLane;

check('नेट-वर्ग: जानकारी नहीं → fast (पुराना व्यवहार, कभी बिगड़ा नहीं)', () => {
  assert.strictEqual(netClass(null), 'fast');
  assert.strictEqual(netClass(undefined), 'fast');
  assert.strictEqual(netClass({}), 'fast');
});
check('नेट-वर्ग: 2g / <1 Mbps → slow (10-Oct का 98.3 KB/s ≈ 0.77 Mbps वाला केस)', () => {
  assert.strictEqual(netClass({ effectiveType: '2g' }), 'slow');
  assert.strictEqual(netClass({ downlink: 0.77 }), 'slow');
  assert.strictEqual(netClass({ downlink: 0.5, effectiveType: '4g' }), 'slow');
});
check('नेट-वर्ग: slow-2g / ≤0.15 Mbps / rtt ≥ 2500 → crawling (T89 की 14.9 KB/s रात)', () => {
  assert.strictEqual(netClass({ effectiveType: 'slow-2g' }), 'crawling');
  assert.strictEqual(netClass({ downlink: 0.12 }), 'crawling');
  assert.strictEqual(netClass({ downlink: 5, rtt: 2600 }), 'crawling');
});
check('नेट-वर्ग: 3g/4g व अच्छा downlink → fast', () => {
  assert.strictEqual(netClass({ effectiveType: '4g', downlink: 10, rtt: 100 }), 'fast');
  assert.strictEqual(netClass({ effectiveType: '3g', downlink: 1.4 }), 'fast');
  assert.strictEqual(netClass({ downlink: 2.0 }), 'fast');
  assert.strictEqual(netClass({ rtt: 400 }), 'fast');
});
check('तेज़ योजना = T92/T88 वाला जस-का-तस (lanes ∞ · 12-strip लहर · 40s cross · 180s स्कैन)', () => {
  const p = netPlan({ effectiveType: '4g', downlink: 9 });
  assert.strictEqual(p.mode, 'fast');
  assert.strictEqual(p.lanes, Infinity);
  assert.strictEqual(p.stripBatch, 12);
  assert.strictEqual(p.crossWaitMs, 40000);
  assert.strictEqual(p.scanDeadlineMs, 180000);
});
check('धीमी योजना: lanes 3 · strips 4 · cross 120s · स्कैन 300s', () => {
  const p = netPlan({ effectiveType: '2g', downlink: 0.77 });
  assert.strictEqual(p.mode, 'slow');
  assert.strictEqual(p.lanes, 3);
  assert.strictEqual(p.stripBatch, 4);
  assert.strictEqual(p.crossWaitMs, 120000);
  assert.strictEqual(p.scanDeadlineMs, 300000);
});
check('बहुत-धीमी योजना: lanes 2 · strips 2 · cross 150s · स्कैन 420s', () => {
  const p = netPlan({ effectiveType: 'slow-2g' });
  assert.strictEqual(p.mode, 'crawling');
  assert.strictEqual(p.lanes, 2);
  assert.strictEqual(p.stripBatch, 2);
  assert.strictEqual(p.crossWaitMs, 150000);
  assert.strictEqual(p.scanDeadlineMs, 420000);
});
check('T89 का वादा बरक़रार: हर योजना (स्कैन+अनुग्रह 150s) < 10 मिनट — अनंत hang असंभव', () => {
  for (const k of ['fast', 'slow', 'crawling']) {
    assert.ok(NET_PLANS[k].scanDeadlineMs + 150000 < 600000, `${k} cap`);
  }
});
check('badge: तेज़ → ख़ाली; धीमे/बहुत-धीमे पर "क्रम-वार" सूचना', () => {
  assert.strictEqual(netBadge(netPlan({ downlink: 9 })), '');
  assert.ok(netBadge(netPlan({ downlink: 0.77 })).includes('क्रम-वार'));
  assert.ok(netBadge(netPlan({ downlink: 0.1 })).includes('बहुत धीमा'));
});

console.log('── 2. makeUploadLanes — व्यवहार (live async) ──');
await check('unlimited lanes: सीधा pass-through (तेज़ नेट = पहले जैसा सब-parallel)', async () => {
  const L = makeUploadLanes(Infinity);
  let inside = 0, peak = 0;
  await Promise.all(Array.from({ length: 5 }, () => L.run(async () => {
    inside++; peak = Math.max(peak, inside);
    await new Promise(r => setTimeout(r, 15));
    inside--;
    return 'ok';
  })));
  assert.strictEqual(peak, 5, 'सब एक साथ चलने चाहिए थे');
  assert.strictEqual(L.active, 0);
});
await check('limit 2: कभी भी एक साथ 2 से ज़्यादा नहीं (धीमे नेट का मुख्य इलाज)', async () => {
  const L = makeUploadLanes(2);
  let inside = 0, peak = 0;
  const jobs = Array.from({ length: 8 }, (_, i) => L.run(async () => {
    inside++; peak = Math.max(peak, inside);
    await new Promise(r => setTimeout(r, 12));
    inside--;
    return i;
  }));
  const vals = await Promise.all(jobs);
  assert.ok(peak <= 2, `peak ${peak} > 2 — लेन-सीमा टूटी`);
  assert.strictEqual(L.active, 0);
  assert.deepStrictEqual(vals, [0, 1, 2, 3, 4, 5, 6, 7], 'FIFO क्रम बरक़रार');
});
await check('लेन आगे बढ़ती है भले एक job reject हो / sync-throw करे', async () => {
  const L = makeUploadLanes(1);
  const p1 = L.run(async () => { throw new Error('नेट गड़बड़'); });
  const p2 = L.run(async () => 'next-ok');
  await assert.rejects(() => p1);
  assert.strictEqual(await p2, 'next-ok');
  const p3 = L.run(() => { throw new Error('sync गड़बड़'); });
  const p4 = L.run(async () => 'after-sync');
  await assert.rejects(() => p3);
  assert.strictEqual(await p4, 'after-sync');
});

console.log('── 3. erpOcr.js — दो-एजेंट भविष्य (3.8 + 3.1-pro) + lanes wiring ──');
const erp = await import('../src/lib/erpOcr.js');
const erpSrc = src('src/lib/erpOcr.js');

check('ERP race में अब 3.7-Flash नहीं (Google deprecated — redirect = duplicate upload)', () => {
  const ids = erp.ERP_RACE_RACERS.map(r => r.model);
  assert.ok(!ids.includes('gemini-3.7-flash'), '3.7 अंदर है — बाहर होना चाहिए');
});
check('★ T99 ERP race: जैमिनी का इकलौता एजेंट — 3.8 single-anchor', () => {
  const rs = erp.activeErpRacers(false);
  assert.strictEqual(rs.length, 1, 'Gemini racer एक ही होना चाहिए');
  const ids = rs.map(r => r.model);
  assert.deepStrictEqual(ids, ['gemini-3.8-flash']);
  assert.ok(!ids.includes('gemini-3.6-flash') && !ids.includes('gemini-3.5-flash') && !ids.includes('gemini-3.1-pro'),
    '3.6/3.5/3.1-pro — race में नहीं होने चाहिए');
});
check('★ T99 g38 की chain में कोई मरा model नहीं (fallbackModel null)', () => {
  const g38 = erp.ERP_RACE_RACERS.find(r => r.id === 'g38');
  assert.ok(g38);
  assert.strictEqual(g38.fallbackModel, null);
  assert.strictEqual(erp.ERP_RACE_RACERS.find(r => r.id === 'g31p'), undefined, 'मरा g31p lineup में');
});
check('readChunk अब lanes.run के अंदर — कतार का इंतज़ार deadline नहीं जलाता', () => {
  assert.ok(erpSrc.includes('lanes.run(() => withDeadline('), 'lane wrap गायब');
});
check('लेन-योजना scan की शुरुआत में बनती है + caller की shared lanes reuse', () => {
  assert.ok(erpSrc.includes("const net = netPlan(netInfo, null, opts.aiJam === true);") || erpSrc.includes("const net = netPlan(netInfo);"), 'netPlan गायब'); /* ★ T95: जाम-जागरूक तीसरा param */
  assert.ok(erpSrc.includes("opts.lanes && typeof opts.lanes.run === 'function'"), 'shared-lanes reuse गायब');
});
check('scan की default सीमा अब योजना से (तेज़ 180s · धीमे 300/420s)', () => {
  assert.ok(erpSrc.includes(': net.scanDeadlineMs;'), 'plan-based deadline गायब');
});
check('strip-scan को भी वही lanes + योजना का batchSize मिलता है', () => {
  assert.ok(erpSrc.includes('lanes, batchSize: net.stripBatch'), 'strip opts गायब');
});
check('cross-wait योजना से (तेज़ 40s · धीमे 120/150s — एक पूरी cross-read बचती है)', () => {
  assert.ok(erpSrc.includes('crossWaitMs: net.crossWaitMs'), 'crossWait wiring गायब');
});
check('__stats में लेन-योजना का snapshot (report/log में "क्रम-वार" दिखे)', () => {
  assert.ok(erpSrc.includes('netMode: net.mode'));
  assert.ok(erpSrc.includes('netLanes:'));
  assert.ok(erpSrc.includes('netLabel: net.label'));
});

console.log('── 4. ocr.js — daily-race भी दो-एजेंट पर ──');
const ocr = await import('../src/lib/ocr.js');
const ocrSrc = src('src/lib/ocr.js');

check('★ T94 GEMINI_FAST_SECOND = 3.1-pro (quality racer) · THIRD/LITE retired', () => {
  assert.strictEqual(ocr.GEMINI_FAST_SECOND, 'gemini-3.1-pro');
  assert.strictEqual(ocr.GEMINI_FAST_THIRD, undefined, 'THIRD अब export नहीं होना चाहिए');
  assert.strictEqual(ocr.GEMINI_FAST_LITE, undefined, 'LITE अब export नहीं होना चाहिए');
});
check('★ T99 GEMINI_MODELS = इकलौता एजेंट [3.8]', () => {
  assert.strictEqual(ocr.GEMINI_MODELS.length, 1, 'chain एक-model की होनी चाहिए');
  assert.strictEqual(ocr.GEMINI_MODELS[0], 'gemini-3.8-flash');
  for (const legacy of ['gemini-3.7-flash', 'gemini-3.6-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']) {
    assert.strictEqual(ocr.GEMINI_MODELS.indexOf(legacy), -1, `${legacy} chain में नहीं होना चाहिए`);
  }
});
check('★ T99 fast plan एक reader: 3.8 anchor 25s (single-anchor)', () => {
  const plan = ocr.getFastQuadPlan();
  assert.strictEqual(plan.readers.length, 1, 'एक reader होना चाहिए');
  assert.strictEqual(plan.readers[0].tag, 'gemini-3.8-flash');
  assert.strictEqual(plan.readers[0].timeoutMs, 25000);
});

console.log('── 5. erpStripScan.js — strips की लहरें + lanes ──');
const stripSrc = src('src/lib/erpStripScan.js');

check('stripBatches अब opts.batchSize से (तेज़ 12 · धीमे 4 · बहुत-धीमे 2)', () => {
  assert.ok(stripSrc.includes('stripBatches(scanBlocks, batchN)'), 'batchN wiring गायब');
  assert.ok(stripSrc.includes("Number(opts.batchSize) > 0 ? Number(opts.batchSize) : STRIP_SCAN_TUNING.batchSize"), 'batchSize default गायब');
});
check('हर strip-call lanes से गुज़रता है (भीड़ नहीं, क्रम-वार)', () => {
  assert.ok(stripSrc.includes('laneRun(() => scanStrip('), 'strip lane wrap गायब');
  assert.ok(stripSrc.includes("opts.lanes && typeof opts.lanes.run === 'function'"), 'lanes guard गायब');
});

console.log('── 6. ErpUpload.jsx — shared lanes + नेट-योजना + badge ──');
const upSrc = src('src/components/ErpUpload.jsx');

check('scan शुरू होते ही नेट-जाँच → योजना → SHARED lanes (सारे भाग एक कतार में)', () => {
  assert.ok(upSrc.includes('const netInfo = collectNetInfo();'));
  assert.ok(upSrc.includes('const net = netPlan(netInfo, null, aiJam);') || upSrc.includes('const net = netPlan(netInfo);'), '★ T95: नाड़ी-जाँच के बाद जाम-योजना');
  assert.ok(upSrc.includes('const uploadLanes = makeUploadLanes(net.lanes);'));
});
check('हर भाग को वही netInfo + lanes मिलते हैं (कुल concurrent uploads योजना से बंधे)', () => {
  assert.ok(upSrc.includes('netInfo, lanes: uploadLanes,'), 'pass-through गायब');
});
check('master budget योजना की सीमा से (तेज़ 180s · धीमे 300/420s)', () => {
  assert.ok(upSrc.includes('scanDeadlineMs: Math.max(30000, net.scanDeadlineMs - (Date.now() - scanT0))'));
});
check('overlay progress में धीमे नेट का badge ("क्रम-वार" सूचना)', () => {
  assert.ok(upSrc.includes("${netBadgeTxt ? ' · ' + netBadgeTxt : ''}"), 'badge गायब');
  assert.ok(upSrc.includes('const netBadgeTxt = aiJam ? aiJamBadge(net) : netBadge(net);') || upSrc.includes('const netBadgeTxt = netBadge(net);'), '★ T95: बैज अब जाम-जागरूक — जाम पर aiJamBadge, वरना netBadge');
});
check('दोनों scan-logs में योजना दर्ज (netMode/netLanes — बासी नहीं, उसी snapshot से)', () => {
  const n = (upSrc.match(/netMode: net\.mode/g) || []).length;
  assert.ok(n >= 2, `netMode दोनों pushScanLog में होने चाहिए (मिले ${n})`);
});
check('overlay failsafe भी योजना की सीमा से (धीमे नेट पर जल्दी नहीं उतरेगा)', () => {
  assert.ok(upSrc.includes('netPlan(collectNetInfo()).scanDeadlineMs + ERP_SCAN_GRACE_MS + 30000'));
});
check('जाँच-रिपोर्ट की timing-line में धीमे नेट पर "AI क्रम-वार (N लेन)"', () => {
  assert.ok(upSrc.includes('AI क्रम-वार (${ocrStats.netLanes ||'), 'report line गायब');
});

console.log('── 7. scanLog.js — netMode whitelist + रेंडर ──');
const sl = await import('../src/lib/scanLog.js');

check('normalize: net.netMode/netLanes बचकर आते हैं (whitelist में शामिल)', () => {
  const e = sl.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-10T16:26:57.000Z', net: { downlink: 0.77, netMode: 'slow', netLanes: 3 } });
  assert.strictEqual(e.net.netMode, 'slow');
  assert.strictEqual(e.net.netLanes, 3);
  assert.strictEqual(e.net.downlink, 0.77);
});
check('normalize: fast/ख़ाली netMode चुपचाप null (पुराने entries टूटते नहीं)', () => {
  const e = sl.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-10T16:26:57.000Z', net: { downlink: 9 } });
  assert.strictEqual(e.net.netMode, null);
});
check('formatScanLogEntry: धीमे नेट पर "क्रम-वार (N लेन — धीमा नेट)" line', () => {
  const txt = sl.formatScanLogEntry(sl.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-10T16:26:57.000Z', net: { downlink: 0.77, netMode: 'slow', netLanes: 3 } }));
  assert.ok(txt.includes('क्रम-वार (3 लेन — धीमा नेट)'), 'slow line गायब');
  const txt2 = sl.formatScanLogEntry(sl.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-10T16:26:57.000Z', net: { netMode: 'crawling', netLanes: 2 } }));
  assert.ok(txt2.includes('बहुत धीमा नेट'), 'crawling line गायब');
});
check('formatScanLogEntry: तेज़ नेट पर कोई "क्रम-वार" line नहीं (जस-का-तस)', () => {
  const txt = sl.formatScanLogEntry(sl.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-10T16:26:57.000Z', net: { downlink: 9, netMode: 'fast' } }));
  assert.ok(!txt.includes('क्रम-वार'));
});

console.log('── 8. Version ──');
check('version: package.json 1.3.36 / build.gradle vc43', () => {
  const pkg = JSON.parse(src('package.json'));
  const gradle = src('android/app/build.gradle');
  assert.strictEqual(pkg.version, '1.3.44');
  assert.ok(gradle.includes('versionCode 51'));
  assert.ok(gradle.includes('versionName "1.3.44"'));
});
check('ERP constants जस-का-तस (T89/T90 के वादे): read 240s · grace 150s · cross-wait 40s', () => {
  assert.strictEqual(erp.ERP_READ_DEADLINE_MS, 240000);
  assert.strictEqual(erp.ERP_SCAN_GRACE_MS, 150000);
  assert.strictEqual(erp.ERP_CROSS_WAIT_MS, 40000);
  assert.strictEqual(erp.ERP_SCAN_DEADLINE_MS, 180000);
});

console.log(`\n${'═'.repeat(56)}`);
console.log(`T93 NET-LANES: ${pass} ✓ · ${fail} ✗`);
if (fail > 0) { fails.forEach(([n, m]) => console.log(`✗ ${n} → ${m}`)); process.exit(1); }

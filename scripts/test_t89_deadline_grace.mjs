#!/usr/bin/env node
/* ════════════════════════════════════════════════════════════════
   T89 — धीमे नेटवर्क पर फटी scan (08-Oct रात 22:42 की photo) का fix
   1. Grace extension — deadline पर racers जीवित → +150s एक बार
      (तेज़ नेटवर्क पर fire ही नहीं होता; कुल cap ~330s < पुराने 600s)
   2. फ्लैश racers का प्रयास-समय 90s → 120s (upload ख़ुद 60-90s लेता है)
   3. brief() double-prefix strip ("Gemini 3.8 Flash: Gemini 3.8 Fla")
   4. All-timeout पर साफ़ सलाह (नेटवर्क धीमा — WiFi पर दोबारा)
   5. ErpUpload failedParts truncate 80 → 220 chars
   6. scanLog में network snapshot (collectNetInfo + net field + format)
   Run: node scripts/test_t89_deadline_grace.mjs
   ════════════════════════════════════════════════════════════════ */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

const erp = await import('../src/lib/erpOcr.js');
const scanLog = await import('../src/lib/scanLog.js');

const erpSrc = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf8');
const upSrc = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf8');

/* ────────────────────────────────────────────────────────────
   1. Grace extension constant + wiring
   ──────────────────────────────────────────────────────────── */
console.log('\n1. Grace extension (deadline पर जीवित racers → एक बार +150s):');
check('ERP_SCAN_GRACE_MS === 150000', () => {
  assert.strictEqual(erp.ERP_SCAN_GRACE_MS, 150000);
});
check('कुल सख़्त cap 330s — पुराने 600s से भी कम (अनंत hang असंभव)', () => {
  assert.ok(erp.ERP_SCAN_DEADLINE_MS + erp.ERP_SCAN_GRACE_MS === 330000);
  assert.ok(erp.ERP_SCAN_DEADLINE_MS + erp.ERP_SCAN_GRACE_MS < 600000);
});
check('onScanDeadline जाँच — सिर्फ जीवित/quota-नहीं racers पर अनुग्रह', () => {
  assert.ok(/const onScanDeadline = \(\) => \{/.test(erpSrc), 'onScanDeadline गायब');
  assert.ok(/scanGraceUsed && !allDead && !quotaDead/.test(erpSrc), 'grace शर्त गायब');
  assert.ok(/scanTimer = setTimeout\(\(\) => scanCtrl\.abort\(\), ERP_SCAN_GRACE_MS\)/.test(erpSrc), 'grace-timer गायब');
  assert.ok(/scanTimer = setTimeout\(onScanDeadline, scanDeadlineMs\)/.test(erpSrc), 'मुख्य deadline-timer onScanDeadline से जुड़ा नहीं');
});
check('quota-death पर अनुग्रह नहीं — सीधा abort (बेकार जलाना मत)', () => {
  const m = erpSrc.match(/const quotaDead = racerState\.some\(([^)]+)\)/);
  assert.ok(m, 'quotaDead जाँच गायब');
});
check('master/cancel abort को अनुग्रह नहीं छेड़ता (aborted guard)', () => {
  assert.ok(/if \(scanCtrl\.signal\.aborted\) return; \/\* master\/cancel ने पहले ही रोका \*\//.test(erpSrc), 'guard गायब');
});

/* ────────────────────────────────────────────────────────────
   2. फ्लैश racers का प्रयास-समय 120s
   ──────────────────────────────────────────────────────────── */
console.log('\n2. Attempt timeout 120s (14.9 KB/s पर upload ख़ुद 60-90s लेता है):');
check('★ T99 इकलौता Gemini racer (single-anchor) timeoutMs 120000', () => {
  const gem = erp.ERP_RACE_RACERS.filter(r => r.provider === 'gemini'); /* ★ T99: 3.8 only */
  assert.strictEqual(gem.length, 1);
  for (const r of gem) assert.strictEqual(r.timeoutMs, 120000, `${r.label} = ${r.timeoutMs}`);
});
check('★ T99 g31p racer RETIRE हो चुका है (404 मरा)', () => {
  const pro = erp.ERP_RACE_RACERS.find(r => r.id === 'g31p');
  assert.strictEqual(pro, undefined, 'मरा g31p अभी भी lineup में');
});
check('source में 90s वाला पुराना pin बचा नहीं', () => {
  assert.ok(!/timeoutMs: 90000/.test(erpSrc), 'कोई racer अभी भी 90s पर है');
});

/* ────────────────────────────────────────────────────────────
   3. brief() double-prefix strip
   ──────────────────────────────────────────────────────────── */
console.log('\n3. Error double-prefix fix (screenshot का "Gemini 3.8 Flash: Gemini 3.8 Fla"):');
check('brief() अपने label का दुहराव strip करता है', () => {
  assert.ok(/if \(raw\.startsWith\(lbl \+ ':'\)\) raw = raw\.slice\(lbl\.length \+ 1\)\.trim\(\)/.test(erpSrc), 'strip लॉजिक गायब');
});
check('withDeadline errors में label पहले से लगा रहता है (दोनों संदेश)', () => {
  assert.ok(/`\$\{label\}: समय-सीमा \$\{Math\.round\(ms \/ 1000\)\}s पार/.test(erpSrc), 'per-read timeout prefix बदला');
  assert.ok(/`\$\{label\}: scan की कुल समय-सीमा पार/.test(erpSrc), 'parent-abort prefix बदला');
});

/* ────────────────────────────────────────────────────────────
   4. All-timeout पर नेटवर्क सलाह
   ──────────────────────────────────────────────────────────── */
console.log('\n4. Timeout-diagnosis tail:');
check('allTimeout पहचान — हर reason समय-सीमा/timeout pattern से मेल', () => {
  const m = erpSrc.match(/const allTimeout = sawReason && reasons\.every\(r => \/(.+)\/i\.test\(r\)\)/);
  assert.ok(m, 'allTimeout पहचान गायब');
  const re = new RegExp(m[1], 'i');
  assert.ok(re.test('Gemini 3.8 Flash: समय-सीमा 120s पार — रोका गया'), 'deadline-error मैच नहीं');
  assert.ok(re.test('gemini-3.8-flash: timeout (120s)'), 'timeout-error मैच नहीं');
  assert.ok(!re.test('gemini-3.8-flash: invalid JSON response'), 'non-timeout ग़लत मैच');
  assert.ok(!re.test('सभी Gemini keys का free-tier quota ख़त्म है (429)'), 'quota ग़लत मैच');
});
check('नेटवर्क-धीमा tail मौजूद', () => {
  assert.ok(/हर AI-प्रयास समय-सीमा में ही अटका — फ़ोन का नेटवर्क बहुत धीमा/.test(erpSrc), 'tail गायब');
});
check('tail क्रम: quota > noJson > timeout > default (वरीयता सही)', () => {
  const iq = erpSrc.indexOf("const tail = allQuota");
  const ij = erpSrc.indexOf(': allNoJson');
  const it = erpSrc.indexOf(': allTimeout');
  assert.ok(iq > 0 && ij > iq && it > ij, 'त्रुटिपूर्ण क्रम');
});

/* ────────────────────────────────────────────────────────────
   5. ErpUpload failedParts — पूरा कारण दिखे
   ──────────────────────────────────────────────────────────── */
console.log('\n5. Failed-parts कारण 220 chars तक:');
check('slice(0, 220) — 80 वाला कट गया', () => {
  assert.ok(/pmsg\.slice\(0, 220\)/.test(upSrc), '220-truncate गायब');
  assert.ok(!/pmsg\.slice\(0, 80\)/.test(upSrc), '80-truncate अब भी मौजूद');
});
check('net snapshot + लेन-योजना — 5 जगह (2 pushScanLog + 3 T103 recordOcrIssue) (★ T93/T103)', () => {
  const n = (upSrc.match(/netMode: net\.mode/g) || []).length;
  assert.strictEqual(n, 5, `★ T103: 2 pushScanLog-sites + 3 recordOcrIssue-sites, मिले ${n}`);
});

/* ────────────────────────────────────────────────────────────
   6. scanLog network snapshot
   ──────────────────────────────────────────────────────────── */
console.log('\n6. scanLog में network snapshot:');
check('collectNetInfo() — navigator न हो तो null (node-safe)', () => {
  assert.strictEqual(scanLog.collectNetInfo(), null);
});
check('normalizeScanLogEntry — net field whitelist + pass-through', () => {
  const e = scanLog.normalizeScanLogEntry({
    flow: 'erp', at: '2026-10-09T10:00:00.000Z',
    net: { downlink: 0.14, effectiveType: 'slow-2g', rtt: 2200, junk: 'x' },
  });
  assert.ok(e && e.net, 'net गायब');
  assert.strictEqual(e.net.downlink, 0.14);
  assert.strictEqual(e.net.effectiveType, 'slow-2g');
  assert.strictEqual(e.net.rtt, 2200);
  assert.strictEqual(e.net.junk, undefined, 'junk रिस गया');
});
check('normalizeScanLogEntry — net न हो तो null, कभी throw नहीं', () => {
  const e = scanLog.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-09T10:00:00.000Z' });
  assert.strictEqual(e.net, null);
  const bad = scanLog.normalizeScanLogEntry({ flow: 'erp', net: 'garbage' });
  assert.ok(bad === null || bad.net === null);
});
check('formatScanLogEntry — नेटवर्क line (~Mbps · type · rtt ms)', () => {
  const e = scanLog.normalizeScanLogEntry({
    flow: 'erp', at: '2026-10-09T10:00:00.000Z',
    net: { downlink: 0.14, effectiveType: '2g', rtt: 900 },
  });
  const txt = scanLog.formatScanLogEntry(e);
  assert.ok(/नेटवर्क: ~0\.14 Mbps · 2g · rtt 900ms/.test(txt), `format में नेटवर्क line नहीं: ${txt.slice(0, 120)}`);
});
check('formatScanLogEntry — net null हो तो line ही नहीं', () => {
  const e = scanLog.normalizeScanLogEntry({ flow: 'erp', at: '2026-10-09T10:00:00.000Z' });
  assert.ok(!/नेटवर्क:/.test(scanLog.formatScanLogEntry(e)));
});

/* ────────────────────────────────────────────────────────────
   7. Version — 1.3.32/vc39
   ──────────────────────────────────────────────────────────── */
console.log('\n7. Version (T89):');
check('build.gradle: versionCode 51 / versionName 1.3.44', () => {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle), "versionCode 51 गायब");
  assert.ok(/versionName "1\.3\.44"/.test(gradle), 'versionName 1.3.32 गायब');
});
check('package.json version 1.3.32', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.3.44');
});

/* ── summary ── */
console.log(`\n══ T89 suite: ${passed} pass, ${failed} fail ══`);
process.exit(failed ? 1 : 0);

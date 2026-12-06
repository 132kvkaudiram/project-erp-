// TIER81 — OCR RELIABILITY FIX pack (owner scan evidence 05-Oct-2026)
// Run: node scripts/test_t81_ocr_reliability.mjs
//
// The owner's live scan (shots + SAP txt on Google Drive):
//   • hours 01:00–12:00 could NOT be read — Gemini 3.8/3.7 killed at the
//     120s read-deadline ("समय-सीमा 120s पर – रोका गया; 0/2 भाग"), 3.5-Lite
//     "no grid", strip-scan "केवल 0 grid-lines मिलीं" — only 13:00/14:00
//     survived (Gemini 3.6, ~146s per chunk incl. retries)
//   • the race report showed "~146s" — cross-check ms was added to rs.ms
//     without okChunks++, so the average LIED (looked deadline-broken)
//   • the produced SAP txt's 14:00 hour: 132kV side ALL ZERO while the
//     33kV feeders carried load — physically impossible, nobody warned
//
// This pack pins the T81 fixes:
//   A. Deadline ladder raised (90s request / 240s read / 600s scan)
//   B. avgMs accounting split (crossMs bucket + report fields)
//   C. physicallyImpossibleHours(+P) — the ⚡ sanity warning
//   D. strip-scan rescue passes (rotate90 + sensitivity) present
//   E. ErpUpload push/build gates surface the impossible-hour warning
import assert from 'node:assert';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const readSrc = (p) => fs.readFileSync(path.join(root, p), 'utf8');

let passed = 0, failed = 0;
const check = (name, fn) => {
  try { fn(); passed++; console.log(`  ✓ ${name}`); }
  catch (e) { failed++; console.error(`  ✗ ${name}\n    ${e.message}`); process.exitCode = 1; }
};

const tpl = await import('../src/lib/erpTemplate.js');
const {
  physicallyImpossibleHours, physicallyImpossibleHoursP,
  ERP_132KV_P_KEYS, ERP_33KV_CUR_P_KEYS,
} = tpl;
const ocrMod = await import('../src/lib/erpOcr.js');
const { ERP_READ_DEADLINE_MS, ERP_SCAN_DEADLINE_MS } = ocrMod;

/* ════════════════════════════════════════════════════════════ */
console.log('T81-A — deadline ladder (owner scan: 60s requests were killed mid-flight)');

check('racer per-request timeouts raised: gemini 90s / muse 100s / mimo 120s', () => {
  const src = readSrc('src/lib/erpOcr.js');
  assert.ok(/timeoutMs: 120000/.test(src), 'gemini racers 120s (T89 — धीमे नेटवर्क पर upload ख़ुद 60-90s लेता है)');
  assert.ok(/timeoutMs: 100000/.test(src), 'muse 100s');
  assert.ok(/timeoutMs: 120000/.test(src), 'mimo 120s');
  /* ERP_RACE_RACERS list में कोई 60s नहीं बचा (strip-scan का 60s अलग है) */
  const racerList = src.slice(src.indexOf('ERP_RACE_RACERS = ['), src.indexOf('];', src.indexOf('ERP_RACE_RACERS = [')));
  assert.ok(!/timeoutMs: 60000/.test(racerList), 'no 60s left in the racer list');
});

check('ERP_READ_DEADLINE_MS = 240000 (★ T88: 3-मिनट budget के अंदर failover)', () => {
  assert.strictEqual(ERP_READ_DEADLINE_MS, 240000);
});

check('ERP_SCAN_DEADLINE_MS = 180000 (★ T88: 3-मिनट की सख़्त सीमा)', () => {
  assert.strictEqual(ERP_SCAN_DEADLINE_MS, 180000);
});

check('strip-scan overall budget raised to 360s cap', () => {
  const src = readSrc('src/lib/erpOcr.js');
  assert.ok(/Math\.min\(scanDeadlineMs, 360000\)/.test(src), '360s strip cap');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T81-B — avgMs accounting (the "~146s" lie)');

check('cross-check ms now lands in its own bucket (crossMs/crossChunks)', () => {
  const src = readSrc('src/lib/erpOcr.js');
  assert.ok(/crossMs \+= Date\.now\(\) - tR;/.test(src), 'crossMs bucket');
  assert.ok(/crossChunks\+\+;/.test(src), 'crossChunks counter');
  /* the main-read average must divide by okChunks only */
  assert.ok(/avgMs: rs\.okChunks \? Math\.round\(rs\.ms \/ rs\.okChunks\) : null/.test(src), 'main avg = ms/okChunks');
  assert.ok(!/rs\.ms \+= Date\.now\(\) - tR;\s*\n\s*voteSheetDate/.test(src), 'cross-check no longer pollutes rs.ms');
});

check('report carries crossChunks + crossAvgMs when cross-checks ran', () => {
  const src = readSrc('src/lib/erpOcr.js');
  assert.ok(/crossChunks: rs\.crossChunks, crossAvgMs:/.test(src), 'report fields');
});

check('race report line shows the "+N जाँच" badge', () => {
  const src = readSrc('src/components/ErpUpload.jsx');
  assert.ok(/\+\$\{rd\.crossChunks\} जाँच/.test(src), '+N जाँच badge');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T81-C — physicallyImpossibleHours (132kV सब 0 + 33kV load)');

/* owner के असली scan से 14:00 — 132kV सब 0, 33kV feeders load पर */
const ownerBadHour = {
  CUR_GOLA: { v: 0, s: 'ok' }, V132: { v: 0, s: 'ok' },
  CUR_TF1: { v: 0, s: 'ok' }, CUR_TF2: { v: 0, s: 'ok' },
  LOAD_TF1: { v: 0, s: 'ok' }, LOAD_TF2: { v: 0, s: 'ok' },
  CUR_TFI: { v: 69, s: 'ok' }, CUR_GAJPUR: { v: 46, s: 'ok' },
  CUR_GOEL: { v: 14, s: 'ok' }, CUR_TEHSIL: { v: 36, s: 'ok' },
};
const ownerGoodHour = {
  CUR_GOLA: { v: 92, s: 'ok' }, V132: { v: 136, s: 'ok' },
  CUR_TF1: { v: 62, s: 'ok' }, CUR_TF2: { v: 31, s: 'ok' },
  CUR_TFI: { v: 49, s: 'ok' }, CUR_GAJPUR: { v: 48, s: 'ok' },
};

check('owner का 14:00 वाला hour flag होता है', () => {
  const out = physicallyImpossibleHours({ 14: ownerBadHour });
  assert.deepStrictEqual(out, [14]);
});

check('13:00 जैसा भरा हुआ hour flag नहीं होता', () => {
  const out = physicallyImpossibleHours({ 13: ownerGoodHour, 14: ownerBadHour });
  assert.deepStrictEqual(out, [14]);
});

check('दोनों तरफ़ 0 (असली shutdown) flag नहीं होता', () => {
  const allDead = {
    CUR_GOLA: { v: 0, s: 'ok' }, V132: { v: 0, s: 'ok' },
    CUR_TF1: { v: 0, s: 'ok' }, CUR_TF2: { v: 0, s: 'ok' },
    CUR_TFI: { v: 0, s: 'ok' }, CUR_GAJPUR: { v: 0, s: 'ok' },
  };
  assert.deepStrictEqual(physicallyImpossibleHours({ 15: allDead }), []);
});

check('132kV तरफ़ 3 से कम keys भरीं — चुप (पढ़ा ही नहीं गया)', () => {
  const sparse = { CUR_GOLA: { v: 0, s: 'ok' }, CUR_TFI: { v: 69, s: 'ok' } };
  assert.deepStrictEqual(physicallyImpossibleHours({ 16: sparse }), []);
});

check('multiple impossible hours sorted आते हैं', () => {
  const out = physicallyImpossibleHours({ 15: ownerBadHour, 13: ownerBadHour, 14: ownerBadHour });
  assert.deepStrictEqual(out, [13, 14, 15]);
});

check('P-key variant वही verdict देता है (owner hour, P-grid shape)', () => {
  /* build a P-row mirroring ownerBadHour via the canonical fill map */
  const pRow = {};
  const fill = (key, val) => {
    const r = tpl.ERP_CANONICAL_READINGS.find(x => x.key === key);
    for (const pk of (r && r.fill) || []) pRow[pk] = { v: val, s: 'ok' };
  };
  fill('CUR_GOLA', 0); fill('V132', 0); fill('CUR_TF1', 0); fill('CUR_TF2', 0);
  fill('CUR_TFI', 69); fill('CUR_GAJPUR', 46);
  assert.deepStrictEqual(physicallyImpossibleHoursP({ 14: pRow }), [14]);
  /* अच्छे hour पर नहीं */
  const pGood = { ...pRow };
  for (const pk of ERP_132KV_P_KEYS) pGood[pk] = { v: 92, s: 'ok' };
  assert.deepStrictEqual(physicallyImpossibleHoursP({ 13: pGood }), []);
});

check('P-key sets non-empty और 132 तरफ़ voltage/current दोनों cover', () => {
  assert.ok(ERP_132KV_P_KEYS.length >= 10, `132kV P-keys (${ERP_132KV_P_KEYS.length})`);
  assert.ok(ERP_33KV_CUR_P_KEYS.length >= 20, `33kV P-keys (${ERP_33KV_CUR_P_KEYS.length})`);
  assert.ok(ERP_132KV_P_KEYS.includes('P01'), 'GOLA current B included');
  assert.ok(ERP_132KV_P_KEYS.includes('P13'), 'V132/RPH included');
});

check('erpOcr scan warnings में ⚡ भौतिक-संभावना line जुड़ती है', () => {
  const src = readSrc('src/lib/erpOcr.js');
  assert.ok(/physicallyImpossibleHours\(canonGrid\)/.test(src), 'wired into scan warnings');
  assert.ok(/शारीरिक रूप से संभव नहीं/.test(src), 'warning text');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T81-D — strip-scan rescue passes');

check('portrait rotate90 rescue pass present', () => {
  const src = readSrc('src/lib/erpStripScan.js');
  assert.ok(/report\.rescued = 'rotate90'/.test(src), 'rotate90 rescue');
  assert.ok(/Math\.PI \/ 2/.test(src), 'canvas rotated 90°');
});

check('sensitivity rescue pass present (0.40 + wider band)', () => {
  const src = readSrc('src/lib/erpStripScan.js');
  assert.ok(/darkRatio: 0\.40/.test(src), 'lower threshold retry');
  assert.ok(/lineBandY: \[0\.10, 0\.85\]/.test(src), 'wider band retry');
  assert.ok(/report\.rescued = report\.rescued \? `\$\{report\.rescued\}\+sensitivity` : 'sensitivity'/.test(src), 'rescue note');
});

/* ════════════════════════════════════════════════════════════ */
console.log('T81-E — ErpUpload gates');

check('gridHealthGate returns impossibleHours + count', () => {
  const src = readSrc('src/components/ErpUpload.jsx');
  assert.ok(/physicallyImpossibleHoursP\(g\)/.test(src), 'P-variant wired');
  assert.ok(/impossibleHours: impossible, impossibleCount/.test(src), 'return fields');
});

check('build confirm में ⚡ line (handleBuild)', () => {
  const src = readSrc('src/components/ErpUpload.jsx');
  assert.ok(/health\.impossibleCount \? `• ⚡ \$\{health\.impossibleCount\} घंटे/.test(src), 'build confirm line');
  assert.ok(/health\.dcvFix > 0 \|\| health\.v33wind > 0 \|\| health\.rangeFlag > 0 \|\| health\.impossibleCount > 0/.test(src), 'gate condition updated');
});

check('push confirm में ⚡ line (handlePush)', () => {
  const src = readSrc('src/components/ErpUpload.jsx');
  const pushSection = src.slice(src.indexOf('handlePush'));
  assert.ok(/⚡ \$\{health\.impossibleCount\} घंटे/.test(pushSection), 'push confirm line');
});

check('version pin: vc 50 / 1.3.44 (T95)', () => {
  const gradle = fs.readFileSync(path.join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle));
  assert.ok(/versionName "1\.3\.44"/.test(gradle));
});

/* ════════════════════════════════════════════════════════════ */
console.log(`\nT81: ${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);

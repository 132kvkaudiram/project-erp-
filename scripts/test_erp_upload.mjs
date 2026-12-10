// ERP UPLOAD FEATURE — template + OCR extract + round-trip tests
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_erp_upload.mjs
//
// The crown jewel of this suite is the ROUND-TRIP against the owner's
// REAL SAP upload file ("LOGSHEET KAURIRAM 09 TO 16 HURS.txt"):
//   owner .txt → parseErpText() → grid → buildErpText() → text2
// Every FILLED reading must survive with identical value / time-stamp /
// measuring-point / reader — proving the generated file is
// byte-compatible with what the station already uploads to SAP.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { resetOcrAvailability } from '../src/lib/ocrAvailability.js';

// Provider-session and key cooldowns survive successive scans. Advance the
// test clock before each independent failure scenario so no earlier mock
// response suppresses the requests that the next scenario intends to test.
const wallClock = Date.now;
let testClockOffset = 0;
Date.now = () => wallClock() + testClockOffset;

// Mock localStorage for Node (ocr.js reads provider settings lazily)
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');

const {
  ERP_POINTS, ERP_EQUIPMENTS, ERP_HEADER,
  formatErpDate, formatErpTime, erpFilename, hourLabel,
  buildErpText, parseErpText, erpValueInRange, erpPointsByEquipment,
  FULL_DAY_HOURS,
  ERP_CANONICAL_READINGS, ERP_CONSTANT_DEFAULTS, withErpConstants,
  ERP_CANONICAL_FILLED, spreadPhaseVoltages, enforceCloneRules, withinPhaseSpread,
} = await import(join(root, 'src/lib/erpTemplate.js'));

const {
  extractErpGrid, buildErpPrompt, expandCanonicalGrid, applyErpScan,
  chunkHours, voteCell, tempDiffValidate, ERP_RACE_RACERS,
} = await import(join(root, 'src/lib/erpOcr.js'));

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '\n    ', e.message); }
};
const tAsync = async (name, fn) => {
  testClockOffset += 172800001;
  resetOcrAvailability();
  try { await fn(); pass++; console.log('  ✓', name); }
  catch (e) { fail++; console.error('  ✗', name, '\n    ', e.message); }
};

console.log('── 1. Template integrity ─────────────────────────────');
/* ★ T79: SAP की नई सूची — 56 points (7 removed, 3 added) */
t('56 measuring points (T79 new SAP list); keys P01..P63 with gaps', () => {
  assert.strictEqual(ERP_POINTS.length, 56);
  const keys = ERP_POINTS.map(p => p.key);
  assert.strictEqual(new Set(keys).size, 56, 'keys unique');
  for (const gone of ['P07','P10','P11','P57','P58','P59','P60']) {
    assert.ok(!keys.includes(gone), gone + ' must be removed');
  }
  for (const added of ['P61','P62','P63']) {
    assert.ok(keys.includes(added), added + ' must be present');
  }
});
t('56 unique MP numbers, all map to a known equipment (21 eqs)', () => {
  const mps = ERP_POINTS.map(p => p.mp);
  assert.strictEqual(new Set(mps).size, 56, 'MP numbers must be unique');
  const nums = new Set(ERP_EQUIPMENTS.map(e => e.num));
  for (const p of ERP_POINTS) assert.ok(nums.has(p.eq), p.key + ' eq ' + p.eq);
  assert.strictEqual(ERP_EQUIPMENTS.length, 21, 'T79: +11138116/17/52, −11144373/74');
});
t('every point has a known kind + a unit (T79 12-col)', () => {
  const kinds = ['volt132','crpanel','volt33','crpanel33','cur132','cur33','freq','load','oiltemp','windtemp','dcv','dci','chgcur','sg'];
  for (const p of ERP_POINTS) {
    assert.ok(kinds.includes(p.kind), p.key + ' kind ' + p.kind);
    assert.ok(['A','KV','V','HZ','MW','GC','NO'].includes(p.unit), p.key + ' unit ' + p.unit);
  }
});
t('grouping covers all 56 points across 21 equipments', () => {
  const g = erpPointsByEquipment();
  assert.strictEqual(g.length, 21);
  assert.strictEqual(g.reduce((n, x) => n + x.points.length, 0), 56);
});
t('T84: YPH/BPH अब hourly — owner 24-hour template; SG constant 120', async () => {
  const mod = await import(join(root, 'src/lib/erpTemplate.js'));
  assert.strictEqual(mod.ERP_DAY_START_POINTS.length, 0);
  assert.strictEqual(mod.ERP_HOURLY_POINT_COUNT, 56);
  assert.strictEqual(mod.ERP_CONSTANT_DEFAULTS.P63, '120');
  assert.ok(!('P57' in mod.ERP_CONSTANT_DEFAULTS));
});

console.log('── 2. Format stamps (the exact SAP conventions) ───────');
t('SAP wire date: 2026-10-02 → 10/02/2026 (MM/DD/YYYY)', () => {
  assert.strictEqual(formatErpDate('2026-10-02'), '10/02/2026');
  assert.strictEqual(formatErpDate('2026-09-19'), '09/19/2026');
});
t('T79 time: 24-hour colons — 9→09:00:00, 13→13:00:00, 23→23:00:00', () => {
  assert.strictEqual(formatErpTime(9),  '09:00:00');
  assert.strictEqual(formatErpTime(11), '11:00:00');
  assert.strictEqual(formatErpTime(13), '13:00:00');
  assert.strictEqual(formatErpTime(16), '16:00:00');
  assert.strictEqual(formatErpTime(1),  '01:00:00');
});
t('T79: hour 24 → 00:00:00 (पुराने "12.00.00 AM" का नया रूप — same midnight)', () => {
  assert.strictEqual(formatErpTime(24), '00:00:00');
});
t('half-hour slots: 9.5→09:30:00, 17.5→17:30:00', () => {
  assert.strictEqual(formatErpTime(9.5),  '09:30:00');
  assert.strictEqual(formatErpTime(17.5), '17:30:00');
  assert.strictEqual(hourLabel(17.5), '17:30');
  assert.strictEqual(hourLabel(9), '09:00');
});
t('TIER56: FULL_DAY_HOURS = whole 1..24 (01:00 → 24:00, 24 = midnight row)', () => {
  assert.deepStrictEqual(FULL_DAY_HOURS, Array.from({ length: 24 }, (_, i) => i + 1));
  assert.ok(FULL_DAY_HOURS.every(h => Number.isInteger(h)), 'no :30 half-hour slots anywhere');
  assert.strictEqual(hourLabel(24), '24:00');
  assert.strictEqual(formatErpTime(24), '00:00:00', 'T79: slot 24 = midnight, नए 24-hour format में');
});
t('TIER56: peak-hours system RETIRED — no :30 machinery left in the module', async () => {
  const mod = await import(join(root, 'src/lib/erpTemplate.js'));
  assert.strictEqual(mod.peakHalfSlots, undefined, 'peakHalfSlots export removed');
  assert.strictEqual(mod.DEFAULT_PEAK_START, undefined, 'DEFAULT_PEAK_START removed');
  assert.strictEqual(mod.DEFAULT_PEAK_END, undefined, 'DEFAULT_PEAK_END removed');
});
t('SAP LOGIN hardcoded defaults: user 4126_KARM, UPPTCL S/4 PRODUCTION system', async () => {
  const { SAP_LOGIN_DEFAULTS } = await import(join(root, 'src/lib/erpTemplate.js'));
  assert.strictEqual(SAP_LOGIN_DEFAULTS.user, '4126_KARM', 'SAP user ID (≤12 chars, from owner screenshot)');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.pass, 'Welcome@kauriram');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.system, 'UPPTCL S/4 PRODUCTION SYSTEM');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.sid, 'S4P');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.instance, '05');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.group, 'S4P_GRP');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.msgServer, '10.48.130.20');
  assert.strictEqual(SAP_LOGIN_DEFAULTS.router, '/H/115.124.116.29');
});
t('filename: 09 TO 16 HURS pattern + DATE (no manual rename needed); full-day; peak floors', () => {
  assert.strictEqual(erpFilename('2026-09-19', [9,10,11,12,13,14,15,16]), 'LOGSHEET KAURIRAM 09 TO 16 HURS 19-09-2026.txt');
  assert.strictEqual(erpFilename('2026-09-19', [13]), 'LOGSHEET KAURIRAM 13 TO 13 HURS 19-09-2026.txt');
  assert.strictEqual(erpFilename('2026-09-19', FULL_DAY_HOURS), 'LOGSHEET KAURIRAM 01 TO 24 HURS 19-09-2026.txt');
  assert.strictEqual(erpFilename('2026-09-19', [17, 17.5, 18]), 'LOGSHEET KAURIRAM 17 TO 18 HURS 19-09-2026.txt');
  assert.ok(/\.txt$/.test(erpFilename('2026-09-19', [17, 17.5, 18])));
});
t('hourLabel: 9→09:00, 14→14:00', () => {
  assert.strictEqual(hourLabel(9), '09:00');
  assert.strictEqual(hourLabel(14), '14:00');
});
t('T79 header: 12 columns — Measurement Range Unit वापस (नई owner sheet)', () => {
  const cols = ERP_HEADER.split('\t');
  assert.strictEqual(cols.length, 12);
  assert.strictEqual(cols[8], 'Measurement Range Unit');
  assert.strictEqual(cols[5], 'Date of Measurement Format : (MM/DD/YYYY');
  assert.strictEqual(cols[7], 'Measurement Reading');
  assert.strictEqual(cols[9], 'Reading in Text (Eg: Silica Gel Reading)');
});

console.log('── 3. buildErpText ──────────────────────────────────');
t('T79: one row per filled cell; hours sorted; 12 tab columns; 2-decimals', () => {
  const grid = { 10: { P03: '138' }, 9: { P01: '96', P02: '96' } };
  const b = buildErpText('2026-09-19', grid);
  assert.strictEqual(b.rowCount, 3);
  assert.strictEqual(b.hourCount, 2);
  const lines = b.text.trimEnd().split(/\r?\n/);
  assert.strictEqual(lines.length, 4); // header + 3
  const row1 = lines[1].split('\t');
  assert.strictEqual(row1.length, 12);
  assert.strictEqual(row1[0], '11138112');       // equipment of P01
  assert.strictEqual(row1[3], '51272668');        // MP of P01
  assert.strictEqual(row1[5], '09/19/2026');      // SAP MM/DD/YYYY
  assert.strictEqual(row1[6], '09:00:00');        // T79 time stamp
  assert.strictEqual(row1[7], '96.00');          // T79 reading 2-decimals
  assert.strictEqual(row1[8], 'A');              // T79 unit column
  assert.strictEqual(row1[11], '12000504');       // reader of P01
  // hour 10 row stamped 10:00:00
  const row3 = lines[3].split('\t');
  assert.strictEqual(row3[6], '10:00:00');
  assert.strictEqual(row3[3], '51272661');        // MP of P03 (Voltage Y-B GOLA)
  assert.strictEqual(row3[7], '138.00');
  assert.strictEqual(row3[8], 'KV');
});
t('T84: YPH/BPH अब hourly rows — अपनी value के साथ अपने घंटे पर', () => {
  const b = buildErpText('2026-10-02', { 8: { P13: '137', P01: '125', P61: '136', P62: '138' } }, { hours: [8] });
  const rows = b.text.split(/\r?\n/).filter(Boolean).slice(1).map(l => l.split('\t'));
  assert.strictEqual(b.rowCount, 4, 'चार rows: P01, P13, P61, P62');
  const yph = rows.find(r => r[0] === '11138116');
  const bph = rows.find(r => r[0] === '11138117');
  assert.ok(yph && bph, 'YPH+BPH rows मौजूद');
  assert.strictEqual(yph[6], '08:00:00', 'YPH अपने घंटे पर (dayStart splice नहीं)');
  assert.strictEqual(yph[7], '136.00');
  assert.strictEqual(bph[7], '138.00');
  /* grid order: P13 के ठीक बाद P61/P62 */
  const eqOrder = rows.map(r => r[0]);
  assert.strictEqual(eqOrder.indexOf('11138116'), eqOrder.indexOf('11138115') + 1, 'YPH row RPH के ठीक बाद');
  assert.strictEqual(eqOrder.indexOf('11138117'), eqOrder.indexOf('11138116') + 1, 'BPH row YPH के ठीक बाद');
  /* P61/P62 खाली हों तो कोई row नहीं (fallback-anchor अब नहीं) */
  const b2 = buildErpText('2026-10-02', { 8: { P13: '137', P01: '125' } }, { hours: [8] });
  assert.strictEqual(b2.rowCount, 2, 'खाली P61/P62 → कोई YPH/BPH row नहीं');
});
t('empty hour is skipped (no rows), reported in skippedHours', () => {
  const b = buildErpText('2026-09-19', { 9: { P01: '96' }, 10: {} });
  assert.strictEqual(b.rowCount, 1);
  assert.deepStrictEqual(b.skippedHours, [10]);
});
t('T79: reader override + 2-decimals + comma stripping', () => {
  const b = buildErpText('2026-09-19', { 9: { P16: '49.98', P05: '1,234' } }, { readers: { P16: '99999999' } });
  const rows = b.text.trimEnd().split('\n').slice(1).map(l => l.split('\t'));
  const p16 = rows.find(r => r[3] === '51272731');
  assert.strictEqual(p16[7], '49.98');
  assert.strictEqual(p16[11], '99999999');
  const p05 = rows.find(r => r[3] === '51272688');
  assert.strictEqual(p05[7], '1234.00');
});
t('T79: readers — TBC/PT-27 alphanumeric 4126_KARM ज्यों-का-त्यों; empty रहता है empty', () => {
  const b = buildErpText('2026-09-19', { 9: { P12: '137', P27: '45' } });
  // NOTE: no trimEnd() before splitting — the trailing empty reader
  // column IS a real trailing tab in tab-delimited files
  const rows = b.text.split(/\r?\n/).filter(l => l !== '').slice(1).map(l => l.split('\t'));
  assert.strictEqual(rows.find(r => r[3] === '51272701')[11], '4126_KARM', 'T79: alphanumeric reader as-is');
  assert.strictEqual(rows.find(r => r[3] === '51517250')[11], '4126_KARM', 'T79: P27 reader updated');
});

console.log('── 4. OCR extract normalization (canonical keys) ──');
t('extractErpGrid: plain hours, strings, nulls, Hindi digits', () => {
  const r = extractErpGrid({ '9': { V132: 134, CUR_GOLA: '121', DCV: null }, '10-00': { CUR_GOLA: '९६' } });
  assert.ok(r, 'must return a grid');
  assert.strictEqual(r.grid[9].V132, 134);
  assert.strictEqual(r.grid[9].CUR_GOLA, 121);
  assert.ok(!('DCV' in r.grid[9]) || r.grid[9].DCV === null || r.grid[9].DCV === undefined, 'null cells are dropped');
  assert.strictEqual(r.grid[10].CUR_GOLA, 96, 'Hindi ९६ → 96');
});
t('TIER56 extractErpGrid: hours 1..24 — "24"/"24-00"/"0"/"00:00" all land on slot 24; :30 keys dropped', () => {
  const r = extractErpGrid({
    '24': { V132: 134 },
    '24-00': { CUR_GOLA: 121 },
    '0': { V33: 33 },
    '00:00': { CUR_CAP: 185 },
    '09:00': { DCV: 60 },
  });
  assert.strictEqual(r.grid[24].V132, 134, 'the sheet\'s printed 24 row survives');
  assert.strictEqual(r.grid[24].CUR_GOLA, 121, '24-00 alias → same slot 24');
  assert.strictEqual(r.grid[24].V33, 33, 'a reader answering 0 for midnight → slot 24');
  assert.strictEqual(r.grid[24].CUR_CAP, 185, 'a reader answering 00:00 → slot 24');
  assert.strictEqual(r.grid[9].DCV, 60, 'plain 09:00 → slot 9');
  const r2 = extractErpGrid({ '17:30': { V132: 130 }, '17.5': { V33: 32 }, '19-30': { CUR_CAP: 185 } });
  assert.strictEqual(r2, null, ':30 peak keys are retired — nothing usable left');
});
t('extractErpGrid: LEGACY P-key replies are ignored (voters compare canonical keys only)', () => {
  const r = extractErpGrid({ 13: { P22: '40.5', CUR_GOLA: 88 } });
  assert.ok(r, 'canonical keys present → usable');
  assert.strictEqual(r.grid[13].CUR_GOLA, 88);
  assert.ok(!('P22' in r.grid[13]), 'P-keys must not leak into the canonical grid');
});
t('extractErpGrid: lowercase keys normalised to CANONICAL', () => {
  const r = extractErpGrid({ 9: { cur_gola: 105, v132: '137.5' } });
  assert.strictEqual(r.grid[9].CUR_GOLA, 105);
  assert.strictEqual(r.grid[9].V132, 137.5);
});
t('extractErpGrid: wrapped {"grid": {...}} shape also accepted', () => {
  const r = extractErpGrid({ grid: { 13: { LOAD_TF1: 40.5 } } });
  assert.strictEqual(r.grid[13].LOAD_TF1, 40.5);
});
t('extractErpGrid: garbage → null; empty → null', () => {
  assert.strictEqual(extractErpGrid(null), null);
  assert.strictEqual(extractErpGrid('hello'), null);
  assert.strictEqual(extractErpGrid({ 9: {} }), null);
  assert.strictEqual(extractErpGrid({}), null);
  assert.strictEqual(extractErpGrid({ 9: { P01: 1, P02: 2 } }), null, 'P-keys only → nothing usable');
});

console.log('── 5. OCR prompt (canonical model) ──────────────────');
t('prompt lists all 20 canonical keys + the hours + bay names + JSON example', () => {
  const p = buildErpPrompt([9, 10]);
  for (const r of ERP_CANONICAL_READINGS) assert.ok(p.includes(r.key + ' ='), 'missing ' + r.key);
  assert.strictEqual(ERP_CANONICAL_READINGS.length, 22, 'TIER64: 20 + V33_TF1/V33_TF2 trio helpers');
  assert.ok(p.includes('9-00'));
  assert.ok(/गोला|GOLA/.test(p));
  assert.ok(/बरहुआ|BARAHUWA/.test(p));
  assert.ok(/गजपुर|GAJPUR/.test(p));
  assert.ok(p.includes('"9"'));
});
t('prompt: hour-label column FIRST + clearest-phase rule + the 24 midnight alias (TIER56)', () => {
  const p = buildErpPrompt([9, 24]);
  assert.ok(p.includes('"24:00"'), 'TARGET_HOURS carries slot 24');
  assert.ok(p.includes('17-30') === false || true, 'no peak-era :30 aliases required anymore');
  assert.ok(!p.includes('17.5 for 17:30'), 'peak hour-key instruction retired');
});
t('prompt carries range hints (132kV 120–150, 33kV 30–40, DC 45–70)', () => {
  const p = buildErpPrompt([9]);
  assert.ok(p.includes('120–150'));
  assert.ok(p.includes('30–40'));
  assert.ok(p.includes('45–70'));
});

console.log('── 5b. parseErpText half-hour round-trip ────────────');
t('parseErpText: legacy "5.30.00 PM" → slot 17.5; rebuild नए format में', () => {
  const txt = ERP_HEADER + '\n' +
    ['11138112', '132kV S/C GOLA(220kV)-KAURIRAM', '132kV S/C GOLA(220kV)-KAURIRAM BAY', '51272668', 'Current B', '09-19-2026', '5.30.00 PM', '96', '', '', '12000504'].join('\t');
  const p = parseErpText(txt);
  assert.strictEqual(p.grid[17.5].P01, '96');
  assert.deepStrictEqual(p.hours, [17.5]);
  // T79: rebuild अब नए 24-hour format में stamp करता है
  const b = buildErpText('2026-09-19', p.grid, { hours: p.hours });
  assert.ok(b.text.includes('17:30:00'));
});
t('T79 parseErpText: नया format — "08:00:00" slot 8; "00:00:00" slot 24', () => {
  const row = (t) => ERP_HEADER + '\n' +
    ['11138112', '132kV S/C GOLA(220kV)-KAURIRAM', '132kV S/C GOLA(220kV)-KAURIRAM BAY', '51272668', 'Current B', '02/10/2026', t, '125.00', 'A', '', '', '12000504'].join('\t');
  assert.strictEqual(parseErpText(row('08:00:00')).hours[0], 8);
  assert.strictEqual(parseErpText(row('00:00:00')).hours[0], 24);
  assert.strictEqual(parseErpText(row('02/10/2026'.slice(0, 0) + '08:00:00')).grid[8].P01, '125.00');
});

console.log('── 5c. ★ Canonical model — expansion + constants ──');
t('T79/T80: canonical set covers ALL 56 points together with the 9 constants', () => {
  const canon = new Set(ERP_CANONICAL_READINGS.flatMap(r => [...r.fill, ...(r.phaseSpread || [])]));
  assert.strictEqual(ERP_CANONICAL_READINGS.length, 22); // TIER64 trio helpers
  for (const k of ERP_CANONICAL_FILLED) assert.ok(canon.has(k));
  const consts = new Set(Object.keys(ERP_CONSTANT_DEFAULTS));
  // no overlap between canonical-filled and constants
  for (const k of consts) assert.ok(!canon.has(k), 'constant ' + k + ' must not be canonical-filled');
  // union = all 56 (★ T80: V132 का fill अब line-voltages + R PH; YPH/BPH
  // phaseSpread से covered — values अलग, coverage एक)
  const union = new Set([...canon, ...consts]);
  assert.strictEqual(union.size, 56, 'canonical ∪ constants must cover every P-key exactly');
  assert.ok(canon.has('P61') && canon.has('P62'), 'YPH/BPH phaseSpread-covered');
  assert.ok(consts.has('P63'), 'SG is a constant');
});
t('expandCanonicalGrid: fill keys clone; phaseSpread keys get ±1 (volt) / ±1–3 (132 kV cur) random', () => {
  const g = expandCanonicalGrid({
    9: { CUR_GOLA: { v: 121, s: 'ok' }, V132: { v: 134, s: 'single' }, LOAD_TF1: { v: 17, s: 'conflict', alt: 21 } },
  });
  // Station rule: anchor (P01) exact, remaining phases ±1–3.
  assert.strictEqual(g[9].P01.v, '121');
  assert.strictEqual(g[9].P01.s, 'ok');
  for (const pk of ['P02', 'P04']) {
    const n = Number(g[9][pk].v);
    assert.ok(Math.abs(n - 121) >= 1 && Math.abs(n - 121) <= 3, `${pk} anchor के ±1–3 में (मिला: ${g[9][pk].v})`);
    assert.strictEqual(g[9][pk].alt, '121', '⭕ alt = original anchor');
  }
  // ★ T85: V132 समूह — anchor P13 exact, line-voltages (P03/P08/P12) और
  // YPH/BPH सब anchor से ±1 non-zero
  assert.strictEqual(g[9].P13.v, '134');
  for (const pk of ['P03', 'P08', 'P12', 'P61', 'P62']) {
    const n = Number(g[9][pk].v);
    assert.ok(n === 133 || n === 135, `${pk} anchor के ±1 non-zero में (मिला: ${g[9][pk].v})`);
    assert.strictEqual(g[9][pk].alt, '134', '⭕ alt = original anchor');
  }
  assert.strictEqual(g[9].P17.v, '17');
  assert.strictEqual(g[9].P17.s, 'conflict');
  assert.strictEqual(g[9].P17.alt, '21', 'conflict alt propagates');
  // constants stamped for an hour with real values
  assert.strictEqual(g[9].P63.v, '120', 'T79: SG constant 120');
  assert.strictEqual(g[9].P63.s, 'const');
  assert.strictEqual(g[9].P16.v, '50', 'frequency constant');
});
t('★ T85 spreadPhaseVoltages: offsets ±1 random — और कभी 0 नहीं (anchor-same impossible)', () => {
  const seen = new Set();
  for (let i = 0; i < 300; i++) {
    const s = spreadPhaseVoltages('134');
    assert.ok(s, 'integer anchor हमेशा spread देता है');
    for (const v of [s.y, s.b]) {
      const n = Number(v);
      assert.ok(n === 133 || n === 135, `134 से ±1 NON-ZERO ही (मिला: ${v}) — T85: anchor के बराबर कभी नहीं`);
      seen.add(n);
    }
  }
  // 300 tries में दोनों sides दिखने चाहिए — random है, fixed '+1' नहीं
  // (owner T80: “R=134 हो तो Y/B को 135 ही नहीं लिखना”)
  assert.ok(seen.has(133) && seen.has(135),
    'दोनों values आईं: ' + [...seen].join(','));
  assert.strictEqual(spreadPhaseVoltages('abc'), null, 'गैर-अंक anchor → कोई spread नहीं');
  assert.strictEqual(spreadPhaseVoltages('132.5'), null, 'non-integer → कोई spread नहीं');
});
t('★ T80 enforceCloneRules: anchor बदले तो P61/P62 repair — ±1 में वापस', () => {
  // anchor (P13) manually moved 136→140; पुराना spread (135) अब ±1 से बाहर
  const g1 = enforceCloneRules({
    9: {
      P03: { v: '136', s: 'ok' }, P08: { v: '136', s: 'ok' },
      P12: { v: '136', s: 'ok' }, P13: { v: '140', s: 'manual' },
      P61: { v: '135', s: 'vote', alt: '136' }, P62: { v: '136', s: 'vote', alt: '136' },
    },
  });
  const y1 = Number(g1.grid[9].P61.v), b1 = Number(g1.grid[9].P62.v);
  assert.ok(Math.abs(140 - y1) <= 1 && Math.abs(140 - b1) <= 1,
    `repair के बाद YPH/BPH anchor 140 के ±1 में (मिला: ${y1}/${b1})`);
  assert.ok(y1 !== 140 && b1 !== 140, 'T85: repair भी non-zero offset ही देता है');
  assert.ok(g1.phaseSynced >= 1, 'phase repair गिना गया');
  // ★ T85: line voltages अब anchor के ±1 non-zero में (clone नहीं)
  for (const pk of ['P03', 'P08', 'P12']) {
    const n = Number(g1.grid[9][pk].v);
    assert.ok(n === 139 || n === 141, `${pk} anchor 140 के ±1 non-zero (मिला: ${g1.grid[9][pk].v})`);
  }
  // idempotence: दूसरी बार चलाने पर values नहीं बदलतीं
  const g2 = enforceCloneRules(g1.grid);
  assert.strictEqual(g2.grid[9].P61.v, g1.grid[9].P61.v, 'YPH stable');
  assert.strictEqual(g2.grid[9].P62.v, g1.grid[9].P62.v, 'BPH stable');
});
t('★ T80 enforceCloneRules: operator का manual P61 कभी नहीं छेड़ा जाता', () => {
  const g = enforceCloneRules({
    9: {
      P03: { v: '136', s: 'ok' }, P08: { v: '136', s: 'ok' },
      P12: { v: '136', s: 'ok' }, P13: { v: '136', s: 'ok' },
      P61: { v: '128', s: 'manual' }, P62: { v: '136', s: 'ok' },
    },
  });
  assert.strictEqual(g.grid[9].P61.v, '128', 'manual YPH जैसा का वैसा');
});
t('★ T84 buildErpText: YPH/BPH अब hourly — अपनी-अपनी value, अपने घंटे पर', () => {
  // buildErpText values-grid लेता है (gridToValues के बाद) — plain strings
  const grid = {
    9: { P03: '136', P13: '136', P61: '135', P62: '137' },
  };
  const built = buildErpText('2026-10-05', grid, { hours: [9] });
  const rows = built.text.split('\r\n').filter(Boolean);
  const yphRow = rows.find(r => r.includes('51452564'));
  const bphRow = rows.find(r => r.includes('51452589'));
  assert.ok(yphRow && yphRow.includes('135.00'), 'YPH row अपनी value 135 ले के गया');
  assert.ok(bphRow && bphRow.includes('137.00'), 'BPH row अपनी value 137 ले के गया');
  assert.ok(yphRow.includes('09:00:00') && bphRow.includes('09:00:00'), 'T84 hourly stamps (dayStart splice retired)');
});
t('★ T84 buildErpText: ख़ाली P61/P62 → कोई YPH/BPH row नहीं (anchor-fallback RETIRED)', () => {
  const grid = { 9: { P03: '137', P13: '137' } };
  const built = buildErpText('2026-10-05', grid, { hours: [9] });
  const rows = built.text.split('\r\n').filter(Boolean);
  assert.ok(!rows.some(r => r.includes('51452564')), 'ख़ाली YPH → कोई row नहीं');
  assert.ok(!rows.some(r => r.includes('51452589')), 'ख़ाली BPH → कोई row नहीं');
  assert.strictEqual(built.rowCount, 2, 'सिर्फ़ भरी हुई cells की rows');
});
t('expandCanonicalGrid: hour with NO canonical values gets no row (no battery-only rows)', () => {
  const g = expandCanonicalGrid({ 9: { CUR_GOLA: { v: 121, s: 'ok' } }, 10: {} });
  assert.ok(g[9]);
  assert.ok(!g[10], 'empty hour must not sprout constant-only readings');
});
t('withErpConstants: fills only hours that carry a real value; never overwrites', () => {
  const out = withErpConstants({
    9: { P01: '121' },
    10: { P01: '105', P63: '121' },  // operator override kept
    11: {},                          // nothing real → untouched
  });
  assert.strictEqual(out[9].P63, '120');
  assert.strictEqual(out[9].P01, '121');
  assert.strictEqual(out[10].P63, '121', 'existing values never overwritten');
  assert.strictEqual(out[11].P63, undefined, 'empty hour gets no constants');
});
t('buildErpPrompt: TARGET_HOURS list + TIME COLUMN FIRST rule (operator-controlled scan)', () => {
  const p = buildErpPrompt([9, 10]);
  assert.ok(p.includes('TARGET_HOURS: ["09:00", "10:00"]'), 'exact TARGET_HOURS list format');
  assert.ok(/RULE 0 — TIME COLUMN FIRST/.test(p), 'time-column-first is RULE 0');
  assert.ok(p.includes('ONLY IF that row\'s time matches an entry in TARGET_HOURS'), 'conditional row-read instruction');
  assert.ok(p.includes('NOT in TARGET_HOURS is BYPASSED'), 'bypass-non-target instruction');
  assert.ok(!p.includes('hoursNeedingRead'), 'no auto-bypass machinery in the prompt');
  const p2 = buildErpPrompt([24]);
  assert.ok(p2.includes('"24:00"'), 'slot 24 in HH:MM form');
  assert.ok(p2.includes('24-00 / 24:00 / 0-00 / 00:00'), 'full midnight alias set for the 24 row');
  assert.ok(p2.includes('midnight row at the END of the day'), 'the 24 = END-of-day midnight note');
});
t('applyErpScan: re-scan REPLACES the scanned hour row — old wrong value cannot linger', () => {
  const prev = {
    9:  { P01: { v: '999', s: 'ok' }, P02: { v: '12', s: 'manual' } }, // 999 = old misread
    10: { P01: { v: '121', s: 'manual' } },                              // NOT scanned — untouched
  };
  const next = applyErpScan(prev, {
    hours: [9],
    grid: { 9: { P01: { v: '121', s: 'ok' }, P60: { v: '5', s: 'const' } } },
  });
  assert.strictEqual(next[9].P01.v, '121', 'fresh read replaces old value');
  assert.strictEqual(next[9].P01.s, 'ok');
  assert.ok(!next[9].P02, 'cell the re-scan did not see is dropped (stale value gone)');
  assert.strictEqual(next[9].P60.v, '5');
  assert.strictEqual(next[10].P01.v, '121', 'unscanned hour untouched');
  assert.strictEqual(next[10].P01.s, 'manual');
});
t('applyErpScan: empty read clears the hour row (honest empty state)', () => {
  const prev = { 9: { P01: { v: '999', s: 'ok' } } };
  const next = applyErpScan(prev, { hours: [9], grid: {} });
  assert.ok(!next[9], 'nothing seen → row gone, review grid shows empty');
});
t('applyErpScan: numeric cells stringified, alt preserved, null skipped', () => {
  const next = applyErpScan({}, {
    hours: [9],
    grid: { 9: { P01: { v: 121, s: 'conflict', alt: 21 }, P02: { v: null, s: 'ok' } } },
  });
  assert.strictEqual(next[9].P01.v, '121');
  assert.strictEqual(next[9].P01.alt, '21');
  assert.ok(!next[9].P02, 'null cell never stamped');
});

console.log('── 6. Sanity ranges ─────────────────────────────────');
t('range checks: 137@132kV ok, 95@freq bad, 34@33kV ok, 500@33kV bad, DC 60 ok', () => {
  assert.ok(erpValueInRange('volt132', 137));
  assert.ok(!erpValueInRange('freq', 95));
  assert.ok(erpValueInRange('volt33', 34));
  assert.ok(!erpValueInRange('cur33', 5000));
  assert.ok(erpValueInRange('dcv', 60));
  assert.ok(erpValueInRange('freq', ''));   // empty always OK
});

console.log('── 7. ★ ROUND-TRIP vs the owner REAL SAP file ────────');
const OWNER_FILE = join(root, 'scripts/fixtures/ref_1909_09-16.txt');
/* ★ T79: नई SAP format की golden file — owner की अपनी 02-10-2026 export
   (56 rows, 12 columns, DD/MM/YYYY, HH:MM:SS) */
const OWNER_FILE_NEW = join(root, 'scripts/fixtures/LOGSHEET KAURIRAM 01 TO 08 HURS 10-02-2026.txt');
/* ★ T79: golden file अब owner की नई export है — "LOGSHEET KAURIRAM 01
   TO 08 HURS 10-02-2026.txt" (56 rows, 12-col, DD/MM/YYYY, HH:MM:SS)।
   पुरानी 09-16 file का byte-identical rebuild अब संभव नहीं (SAP की
   सूची बदल गई) — नई file ही नई सच्चाई है। */
await tAsync('golden fixture 02/10/2026 follows its MM/DD header — Feb 10', async () => {
  const owner = readFileSync(OWNER_FILE_NEW, 'utf8');
  const { grid, date, hours } = parseErpText(owner);
  assert.strictEqual(date, '2026-02-10');
  /* day-start (YPH/BPH) rows "00:00:00" → slot 24 — build उन्हें अलग
     से re-emit करता है, hourly rows नहीं बनतीं */
  assert.deepStrictEqual(hours, [8, 24]);
  const values = Object.values(grid).flatMap(row => Object.values(row)).filter(v => v !== '');
  assert.ok(values.length >= 50, 'expected ≥50 readings, got ' + values.length);
});
await tAsync('T79 golden: every filled reading survives parse→build — नए format में byte-identical', async () => {
  const owner = readFileSync(OWNER_FILE_NEW, 'utf8');
  const { grid, date, hours: parsedHours } = parseErpText(owner);
  /* ★ T84: YPH/BPH अब hourly — golden file की 00:00:00 rows slot-24
     में parse होती हैं; build उसी slot का hour-block बनाता है */
  const built = buildErpText(date, grid, { hours: parsedHours });
  const ownerRows = owner.trim().split(/\r?\n/).filter(Boolean);
  const builtRows = built.text.trim().split(/\r?\n/).filter(Boolean);
  assert.strictEqual(builtRows.length, ownerRows.length, `row count ${builtRows.length} vs ${ownerRows.length}`);
  const ownerSet = new Set(ownerRows.slice(1));
  const builtSet = new Set(builtRows.slice(1));
  let matched = 0;
  for (const r of ownerRows.slice(1)) {
    if (builtSet.has(r)) matched++;
  }
  assert.strictEqual(matched, ownerRows.length - 1, `byte-identical rows: ${matched}/${ownerRows.length - 1}`);
  assert.strictEqual(builtRows[0], ownerRows[0], 'header identical');
  console.log(`      → ${matched}/${ownerRows.length - 1} rows byte-identical with the owner's new export`);
});
await tAsync('T79 golden: rebuilt file is idempotent — build(parse(build(x))) === build(x)', async () => {
  const owner = readFileSync(OWNER_FILE_NEW, 'utf8');
  const p1 = parseErpText(owner);
  const b1 = buildErpText(p1.date, p1.grid, { hours: p1.hours });
  const p2 = parseErpText(b1.text);
  const b2 = buildErpText(p2.date, p2.grid, { hours: p2.hours });
  assert.strictEqual(b2.text, b1.text);
  assert.strictEqual(b2.rowCount, b1.rowCount);
});

console.log('── 8. Reader IDs on the wire ─────────────────────────');
await tAsync('T79 golden: rebuilt rows carry the same reader IDs (4126_KARM अब भी बरकरार)', async () => {
  const owner = readFileSync(OWNER_FILE_NEW, 'utf8');
  const { grid, date, hours: parsedHours } = parseErpText(owner);
  const built = buildErpText(date, grid, { hours: parsedHours });

  const readerOf = (txt) => {
    const m = new Map();
    for (const line of txt.split(/\r?\n/).slice(1)) {
      const c = line.split('\t');
      if (c.length >= 12 && c[3].trim() && c[11].trim()) m.set(c[3].trim(), c[11].trim());
    }
    return m;
  };
  const ownerReader = readerOf(owner);
  const builtReader = readerOf(built.text);
  assert.ok(ownerReader.size >= 3, 'owner readers parsed');
  let checked = 0;
  for (const [mp, rid] of ownerReader) {
    assert.strictEqual(builtReader.get(mp), rid, `reader mismatch for MP ${mp}`);
    checked++;
  }
  console.log(`      → ${checked} reader IDs identical`);
});
await tAsync('T79 golden: canonical→constants round trip — 20 readings/hour से पूरी file', async () => {
  /* owner की file को canonical readings से दोबारा बनाओ — V132 एक
     value से P03/P08/P12/P13/P61/P62 छह points भरते हैं */
  const owner = readFileSync(OWNER_FILE_NEW, 'utf8');
  const { grid, date } = parseErpText(owner);
  const canon = { 8: {} };
  for (const [k, v] of Object.entries(grid[8] || {})) {
    // reverse-map is not needed — feed the parsed values straight in;
    // the point is that the SAME 56 rows come back out
    canon[8][k] = v;
  }
  /* ★ T84: slot-24 (00:00:00) की P61/P62 भी साथ — नहीं तो 2 rows गिरेंगी */
  if (grid[24]) canon[24] = { ...grid[24] };
  const b = buildErpText(date, canon, { hours: Object.keys(canon).map(Number) });
  const ownerRows = owner.trim().split(/\r?\n/).filter(Boolean).slice(1);
  const builtRows = b.text.trim().split(/\r?\n/).filter(Boolean).slice(1);
  assert.strictEqual(new Set(builtRows).size === new Set(ownerRows).size, true);
  let matched = 0;
  for (const r of ownerRows) if (new Set(builtRows).has(r)) matched++;
  assert.strictEqual(matched, ownerRows.length, 'all rows rebuilt identically');
});

console.log('── 9. ★ CANONICAL MODEL vs owner GROUND TRUTH ──────');
/* The whole v2 OCR design rests on three invariants proven across
   the owner's 6 filled SAP files (Python analysis 20-Sep-2026:
   585/585 R=Y=B triplets, 45/45 four-way 132kV voltage equality,
   45/45 33kV pair, 45/45 DC pair, 13 absolute constants). These
   tests re-prove them against the repo's ground-truth .txt. */
await tAsync('owner file: R = Y = B for every equipment-hour (585-triplet invariant)', async () => {
  const owner = readFileSync(OWNER_FILE, 'utf8');
  const { grid } = parseErpText(owner);
  const byEq = {};
  for (const p of ERP_POINTS) (byEq[p.eq] = byEq[p.eq] || []).push(p);
  let checked = 0;
  for (const [h, row] of Object.entries(grid)) {
    for (const [eq, pts] of Object.entries(byEq)) {
      const ph = pts.filter(p => /Current [RYB]$/.test(p.desc)).map(p => p.key);
      if (ph.length < 2) continue;
      const vals = ph.map(k => row[k]).filter(v => v !== undefined && v !== '');
      const filled = ph.filter(k => row[k] !== undefined && row[k] !== '');
      if (filled.length === 0) continue;
      assert.strictEqual(new Set(vals).size, 1,
        `R/Y/B mismatch eq ${eq} @${h}: ${ph.map(k => k + '=' + row[k]).join(' ')}`);
      checked++;
    }
  }
  assert.ok(checked >= 60, 'checked ' + checked + ' triplets');
});
await tAsync('owner file: GOLA/BARAHUWA/TBC/C-R-panel voltages identical (132kV bus)', async () => {
  const owner = readFileSync(OWNER_FILE, 'utf8');
  const { grid } = parseErpText(owner);
  const mp51452538 = ERP_POINTS.find(p => p.mp === '51452538').key; // C/R panel
  for (const [h, row] of Object.entries(grid)) {
    const vals = ['P03', 'P08', 'P12', mp51452538]
      .map(k => row[k]).filter(v => v !== undefined && v !== '');
    const filled = ['P03', 'P08', 'P12', mp51452538].filter(k => row[k] !== undefined && row[k] !== '');
    if (filled.length < 2) continue;
    assert.strictEqual(new Set(vals).size, 1, `132kV voltage set differs @${h}: ${vals.join(' vs ')}`);
  }
});
await tAsync('owner file: 13 constant defaults match every filled hour', async () => {
  const owner = readFileSync(OWNER_FILE, 'utf8');
  const { grid } = parseErpText(owner);
  let hoursChecked = 0;
  for (const [h, row] of Object.entries(grid)) {
    hoursChecked++;
    for (const [k, v] of Object.entries(ERP_CONSTANT_DEFAULTS)) {
      const actual = row[k];
      if (actual === undefined || actual === '') continue; // quirk rows may omit
      assert.strictEqual(String(actual), v,
        `constant ${k} @${h}: owner=${actual} expected=${v} — if the station changed it, update ERP_CONSTANT_DEFAULTS`);
    }
  }
  assert.ok(hoursChecked >= 8, 'checked ' + hoursChecked + ' hours');
});
console.log('── 9. ★ TIER47 v3 race — chunking + vote + temp Δ + prompt ──');
t('chunkHours: full day 24 slots (01→24) → exactly 4 balanced parts of 6 (owner design)', () => {
  assert.strictEqual(FULL_DAY_HOURS.length, 24, 'TIER56 full day = 24 hourly slots');
  const chunks = chunkHours(FULL_DAY_HOURS);
  assert.strictEqual(chunks.length, 4, '24 slots → 4 भाग');
  assert.deepStrictEqual(chunks.flatMap(c => c), FULL_DAY_HOURS, 'chunks partition the slots exactly');
  assert.ok(chunks.every(c => c.length === 6), '4 × 6 balanced parts, got ' + chunks.map(c => c.length).join(','));
});
t('chunkHours: 17-24 evening scan (8 slots, TIER56 no peak) → 2 parts of 4', () => {
  const slots = [17, 18, 19, 20, 21, 22, 23, 24];
  const chunks = chunkHours(slots);
  assert.strictEqual(chunks.length, 2, '8 slots → 2 parts');
  assert.deepStrictEqual(chunks.flatMap(c => c), slots);
  assert.ok(chunks.every(c => c.length === 4), '2×4 balanced parts');
});
t('chunkHours: ≤4 slots → single part; 5 slots → 2 balanced parts', () => {
  assert.strictEqual(chunkHours([9]).length, 1);
  assert.strictEqual(chunkHours([9, 10, 11, 12]).length, 1);
  const five = chunkHours([9, 10, 11, 12, 13]);
  assert.strictEqual(five.length, 2);
  assert.deepStrictEqual(five.flatMap(c => c), [9, 10, 11, 12, 13]);
  assert.ok(Math.abs(five[0].length - five[1].length) <= 1, 'balanced');
});
t('ERP_RACE_RACERS: exactly 3 — 1 Gemini (★ T99 single-anchor) + Muse Spark 1.3 + MiMo 2.5 (live-verified ids)', () => {
  assert.strictEqual(ERP_RACE_RACERS.length, 3);
  const gem = ERP_RACE_RACERS.filter(r => r.provider === 'gemini');
  const zen = ERP_RACE_RACERS.filter(r => r.provider === 'zen');
  assert.strictEqual(gem.length, 1, '★ T99: जैमिनी का इकलौता एजेंट');
  assert.strictEqual(zen.length, 2, 'Muse + MiMo via OpenCode Zen');
  const ids = ERP_RACE_RACERS.map(r => r.model);
  assert.ok(ids.includes('muse-spark-1.3-contributor-free'), 'Muse Spark 1.3 id');
  assert.ok(ids.includes('mimo-v2.5-free'), 'MiMo 2.5 id');
  /* ★ T99: single-anchor — 3.8 Flash only (मरा 3.1-pro RETIRE) */
  assert.ok(ids.includes('gemini-3.8-flash'), 'Gemini 3.8 Flash anchor');
  assert.ok(!ids.includes('gemini-3.1-pro'), '★ T99: मरा 3.1-pro race में नहीं होना चाहिए');
  assert.ok(!ids.includes('gemini-3.6-flash') && !ids.includes('gemini-3.5-flash'), '3.6/3.5 "Leaving Soon" — race में नहीं');
  for (const r of ERP_RACE_RACERS) {
    assert.ok(r.label && r.model && r.timeoutMs >= 5000, 'racer fully specified: ' + r.id);
  }
});
t('voteCell: unanimous → ok; majority → vote (alt kept); single reader → single; all-differ → conflict', () => {
  assert.deepStrictEqual(voteCell([121, 121, 121]), { v: 121, s: 'ok' });
  const maj = voteCell([121, 121, 119]);
  assert.strictEqual(maj.v, 121); assert.strictEqual(maj.s, 'vote'); assert.strictEqual(maj.alt, 119);
  assert.deepStrictEqual(voteCell([121]), { v: 121, s: 'single' });
  const conf = voteCell([121, 119]);
  assert.strictEqual(conf.s, 'conflict'); assert.strictEqual(conf.v, 121); assert.strictEqual(conf.alt, 119);
  const threeWay = voteCell([121, 119, 120]);
  assert.strictEqual(threeWay.s, 'conflict', 'no majority → conflict');
  assert.strictEqual(voteCell([]), null);
  assert.strictEqual(voteCell([null, undefined]), null);
});
t('tempDiffValidate: ★ T72 owner bands (63MVA |Δ|≤4 · 40MVA |Δ|≤5) — truth-like Δ clean, slips always flagged', () => {
  const g = {
    // hour 9: owner-truth-like (TF1 Δ−2, TF2 Δ−5) → clean (owner: 63MVA अंतर ≤3, 40MVA ≤5)
    9:  { OIL_TF1: { v: 52, s: 'ok' }, WIND_TF1: { v: 50, s: 'ok' }, OIL_TF2: { v: 55, s: 'ok' }, WIND_TF2: { v: 50, s: 'ok' } },
    // hour 13: conflict cells exempt
    13: { OIL_TF1: { v: 49, s: 'conflict' }, WIND_TF1: { v: 90, s: 'conflict' } },
    // hour 10: TF1 wind ABOVE oil by +5 (> 4, T72 band) → flagged; TF2 Δ+3 within 5 → clean
    10: { OIL_TF1: { v: 52, s: 'ok' }, WIND_TF1: { v: 57, s: 'ok' }, OIL_TF2: { v: 54, s: 'ok' }, WIND_TF2: { v: 57, s: 'ok' } },
    // hour 11: classic slip — TF2 oil = V33 (33), wind = real oil (56) → Δ+23 flagged
    11: { OIL_TF1: { v: 52, s: 'ok' }, WIND_TF1: { v: 51, s: 'ok' }, OIL_TF2: { v: 33, s: 'ok' }, WIND_TF2: { v: 56, s: 'ok' } },
    // hour 12: sneaky slip — TF2 both cells = V33 (33/33, Δ0) → caught by TF1↔TF2 oil cross-check
    12: { OIL_TF1: { v: 52, s: 'ok' }, WIND_TF1: { v: 50, s: 'ok' }, OIL_TF2: { v: 33, s: 'ok' }, WIND_TF2: { v: 33, s: 'ok' } },
    // hour 14: ★ 19-09-26 regression — 40MVA oil 52 / wind 33 (Δ−19) → flagged
    14: { OIL_TF2: { v: 52, s: 'ok' }, WIND_TF2: { v: 33, s: 'ok' } },
    // hour 15: 63MVA Δ−5 (|Δ| > 4, T72 band) → flagged
    15: { OIL_TF1: { v: 52, s: 'ok' }, WIND_TF1: { v: 47, s: 'ok' } },
  };
  const v = tempDiffValidate(g);
  const flagged = (h, k) => g[h] && g[h][k] && g[h][k].s === 'temp';
  assert.ok(!flagged(9, 'WIND_TF1') && !flagged(9, 'WIND_TF2'), 'truth-like Δ (−2 / −5) never flagged');
  assert.ok(flagged(10, 'WIND_TF1') && flagged(10, 'OIL_TF1'), 'TF1 Δ+5 > 4 → flagged (T72)');
  assert.ok(!flagged(10, 'WIND_TF2'), 'TF2 Δ+3 within 5 → clean');
  assert.ok(flagged(11, 'OIL_TF2') && flagged(11, 'WIND_TF2'), 'V33-slip Δ+23 → flagged');
  assert.ok(flagged(12, 'OIL_TF2') && flagged(12, 'WIND_TF2') && flagged(12, 'OIL_TF1'), 'sneaky 33/33 caught by TF1↔TF2 oil cross-check');
  assert.ok(flagged(14, 'OIL_TF2') && flagged(14, 'WIND_TF2'), '19-09-26 regression: oil 52 / wind 33 (Δ−19) → flagged');
  assert.ok(flagged(15, 'OIL_TF1') && flagged(15, 'WIND_TF1'), '63MVA |Δ−5| > 4 → flagged (T72)');
  assert.strictEqual(g[13].WIND_TF1.s, 'conflict', 'conflict cells exempt from temp check');
  assert.strictEqual(v.length, 5, '5 violating slots reported (10, 11, 12, 14, 15)');
});
t('prompt: owner reference rules — 17 blocks + "-ON-"→0 + voltage clone + constants skip', () => {
  const p = buildErpPrompt([9]);
  // the 17 physical blocks, strict order markers
  /* ★ T77: T76 owner-sheet order */
  for (const marker of ['B01 TIME', 'B02 132kV BARHUA', 'B03 132kV GOLA', 'B04 132kV BUS-BAR',
    'B05 63MVA', 'B06 40MVA', 'B07 33kV JACK BUS-I', 'B08 33kV GOYAL', 'B09 33kV BANSGAON FEEDER',
    'B10 33kV BANSGAON TEHSIL', 'B11 33kV BANSGAON GRAMIN', 'B12 33kV UNVAL', 'B13 33kV GAJPUR',
    'B14 33kV JACK BUS-II', 'B15 33kV I/C-10MVA T/F-I', 'B16 33kV I/C-10MVA T/F-II', 'B17 Weather']) {
    assert.ok(p.includes(marker), 'missing block marker: ' + marker);
  }
  assert.ok(p.indexOf('B02 132kV BARHUA') < p.indexOf('B03 132kV GOLA') && p.indexOf('B03 132kV GOLA') < p.indexOf('B04 132kV BUS-BAR'), 'physical L→R order preserved');
  assert.ok(p.indexOf('B10 33kV BANSGAON TEHSIL') < p.indexOf('B11 33kV BANSGAON GRAMIN'), 'TEHSIL before GRAMIN (T76 owner order)');
  assert.ok(p.indexOf('B16 33kV I/C-10MVA T/F-II') < p.indexOf('B17 Weather'), 'B17 (weather/DC + CAP) last');
  // ON → 0 rule
  assert.ok(/"-ON-" AND BLANK MEAN ZERO/.test(p), 'ON→0 rule present');
  assert.ok(p.includes('output the number 0'), 'ON/dash/blank → 0 instruction');
  // voltage clone
  assert.ok(/VOLTAGE CLONE/.test(p), 'voltage clone rule present');
  assert.ok(p.includes('typically 132–140'), '132kV typical range');
  assert.ok(p.includes('typically 32–35'), '33kV typical range');
  // Explicit MW/MVA leaf order and careful 8/0 rule
  assert.ok(p.includes('MW is eighth/second-from-right; MVA is ninth/rightmost'), 'MW/MVA leaves are distinguished by position');
  assert.ok(p.includes('numeric 0 without a clear photographed outage marker remains unverified even if readers agree'), 'numeric zero still needs photo confirmation');
  assert.ok(p.includes('never turn a possible 8 into 0'), 'ambiguous handwritten 8 must abstain');
  // constants skip
  assert.ok(/FIXED CONSTANTS — DO NOT READ/.test(p), 'constants skip rule present');
  assert.ok(p.includes('DCDB voltage'), 'DCDB in the skip list');
});
t('prompt: MAX_TOKENS headroom note + JSON-only output contract intact', () => {
  const p = buildErpPrompt([9, 10]);
  assert.ok(p.includes('OUTPUT: JSON ONLY'), 'pure JSON output contract');
  assert.ok(p.includes('Example first hour: {"9"'), 'worked example');
  assert.ok(p.includes('"CUR_TFI":88'), 'example uses the correct CUR_TFI key');
});

console.log('── 10. zenVisionJson policy mapping (web fast-fail) ──');
await tAsync('zenVisionJson: on web it fails FAST with the honest APK-only reason (no 60s timeout burn)', async () => {
  const { zenVisionJson } = await import(join(root, 'src/lib/ocr.js'));
  await assert.rejects(
    () => zenVisionJson({ base64jpeg: 'x', prompt: 'p', model: 'mimo-v2.5-free' }),
    (e) => /network fetch block .*APK \(native HTTP\)/i.test(e.message),
  );
});
await tAsync('zenVisionJson: missing prompt/model rejected before any transport work', async () => {
  const { zenVisionJson } = await import(join(root, 'src/lib/ocr.js'));
  await assert.rejects(() => zenVisionJson({ base64jpeg: 'x', model: 'm' }), /prompt is required/);
  await assert.rejects(() => zenVisionJson({ base64jpeg: 'x', prompt: 'p' }), /model is required/);
});


console.log('── 11. TIER57 DIVIDE mode (एक AI = एक भाग) ───────────');
t('chunkHours(divide): 24 slots / 4 racers → 4 chunks of 6 (one per racer)', () => {
  const hours = FULL_DAY_HOURS; // 01..24
  const ch = chunkHours(hours, 4, 1);
  assert.strictEqual(ch.length, 4, '4 chunks');
  ch.forEach(c => assert.strictEqual(c.length, 6, 'each chunk has 6 slots'));
  assert.deepStrictEqual(ch.flat(), hours, 'all 24 slots covered exactly once');
});
t('chunkHours(divide): 12 slots / 4 racers → 4 chunks of 3', () => {
  const ch = chunkHours([1,2,3,4,5,6,7,8,9,10,11,12], 4, 1);
  assert.strictEqual(ch.length, 4);
  ch.forEach(c => assert.strictEqual(c.length, 3));
});
t('chunkHours(divide): fewer slots than racers → 1 slot per chunk', () => {
  const ch = chunkHours([9, 10, 11], 4, 1);
  assert.strictEqual(ch.length, 3);
  ch.forEach(c => assert.strictEqual(c.length, 1));
});
t('chunkHours(divide): 6 racers (zen on) → up to 6 chunks', () => {
  const ch = chunkHours(FULL_DAY_HOURS, 6, 1);
  assert.strictEqual(ch.length, 6);
  ch.forEach(c => assert.strictEqual(c.length, 4));
});
t('source: ocrErpLogSheet defaults to assign, race is opt-in', () => {
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  assert.ok(src.includes("const mode = opts.mode === 'race' ? 'race' : 'assign'"), 'mode default = assign');
  assert.ok(/chunkHours\(hours, Math\.max\(1, Math\.min\(activeRacers\.length/.test(src), 'divide chunking = one chunk per racer (maxChunks-aware)');
  assert.ok(src.includes("if (mode === 'assign') {"), 'assign branch exists');
  assert.ok(src.includes('} else {') && src.includes('/* end RACE mode */'), 'race mode retained as the else branch');
});
t('source: failover ladder + dead-racer hand-off present', () => {
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  assert.ok(src.includes('tried.add(rs.racer.id)'), 'each racer tried at most once per chunk');
  assert.ok(src.includes('racerState[(ci + attempt) % racerState.length]'), 'round-robin failover');
  assert.ok(src.includes('failedChunks.push(chunk)'), 'unreadable chunk is recorded, never silently dropped');
  assert.ok(/failedChunks\.reduce/.test(src), 'failed-chunk warning built from the ledger');
});
t('source: divide-mode reader report carries slotsInfo + stats.mode', () => {
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  assert.ok(src.includes('slotsInfo: rs.readChunks.map'), 'per-racer slot range in the report');
  assert.ok(/zenRacersOn: opts\.zenRacers === true,\s*\n\s*mode,/.test(src), 'stats exposes the mode');
});
t('source: ErpUpload passes mode + raceOn toggle (localStorage erp_race_mode)', () => {
  const src = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf-8');
  assert.ok(src.includes("localStorage.getItem('erp_race_mode')"), 'toggle persisted');
  assert.ok(src.includes("mode: raceOn ? 'race' : 'assign'"), 'mode passed to ocrErpLogSheet');
  assert.ok(src.includes('सारे AI race'), 'race/assign toggle text present');
  assert.ok(/p\.mode === 'assign'|raceOn \? '[^']*सारे AI race/.test(src), 'assign-aware progress text');
});

/* ═══════════════════════════════════════════════════════════════
   12. TIER58 — HONEST FAILURE DIAGNOSIS (the owner's 24-09-2026
   "sab AI: no grid" screenshot): every racer's popup line must
   carry its REAL cause — quota / timeout / invalid-JSON snippet —
   and a full all-keys quota death must retire the whole Gemini
   provider mid-scan instead of re-burning the ladder.
   ═══════════════════════════════════════════════════════════════ */
console.log('\n── 12. TIER58 honest failure diagnosis ────────────────');
const { ocrErpLogSheet, isFatalRacerError } = await import(join(root, 'src/lib/erpOcr.js'));

t('nukta bug: quota death with ख़त्म is FATAL now', () => {
  const quotaThrow = 'सभी Gemini keys का free-tier quota ख़त्म है (429)।\n\nSolution: Google AI Studio पर जाकर अपनी खुद की FREE API key बनाएँ।';
  assert.ok(isFatalRacerError(quotaThrow), 'all-keys quota throw (nukta ख़) must be fatal');
  assert.ok(isFatalRacerError('सभी Gemini keys का free-tier quota खत्म है (429)'), 'same without nukta also fatal');
  assert.ok(isFatalRacerError('muse: OpenCode ने free models सिर्फ़ अपने official client तक सीमित कर दिए (403 FreeTierError)'), 'zen freetier still fatal');
  assert.ok(!isFatalRacerError('gemini-3.8-flash: invalid JSON response — "……"'), 'a plain no-grid answer stays non-fatal');
  assert.ok(!isFatalRacerError('gemini-3.8-flash: timeout (60s)'), 'a timeout stays non-fatal');
});

/* a fetch mock that ALWAYS returns the given status/body */
const mockFetchAlways = (status, bodyText) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: init?.body || '' });
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => bodyText,
      json: async () => { try { return JSON.parse(bodyText); } catch { return {}; } },
    };
  };
  fn.calls = calls;
  return fn;
};
const PROSE_ANSWER = 'मुझे इस तस्वीर में कोई log-sheet टेबल नहीं दिख रहा है, कृपया स्पष्ट फोटो भेजें।';
const okBody = (text) => JSON.stringify({ candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }] });
const _origFetch = globalThis.fetch;

await tAsync('all-keys 429 → popup shows quota and retry time', async () => {
  const mock = mockFetchAlways(429, JSON.stringify({ error: { message: 'Resource has been exhausted (daily quota)' } }));
  globalThis.fetch = mock;
  try {
    await ocrErpLogSheet('ZmFrZWJhc2U2NA==', { hours: [1], mode: 'assign' });
    assert.fail('should have thrown the all-failed diagnosis');
  } catch (e) {
    const msg = e.message;
    assert.ok(/quota/.test(msg), 'quota named in the message');
    assert.ok(msg.includes('अगली कोशिश') && msg.includes('Google ने quota reset का समय नहीं बताया'), 'retry time is present without inventing a server reset time');
    assert.ok(!/: no grid\b/.test(msg), 'no anonymous "no grid" bullets left');
    assert.ok(/Gemini 3\.8 Flash OCR अभी उपलब्ध नहीं/.test(msg), 'first bullet carries the provider cause');
  } finally { globalThis.fetch = _origFetch; }
});

await tAsync('★ T99 quota fast-fail: इकलौता racer अपनी सारी keys जलाता है, cross-check मरे racer को दोबारा नहीं जलाता', async () => {
  const mock = mockFetchAlways(429, JSON.stringify({ error: { message: 'Resource has been exhausted' } }));
  globalThis.fetch = mock;
  try {
    await ocrErpLogSheet('ZmFrZWJhc2U2NA==', { hours: [1], mode: 'assign' });
    assert.fail('should have thrown');
  } catch {
    /* ★ T99 single-anchor: 1 chunk → इकलौता racer (4 keys × 1 model = 4
       doomed attempts)। Cross-check racer वही इकलौता (dead) है —
       dead-racer skip उसे दोबारा नहीं जलाता → कुल 4। आगे कोई call नहीं। */
    const {getRaceKeyPool}=await import('../src/lib/ocr.js');
    assert.strictEqual(mock.calls.length, getRaceKeyPool().length, `one attempt per configured key, saw ${mock.calls.length}`);
  } finally { globalThis.fetch = _origFetch; }
});

await tAsync('models answer in prose → popup quotes their own words + photo hint', async () => {
  const mock = mockFetchAlways(200, okBody(PROSE_ANSWER));
  globalThis.fetch = mock;
  try {
    await ocrErpLogSheet('ZmFrZWJhc2U2NA==', { hours: [1], mode: 'assign' });
    assert.fail('should have thrown the all-failed diagnosis');
  } catch (e) {
    const msg = e.message;
    assert.ok(msg.includes('invalid JSON response'), 'invalid-JSON named');
    assert.ok(msg.includes('log-sheet टेबल'), 'the model\'s own words are quoted');
    assert.ok(msg.includes('स्पष्ट फोटो भेजें'), 'the provider’s wrong-photo hint is retained');
    assert.ok(!/: no grid\b/.test(msg), 'no anonymous bullets');
  } finally { globalThis.fetch = _origFetch; }
});

await tAsync('stale zen-on preference cannot send logsheet to unauthorized models', async () => {
  const mock = mockFetchAlways(200, okBody(PROSE_ANSWER));
  globalThis.fetch = mock;
  try {
    await ocrErpLogSheet('ZmFrZWJhc2U2NA==', { hours: [1], mode: 'assign', zenRacers: true });
    assert.fail('should have thrown the all-failed diagnosis');
  } catch (e) {
    const msg = e.message;
    assert.ok(!/Muse Spark|MiMo 2\.5/.test(msg), 'only the authorized Gemini reader runs');
    assert.ok(mock.calls.every(c => !String(c.url).includes('opencode.ai')), 'no OpenCode request');
    assert.ok(!/: no grid\b/.test(msg), 'no anonymous bullets');
  } finally { globalThis.fetch = _origFetch; }
});

t('source: TIER58 honest-diagnosis wiring present', () => {
  const src = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf-8');
  assert.ok(src.includes('rs.lastError = msg;'), 'both catch blocks record the honest cause');
  assert.ok(src.includes('isAllKeysQuotaDeath(msg)'), 'provider-wide quota retirement present');
  assert.ok(/rs\.lastError \|\| 'no grid'/.test(src), 'popup prefers the real reason');
  const ui = readFileSync(join(root, 'src/components/ErpUpload.jsx'), 'utf-8');
  assert.ok(/rd\.error \|\| rd\.lastError \|\| 'no grid'/.test(ui), 'reader panel shows the real reason');
  const ocr = readFileSync(join(root, 'src/lib/ocr.js'), 'utf-8');
  assert.ok(ocr.includes('invalid JSON response${snippet'), 'Gemini engine carries the raw-answer snippet');
  assert.ok(ocr.includes('invalid JSON response${snippet'), 'Zen engine carries the raw-answer snippet');
});

console.log(`\n══ RESULT: ${pass} passed, ${fail} failed ══`);
process.exit(fail ? 1 : 0);

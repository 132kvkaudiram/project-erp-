// Audit-3 fix verification — run from the extracted project root.
// ★ BUG-6 FIX (05-Sep-2026 full-audit round): this suite now imports
// src modules that use localforage — a bare `node scripts/...` run
// crashes on the missing browser global. BOTH loaders are required
// (the localforage mock + the extensionless import resolver), same as
// the audit5 / TIER33 suites:
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_audit3_fixes.mjs
// Pure-function tests for H1, M2, M3, L2 + shape checks. No browser needed.

import assert from 'node:assert';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

/* ── H1 + M2: calc.js ─────────────────────────────────────── */
console.log('\n── H1: computeMonthBySummation returns lines + station ──');
const calc = await import('../src/lib/calc.js');

const feeders = [
  {
    id: 'f_imp', name: 'Imp Feeder', nameEn: 'Imp Feeder', section: '132 KV Feeders',
    lines: [{ dir: 'import', mf: 10, bucket: 'BUS132_IN' }],
  },
  {
    id: 'f_exp', name: 'Exp Feeder', nameEn: 'Exp Feeder', section: '33 KV Feeders',
    lines: [{ dir: 'export', mf: 2, bucket: 'BUS33_OUT' }],
  },
  {
    id: 'f_ref', name: 'Check Meter', nameEn: 'Check', section: '132 KV Feeders',
    lines: [{ dir: 'reference', mf: 1 }],
  },
];

// Two days: day1 imp diff 5×10=50, exp diff 7×2=14; day2 same → totals 100 / 28
const mkDay = (date, off) => ({
  date,
  rows: {
    'f_imp::import': { prev: String(1000 + off), curr: String(1005 + off), mf: 10 },
    'f_exp::export': { prev: String(2000 + off), curr: String(2007 + off), mf: 2 },
    'f_ref::reference': { prev: '500', curr: '501' },
  },
});
const days = [mkDay('01-08-2026', 0), mkDay('02-08-2026', 100)];
const sum = calc.computeMonthBySummation(days, feeders);

check('summation.lines is an array', Array.isArray(sum.lines));
check('summation.lines has 3 rows (config order)', sum.lines.length === 3);
check('summation lines[0].unitsReceived === 100', sum.lines[0].unitsReceived === 100);
check('summation lines[1].unitsSent === 28', sum.lines[1].unitsSent === 28);
check('summation reference row has units null', sum.lines[2].isReference && sum.lines[2].units === null);
check('summation.station.importUnits === 100', sum.station?.importUnits === 100);
check('summation.station.exportUnits === 28', sum.station?.exportUnits === 28);
check('summation lines carry section for table grouping', sum.lines[0].section === '132 KV Feeders');
check('summation losses computed', typeof sum.losses?.station === 'number');
check('summation transformerSubtotal present', 'transformerSubtotal' in sum);
// Empty month: lines exist (blank values), station = 0 — table still renders
const emptySum = calc.computeMonthBySummation([], feeders);
check('empty-month summation still returns lines (table not blank shell)', Array.isArray(emptySum.lines) && emptySum.lines.length === 3);
check('empty-month summation station.importUnits === 0', emptySum.station?.importUnits === 0);

console.log('\n── M2: null MF falls back to config MF ──');
const recNullMf = {
  date: '01-08-2026',
  rows: { 'f_imp::import': { prev: '1000', curr: '1005', mf: null } },
};
const dayNull = calc.computeDay(recNullMf, feeders);
check('computeDay: null cell.mf → config MF (units 50, not 0)', dayNull.lines[0].units === 50);

const openRec = { date: '01-08-2026', rows: { 'f_imp::import': { prev: '990', curr: '1000', mf: null } } };
const closeRec = { date: '01-09-2026', rows: { 'f_imp::import': { prev: '1010', curr: '1020', mf: null } } };
const monthNull = calc.computeMonthRange(openRec, closeRec, feeders);
// Period convention: opening = openRec.CURR (1000), closing = closeRec.PREV (1010)
// → diff 10 × config MF 10 = 100 units.
check('computeMonthRange: null mf on both ends → config MF (units 100)', monthNull.lines[0].units === 100);

// Sanity: override STILL works (stored mf=3 → units 15)
const recOverride = { date: '01-08-2026', rows: { 'f_imp::import': { prev: '1000', curr: '1005', mf: 3 } } };
const dayOverride = calc.computeDay(recOverride, feeders);
check('computeDay: explicit mf override still respected (units 15)', dayOverride.lines[0].units === 15);

/* ── L2: hhmToMins ────────────────────────────────────────── */
console.log('\n── L2: hhmToMins robust parsing ──');
const { hhmToMins } = await import('../src/lib/supplyDb.js');
check('hhmToMins("08:30") === 510', hhmToMins('08:30') === 510);
check('hhmToMins("24:00") === 1440', hhmToMins('24:00') === 1440);
check('hhmToMins("8") === 480 (was 0 before fix)', hhmToMins('8') === 480);
check('hhmToMins("2400") === 1440 (was 0 before fix)', hhmToMins('2400') === 1440);
check('hhmToMins("830") === 510 (HHMM)', hhmToMins('830') === 510);
check('hhmToMins("") === 0', hhmToMins('') === 0);
check('hhmToMins(null) === 0', hhmToMins(null) === 0);
check('hhmToMins("abc") === 0', hhmToMins('abc') === 0);

/* ── M3: propagateToNextDay MF protection ─────────────────── */
console.log('\n── M3: propagateToNextDay no longer clobbers deliberate MF ──');
const db = await import('../src/lib/db.js');

// Stub the localforage instance methods (pure-logic test).
let stored = {};
db.daysStore.getItem = async (k) => stored[k] ?? null;
db.daysStore.setItem = async (k, v) => { stored[k] = v; return v; };

// Scenario: config default mf=10. Today uses mf=10. Tomorrow was already
// saved with a DELIBERATE mf=25 (meter replaced). Propagating today must
// NOT overwrite tomorrow's 25.
stored = {
  '02-08-2026': {
    date: '02-08-2026',
    rows: { 'f_imp::import': { prev: '', curr: '', mf: 25 } },
    remarks: '',
    savedAt: '2026-08-02T10:00:00Z',
  },
};
await db.propagateToNextDay(
  { date: '01-08-2026', rows: { 'f_imp::import': { prev: '1000', curr: '1005', mf: 10 } } },
  feeders
);
check('deliberate tomorrow MF=25 preserved', stored['02-08-2026'].rows['f_imp::import'].mf === 25);
check("tomorrow's prev seeded from today's curr", stored['02-08-2026'].rows['f_imp::import'].prev === '1005');

// Scenario 2: tomorrow has the config default (10) — today's mf change (12)
// SHOULD propagate forward.
stored = {
  '02-08-2026': {
    date: '02-08-2026',
    rows: { 'f_imp::import': { prev: '', curr: '', mf: 10 } },
    remarks: '',
    savedAt: '2026-08-02T10:00:00Z',
  },
};
await db.propagateToNextDay(
  { date: '01-08-2026', rows: { 'f_imp::import': { prev: '1000', curr: '1005', mf: 12 } } },
  feeders
);
check('MF propagates when tomorrow has config default (10 → 12)', stored['02-08-2026'].rows['f_imp::import'].mf === 12);

// Scenario 3: tomorrow doesn't exist — mf propagates into fresh record.
stored = {};
await db.propagateToNextDay(
  { date: '01-08-2026', rows: { 'f_imp::import': { prev: '1000', curr: '1005', mf: 12 } } },
  feeders
);
check('fresh tomorrow gets today MF=12', stored['02-08-2026'].rows['f_imp::import'].mf === 12);

/* ── M5: date-clear behaviour (logic mirror of the JSX guard) ── */
console.log('\n── M5: date-clear guard logic ──');
const convert = (v) => (v ? v.split('-').reverse().join('-') : '');
check('convert("2026-08-15") === "15-08-2026"', convert('2026-08-15') === '15-08-2026');
check('convert("") === "" (no more "undefined-undefined-")', convert('') === '');

/* ── M4: normalizeCapHours logic mirror ───────────────────── */
console.log('\n── M4: normalizeCapHours logic mirror ──');
const normalizeCapHours = (raw) => {
  const s = String(raw ?? '').trim();
  if (!s) return '';
  if (/^\d{1,3}:\d{1,2}$/.test(s)) {
    const [h, m] = s.split(':').map(Number);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  if (/^\d{1,2}$/.test(s)) return `${s.padStart(2, '0')}:00`;
  if (/^\d{3,4}$/.test(s)) {
    const m = s.slice(-2);
    const h = s.slice(0, -2).padStart(2, '0');
    return `${h}:${m}`;
  }
  return null;
};
check('normalize("8") === "08:00"', normalizeCapHours('8') === '08:00');
check('normalize("8:5") === "08:05"', normalizeCapHours('8:5') === '08:05');
check('normalize("2400") === "24:00"', normalizeCapHours('2400') === '24:00');
check('normalize("08:30") === "08:30" (idempotent)', normalizeCapHours('08:30') === '08:30');
check('normalize("250:30") === "250:30" (>24h monthly total kept)', normalizeCapHours('250:30') === '250:30');
check('normalize("abc") === null (invalid flagged)', normalizeCapHours('abc') === null);
check('normalize("") === "" (blank stays blank)', normalizeCapHours('') === '');

/* ── AUDIT-4 (04-Sep-2026): HIGH reversed readings + LOW missing MF ── */
console.log('\n── AUDIT-4 HIGH: reversed readings are unknown, never a silent 0 ──');
check('difference(): normal diff still works (1005−1000 = 5)', calc.difference('1000', '1005') === 5);
check('difference(): curr < prev → null (was silent 0)', calc.difference('1005', '1000') === null);
check('difference(): blank side → null', calc.difference('', '1005') === null);
check('isNegativeDiff(): true when both parse and curr < prev', calc.isNegativeDiff('1005', '1000') === true);
check('isNegativeDiff(): false when curr > prev', calc.isNegativeDiff('1000', '1005') === false);
check('isNegativeDiff(): false when a side is blank', calc.isNegativeDiff('1005', '') === false);

// Day view: one reversed import row + one healthy row. The reversed row
// must be flagged and excluded from its bucket (previously it silently
// contributed 0 and the operator never knew).
const recReversed = {
  date: '04-09-2026',
  rows: {
    'f_imp::import': { prev: '2000', curr: '1995', mf: 10 },   // REVERSED
    'f_exp::export': { prev: '500', curr: '510', mf: 2 },      // healthy
  },
};
const dayReversed = calc.computeDay(recReversed, feeders);
const revLine = dayReversed.lines.find((l) => l.key === 'f_imp::import');
const okLine = dayReversed.lines.find((l) => l.key === 'f_exp::export');
check('computeDay: reversed row flagged negativeDiff', revLine.negativeDiff === true);
check('computeDay: reversed row diff null (renders —)', revLine.diff === null);
check('computeDay: reversed row units null (not 0)', revLine.units === null);
check('computeDay: reversed row excluded from bucket [A]', dayReversed.buckets.bus132In === 0);
check('computeDay: healthy row unaffected (units 20, no flag)', okLine.units === 20 && okLine.negativeDiff === false);
check('computeDay: healthy bucket [D] still counts (20)', dayReversed.buckets.bus33Out === 20);

// Monthly view: closing < opening (meter change / wrong dates) — the
// whole row used to silently go to 0 and corrupt the month's loss %.
const openRecR = { date: '01-08-2026', rows: { 'f_imp::import': { prev: '990', curr: '1000', mf: null } } };
const closeRecR = { date: '01-09-2026', rows: { 'f_imp::import': { prev: '900', curr: '910', mf: null } } };
const monthR = calc.computeMonthRange(openRecR, closeRecR, feeders);
// Period convention: opening = openRec.CURR (1000), closing = closeRec.PREV (900) → reversed
check('computeMonthRange: closing < opening flagged negativeDiff', monthR.lines[0].negativeDiff === true);
check('computeMonthRange: reversed row units null (row not a 0)', monthR.lines[0].units === null);
check('summation lines: negativeDiff false (no readings to compare)',
  sum.lines.every((l) => l.isReference || l.negativeDiff === false));

console.log('\n── AUDIT-4 LOW: totalUnits missing MF → unknown, not 0 ──');
check('totalUnits(): healthy (5 × 10 = 50)', calc.totalUnits('1000', '1005', 10) === 50);
check('totalUnits(): missing MF → null (was diff × 0 = 0)', calc.totalUnits('1000', '1005', null) === null);
check('totalUnits(): empty-string MF → null', calc.totalUnits('1000', '1005', '') === null);
check('totalUnits(): zero MF → null (bad data, never 0 units)', calc.totalUnits('1000', '1005', 0) === null);
check('totalUnits(): reversed readings → null (HIGH fix flows through)', calc.totalUnits('1005', '1000', 10) === null);

/* ── Summary ──────────────────────────────────────────────── */
console.log(`\n${pass}/${pass + fail} checks passed`);
if (fail > 0) process.exit(1);

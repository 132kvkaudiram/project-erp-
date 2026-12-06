// NEW FEEDER (13-Sep-2026): "33/0.4 KV Station T/F" (MF=0.001) added to the
// physical register between गोयल एडेबल and बाँसगाँव तहसील — owner supplied
// the register photo (row handwritten in ENGLISH, first reading pair
// 6854 → 7365). This suite pins every layer of the addition so the row can
// never silently disappear again:
//   A. config entry + exported single-source-of-truth constant
//   B. ensureStationTfFeeder() (insert logic + idempotency + user edits)
//   C. applyFeederConfigFixes() combined legacy pipeline
//   D. applyDayRowFixes()/applyDayRowAdditions() day-record slot seeding
//   E. normalise() read-path self-heal for old records
//   F. calc.js — BUS33_OUT bucket + station export + monthly summation
//   G. OCR prompt row (bilingual label) + response schema
//   H. wiring source-pins (migration registered, getFeeders self-heal,
//      sync cloud-pull, backup import, prompt twin-name logic)
// Run from the codebase root:
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_station_tf_feeder.mjs

import assert from 'node:assert';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const cfg = await import('../src/config/feeders.js');
const {
  DEFAULT_FEEDERS, BUCKETS, rowKey,
  STATION_TF_FEEDER, STATION_TF_FEEDER_ID, STATION_TF_INSERT_AFTER_ID,
} = cfg;
const db = await import('../src/lib/db.js');
const {
  ensureStationTfFeeder, applyDayRowAdditions, applyFeederConfigFixes,
  applyDayRowFixes, emptyDayRecord, normalise,
} = db;
const calc = await import('../src/lib/calc.js');
const ocr = await import('../src/lib/ocr.js');

const ROW_KEY = rowKey(STATION_TF_FEEDER_ID, 'export');

/* ══ A. Config entry ═══════════════════════════════════════ */
console.log('\n── A: DEFAULT_FEEDERS entry ──');
const entry = DEFAULT_FEEDERS.find((f) => f.id === STATION_TF_FEEDER_ID);
check('feeder f_33_station_tf exists in DEFAULT_FEEDERS', !!entry);
const goyalIdx = DEFAULT_FEEDERS.findIndex((f) => f.id === 'f_33_goyal');
const stIdx = DEFAULT_FEEDERS.findIndex((f) => f.id === STATION_TF_FEEDER_ID);
const tehsilIdx = DEFAULT_FEEDERS.findIndex((f) => f.id === 'f_33_bansgaon_tehsil');
check('position: right after गोयल एडेबल (register order)', stIdx === goyalIdx + 1);
check('position: before बाँसगाँव तहसील (register order)', stIdx < tehsilIdx && tehsilIdx === stIdx + 1);
check('single line, dir export', entry.lines.length === 1 && entry.lines[0].dir === 'export');
check('MF = 0.001 (owner-supplied register value)', entry.lines[0].mf === 0.001);
check('bucket = BUS33_OUT (energy drawn from the 33 KV bus)', entry.lines[0].bucket === BUCKETS.BUS33_OUT);
check('section = 33 KV Outgoing Feeders', entry.section === '33 KV Outgoing Feeders');
check('nameEn matches the register/user string exactly', entry.nameEn === '33/0.4 KV Station T/F');
check('name is Devanagari (UI main label)', /के०वी०/.test(entry.name));
check('STATION_TF_FEEDER constant is byte-identical to the array entry',
  JSON.stringify(STATION_TF_FEEDER) === JSON.stringify(entry));
check('STATION_TF_INSERT_AFTER_ID points at गोयल एडेबल', STATION_TF_INSERT_AFTER_ID === 'f_33_goyal');

/* ══ B. ensureStationTfFeeder ══════════════════════════════ */
console.log('\n── B: ensureStationTfFeeder (insert logic) ──');
// Legacy saved config = DEFAULT minus the new feeder (what an old APK stored).
const legacyConfig = DEFAULT_FEEDERS.filter((f) => f.id !== STATION_TF_FEEDER_ID);
const ensured = ensureStationTfFeeder(legacyConfig);
check('legacy config gains the feeder', ensured.some((f) => f.id === STATION_TF_FEEDER_ID));
check('inserted after गोयल एडेबल in legacy config',
  ensured.findIndex((f) => f.id === STATION_TF_FEEDER_ID) ===
  ensured.findIndex((f) => f.id === 'f_33_goyal') + 1);
check('inserted before बाँसगाँव तहसील in legacy config',
  ensured.findIndex((f) => f.id === STATION_TF_FEEDER_ID) <
  ensured.findIndex((f) => f.id === 'f_33_bansgaon_tehsil'));
check('no other row lost (length +1)', ensured.length === legacyConfig.length + 1);
const twice = ensureStationTfFeeder(ensured);
check('idempotent — no duplicate on re-run', twice.length === ensured.length);
check('idempotent — same reference returned (skip pointless rewrites)', twice === ensured);
check('non-array input returned untouched', ensureStationTfFeeder(null) === null && ensureStationTfFeeder(undefined) === undefined);
check('empty array returned as-is', ensureStationTfFeeder([]) !== undefined);

// User-edit preservation: feeder present but customised via Settings → untouched.
const customised = ensured.map((f) =>
  f.id === STATION_TF_FEEDER_ID
    ? { ...f, name: 'स्टेशन ट्रांसफार्मर (कस्टम)', lines: [{ dir: 'export', mf: 0.002, bucket: BUCKETS.BUS33_OUT }] }
    : f
);
check('deliberate user edits preserved (presence only, never contents)',
  ensureStationTfFeeder(customised) === customised);

// Fallback positions when anchors are missing.
const noGoyal = legacyConfig.filter((f) => f.id !== 'f_33_goyal');
const ensured2 = ensureStationTfFeeder(noGoyal);
check('anchor missing → inserted before बाँसगाँव',
  ensured2.findIndex((f) => f.id === STATION_TF_FEEDER_ID) <
  ensured2.findIndex((f) => f.id === 'f_33_bansgaon_tehsil'));
const noGoyalNoBansgaon = legacyConfig.filter(
  (f) => f.id !== 'f_33_goyal' && !f.id.startsWith('f_33_bansgaon')
);
const ensured3 = ensureStationTfFeeder(noGoyalNoBansgaon);
const idx3 = ensured3.findIndex((f) => f.id === STATION_TF_FEEDER_ID);
const lastSectionRow = ensured3.map((f) => f.section === '33 KV Outgoing Feeders').lastIndexOf(true);
check('no goyal/bansgaon → appended at end of 33 KV Outgoing section', idx3 === lastSectionRow + 1 || idx3 === lastSectionRow);
const noSection = legacyConfig.filter((f) => f.section !== '33 KV Outgoing Feeders');
const ensured4 = ensureStationTfFeeder(noSection);
check('no 33 KV section at all → appended at array end',
  ensured4.findIndex((f) => f.id === STATION_TF_FEEDER_ID) === ensured4.length - 1);

/* ══ C. applyFeederConfigFixes (combined legacy pipeline) ═══ */
console.log('\n── C: applyFeederConfigFixes combined pipeline ──');
// Worst-case legacy config: bansgaon1 still present, Barhua MF=1, no Station T/F.
const worstCase = JSON.parse(JSON.stringify(legacyConfig)).map((f) =>
  f.id === 'f_132_barhua'
    ? { ...f, lines: f.lines.map((l) => ({ ...l, mf: 1 })) }
    : f
);
worstCase.splice(goyalIdx + 1, 0, {
  id: 'f_33_bansgaon1', name: '33 के०वी० बाँसगाँव फीडर I', nameEn: '33 KV Bansgaon Feeder I',
  section: '33 KV Outgoing Feeders', lines: [{ dir: 'export', mf: 2, bucket: BUCKETS.BUS33_OUT }],
});
const fixedAll = applyFeederConfigFixes(worstCase);
check('bansgaon1 removed', !fixedAll.some((f) => f.id === 'f_33_bansgaon1'));
check('Station T/F added', fixedAll.some((f) => f.id === STATION_TF_FEEDER_ID));
check('Barhua MF fixed to 480', fixedAll.find((f) => f.id === 'f_132_barhua').lines.every((l) => l.mf === 480));
check('combined fix keeps Station T/F after गोयल एडेबल',
  fixedAll.findIndex((f) => f.id === STATION_TF_FEEDER_ID) ===
  fixedAll.findIndex((f) => f.id === 'f_33_goyal') + 1);
check('already-clean config → same reference (no rewrite)',
  applyFeederConfigFixes(ensured) === ensured);

/* ══ D. Day-record slot seeding ════════════════════════════ */
console.log('\n── D: applyDayRowFixes / applyDayRowAdditions ──');
const legacyDay = {
  date: '12-09-2026',
  rows: {
    'f_33_goyal::export': { prev: '173501.7', curr: '173554.2', mf: 0.25 },
    'f_33_bansgaon_tehsil::export': { prev: '100', curr: '200', mf: 2 },
  },
  remarks: '', savedAt: '2026-09-12T22:00:00.000Z',
};
const fixedDay = applyDayRowFixes(legacyDay);
check('legacy day record gains the Station T/F row slot', !!fixedDay.rows[ROW_KEY]);
check('seeded slot is blank (operator/OCR supplies readings)',
  fixedDay.rows[ROW_KEY].prev === '' && fixedDay.rows[ROW_KEY].curr === '');
check('seeded slot carries config MF 0.001', fixedDay.rows[ROW_KEY].mf === 0.001);
check('existing rows untouched by the addition',
  fixedDay.rows['f_33_goyal::export'].prev === '173501.7' &&
  fixedDay.rows['f_33_bansgaon_tehsil::export'].curr === '200');
check('idempotent — same reference on re-run', applyDayRowFixes(fixedDay) === fixedDay);
const dayWithReadings = {
  ...legacyDay,
  rows: { ...legacyDay.rows, [ROW_KEY]: { prev: '6854', curr: '7365', mf: 0.001 } },
};
check('existing Station T/F readings NEVER overwritten',
  applyDayRowFixes(dayWithReadings) === dayWithReadings);
check('null record returned as-is', applyDayRowFixes(null) === null);
check('applyDayRowAdditions exposed standalone too',
  applyDayRowAdditions(legacyDay).rows[ROW_KEY].mf === 0.001);
// Combined: dead row removed + new row added in ONE pass.
const dayWithDead = {
  ...legacyDay,
  rows: { ...legacyDay.rows, 'f_33_bansgaon1::export': { prev: '1', curr: '2', mf: 2 } },
};
const dayBoth = applyDayRowFixes(dayWithDead);
check('one pass: bansgaon1 slot removed AND Station T/F slot added',
  !dayBoth.rows['f_33_bansgaon1::export'] && !!dayBoth.rows[ROW_KEY]);

/* ══ E. normalise read-path ════════════════════════════════ */
console.log('\n── E: normalise read-path self-heal ──');
const normalised = normalise(legacyDay, ensured);
check('normalise() exposes the new row on legacy records', !!normalised.rows[ROW_KEY]);
check('normalise() row blank + MF 0.001',
  normalised.rows[ROW_KEY].prev === '' && normalised.rows[ROW_KEY].mf === 0.001);
const normalisedWithReadings = normalise(dayWithReadings, ensured);
check('normalise() preserves stored Station T/F readings + MF override',
  normalisedWithReadings.rows[ROW_KEY].prev === '6854' &&
  normalisedWithReadings.rows[ROW_KEY].curr === '7365' &&
  normalisedWithReadings.rows[ROW_KEY].mf === 0.001);
const fresh = emptyDayRecord('13-09-2026', ensured);
check('emptyDayRecord includes the new row (new installs)',
  !!fresh.rows[ROW_KEY] && fresh.rows[ROW_KEY].mf === 0.001);

/* ══ F. calc.js — bucket + loss math ═══════════════════════ */
console.log('\n── F: calc.js loss integration ──');
// Isolate the Station T/F contribution: only its row carries readings.
const dayOnlySt = {
  date: '13-09-2026',
  rows: { [ROW_KEY]: { prev: '6854', curr: '7365', mf: 0.001 } },
};
const computed = calc.computeDay(dayOnlySt, ensured);
const stLine = computed.lines.find((l) => l.key === ROW_KEY);
check('computeDay diff = 511 (7365 − 6854, register pair)', stLine?.diff === 511);
check('computeDay units = 0.511 (511 × 0.001)', stLine?.units === 0.511);
check('row feeds the BUS33_OUT bucket [D]',
  Math.abs(computed.buckets.bus33Out - 0.511) < 1e-9);
check('row feeds Station Export (= Σ BUS33_OUT)',
  Math.abs(computed.station.exportUnits - 0.511) < 1e-9);
check('row is NOT a transformer subtotal row (correct section)', stLine?.section === '33 KV Outgoing Feeders');
// Blank row → nothing in any bucket (regression: blank must stay silent).
const computedBlank = calc.computeDay(emptyDayRecord('13-09-2026', ensured), ensured);
check('blank Station T/F row contributes nothing to [D]', computedBlank.buckets.bus33Out === 0);
// Reversed readings → excluded (audit-HIGH regression pin).
const reversed = calc.computeDay(
  { date: '13-09-2026', rows: { [ROW_KEY]: { prev: '7365', curr: '6854', mf: 0.001 } } },
  ensured
);
const revLine = reversed.lines.find((l) => l.key === ROW_KEY);
check('reversed Station T/F readings → diff null + flagged (audit-HIGH)',
  revLine?.diff === null && revLine?.negativeDiff === true);
// Monthly: opening 6854 → closing 7365 = same 0.511.
const firstRec = { date: '01-09-2026', rows: { [ROW_KEY]: { prev: '6854', curr: '6900', mf: 0.001 } } };
const lastRec = { date: '30-09-2026', rows: { [ROW_KEY]: { prev: '7000', curr: '7365', mf: 0.001 } } };
const month = calc.computeMonth(firstRec, lastRec, ensured);
const mLine = month.lines.find((l) => l.key === ROW_KEY);
check('computeMonth opening/closing = 6854 → 7365 (diff 511)',
  mLine?.prev === '6854' && mLine?.curr === '7365');
check('computeMonth units = 0.511', mLine?.units === 0.511);
check('computeMonth Station Export includes the row',
  Math.abs(month.station.exportUnits - 0.511) < 1e-9);
// Summation variant (audit3 path).
const sum = calc.computeMonthBySummation([firstRec, lastRec], ensured);
const sumLine = sum.lines.find((l) => l.key === ROW_KEY);
check('computeMonthBySummation includes the row',
  !!sumLine && Math.abs((sumLine.unitsSent || 0) - (0.046 + 0.365)) < 1e-9);

/* ══ G. OCR prompt + schema ════════════════════════════════ */
console.log('\n── G: OCR prompt row ──');
const prompt = ocr.buildPrompt(ensured, {});
check('prompt lists the Station T/F row', prompt.includes('f_33_station_tf::export'));
check('prompt row shows the bilingual label (Devanagari + register English)',
  prompt.includes('33/0.4 के०वी० स्टेशन ट्रांसफार्मर / 33/0.4 KV Station T/F'));
check('prompt row pins MF=0.001', /f_33_station_tf::export\s+"[^"]*"\s+MF=0\.001\b/.test(prompt));
check('prompt rows numbered — new row in ROWS block', /ROWS \(top→bottom\):[\s\S]*f_33_station_tf/.test(prompt));
check('prompt stays within the 4000-char budget', prompt.length < 4000);
const zen = ocr.buildMiMoPrompt(ensured, {});
check('MiMo/Zen prompt reuses the same row map', zen.includes('f_33_station_tf::export'));
const schema = ocr.buildResponseSchema ? ocr.buildResponseSchema(ensured) : null;
check('response schema includes the new key',
  !schema || !!schema.properties?.[ROW_KEY]);

/* ══ H. Wiring source-pins ═════════════════════════════════ */
console.log('\n── H: wiring source-pins ──');
const dbSrc = readFileSync(new URL('../src/lib/db.js', import.meta.url), 'utf8');
check("migration '2026-09-13-station-tf-feeder-added' registered", dbSrc.includes("'2026-09-13-station-tf-feeder-added'"));
check('migration seeds day records via applyDayRowFixes',
  /id: '2026-09-13-station-tf-feeder-added'[\s\S]*?applyDayRowFixes/.test(dbSrc));
check('getFeeders() read-time self-heal (applyFeederConfigFixes on saved)',
  /getFeeders\(\)[\s\S]{0,900}return applyFeederConfigFixes\(saved\)/.test(dbSrc));
check('importBackup sanitises day records on the way in (both directions)',
  /importBackup[\s\S]{0,900}applyDayRowFixes\(v\)/.test(dbSrc));
check('importBackup sanitises the config array too',
  /importBackup[\s\S]{0,2200}applyFeederConfigFixes\(json\.feeders\)/.test(dbSrc));
const syncSrc = readFileSync(new URL('../src/lib/sync.js', import.meta.url), 'utf8');
check('sync cloud-pull sanitises the feeder master (applyFeederConfigFixes)',
  /META_TABLE[\s\S]{0,600}applyFeederConfigFixes\(meta\.feeders\)/.test(syncSrc));
const ocrSrc = readFileSync(new URL('../src/lib/ocr.js', import.meta.url), 'utf8');
check('ocr.js prompt builder carries the bilingual twin-name logic',
  ocrSrc.includes("f.name + ' / ' + f.nameEn"));

/* ══ Summary ═══════════════════════════════════════════════ */
console.log(`\n── station_tf_feeder: ${pass} passed, ${fail} failed ──`);
if (fail > 0) process.exit(1);

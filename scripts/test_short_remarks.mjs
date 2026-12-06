// SHORT-REMARK CONTRACT TESTS (owner spec 05-Sep-2026)
// Pins the owner's register convention: remarks stay SHORT — standard
// office codes instead of long details:
//   O/C Trip Dist End · O/C Trip Transco End · E/F Trip Dist End ·
//   E/F Trip Transco End · O/C & E/F Trip Dist End ·
//   O/C & E/F Trip Transco End · S/D taken by JE Dist End ·
//   S/D taken by JE (T)
// "(T)" after a JE's/name = TRANSMISSION side → Transco End (rare);
// no marker → Dist End (almost always). Also pins the SEPARATE OCR
// prompts (Daily Energy = texts + numerical values only; Supply
// Position = trip/S-D/B-D + cap-bank hours) and the regression
// guarantee: duration math / calc.js are untouched by this feature.
//
// Run with BOTH loaders (localforage mock + extensionless):
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_short_remarks.mjs
import fs from 'node:fs';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

/* ── Environment mocks (BEFORE any src import) ───────────── */
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const R = await import('../src/lib/remarksParser.js');
const {
  RESTORATION_ENDS,
  detectRestorationEndFromText,
  normalizeRestorationEnd,
  canonicalShortRemark,
  canonicalRestorationRemark,
  normalizeRemarkEvent,
  mergeCascadedEvents,
  voteRemarkEvents,
  remarkEventsToSupplyPatch,
  buildRemarksPrompt,
  buildRemarksZenPrompt,
  buildRemarksResponseSchema,
  diffMinutes,
} = R;
const ocr = await import('../src/lib/ocr.js');
const bridge = await import('../src/lib/appsavyBridge.js');
const pushMod = await import('../src/lib/appsavyPush.js');

const here = dirname(fileURLToPath(import.meta.url));
const read = (p) => readFileSync(join(here, p), 'utf8');

const SESSION = {
  mobileNo: '9453043689',
  cookies: '.AspNetCore.Session=test; XSRF-TOKEN=test',
  token: 'e9b3050a-515f-46ce-8f28-146e955fe733',
};
const SCAN_DATE = '03-09-2026';

/* ══ S1 — (T) / Transco text detection (the owner's rule) ══ */
console.log('\n── S1: detectRestorationEndFromText — "(T) = Transmission" ──');

check('"(T)" after a JE name → transco (owner rule)',
  detectRestorationEndFromText('S/D taken by JE Amrendar Kr. Yadav (T)') === 'transco');
check('bare "(T)" anywhere → transco',
  detectRestorationEndFromText('B/D+S/D (T)') === 'transco');
check('"( t )" spaced → transco',
  detectRestorationEndFromText('S/D taken ( t )') === 'transco');
check('"Transco End" → transco',
  detectRestorationEndFromText('O/C Trip Transco End') === 'transco');
check('"Trans End" → transco',
  detectRestorationEndFromText('S/D taken, Trans End') === 'transco');
check('"Trans-End" / "Trans. End" → transco',
  detectRestorationEndFromText('restored Trans-End') === 'transco' &&
  detectRestorationEndFromText('restored Trans. End') === 'transco');
check('"Transmission" / "Transmission side" → transco',
  detectRestorationEndFromText('S/D taken from Transmission side') === 'transco');
check('Hindi "ट्रांसमिशन" → transco',
  detectRestorationEndFromText('ट्रांसमिशन से वापस') === 'transco');
check('plain "T/F" / transformer → NOT transco (false-positive guard)',
  detectRestorationEndFromText('40 MVA T/F S/D returned') === null &&
  detectRestorationEndFromText('transformer charged') === null);
check('plain distribution remark → null (default Dist)',
  detectRestorationEndFromText('tried O/C held') === null);
check('empty → null', detectRestorationEndFromText('') === null);

/* ══ S2 — model-field normalisation (Zen path has no enum) ══ */
console.log('\n── S2: normalizeRestorationEnd (model synonyms) ──');

check('"dist"/"distribution" → dist',
  normalizeRestorationEnd('dist') === 'dist' &&
  normalizeRestorationEnd('Distribution') === 'dist');
check('"transco"/"trans"/"transmission"/"t" → transco',
  normalizeRestorationEnd('transco') === 'transco' &&
  normalizeRestorationEnd('Trans') === 'transco' &&
  normalizeRestorationEnd('TRANSMISSION') === 'transco' &&
  normalizeRestorationEnd('t') === 'transco');
check('garbage → null (never a guess)',
  normalizeRestorationEnd('mystery') === null &&
  normalizeRestorationEnd(null) === null);
check('RESTORATION_ENDS enum pinned',
  JSON.stringify(RESTORATION_ENDS) === JSON.stringify(['dist', 'transco']));

/* ══ S3 — the owner's 8 standard codes ═════════════════════ */
console.log('\n── S3: canonicalShortRemark — the office code table ──');

check('oc + dist → "O/C Trip Dist End"',
  canonicalShortRemark({ faultType: 'oc', restorationEnd: 'dist' }) === 'O/C Trip Dist End');
check('oc + transco → "O/C Trip Transco End"',
  canonicalShortRemark({ faultType: 'oc', restorationEnd: 'transco' }) === 'O/C Trip Transco End');
check('ef + dist → "E/F Trip Dist End"',
  canonicalShortRemark({ faultType: 'ef', restorationEnd: 'dist' }) === 'E/F Trip Dist End');
check('ef + transco → "E/F Trip Transco End"',
  canonicalShortRemark({ faultType: 'ef', restorationEnd: 'transco' }) === 'E/F Trip Transco End');
check('ocef + dist → "O/C & E/F Trip Dist End"',
  canonicalShortRemark({ faultType: 'ocef', restorationEnd: 'dist' }) === 'O/C & E/F Trip Dist End');
check('ocef + transco → "O/C & E/F Trip Transco End"',
  canonicalShortRemark({ faultType: 'ocef', restorationEnd: 'transco' }) === 'O/C & E/F Trip Transco End');
check('sd + dist → "S/D taken by JE Dist End"',
  canonicalShortRemark({ faultType: 'sd', restorationEnd: 'dist' }) === 'S/D taken by JE Dist End');
check('sd + transco → "S/D taken by JE (T)" (owner\'s exact form)',
  canonicalShortRemark({ faultType: 'sd', restorationEnd: 'transco' }) === 'S/D taken by JE (T)');
check('no end field + "(T)" remark → transco (text backstop)',
  canonicalShortRemark({ faultType: 'sd', remark: 'S/D taken by JE Amrendar Kr. Yadav (T)' }) === 'S/D taken by JE (T)');
check('no end field + plain remark → dist default',
  canonicalShortRemark({ faultType: 'oc', remark: 'tried O/C' }) === 'O/C Trip Dist End');
check('bd keeps the same shape (B/D Dist End / B/D Transco End)',
  canonicalShortRemark({ faultType: 'bd', restorationEnd: 'dist' }) === 'B/D Dist End' &&
  canonicalShortRemark({ faultType: 'bd', restorationEnd: 'transco' }) === 'B/D Transco End');
check('bdsd (owner fix 05-Sep) → "B/D+S/D Dist End" / "B/D+S/D Transco End"',
  canonicalShortRemark({ faultType: 'bdsd', restorationEnd: 'dist' }) === 'B/D+S/D Dist End' &&
  canonicalShortRemark({ faultType: 'bdsd', restorationEnd: 'transco' }) === 'B/D+S/D Transco End');
check('roasting keeps the same shape (T79 rename: Rostering)',
  canonicalShortRemark({ faultType: 'roasting', restorationEnd: 'dist' }) === 'Rostering Dist End');
check('cap-bank event → null (no outage remark — internal register)',
  canonicalShortRemark({ faultType: 'cap', isCapBank: true }) === null);
check('unknown faultType → null (never a guess)',
  canonicalShortRemark({ faultType: 'zzz' }) === null &&
  canonicalShortRemark(null) === null);

/* ══ S4 — restoration-form short remark ════════════════════ */
console.log('\n── S4: canonicalRestorationRemark (AppSavy control 151623) ──');

check('dist → "Restored Dist End"',
  canonicalRestorationRemark({ faultType: 'sd' }) === 'Restored Dist End');
check('transco field → "Restored Transco End"',
  canonicalRestorationRemark({ faultType: 'sd', restorationEnd: 'transco' }) === 'Restored Transco End');
check('(T) in stored remark → "Restored Transco End" (legacy backstop)',
  canonicalRestorationRemark({ faultType: 'sd', remark: 'S/D taken by JE A. Yadav (T)' }) === 'Restored Transco End');

/* ══ S5 — event normalisation carries the new fields ═══════ */
console.log('\n── S5: normalizeRemarkEvent — restorationEnd + shortRemark ──');

const ev = (over = {}) => ({
  feederId: 'gajpur', faultType: 'oc', startTime: '08:03', endTime: '08:13',
  durationMins: 10, remark: 'tried O/C', isCapBank: false, ...over,
});

check('canonical event gets restorationEnd "dist" + shortRemark',
  (() => {
    const n = normalizeRemarkEvent(ev());
    return n?.restorationEnd === 'dist' && n?.shortRemark === 'O/C Trip Dist End';
  })());
check('model restorationEnd field survives ("transco")',
  normalizeRemarkEvent(ev({ restorationEnd: 'transco' }))?.shortRemark === 'O/C Trip Transco End');
check('"(T)" remark back-fills transco when the field is missing',
  normalizeRemarkEvent(ev({ faultType: 'sd', remark: 'S/D taken by JE R. Yadav (T)' }))?.shortRemark === 'S/D taken by JE (T)');
check('verbatim remark stays for verification (evidence, not the code)',
  normalizeRemarkEvent(ev({ remark: 'tried O/C and it HELD' }))?.remark === 'tried O/C and it HELD');
check('cap-bank event: no restorationEnd, no shortRemark',
  (() => {
    const n = normalizeRemarkEvent(ev({ feederId: 'cap_bank', faultType: 'cap', isCapBank: true, runMins: 210 }));
    return n?.restorationEnd == null && n?.shortRemark == null;
  })());
check('REGRESSION GUARD: duration math unchanged (10 min fixture)',
  normalizeRemarkEvent(ev())?.durationMins === 10);
check('REGRESSION GUARD: midnight crossover still +1440',
  diffMinutes('23:50', '00:10') === 20 && diffMinutes('20:00', '23:10') === 190);
check('REGRESSION GUARD: small negative still suspected-swap null',
  diffMinutes('10:45', '10:43') === null);

/* ══ S6 — consensus vote covers the new dimension ══════════ */
console.log('\n── S6: voteRemarkEvents — restorationEnd is voted ──');

const mkReader = (tag, over) => ({
  tag,
  result: [normalizeRemarkEvent(ev({ feederId: 'gajpur', ...over }))],
});
check('2-of-3 transco votes win; shortRemark re-derived after the vote',
  (() => {
    const voted = voteRemarkEvents([
      mkReader('a', { restorationEnd: 'transco' }),
      mkReader('b', { restorationEnd: 'transco' }),
      mkReader('c', { restorationEnd: 'dist' }),
    ]);
    return voted.length === 1 && voted[0].restorationEnd === 'transco' &&
      voted[0].shortRemark === 'O/C Trip Transco End';
  })());
check('all-dist votes → dist code',
  (() => {
    const voted = voteRemarkEvents([mkReader('a', {}), mkReader('b', {})]);
    return voted[0].restorationEnd === 'dist' && voted[0].shortRemark === 'O/C Trip Dist End';
  })());
check('single reader (legacy, no field) → backstop from remark text',
  (() => {
    const voted = voteRemarkEvents([{
      tag: 'solo',
      result: [normalizeRemarkEvent(ev({ faultType: 'sd', remark: 'S/D taken by JE K. Singh (T)' }))],
    }]);
    return voted[0].restorationEnd === 'transco' && voted[0].shortRemark === 'S/D taken by JE (T)';
  })());

/* ══ S7 — cascade merge: any (T) part → whole lifecycle ════ */
console.log('\n── S7: mergeCascadedEvents — lifecycle end resolution ──');

check('one (T) fragment makes the merged event Transco End',
  (() => {
    const merged = mergeCascadedEvents([
      { feederId: 'gajpur', faultType: 'oc', startTime: '20:00', endTime: '20:15', durationMins: 15, remark: 'tried O/C tripped again', restorationEnd: 'dist' },
      { feederId: 'gajpur', faultType: 'bd', startTime: '20:15', endTime: '23:10', durationMins: 175, remark: 'flagged B/D', restorationEnd: 'transco' },
      { feederId: 'gajpur', faultType: 'sd', startTime: '21:05', endTime: '23:10', durationMins: 125, remark: 'S/D taken, returned 23:10', restorationEnd: 'dist' },
    ]);
    return merged.length === 1 && merged[0].restorationEnd === 'transco' &&
      merged[0].shortRemark === 'B/D+S/D Transco End' && // combined class bdsd + transco (owner fix 05-Sep)
      merged[0].durationMins === 190; // REGRESSION: lifecycle span unchanged
  })());
check('all-dist fragments → Dist End code, duration unchanged',
  (() => {
    const merged = mergeCascadedEvents([
      { feederId: 'gajpur', faultType: 'oc', startTime: '20:00', endTime: '20:15', durationMins: 15, remark: 'a', restorationEnd: 'dist' },
      { feederId: 'gajpur', faultType: 'bd', startTime: '20:15', endTime: '22:00', durationMins: 105, remark: 'b', restorationEnd: 'dist' },
    ]);
    return merged[0].restorationEnd === 'dist' &&
      merged[0].shortRemark === 'B/D Dist End' && merged[0].durationMins === 120;
  })());

/* ══ S8 — supply patch: short remark + location auto-fill ══ */
console.log('\n── S8: remarkEventsToSupplyPatch — short code + location ──');

const normEv = (over = {}) => normalizeRemarkEvent(ev(over));
check('patch remark = the office code (not the verbatim quote)',
  remarkEventsToSupplyPatch([normEv()])?.gajpur.remark === 'O/C Trip Dist End');
check('patch remark = "S/D taken by JE (T)" for a (T) event',
  remarkEventsToSupplyPatch([normEv({ faultType: 'sd', remark: 'S/D taken by JE S. Yadav (T)' })])?.gajpur.remark === 'S/D taken by JE (T)');
check('patch location "trans" only when a transco event is present',
  remarkEventsToSupplyPatch([normEv({ faultType: 'sd', remark: 'S/D taken by JE S. Yadav (T)' })])?.gajpur.location === 'trans');
check('patch location stays undefined for all-dist events (no forced overwrite)',
  remarkEventsToSupplyPatch([normEv()])?.gajpur.location === undefined);
check('raw (un-normalised) events fall back to the verbatim remark (backward compat)',
  remarkEventsToSupplyPatch([ev({ remark: 'handwritten note' })])?.gajpur.remark === 'handwritten note');
check('REGRESSION GUARD: minute sums + bdType priority unchanged',
  (() => {
    const p = remarkEventsToSupplyPatch([
      normEv({ startTime: '10:00', endTime: '10:10', faultType: 'oc' }),
      normEv({ startTime: '11:00', endTime: '11:15', faultType: 'oc' }),
      normEv({ startTime: '13:15', endTime: '15:50', faultType: 'sd' }),
    ])?.gajpur;
    return p.ocMin === 25 && p.oc === 2 && p.bdMinutes === 155 && p.bdType === 'sd';
  })());

/* ══ S9 — Supply Position prompt carries the dimension ════ */
console.log('\n── S9: buildRemarksPrompt / Zen / schema contracts ──');

const prompt = buildRemarksPrompt();
check('prompt: RESTORATION END section present (dist default / transco rare)',
  prompt.includes('RESTORATION END (field restorationEnd') &&
  prompt.includes('"dist", the default)') && prompt.includes('"transco"'));
check('prompt: the "(T)" → transco rule spelled out',
  prompt.includes('"(T)" after a JE/name') && prompt.includes('TRANSMISSION side'));
check('prompt: all 8 office short codes listed',
  ['O/C Trip Dist End', 'O/C Trip Transco End', 'E/F Trip Dist End', 'E/F Trip Transco End',
   'O/C & E/F Trip Dist End', 'O/C & E/F Trip Transco End', 'S/D taken by JE Dist End', 'S/D taken by JE (T)']
    .every((c) => prompt.includes(c)));
check('prompt: model still quotes verbatim (code is derived, quote is evidence)',
  prompt.includes('the code is derived, the quote is the evidence'));
check('prompt: JSON examples carry restorationEnd (incl. one (T) transco example)',
  prompt.includes('"restorationEnd":"dist"') && prompt.includes('"restorationEnd":"transco"') &&
  prompt.includes('S/D taken by JE Amrendar Kr. Yadav (T)'));
const zenPrompt = buildRemarksZenPrompt();
check('Zen contract: restorationEnd rule item present',
  zenPrompt.includes('8. restorationEnd = "dist" (default) or "transco"'));
const schema = buildRemarksResponseSchema();
check('schema: restorationEnd enum ["dist","transco"], still optional (not required)',
  JSON.stringify(schema.items.properties.restorationEnd.enum) === JSON.stringify(['dist', 'transco']) &&
  !schema.items.required.includes('restorationEnd'));
check('schema: faultType/outageType enums unchanged (regression)',
  JSON.stringify(schema.items.properties.faultType.enum) === JSON.stringify(R.FAULT_TYPES) &&
  JSON.stringify(schema.items.properties.outageType.enum) === JSON.stringify(['Emergency Rostering', 'Scheduled Rostering']));

/* ══ S10 — SEPARATE OCR prompts (owner directive) ══════════ */
console.log('\n── S10: Daily Energy prompt = texts + numericals ONLY ──');

const dailyPrompt = ocr.buildPrompt(
  [{ id: 'f_33_x', name: '33 KV UNWAL', lines: [{ dir: 'import', mf: 1 }] }],
  {}, {},
);
check('Daily Energy prompt: SCOPE line names the separate jobs',
  dailyPrompt.includes('DAILY ENERGY register ONLY') &&
  dailyPrompt.includes('SEPARATE Supply Position scan'));
check('Daily Energy prompt: texts + numerical values + editing named',
  dailyPrompt.includes('feeder names (text)') &&
  dailyPrompt.includes('meter readings (numerical values)') &&
  dailyPrompt.includes('for editing'));
check('Daily Energy prompt: remarks explicitly delegated to the Supply Position scan',
  dailyPrompt.includes('Trip/S-D/B-D/remarks') && dailyPrompt.includes('never here'));
check('Daily Energy prompt: decimal/DP rules intact (calc protection)',
  dailyPrompt.includes('DECIMAL RULE (CRITICAL)') && dailyPrompt.includes('PREV=870.851'));
check('MiMo/Zen variant inherits the same scope line',
  ocr.buildMiMoPrompt(
    [{ id: 'f_33_x', name: '33 KV UNWAL', lines: [{ dir: 'import', mf: 1 }] }],
    {}, {},
  ).includes('DAILY ENERGY register ONLY'));

/* ══ S11 — bridge: one source for copy + push ══════════════ */
console.log('\n── S11: appsavyBridge — pushRemarkText / pushRestorationRemark ──');

check('pushRemarkText prefers event.shortRemark, then canonical, then verbatim',
  bridge.pushRemarkText({ faultType: 'oc', shortRemark: 'O/C Trip Dist End', remark: 'long verbatim' }) === 'O/C Trip Dist End' &&
  bridge.pushRemarkText({ faultType: 'oc', remark: 'tried O/C' }) === 'O/C Trip Dist End' &&
  bridge.pushRemarkText({ faultType: 'zzz', remark: 'custom fallback' }) === 'custom fallback');
check('mapOutageType: restorationEnd field works when no text marker',
  bridge.mapOutageType({ faultType: 'sd', restorationEnd: 'transco', remark: 'no marker' }) === 'Shutdown/Breakdown(Transmission)');
check('mapOutageType: "(T)" handwriting beats a wrong dist field (owner rule)',
  bridge.mapOutageType({ faultType: 'sd', restorationEnd: 'dist', remark: 'S/D (T)' }) === 'Shutdown/Breakdown(Transmission)');
check('buildAppSavySteps: Remarks step value = office code, note = मूल quote',
  (() => {
    const steps = bridge.buildAppSavySteps({ feederName: '33KV Gajpur', faultType: 'oc', remark: 'OC flag distribution end' }, SCAN_DATE);
    const r = steps.find((s) => s.label === 'Remarks');
    return r.value === 'O/C Trip Dist End' && String(r.note || '').startsWith('मूल: OC flag');
  })());
check('buildRestorationNote carries the restoration code',
  bridge.buildRestorationNote({ feederName: 'Gajpur', endTime: '10:43', restorationEnd: 'transco' })
    .steps.some((s) => s.includes('Restored Transco End')));

/* ══ S12 — push XML: government form gets the short code ═══ */
console.log('\n── S12: appsavyPush — outage/restoration XML remarks ──');

const EV = { feederId: 'unwal', feederName: '33 KV UNWAL', faultType: 'oc',
  startTime: '10:18', endTime: '10:43', durationMins: 25, remark: 'OC flag distribution end' };
const outageXml = (await pushMod.buildOutageEntryXml(EV, SCAN_DATE, SESSION)).xml;
check('outage feeder-grid REMARKS control = "O/C Trip Dist End"',
  outageXml.includes('VALUE="O/C Trip Dist End"'));
check('outage XML: verbatim quote NOT sent (short by design)',
  !outageXml.includes('OC flag distribution end'));
const restXml = (await pushMod.buildRestorationXml(EV, SCAN_DATE, SESSION, '465081')).xml;
check('restoration REMARKS control = "Restored Dist End"',
  /ID="151623" VALUE="Restored Dist End"/.test(restXml) || restXml.includes('VALUE="Restored Dist End"'));
const restXmlT = (await pushMod.buildRestorationXml(
  { ...EV, restorationEnd: 'transco' }, SCAN_DATE, SESSION, '465081')).xml;
check('restoration REMARKS (transco) = "Restored Transco End"',
  restXmlT.includes('VALUE="Restored Transco End"'));

/* ══ S13 — UI wiring source contracts ══════════════════════ */
console.log('\n── S13: UI source contracts (component wiring) ──');

const supplySrc = read('../src/components/SupplyPosition.jsx');
check('SupplyPosition: patch location auto-fills the Dist/Trans toggle',
  supplySrc.includes("p.location === 'trans'") && supplySrc.includes('prevLoc'));
check('SupplyPosition: location written into the feeder record',
  /bdMinutes, bdType, remark, location,/.test(supplySrc));
const panelSrc = read('../src/components/RemarksEventsPanel.jsx');
check('RemarksEventsPanel: short code displayed, verbatim in tooltip',
  panelSrc.includes('ev.shortRemark || ev.remark') && panelSrc.includes('title={ev.remark}'));
check('RemarksEventsPanel: legend explains (T) = Transmission → Transco End',
  panelSrc.includes('(T) = Transmission → Transco End'));
const verifySrc = read('../src/components/AppSavyVerifyModal.jsx');
check('VerifyModal: review row shows exactly what will be sent (pushRemarkText)',
  verifySrc.includes('Remarks (भेजा जाएगा)') && verifySrc.includes('pushRemarkText(ev)'));
check('VerifyModal: addPending stores the short code + restorationEnd',
  verifySrc.includes('remark: draft.shortRemark || draft.remark') &&
  verifySrc.includes("restorationEnd: draft.restorationEnd || 'dist'"));
// TIER33 (05-Sep-2026): the push reads the operator-corrected DRAFT —
// raw AI OCR data can never ride straight to the AppSavy server.
check('TIER33: push uses the operator-corrected draft (not the raw event)',
  verifySrc.includes('pushEventDual(draft, scanDate'));
check('TIER33: VerifyModal ✏️ edit opens the shared editor',
  verifySrc.includes('RemarkEventEditModal') && verifySrc.includes('setEditOpen(true)'));
const imgSrc = read('../src/lib/supplyImageGen.js');
check('supplyImageGen: end chip suppressed when the remark already names the end',
  imgSrc.includes('remarkHasEnd') && imgSrc.includes('if (!remarkHasEnd) parts.push(loc);'));

/* ══ S14 — REGRESSION GUARD: calculations untouched ════════ */
console.log('\n── S14: regression guard — calc.js + duration paths untouched ──');

const calcSrc = read('../src/lib/calc.js');
check('calc.js: zero short-remark/end contamination (Daily/Monthly energy math intact)',
  !calcSrc.includes('shortRemark') && !calcSrc.includes('restorationEnd'));
check('calc.js: difference()/totalUnits() audit-4 fixes still in place',
  calcSrc.includes('negativeDiff') && calcSrc.includes('isNegativeDiff'));
check('diffMinutes fixtures pinned (trip max/min + cap-hours inputs unchanged)',
  diffMinutes('13:15', '15:50') === 155 &&
  diffMinutes('08:03', '08:13') === 10 &&
  diffMinutes('18:10', '21:40') === 210);
check('normalizeRemarkEvent: flags (mismatch/swap/zero) all survive the new fields',
  (() => {
    const n = normalizeRemarkEvent(ev({ startTime: '10:45', endTime: '10:43', durationMins: 2 }));
    return n?.timeSwapSuspected === true && n?.durationMins === 2 &&
      n?.shortRemark === 'O/C Trip Dist End';
  })());

console.log(`\n${'═'.repeat(56)}`);
console.log(`SHORT-REMARK SUITE: ${pass} passed, ${fail} failed (${pass + fail} checks)`);
if (fail > 0) process.exit(1);

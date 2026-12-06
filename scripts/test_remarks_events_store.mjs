// TIER33 — HUMAN-REVIEW PUSH FLOW CONTRACT TESTS (05-Sep-2026)
// Owner directive: AI OCR is a DRAFT author, never the publisher —
// sensitive data (AppSavy push) must come from operator-reviewed /
// operator-corrected events. These tests pin the three new pieces:
//
//   1. applyManualRemarkEdit  — every ✏️ edit produces the SAME
//      canonical event shape the parser emits (JS-recomputed
//      duration, re-derived short code, confirmed/manuallyEdited)
//   2. remarksEventsStore     — the per-date CONFIRMED events store
//      (push source of truth; OCR re-Apply replaces OCR events,
//      preserves hand-added source:'manual' events)
//   3. push contract          — an edited event feeds the SAME
//      remark/outage-type text the raw parser event would
//
// Run from the codebase root:
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_remarks_events_store.mjs
import assert from 'node:assert';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const R = await import('../src/lib/remarksParser.js');
const { applyManualRemarkEdit, remarkEventsToSupplyPatch } = R;
const S = await import('../src/lib/remarksEventsStore.js');
const B = await import('../src/lib/appsavyBridge.js');
const { pushRemarkText, mapOutageType } = B;

console.log('\n── 1. applyManualRemarkEdit — canonical operator edits ──');

// 1a. Fix the classic OCR transposition (10:45 vs 10:43) by hand.
const fixedTime = applyManualRemarkEdit({
  feederId: 'gajpur', faultType: 'oc',
  startTime: '10:35', endTime: '10:45',
  remark: 'tried O/C held', restorationEnd: 'dist',
});
check('time fix → durationMins recomputed by JS (10)',
  fixedTime.durationMins === 10);
check('time fix → durationFromTimes true', fixedTime.durationFromTimes === true);
check('time fix → aiDuration discarded (null)', fixedTime.aiDuration === null);
check('time fix → timeSwapSuspected resolved (undefined)',
  fixedTime.timeSwapSuspected === undefined);
check('time fix → confirmed + manuallyEdited set (human IS the proof)',
  fixedTime.confirmed === true && fixedTime.manuallyEdited === true);
check('time fix → shortRemark re-derived "O/C Trip Dist End"',
  fixedTime.shortRemark === 'O/C Trip Dist End');
check('time fix → feeder canonical', fixedTime.feederId === 'gajpur'
  && fixedTime.feederName === 'Gajpur');

// 1b. Fault class correction (E/F misread as O/C).
const fixedClass = applyManualRemarkEdit({
  feederId: 'gajpur', faultType: 'ef',
  startTime: '10:05', endTime: '10:20', remark: 'tried E/F held',
});
check('fault class fix → "E/F Trip Dist End"', fixedClass.shortRemark === 'E/F Trip Dist End');

// 1c. Transco end correction.
const fixedEnd = applyManualRemarkEdit({
  feederId: 'bansgaon_tehsil', faultType: 'sd',
  startTime: '09:10', endTime: '11:40',
  remark: 'S/D taken by JE Amrendar Kr. Yadav', restorationEnd: 'transco',
});
check('transco fix → "S/D taken by JE (T)"', fixedEnd.shortRemark === 'S/D taken by JE (T)');
check('transco fix → restorationEnd transco', fixedEnd.restorationEnd === 'transco');
check('transco fix → AppSavy type Shutdown/Breakdown(Transmission)',
  mapOutageType(fixedEnd) === 'Shutdown/Breakdown(Transmission)');

// 1d. (T) marker in the remark wins over the field (handwriting = truth).
const markerWins = applyManualRemarkEdit({
  feederId: 'bansgaon_tehsil', faultType: 'bdsd',
  startTime: '20:00', endTime: '23:10',
  remark: 'B/D then S/D by JE (T)', restorationEnd: 'dist',
});
check('remark (T) marker beats the dist field → transco',
  markerWins.restorationEnd === 'transco'
  && markerWins.shortRemark === 'B/D+S/D Transco End');

// 1e. Midnight crossing is valid (not a transposition).
const midnight = applyManualRemarkEdit({
  feederId: 'gajpur', faultType: 'ef',
  startTime: '23:50', endTime: '00:10', remark: 'night trip',
});
check('midnight crossing 23:50→00:10 = 20 min', midnight.durationMins === 20);

// 1f. Suspected swap (end ≤30 min BEFORE start) is REJECTED.
let swapThrew = false;
try {
  applyManualRemarkEdit({
    feederId: 'gajpur', faultType: 'oc',
    startTime: '10:45', endTime: '10:43', remark: 'x',
  });
} catch { swapThrew = true; }
check('swapped pair (end 2 min before start) → throws (never a guessed 23h58m)',
  swapThrew === true);

// 1g. Missing endTime → valid pending-restoration event.
const pending = applyManualRemarkEdit({
  feederId: 'unwal', faultType: 'oc',
  startTime: '15:00', remark: 'trip — supply अभी वापस नहीं',
});
check('no endTime → durationMins null (pending restoration, not dropped)',
  pending.endTime === null && pending.durationMins === null);
check('no endTime → event still canonical + confirmed',
  pending.confirmed === true && pending.feederId === 'unwal');

// 1h. Missing startTime → rejected.
let noStartThrew = false;
try {
  applyManualRemarkEdit({ feederId: 'unwal', faultType: 'oc', remark: 'x' });
} catch { noStartThrew = true; }
check('no startTime → throws', noStartThrew === true);

// 1i. Rostered cause with no relay flag → S/D class (D3 parity).
const rostered = applyManualRemarkEdit({
  feederId: 'gajpur', startTime: '16:20', endTime: '17:40',
  outageType: 'Emergency Rostering', remark: 'S/D due to heavy rain',
});
check('rostered + no faultType → sd class', rostered.faultType === 'sd');
check('rostered → AppSavy Emergency Rostering',
  mapOutageType(rostered) === 'Emergency Rostering');

// 1j. Cap bank — run hours semantics.
const cap = applyManualRemarkEdit({
  feederId: 'cap_bank', faultType: 'cap',
  startTime: '09:00', endTime: '17:30',
});
check('cap → runMins 510, durationMins null',
  cap.runMins === 510 && cap.durationMins === null);
check('cap → no short remark / outageType (internal register data)',
  cap.shortRemark === undefined && cap.outageType === null);
check('cap → NOT pushable (mapOutageType null)', mapOutageType(cap) === null);

// 1k. source preserved (manual events survive an OCR re-Apply).
const manual = applyManualRemarkEdit({
  feederId: 'unwal', faultType: 'sd',
  startTime: '11:00', endTime: '12:00', remark: 'hand added', source: 'manual',
});
check('source:manual preserved', manual.source === 'manual');

// 1l. zero duration allowed but flagged (operator typed it deliberately).
const zero = applyManualRemarkEdit({
  feederId: 'gajpur', faultType: 'oc',
  startTime: '10:00', endTime: '10:00', remark: 'x',
});
check('start = end → 0 min allowed + zeroDuration flag',
  zero.durationMins === 0 && zero.zeroDuration === true);

// 1m. Unrecognised feeder → rejected (never a guess).
let badFeederThrew = false;
try {
  applyManualRemarkEdit({
    feederId: 'unknown_feeder', faultType: 'oc',
    startTime: '10:00', endTime: '10:10',
  });
} catch { badFeederThrew = true; }
check('unknown feeder → throws', badFeederThrew === true);

console.log('\n── 2. remarksEventsStore — the push source of truth ──');

const D = '05-09-2026';
const evA = applyManualRemarkEdit({
  feederId: 'gajpur', faultType: 'oc',
  startTime: '10:35', endTime: '10:45', remark: 'O/C',
});
const evB = applyManualRemarkEdit({
  feederId: 'unwal', faultType: 'sd', source: 'manual',
  startTime: '11:00', endTime: '12:00', remark: 'hand',
});

// 2a. Fresh OCR apply.
const r1 = await S.applyOcrEventsForDate(D, [evA]);
check('fresh apply → merged = incoming (1 event)',
  r1.merged.length === 1 && r1.merged[0].feederId === 'gajpur');
const got1 = await S.getRemarkEventsForDate(D);
check('store round-trip — saved list reads back',
  Array.isArray(got1?.events) && got1.events.length === 1
  && got1.events[0].shortRemark === 'O/C Trip Dist End');
check('savedAt stamped', typeof got1.savedAt === 'string');

// 2b. Hand-add a manual event via save (grid panel path).
const list2 = [...(await S.getRemarkEventsForDate(D)).events, evB];
await S.saveRemarkEventsForDate(D, list2);
const got2 = await S.getRemarkEventsForDate(D);
check('grid hand-add persists (2 events)', got2.events.length === 2);

// 2c. OCR re-Apply — OCR events replaced, manual preserved.
const evA2 = applyManualRemarkEdit({
  feederId: 'gajpur', faultType: 'ef',
  startTime: '10:35', endTime: '10:45', remark: 'E/F actually',
});
const r3 = await S.applyOcrEventsForDate(D, [evA2]);
check('re-Apply replaces OCR events (gajpur now E/F), keeps manual (unwal)',
  r3.merged.length === 2 && r3.keptManual === 1
  && r3.merged.some(e => e.feederId === 'unwal' && e.source === 'manual')
  && r3.merged.some(e => e.feederId === 'gajpur' && e.faultType === 'ef'));

// 2d. Empty OCR apply (all unticked) still keeps manual.
const r4 = await S.applyOcrEventsForDate(D, []);
check('empty Apply keeps the manual event alone',
  r4.merged.length === 1 && r4.merged[0].source === 'manual');

// 2e. list + delete.
const dates = await S.listRemarkEventsDates();
check('listRemarkEventsDates finds the date', dates.includes(D));
await S.deleteRemarkEventsForDate(D);
check('delete → null on read', (await S.getRemarkEventsForDate(D)) === null);

console.log('\n── 3. Edited events → grid patch + push text ──');

// 3a. Patch math uses the CORRECTED minutes.
const patch = remarkEventsToSupplyPatch([
  applyManualRemarkEdit({
    feederId: 'gajpur', faultType: 'oc',
    startTime: '10:35', endTime: '10:45', remark: 'O/C',
  }),
  applyManualRemarkEdit({
    feederId: 'gajpur', faultType: 'oc',
    startTime: '15:00', endTime: '15:30', remark: 'O/C 2',
  }),
]);
check('patch sums corrected events (oc 10+30 = 40 min, count 2)',
  patch.gajpur?.ocMin === 40 && patch.gajpur?.oc === 2);
check('patch remark = office short code',
  patch.gajpur?.remark === 'O/C Trip Dist End');

// 3b. Pending-restoration event contributes nothing to minutes
//     (no endTime) but is kept for the push stage.
const patch2 = remarkEventsToSupplyPatch([pending]);
check('pending-restoration event → 0 minutes in boxes (push handles it later)',
  (patch2.unwal?.ocMin || 0) === 0);

// 3c. Push text of an edited event = its derived office code.
check('pushRemarkText(edited) = shortRemark',
  pushRemarkText(evA2) === 'E/F Trip Dist End');
check('mapOutageType(edited oc) = Tripping', mapOutageType(evA2) === 'Tripping');

// 3d. The ban case: a cap-bank event can never be pushed.
check('cap-bank event → no push (null outage type)', mapOutageType(cap) === null);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);

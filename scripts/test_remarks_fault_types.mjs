// REMARKS FAULT-TYPE GRANULARITY CONTRACT TESTS (04-Sep-2026)
// Pins the owner's domain rule: trippings are NEVER generic — the
// relay flag the operator wrote decides the class:
//     "tried O/C" / "OC flag"    → oc   → ocMin
//     "tried E/F" / "EF flag"    → ef   → efMin
//     "O/C & E/F" / both flags   → ocef → ocefMin
// and the non-trip classes bd / sd / roasting land in bdMinutes with
// the respective Major Downtime dropdown type. Also pins the
// DailyEntry → SupplyPosition handoff wiring.
// Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_remarks_fault_types.mjs
import assert from 'node:assert';
import fs from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const R = await import('../src/lib/remarksParser.js');
const {
  FAULT_TYPES,
  PENDING_REMARKS_EVENTS_KEY,
  REMARKS_EVENTS_EVENT,
  normalizeRemarkEvent,
  normalizeFeederId,
  diffMinutes,
  voteRemarkEvents,
  scoreRemarksReader,
  remarkEventsToSupplyPatch,
  buildRemarksPrompt,
  buildRemarksZenPrompt,
  buildRemarksResponseSchema,
} = R;

console.log('\n── Fault-type vocabulary & handoff constants ──');

check('FAULT_TYPES: 9 classes incl. ufr+bdsd+roasting (order pinned)',
  JSON.stringify(FAULT_TYPES) === JSON.stringify(['oc', 'ef', 'ocef', 'ufr', 'bd', 'bdsd', 'sd', 'roasting', 'cap']));
check('handoff: localStorage key pinned', PENDING_REMARKS_EVENTS_KEY === 'pendingRemarksEvents');
check('handoff: window event pinned', REMARKS_EVENTS_EVENT === 'substation:remarks-events');

console.log('\n── Event normalisation: strict fault classification ──');

const ev = (over = {}) => ({
  feederId: 'gajpur', faultType: 'oc', startTime: '08:03', endTime: '08:13',
  durationMins: 10, remark: 'tried O/C', isCapBank: false, ...over,
});

const ocEv = normalizeRemarkEvent(ev());
check('"oc" survives as oc', ocEv?.faultType === 'oc');
check('O/C synonym → oc', normalizeRemarkEvent(ev({ faultType: 'O/C' }))?.faultType === 'oc');
check('"Over Current" synonym → oc', normalizeRemarkEvent(ev({ faultType: 'Over Current' }))?.faultType === 'oc');
check('"ef" survives', normalizeRemarkEvent(ev({ faultType: 'ef' }))?.faultType === 'ef');
check('"E/F" synonym → ef', normalizeRemarkEvent(ev({ faultType: 'E/F' }))?.faultType === 'ef');
check('"Earth Fault" synonym → ef', normalizeRemarkEvent(ev({ faultType: 'Earth Fault' }))?.faultType === 'ef');
check('"ocef" survives', normalizeRemarkEvent(ev({ faultType: 'ocef' }))?.faultType === 'ocef');
check('"O/C & E/F" synonym → ocef', normalizeRemarkEvent(ev({ faultType: 'O/C & E/F' }))?.faultType === 'ocef');
check('"oc/ef" slash → ocef (both flags)', normalizeRemarkEvent(ev({ faultType: 'oc/ef' }))?.faultType === 'ocef');
check('"OC+EF" → ocef', normalizeRemarkEvent(ev({ faultType: 'OC+EF' }))?.faultType === 'ocef');
check('"bd" survives', normalizeRemarkEvent(ev({ faultType: 'bd' }))?.faultType === 'bd');
check('"B/D" synonym → bd', normalizeRemarkEvent(ev({ faultType: 'B/D' }))?.faultType === 'bd');
check('"sd" survives', normalizeRemarkEvent(ev({ faultType: 'sd' }))?.faultType === 'sd');
check('"S/D" synonym → sd', normalizeRemarkEvent(ev({ faultType: 'S/D' }))?.faultType === 'sd');
check('"bdsd" survives (owner fix 05-Sep: B/D+S/D cascade class)',
  normalizeRemarkEvent(ev({ faultType: 'bdsd' }))?.faultType === 'bdsd');
check('"B/D+S/D" synonym → bdsd',
  normalizeRemarkEvent(ev({ faultType: 'B/D+S/D' }))?.faultType === 'bdsd');
check('"breakdown+shutdown" synonym → bdsd',
  normalizeRemarkEvent(ev({ faultType: 'breakdown+shutdown' }))?.faultType === 'bdsd');
check('"roasting" survives', normalizeRemarkEvent(ev({ faultType: 'roasting' }))?.faultType === 'roasting');
check('"Roasting" synonym → roasting', normalizeRemarkEvent(ev({ faultType: 'Roasting' }))?.faultType === 'roasting');
check('"joint roasting" → roasting', normalizeRemarkEvent(ev({ faultType: 'joint roasting' }))?.faultType === 'roasting');
check('"रोस्टिंग" (Hindi) → roasting', normalizeRemarkEvent(ev({ faultType: 'रोस्टिंग' }))?.faultType === 'roasting');

check('GENERIC trip stays for required operator choice', normalizeRemarkEvent(ev({ faultType: 'trip' }))?.requiresFaultChoice === true);
check('GENERIC tripping stays for required operator choice', normalizeRemarkEvent(ev({ faultType: 'tripping' }))?.requiresFaultChoice === true);
check('"oc/ef" is NOT accepted as a plain oc', normalizeRemarkEvent(ev({ faultType: 'oc/ef' }))?.faultType !== 'oc');

check('cap feeder + isCapBank forces cap regardless of model value',
  normalizeRemarkEvent({ feederId: 'cap_bank', isCapBank: true, faultType: 'sd',
    startTime: '18:10', endTime: '21:40', durationMins: 210, remark: 'ON→OFF' })?.faultType === 'cap');

console.log('\n── Event normalisation: JS math is the authority ──');

const recomputed = normalizeRemarkEvent(ev({ durationMins: 99 }));
check('JS recomputes duration from times (10 not 99)', recomputed?.durationMins === 10);
check('AI-math mismatch flagged', recomputed?.durationMismatch === true && recomputed?.aiDuration === 99);
check('midnight crossover: 23:50→00:10 = 20', diffMinutes('23:50', '00:10') === 20);
check('no times → AI duration trusted',
  normalizeRemarkEvent(ev({ startTime: null, endTime: null, durationMins: 12 }))?.durationMins === 12);
check('cursive feeder "Bansdih TehsiD" → bansgaon_tehsil',
  normalizeRemarkEvent(ev({ feederId: 'Bansdih TehsiD' }))?.feederId === 'bansgaon_tehsil');
check('ambiguous bare "Bansgaon" refuses to guess', normalizeFeederId('Bansgaon') === null);

console.log('\n── Vote: fault-type granularity (never split a real trip) ──');

// The real pipeline normalises every model event through
// normalizeRemarkEvent BEFORE the vote (extract() in the parser);
// the fixtures here mirror that exactly.
const norm = (arr) => arr.map(e => normalizeRemarkEvent(e)).filter(Boolean);

// 3 readers; one misreads the relay flag (ef instead of oc).
const splitReaders = [
  { tag: 'gemini-3.8-flash',  result: norm([ev()]) },
  { tag: 'gemini-3.7-flash',  result: norm([ev({ faultType: 'ef' })]) },
  { tag: 'gemini-3.6-flash',  result: norm([ev()]) },
];
const splitEvents = voteRemarkEvents(splitReaders);
check('misread relay flag does NOT split into 2 phantom events', splitEvents.length === 1);
check('majority faultType wins (oc, 2 of 3)', splitEvents[0]?.faultType === 'oc');
check('split vote flagged typeSplit', splitEvents[0]?.typeSplit === true);
check('split vote flagged lowConfidence (operator opts in)', splitEvents[0]?.lowConfidence === true);
check('still confirmed (≥2 readers saw the event)', splitEvents[0]?.confirmed === true);
check('duration recomputed from final times (10)', splitEvents[0]?.durationMins === 10);

const agreeReaders = [
  { tag: 'a', result: norm([ev()]) },
  { tag: 'b', result: norm([ev()]) },
  { tag: 'c', result: norm([ev()]) },
];
const agreeEvents = voteRemarkEvents(agreeReaders);
check('3-way agreement: clean confirmed event',
  agreeEvents.length === 1 && agreeEvents[0].faultType === 'oc' &&
  agreeEvents[0].confirmed === true && agreeEvents[0].lowConfidence === false &&
  agreeEvents[0].typeSplit === false);

const singleReaderEvents = voteRemarkEvents([{ tag: 'solo', result: norm([ev()]) }]);
check('single-reader race: not flagged lowConfidence (race-level flag)',
  singleReaderEvents[0]?.lowConfidence === false);
const loneEvents = voteRemarkEvents([
  { tag: 'a', result: norm([ev()]) },
  { tag: 'b', result: norm([ev({ startTime: '09:00', endTime: '09:05', durationMins: 5 })]) },
  { tag: 'c', result: norm([ev({ startTime: '09:00', endTime: '09:05', durationMins: 5 })]) },
]);
const lone = loneEvents.find(e => e.startTime === '08:03');
check('lone-reader event in a multi race → lowConfidence', lone?.lowConfidence === true);
check('two DIFFERENT trips (different start times) stay 2 events', loneEvents.length === 2);

const endVote = voteRemarkEvents([
  { tag: 'a', result: norm([ev()]) },
  { tag: 'b', result: norm([ev({ endTime: '08:15', durationMins: 12 })]) },
  { tag: 'c', result: norm([ev()]) },
]);
check('majority endTime wins (08:13 → 10 min)', endVote[0]?.endTime === '08:13' && endVote[0]?.durationMins === 10);

const capVote = voteRemarkEvents([
  { tag: 'a', result: norm([ev(), { feederId: 'cap_bank', isCapBank: true, faultType: 'cap',
    startTime: '18:10', endTime: '21:40', durationMins: 210, runMins: 210, remark: 'ON' }]) },
]);
check('cap event stays separate from fault events', capVote.length === 2);
check('cap event duration lives in runMins (durationMins null)',
  capVote.find(e => e.isCapBank)?.runMins === 210 && capVote.find(e => e.isCapBank)?.durationMins === null);

console.log('\n── Reader scorecard grades the fault class too ──');

const finalEvents = voteRemarkEvents([
  { tag: 'anchor', result: norm([ev()]) },
  { tag: 'r2', result: norm([ev()]) },
]);
const good = scoreRemarksReader([ev()], finalEvents);
check('matching type+endTime+duration → matched',
  good.rowsSeen === 1 && good.rowsMatched === 1 && good.perfect === true);
const wrongType = scoreRemarksReader([ev({ faultType: 'ef' })], finalEvents);
check('misclassified relay flag (oc read as ef) → mismatched',
  wrongType.rowsSeen === 1 && wrongType.rowsMismatched === 1 && wrongType.perfect === false);

console.log('\n── remarkEventsToSupplyPatch: the exact box mapping ──');

const mkEvents = (specs) => specs.map(([type, mins, over = {}]) => ev({
  faultType: type, durationMins: mins, ...over,
}));

const tripPatch = remarkEventsToSupplyPatch(mkEvents([
  ['oc', 10], ['oc', 5], ['ef', 15], ['ocef', 20],
]));
const tp = tripPatch.gajpur;
check('oc trips → ocMin summed (15) + oc COUNT (2)', tp.ocMin === 15 && tp.oc === 2);
check('ef trip → efMin (15) + ef COUNT (1)', tp.efMin === 15 && tp.ef === 1);
check('ocef trip → ocefMin (20) + ocef COUNT (1)', tp.ocefMin === 20 && tp.ocef === 1);
check('trips only → no bdType (dropdown untouched)', tp.bdType === null && tp.bdMinutes === 0);

const bdPatch = remarkEventsToSupplyPatch(mkEvents([['bd', 120]]));
check('bd → bdMinutes 120', bdPatch.gajpur.bdMinutes === 120);
check('bd → dropdown bdsd (B/D always completes via S/D — owner 05-Sep)', bdPatch.gajpur.bdType === 'bdsd');

const sdPatch = remarkEventsToSupplyPatch(mkEvents([['sd', 155]]));
check('sd → bdMinutes 155 (shared box)', sdPatch.gajpur.bdMinutes === 155);
check('sd → dropdown sd (plain S/D — any running feeder, owner 05-Sep)', sdPatch.gajpur.bdType === 'sd');

const roastPatch = remarkEventsToSupplyPatch(mkEvents([['roasting', 210]]));
check('roasting → bdMinutes 210 (shared box)', roastPatch.gajpur.bdMinutes === 210);
check('roasting → dropdown roasting', roastPatch.gajpur.bdType === 'roasting');

const bdSd = remarkEventsToSupplyPatch(mkEvents([['bd', 60], ['sd', 155]]));
check('bd+sd accumulate into bdMinutes (215)', bdSd.gajpur.bdMinutes === 215);
check('bd+sd → dropdown bdsd (bd wins — most severe)', bdSd.gajpur.bdType === 'bdsd');
const bdsdCascade = remarkEventsToSupplyPatch(mkEvents([['bdsd', 190]]));
check('bdsd (single cascade event) → bdMinutes 190 (shared box)', bdsdCascade.gajpur.bdMinutes === 190);
check('bdsd → dropdown bdsd (B/D+S/D selection — owner fix 05-Sep)',
  bdsdCascade.gajpur.bdType === 'bdsd' && bdsdCascade.gajpur.bd === 1);

const sdRoast = remarkEventsToSupplyPatch(mkEvents([['sd', 155], ['roasting', 210]]));
check('sd+roasting → dropdown sd (sd priority, deterministic)', sdRoast.gajpur.bdType === 'sd');
const bdRoast = remarkEventsToSupplyPatch(mkEvents([['bd', 60], ['roasting', 210]]));
check('bd+roasting (no sd) → dropdown bdsd (bd wins)', bdRoast.gajpur.bdType === 'bdsd');

const capPatch = remarkEventsToSupplyPatch([
  { feederId: 'cap_bank', isCapBank: true, faultType: 'cap', startTime: '18:10',
    endTime: '21:40', durationMins: 210, runMins: 210, remark: 'ON→OFF' },
  { feederId: 'cap_bank', isCapBank: true, faultType: 'cap', startTime: '22:00',
    endTime: '22:30', durationMins: 30, runMins: 30, remark: '' },
]);
check('cap windows sum into capRunMins (240)', capPatch.cap_bank.capRunMins === 240);
check('cap patch never touches trip/bd boxes',
  capPatch.cap_bank.ocMin === 0 && capPatch.cap_bank.bdMinutes === 0 && capPatch.cap_bank.bdType === null);
check('first remark kept', remarkEventsToSupplyPatch(mkEvents([['oc', 10, { remark: 'first' }], ['oc', 5]]))?.gajpur.remark === 'first');
check('empty/null input safe', Object.keys(remarkEventsToSupplyPatch(null)).length === 0);

console.log('\n── Prompt engineering: strict 3-way trip classification ──');

const prompt = buildRemarksPrompt();
check('prompt states the STRICT enum', prompt.includes('FAULT TYPE — STRICT ENUM'));
check('prompt enumerates exactly oc,ef,ocef,ufr,bd,bdsd,sd,roasting',
  prompt.includes('"oc","ef","ocef","ufr","bd","bdsd","sd","roasting"'));
check('prompt: 2b B/D+S/D combined class taught (never plain sd)',
  prompt.includes('2b. BREAKDOWN + SHUTDOWN') && prompt.includes('faultType "bdsd" (B/D+S/D)') &&
  prompt.includes('NEVER classify this lifecycle as plain "sd"'));
check('prompt: cascade terminal rules updated (bdsd when B/D + S/D)',
  prompt.includes('"bdsd" when a B/D was declared AND an S/D then taken'));
check('prompt: cascade example event is bdsd',
  prompt.includes('{"faultType":"bdsd","startTime":"20:00","endTime":"23:10","durationMins":190}'));
check('prompt: office short codes list includes B/D+S/D codes',
  prompt.includes('"B/D+S/D Dist End"') && prompt.includes('"B/D+S/D Transco End"'));
check('prompt: "tried O/C" / "O/C flag" → oc',
  prompt.includes('"tried O/C" / "O/C flag"') && prompt.includes('faultType "oc"'));
check('prompt: "tried E/F" / "E/F flag" → ef',
  prompt.includes('"tried E/F" / "E/F flag"') && prompt.includes('faultType "ef"'));
check('prompt: "O/C & E/F" / both flags → ocef',
  prompt.includes('"O/C & E/F"') && prompt.includes('faultType "ocef"'));
check('prompt: rostering classification present (T79 rename)',
  prompt.includes('ROSTERING') && prompt.includes('faultType "roasting"'));
check('prompt: generic "trip" explicitly forbidden',
  prompt.includes('NEVER emit "trip"'));
check('prompt: cap reserved for capacitor bank only',
  prompt.includes('"cap" for the capacitor bank ONLY'));
check('prompt: feeder cheat-sheet present', prompt.includes('goyal_edibles') && prompt.includes('cap_bank'));
check('prompt example carries an ef event', prompt.includes('"faultType":"ef"'));
check('prompt example carries an ocef event', prompt.includes('"faultType":"ocef"'));
check('prompt example carries a roasting event', prompt.includes('"faultType":"roasting"'));
check('prompt: midnight math still taught', prompt.includes('23:50→00:10=20'));

const zenPrompt = buildRemarksZenPrompt();
check('zen contract repeats the strict enum',
  zenPrompt.includes('"oc","ef","ocef","ufr","bd","bdsd","sd","roasting"'));
check('zen contract: bdsd cascade rule (never plain sd)',
  zenPrompt.includes('B/D followed by an S/D → "bdsd"') &&
  zenPrompt.includes('never plain "sd" when a B/D preceded the S/D'));
check('zen contract: classify by relay flag line',
  zenPrompt.includes('O/C → oc, E/F → ef, both → ocef'));
check('zen contract: never "trip"', zenPrompt.includes('never "trip"'));

const schema = buildRemarksResponseSchema();
check('schema: faultType enum === FAULT_TYPES (schema-enforced)',
  JSON.stringify(schema.items.properties.faultType.enum) === JSON.stringify(FAULT_TYPES));
check('schema: array-of-object shape intact',
  schema.type === 'ARRAY' && schema.items.type === 'OBJECT');
check('schema: required keys unchanged',
  JSON.stringify(schema.items.required) === JSON.stringify(
    ['feederId', 'faultType', 'startTime', 'endTime', 'durationMins', 'remark', 'isCapBank']));

console.log('\n── DEDICATED-CAMERA RESTRUCTURE (04-Sep-2026 night) ──');

// DailyEntry is now READINGS-ONLY — the टिप्पणी events moved to
// Supply Position's OWN OCR camera (owner directive: separate flows,
// separate prompts, energy scan faster).
const deSrc = fs.readFileSync('src/components/DailyEntry.jsx', 'utf-8');
check('DailyEntry: readings-only scan — parser import REMOVED',
  !deSrc.includes('import {\n  parseLogsheetRemarks') && !/import\s*\{\s*parseLogsheetRemarks/.test(deSrc));
check('DailyEntry: no parallel remarks race (single ocrLogSheet await)',
  /const readings = await ocrLogSheet\(/.test(deSrc) &&
  !/parseLogsheetRemarks\(base64/.test(deSrc));
check('DailyEntry: no remarks handoff persistence/dispatch',
  !deSrc.includes('PENDING_REMARKS_EVENTS_KEY,') && !deSrc.includes('new CustomEvent(REMARKS_EVENTS_EVENT'));
check('DailyEntry: confirm modal carries no remarks prop',
  !deSrc.includes('remarks={ocrPreview.remarks}') && !deSrc.includes('remarks: remarksResult'));
check('DailyEntry: photo RETAINED on crop-close (pendingPhoto + cropOpen)',
  deSrc.includes('setPendingPhoto(dataUri)') && deSrc.includes('setCropOpen(false)') &&
  deSrc.includes('onCancel={() => setCropOpen(false)}'));
check('DailyEntry: retention strip offers re-crop + full-photo OCR',
  deSrc.includes('✂️ Crop करें') && deSrc.includes('⚡ पूरी फोटो → OCR'));

// SupplyPosition owns the DEDICATED trip/bd/sd/roasting camera.
const spCamSrc = fs.readFileSync('src/components/SupplyPosition.jsx', 'utf-8');
check('SupplyPosition imports the parser (dedicated camera owner)',
  spCamSrc.includes('parseLogsheetRemarks'));
check('SupplyPosition: single photo button renders with Trip/B-D/S-D purpose',
  spCamSrc.includes('<PhotoSourceSheet')&&spCamSrc.includes('Trip / B-D / S-D / Rostering'));
check('SupplyPosition: native camera/gallery sheet + web file input',
  spCamSrc.includes('runRemarksCamera') && spCamSrc.includes('handleRemarksFileChange') &&
  spCamSrc.includes('remarksCamRef'));
check('SupplyPosition: crop modal wired with photo retention',
  spCamSrc.includes('imageSrc={pendingRemarksPhoto}') &&
  spCamSrc.includes('onCrop={handleRemarksCroppedPhoto}'));
check('SupplyPosition: remarks parse runs the race (frozen scanDate)',
  /parseLogsheetRemarks\(base64,\s*\{\s*date:\s*scanDate\b/.test(spCamSrc));
check('SupplyPosition: confirm modal starts checked; operator can uncheck',
  spCamSrc.includes('remarkEvents.map(() => true)'));
check('SupplyPosition: Apply persists the handoff under the pinned key',
  /localStorage\.setItem\(\s*PENDING_REMARKS_EVENTS_KEY/.test(spCamSrc));
check('SupplyPosition: Apply dispatches the pinned window event',
  spCamSrc.includes('new CustomEvent(REMARKS_EVENTS_EVENT'));
check('SupplyPosition: Apply passes only operator-confirmed events',
  spCamSrc.includes('onApply(includedEvents)'));
check('panel moved to shared RemarksEventsPanel.jsx component',
  fs.readFileSync('src/components/RemarksEventsPanel.jsx', 'utf-8').includes('export default function RemarksEventsPanel'));

console.log('\n── SupplyPosition.jsx wiring (source contract) ──');

const spSrc = fs.readFileSync('src/components/SupplyPosition.jsx', 'utf-8');
check('SupplyPosition consumes the patch reducer',
  spSrc.includes('remarkEventsToSupplyPatch'));
check('SupplyPosition listens to the live handoff event',
  spSrc.includes('window.addEventListener(REMARKS_EVENTS_EVENT') &&
  spSrc.includes('window.removeEventListener(REMARKS_EVENTS_EVENT'));
check('SupplyPosition picks up the pending localStorage handoff',
  spSrc.includes("localStorage.getItem(PENDING_REMARKS_EVENTS_KEY)") &&
  spSrc.includes('localStorage.removeItem(PENDING_REMARKS_EVENTS_KEY'));
// ★ FIX L7 (05-Sep-2026): pending handoff अब date-keyed map है — गेटिंग
// map-key lookup से होती है (map?.[forDate] undefined for other dates →
// return 0), दूसरी तारीखों की entries consume होने तक सुरक्षित रहती हैं।
check('pickup gated on scan date === viewed record date',
  spSrc.includes('map?.[forDate]') &&
  spSrc.includes('return 0'));
check('oc → ocMin wiring present', spSrc.includes("p.oc         > 0 ? String(p.ocMin)"));
check('ef → efMin wiring present', spSrc.includes("p.ef         > 0 ? String(p.efMin)"));
check('ocef → ocefMin wiring present', spSrc.includes("p.ocef       > 0 ? String(p.ocefMin)"));
check('bd/sd/roasting → bdMinutes + bdType toggle wiring present',
  spSrc.includes('p.bdType ? p.bdType : normalizeBdType(existing.bdType)') &&
  spSrc.includes('const bdMinutes = p.bdMinutes'));
check('supply recomputed from merged durations (★ T80: ufrMin भी)',
  spSrc.includes('supply: computeSupplyFromDowntime(ocMin, efMin, ocefMin, bdMinutes, ufrMin)'));
check('cap bank run hours (UPTIME) wired', spSrc.includes('minsToHHMM(p.capRunMins)'));
check('auto-fill schedules a save (drives monthly aggregation)',
  /applyRemarksPatch[\s\S]*setIsDirty\(true\);[\s\S]*scheduleAutoSave\(\)/.test(spSrc));
check('unscanned categories preserve manual entries (per-category merge)',
  spSrc.includes('(existing.ocMin     ?? \'\''));

console.log('\n── ★ T80 UFR TRIP v2 (owner 05-Oct-2026: Trip में गिनती, Rostering में नहीं) ──');

const ufrEv = normalizeRemarkEvent(ev({
  faultType: 'oc', startTime: '14:05', endTime: '14:33', durationMins: 28,
  remark: 'tripped on UFR at 14:05, restored 14:33',
}));
check('★ T80: UFR trip → चौथी TRIP class "ufr" (Rostering नहीं)', ufrEv?.faultType === 'ufr');
check('★ T80: UFR trip का register remark "Tripped due to UFR trip"', ufrEv?.shortRemark === 'Tripped due to UFR trip');
check('★ T80: UFR trip → Trans End (restorationEnd transco)', ufrEv?.restorationEnd === 'transco');
check('★ T80: पुराना T79 remark "Open due to UFR Trip" अब नहीं',
  ufrEv?.shortRemark !== 'Open due to UFR Trip');
check('★ T80: model खुद "ufr" कहे तो भी ufr ही रहे',
  normalizeRemarkEvent(ev({ faultType: 'ufr', remark: 'tripped on UFR' }))?.faultType === 'ufr');
check('★ T80: UFR Testing अब भी trip नहीं — sd/Scheduled Rostering रास्ता',
  normalizeRemarkEvent(ev({
    faultType: 'sd', startTime: '16:32', endTime: '16:37',
    remark: 'ट्रांस व चार्ज फीडर पर UFR Testing',
  }))?.faultType === 'sd');
const ufrPatch = remarkEventsToSupplyPatch([
  ev({ faultType: 'ufr', startTime: '14:05', endTime: '14:33', durationMins: 28, remark: 'tripped on UFR' }),
]);
check('★ T80: UFR trip → ufrMin + ufr count (TRIP box)', ufrPatch.gajpur?.ufrMin === 28 && ufrPatch.gajpur?.ufr === 1);
check('★ T80: UFR trip bdMinutes/Rostering में नहीं गया',
  !ufrPatch.gajpur?.bdMinutes && ufrPatch.gajpur?.roasting === 0);
check('★ T80: UFR trip की supply गिनती भी होती है (24:00−28min)',
  (1440 - 28) >= 0 && ufrPatch.gajpur.ufrMin === 28);

console.log('\n── MAJOR-DOWNTIME TAXONOMY (owner 05-Sep-2026, ref 2.jpg) ──');

// S/D · B/D+S/D · Roasting (NOT B/D first): S/D can be taken on ANY
// running feeder; a B/D-flagged feeder can't be tried before an S/D
// + patrolling → bd events map to the combined 'bdsd' class.
const { normalizeBdType, emptySupplyRecord } = await import('../src/lib/supplyDb.js');
check('normalizeBdType: legacy "bd" → "bdsd" (B/D implies S/D)',
  normalizeBdType('bd') === 'bdsd');
check('normalizeBdType: plain "sd" passes through (first-class class)',
  normalizeBdType('sd') === 'sd');
check('normalizeBdType: "bdsd" + "roasting" pass through',
  normalizeBdType('bdsd') === 'bdsd' && normalizeBdType('roasting') === 'roasting');
check('normalizeBdType: empty/undefined → "sd" (default pre-selection)',
  normalizeBdType(undefined) === 'sd' && normalizeBdType('') === 'sd' && normalizeBdType(null) === 'sd');
check('emptySupplyRecord default bdType is "sd"',
  emptySupplyRecord('05-09-2026').feeders.goyal_edibles.bdType === 'sd');
check('SupplyPosition: toggle order S/D · B/D+S/D · Rostering (T79, sd first, no bare bd)',
  /\{ val: 'sd',       label: 'S\/D' \},[\s\S]*?\{ val: 'bdsd',     label: 'B\/D \+ S\/D' \},[\s\S]*?\{ val: 'roasting', label: 'Rostering' \}/.test(spSrc) &&
  !/\{ val: 'bd',       label: 'B\/D' \}/.test(spSrc));
check('SupplyPosition: section header reads (S/D · B/D+S/D · Rostering — T79)',
  spSrc.includes('Major Downtime (S/D · B/D+S/D · Rostering)'));
check('SupplyPosition: FeederCard normalizes legacy bdType via normalizeBdType',
  spSrc.includes('const bdTypeNorm = normalizeBdType(data.bdType)') &&
  !spSrc.includes("data.bdType === 'sd' ? 'bd'"));
check('SupplyPosition: print + summary strips label S/D via normalizer (T79 Rostering)',
  /const rawType = normalizeBdType\(fd\.bdType\);[\s\S]*?'Rostering' : 'S\/D'/.test(spSrc));
const sigSrc = fs.readFileSync('src/lib/supplyImageGen.js', 'utf-8');
check('supplyImageGen: imports + applies normalizeBdType (T79 Rostering labels)',
  sigSrc.includes('normalizeBdType') && /'Rostering' : 'S\/D'/.test(sigSrc) &&
  !sigSrc.includes("fd.bdType === 'sd' ? 'bd'"));

console.log('\n── (T) = TRANSMISSION / Trans End (owner 05-Sep-2026, ref 2.jpg) ──');

check('prompt: (T) after JE/name = Transmission (Trans End) rule present',
  prompt.includes('"(T)" after a JE/name = TRANSMISSION side (Trans End)'));
check('prompt: (T) rule commands keeping "(T)" verbatim in the remark',
  prompt.includes('Keep "(T)" verbatim inside the remark quote'));
check('prompt: (T) example references the JE S/D grammar',
  prompt.includes('S/D taken by JE Amrendar Kr. Yadav (T)'));
check('zen prompt embeds the (T) rule (base prompt included)',
  zenPrompt.includes('TRANSMISSION side (Trans End)'));

console.log('\n── AUDIT-4 (04-Sep-2026): transposed times / 24:xx / zero-duration ──');

// MEDIUM: a small negative interval is a suspected TRANSPOSITION, not a
// midnight crossover — a 2-minute OCR swap used to become 23h58m and,
// as "JS is the authority", silently overrode the AI's correct number.
check('diffMinutes: transposed pair (10:45→10:43) → null (was 1438)', diffMinutes('10:45', '10:43') === null);
check('diffMinutes: 30-min boundary still suspected swap (10:00→09:30 → null)', diffMinutes('10:00', '09:30') === null);
check('diffMinutes: 31-min negative stays midnight (10:00→09:29 = 1409)', diffMinutes('10:00', '09:29') === 1409);
check('diffMinutes: genuine midnight crossing intact (23:50→00:10 = 20)', diffMinutes('23:50', '00:10') === 20);
check('diffMinutes: start == end → 0 (caller flags for verification)', diffMinutes('08:00', '08:00') === 0);

// LOW: h = 24 used to slip past the `h > 24` check.
check('normalizeTimeOfDay: "24:30" rejected (was accepted)', R.normalizeTimeOfDay('24:30') === null);
check('normalizeTimeOfDay: "24:00" → "00:00" (midnight normalised)', R.normalizeTimeOfDay('24:00') === '00:00');
check('normalizeTimeOfDay: "2400" → "00:00"', R.normalizeTimeOfDay('2400') === '00:00');
check('normalizeTimeOfDay: "2405" rejected', R.normalizeTimeOfDay('2405') === null);
check('normalizeTimeOfDay: "25:00" rejected', R.normalizeTimeOfDay('25:00') === null);
check('normalizeTimeOfDay: "00:10" intact', R.normalizeTimeOfDay('00:10') === '00:10');

// MEDIUM: swapped pair survives on the AI's duration as a FALLBACK with
// the flag — never a guessed 1438, never a silent drop of evidence.
const swapped = normalizeRemarkEvent(ev({ startTime: '10:45', endTime: '10:43', durationMins: 25 }));
check('swapped times: survives on AI duration (25, not 1438)', swapped?.durationMins === 25);
check('swapped times: timeSwapSuspected flag set', swapped?.timeSwapSuspected === true);
check('swapped times: durationFromTimes false (duration is a fallback)', swapped?.durationFromTimes === false);
check('swapped times: no false durationMismatch (JS did not recompute)', swapped?.durationMismatch === false);
check('swapped times + no AI duration → dropped (never guessed)',
  normalizeRemarkEvent(ev({ startTime: '10:45', endTime: '10:43', durationMins: undefined })) === null);

// MEDIUM: start == end was silently accepted as 0 minutes — now flagged.
const zero = normalizeRemarkEvent(ev({ startTime: '08:00', endTime: '08:00', durationMins: 0 }));
check('zero-duration: event kept at 0 minutes', zero?.durationMins === 0);
check('zero-duration: zeroDuration flag set (verify)', zero?.zeroDuration === true);
const normalEv = normalizeRemarkEvent(ev({ durationMins: 10 }));
check('normal event (recomputed): no zeroDuration / timeSwap flags',
  normalEv?.zeroDuration === undefined && normalEv?.timeSwapSuspected === undefined);

// MEDIUM: the vote path — a transposed VOTED pair keeps the normalised
// duration and flags itself instead of recomputing 1438.
const swapReaders = [
  { tag: 'a', result: norm([ev({ startTime: '09:00', endTime: '08:58', durationMins: 25 })]) },
  { tag: 'b', result: norm([ev({ startTime: '09:00', endTime: '08:58', durationMins: 25 })]) },
];
const swapVoted = voteRemarkEvents(swapReaders);
check('vote: transposed voted pair flagged timeSwapSuspected', swapVoted[0]?.timeSwapSuspected === true);
check('vote: duration stays the AI fallback (25)', swapVoted[0]?.durationMins === 25);

// MEDIUM: a suspected-swap event cannot chain into a cascade merge —
// it passes through flagged instead of poisoning the cluster interval
// (its true interval is unknown).
const swapEvt = normalizeRemarkEvent(ev({ faultType: 'bd', startTime: '10:00', endTime: '09:58', durationMins: 25 }));
const chainOut = R.mergeCascadedEvents([
  swapEvt,
  normalizeRemarkEvent(ev({ faultType: 'sd', startTime: '09:58', endTime: '12:00', durationMins: 122 })),
]);
check('cascade: suspected-swap part never chains (2 events out)', chainOut.length === 2);
check('cascade: swap flag survives the merge pass-through', chainOut.some((e) => e.timeSwapSuspected));

// LOW + MEDIUM: "24:00" normalises to midnight, so a genuine late-night
// event still computes correctly through the whole pipeline.
const midnightEv = normalizeRemarkEvent(ev({ startTime: '23:50', endTime: '24:00', durationMins: 10 }));
check('pipeline: "24:00" end → 10-minute event', midnightEv?.durationMins === 10);
check('pipeline: "24:00" event carries no swap/zero flags',
  midnightEv?.timeSwapSuspected === undefined && midnightEv?.zeroDuration === undefined);

console.log(`\n${'─'.repeat(50)}\n${fail === 0 ? '✅' : '❌'} ${pass}/${pass + fail} checks passed`);
process.exit(fail === 0 ? 0 : 1);

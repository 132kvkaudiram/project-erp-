// REMARKS EDGE-CASE CONTRACT TESTS (04-Sep-2026 evening)
// Pins the owner's 4 Strict Directives from the fresh logsheet
// review (photos WA0144/46/48/49/50):
//   D1 BILINGUAL NLP   — Hindi/Devanagari mixed with English; बजे =
//                        Hrs/Time, खोला गया = Opened/Tripped, लगाया
//                        गया / चार्ज किया गया = Closed/Hold on.
//   D2 MULTI-FEEDER    — one time entry listing several feeders →
//                        ONE JSON object PER feeder, same times.
//   D3 WEATHER & UFR   — तेज हवा व वर्षा / आंधी → "Emergency
//                        Rostering"; UFR Testing → "Scheduled
//                        Rostering" (outageType, schema-enum'd).
//   D4 CASCADING       — Trip → tried again (B/D) → S/D taken →
//                        S/D returned = ONE continuous event from
//                        the INITIAL trip to the FINAL restoration.
// Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_remarks_edgecases.mjs
import assert from 'node:assert';
import fs from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const R = await import('../src/lib/remarksParser.js');
const {
  OUTAGE_TYPES,
  normalizeOutageType,
  detectOutageTypeFromText,
  normalizeRemarkEvent,
  normalizeRemarkEvents,
  explodeMultiFeederEvent,
  mergeCascadedEvents,
  voteRemarkEvents,
  scoreRemarksReader,
  remarkEventsToSupplyPatch,
  buildRemarksPrompt,
  buildRemarksZenPrompt,
  buildRemarksResponseSchema,
} = R;

console.log('\n── D1: Bilingual outage-cause detection (Hindi + English) ──');

check('OUTAGE_TYPES pinned to the two rostering causes',
  JSON.stringify(OUTAGE_TYPES) === JSON.stringify(['Emergency Rostering', 'Scheduled Rostering']));

check('D1+D3: "तेज हवा व वर्षा के कारण खोला गया" → Emergency Rostering',
  detectOutageTypeFromText('तेज हवा व वर्षा के कारण खोला गया') === 'Emergency Rostering');
check('D3: "आंधी" → Emergency Rostering',
  detectOutageTypeFromText('आंधी आई थी') === 'Emergency Rostering');
check('D3: cursive "havy rain and wind" (model misread spelling) → Emergency Rostering',
  detectOutageTypeFromText('S/D taken to havy Rain and wind') === 'Emergency Rostering');
check('D3: plain English "heavy rain" → Emergency Rostering',
  detectOutageTypeFromText('feeder S/D due to heavy rain') === 'Emergency Rostering');
check('D3: "UFR Testing" → Scheduled Rostering',
  detectOutageTypeFromText('UFR Testing की गई') === 'Scheduled Rostering');
check('D3: bare "ufr" word → Scheduled Rostering',
  detectOutageTypeFromText('checked under ufr') === 'Scheduled Rostering');
check('D3: UFR beats weather when both appear',
  detectOutageTypeFromText('UFR testing during तेज हवा व वर्षा') === 'Scheduled Rostering');
check('D3: technical remark → null (never a rostering guess)',
  detectOutageTypeFromText('tried O/C hold on') === null);
check('D3: empty remark → null', detectOutageTypeFromText('') === null);

check('D3: normalizeOutageType canonical value passes',
  normalizeOutageType('Emergency Rostering') === 'Emergency Rostering');
check('D3: normalizeOutageType synonym "storm" → Emergency Rostering',
  normalizeOutageType('storm') === 'Emergency Rostering');
check('D3: normalizeOutageType synonym "ufr testing" → Scheduled Rostering',
  normalizeOutageType('ufr testing') === 'Scheduled Rostering');
check('D3: normalizeOutageType junk → null (never free-text)',
  normalizeOutageType('vandavasi cause') === null);
check('D3: normalizeOutageType absent → null', normalizeOutageType(null) === null);

console.log('\n── D1+D3: event normalisation carries the cause ──');

const ev = (over = {}) => ({
  feederId: 'gajpur', faultType: 'sd', startTime: '16:20', endTime: '17:40',
  durationMins: 80, remark: 'S/D taken', isCapBank: false, ...over,
});

check('event keeps model-emitted outageType',
  normalizeRemarkEvent(ev({ outageType: 'Emergency Rostering' }))?.outageType === 'Emergency Rostering');
check('event back-fills outageType from the Hindi remark when the field is missing',
  normalizeRemarkEvent(ev({ remark: 'तेज हवा व वर्षा के कारण खोला गया' }))?.outageType === 'Emergency Rostering');
check('event back-fills Scheduled Rostering from "UFR Testing" remark',
  normalizeRemarkEvent(ev({ remark: 'UFR Testing on feeder' }))?.outageType === 'Scheduled Rostering');
check('normal technical event → outageType null',
  normalizeRemarkEvent(ev())?.outageType === null);
check('schema-enum junk outageType is dropped to null, event survives',
  normalizeRemarkEvent(ev({ outageType: 'Mystery Cause', remark: 'S/D' }))?.outageType === null);
check('cap-bank events never carry an outageType (uptime, not an outage)',
  normalizeRemarkEvent({
    feederId: 'cap_bank', isCapBank: true, faultType: 'cap',
    startTime: '18:10', endTime: '21:40', durationMins: 210,
    remark: 'UFR Testing व तेज हवा', // extreme fixture: causes present
  })?.outageType === null);

console.log('\n── D3: rostered outage with NO relay flag is S/D-class, not dropped ──');

const rosterOnly = normalizeRemarkEvent({
  feederId: 'gajpur', // NO faultType at all — weather cause only
  startTime: '16:20', endTime: '17:40', durationMins: 80,
  remark: 'तेज हवा व वर्षा के कारण खोला गया', isCapBank: false,
});
check('weather-caused opening (no relay flag) survives as faultType "sd"',
  rosterOnly?.faultType === 'sd');
check('...and carries Emergency Rostering', rosterOnly?.outageType === 'Emergency Rostering');
check('generic trip with missing flag requires operator classification',
  normalizeRemarkEvent({
    feederId: 'gajpur', startTime: '16:20', endTime: '17:40',
    durationMins: 80, remark: 'tripped', isCapBank: false,
  })?.requiresFaultChoice === true);

console.log('\n── D2: multi-feeder explosion (one-to-many) ──');

const multi = {
  feederId: 'gajpur + bansgaon_tehsil + bansgaon_1st + unwal',
  faultType: 'sd', outageType: 'Emergency Rostering',
  startTime: '16:20', endTime: '17:40', durationMins: 80,
  remark: '16:20 बजे 33 के० फिडर खोला गया', isCapBank: false,
};
const exploded = explodeMultiFeederEvent(multi);
check('D2: "+-joined" 4-feeder string explodes to 4 events', exploded.length === 4);
check('D2: every exploded event has a canonical feederId',
  ['gajpur', 'bansgaon_tehsil', 'bansgaon_1st', 'unwal'].every(id => exploded.some(e => e.feederId === id)));
check('D2: all exploded events share the SAME startTime',
  exploded.every(e => e.startTime === '16:20'));
check('D2: all exploded events share the SAME endTime',
  exploded.every(e => e.endTime === '17:40'));
check('D2: all exploded events share the SAME durationMins',
  exploded.every(e => e.durationMins === 80));
check('D2: exploded events keep the shared remark + outageType',
  exploded.every(e => e.remark === multi.remark && e.outageType === 'Emergency Rostering'));

check('D2: array feederId explodes one-per-feeder',
  explodeMultiFeederEvent({ ...multi, feederId: ['Gajpur', 'Unwal'] }).length === 2);
check('D2: feederIds array (plural key) explodes too',
  explodeMultiFeederEvent({ ...multi, feederId: undefined, feederIds: ['Gajpur', 'Unwal'] }).length === 2);
check('D2: comma-joined string explodes',
  explodeMultiFeederEvent({ ...multi, feederId: 'Gajpur, Unwal' }).length === 2);
check('D2: single feeder passes through with canonical id',
  explodeMultiFeederEvent({ ...multi, feederId: 'गजपुर' })[0].feederId === 'gajpur');
check('D2: single unresolved feeder passes through untouched (drop+warn later)',
  explodeMultiFeederEvent({ ...multi, feederId: 'Bansgaon' }).length === 1);

// Ambiguous fragment alongside resolved ones → resolved survives,
// ambiguous fragment kept as its own event → drop+warn downstream.
const ambig = explodeMultiFeederEvent({ ...multi, feederId: 'Gajpur + Bansgaon' });
check('D2: mixed resolved+ambiguous keeps both (never silent)',
  ambig.length === 2 && ambig.some(e => e.feederId === 'gajpur') && ambig.some(e => e.feederId === 'Bansgaon'));

console.log('\n── D2: full pipeline (explode → validate → warn) ──');

const piped = normalizeRemarkEvents([
  { feederId: 'Gajpur, Bansgaon Tehsil, Unwal', faultType: 'sd',
    outageType: 'Emergency Rostering', startTime: '16:20', endTime: '17:40',
    durationMins: 80, remark: 'तेज हवा व वर्षा के कारण खोला गया', isCapBank: false },
  { feederId: 'Not A Feeder', faultType: 'sd', startTime: '10:00', endTime: '10:30',
    durationMins: 30, remark: 'x', isCapBank: false },
]);
check('D2: pipeline explodes the grouped entry to 3 canonical events',
  piped.events.length === 3 && piped.events.every(e => e.faultType === 'sd' && e.durationMins === 80));
check('D2: pipeline events all rostering-class',
  piped.events.every(e => e.outageType === 'Emergency Rostering'));
check('D2: unresolved fragment drops with a warning (never silent)',
  piped.warnings.length === 1 && piped.warnings[0].startsWith('DROPPED unusable event'));
check('D2: malformed event envelope → null (invalid JSON contract)',
  normalizeRemarkEvents({ events: 'not an array' }) === null);
check('D2: JSON-object provider event envelope accepted',
  normalizeRemarkEvents({ events: [] }).events.length === 0);
check('D2: empty array reply → 0 events, 0 warnings',
  (() => { const n = normalizeRemarkEvents([]); return n.events.length === 0 && n.warnings.length === 0; })());

console.log('\n── D4: cascading-fault lifecycle merge ──');

// The owner's exact example: Tripped 20:00 → tried & tripped again
// 20:15 (flagged B/D) → S/D taken 21:05 → S/D returned 23:10.
const cascadeFrags = [
  { feederId: 'gajpur', faultType: 'oc', startTime: '20:00', endTime: '20:15', durationMins: 15, remark: 'tried O/C tripped again' },
  { feederId: 'gajpur', faultType: 'bd', startTime: '20:15', endTime: '23:10', durationMins: 175, remark: 'flagged B/D' },
  { feederId: 'gajpur', faultType: 'sd', startTime: '21:05', endTime: '23:10', durationMins: 125, remark: 'S/D taken, returned 23:10' },
];
const merged = mergeCascadedEvents(cascadeFrags);
check('D4: 3 lifecycle fragments collapse to ONE event', merged.length === 1);
check('D4: startTime = the INITIAL trip 20:00', merged[0].startTime === '20:00');
check('D4: endTime = the FINAL restoration 23:10', merged[0].endTime === '23:10');
check('D4: duration = 190 minutes (ENTIRE continuous outage, JS math)',
  merged[0].durationMins === 190);
check('D4: terminal class is "bdsd" (B/D declared + S/D taken — owner fix 05-Sep: B/D+S/D selection)',
  merged[0].faultType === 'bdsd');
check('D4: merged bdsd event feeds the B/D+S/D short code',
  merged[0].shortRemark === 'B/D+S/D Dist End');
check('D4: merged event carries the cascade flag + parts count',
  merged[0].cascade === true && merged[0].cascadeParts === 3);
check('D4: merged remark joins the lifecycle quotes',
  merged[0].remark.includes('tried O/C') && merged[0].remark.includes('S/D taken'));

/* Owner's live scan 05-Sep-2026 (IMG_20260904_091819, Kauriram):
   08:00 Gajpur tripped O/C → 08:15 tripped again, FLAGGED B/D →
   21:05 S/D taken by JE → 23:10 supply restored. The register row
   is the COMBINED B/D+S/D class (bdsd) — the owner reported the AI
   landing it in the plain S/D box. Both paths must now select
   B/D+S/D: (a) AI fragments → JS cascade merge, (b) AI emits the
   whole lifecycle as one bdsd event. */
console.log('\n── D4: owner live scan (IMG_20260904_091819) — B/D+S/D, never plain S/D ──');
const liveFragments = [
  { feederId: 'gajpur', faultType: 'oc', startTime: '08:00', endTime: '08:15', durationMins: 15, remark: 'tried O/C tripped again' },
  { feederId: 'gajpur', faultType: 'bd', startTime: '08:15', endTime: '21:05', durationMins: 770, remark: 'flagged B/D' },
  { feederId: 'gajpur', faultType: 'sd', startTime: '21:05', endTime: '23:10', durationMins: 125, remark: 'S/D taken by JE, returned 23:10' },
];
const liveMerged = mergeCascadedEvents(liveFragments);
check('live scan: fragments collapse to ONE 08:00→23:10 event (910m)',
  liveMerged.length === 1 && liveMerged[0].startTime === '08:00' &&
  liveMerged[0].endTime === '23:10' && liveMerged[0].durationMins === 910);
check('live scan: merged class is bdsd (B/D+S/D selection)', liveMerged[0].faultType === 'bdsd');
const livePatch = remarkEventsToSupplyPatch(liveMerged);
check('live scan: patch selects the B/D+S/D dropdown, bdMinutes 910',
  livePatch.gajpur.bdType === 'bdsd' && livePatch.gajpur.bdMinutes === 910);
check('live scan: register remark is the B/D+S/D short code',
  livePatch.gajpur.remark === 'B/D+S/D Dist End');

// AI-direct path: the model reads the whole lifecycle and emits
// ONE event with the combined class (as the updated prompt teaches).
const liveDirect = normalizeRemarkEvent({
  feederId: 'gajpur', faultType: 'bdsd', restorationEnd: 'dist',
  startTime: '08:00', endTime: '23:10', durationMins: 910,
  remark: 'tripped 08:00, tried again 08:15 B/D, S/D 21:05, returned 23:10', isCapBank: false,
});
check('live scan (direct): whole-lifecycle bdsd event survives normalisation',
  liveDirect?.faultType === 'bdsd' && liveDirect.durationMins === 910);
check('live scan (direct): short code B/D+S/D Dist End',
  liveDirect?.shortRemark === 'B/D+S/D Dist End');
const liveDirectPatch = remarkEventsToSupplyPatch([liveDirect]);
check('live scan (direct): B/D+S/D dropdown selected (never S/D)',
  liveDirectPatch.gajpur.bdType === 'bdsd' && liveDirectPatch.gajpur.sd === 0);

// Reader disagreement: fragmented reader (bdsd after merge) vs a
// stale reader that read the terminal class as 'sd' — majority of
// the well-read shape wins... with 1-vs-1 both fall in one bucket
// (same feeder+start) and the vote must keep the combined class
// when the fragmented reader's merge says bdsd and the whole-reader
// was TAUGHT bdsd. What must NEVER happen: bdsd evidence lost.
const liveVote = voteRemarkEvents([
  { tag: 'A', result: mergeCascadedEvents(liveFragments) },
  { tag: 'B', result: [normalizeRemarkEvent({
    feederId: 'gajpur', faultType: 'bdsd', startTime: '08:00', endTime: '23:10',
    durationMins: 910, remark: 'full lifecycle B/D then S/D', isCapBank: false })] },
]);
check('live scan: vote keeps ONE event, class bdsd (split-class flag if disagreeing)',
  liveVote.length === 1 && liveVote[0].faultType === 'bdsd');

// Trip + bd only (no S/D) → terminal bd.
const mergedBd = mergeCascadedEvents([
  { feederId: 'gajpur', faultType: 'oc', startTime: '20:00', endTime: '20:15', durationMins: 15, remark: 'a' },
  { feederId: 'gajpur', faultType: 'bd', startTime: '20:15', endTime: '22:00', durationMins: 105, remark: 'b' },
]);
check('D4: trip+bd (no S/D) → terminal class "bd", 20:00→22:00 = 120m',
  mergedBd.length === 1 && mergedBd[0].faultType === 'bd' && mergedBd[0].durationMins === 120);

console.log('\n── D4: what must NOT merge ──');

check('D4: disjoint trip + S/D (feeder held in between) stay separate',
  mergeCascadedEvents([
    { feederId: 'gajpur', faultType: 'oc', startTime: '10:00', endTime: '10:10', durationMins: 10, remark: 'a' },
    { feederId: 'gajpur', faultType: 'sd', startTime: '13:15', endTime: '15:50', durationMins: 155, remark: 'b' },
  ]).length === 2);
check('D4: two separate S/Ds on one feeder stay separate',
  mergeCascadedEvents([
    { feederId: 'gajpur', faultType: 'sd', startTime: '09:00', endTime: '10:00', durationMins: 60, remark: 'a' },
    { feederId: 'gajpur', faultType: 'sd', startTime: '14:00', endTime: '15:00', durationMins: 60, remark: 'b' },
  ]).length === 2);
check('D4: overlapping trips with NO bd-family member stay separate',
  mergeCascadedEvents([
    { feederId: 'gajpur', faultType: 'oc', startTime: '10:00', endTime: '10:30', durationMins: 30, remark: 'a' },
    { feederId: 'gajpur', faultType: 'ef', startTime: '10:15', endTime: '10:45', durationMins: 30, remark: 'b' },
  ]).length === 2);
check('D4: gap > 0 (even 15 min) does NOT merge — a held trip + later S/D is never silently absorbed',
  mergeCascadedEvents([
    { feederId: 'gajpur', faultType: 'oc', startTime: '20:00', endTime: '20:15', durationMins: 15, remark: 'a' },
    { feederId: 'gajpur', faultType: 'sd', startTime: '20:30', endTime: '23:10', durationMins: 160, remark: 'b' },
  ]).length === 2);
check('D4: cap-bank uptime windows NEVER merge (different logic)',
  mergeCascadedEvents([
    { feederId: 'cap_bank', isCapBank: true, faultType: 'cap', startTime: '10:00', endTime: '12:00', runMins: 120, remark: 'a' },
    { feederId: 'cap_bank', isCapBank: true, faultType: 'cap', startTime: '11:00', endTime: '13:00', runMins: 120, remark: 'b' },
  ]).length === 2);
check('D4: multi-feeder exploded events (same times, DIFFERENT feeders) never merge',
  mergeCascadedEvents(exploded.map(e => ({ ...e }))).length === 4);
check('D4: empty / null input is safe',
  mergeCascadedEvents(null).length === 0 && mergeCascadedEvents([]).length === 0);

console.log('\n── D4: midnight-safe cascade ──');

const midnight = mergeCascadedEvents([
  { feederId: 'gajpur', faultType: 'oc', startTime: '23:50', endTime: '00:05', durationMins: 15, remark: 'a' },
  { feederId: 'gajpur', faultType: 'bd', startTime: '00:05', endTime: '00:40', durationMins: 35, remark: 'b' },
]);
check('D4: cascade crossing midnight merges to one 23:50→00:40 = 50m event',
  midnight.length === 1 && midnight[0].durationMins === 50 && midnight[0].startTime === '23:50' && midnight[0].endTime === '00:40');

console.log('\n── D4 + vote: per-reader merge makes fragmented readers agree ──');

// Reader A fragments the lifecycle; reader B reads it whole. The
// per-reader merge (inside extract) lets them vote as ONE bucket.
const fragA = mergeCascadedEvents([
  normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'oc', startTime: '20:00', endTime: '20:15', durationMins: 15, remark: 'tried, tripped again', isCapBank: false }),
  normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'sd', startTime: '20:15', endTime: '23:10', durationMins: 175, remark: 'S/D', isCapBank: false }),
]);
check('D4: fragmented reader collapses to the whole lifecycle before voting',
  fragA.length === 1 && fragA[0].startTime === '20:00' && fragA[0].endTime === '23:10');
const wholeB = [
  normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'sd', startTime: '20:00', endTime: '23:10', durationMins: 190, remark: 'full lifecycle', isCapBank: false }),
];
const votedCascade = voteRemarkEvents([
  { tag: 'gemini-A', result: fragA },
  { tag: 'gemini-B', result: wholeB },
]);
check('D4: fragmented + whole reader → ONE confirmed event (no phantom split)',
  votedCascade.length === 1);
check('D4: the voted event is confirmed by both readers',
  votedCascade[0].confirmed === true && (votedCascade[0].seenBy || []).length === 2);
check('D4: voted duration = 190 (JS math on final times)',
  votedCascade[0].durationMins === 190);

// Post-vote residual merge: each reader saw a DIFFERENT fragment of
// one lifecycle — A/C saw the trip half, B/D saw the S/D half (no
// reader self-fragmented, so per-reader merge had nothing to do).
// The vote confirms BOTH fragments; they touch at 17:40 — the
// residual merge collapses them into the full continuous outage.
const votedResidual = mergeCascadedEvents(voteRemarkEvents([
  { tag: 'A', result: [
    { feederId: 'unwal', faultType: 'oc', startTime: '16:50', endTime: '17:40', durationMins: 50, remark: 'trip', isCapBank: false },
  ]},
  { tag: 'B', result: [
    { feederId: 'unwal', faultType: 'sd', startTime: '17:40', endTime: '19:20', durationMins: 100, remark: 'S/D taken, returned', isCapBank: false },
  ]},
  { tag: 'C', result: [
    { feederId: 'unwal', faultType: 'oc', startTime: '16:50', endTime: '17:40', durationMins: 50, remark: 'trip', isCapBank: false },
  ]},
  { tag: 'D', result: [
    { feederId: 'unwal', faultType: 'sd', startTime: '17:40', endTime: '19:20', durationMins: 100, remark: 'S/D taken, returned', isCapBank: false },
  ]},
]));
check('D4: post-vote residual merge collapses the vote-reassembled touching chain',
  votedResidual.length === 1 && votedResidual[0].startTime === '16:50' &&
  votedResidual[0].endTime === '19:20' && votedResidual[0].cascade === true);
check('D4: residual-merged event stays confirmed (all parts were confirmed)',
  votedResidual[0].confirmed === true);
check('D4: residual-merged duration = 150 (16:50→19:20, JS math)',
  votedResidual[0].durationMins === 150);

// 2-reader tie (one fragmented vs one whole): the vote cannot know
// who is right → typeSplit + lowConfidence → the operator opts in.
// (Honest-ambiguity contract: never silently resolve a tie.)
const tieVoted = mergeCascadedEvents(voteRemarkEvents([
  { tag: 'A', result: [
    { feederId: 'unwal', faultType: 'oc', startTime: '16:50', endTime: '17:00', durationMins: 10, remark: 'trip', isCapBank: false },
  ]},
  { tag: 'B', result: mergeCascadedEvents([
    { feederId: 'unwal', faultType: 'oc', startTime: '16:50', endTime: '17:40', durationMins: 50, remark: 'trip', isCapBank: false },
    { feederId: 'unwal', faultType: 'sd', startTime: '17:40', endTime: '19:20', durationMins: 100, remark: 'S/D', isCapBank: false },
  ])},
]));
check('D4: 2-reader tie stays HONEST — typeSplit + lowConfidence (operator decides)',
  tieVoted.length === 1 && tieVoted[0].lowConfidence === true && tieVoted[0].typeSplit === true);

console.log('\n── D2 + D3 + vote: multi-feeder rostering consensus ──');

const fourFeeders = () => ['gajpur', 'bansgaon_tehsil', 'bansgaon_1st', 'unwal'].map(fid => ({
  feederId: fid, faultType: 'sd', outageType: 'Emergency Rostering',
  startTime: '16:20', endTime: '17:40', durationMins: 80,
  remark: 'तेज हवा व वर्षा के कारण खोला गया', isCapBank: false,
}));
const votedMulti = voteRemarkEvents([
  { tag: 'gemini-A', result: fourFeeders() },
  { tag: 'gemini-B', result: fourFeeders() },
]);
check('D2+D3: 2 readers × 4 split objects → 4 confirmed events',
  votedMulti.length === 4 && votedMulti.every(e => e.confirmed));
check('D2+D3: every feeder keeps the shared 80-minute window',
  votedMulti.every(e => e.durationMins === 80 && e.startTime === '16:20'));
check('D2+D3: every event votes Emergency Rostering',
  votedMulti.every(e => e.outageType === 'Emergency Rostering'));

// Outage-type backfill when only ONE reader sets the field:
const votedBackfill = voteRemarkEvents([
  { tag: 'A', result: [{ feederId: 'unwal', faultType: 'sd', outageType: 'Emergency Rostering', startTime: '16:20', endTime: '17:40', durationMins: 80, remark: 'wind storm', isCapBank: false }] },
  { tag: 'B', result: [{ feederId: 'unwal', faultType: 'sd', startTime: '16:20', endTime: '17:40', durationMins: 80, remark: 'wind storm', isCapBank: false }] },
  { tag: 'C', result: [{ feederId: 'unwal', faultType: 'sd', startTime: '16:20', endTime: '17:40', durationMins: 80, remark: 'wind storm', isCapBank: false }] },
]);
check('D3: majority null + remark carries the cause → backfill wins',
  votedBackfill[0].outageType === 'Emergency Rostering');

console.log('\n── Scoring: outageType is graded (agent report honesty) ──');

const scoreFinal = [{ feederId: 'gajpur', faultType: 'sd', outageType: 'Emergency Rostering', startTime: '16:20', endTime: '17:40', durationMins: 80, remark: 'x', isCapBank: false }];
check('scoring: reader missing the outageType counts as a mismatch',
  scoreRemarksReader([{ feederId: 'gajpur', faultType: 'sd', startTime: '16:20', endTime: '17:40', durationMins: 80, remark: 'x', isCapBank: false }], scoreFinal).rowsMismatched === 1);
check('scoring: reader with the right outageType matches',
  scoreRemarksReader(scoreFinal, scoreFinal).rowsMatched === 1);

console.log('\n── Patch: rostering + cascade land in the right boxes ──');

const patch = remarkEventsToSupplyPatch([
  ...votedMulti,                                 // 4 × sd rostering 80m
  { feederId: 'gajpur', faultType: 'sd', startTime: '20:00', endTime: '23:10', durationMins: 190, remark: 'cascade', isCapBank: false, cascade: true, outageType: null },
]);
check('patch: multi-feeder rostering fills 4 feeders',
  ['gajpur', 'bansgaon_tehsil', 'bansgaon_1st', 'unwal'].every(fid => patch[fid]));
check('patch: unwal (rostering only) → bdMinutes 80, bdType "sd" (plain S/D class, owner 05-Sep)',
  patch.unwal.bdMinutes === 80 && patch.unwal.bdType === 'sd' && patch.unwal.sd === 1);
check('patch: unwal carries the outageType badge metadata',
  patch.unwal.outageType === 'Emergency Rostering');
check('patch: gajpur (rostering 80 + cascade 190) → bdMinutes 270, sd count 2',
  patch.gajpur.bdMinutes === 270 && patch.gajpur.sd === 2);
check('patch: cascade event does NOT add an oc count (never held → not a trip)',
  patch.gajpur.oc === 0);
check('patch: UFR rostering lands in bdMinutes like any sd',
  remarkEventsToSupplyPatch([
    { feederId: 'unwal', faultType: 'sd', outageType: 'Scheduled Rostering', startTime: '16:32', endTime: '16:37', durationMins: 5, remark: 'UFR', isCapBank: false },
  ]).unwal.bdMinutes === 5);

console.log('\n── Prompt engineering: the 4 directives in the system prompt ──');

const prompt = buildRemarksPrompt();
check('D1: prompt commands Devanagari reading + बजे → Hrs/Time',
  prompt.includes('BILINGUAL (HINDI/DEVANAGARI') && prompt.includes('"बजे" = Hrs/Time'));
check('D1: prompt maps खोला गया → Opened/Tripped',
  prompt.includes('"खोला गया / खोल दिया गया" = Opened/Tripped'));
check('D1: prompt maps लगाया गया / चार्ज किया गया → Closed/Hold on',
  prompt.includes('"लगाया गया / चार्ज किया गया / चालू किया गया / होल्ड पर आया" = Closed/Charged/Hold on'));
check('D1: prompt maps वापस हुआ → Returned',
  prompt.includes('"वापस हुआ / वापस दिया गया" = Returned'));
check('D1: prompt has the 10 MVA 1st T/F worked example (TIER35: 40-MVA example retired — 40 MVA T/F की अपनी trip/S-D अब 132kV-skip rule के तहत skip होती है, उसका extract-उदाहरण prompt से हटा)',
  prompt.includes('16:15 बजे 10 MVA 1st T/F का S/D वापस हुआ एवं चार्ज किया गया'));
check('D1: prompt accepts "HH:MM बजे" as a time entry format',
  prompt.includes('"AT-HH:MM" or "HH:MM बजे"'));
check('D1: feeder cheat-sheet exposes Devanagari aliases',
  /gajpur\([^)]*गजपुर/.test(prompt) && /unwal\([^)]*उनवाल/.test(prompt));

check('D2: prompt has the MULTI-FEEDER SPLIT directive',
  prompt.includes('MULTI-FEEDER ENTRIES — SPLIT'));
check('D2: prompt cites the real grouped-feeders example',
  prompt.includes('16:20 बजे 33 के० गजपुर, बासगाँव ट०, बासगाँव ग्रामीण व उनवल फिडर'));
check('D2: prompt demands one object PER feeder with shared times',
  prompt.includes('ONE JSON object PER feeder, all sharing the SAME startTime, endTime and durationMins'));
check('D2: prompt forbids joined feederId strings',
  prompt.includes('NEVER join multiple feeder names in one feederId string'));
check('D2: worked example shows 4 split objects sharing 16:20/17:40',
  (prompt.match(/"startTime":"16:20","endTime":"17:40"/g) || []).length >= 4);

check('D3: prompt maps weather → Emergency Rostering',
  prompt.includes('outageType "Emergency Rostering"') && prompt.includes('तेज हवा व वर्षा'));
check('D3: prompt maps आंधी → Emergency Rostering',
  prompt.includes('"आंधी"'));
check('D3: prompt maps UFR Testing → Scheduled Rostering',
  prompt.includes('UFR Testing" / UFR test → outageType "Scheduled Rostering"'));
check('D3: prompt says omit outageType for technical faults',
  prompt.includes('OMIT the outageType field entirely'));
check('D3: prompt says outageType never replaces faultType',
  prompt.includes('outageType NEVER replaces faultType'));
check('D3: worked example carries both rostering causes',
  prompt.includes('"outageType":"Emergency Rostering"') && prompt.includes('"outageType":"Scheduled Rostering"'));

check('D4: prompt has the CASCADING FAULTS directive',
  prompt.includes('CASCADING FAULTS (Trip → B/D → S/D lifecycle'));
check('D4: prompt pins startTime = INITIAL trip, endTime = final restoration',
  prompt.includes('startTime=T1 (the INITIAL trip), endTime=T4 (final restoration)'));
check('D4: prompt pins the combined-class rule (bdsd when B/D + S/D)',
  prompt.includes('faultType=combined class: "bdsd" when a B/D was declared AND an S/D then taken'));
check('D4: prompt forbids emitting intermediate steps as separate events',
  prompt.includes('NEVER emit the intermediate steps'));
check('D4: prompt has the owner\'s 20:00→23:10 worked example',
  prompt.includes('"startTime":"20:00","endTime":"23:10","durationMins":190'));
check('D4: prompt math examples include 20:00→23:10=190',
  prompt.includes('20:00→23:10=190'));
check('D4: BREAKDOWN rule now starts at the FIRST trip of the episode',
  prompt.includes('startTime=the FIRST trip of that breakdown episode'));

console.log('\n── Zen prompt: directives repeated (no schema enforcement there) ──');

const zen = buildRemarksZenPrompt();
check('zen: outageType contract line present',
  zen.includes('"Emergency Rostering" (weather: तेज हवा व वर्षा/आंधी) or "Scheduled Rostering" (UFR Testing)'));
check('zen: multi-feeder split contract line present',
  zen.includes('ONE time entry listing multiple feeders → ONE object PER feeder'));
check('zen: cascade contract line present',
  zen.includes('Cascading faults (trip → tried again B/D → S/D taken → S/D returned) = ONE event'));
check('zen: bilingual time format contract (बजे)',
  zen.includes('"16:20 बजे" → "16:20"'));

console.log('\n── Schema: outageType enum (Gemini path physically constrained) ──');

const schema = buildRemarksResponseSchema();
const props = schema.items.properties;
check('schema: outageType exists with the 2-value rostering enum',
  JSON.stringify(props.outageType) === JSON.stringify({ type: 'STRING', enum: ['Emergency Rostering', 'Scheduled Rostering'] }));
check('schema: outageType is OPTIONAL (absent = technical fault)',
  !schema.items.required.includes('outageType'));
check('schema: faultType enum now carries bdsd+ufr (9 classes, ★ T80)',
  JSON.stringify(props.faultType.enum) === JSON.stringify(['oc', 'ef', 'ocef', 'ufr', 'bd', 'bdsd', 'sd', 'roasting', 'cap']));
check('schema: core required fields unchanged',
  JSON.stringify(schema.items.required) === JSON.stringify(['feederId', 'faultType', 'startTime', 'endTime', 'durationMins', 'remark', 'isCapBank']));

console.log('\n── Source wiring: pipeline + panel + state handoff ──');

const parserSrc = fs.readFileSync('./src/lib/remarksParser.js', 'utf8');
const dailySrc = fs.readFileSync('./src/components/DailyEntry.jsx', 'utf8');
const supplySrc = fs.readFileSync('./src/components/SupplyPosition.jsx', 'utf8');

check('parser: extract uses the full D2+D4 pipeline (normalizeRemarkEvents)',
  parserSrc.includes('const norm = normalizeRemarkEvents(parsed);'));
check('parser: post-vote residual cascade merge is wired',
  parserSrc.includes('events = mergeCascadedEvents(voted);'));
check('parser: race info reports cascades + rostering counts',
  parserSrc.includes('cascades: cascadesMerged') && parserSrc.includes('rosteringEvents:'));
check('parser: vote log mentions rostering + cascade counts',
  parserSrc.includes('rostering-class') && parserSrc.includes('cascade lifecycle'));
check('parser: patch carries outageType badge metadata',
  parserSrc.includes("if (!p.outageType && ev.outageType) p.outageType = ev.outageType;"));
// The panel moved to its own shared component when the remarks
// camera moved to Supply Position (04-Sep-2026 night).
const panelSrc = fs.readFileSync('./src/components/RemarksEventsPanel.jsx', 'utf-8');
check('Panel (shared component): outage-cause badges rendered (EMG/SCH ROSTER)',
  panelSrc.includes('REMARKS_OUTAGE_BADGES') && panelSrc.includes('EMG ROSTER') && panelSrc.includes('SCH ROSTER'));
check('Panel (shared component): cascade badge rendered with parts count',
  panelSrc.includes('CASCADE_BADGE') && panelSrc.includes('ev.cascadeParts'));
check('Panel (shared component): explainer mentions rostering + cascade (Hindi)',
  panelSrc.includes('EMG/SCH ROSTER = मौसम/UFR वाली आउटेज') && panelSrc.includes('CASCADE = Trip → B/D → S/D'));
check('SupplyPosition: remarks modal starts checked; operator can uncheck',
  supplySrc.includes('remarkEvents.map(() => true)'));
check('SupplyPosition: per-category SET wiring untouched (regression guard)',
  supplySrc.includes('p.oc         > 0 ? String(p.ocMin)') &&
  supplySrc.includes('p.bdMinutes  > 0 ? String(p.bdMinutes)'));

console.log('\n──────────────────────────────────────────────────');
if (fail === 0) console.log(`✅ ${pass}/${pass + fail} checks passed`);
else {
  console.log(`❌ ${pass}/${pass + fail} checks passed — ${fail} FAILED`);
  process.exit(1);
}

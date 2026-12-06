import assert from 'node:assert/strict';
import { validateRemarksTimes, tripsFromRemarksTimeline, excludeTripsInsideComplex } from '../src/lib/remarksTimeGuard.js';

const trip = (startTime, endTime, durationMins, extra = {}) => ({
  feederId: 'unwal', faultType: 'ufr', startTime, endTime, durationMins, ...extra,
});
const events = [trip('17:40', '17:45', 5), trip('17:50', '18:05', 15), trip('18:10', '18:30', 20)];
const timeline = [
  ['17:40', 'trip', .98], ['17:45', 'restore', .96],
  ['17:50', 'trip', .97], ['18:05', 'restore', .95],
  ['18:10', 'trip', .99], ['18:30', 'restore', .98],
];
events.forEach(Object.freeze); timeline.forEach(Object.freeze);
Object.freeze(events); Object.freeze(timeline);
let result = validateRemarksTimes(events, timeline);
assert(result.events.every(event => event.timeEvidenceVerified));
assert.equal(result.events.reduce((sum, event) => sum + event.durationMins, 0), 40);
assert.equal(result.warnings.length, 0);
assert.deepEqual(events.map(event => [event.startTime, event.endTime, event.durationMins]), [
  ['17:40', '17:45', 5], ['17:50', '18:05', 15], ['18:10', '18:30', 20],
]);

const wrong = trip('17:50', '18:10', 20);
result = validateRemarksTimes([wrong], timeline);
assert.equal(result.events[0].endTime, '18:10');
assert.equal(result.events[0].durationMins, 20);
assert.equal(result.events[0].suggestedEndTime, '18:05');
assert.equal(result.events[0].timeEvidenceConflict, true);
assert.equal(result.events[0].lowConfidence, true);
assert.equal(result.events[0].timeEvidenceVerified, undefined);
assert.equal(result.warnings.length, 1);

for (const rows of [undefined, [], [['17:50', 'trip', .89], ['18:05', 'restore', .99]], [['17:50', 'trip', .99], ['18:05', 'restore', .89]]]) {
  const checked = validateRemarksTimes([events[1]], rows).events[0];
  assert.equal(checked.timeEvidenceMissing, true);
  assert.equal(checked.lowConfidence, true);
  assert.equal(checked.timeEvidenceVerified, undefined);
}

// Never jump over an ambiguous return or the next trip to find a convenient end.
for (const rows of [
  [['17:50', 'trip', .99], ['17:55', 'restore', .7], ['18:05', 'restore', .99]],
  [['17:50', 'trip', .99], ['18:00', 'trip', .4], ['18:05', 'restore', .99]],
  [['17:50', 'trip', .99], ['17:50', 'trip', .99], ['18:05', 'restore', .99]],
]) assert.equal(validateRemarksTimes([events[1]], rows).events[0].timeEvidenceMissing, true);

const scoped = [
  { time: '17:50', action: 'trip', confidence: 1, feederId: 'unwal' },
  { time: '17:55', action: 'restore', confidence: 1, feederId: 'gajpur' },
  { time: '18:05', action: 'restore', confidence: .9, feederIds: ['unwal', 'bansgaon_tehsil'] },
];
assert.equal(validateRemarksTimes([events[1]], scoped).events[0].timeEvidenceVerified, true);
assert.equal(validateRemarksTimes([events[1]], scoped.map(row => ({ ...row, feederId: 'gajpur', feederIds: undefined }))).events[0].timeEvidenceMissing, true);

const midnight = trip('23:50', '00:05', 15, { faultType: 'oc', lowConfidence: true });
result = validateRemarksTimes([midnight], [['23:50', 'trip', .95], ['00:05', 'restore', .95]]);
assert.equal(result.events[0].timeEvidenceVerified, true);
assert.equal(result.events[0].lowConfidence, true);
assert.equal(result.events[0].durationMins, 15);

const cap = { feederId: 'cap_bank', faultType: 'cap', isCapBank: true, startTime: '18:10', endTime: '21:40', runMins: 210 };
assert.equal(validateRemarksTimes([cap], timeline).events[0], cap);
assert.equal(validateRemarksTimes([cap], [['18:10', 'cap_on', 1], ['21:40', 'cap_off', 1]]).events[0].timeEvidenceVerified, true);
const capConflict = validateRemarksTimes([cap], [['18:10', 'cap_on', 1], ['21:30', 'cap_off', 1]]).events[0];
assert.equal(capConflict.timeEvidenceConflict, true);
assert.equal(capConflict.runMins, 210);
assert.equal(capConflict.endTime, '21:40');

// Other event lifecycles are outside this guard; old evidence must not leak into a recheck.
const shutdown = { ...events[0], faultType: 'bdsd' };
assert.equal(validateRemarksTimes([shutdown], []).events[0], shutdown);
const stale = { ...events[1], timeEvidenceVerified: true, suggestedEndTime: '19:00' };
const rechecked = validateRemarksTimes([stale], []).events[0];
assert.equal(rechecked.timeEvidenceVerified, undefined);
assert.equal(rechecked.suggestedEndTime, undefined);
assert.equal(rechecked.timeEvidenceMissing, true);
assert.deepEqual(validateRemarksTimes(null, null), { events: [], warnings: [] });

const feederIds = ['gajpur', 'bansgaon_tehsil', 'bansgaon_1st', 'unwal'];
// Operator's station convention: first OFF means running from day start.
const firstOff=[['05:00','cap_off',.95,['cap_bank'],null,'Capacitor bank open']];
let carry=tripsFromRemarksTimeline(firstOff);assert.equal(carry.events.length,1);assert.equal(carry.events[0].startTime,'00:00');assert.equal(carry.events[0].runMins,300);assert.equal(carry.events[0].carryInFromMidnight,true);assert.equal(carry.complete,true);
assert.equal(validateRemarksTimes(carry.events,firstOff).events[0].timeEvidenceVerified,true);
assert.equal(tripsFromRemarksTimeline([['05:00','cap_off',.8,['cap_bank']]]).events.length,0);
assert.equal(tripsFromRemarksTimeline([['??:??','cap_on',1,['cap_bank']],...firstOff]).events.length,0,'Unread earlier ON blocks implicit midnight');
assert.equal(tripsFromRemarksTimeline([['05:00','restore',1,['unwal']]]).events.length,0,'Never infer midnight for ordinary feeder return');
assert.equal(tripsFromRemarksTimeline([...firstOff,['06:00','cap_off',1,['cap_bank']]]).events.length,1,'Repeated OFF cannot double-count day-start run');
const explicit = timeline.map(([time, action, confidence]) => [time, action, confidence, feederIds, action === 'trip' ? 'ufr' : null, `${time} ${action === 'trip' ? 'UFR tripped' : 'tried and held'}`]);
explicit.push(['19:00', 'cap_on', .99, ['cap_bank'], 'cap', '19:00 capacitor closed'], ['22:10', 'cap_off', .99, ['cap_bank'], 'cap', '22:10 capacitor opened']);
let built = tripsFromRemarksTimeline(explicit);
assert.equal(built.complete, true);
assert.equal(built.warnings.length, 0);
assert.equal(built.events.length, 13);
for (const feederId of feederIds) {
  const rows = built.events.filter(event => event.feederId === feederId);
  assert.equal(rows.length, 3);
  assert.equal(rows.reduce((sum, event) => sum + event.durationMins, 0), 40);
  assert.deepEqual(rows.map(event => [event.startTime, event.endTime]), [['17:40', '17:45'], ['17:50', '18:05'], ['18:10', '18:30']]);
  assert(rows.every(event => event.remark.includes('UFR tripped') && event.remark.includes('tried and held') && event.timeEvidenceQuotes.length === 2));
}
assert.equal(built.events.find(event => event.isCapBank).runMins, 190);

for (const incomplete of [
  [],
  [['17:40', 'trip', 1, feederIds, 'ufr']],
  [['17:40', 'trip', 1, feederIds, 'ufr'], ['17:45', 'other', 1, feederIds]],
  [['17:40', 'trip', .8, feederIds, 'ufr'], ['17:45', 'restore', 1, feederIds]],
  [['17:40', 'trip', 1, feederIds, 'ufr'], ['17:45', 'restore', .8, feederIds], ['17:50', 'restore', 1, feederIds]],
  [['17:40', 'trip', 1, feederIds, 'ufr'], ['17:42', 'trip', 1, feederIds, 'ufr'], ['17:45', 'restore', 1, feederIds]],
  [['17:40', 'trip', 1, feederIds, 'ufr'], ['??:??', 'trip', 1, feederIds, 'ufr'], ['17:45', 'restore', 1, feederIds]],
  [['17:40', 'trip', 1, feederIds, 'ufr'], ['17:42', 'restore', 1, ['unknown_feeder']], ['17:45', 'restore', 1, feederIds]],
  [['17:40', 'trip', 1, ['UNVAL'], 'ufr'], ['17:45', 'restore', 1, ['UNVAL']]],
  [['17:40', 'trip', 1, [], 'ufr'], ['17:45', 'restore', 1, []]],
  [['17:40', 'trip', 1, feederIds, 'sd'], ['17:45', 'restore', 1, feederIds]],
  [['17:45', 'restore', 1, feederIds]],
]) {
  built = tripsFromRemarksTimeline(incomplete);
  assert.equal(built.complete, false);
  assert.equal(built.events.length, 0);
}

// Even when some pairs are clear, an incomplete timeline cannot replace prior events.
built = tripsFromRemarksTimeline([...explicit, ['23:00', 'trip', 1, ['unwal'], 'oc']]);
assert.equal(built.events.length, 13);
assert.equal(built.complete, false);
assert(built.warnings.some(warning => warning.includes('24:00')));
assert(!built.events.some(event => event.startTime === '23:00'));
built = tripsFromRemarksTimeline([
  { time: '23:50', action: 'trip', confidence: .95, feederIds: ['unwal'], faultType: 'ef', quote: '23:50 E/F trip' },
  { time: '00:05', action: 'restore', confidence: .95, feederIds: ['unwal'], quote: '00:05 tried and held' },
]);
assert.equal(built.complete, true);
assert.equal(built.events[0].durationMins, 15);
assert.equal(built.events[0].endTime, '00:05');

const breakdown = Object.freeze({ feederId: 'unwal', faultType: 'bdsd', startTime: '20:00', endTime: '23:10', durationMins: 190, remark: 'existing B/D then S/D' });
const nested = Object.freeze(trip('20:00', '20:15', 15, { faultType: 'oc' }));
const laterUfr = Object.freeze(trip('23:15', '23:20', 5));
const otherFeeder = Object.freeze(trip('20:00', '20:15', 15, { feederId: 'gajpur' }));
let excluded = excludeTripsInsideComplex([nested, laterUfr, otherFeeder, cap], [breakdown]);
assert.deepEqual(excluded.events, [laterUfr, otherFeeder, cap]);
assert.equal(excluded.warnings.length, 1);
assert.equal(breakdown.durationMins, 190);
assert.equal(breakdown.faultType, 'bdsd');
assert.equal(excluded.events[0], laterUfr);

excluded = excludeTripsInsideComplex([trip('19:50', '20:10', 20)], [breakdown]);
assert.equal(excluded.events.length, 0);
assert(excluded.warnings[0].includes('आंशिक'));
// Endpoints touching alone are separate episodes, not overlapping outages.
assert.equal(excludeTripsInsideComplex([trip('19:55', '20:00', 5), trip('23:10', '23:15', 5)], [breakdown]).events.length, 2);
for (const faultType of ['sd', 'bd', 'roasting']) {
  assert.equal(excludeTripsInsideComplex([nested], [{ ...breakdown, faultType }]).events.length, 0);
}
const wrapped = Object.freeze({ ...breakdown, startTime: '23:40', endTime: '00:40', durationMins: 60 });
assert.equal(excludeTripsInsideComplex([trip('23:50', '00:05', 15), trip('00:10', '00:20', 10)], [wrapped]).events.length, 0);
excluded = excludeTripsInsideComplex([trip('00:30', '00:50', 20)], [wrapped]);
assert.equal(excluded.events.length, 0);
assert(excluded.warnings[0].includes('आंशिक'));
assert.equal(excludeTripsInsideComplex([trip('00:40', '00:50', 10)], [wrapped]).events.length, 1);
assert.equal(excludeTripsInsideComplex([trip('23:50', '00:10', 20)], [{ ...breakdown, startTime: '00:00', endTime: '00:05' }]).events.length, 0);
assert.equal(excludeTripsInsideComplex([nested], [{ ...breakdown, startTime: null }]).events.length, 0);
assert.deepEqual(excludeTripsInsideComplex(null, null), { events: [], warnings: [] });
console.log('PASS: independent literal timing guard; UFR 5+15+20=40 min; wrong restoration held without changing times; missing/ambiguous/low-confidence evidence; feeder scope; midnight; capacitor ON/OFF; stale evidence and immutable inputs.');
console.log('PASS: literal timeline reconstruction; four feeders × three UFR episodes + capacitor = 13 events; 40 min each; no inferred midnight endpoint; pending/ambiguous/missing/unknown feeder rows cannot replace cloud events.');
console.log('PASS: existing S/D and B/D semantics preserved; nested/partial same-feeder trips excluded from double counting; later UFR, other feeders and capacitor retained; touching endpoints and midnight wraps checked.');

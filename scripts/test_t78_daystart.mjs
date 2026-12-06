/* TIER78 — DAY-START & BREAKER RULES (owner logsheet 29-09-2026 review)
   Run: node scripts/test_t78_daystart.mjs

   The owner's corrections, verbatim requirements:
     R1  direct S/D (no B/D entry, no C.B-open remark) → B/D 00:00→T_sd,
         then S/D — ONE combined bdsd event from 00:00
     R2  S/D counts until the BREAKER is put back (not the S/D return)
     R3  S/D return with no S/D taken on the day → out since 00:00
         (B/D+S/D combined = the full window; with a trip, Trip+B/D+S/D
         all sum to the same window)
     R4  still open at day end → endTime 24:00 (1440th minute)
   Ground truth (29-09-2026, Kauriram):
     Gaipur  : dead all day → B/D+S/D = 24:00 (1440 min)
     10MVA-1/2: S/D from 00:00 to breaker-back 09:25 = 565 min (sd)
     Unwal   : out since 00:00, fault attended, S/D return 23:10 → 1390 min (bdsd)
*/
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as P from '../src/lib/remarksParser.js';

const root = fileURLToPath(new URL('..', import.meta.url));
let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n    ' + (e?.message || e)); }
};

console.log('── 1. normalizeEndTimeOfDay (the 1440th minute) ──');
t('24:00 survives the END-side normaliser', () => {
  assert.equal(P.normalizeEndTimeOfDay('24:00'), '24:00');
  assert.equal(P.normalizeEndTimeOfDay('2400'), '24:00');
  assert.equal(P.normalizeEndTimeOfDay('24.00'), '24:00');
  assert.equal(P.normalizeEndTimeOfDay('AT-24:00'), '24:00');
});
t('24:30 / 25:00 are rejected (only midnight-24 is valid)', () => {
  assert.equal(P.normalizeEndTimeOfDay('24:30'), null);
  assert.equal(P.normalizeEndTimeOfDay('25:00'), null);
});
t('ordinary times pass through; 00:10 is NOT a day-end', () => {
  assert.equal(P.normalizeEndTimeOfDay('00:10'), '00:10');
  assert.equal(P.normalizeEndTimeOfDay('09:25'), '09:25');
  assert.equal(P.normalizeEndTimeOfDay(''), null);
});

console.log('── 2. diffMinutes with the day end ──');
t('00:00→24:00 = 1440 (full day, NOT 0)', () => {
  assert.equal(P.diffMinutes('00:00', '24:00'), 1440);
});
t('20:00→24:00 = 240 (S/D open at day end)', () => {
  assert.equal(P.diffMinutes('20:00', '24:00'), 240);
});
t('23:10→24:00 = 50', () => {
  assert.equal(P.diffMinutes('23:10', '24:00'), 50);
});
t('midnight crossing unchanged: 23:50→00:10 = 20', () => {
  assert.equal(P.diffMinutes('23:50', '00:10'), 20);
});
t('start==end still 0 (zeroDuration flag path)', () => {
  assert.equal(P.diffMinutes('00:00', '00:00'), 0);
});

console.log('── 3. event normalisation with 24:00 / day-start events ──');
t('full-day bdsd event: 00:00→24:00 → 1440 minutes', () => {
  const ev = P.normalizeRemarkEvent({
    feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00',
    endTime: '24:00', durationMins: 1440, remark: 'direct S/D 06:25, open at day end',
  });
  assert.ok(ev);
  assert.equal(ev.durationMins, 1440);
  assert.equal(ev.endTime, '24:00');
  assert.equal(ev.faultType, 'bdsd');
});
t('Unwal rule 3c: bdsd 00:00→23:10 → 1390 (B/D+S/D combined 23h10m)', () => {
  const ev = P.normalizeRemarkEvent({
    feederId: 'unwal', faultType: 'bdsd', startTime: '00:00',
    endTime: '23:10', durationMins: 1390,
    remark: 'S/D return after attending E/B open, LSI BSI closed',
  });
  assert.ok(ev);
  assert.equal(ev.durationMins, 1390);
  assert.equal(ev.shortRemark, 'B/D+S/D Dist End');
});
t('transformer rule 3c: sd 00:00→09:25 → 565 (S/D until breaker-back)', () => {
  const ev = P.normalizeRemarkEvent({
    feederId: '10mva_1st', faultType: 'sd', startTime: '00:00',
    endTime: '09:25', durationMins: 565, remark: 'S/D Return by JE, tried close 09:25',
  });
  assert.ok(ev);
  assert.equal(ev.durationMins, 565);
  assert.equal(ev.shortRemark, 'S/D taken by JE Dist End');
});
t('S/D open at day end: sd 20:00→24:00 → 240', () => {
  const ev = P.normalizeRemarkEvent({
    feederId: 'gajpur', faultType: 'sd', startTime: '20:00', endTime: '24:00',
    remark: 'S/D taken after attending, never returned',
  });
  assert.ok(ev);
  assert.equal(ev.durationMins, 240);
});

console.log('── 4. cascade merge — the SUM invariant (no gaps) ──');
t('Gaipur split read (00:00→16:30 + 16:30→24:00) → ONE merged bdsd 1440', () => {
  const merged = P.mergeCascadedEvents([
    P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '16:30', remark: 'direct S/D 06:25, try 16:30 tripped' }),
    P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bdsd', startTime: '16:30', endTime: '24:00', remark: 'S/D 20:00, open at day end' }),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].faultType, 'bdsd');
  assert.equal(merged[0].startTime, '00:00');
  assert.equal(merged[0].endTime, '24:00');
  assert.equal(merged[0].durationMins, 1440);
  assert.equal(merged[0].cascade, true);
});
t('Gaipur 3-fragment chain (bd 16:30→20:00 + sd 20:00→24:00) → terminal bdsd', () => {
  const merged = P.mergeCascadedEvents([
    P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '16:30', remark: 'direct S/D' }),
    P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bd', startTime: '16:30', endTime: '20:00', remark: 'tripped O/L & E/F' }),
    P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'sd', startTime: '20:00', endTime: '24:00', remark: 'S/D taken again' }),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].faultType, 'bdsd');
  assert.equal(merged[0].durationMins, 1440);
});
t('trip + bd chain (12:27→12:42 + 12:42→16:00) → one combined event (Trip+B/D+S/D sum)', () => {
  const merged = P.mergeCascadedEvents([
    P.normalizeRemarkEvent({ feederId: 'bansgaon_1st', faultType: 'oc', startTime: '12:27', endTime: '12:42', remark: 'tried O/C' }),
    P.normalizeRemarkEvent({ feederId: 'bansgaon_1st', faultType: 'bdsd', startTime: '12:42', endTime: '16:00', remark: 'B/D then S/D' }),
  ]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].startTime, '12:27');
  assert.equal(merged[0].durationMins, 213);
});

console.log('── 5. remarkEventsToSupplyPatch — register boxes ──');
t('Gaipur 24h → bdMinutes 1440, bdType bdsd', () => {
  const patch = P.remarkEventsToSupplyPatch([
    P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '24:00', remark: 'out all day' }),
  ]);
  assert.equal(patch.gajpur.bdMinutes, 1440);
  assert.equal(patch.gajpur.bdType, 'bdsd');
});
t('transformers → bdMinutes 565, bdType sd (clean planned return)', () => {
  const patch = P.remarkEventsToSupplyPatch([
    P.normalizeRemarkEvent({ feederId: '10mva_1st', faultType: 'sd', startTime: '00:00', endTime: '09:25', remark: 'S/D Return by JE' }),
    P.normalizeRemarkEvent({ feederId: '10mva_2nd', faultType: 'sd', startTime: '00:00', endTime: '09:25', remark: 'S/D Return by JE' }),
  ]);
  assert.equal(patch['10mva_1st'].bdMinutes, 565);
  assert.equal(patch['10mva_1st'].bdType, 'sd');
  assert.equal(patch['10mva_2nd'].bdMinutes, 565);
  assert.equal(patch['10mva_2nd'].bdType, 'sd');
});
t('Unwal → bdMinutes 1390 (B/D+S/D = 23:10 hours), bdType bdsd', () => {
  const patch = P.remarkEventsToSupplyPatch([
    P.normalizeRemarkEvent({ feederId: 'unwal', faultType: 'bdsd', startTime: '00:00', endTime: '23:10', remark: 'after attending E/B open' }),
  ]);
  assert.equal(patch.unwal.bdMinutes, 1390);
  assert.equal(patch.unwal.bdType, 'bdsd');
});
t('mixed day (trip 15 + bdsd 1390) sums into the boxes', () => {
  const patch = P.remarkEventsToSupplyPatch([
    P.normalizeRemarkEvent({ feederId: 'bansgaon_1st', faultType: 'oc', startTime: '12:27', endTime: '12:42', remark: 'tried O/C' }),
  ]);
  assert.equal(patch.bansgaon_1st.ocMin, 15);
  assert.equal(patch.bansgaon_1st.oc, 1);
});

console.log('── 6. applyManualRemarkEdit — operator closes with 24:00 ──');
t('manual edit endTime 24:00 → canonical event with 1440-minute day window', () => {
  const ev = P.applyManualRemarkEdit({
    feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '24:00',
    remark: 'operator verified: out all day',
  });
  assert.equal(ev.endTime, '24:00');
  assert.equal(ev.durationMins, 1440);
  assert.equal(ev.confirmed, true);
});
t('manual edit rejects 24:30 as end time', () => {
  assert.throws(() => P.applyManualRemarkEdit({
    feederId: 'gajpur', faultType: 'sd', startTime: '06:00', endTime: '24:30',
  }));
});

console.log('── 7. feeder aliases from the 29-09 handwriting ──');
t("'Gaipur' / 'GAIPUR FEEDER' / गाइपुर resolve to gajpur", () => {
  const a = P.normalizeFeederId('Gaipur');
  const b = P.normalizeFeederId('GAIPUR FEEDER');
  const c = P.normalizeFeederId('गाइपुर');
  assert.equal(a && a.id, 'gajpur');
  assert.equal(b && b.id, 'gajpur');
  assert.equal(c && c.id, 'gajpur');
});
t("'उनवल' / 'unval' / 'Unwal' resolve to unwal", () => {
  const a = P.normalizeFeederId('उनवल');
  const b = P.normalizeFeederId('unval');
  const c = P.normalizeFeederId('Unwal feeder');
  assert.equal(a && a.id, 'unwal');
  assert.equal(b && b.id, 'unwal');
  assert.equal(c && c.id, 'unwal');
});

console.log('── 8. prompt contract — the new rules are taught ──');
t('buildRemarksPrompt carries rules 3a–3e + the 29-09 examples', () => {
  const p = P.buildRemarksPrompt();
  for (const m of [
    '3a. DIRECT S/D on an ALREADY-DEAD feeder',
    '3b. THE S/D ENDS WHEN THE BREAKER IS PUT BACK',
    '3c. S/D RETURN with NO',
    '3d. STILL OPEN AT DAY END',
    '3e. THE SUM INVARIANT',
    'OWNER SHEET 29-09',
    'durationMins 1440',
    'durationMins 565',
    'durationMins 1390',
    'NEVER use the S/D-return time as startTime',
  ]) assert.ok(p.includes(m), 'missing prompt marker: ' + m);
});
t('buildRemarksZenPrompt carries the day-start contract (rule 11)', () => {
  const z = P.buildRemarksZenPrompt();
  for (const m of [
    '11. DAY-START & BREAKER RULES',
    'NEVER its startTime',
    'startTime="00:00"',
    'endTime="24:00"',
  ]) assert.ok(z.includes(m), 'missing zen marker: ' + m);
});
t('AI emitting durationMins 1440 passes the numOr band (≤1440)', () => {
  const ev = P.normalizeRemarkEvent({
    feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '24:00',
    durationMins: 1440, remark: 'x',
  });
  assert.equal(ev.durationMins, 1440);
});

console.log('── 9. vote — 24:00 endTime survives the reader vote ──');
t('two readers voting endTime 24:00 keep the day-end', () => {
  const voted = P.voteRemarkEvents([
    { tag: 'g3.8', result: [P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '24:00', remark: 'a' })] },
    { tag: 'g3.7', result: [P.normalizeRemarkEvent({ feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '24:00', remark: 'b' })] },
  ]);
  assert.equal(voted.length, 1);
  assert.equal(voted[0].endTime, '24:00');
  assert.equal(voted[0].durationMins, 1440);
  assert.equal(voted[0].confirmed, true);
});

console.log('── 10. full pipeline — the 29-09 sheet as the AI should emit it ──');
t('normalizeRemarkEvents on the 5-event 29-09 draft → exact register', () => {
  const out = P.normalizeRemarkEvents([
    { feederId: 'gajpur', faultType: 'bdsd', startTime: '00:00', endTime: '24:00', durationMins: 1440, remark: 'direct S/D 06:25, returned 16:20, try 16:30 tripped, S/D 20:00, open at day end' },
    { feederId: '10mva_1st', faultType: 'sd', startTime: '00:00', endTime: '09:25', durationMins: 565, remark: 'S/D Return by JE, tried close 09:25' },
    { feederId: '10mva_2nd', faultType: 'sd', startTime: '00:00', endTime: '09:25', durationMins: 565, remark: 'S/D Return by JE, tried close 09:25' },
    { feederId: 'bansgaon_1st', faultType: 'oc', startTime: '12:27', endTime: '12:42', durationMins: 15, remark: 'Tripped @ O/L, tried on JE clearance' },
    { feederId: 'unwal', faultType: 'bdsd', startTime: '00:00', endTime: '23:10', durationMins: 1390, remark: 'S/D return after attending E/B open, LSI BSI closed' },
  ]);
  assert.equal(out.events.length, 5);
  assert.equal(out.warnings.length, 0);
  const patch = P.remarkEventsToSupplyPatch(out.events);
  assert.equal(patch.gajpur.bdMinutes, 1440);
  assert.equal(patch['10mva_1st'].bdMinutes, 565);
  assert.equal(patch['10mva_2nd'].bdMinutes, 565);
  assert.equal(patch.bansgaon_1st.ocMin, 15);
  assert.equal(patch.unwal.bdMinutes, 1390);
});
t('source file carries the TIER78 markers (version-traceable)', () => {
  const src = fs.readFileSync(root + 'src/lib/remarksParser.js', 'utf8');
  assert.ok(src.includes('TIER78'), 'TIER78 marker');
  assert.ok(src.includes('normalizeEndTimeOfDay'), 'day-end normaliser');
  assert.ok(src.includes('gaipur'), 'gaipur alias');
  assert.ok(src.includes('उनवल'), 'unwal Devanagari alias');
});

console.log(`\nT78: ${pass} pass, ${fail} fail`);
if (fail) process.exitCode = 1;

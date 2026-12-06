// TIER33.1 — BUGFIX ROUND CONTRACT TESTS (05-Sep-2026)
// Owner directive: "जो सभी बग्स है उनको सुधारा जाया जाए पर हर बग के
// सुधार पर पूर्ण ऑडिट" — every fix lands with a guard that pins it,
// then the full battery (build + lint + 17 suites + this file) runs.
//
// Covers (one section per fix, in fix order):
//   BUG-1  live-delivery consumes the pending localStorage entry
//   (BUG-2..6, A1..A3 sections are appended as each fix lands)
//
// Run from the codebase root (BOTH loaders):
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_tier33_1_bugfixes.mjs
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const readSrc = (p) => readFileSync(p, 'utf-8');
const spSrc = readSrc('src/components/SupplyPosition.jsx');

/* ══ BUG-1 — exactly-once live handoff ══════════════════════ */
console.log('\n── BUG-1: live delivery consumes the pending entry ──');
check('BUG-1: dropPendingRemarksEntry helper exists',
  spSrc.includes('const dropPendingRemarksEntry = useCallback'));
check('BUG-1: live listener drops THIS date\'s entry after apply',
  /resyncEventsToGrid\(events,[^;]*\);\s*\n\s*dropPendingRemarksEntry\(scanDate\);/.test(spSrc));
check('BUG-1: drop happens INSIDE the date-match branch (other dates survive)',
  (() => {
    const m = spSrc.match(/if \(!recordDateRef\.current \|\| scanDate !== recordDateRef\.current\) return;[\s\S]{0,600}?dropPendingRemarksEntry\(scanDate\);/);
    return !!m;
  })());
check('BUG-1: drop helper only deletes the forDate key (L7 map preserved)',
  spSrc.includes('delete map[forDate]') &&
  spSrc.includes('Object.prototype.hasOwnProperty.call(map, forDate)'));
check('BUG-1: legacy single-entry shape still read by the drop helper',
  /const dropPendingRemarksEntry[\s\S]{0,700}?legacy single-entry shape/.test(spSrc));
check('BUG-1: mount pickup (consumePendingRemarks) untouched — restart safety',
  spSrc.includes('consumePendingRemarks(record.date)'));
check('BUG-1: Apply still writes the durable localStorage entry (offline fallback intact)',
  spSrc.includes('pendingMap[scanDate] = { events: merged, clearFeeders, at:'));

/* ══ BUG-2 — 🚀 only in the saved-events grid panel ══════════ */
console.log('\n── BUG-2: no pre-Apply push from the OCR confirm modal ──');
const panelSrc = readSrc('src/components/RemarksEventsPanel.jsx');
check('BUG-2: 🚀 button gated behind gridMode in the panel',
  /const gridMode = !showInclude;[\s\S]*\{gridMode && \(\s*<button[\s\S]*?>🚀<\/button>\s*\)}/.test(panelSrc));
check('BUG-2: 📱 bridge helper stays available in both contexts',
  panelSrc.includes('setBridgeEvent(ev)') && !/gridMode && \(\s*<button[\s\S]{0,400}📱/.test(panelSrc));
// The two usage sites: grid panel (showInclude={false} → 🚀 visible)
// and the OCR confirm modal (default showInclude → no 🚀 pre-Apply).
check('BUG-2: grid push-panel site passes showInclude={false}',
  spSrc.includes('showInclude={false}'));
check('BUG-2: grid site wires the push write-back (onPushEventEdited)',
  /onPushEventEdited=\{handlePushEventEdited\}/.test(spSrc));
check('BUG-2: OCR modal site (default showInclude) has no push wiring of its own',
  (() => {
    const modalFn = spSrc.slice(spSrc.indexOf('function RemarksOcrModal'));
    return !modalFn.includes('setPushEvent') && !modalFn.includes('AppSavyVerifyModal');
  })());

/* ══ BUG-3 — ✏️-edited row becomes included ══════════════════ */
console.log('\n── BUG-3: an edited low-confidence row is no longer silently excluded ──');
check('BUG-3: handleEdit sets this row\'s include-flag ON',
  /const handleEdit = \(i, canonicalEv\) => \{[\s\S]{0,900}?setEventsIncluded\(prev => prev\.map\(\(v, j\) => \(j === i \? true : v\)\)\);[\s\S]{0,200}?onRemarksEdit\?\.\(next\);/.test(spSrc));
check('BUG-3: the unticked default for UNREVIEWED low-confidence rows is intact',
  spSrc.includes('remarkEvents.map(ev => !(ev && ev.lowConfidence))'));
check('BUG-3: manual remove still drops the flag (index alignment kept)',
  /const handleRemove = \(i\) => \{[\s\S]{0,300}?setEventsIncluded\(prev => prev\.filter\(\(_, j\) => j !== i\)\);/.test(spSrc));
check('BUG-3: manual add still appends included=true',
  /const handleAdd = \(canonicalEv\) => \{[\s\S]{0,300}?setEventsIncluded\(prev => \[\.\.\.prev, true\]\);/.test(spSrc));

/* ══ BUG-4 — cap↔non-cap feeder switch resets faultType ══════ */
console.log('\n── BUG-4: stuck faultType "cap" on a non-cap feeder ──');
const editorSrc = readSrc('src/components/RemarkEventEditModal.jsx');
check('BUG-4: feeder switch resets stuck "cap" to the default trip class',
  /onChange=\{\(ev\) => \{[\s\S]{0,900}?if \(!nextIsCap && faultType === 'cap'\) setFaultType\('oc'\);[\s\S]{0,300}?\}\}/.test(editorSrc));
check('BUG-4: switch handler looks up the NEXT feeder\'s isCapBank',
  editorSrc.includes('SUPPLY_FEEDERS.find((f) => f.id === nextId)'));
check('BUG-4: legacy guard at open — cap-class only survives on a cap feeder',
  /if \(raw === 'cap' && !initIsCap\) return 'oc';/.test(editorSrc));
check('BUG-4: editor\'s fault select still forces "cap" only for cap banks',
  editorSrc.includes("faultType: isCapBank ? 'cap' : faultType"));
check('BUG-4: FAULT_OPTIONS never lists cap (blank select was the symptom)',
  !/v: 'cap'/.test(editorSrc));

/* ══ BUG-5 — pending-record save fail ≠ push failure ════════ */
console.log('\n── BUG-5: a local pending-record save failure cannot mark a successful push as failed ──');
const verifySrc = readSrc('src/components/AppSavyVerifyModal.jsx');
check('BUG-5: addPending call lives in its OWN try/catch',
  (() => {
    const m = verifySrc.match(/if \(r\.outageSaved && \(r\.pendingRestoration \|\| r\.cancelled\)\) \{([\s\S]{0,1800}?)\n      \}/);
    return !!m && /try \{/.test(m[1]) && /catch \(saveErr\)/.test(m[1]);
  })());
check('BUG-5: save-fail sets a warning flag, never phase/error',
  (() => {
    // The saveErr catch BLOCK itself must not touch phase/error state
    // (the outer catch (e) — push failures — still may).
    const m = verifySrc.match(/catch \(saveErr\) \{([\s\S]{0,400}?)\n\s{8}\}/);
    return !!m && verifySrc.includes('setPendingSaveWarn(true)') &&
      !/setPhase\(|setError\(/.test(m[1]);
  })());
check('BUG-5: done-phase shows the non-blocking amber warning',
  verifySrc.includes('{pendingSaveWarn && (') && /Pending Restorations/.test(verifySrc));
check('BUG-5: push result/phase set BEFORE the pending save (order pinned)',
  /setPhase\(r\.ok \? 'done' : 'error'\);[\s\S]{0,2500}?try \{\s*\n\s*await addPending/.test(verifySrc));

/* ══ BUG-6 — audit3 header run-command matches reality ══════ */
console.log('\n── BUG-6: audit3 suite header documents the loader invocation ──');
const audit3Src = readSrc('scripts/test_audit3_fixes.mjs');
check('BUG-6: header shows BOTH loaders',
  /node --experimental-loader \.\/scripts\/localforage-mock-loader\.mjs[\s\S]{0,120}?--experimental-loader \.\/scripts\/extensionless-loader\.mjs[\s\S]{0,120}?scripts\/test_audit3_fixes\.mjs/.test(audit3Src));
check('BUG-6: no stale bare-node command remains in the header',
  !/^\s*\/\/\s+node scripts\/test_audit3_fixes\.mjs\s*$/m.test(audit3Src));

/* ══ A1 — timed-out racer chains are aborted, not left burning ═ */
console.log('\n── A1: abort propagation for timed-out racers ──');
// Behavioral: the onTimeout hook fires exactly at budget expiry.
const { withTimeout, getFastQuadPlan } = await import('../src/lib/ocr.js');
// ★ Owner rule: model ORDER must never change — pin the exact lineup
// (★ T94 duo race: 3.8→3.1-pro; Tier-2 pro; Tier-3 Muse; Tier-4 MiMo)।
const EXPECTED_QUAD_ORDER = 'gemini-3.8-flash'; /* ★ T99: इकलौता एजेंट — single-anchor */
const EXPECTED_FALLBACK = 'gemini-3.8-flash'; /* ★ T99: retry */
const EXPECTED_LAST_RESORT = 'muse-spark-1.3-contributor-free';
const EXPECTED_EMERGENCY = 'mimo-v2.5-free';
{
  let aborted = false;
  const never = new Promise(() => {}); // a "hanged" racer
  const v = await withTimeout(never, 60, 'a1-behavior', () => { aborted = true; });
  check('A1 (behavior): withTimeout fires onTimeout at budget expiry',
    v === null && aborted === true);
  let hookErr = false;
  try {
    await withTimeout(new Promise(() => {}), 40, 'a1-behavior2', () => { throw new Error('hook boom'); });
  } catch { hookErr = true; }
  check('A1 (behavior): a throwing onTimeout hook never blocks the abstain',
    hookErr === false);
  const fast = await withTimeout(Promise.resolve(7), 500, 'a1-behavior3', () => { aborted = 'should-not-run'; });
  check('A1 (behavior): fast winner — hook NOT fired, value passes',
    fast === 7 && aborted !== 'should-not-run');
}
const ocrSrc = readSrc('src/lib/ocr.js');
const parserSrc = readSrc('src/lib/remarksParser.js');
check('A1: withTimeout has the optional 4th onTimeout arg',
  /export function withTimeout\(promise, ms, label = 'job', onTimeout = null\)/.test(ocrSrc));
check('A1: readings race — दोनों racers each own an AbortController (★ T99: duo-restore पर)',
  /const ac1 = new AbortController\(\);[\s\S]{0,600}?const ac2 = new AbortController\(\);/.test(ocrSrc) &&
  !/const ac3 = new AbortController\(\);/.test(ocrSrc));
check('A1: readings race — हर racer job अपना abort hook जोड़ता है (★ T99 dynamic)',
  /anchorP\.timeoutMs, 'gemini-chain \(anchor\)', \(\) => ac1\.abort\(\)/.test(ocrSrc) &&
  /proP\.timeoutMs,[^\n]*\(\) => ac2\.abort\(\)/.test(ocrSrc) &&
  /const controllers = jobs\.length > 1 \? \[ac1, ac2\] : \[ac1\];/.test(ocrSrc));
check('A1: remarks race — every racer thread aborts through geminiVisionJson (TIER35: window 500→700 — modelChain override ने signal से पहले की lines बढ़ाईं, abort wiring unchanged)',
  /const ac = new AbortController\(\);\s*\n\s*return withTimeout\(\s*\n\s*geminiVisionJson\(base64jpeg, \{[\s\S]{0,700}?signal: ac\.signal,[\s\S]{0,200}?\),\s*\n\s*r\.timeoutMs, `remarks: \$\{r\.tag\}`, \(\) => ac\.abort\(\)/.test(parserSrc));
check('A1: geminiVisionJson accepts signal (chain-level guard at loop head)',
  /preferKey, extract = normalizeReadings, signal = null,/.test(ocrSrc) &&
  /if \(signal\?\.aborted\) \{\s*\n\s*throw Object\.assign\(/.test(ocrSrc));
check('A1: AbortError distinguishes per-attempt timeout vs external abort',
  /if \(e\.name === 'AbortError'\) \{\s*\n[\s\S]{0,400}?if \(signal\?\.aborted\) throw e;/.test(ocrSrc));
check('A1: httpPost forwards the signal to fetch (web path)',
  /externalSignal\.addEventListener\('abort', onExternalAbort\)/.test(ocrSrc) &&
  /if \(externalSignal\) externalSignal\.removeEventListener\('abort', onExternalAbort\);/.test(ocrSrc));
check('A1: native path pre-checks aborted budget before starting an attempt',
  /if \(externalSignal\?\.aborted\) \{\s*\n\s*const err = new Error\('aborted — race budget expired'\);/.test(ocrSrc));
check('A1: BOTH pro-fallback tiers abortable (readings + remarks)',
  /const proAc = new AbortController\(\);[\s\S]{0,700}?\(\) => proAc\.abort\(\)/.test(ocrSrc) &&
  /const proAc = new AbortController\(\);[\s\S]{0,700}?\(\) => proAc\.abort\(\)/.test(parserSrc));
check('A1: key wiring untouched (k1/k2 literals intact — ★ T99 duo-restore door)',
  ocrSrc.includes('context, undefined, k1') && ocrSrc.includes('proP.tag, k2') &&
  parserSrc.includes('preferKey: raceStartKey(i)'));
check('A1: model ORDER unchanged — quad plan + fallback tiers identical',
  (() => {
    const plan = getFastQuadPlan();
    return plan.readers.map(r => r.tag).join('|') === EXPECTED_QUAD_ORDER &&
      plan.fallback.tag === EXPECTED_FALLBACK &&
      plan.lastResort.tag === EXPECTED_LAST_RESORT &&
      plan.emergency.tag === EXPECTED_EMERGENCY;
  })());

/* ══ A2 — remarks events ride the backup (push source) ══════ */
console.log('\n── A2: backup round-trip for the remarks events store ──');
const eventsStore = await import('../src/lib/remarksEventsStore.js');
{
  const D = '28-08-2026';
  const ev = {
    feederId: 'f_33_bansgaon_tehsil', feederName: 'बाँसगाँव तहसील', faultType: 'oc',
    startTime: '10:00', endTime: '10:45', durationMins: 45, source: 'ocr', confirmed: true,
  };
  await eventsStore.saveRemarkEventsForDate(D, [ev], { lastApplyAt: '2026-09-05T00:00:00Z' });
  // round-trip through the A2 helpers
  const dump = await eventsStore.exportRemarksEventsBackup();
  check('A2 (behavior): export carries the saved date', !!dump[D] && Array.isArray(dump[D].events));
  await eventsStore.clearAllRemarkEvents();
  const restored = await eventsStore.importRemarksEventsBackup(dump);
  check('A2 (behavior): restore writes the date back', restored === 1);
  const back = await eventsStore.getRemarkEventsForDate(D);
  check('A2 (behavior): restored event payload intact',
    back?.events?.[0]?.durationMins === 45 && back.events[0].faultType === 'oc');
  // shape guards: foreign/corrupt rows skipped
  const junk = await eventsStore.importRemarksEventsBackup({
    'garbage-key': { events: [] },
    '01-01-2026': 'not-an-object',
    '02-01-2026': { events: 'no-array' },
  });
  check('A2 (behavior): corrupt/foreign rows skipped (0 written)', junk === 0);
  await eventsStore.clearAllRemarkEvents();
}
const dbSrc = readSrc('src/lib/db.js');
const storeSrc = readSrc('src/lib/remarksEventsStore.js');
check('A2: db.js imports the remarks events backup helpers',
  dbSrc.includes('import { exportRemarksEventsBackup, importRemarksEventsBackup }'));
check('A2: exportBackup v3 includes the remarksEvents section',
  /version: 3,[\s\S]{0,700}?remarksEvents,\s*\/\/ \{ 'DD-MM-YYYY'/.test(dbSrc));
check('A2: importBackup restores remarksEvents best-effort',
  /if \(json\.remarksEvents && typeof json\.remarksEvents === 'object'\) \{[\s\S]{0,300}?importRemarksEventsBackup\(json\.remarksEvents\)/.test(dbSrc));
check('A2: old v1/v2 backups import cleanly (no hard version gate)',
  !/json\.version\s*!==?\s*3/.test(dbSrc));

/* ══ A3 — geo-gate ≠ invalid key (verifyGeminiKey) ══════════ */
console.log('\n── A3: verifyGeminiKey no longer mislabels the geo-gate ──');
{
  const realFetch = globalThis.fetch;
  const fake = (status, msg) => async () => ({
    ok: false, status,
    text: async () => JSON.stringify({ error: { message: msg } }),
    json: async () => ({}),
  });
  const { verifyGeminiKey } = await import('../src/lib/ocr.js');
  globalThis.fetch = fake(400, 'User location is not supported for the API use.');
  const geo = await verifyGeminiKey('AQ.test-geo-gated-key');
  check('A3 (behavior): geo-gated 400 → key VALID + location note',
    geo.ok === true && /location/i.test(geo.message) && !geo.message.includes('गलत'));
  globalThis.fetch = fake(403, 'Location is not supported for this API key.');
  const geo403 = await verifyGeminiKey('AQ.test-geo-403');
  check('A3 (behavior): geo-gated 403 → also valid (auth passed first)',
    geo403.ok === true && /location/i.test(geo403.message));
  globalThis.fetch = fake(400, 'API key not valid. Please pass a valid API key.');
  const bad = await verifyGeminiKey('AQ.genuinely-bad-key');
  check('A3 (behavior): a genuinely invalid key is still rejected',
    bad.ok === false && bad.message.includes('गलत'));
  globalThis.fetch = realFetch;
}
check('A3: source pins the geo-detection before the bad-key verdict',
  /if \(\/location is not supported\/i\.test\(errText\)\) \{[\s\S]{0,400}?return \{\s*\n\s*ok: true,/.test(ocrSrc));
check('A3: the 429 quota verdict untouched',
  ocrSrc.includes("if (response.status === 429) return { ok: true, message: '✅ Key valid (quota खत्म, बाद में try करें)' };"));

/* ══ RESULT ════════════════════════════════════════════════ */
console.log('\n══════════════════════════════════════');
console.log(fail === 0
  ? `✅ ${pass}/${pass + fail} checks passed`
  : `❌ ${pass}/${pass + fail} checks passed — ${fail} FAILED`);
process.exit(fail ? 1 : 0);

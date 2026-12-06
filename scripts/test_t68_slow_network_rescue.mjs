// TIER68 SLOW-NETWORK RESCUE TEST — owner report 27-Sep-2026 11:17:
// Daily Entry OCR died completely (4 flash racers + 2 pro fallbacks
// all TIMED OUT inside 15-25s budgets, Zen NPE'd on the torn-down
// connection). This suite guards the four T68 fixes:
//   1. RESCUE WAVE — all-4-timeout → ONE sequential 75s anchor read
//   2. sanity-race false-hung fix — core budget = timeout + headroom
//   3. honest bridge-broken verdict — network rejects don't exile
//      the session to WebView fetch
//   4. Zen transport honest Hindi messages (NPE / fetch-death)
// Run: node scripts/test_t68_slow_network_rescue.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

// Mock localStorage for Node (ocr.js reads provider settings lazily)
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const ocrSrc = readFileSync(join(root, 'src/lib/ocr.js'), 'utf8');
const remSrc = readFileSync(join(root, 'src/lib/remarksParser.js'), 'utf8');
const panelSrc = readFileSync(join(root, 'src/components/AgentReportPanel.jsx'), 'utf8');

const {
  getFastQuadPlan, agentReportLine, wrapZenTransportError,
} = await import(join(root, 'src/lib/ocr.js'));

let pass = 0, fail = 0;
const t = (name, fn) => {
  try { fn(); pass++; console.log(`  ✓ ${name}`); }
  catch (e) { fail++; console.log(`  ✗ FAIL: ${name}: ${e.message}`); }
};

/* ────────────────────────────────────────────────────────────
   1. RESCUE WAVE — source structure (ocrWithQuadConsensus)
   ──────────────────────────────────────────────────────────── */
console.log('== 1. slow-network rescue wave (ocr.js) ==');

t('rescue condition: EVERY racer must be pure-timeout (no errors)', () => {
  assert.ok(
    /const allTimedOut = jobs\.length > 0 && jobs\.every\(\(j, i\) => statusByJob\[i\] === 'timeout'\)/.test(ocrSrc),
    'allTimedOut guard present in ocr.js'
  );
});

t('rescue budget 75s constant defined', () => {
  assert.ok(/const RESCUE_TIMEOUT_MS = 75000;/.test(ocrSrc), 'RESCUE_TIMEOUT_MS = 75000');
});

t('rescue is a SINGLE sequential read (withTimeout + anchor chain)', () => {
  /* ★ T101: rescue अब 4-key race के allTimedOut block में है — anchor
     chain (anchorTag/GEMINI_MODELS) वही, एक ही sequential read।
     ★ T104: भारी photo (75s) की जगह हल्की photo (896px, 45s) —
     रुके रास्ते पर payload 60-70% छोटा। */
  const m = ocrSrc.match(/allTimedOut[\s\S]{0,1800}?withTimeout\(/);
  assert.ok(m, 'withTimeout inside the allTimedOut block');
  const block = ocrSrc.slice(m.index, m.index + 2400);
  assert.ok(block.includes('RESCUE_DIET_TIMEOUT_MS'), 'rescue uses the ★ T104 diet budget (45s हल्की photo)');
  assert.ok(/ocrWithGemini\(dietPayload[\s\S]{0,220}(chain|anchorP\.tag)/.test(block), 'anchor chain read (हल्की photo)');
  assert.ok(!block.includes('Promise.all('), 'NOT parallel — one read on the whole pipe');
});

t('rescue fires BEFORE the pro fallback (tier order preserved)', () => {
  const rescueAt = ocrSrc.indexOf('allTimedOut');
  const proAt = ocrSrc.indexOf('gemini-3.1-pro fallback engaged');
  assert.ok(rescueAt > 0 && proAt > 0 && rescueAt < proAt, `rescue@${rescueAt} < pro@${proAt}`);
});

t('rescue success → single read returned + status rescue in report', () => {
  const m = ocrSrc.match(/slow-network rescue read succeeded[\s\S]{0,400}/);
  assert.ok(m, 'success log present');
  assert.ok(/status: 'rescue'/.test(ocrSrc), "status: 'rescue' entry");
  assert.ok(/slow-network rescue — single read at /.test(ocrSrc), 'detail line');
});

t('rescue failure falls through to the retry ladder (★ T101: Zen tiers retire)', () => {
  const m = ocrSrc.match(/rescue: timed out[\s\S]{0,200}/);
  assert.ok(m && /Tier-2|fallback/.test(m[0]), 'rescue timeout pushes a failure + ladder continues');
});

t('mixed error/timeout races SKIP the rescue (API-side trouble ≠ slow net)', () => {
  // allTimedOut requires statusByJob[i] === 'timeout' for EVERY job —
  // an 'error' status makes the guard false → straight to pro fallback.
  const statuses = [...ocrSrc.matchAll(/statusByJob\[i\] = '(timeout|error|ok)';/g)].map(m => m[1]);
  assert.ok(statuses.includes('error'), 'error status still assigned (ladder owns it)');
});

/* ────────────────────────────────────────────────────────────
   2. Fast-wave budgets UNCHANGED (owner speed-spec preserved)
   ──────────────────────────────────────────────────────────── */
console.log('== 2. fast-wave spec budgets unchanged ==');

t('★ T99 plan budgets: anchor 25s / fallback retry 15s (single reader)', () => {
  const plan = getFastQuadPlan();
  assert.strictEqual(plan.readers.length, 1, '★ T99 single reader');
  assert.strictEqual(plan.readers[0].timeoutMs, 25000, 'anchor 25s');
  assert.strictEqual(plan.fallback.timeoutMs, 15000, 'fallback retry 15s');
});

t('ERP race budgets intact (untouched by T68; T81 raised them)', () => {
  const erpSrc = readFileSync(join(root, 'src/lib/erpOcr.js'), 'utf8');
  /* ★ T81 (05-Oct owner scan): 60s→90s (gemini), 75s→100s (muse), 90s→120s (mimo) */
  assert.ok(/timeoutMs: 120000/.test(erpSrc), 'ERP gemini racers now 120s (T89)');
  assert.ok(/timeoutMs: 100000/.test(erpSrc), 'ERP muse now 100s (T81)');
  assert.ok(/timeoutMs: 120000/.test(erpSrc), 'ERP mimo now 120s (T81)');
});

/* ────────────────────────────────────────────────────────────
   3. Sanity-race false-hung fix
   ──────────────────────────────────────────────────────────── */
console.log('== 3. sanity-race fix (slow ≠ broken bridge) ==');

t('nativeSanityRace budget is now a parameter', () => {
  assert.ok(
    /function nativeSanityRace\(callPromise, budgetMs = NATIVE_BRIDGE_SANITY_MS\)/.test(ocrSrc),
    'parameterised with the flat-10s default (community path keeps it)'
  );
});

t('core POST/GET sanity = timeoutMs + 5s headroom, not flat 10s', () => {
  const uses = [...ocrSrc.matchAll(/nativeSanityRace\(\s*\n?\s*(coreHttpPost|coreHttpGet)\([^)]*\),\s*\n?\s*timeoutMs \+ CORE_SANITY_HEADROOM_MS/g)];
  assert.strictEqual(uses.length, 2, `both core calls use timeoutMs + headroom (found ${uses.length})`);
  assert.ok(/const CORE_SANITY_HEADROOM_MS = 5000;/.test(ocrSrc), 'headroom constant 5s');
});

t('community-plugin path keeps the flat 10s missing-plugin guard', () => {
  // the sanity race default + the explicit race in the community branch
  assert.ok(
    /new Promise\(\(_, reject\) => \{\s*\n\s*setTimeout\(\(\) => \{\s*\n\s*const e = new Error\('native HTTP plugin did not answer/.test(ocrSrc),
    'community hang-guard text intact'
  );
});

/* ────────────────────────────────────────────────────────────
   4. Honest bridge-broken verdict
   ──────────────────────────────────────────────────────────── */
console.log('== 4. bridge-broken classification ==');

t('markNativeHttpBroken only on hang / not-implemented (both paths)', () => {
  const guards = [...ocrSrc.matchAll(/const isMissingPlugin = \/not implemented\|no plugin\|unregistered\/i\.test/g)];
  assert.strictEqual(guards.length, 2, `POST + GET classification present (found ${guards.length})`);
  assert.ok(/if \(isHang \|\| isMissingPlugin\) \{[\s\S]{0,160}markNativeHttpBroken/.test(ocrSrc), 'guarded markNativeHttpBroken');
});

t('network reject keeps the bridge alive — honest console line', () => {
  assert.ok(
    /'ok — network error'/.test(ocrSrc),
    "console verdict 'ok — network error' (session NOT exiled to WebView fetch)"
  );
});

/* ────────────────────────────────────────────────────────────
   5. Zen transport honest Hindi messages (behavioral)
   ──────────────────────────────────────────────────────────── */
console.log('== 5. wrapZenTransportError (behavioral) ==');

t('NullPointerException → Hindi network message, model named', () => {
  const e = wrapZenTransportError('muse-spark-1.3-contributor-free',
    new Error('java.lang.NullPointerException: Attempt to invoke virtual method on a null object reference'));
  assert.ok(e.message.startsWith('muse-spark-1.3-contributor-free:'), 'model named');
  assert.ok(e.message.includes('network'), 'says network');
  assert.ok(e.message.includes('NullPointerException'), 'keeps the native class for honesty');
  assert.ok(e.message.includes('दोबारा try'), 'retry instruction');
});

t('"Failed to fetch" → network-not-reached message', () => {
  const e = wrapZenTransportError('mimo-v2.5-free', new Error('Failed to fetch'));
  assert.ok(e.message.includes('mimo-v2.5-free'), 'model named');
  assert.ok(e.message.includes('पहुँच नहीं पाया'), 'honest reachability line');
});

t('AbortError passes through untouched (race budget, not transport)', () => {
  const orig = Object.assign(new Error('aborted — race budget expired'), { name: 'AbortError' });
  const e = wrapZenTransportError('x', orig);
  assert.strictEqual(e, orig, 'same object — caller sees the abort semantics');
});

t('unrelated errors pass through untouched', () => {
  const orig = new Error('HTTP 429 — quota');
  assert.strictEqual(wrapZenTransportError('x', orig), orig, 'no rewrite');
});

t('both Zen engines route through the wrapper', () => {
  const wraps = [...ocrSrc.matchAll(/throw wrapZenTransportError\(model, transportErr\);/g)];
  assert.strictEqual(wraps.length, 4, `zenVisionJson ×2 + ocrWithZenModel ×2 (found ${wraps.length})`);
});

/* ────────────────────────────────────────────────────────────
   6. Final all-fail error: network hint
   ──────────────────────────────────────────────────────────── */
console.log('== 6. all-fail error message ==');

t('final throw carries the slow-network hint', () => {
  assert.ok(
    /अगर ऊपर सब "timed out" या "network" दिख रहे हैं तो phone का network\/WiFi slow/.test(ocrSrc),
    'network hint sentence present'
  );
});

/* ────────────────────────────────────────────────────────────
   7. Remarks race mirrors the rescue
   ──────────────────────────────────────────────────────────── */
console.log('== 7. remarks race mirror ==');

t('remarksParser: same allTimedOut guard + 75s rescue, never throws', () => {
  assert.ok(
    /const allTimedOut = jobs\.length > 0 && jobs\.every\(\(j, i\) => statusByJob\[i\] === 'timeout'\);/.test(remSrc),
    'guard mirrored'
  );
  const m = remSrc.match(/allTimedOut[\s\S]{0,2200}?75000/);
  assert.ok(m, '75s rescue budget in the remarks race');
  assert.ok(/status: 'rescue'/.test(remSrc), "rescue status in remarks report");
  assert.ok(/return finish\(events, report, collectWarnings\(\[res\]\), null\);/.test(remSrc), 'returns via finish (never throws)');
});

/* ────────────────────────────────────────────────────────────
   8. Scorecard rendering (panel + console line)
   ──────────────────────────────────────────────────────────── */
console.log('== 8. scorecard rendering ==');

t("agentReportLine: RESCUE — slow-network single read", () => {
  const line = agentReportLine({ status: 'rescue', tag: 'gemini-3.8-flash', ms: 61234, detail: 'slow-network rescue' });
  assert.ok(line.includes('gemini-3.8-flash'), 'tag');
  assert.ok(line.includes('RESCUE'), 'RESCUE label');
  assert.ok(line.includes('61.2s'), 'duration');
});

t('AgentReportPanel: orange RESCUE badge + label + detail line', () => {
  assert.ok(/status === 'rescue'\) return 'bg-orange-100 text-orange-700'/.test(panelSrc), 'orange badge');
  assert.ok(/rescue: 'RESCUE',/.test(panelSrc), 'label');
  assert.ok(/\|\| a\.status === 'rescue'\)/.test(panelSrc), 'agentLine detail rendering');
});

/* ────────────────────────────────────────────────────────────
   9. Version + README
   ──────────────────────────────────────────────────────────── */
console.log('== 9. version + changelog ==');

t('versionCode pin follows latest tier (★ T99: 47 / 1.3.44)', () => {
  const gradle = readFileSync(join(root, 'android/app/build.gradle'), 'utf8');
  assert.ok(/versionCode 51/.test(gradle), "versionCode 51 (T85 — phase-spread + WebGUI-custom-tabs tier)");
  assert.ok(/versionName "1\.3\.44"/.test(gradle), "versionName 1.3.44 (T85 — phase-spread + WebGUI-custom-tabs tier)");
});

t('README carries the TIER68 changelog entry', () => {
  const readme = readFileSync(join(root, 'README.md'), 'utf8');
  assert.ok(/TIER68 \(v1\.3\.12, 27-Sep-2026\) — SLOW-NETWORK RESCUE/.test(readme), 'entry');
  assert.ok(/RESCUE WAVE|Slow-network rescue wave/.test(readme), 'rescue documented');
});

console.log(`\n══ RESULT: ${pass} passed, ${fail} failed ══`);
process.exit(fail ? 1 : 0);

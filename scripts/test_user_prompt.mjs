// Smoke-test the USER-MODIFIED compact prompt in src/lib/ocr.js against
// the real feeder config. Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_user_prompt.mjs
import assert from 'node:assert';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

console.log('\n── User-modified compact prompt: real-config contracts ──');

const { buildPrompt } = await import('../src/lib/ocr.js');
const { DEFAULT_FEEDERS } = await import('../src/config/feeders.js');

// Build prompt with no pre-filled readings
const prompt = buildPrompt(DEFAULT_FEEDERS, {});

console.log('\n── prompt size ──');
console.log(`  prompt length: ${prompt.length} chars`);
// Budget note (05-Sep-2026): raised 2500→2700 for the one-line
// SCOPE directive (owner: separate OCR jobs — energy prompt must
// state it reads ONLY texts+numbers, remarks belong to the Supply
// Position prompt). Still guards against 7.2K verbose regression.
// 13-Sep-2026: raised 2700→4000 — every row now carries its English
// twin name ("नाम / English") so English-written register rows
// (the new 33/0.4 KV Station T/F) match cross-script. +24 rows ×
// ~25 chars ≈ +755, still far under the verbose regression.
check('prompt is compact (< 4000 chars, was ~7.2K verbose)', prompt.length < 4000);

console.log('\n── Bansgaon contracts ──');
check('bansgaon1 feeder NOT in ROWS list', !prompt.includes('f_33_bansgaon1'));
check('Bansgaon bypass instruction present (DISCONTINUED, skip)', /बाँसगाँव फीडर I\s*=\s*DISCONTINUED,\s*skip/i.test(prompt));
check('only live तहसील(MF=2) & ग्रामीण(MF=2) rule present', prompt.includes('Only read तहसील(MF=2) & ग्रामीण(MF=2)'));
check('f_33_bansgaon_tehsil row listed', prompt.includes('f_33_bansgaon_tehsil'));
check('f_33_bansgaon_gramin row listed', prompt.includes('f_33_bansgaon_gramin'));
check('tehsil row shows MF=2', /f_33_bansgaon_tehsil::export\s+"[^"]*"\s+MF=2\b/.test(prompt));
check('gramin row shows MF=2', /f_33_bansgaon_gramin::export\s+"[^"]*"\s+MF=2\b/.test(prompt));

console.log('\n── Barhua MF=480 (print bug regression) ──');
check('f_132_barhua::import listed with MF=480', /f_132_barhua::import\s+"[^"]*"\s+MF=480\b/.test(prompt));
check('f_132_barhua::export listed with MF=480', /f_132_barhua::export\s+"[^"]*"\s+MF=480\b/.test(prompt));

console.log('\n── new arrow/swap rule ──');
check('arrow rule present (follow ↑↓ arrows)', /Arrow.*arrow/i.test(prompt) && prompt.includes('↑↓'));

console.log('\n── core contracts preserved ──');
check('portrait mention', prompt.includes('PORTRAIT'));
check('prev preservation rule', prompt.includes('PREV='));
check('SKIP rule', prompt.includes('SKIP → null/null'));
check('Hindi digit conversion rule', prompt.includes('०-९'));
check('decimal exactness rule', prompt.includes('Decimals exact'));
check('blank→null rule', prompt.includes('Blank→null'));
check('MF mismatch re-match rule', prompt.includes('MF mismatch → wrong row, re-match'));
check('JSON-only output contract', prompt.includes('JSON only: {"key":{"prev":<number|null>,"curr":<number|null>},...}'));
check('columns L→R prev/curr never swap', prompt.includes('पिछली(prev)=LEFT') && prompt.includes('वर्तमान(curr)=RIGHT'));

console.log('\n── pre-fill tags ──');
const p2 = buildPrompt(DEFAULT_FEEDERS, {
  'f_132_gola::import': { prev: 1493834, curr: '' },
  'f_33_bansgaon_tehsil::export': { prev: 100, curr: 200 },
});
check('PREV= tag emitted for half-filled row', p2.includes('f_132_gola::import "132 के०वी० गोला कौड़ीराम / 132 KV Gola Kauriram" MF=1 PREV=1493834'));
check('SKIP tag emitted for fully-filled row', /f_33_bansgaon_tehsil::export\s+"[^"]*"\s+MF=2\s+SKIP\b/.test(p2));

console.log('\n── reference rows still grouped ──');
check('reference row uses Ref tag', /::reference\s+"[^"]*"\s+Ref\b/.test(prompt));

console.log('\n── NEW: DP decimal-place tags + DECIMAL RULE ──');
const p3 = buildPrompt(DEFAULT_FEEDERS, {
  'f_132_gola::import': { prev: 870.851, curr: '' },
}, {});
check('DP=3 tag emitted when prev has 3 decimals', p3.includes('PREV=870.851 DP=3'));
check('no DP tag when prev is integer', !/PREV=\d+ DP=/.test(buildPrompt(DEFAULT_FEEDERS, { 'f_132_gola::import': { prev: 1493834, curr: '' } }, {})));
check('DECIMAL RULE line present', p3.includes('DECIMAL RULE (CRITICAL)'));
check('DECIMAL RULE names the failure mode (871246)', p3.includes('NEVER 871246'));
check('decimal rule example present (870.851→871.246)', p3.includes('PREV=870.851 → CURR=871.246'));

console.log('\n── NEW: ≈ magnitude anchors from yesterday ──');
const ctx = { prevDayReadings: { 'f_132_barhua::import': { prev: 1, curr: 1494504 } } };
const p4 = buildPrompt(DEFAULT_FEEDERS, {}, ctx);
check('≈ anchor emitted for blank row with yesterday data', /f_132_barhua::import\s+"[^"]*"\s+MF=480\s+≈1494504\b/.test(p4));
check('≈ rule line present', p4.includes("≈N = yesterday's reading (hint)"));
check('no ≈ anchor without yesterday data', !/≈\d/.test(buildPrompt(DEFAULT_FEEDERS, {}, {})));
check('≈ anchor suppressed when form prev already filled', !/f_132_gola::import[^]*≈/.test(p3));

console.log('\n── NEW: compareReadings (consensus core) ──');
const { compareReadings } = await import('../src/lib/ocr.js');
const cA = { 'f_a::import': { prev: 100, curr: 200 }, 'f_b::import': { prev: 870.851, curr: 871.246 }, 'f_c::import': { prev: '', curr: '' } };
const cB = { 'f_a::import': { prev: 100, curr: 203 }, 'f_b::import': { prev: 870.851, curr: 871.246 }, 'f_c::import': { prev: null, curr: null }, __model: 'x' };
const cmp = compareReadings(cA, cB);
check('agreeing row is verified', cmp.verified.includes('f_b::import'));
check('disagreeing row is a conflict', cmp.conflicts.length === 1 && cmp.conflicts[0].key === 'f_a::import');
check('conflict carries both values', cmp.conflicts[0].a.curr === 200 && cmp.conflicts[0].b.curr === 203);
check('null/null rows are neither verified nor conflict', !cmp.verified.includes('f_c::import') && !cmp.conflicts.some(c => c.key === 'f_c::import'));
check('__-prefixed keys ignored', !cmp.conflicts.some(c => String(c.key).startsWith('__')));
const cmp2 = compareReadings(
  { 'f_a::import': { prev: 100, curr: 200 } },
  { 'f_a::import': { prev: null, curr: 200 } },
);
check('null vs number is a conflict', cmp2.conflicts.length === 1);

console.log('\n── NEW: sanityCheckOcrResult (prev-chain + decimal-drop) ──');
const { sanityCheckOcrResult } = await import('../src/lib/ocr.js');
const FEED = [{
  id: 'f_x', name: 'X', nameEn: 'X', section: 'S',
  lines: [{ dir: 'import', mf: 1, bucket: 'BUS132_IN' }],
}, {
  id: 'f_y', name: 'Y', nameEn: 'Y', section: 'S',
  lines: [{ dir: 'import', mf: 0.25, bucket: 'BUS132_IN' }],
}];
// prev-chain: OCR read prev=1494505 but yesterday's curr=1494504 → warn
// decimal-drop: prev=870.851 (from form), OCR curr=871246 (integer) → warn + suggestion
const scInput = {
  'f_x::import': { prev: 1494505, curr: 1495000 },
  'f_y::import': { prev: 870.851, curr: 871246 },
};
const yCtx = { prevDayReadings: { 'f_x::import': { prev: 1494000, curr: 1494504 } } };
const form = { 'f_y::import': { prev: 870.851, curr: '' } }; // f_y prev in form → decimal check uses it
const sc = sanityCheckOcrResult(scInput, FEED, form, yCtx);
check('sanity returns {warnings, verified} shape', Array.isArray(sc.warnings) && Array.isArray(sc.verified));
check('prev-chain mismatch flagged', sc.warnings.some(w => w.includes("f_x::import") && w.includes("1494505") && w.includes("1494504")));
check('prev-chain match verified (not warned)', (() => {
  const scOk = sanityCheckOcrResult({ 'f_x::import': { prev: 1494504, curr: 1495000 } }, FEED, {}, yCtx);
  return scOk.verified.includes('f_x::import') && !scOk.warnings.some(w => w.includes('prev=1494504'));
})());
check('decimal-drop flagged with scaled suggestion', sc.warnings.some(w => w.includes('f_y::import') && w.includes('871246') && w.includes('871.246')));
check('decimal-drop NOT flagged when curr has decimals', (() => {
  const scD = sanityCheckOcrResult({ 'f_y::import': { prev: 870.851, curr: 871.246 } }, FEED, form, {});
  return !scD.warnings.some(w => w.includes('f_y::import') && w.includes('NO decimal'));
})());

console.log('\n── NEW (01-Sep-2026): buildMiMoPrompt — SEPARATE ZEN prompt ──');
const { buildMiMoPrompt } = await import('../src/lib/ocr.js');
const zen = buildMiMoPrompt(DEFAULT_FEEDERS, {}, {});
const gem = buildPrompt(DEFAULT_FEEDERS, {}, {});
check('zen prompt is separate from (longer than) the Gemini prompt', zen.length > gem.length);
check('zen prompt reuses the same ROWS map (single source of truth)', zen.includes('ROWS (top→bottom)') && zen.includes('f_132_gola::import'));
check('zen prompt carries the strict OUTPUT CONTRACT header', zen.includes('OUTPUT CONTRACT (STRICT'));
check('zen prompt forbids markdown fences', /no markdown, no ``` fences/i.test(zen));
check('zen prompt includes the worked JSON example', zen.includes('"prev":1493834') && zen.includes('"curr":1494504'));
check('zen prompt demands plain digits, no comma separators', /never words, never comma separators/i.test(zen));
check('zen prompt preserves Bansgaon + MF rules from the base prompt', zen.includes('बाँसगाँव फीडर I') && zen.includes('MF mismatch → wrong row, re-match'));
check('zen prompt includes DP/≈ context when given', (() => {
  const z = buildMiMoPrompt(DEFAULT_FEEDERS, { 'f_132_gola::import': { prev: 870.851, curr: '' } }, {});
  return z.includes('PREV=870.851 DP=3');
})());
// MiMo-2.5-free reasoning budget guard: prompt must stay lean enough
// for a reasoning model to answer within its max_tokens envelope.
// 13-Sep-2026: 3600→4500 — the bilingual twin-name rows (cross-script
// matching for the English-written 33/0.4 KV Station T/F register row)
// add ~750 chars; reasoning envelope still safe.
check('zen prompt stays lean (< 4500 chars for reasoning models)', zen.length < 4500);

console.log('\n── NEW (01-Sep-2026): voteReadings — 4-AI majority vote ──');
const { voteReadings } = await import('../src/lib/ocr.js');
const R = (prev, curr) => ({ prev, curr });
// Reader fixture — mirrors the FAST-QUAD composition (3 Gemini + Muse Spark)
const quad = (a, b, c, d) => ([
  { tag: 'gemini-3.7-flash', result: a },
  { tag: 'gemini-3.1-flash-lite', result: b },
  { tag: 'gemini-3.1-pro-preview', result: c },
  { tag: 'muse-spark-1.3-contributor-free', result: d },
]);

// 1) 3/4 majority → auto-fill + verified
let v = voteReadings(quad(
  { k: R(100, 200) }, { k: R(100, 200) }, { k: R(100, 200) }, { k: R(100, 205) }
), {}, {});
check('3/4 majority fills the box with the winning value', v.k.curr === 200);
check('3/4 majority row is verified', v.__verified.includes('k'));
check('3/4 majority row is NOT a conflict', !v.__conflict.some(c => c.key === 'k'));

// 2) 4/4 unanimous → verified
v = voteReadings(quad({ k: R(1, 2) }, { k: R(1, 2) }, { k: R(1, 2) }, { k: R(1, 2) }), {}, {});
check('4/4 unanimous is verified', v.__verified.includes('k') && v.__conflict.length === 0);

// 3) THE decimal-drop bug: 3 models read 871.246, ONE drops the decimal → vote wins
v = voteReadings(quad(
  { k: R(870.851, 871.246) }, { k: R(870.851, 871.246) }, { k: R(870.851, 871.246) }, { k: R(870.851, 871246) }
), {}, {});
check('decimal-dropping reader gets OUTVOTED (871.246 wins)', v.k.curr === 871.246 && v.__verified.includes('k'));

// 4) 2-2 tie → prev-chain (yesterday's curr) breaks it
v = voteReadings(quad(
  { k: R(1494504, 1495000) }, { k: R(1494504, 1495000) },
  { k: R(1494504, 1495300) }, { k: R(1494504, 1495300) }
), {}, { prevDayReadings: { k: R(1, 1494504) } });
check('2-2 tie is flagged as conflict (not verified)', v.__conflict.some(c => c.key === 'k') && !v.__verified.includes('k'));
check('2-2 tie broken by prev-chain keeps curr with matching prev', v.k.curr === 1495000);
check('tie-break reason recorded', v.__conflict.find(c => c.key === 'k').tieBrokenBy === 'prev-chain');

// 5) 2-2 tie broken by the form's stored prev
v = voteReadings(quad(
  { k: R(100, 200) }, { k: R(100, 200) }, { k: R(100, 203) }, { k: R(100, 203) }
), { k: R(100, '') }, {});
check('2-2 tie broken by form prev', v.k.curr === 200 && v.__conflict[0].tieBrokenBy === 'form-prev');

// 6) all-split (1-1-1-1) → anchor (primary Gemini) fills, all 4 votes surfaced
v = voteReadings(quad(
  { k: R(100, 200) }, { k: R(100, 201) }, { k: R(100, 202) }, { k: R(100, 203) }
), {}, {});
check('all-split fills with the ANCHOR (primary Gemini) value', v.k.curr === 200);
check('all-split surfaces every vote for one-tap pick', v.__conflict[0].votes.length === 4);
check('all-split votes carry model names', v.__conflict[0].votes.every(vv => vv.model));
check('all-split tie-break reason is anchor', v.__conflict[0].tieBrokenBy === 'anchor');

// 7) 2-reader agreement (gemini-only mode) → verified; disagreement → conflict
v = voteReadings([
  { tag: 'g1', result: { k: R(5, 6) } },
  { tag: 'g2', result: { k: R(5, 6) } },
], {}, {});
check('2/2 agreement is verified (dual-read compat)', v.__verified.includes('k'));
v = voteReadings([
  { tag: 'g1', result: { k: R(5, 6) } },
  { tag: 'g2', result: { k: R(5, 7) } },
], {}, {});
check('2-reader disagreement is a conflict with both votes', v.__conflict.length === 1 && v.__conflict[0].votes.length === 2);

// 8) abstention: a null/null reader doesn't count toward the tally
v = voteReadings(quad(
  { k: R(5, 6) }, { k: R(5, 6) }, { k: R(5, 6) }, { k: R(null, null) }
), {}, {});
check('abstaining reader (null/null) does not dilute the vote', v.__verified.includes('k'));

// 9) lone-reader row passes through silently
v = voteReadings([
  { tag: 'g1', result: { k: R(5, 6) } },
  { tag: 'g2', result: {} },
], {}, {});
check('lone-reader row passes value through, no flag', v.k.curr === 6 && !v.__verified.includes('k') && v.__conflict.length === 0);

// 10) blank row everywhere (SKIP) → null/null, neither verified nor conflict
v = voteReadings(quad(
  { k: R(null, null) }, { k: R(null, null) }, { k: R(null, null) }, { k: R(null, null) }
), {}, {});
check('all-blank (SKIP) row → null, no flag', v.k.prev === null && !v.__verified.includes('k') && v.__conflict.length === 0);

// 11) __consensus metadata shape
v = voteReadings(quad({ k: R(1, 2) }, { k: R(1, 2) }, { k: R(1, 2) }, { k: R(9, 9) }), {}, {});
check('__consensus records the 4 readers', v.__consensus.readers.length === 4 && v.__consensus.readers.includes('muse-spark-1.3-contributor-free'));
check('__consensus counts agreed/conflicted', v.__consensus.agreed === 1 && v.__consensus.conflicted === 0);

// 12) a row only a ZEN reader saw is not lost (union of keys)
v = voteReadings(quad(
  { j: R(1, 2) }, { j: R(1, 2) }, { j: R(1, 2), z: R(7, 8) }, { j: R(1, 2) }
), {}, {});
check('row only Muse Spark saw still lands in the merged result', v.z.curr === 8);

console.log('\n── NEW (fast mode): getFastQuadPlan — ★ T99 single-anchor FAST chain ──');
const { getFastQuadPlan } = await import('../src/lib/ocr.js');
const plan = getFastQuadPlan();
check('★ T99 plan is fast mode with exactly 1 reader (single-anchor)', plan.mode === 'fast' && plan.readers.length === 1);
// 11-Oct-2026 (PC live-test का नतीजा — 3.1-pro HTTP 404 मरा):
//   ★ T99: 3.8 anchor (full chain) SINGLE-ANCHOR, with
//   3.8-flash retry Tier-2 fallback, Muse Spark Tier-3 last resort
//   and MiMo 2.5 Tier-4 emergency — all OUT of the parallel race.
//   Racer #2 केवल Settings restore से (validation 1-2)।
check('slot 1 = Gemini 3.8 Flash anchor (full chain)', plan.readers[0].tag === 'gemini-3.8-flash' && plan.readers[0].role === 'anchor');
check('★ T99 default में slot 2 नहीं (duo केवल Settings restore से)', plan.readers.length === 1);
check('ALL-GEMINI race: no Zen model among the parallel readers',
  plan.readers.every(r => r.provider.startsWith('gemini')));
check('★ T99 Tier-2 fallback = 3.8-flash retry (strict 15s, 8192 tokens)',
  plan.fallback.tag === 'gemini-3.8-flash' && plan.fallback.timeoutMs === 15000 &&
  plan.fallback.maxOutputTokens === 8192);
check('every reader has a finite timeout cap ≤ 40s (anchor 25s)', plan.readers.every(r => Number.isFinite(r.timeoutMs) && r.timeoutMs > 0 && r.timeoutMs <= 40000));
check('MiMo is NOT in the parallel race (latency demotion)', !plan.readers.some(r => /mimo/i.test(r.tag)));
check('Muse Spark stands by as the Tier-3 LAST-RESORT at xhigh',
  plan.lastResort.tag === 'muse-spark-1.3-contributor-free' && plan.lastResort.reasoningEffort === 'xhigh');
check('MiMo 2.5 is the Tier-4 absolute emergency',
  plan.emergency.tag === 'mimo-v2.5-free');
check('every reader documents its role (note)', plan.readers.every(r => typeof r.note === 'string' && r.note.length > 0));

console.log('\n── NEW (fast mode): withTimeout — non-blocking race guard ──');
const { withTimeout } = await import('../src/lib/ocr.js');
check('fast promise passes through with its value', await withTimeout(Promise.resolve(42), 1000, 't1') === 42);
check('slow promise resolves null (ABSTAIN) instead of blocking',
  await withTimeout(new Promise(r => setTimeout(() => r(99), 400)), 30, 't2') === null);
let sawRejection = false;
try { await withTimeout(Promise.reject(new Error('boom')), 1000, 't3'); }
catch { sawRejection = true; }
check('rejections pass through untouched (no swallowing)', sawRejection);

console.log('\n── NEW (fast mode): buildGeminiGenerationConfig — token budgets ──');
const { buildGeminiGenerationConfig } = await import('../src/lib/ocr.js');
check('Pro-tier models get 8192 maxOutputTokens (truncation guard)',
  buildGeminiGenerationConfig('gemini-3.1-pro-preview', {}).maxOutputTokens === 8192);
check('legacy 2.5-pro also gets the Pro budget',
  buildGeminiGenerationConfig('gemini-2.5-pro', {}).maxOutputTokens === 8192);
check('flash-lite keeps the lean 1024 budget',
  buildGeminiGenerationConfig('gemini-3.1-flash-lite', {}).maxOutputTokens === 1024);
// ★ TIER34 (05-Sep-2026): flash budget 768 → 1024 — the 19-row JSON
// sits at ~500-700 output tokens; 768 was one verbose row away from
// deterministic MAX_TOKENS truncation. Guard updated with the spec.
check('flash models get the 1024 budget (TIER34 truncation headroom)',
  buildGeminiGenerationConfig('gemini-3.8-flash', {}).maxOutputTokens === 1024);
check('thinkingBudget:0 now applies to EVERY racing model (TIER34)', (() => {
  const a = buildGeminiGenerationConfig('gemini-3.8-flash', {});
  const b = buildGeminiGenerationConfig('gemini-3.5-flash-lite', {});
  const c = buildGeminiGenerationConfig('gemini-3.1-pro-preview', {});
  return a.thinkingConfig?.thinkingBudget === 0 &&
    b.thinkingConfig?.thinkingBudget === 0 &&
    c.thinkingConfig?.thinkingBudget === 0;
})());
check('temperature 0 + JSON mime + schema passthrough', (() => {
  const g = buildGeminiGenerationConfig('gemini-3.1-pro', { type: 'object' });
  return g.temperature === 0 && g.responseMimeType === 'application/json' && g.responseSchema.type === 'object';
})());

console.log('\n── NEW (fast mode): buildZenRequestBody — Muse Spark xhigh call shape ──');
const { buildZenRequestBody } = await import('../src/lib/ocr.js');
const museBody = buildZenRequestBody('muse-spark-1.3-contributor-free', 'PROMPT', 'QUANTITY', { reasoningEffort: 'xhigh' });
check('muse body carries reasoning_effort xhigh', museBody.reasoning_effort === 'xhigh');
check('muse body model id correct', museBody.model === 'muse-spark-1.3-contributor-free');
check('max_tokens 8192 + temperature 0.05', museBody.max_tokens === 8192 && museBody.temperature === 0.05);
check('image rides as data-URI image_url', museBody.messages[0].content[1].image_url.url === 'data:image/jpeg;base64,QUANTITY');
check('prompt text carried in the message', museBody.messages[0].content[0].text === 'PROMPT');
const plainBody = buildZenRequestBody('mimo-v2.5-free', 'P', 'B');
check('no-opts call (MiMo last-resort) omits reasoning_effort', !('reasoning_effort' in plainBody));

console.log(`\n══ RESULT: ${pass} passed, ${fail} failed ══`);
if (fail > 0) process.exit(1);

// Key-rotation chain test — pins the 4-key Gemini architecture of
// TIER59 (24-Sep-2026): the owner's PREMIUM key (no quota limit) as
// PRIMARY_KEY, with the three previous production keys demoted to
// FALLBACK_KEY / FALLBACK_KEY_2 / FALLBACK_KEY_3. With 4 baked keys
// each of the 4 fast-race racers starts on its OWN key (round-robin),
// and every chain still rotates through all four. Run from repo root:
//   node --loader ./scripts/extensionless-loader.mjs scripts/test_key_rotation.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '../src/lib/ocr.js'), 'utf8');

// Test-only dummy keys (real keys are injected via .env / __KAURIRAM_OCR_KEYS__ at build time).
const PREMIUM  = 'AQ.Test-premium-key-0000000000000000000000000000000';
const OLD_PRIM = 'AQ.Test-old-prim-key-000000000000000000000000000000';
const LEGACY1  = 'AQ.Test-legacy1-key-0000000000000000000000000000000';
const LEGACY2  = 'AQ.Test-legacy2-key-0000000000000000000000000000000';
globalThis.__KAURIRAM_OCR_KEYS__ = { gemini: [PREMIUM, OLD_PRIM, LEGACY1, LEGACY2] };

const {
  buildGeminiAttemptList,
  getGeminiKey,
  hasGeminiKey,
  getRaceKeyPool,
  raceStartKey,
} = await import('../src/lib/ocr.js');

console.log('\n── bundled key constants (source wiring) ──');
check('ocr.js reads bundled keys from __KAURIRAM_OCR_KEYS__ (no hardcoded keys)',
  src.includes('BUILD_OCR_KEYS.gemini') && !/AQ\.Ab8RN6/.test(src));
check('rotation doc comment mentions 429/503 auto-engage',
  /A 429-quota \/ 503-overload on one key[\s\S]*?engages the next/.test(src));

console.log('\n── buildGeminiAttemptList: 4-key rotation order ──');
// Simulated localStorage so getGeminiKey() resolves to the baked PRIMARY.
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map();
  globalThis.localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
    clear: () => store.clear(),
  };
}

const full = buildGeminiAttemptList(PREMIUM);
check('full chain: 4 keys × 1 model = 4 attempts (★ T99 single-anchor)', full.length === 4);
check('key order: PREMIUM → OLD_PRIM → LEGACY1 → LEGACY2',
  [full[0].key, full[1].key, full[2].key, full[3].key].join('|') === [PREMIUM, OLD_PRIM, LEGACY1, LEGACY2].join('|'));
check('PREMIUM first (quota rotation single-model)',
  full[0].key === PREMIUM);
check('every attempt is the single anchor model (★ T99)',
  full.every(a => a.model === 'gemini-3.8-flash'));
check('no duplicate (key, model) pairs', new Set(full.map(a => a.key + ':' + a.model)).size === 4);

const forced = buildGeminiAttemptList(PREMIUM, 'gemini-3.8-flash');
check('forced model: 4 keys × 1 model = 4 attempts (fast-race per-racer shape)',
  forced.length === 4 && forced.every(a => a.model === 'gemini-3.8-flash'));
check('forced chain tries PREMIUM first (happy path unchanged, zero added latency)',
  forced[0].key === PREMIUM && forced[0].model === 'gemini-3.8-flash');
check('forced chain ends with the last legacy key (engaged only after failures on all newer keys)',
  forced[3].key === LEGACY2);

const fromOld = buildGeminiAttemptList(OLD_PRIM);
check('primary=OLD_PRIM → chain [OLD_PRIM, PREMIUM, LEGACY1, LEGACY2], no self-repeat',
  [fromOld[0].key, fromOld[1].key, fromOld[2].key, fromOld[3].key].join('|') === [OLD_PRIM, PREMIUM, LEGACY1, LEGACY2].join('|'));
check('primary=OLD_PRIM chain 4 attempts (★ T99: 4 keys × 1 model)', fromOld.length === 4);

const fromLeg2 = buildGeminiAttemptList(LEGACY2);
check('primary=LEGACY2 (Settings override) → chain [LEGACY2, PREMIUM, OLD_PRIM, LEGACY1]',
  [fromLeg2[0].key, fromLeg2[1].key, fromLeg2[2].key, fromLeg2[3].key].join('|') === [LEGACY2, PREMIUM, OLD_PRIM, LEGACY1].join('|'));

const CUSTOM = 'AIza-custom-user-key-123';
const fromCustom = buildGeminiAttemptList(CUSTOM);
check('custom user key leads, then all 4 bundled keys rotate behind it',
  [fromCustom[0].key, fromCustom[1].key, fromCustom[2].key, fromCustom[3].key, fromCustom[4].key].join('|')
    === [CUSTOM, PREMIUM, OLD_PRIM, LEGACY1, LEGACY2].join('|'));
check('custom-key chain: 5 keys × 1 model = 5 attempts (★ T99)', fromCustom.length === 5);

console.log('\n── race pool: every racer on its OWN key (TIER59 spread) ──');
const pool = getRaceKeyPool();
check('pool holds 4 keys, PREMIUM first', pool.length === 4 && pool[0] === PREMIUM);
check('pool = [PREMIUM, OLD_PRIM, LEGACY1, LEGACY2] with no duplicates',
  pool.join('|') === [PREMIUM, OLD_PRIM, LEGACY1, LEGACY2].join('|'));
/* ★ T101 (owner directive 12-Oct-2026): "हर key के लिए अलग अलग जैमिनी
   3.8 फ्लैश से OCR" — round-robin spread वापस (हर slot अपनी key) */
check('T101: सारे race slots round-robin — हर slot अपनी key (4 keys एक साथ)',
  new Set([raceStartKey(0), raceStartKey(1), raceStartKey(2), raceStartKey(3)]).size === 4 &&
  raceStartKey(0) === PREMIUM && raceStartKey(2) === LEGACY1);
check('anchor (slot 0) starts on the PREMIUM key', raceStartKey(0) === PREMIUM);
check('slot wrap-around: raceStartKey(4) === raceStartKey(0)', raceStartKey(4) === raceStartKey(0));

console.log('\n── getGeminiKey / hasGeminiKey still resolve the bundled primary ──');
check('getGeminiKey() → baked PREMIUM when localStorage empty', getGeminiKey() === PREMIUM);
check('hasGeminiKey() true for AQ.-prefixed keys', hasGeminiKey());
check('premium key passes the AQ. format gate (x-goog-api-key header path)',
  PREMIUM.startsWith('AQ.') && /isAqKey/.test(src));

console.log('\n── integration: geminiVisionJson builds the 4-key attempt list ──');
check('geminiVisionJson calls buildGeminiAttemptList(getGeminiKey(), forceModel)',
  /const attempts = buildGeminiAttemptList\(apiKey, forceModel(?:, modelChain \|\| GEMINI_MODELS)?\)/.test(src));
check('429 AND 503 both continue to the next key (rotation trigger intact)',
  /if \(response\.status === 429\) \{\s*quotaHitCount\+\+;[\s\S]*?continue;\s*\}\s*if \(response\.status === 503\) \{[\s\S]*?overloadHitCount\+\+;[\s\S]*?continue;/.test(src));
check('quota-exhausted error only after ALL key×model attempts hit 429',
  /quotaHitCount >= attempts\.length/.test(src));

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);

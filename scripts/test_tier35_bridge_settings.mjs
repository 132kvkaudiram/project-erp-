// TIER35 — BRIDGE-FAIL-FAST + AI-MODEL SETTINGS + 132KV-SKIP ROUND
// CONTRACT TESTS (07-Sep-2026)
//
// Owner device report that drove this round:
//   • "OCR Camera लगातार चल ही रहा है — 3-4 मिनट से readings extract
//     नहीं कर रहा"  → root cause: APK built WITHOUT the
//     @capacitor-community/http native plugin → every Http.post
//     hung forever → the whole fallback ladder burned ~3-4 min.
//   • "push button क्लिक करने योग्य नहीं / एडिट-कॉपी बटन पेज से
//     बाहर"  → row overflow: the 🚀 button sat LAST in a
//     non-wrapping flex row and slid off-screen on narrow phones.
//   • "AI एजेंट की सेटिंग गड़बड़"  → operator needs model-name
//     editing + reorder (Google renames models; no code change).
//   • 132 kV trip reports never go to Supply Position / AppSavy →
//     the AI must SKIP them entirely (prompt + JS veto).
//
// Sections:
//   B1  httpBridge — broken-verdict machine + sanity race
//   B1W wiring — httpPost/httpGet + all three AppSavy transports
//   B2  Settings bridge-test card
//   B3  aiModelSettings — defaults/validation/round-trip/reset
//   B3P getFastQuadPlan — default identity + custom names/order
//   B4  132 kV skip — prompt rule + JS veto + digit-precision rule
//   B5  row-overflow fix — wrapping rows + ml-auto action cluster
//   B5H slow-scan hints — both loading overlays (40s+)
//   AND Android wiring (android/ project: plugins + keystore)
//       — conditional: skipped with a notice when android/ is not
//       synced yet, HARD-checked when it exists (the zip ships it).
//
// Run from the codebase root (BOTH loaders — matches the audit
// script's registration):
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_tier35_bridge_settings.mjs
import { readFileSync, existsSync } from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

/* ══ B1 — httpBridge state machine (behavioral) ══════════════ */
console.log('\n── B1: httpBridge — broken-verdict machine (src/lib/httpBridge.js) ──');
const hb = await import('../src/lib/httpBridge.js');
const {
  isNativeHttpBroken, markNativeHttpBroken, resetNativeHttpBridge,
  getNativeHttpBridgeState, raceWithSanity, nativeHttpRace,
  probeNativeHttpBridge, NATIVE_BRIDGE_SANITY_MS,
} = hb;

check('bridge starts healthy (not broken)', isNativeHttpBroken() === false);
check('sanity budget is the documented 10s (fail-fast, not a racer timeout)',
  NATIVE_BRIDGE_SANITY_MS === 10000);

markNativeHttpBroken('test: plugin NPE');
check('markNativeHttpBroken → isNativeHttpBroken true', isNativeHttpBroken() === true);
check('state carries the reason (sliced)', getNativeHttpBridgeState().reason === 'test: plugin NPE');
check('marking twice keeps one verdict (idempotent)', (markNativeHttpBroken('x2'), isNativeHttpBroken() === true));

resetNativeHttpBridge();
check('resetNativeHttpBridge → healthy again', isNativeHttpBroken() === false && getNativeHttpBridgeState().reason === null);

check('raceWithSanity: settled promise → hung:false',
  (await raceWithSanity(Promise.resolve('v'), 1000)).hung === false);
check('raceWithSanity: REJECTED promise still counts as settled (hung:false)',
  (await raceWithSanity(Promise.reject(new Error('npe')), 1000)).hung === false);
check('raceWithSanity: never-settling promise + tiny budget → hung:true',
  (await raceWithSanity(new Promise(() => {}), 25)).hung === true);

resetNativeHttpBridge();
check('nativeHttpRace: passes the plugin value through',
  (await nativeHttpRace(Promise.resolve({ status: 200, data: 'ok' }), 1000)).status === 200);
check('nativeHttpRace: rejection rethrows untouched (caller catch handles)',
  await nativeHttpRace(Promise.reject(new Error('npe-throw')), 1000).then(
    () => false, (e) => e.message === 'npe-throw'));
try {
  await nativeHttpRace(new Promise(() => {}), 25);
  check('nativeHttpRace: hang → throws with .hung=true', false);
} catch (e) {
  check('nativeHttpRace: hang → throws with .hung=true and marks bridge broken',
    e.hung === true && isNativeHttpBroken() === true);
}
resetNativeHttpBridge();

const webProbe = await probeNativeHttpBridge();
check('probe on non-native (node) → kind "web", ok:false, never throws',
  webProbe.ok === false && webProbe.kind === 'web' && typeof webProbe.message === 'string' && webProbe.message.includes('APK'));
check('web probe does NOT mark the bridge broken', isNativeHttpBroken() === false);

/* ══ B1W — transport wiring (source contracts) ════════════════ */
console.log('\n── B1W: fail-fast wiring in ocr.js + all AppSavy transports ──');
const ocrSrc = readFileSync('src/lib/ocr.js', 'utf8');
const otpSrc = readFileSync('src/lib/appsavyOtpLogin.js', 'utf8');
const pushSrc = readFileSync('src/lib/appsavyPush.js', 'utf8');
const natSrc = readFileSync('src/lib/appsavyNativeLogin.js', 'utf8');

check('ocr.js: httpPost gates native path on !isNativeHttpBroken()',
  /isNativeAndroid\(\) && !isNativeHttpBroken\(\)/.test(ocrSrc));
check('ocr.js: httpPost sanity-races Http.post against NATIVE_BRIDGE_SANITY_MS (hang can\'t burn a racer budget)',
  /Promise\.race\(\[\s*Http\.post\(opts\),[\s\S]*?NATIVE_BRIDGE_SANITY_MS\)/.test(ocrSrc));
check('ocr.js: httpGet sanity-races Http.get too',
  /Http\.get\(\{ url, headers, responseType: 'text', readTimeout: timeoutMs \}\),[\s\S]*?NATIVE_BRIDGE_SANITY_MS\)/.test(ocrSrc));
/* ★ TIER68 re-align (27-Sep-2026): ocr.js का community-catch अब सिर्फ़
   hang / not-implemented पर bridge "broken" मार्क करता है — network-type
   reject (NullPointerException / connect reset / timeout) से bridge
   ज़िंदा रहता है ताकि एक बुरे network moment पर पूरा session WebView-fetch
   पर निकल जाए, यह नहीं। पुराना unconditional markBroken pin यहाँ replace
   हुआ — fail-fast intent (hang) वही है। */
check('ocr.js: bridge broken ONLY on hang/missing-plugin (T68 — network rejects keep native alive)',
  /const isMissingPlugin = \/not implemented\|no plugin\|unregistered\/i\.test\(String\(e\?\.message \|\| e\)\);\s*\n\s*if \(isHang \|\| isMissingPlugin\) \{\s*\n\s*markNativeHttpBroken\(isHang \? 'Http\.post hang — no answer in 10s'/.test(ocrSrc));
/* ★ TIER38 alignment (08-Sep-2026): तीनों AppSavy modules का transport
   अब SHARED src/lib/appsavyHttp.js ladder में है (CapacitorHttp core →
   community → fetch)। पुराने per-module inline pins यहाँ re-align
   किए गए हैं — fail-fast का intent वही, जगह नई। */
const httpSrc = readFileSync('src/lib/appsavyHttp.js', 'utf8');
check('appsavyHttp: community rung wrapped in nativeHttpRace (hang-guard)',
  /tryCommunityHttp[\s\S]{0,900}?nativeHttpRace\(Http\.request\(/.test(httpSrc));
check('appsavyHttp: community rung gated on !isNativeHttpBroken()',
  /if \(isNativeHttpBroken\(\)\) return null;/.test(httpSrc));
check('appsavyHttp: catch marks bridge broken for non-hung errors',
  /if \(!e\?\.hung\) markNativeHttpBroken/.test(httpSrc));
check('appsavyHttp: CapacitorHttp (core) rung FIRST — no plugin sync needed',
  /import\('@capacitor\/core'\)/.test(httpSrc) &&
  httpSrc.indexOf("import('@capacitor/core')") < httpSrc.indexOf("import('@capacitor-community/http')"));
for (const [name, src] of [['appsavyOtpLogin', otpSrc], ['appsavyPush', pushSrc], ['appsavyNativeLogin', natSrc]]) {
  check(`${name}: rides the shared transport ladder (appsavyRequest)`,
    src.includes('appsavyRequest'));
  check(`${name}: per-module test hook still first (old suites untouched)`,
    /if \(_http\) return _http\(method, url/.test(src) || name === 'appsavyPush' && src.includes('if (_http) return _http(method, url, { headers, body, timeoutMs });'));
}

/* ══ B2 — Settings bridge-test card ═══════════════════════════ */
console.log('\n── B2: Settings — 🧪 Bridge Test card ──');
const settingsSrc = readFileSync('src/components/Settings.jsx', 'utf8');
check('Settings imports probeNativeHttpBridge',
  settingsSrc.includes("import { probeNativeHttpBridge } from '../lib/httpBridge.js'"));
check('Settings renders the 🧪 Bridge Test button (exact owner-facing label)',
  settingsSrc.includes('🧪 Bridge Test चलाएँ'));
check('Settings runs the probe via runBridgeTest handler',
  /const runBridgeTest = async \(\) => \{[\s\S]*?probeNativeHttpBridge\(\)/.test(settingsSrc));
check('Settings shows ✓/✕ result box from the probe report',
  /bridgeTest\.report\.ok \? '✓' : '✕'/.test(settingsSrc));
check('Settings card explains the old 3-4 min hang symptom + recovery path',
  settingsSrc.includes('Backup & Restore') || settingsSrc.includes('Backup &amp; Restore'));

/* ══ B3 — aiModelSettings (behavioral) ════════════════════════ */
console.log('\n── B3: aiModelSettings — defaults / validation / persistence ──');
const ams = await import('../src/lib/aiModelSettings.js');
const {
  getDefaultAiRacerConfig, validateAiRacerConfig, getAiRacerConfig,
  saveAiRacerConfig, resetAiRacerConfig, AI_MODEL_SETTINGS_KEY,
} = ams;
const ocrConsts = await import('../src/lib/ocr.js');
const {
  GEMINI_MODELS, GEMINI_FAST_SECOND,
  GEMINI_PRO_FALLBACK, MUSE_SPARK_MODEL, MIMO_LAST_RESORT, getFastQuadPlan,
  buildGeminiAttemptList,
} = ocrConsts;

const def = getDefaultAiRacerConfig();
check('★ T99 defaults mirror ocr.js exactly (single-anchor: 1 racer)',
  def.racers.length === 1 &&
  def.racers[0] === GEMINI_MODELS[0]);
check('defaults mirror ocr.js exactly (pro fallback list)',
  JSON.stringify(def.proFallback) === JSON.stringify(GEMINI_PRO_FALLBACK));
check('defaults mirror ocr.js exactly (muse + mimo tags)',
  def.museSpark === MUSE_SPARK_MODEL && def.mimo === MIMO_LAST_RESORT);

const okCfg = { racers: ['gemini-4.0-flash', 'gemini-3.9-pro'], proFallback: ['gemini-3.1-pro'], museSpark: 'muse-spark-1.2-contributor-free', mimo: 'mimo-v2.5-free' };
check('validate: full valid config passes', validateAiRacerConfig(okCfg).ok === true);
check('validate: names are cleaned (spaces→dash, lowercased)',
  validateAiRacerConfig({ ...okCfg, racers: ['Gemini 4.0 Flash', 'a'] }).config.racers[0] === 'gemini-4.0-flash');
check('validate: empty racer name rejected', validateAiRacerConfig({ ...okCfg, racers: ['', 'b'] }).ok === false);
check('validate: duplicate racer names rejected', validateAiRacerConfig({ ...okCfg, racers: ['same', 'same'] }).ok === false);
check('validate: 3 racers rejected (★ T99: अधिकतम 2 slots)', validateAiRacerConfig({ ...okCfg, racers: ['a', 'b', 'c'] }).ok === false);
check('validate: ★ T99 1 racer ACCEPTED (single-anchor valid)', validateAiRacerConfig({ ...okCfg, racers: ['a'] }).ok === true);
check('validate: ★ T99 0 racers rejected', validateAiRacerConfig({ ...okCfg, racers: [] }).ok === false);
check('validate: missing pro fallback rejected', validateAiRacerConfig({ ...okCfg, proFallback: [] }).ok === false);
check('validate: missing muse rejected', validateAiRacerConfig({ ...okCfg, museSpark: '' }).ok === false);
check('validate: missing mimo rejected', validateAiRacerConfig({ ...okCfg, mimo: null }).ok === false);
check('validate: non-object rejected', validateAiRacerConfig(null).ok === false);
check('validate: duplicate pro fallback names rejected', validateAiRacerConfig({ ...okCfg, proFallback: ['x', 'x'] }).ok === false);

// localStorage mock for round-trip (node has none by default).
const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
};

check('no localStorage → getAiRacerConfig = defaults (node-safe)',
  JSON.stringify(getAiRacerConfig()) === JSON.stringify(getDefaultAiRacerConfig()));

const customCfg = { racers: ['gemini-4.0-flash', 'gemini-3.9-pro'], proFallback: ['gemini-3.2-pro', 'gemini-3.1-pro-preview'], museSpark: 'muse-spark-1.3-contributor-free', mimo: 'mimo-v3.0-free' };
check('saveAiRacerConfig: valid config saves ok',
  saveAiRacerConfig(customCfg).ok === true);
check('saved config round-trips byte-identical', JSON.stringify(getAiRacerConfig()) === JSON.stringify(customCfg));
check('saveAiRacerConfig: invalid config refused AND not written',
  saveAiRacerConfig({ racers: ['dup', 'dup'], proFallback: ['p'], museSpark: 'm', mimo: 'mi' }).ok === false &&
  JSON.stringify(getAiRacerConfig()) === JSON.stringify(customCfg));

store.set(AI_MODEL_SETTINGS_KEY, '{corrupt json');
check('corrupt stored JSON → defaults (never throws)', JSON.stringify(getAiRacerConfig()) === JSON.stringify(getDefaultAiRacerConfig()));
store.set(AI_MODEL_SETTINGS_KEY, JSON.stringify({ racers: ['gemini-4.0-flash', ''], proFallback: [], museSpark: '', mimo: '' }));
const rescued = getAiRacerConfig();
check('partial stored config → field-wise rescue (valid names kept, rest defaulted)',
  rescued.racers[0] === 'gemini-4.0-flash' &&
  rescued.racers.length >= 1 &&
  rescued.mimo === MIMO_LAST_RESORT && rescued.museSpark === MUSE_SPARK_MODEL);

resetAiRacerConfig();
check('resetAiRacerConfig clears the key (defaults again)', !store.has(AI_MODEL_SETTINGS_KEY));

/* ══ B3P — getFastQuadPlan honors the saved config ═══════════ */
console.log('\n── B3P: getFastQuadPlan — default identity + custom names/order ──');
const defaultPlan = getFastQuadPlan();
check('★ T99 default plan: SINGLE reader — anchor tag ocr.js constant से byte-identical',
  defaultPlan.readers.length === 1 &&
  defaultPlan.readers[0].tag === GEMINI_MODELS[0] &&
  defaultPlan.readers[0].role === 'anchor');
check('default plan: pro fallback + muse + mimo tags unchanged',
  defaultPlan.fallback.tag === GEMINI_PRO_FALLBACK[0] &&
  JSON.stringify(defaultPlan.fallback.altTags) === JSON.stringify(GEMINI_PRO_FALLBACK) &&
  defaultPlan.lastResort.tag === MUSE_SPARK_MODEL &&
  defaultPlan.emergency.tag === MIMO_LAST_RESORT);
check('★ T99 default plan: anchor 25s by POSITION (कोई pro slot नहीं)',
  defaultPlan.readers[0].timeoutMs === 25000);

saveAiRacerConfig({ racers: ['gemini-4.0-flash', 'gemini-3.9-pro'], proFallback: ['gemini-3.2-pro'], museSpark: 'muse-x', mimo: 'mimo-x2' });
const customPlan = getFastQuadPlan();
check('custom plan: racer names come from the saved config',
  customPlan.readers[0].tag === 'gemini-4.0-flash' && customPlan.readers[1].tag === 'gemini-3.9-pro' && customPlan.emergency.tag === 'mimo-x2');
check('custom plan: pro fallback altTags = saved list',
  customPlan.fallback.tag === 'gemini-3.2-pro' && customPlan.fallback.altTags.length === 1);
check('custom plan: ROLE timeouts still pinned by position',
  customPlan.readers[0].timeoutMs === 25000 && customPlan.readers[1].timeoutMs === 35000);
check('custom plan: anchor provider still gemini-chain, pro forced gemini',
  customPlan.readers[0].provider === 'gemini-chain' && customPlan.readers[1].provider === 'gemini');

// Order swap: user moves the pro model into the anchor slot.
saveAiRacerConfig({ racers: ['gemini-3.9-pro', 'gemini-4.0-flash'], proFallback: ['gemini-3.1-pro'], museSpark: 'muse-x', mimo: 'mimo-x2' });
const swappedPlan = getFastQuadPlan();
check('reorder: slot 1 becomes the moved-up model with anchor role + 25s budget',
  swappedPlan.readers[0].tag === 'gemini-3.9-pro' && swappedPlan.readers[0].role === 'anchor' && swappedPlan.readers[0].timeoutMs === 25000);
check('reorder: old anchor lands in slot 2 at pro 35s',
  swappedPlan.readers[1].tag === 'gemini-4.0-flash' && swappedPlan.readers[1].timeoutMs === 35000);

resetAiRacerConfig();

// Anchor chain override: custom anchor rides ABOVE the stock chain.
const chain = buildGeminiAttemptList('AIzaK', undefined, ['gemini-4.0-flash', ...GEMINI_MODELS.filter((m) => m !== 'gemini-4.0-flash')]);
check('buildGeminiAttemptList: custom chain head tried first, stock models beneath',
  chain[0].model === 'gemini-4.0-flash' && chain[1].model === GEMINI_MODELS[0] &&
  chain[chain.length - 1].model === GEMINI_MODELS[GEMINI_MODELS.length - 1]);
check('buildGeminiAttemptList: default call unchanged (forceModel=null → stock GEMINI_MODELS)',
  buildGeminiAttemptList('AIzaK', undefined).every((a, i) => a.model === GEMINI_MODELS[i % GEMINI_MODELS.length]));
check('ocr.js: anchor job passes the chain-head override (readings race)',
  /ocrWithGemini\(base64jpeg, feeders, existingReadings, context, undefined, k1, ac1\.signal,\s*\n?\s*\[anchorP\.tag, \.\.\.GEMINI_MODELS\.filter\(\(m\) => m !== anchorP\.tag\)\]\)/.test(ocrSrc));
check('remarksParser.js: anchor job passes the chain-head override (remarks race)',
  /modelChain: r\.provider === 'gemini-chain'\s*\?\s*\[r\.tag, \.\.\.GEMINI_MODELS\.filter\(\(m\) => m !== r\.tag\)\]/.test(readFileSync('src/lib/remarksParser.js', 'utf8')));

/* ══ B4 — 132 kV skip + digit precision ═══════════════════════ */
console.log('\n── B4: 132 kV side skip (prompt + JS veto) + S/D digit precision ──');
const rp = await import('../src/lib/remarksParser.js');
const { is132kvSideEntry, normalizeRemarkEvents, buildRemarksPrompt, buildRemarksZenPrompt } = rp;

check('is132kvSideEntry: "132kv गजपुर" caught', is132kvSideEntry('132kv गजपुर') === true);
check('is132kvSideEntry: "132 KV Gajpur" caught (case/space-proof)', is132kvSideEntry('132 KV Gajpur') === true);
check('is132kvSideEntry: "132" alone caught', is132kvSideEntry('132') === true);
check('is132kvSideEntry: Devanagari "१३२ केवी" caught', is132kvSideEntry('१३२ केवी') === true);
check('is132kvSideEntry: "40 MVA" caught (132/33 transformer family)', is132kvSideEntry('40 MVA T/F') === true);
check('is132kvSideEntry: plain 33kV feeders NOT caught',
  ['gajpur', 'bansgaon_tehsil', 'unwal', 'goyal_edibles', '10mva_1st', 'cap_bank'].every((f) => is132kvSideEntry(f) === false));
check('is132kvSideEntry: "2132" NOT caught (digit-boundary safe)', is132kvSideEntry('2132') === false);
check('is132kvSideEntry: empty/null safe', is132kvSideEntry('') === false && is132kvSideEntry(null) === false);

const mixed = [
  { feederId: '132kv गजपुर', faultType: 'oc', startTime: '10:30', endTime: '10:45', durationMins: 15, remark: '132 kv गजपुर लाइन ट्रिप', isCapBank: false },
  { feederId: 'gajpur', faultType: 'sd', startTime: '12:00', endTime: '12:13', durationMins: 13, remark: 'S/D taken by JE', isCapBank: false },
];
const norm = normalizeRemarkEvents(mixed);
check('normalizeRemarkEvents: 132 kV-side event vetoed, 33 kV event kept',
  norm.events.length === 1 && norm.events[0].feederId === 'gajpur');
check('normalizeRemarkEvents: skip surfaces a countable warning',
  norm.warnings.some((w) => w.includes('132 kV side') && w.includes('1')));

const gemPrompt = buildRemarksPrompt();
check('prompt: "132 kV SIDE ENTRIES — SKIP ENTIRELY" rule present',
  gemPrompt.includes('132 kV SIDE ENTRIES — SKIP ENTIRELY'));
check('prompt: rule cites Supply Position + AppSavy (owner wording)',
  gemPrompt.includes('सप्लाई पोजीशन') && gemPrompt.includes('Appsavy'));
check('prompt: rule says skip WITHOUT reading (बिना पढ़े आगे बढ़ जाएँ)',
  gemPrompt.includes('बिना पढ़े आगे बढ़ जाएँ'));
check('prompt: mixed 132+33 line → only the 33 kV feeder event',
  gemPrompt.includes('132-केवी वाले फ़ीडर को छोड़कर सिर्फ़ 33 kV फ़ीडर का event'));
const zenPrompt = buildRemarksZenPrompt();
check('zen prompt: contract rule 9 carries the 132 kV skip',
  zenPrompt.includes('9. 132 kV side की entries') && zenPrompt.includes('emit ही न करें'));
check('prompt: digit-precision rule targets the reported 00:13→00:15 misread',
  gemPrompt.includes('DIGIT PRECISION') && gemPrompt.includes('00:13') && gemPrompt.includes('3 vs 5'));
check('zen prompt: digit-precision echoed in contract rule 7',
  zenPrompt.includes('digit-by-digit'));
check('prompt: IGNORE line also mentions the 132 kV skip',
  /IGNORE:[^\n]*132 kV side[^\n]*emit ही न करें/.test(gemPrompt));

/* ══ B5 — row-overflow fix (wrapping + action cluster) ════════ */
console.log('\n── B5: RemarksEventsPanel row-overflow fix ──');
const panelSrc = readFileSync('src/components/RemarksEventsPanel.jsx', 'utf8');
check('rows wrap: flex-wrap + gap-y-1 on the row container',
  /flex flex-wrap items-center gap-x-2 gap-y-1 text-\[11px\]/.test(panelSrc));
check('action buttons live in ONE ml-auto cluster (✏️ 🗑 📱 🚀)',
  /<span className="ml-auto shrink-0 flex items-center gap-1\.5">/.test(panelSrc));
check('cluster wraps AFTER the push button (🚀 never slides off-screen)',
  />\u{1F680}<\/button>\s*\n\s*\)\}\s*\n\s*<\/span>/u.test(panelSrc));
check('all four actions inside the cluster (order: edit, remove, bridge, push)',
  panelSrc.indexOf('setEditState({ idx: i, isNew: false })') > panelSrc.indexOf('ml-auto shrink-0') &&
  panelSrc.indexOf('onRemoveEvent(i)') > panelSrc.indexOf('ml-auto shrink-0') &&
  panelSrc.indexOf('setBridgeEvent(ev)') > panelSrc.indexOf('ml-auto shrink-0') &&
  panelSrc.indexOf('setPushEvent(ev); setPushIdx(i)') > panelSrc.indexOf('ml-auto shrink-0'));

/* ══ B5H — slow-scan hints (both cameras) ═════════════════════ */
console.log('\n── B5H: 40s+ slow-scan hints on both loading overlays ──');
const deSrc = readFileSync('src/components/DailyEntry.jsx', 'utf8');
const spSrc = readFileSync('src/components/SupplyPosition.jsx', 'utf8');
check('DailyEntry: slow hint state + 40s timer wired to ocrLoading',
  /ocrSlowHint/.test(deSrc) && /setTimeout\(\(\) => setOcrSlowHint\(true\), 40000\)/.test(deSrc));
check('DailyEntry: hint points to the 🧪 Bridge Test',
  /ocrSlowHint &&[\s\S]*?Bridge Test/.test(deSrc));
check('SupplyPosition: slow hint state + 40s timer wired to remarksOcrLoading',
  /remarksSlowHint/.test(spSrc) && /setTimeout\(\(\) => setRemarksSlowHint\(true\), 40000\)/.test(spSrc));
check('SupplyPosition: hint points to the 🧪 Bridge Test',
  /remarksSlowHint &&[\s\S]*?Bridge Test/.test(spSrc));
check('WhatsApp preview header wraps (buttons never off-screen)',
  /flex items-center justify-between flex-wrap gap-2 mb-3/.test(spSrc));

/* ══ AND — Android wiring (the actual root-cause fix) ══════════ */
console.log('\n── AND: android/ project — plugin checklist + keystore ──');
if (existsSync('android/app/capacitor.build.gradle')) {
  const capGradle = readFileSync('android/app/capacitor.build.gradle', 'utf8');
  /* TIER56: `cap sync` generates DASH-form Gradle project names
     (scoped npm packages → @scope/name → scope-name). The old
     slash-form pins never matched the regenerated TIER55 android
     tree — pin what the file actually carries. */
  const required = [
    ['capacitor-community/http', 'capacitor-community-http'],
    ['capacitor-camera', 'capacitor-camera'],
    ['capacitor-filesystem', 'capacitor-filesystem'],
    ['capacitor-preferences', 'capacitor-preferences'],
    ['capacitor-share', 'capacitor-share'],
    ['capacitor-app', 'capacitor-app'],
    ['capawesome-file-opener', 'capawesome-team-capacitor-file-opener'],
    ['capgo-inappbrowser', 'capgo-inappbrowser'],
  ];
  for (const [label, proj] of required) {
    check(`android build.gradle includes ${label} (native plugin present)`,
      capGradle.includes(`project(':${proj}')`));
  }
  const appGradle = readFileSync('android/app/build.gradle', 'utf8');
  check('android release build signs with kauriram.keystore (signature stability)',
    /kauriram\.keystore/.test(appGradle) && /storePassword/.test(appGradle));
} else {
  console.log('  (android/ not synced yet — plugin guards run after `npx cap add android`; the shipped zip carries the project)');
}

/* ══ README — broken-APK operator doc ══════════════════════════ */
console.log('\n── DOC: README broken-bridge + keystore sections ──');
const readme = readFileSync('README.md', 'utf8');
check('README: Native HTTP bridge NPE section (diagnosis + data-safe fix)',
  /Native HTTP|bridge/i.test(readme) && /@capacitor-community\/http/.test(readme));
check('README: keystore backup/usage documented',
  /kauriram\.keystore/.test(readme) && /KauriramEnergy2026/.test(readme));

/* ══ Summary ══════════════════════════════════════════════════ */
console.log(`\n══ TIER35 bridge/settings/132kv round: ${pass} passed, ${fail} failed ══`);
if (fail > 0) process.exit(1);

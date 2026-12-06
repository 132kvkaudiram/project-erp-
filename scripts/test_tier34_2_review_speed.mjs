// TIER34.2 — REVIEW SPEED ROUND CONTRACT TESTS (05-Sep-2026)
// Owner directive: चरण-4 (Review Speed) — zoom-picker + one-tap
// prev-chain fix + 20-scan history dashboard; self-learning weights
// + zoom re-read deferred to the next round (design-sensitive).
// Every feature here lands with guards that pin it, then the full
// battery (build + lint + 20 suites) runs after each batch.
//
// Covers (one section per batch):
//   R1  ZoomableImage / zoomMath — full-screen pinch-zoom viewer
//       wired into BOTH OCR confirm modals
//   R2  One-tap prev-chain fix + swap fix chips in the readings
//       confirm modal (deterministic detection + tap-to-apply,
//       review-first: nothing auto-applies)
//   R3  Rolling 20-scan history ring buffer (both cameras push)
//       + collapsed history dashboard in LastAgentReportCard
//   INV Invariants — last-report write semantics, flow labels,
//       vote semantics, and quiet-surface rules stay untouched.
//
// Run from the codebase root (BOTH loaders — matches the audit
// script's registration):
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_tier34_2_review_speed.mjs
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

/* ══ R1 — zoom math (pure, behavioral) ══════════════════════ */
console.log('\n── R1: zoom viewer math (src/lib/zoomMath.js) ──');
const {
  clampZoomState,
  touchDistance,
  touchMidpoint,
  pinchTransform,
  zoomAtTransform,
  relPoint,
  ZOOM_MAX_SCALE,
  ZOOM_MIN_SCALE,
  ZOOM_DOUBLE_TAP_SCALE,
} = await import('../src/lib/zoomMath.js');

check('relPoint: absolute → center-relative conversion',
  JSON.stringify(relPoint(500, 300, 1000, 600)) === JSON.stringify({ x: 0, y: 0 }) &&
  JSON.stringify(relPoint(0, 0, 800, 400)) === JSON.stringify({ x: -400, y: -200 }));
check('relPoint: total on bad input',
  JSON.stringify(relPoint(NaN, undefined, 'x', null)) === JSON.stringify({ x: -0, y: -0 }));

check('bounds exported: 1..6, double-tap 2.5x',
  ZOOM_MIN_SCALE === 1 && ZOOM_MAX_SCALE === 6 && ZOOM_DOUBLE_TAP_SCALE === 2.5);

const c1 = clampZoomState(3.5, 100, -100);
check('clamp: sane state passes through', c1.scale === 3.5 && c1.x === 100 && c1.y === -100);
const c2 = clampZoomState(9, 0, 0);
check('clamp: scale capped at 6', c2.scale === 6);
const c3 = clampZoomState(0.2, 0, 0);
check('clamp: scale floored at 1', c3.scale === 1);
const c4 = clampZoomState(4, 100000, -100000);
check('clamp: translate bounded by 80×scale slack', c4.x === 320 && c4.y === -320);
const c5 = clampZoomState(NaN, NaN, NaN);
check('clamp: total on NaN input', c5.scale === 1 && c5.x === 0 && c5.y === 0);

check('touchDistance: basic', touchDistance({ clientX: 0, clientY: 0 }, { clientX: 30, clientY: 40 }) === 50);
check('touchDistance: missing touch → 0', touchDistance(null, { clientX: 1, clientY: 1 }) === 0);
check('touchMidpoint: basic', JSON.stringify(touchMidpoint({ clientX: 0, clientY: 0 }, { clientX: 100, clientY: 50 })) === JSON.stringify({ x: 50, y: 25 }));
check('touchMidpoint: missing → {0,0}', JSON.stringify(touchMidpoint(undefined, { clientX: 5, clientY: 5 })) === JSON.stringify({ x: 0, y: 0 }));

// Pinch: distance doubles → scale doubles; start midpoint's content
// stays pinned under the CURRENT midpoint (anchored transform).
const g = { startScale: 2, startDist: 200, startMid: { x: 300, y: 400 }, startTranslate: { x: 20, y: -30 } };
const p1 = pinchTransform(g, 400, { x: 300, y: 400 });
check('pinch: 2× finger distance → 2× scale', p1.scale === 4);
check('pinch: same midpoint → translate follows anchor exactly',
  Math.abs(p1.x - (300 - (300 - 20) * 2)) < 1e-9 && Math.abs(p1.y - (400 - (400 + 30) * 2)) < 1e-9);
const p2 = pinchTransform(g, 200, { x: 300, y: 400 });
check('pinch: same distance → identity', p2.scale === 2 && p2.x === 20 && p2.y === -30);
const p3 = pinchTransform(g, 100, { x: 100, y: 100 });
check('pinch: shrink below 1 later clamped by caller, math still sound', p3.scale === 1);
const p4 = pinchTransform(null, 100, { x: 0, y: 0 });
check('pinch: null gesture → identity (never a wild zoom)', p4.scale === 1 && p4.x === 0 && p4.y === 0);
const p5 = pinchTransform({ startScale: 2, startDist: 0, startMid: { x: 1, y: 1 }, startTranslate: { x: 0, y: 0 } }, 50, { x: 1, y: 1 });
check('pinch: zero startDist degrades to identity', p5.scale === 1 && p5.x === 0 && p5.y === 0);

// zoomAt math is CENTER-RELATIVE (component converts clientX/Y via
// relPoint first) — focus values below are relative to viewport center.
const z1 = zoomAtTransform({ scale: 2, x: 0, y: 0 }, 2, 0, 0);
check('zoomAt: 2× at center keeps center pinned', z1.scale === 4 && z1.x === 0 && z1.y === 0);
const z2 = zoomAtTransform({ scale: 1, x: 0, y: 0 }, 2, 50, 40);
check('zoomAt: focus point stays under the finger',
  z2.scale === 2 && z2.x === -50 && z2.y === -40);
check('zoomAt: anchored round-trip — content at focus maps back to focus',
  (() => { const c = { x: 50 - 0, y: 40 - 0 }; return (c.x * 2 + z2.x) === 50 && (c.y * 2 + z2.y) === 40; })());
const z3 = zoomAtTransform({ scale: 4, x: 0, y: 0 }, 8, 0, 0);
check('zoomAt: capped at max scale', z3.scale === 6);
const z4 = zoomAtTransform(undefined, 2, 0, 0);
check('zoomAt: total on undefined prev', z4.scale === 2);
const z5 = zoomAtTransform({ scale: 1, x: 0, y: 0 }, 3, 400, 300);
check('zoomAt: extreme focus clamped by the ±80·scale slack',
  z5.scale === 3 && z5.x === -240 && z5.y === -240);

/* ══ R3 — scan history ring buffer (pure + localStorage mock) ══ */
console.log('\n── R3: 20-scan history ring buffer (src/lib/scanHistory.js) ──');
const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};
const {
  pushScanReport,
  readScanHistory,
  clearScanHistory,
  normalizeScanEntry,
  SCAN_HISTORY_KEY,
  SCAN_HISTORY_CAP,
} = await import('../src/lib/scanHistory.js');

check('history key + cap exported', SCAN_HISTORY_KEY === 'ocrScanHistory' && SCAN_HISTORY_CAP === 20);

const mkAgent = (tag, status, perfect) => ({ tag, status, perfect, rowsMatched: 18, rowsSeen: 19, ms: 1234, detail: 'x'.repeat(400) });
check('normalize: whitelists fields + slices detail to 160',
  normalizeScanEntry({ at: 't', date: 'd', flow: 'readings', agents: [mkAgent('m1', 'ok', true)], race: { totalMs: 5, votedWith: 4, lastResortUsed: false, mode: 'fast', junk: 1 } }).agents[0].detail.length === 160);
check('normalize: flow remarks preserved', normalizeScanEntry({ flow: 'remarks', agents: [mkAgent('m', 'ok', true)] }).flow === 'remarks');
check('normalize: unknown flow defaults to readings', normalizeScanEntry({ flow: 'weird', agents: [mkAgent('m', 'ok', true)] }).flow === 'readings');
check('normalize: null entry → null', normalizeScanEntry(null) === null);
check('normalize: entry without agents → empty (push skips)', normalizeScanEntry({ flow: 'readings' }).agents.length === 0);

check('push → read round-trip (newest first)',
  (() => { pushScanReport({ at: 'a1', flow: 'readings', agents: [mkAgent('m', 'ok', true)] }); const h = readScanHistory(); return h.length === 1 && h[0].at === 'a1'; })());
check('second push lands at the head',
  (() => { pushScanReport({ at: 'a2', flow: 'remarks', agents: [mkAgent('m', 'ok', false)] }); const h = readScanHistory(); return h.length === 2 && h[0].at === 'a2' && h[1].at === 'a1'; })());
check('entry without agents is NOT pushed',
  (() => { const before = readScanHistory().length; const ok = pushScanReport({ at: 'a3', flow: 'readings' }); return ok === false && readScanHistory().length === before; })());

check('cap: 25 pushes → 20 kept, oldest dropped, newest kept',
  (() => {
    clearScanHistory();
    for (let i = 0; i < 25; i++) pushScanReport({ at: `s${i}`, flow: 'readings', agents: [mkAgent('m', 'ok', true)] });
    const h = readScanHistory();
    return h.length === 20 && h[0].at === 's24' && h[19].at === 's5';
  })());

check('corrupt JSON degrades to []',
  (() => { _ls[SCAN_HISTORY_KEY] = '{not json'; return readScanHistory().length === 0; })());
check('non-array storage degrades to []',
  (() => { _ls[SCAN_HISTORY_KEY] = '"a string"'; return readScanHistory().length === 0; })());
check('empty agents entries filtered on read',
  (() => { _ls[SCAN_HISTORY_KEY] = JSON.stringify([{ at: 'x', flow: 'readings' }, { at: 'y', flow: 'readings', agents: [mkAgent('m', 'ok', true)] }]); const h = readScanHistory(); return h.length === 1 && h[0].at === 'y'; })());

check('clear removes ONLY the history key (last-report entry survives)',
  (() => { _ls[SCAN_HISTORY_KEY] = '[]'; _ls['ocrLastAgentReport'] = 'keep'; clearScanHistory(); return _ls[SCAN_HISTORY_KEY] === undefined && _ls['ocrLastAgentReport'] === 'keep'; })());

check('push never throws when storage quota-explodes',
  (() => {
    const orig = globalThis.localStorage.setItem;
    globalThis.localStorage.setItem = () => { throw new Error('QuotaExceededError'); };
    let threw = false, ok = null;
    try { ok = pushScanReport({ at: 'q', flow: 'readings', agents: [mkAgent('m', 'ok', true)] }); } catch { threw = true; }
    globalThis.localStorage.setItem = orig;
    return !threw && ok === false;
  })());

/* ══ R1 wiring — both modals render the zoom viewer ═════════ */
console.log('\n── R1 wiring: zoom viewer in BOTH OCR confirm modals ──');
const deSrc = readFileSync('src/components/DailyEntry.jsx', 'utf-8');
const spSrc = readFileSync('src/components/SupplyPosition.jsx', 'utf-8');
const ziSrc = readFileSync('src/components/ZoomableImage.jsx', 'utf-8');
const zmSrc = readFileSync('src/lib/zoomMath.js', 'utf-8');
const larcSrc = readFileSync('src/components/LastAgentReportCard.jsx', 'utf-8');
const arpSrc = readFileSync('src/components/AgentReportPanel.jsx', 'utf-8');
const ocrSrc = readFileSync('src/lib/ocr.js', 'utf-8');

check('ZoomableImage.jsx shared component exists (default export)',
  ziSrc.includes('export default function ZoomableImage'));
check('ZoomableImage imports the pure zoom math (no inline magic)',
  ziSrc.includes("from '../lib/zoomMath.js'") && ziSrc.includes('pinchTransform(g, touchDistance(a, b), relMid(a, b))'));
check('component converts absolute focus to center-relative (relPoint)',
  ziSrc.includes('relPoint(clientX, clientY, window.innerWidth, window.innerHeight)') && ziSrc.includes('startMid: relMid(a, b)'));
check('zoom overlay stops native scroll/zoom (touch-action none)',
  ziSrc.includes("touchAction: 'none'"));
check('zoom overlay never leaks into print/PDF (no-print)',
  /className="fixed inset-0[^\"]*no-print/.test(ziSrc));
check('viewer closes via ✕ + backdrop tap at 1x + ESC',
  ziSrc.includes('Close zoom viewer') && ziSrc.includes('closeBackdrop') && ziSrc.includes("'Escape'"));
check('rAF batched updates (window-qualified for old WebViews)',
  ziSrc.includes('window.requestAnimationFrame(flushView)') && ziSrc.includes('window.cancelAnimationFrame(rafRef.current)'));
check('wheel zoom uses a NATIVE non-passive listener',
  ziSrc.includes("addEventListener('wheel', onNativeWheel, { passive: false })"));
check('double-tap → 2.5x, tap-zoomed → back to 1x',
  ziSrc.includes('ZOOM_DOUBLE_TAP_SCALE') && ziSrc.includes("setView({ scale: 1, x: 0, y: 0 })"));
check('DailyEntry readings modal renders <ZoomableImage>',
  /<ZoomableImage\s+src=\{imageUrl\}/.test(deSrc));
check('SupplyPosition टिप्पणी modal renders <ZoomableImage>',
  /<ZoomableImage\s+src=\{imageUrl\}/.test(spSrc));
check('both modals keep the zoom HINT line (quiet surface)',
  deSrc.includes('🔍 फोटो पर tap करके बड़ा करें') && spSrc.includes('🔍 फोटो पर tap करके बड़ा करें'));
check('zoom thumbnail keeps the old max-h sizing',
  ziSrc.includes("className || 'max-h-48'") && deSrc.includes('className="max-h-48"') && spSrc.includes('className="max-h-56"'));

/* ══ R2 — one-tap prev-chain + swap fixes ═══════════════════ */
console.log('\n── R2: one-tap prev-chain fix + swap fix (readings modal) ──');
check('OcrConfirmModal accepts prevDayReadings + existingReadings props',
  /function OcrConfirmModal\(\{[^}]*prevDayReadings[^}]*existingReadings[^}]*\}\)/.test(deSrc));
check('modal receives the chain context from the parent state',
  deSrc.includes('prevDayReadings={ocrPreview.prevDayReadings}') && deSrc.includes('existingReadings={ocrPreview.existingReadings}'));
check('parent snapshots BOTH contexts into ocrPreview',
  /setOcrPreview\(\{ readings, imageUrl: croppedDataUri, prevDayReadings, existingReadings \}\)/.test(deSrc));
check('chain-fix rule = form prev BLANK + AI prev ≠ yesterday curr (sanity-rule parity)',
  deSrc.includes('canChainFix: !prevInForm && numPrev !== null && ydCurr !== null && numPrev !== ydCurr'));
check('swap-fix rule = curr < prev (reversed pair)',
  deSrc.includes('canSwapFix: numPrev !== null && numCurr !== null && numCurr < numPrev'));
check('chain fix writes the trusted yesterday-curr into edited prev',
  /applyChainFix = \(key, ydCurr\) =>[\s\S]{0,200}prev: ydCurr/.test(deSrc));
check('swap fix swaps prev↔curr inside edited',
  /applySwapFix = \(key\) =>[\s\S]{0,300}prev: cur\.curr, curr: cur\.prev/.test(deSrc));
check('🔗 chip shows the value it will apply',
  /🔗 prev → \{r\.ydCurr\}/.test(deSrc) && /applyChainFix\(r\.key, r\.ydCurr\)/.test(deSrc));
check('⇄ chip swaps on tap', /applySwapFix\(r\.key\)/.test(deSrc));
check('fix column renders ONLY when a fixable row exists (quiet surface)',
  deSrc.includes('const anyFix = rows.some(r => r.canChainFix || r.canSwapFix);') && /\{anyFix && <th/.test(deSrc) && /\{anyFix && \(\s*<td/.test(deSrc));
check('chain-fix tooltip warns against meter-reset case (review-first)',
  deSrc.includes('meter change/reset हुआ है तो न लगाएँ'));
check('explainer teaches the two chips',
  deSrc.includes('🔗 = prev कल की curr से मिलाने का one-tap fix') && deSrc.includes('⇄ = उलटी जोड़ी swap का fix'));
check('existing vote-split candidate picker untouched (pickCandidate)',
  deSrc.includes('const pickCandidate = (key, vote) =>'));

/* ══ R3 wiring — both cameras push, card shows the dashboard ══ */
console.log('\n── R3 wiring: history push + dashboard rendering ──');
check('DailyEntry (readings camera) pushes into scan history',
  deSrc.includes("import { pushScanReport } from '../lib/scanHistory.js';") && /pushScanReport\(reportEntry\);/.test(deSrc));
check('SupplyPosition (टिप्पणी camera) pushes into scan history',
  spSrc.includes("import { pushScanReport } from '../lib/scanHistory.js';") && /pushScanReport\(reportEntry\);/.test(spSrc));
check('readings write keeps flow:\'readings\' (dashboard distinguishes flows)',
  /flow: 'readings',\s*\n\s*agents: readings\.__agents,/.test(deSrc));
check('remarks write keeps flow:\'remarks\'',
  /flow: 'remarks',\s*\n\s*agents: remarks\.__agents,/.test(spSrc));
check('LastAgentReportCard reads + clears the history',
  larcSrc.includes('readScanHistory') && larcSrc.includes('clearScanHistory') && larcSrc.includes('SCAN_HISTORY_CAP'));
check('history section collapsed by default (historyOpen starts false)',
  /useState\(false\)/.test(larcSrc) && /setHistoryOpen/.test(larcSrc));
check('history section renders ONLY when history exists (quiet surface)',
  /\{history\.length > 0 && \(/.test(larcSrc));
check('summary line shows count/cap + avg race + TIMEOUT trend',
  larcSrc.includes('पिछले {history.length}/{SCAN_HISTORY_CAP} scans') && larcSrc.includes('औसत race') && larcSrc.includes('TIMEOUT'));
check('per-scan expand shows that scan\'s agent lines',
  /openScan === i && \(/.test(larcSrc) && /s\.agents\.map\(\(a, j\) =>/.test(larcSrc));
check('history clear button separate from last-report हटाएँ',
  larcSrc.includes('पूरा history हटाएँ'));
check('AgentReportPanel: aborted racer shows SAVED badge (not a failure)',
  arpSrc.includes("aborted: 'SAVED'") && arpSrc.includes("a.status === 'aborted'"));

/* ══ INV — invariants from earlier rounds stay pinned ═══════ */
console.log('\n── INV: invariants (write semantics, vote, quiet surfaces) ──');
check('INV: last-report entry still written (readings camera)',
  deSrc.includes("'ocrLastAgentReport'") && /localStorage\.setItem\(\s*'ocrLastAgentReport',\s*JSON\.stringify\(reportEntry\)/.test(deSrc));
check('INV: last-report entry still written (टिप्पणी camera)',
  spSrc.includes("'ocrLastAgentReport'") && /localStorage\.setItem\(\s*'ocrLastAgentReport',\s*JSON\.stringify\(reportEntry\)/.test(spSrc));
check('INV: LastAgentReportCard still never null-renders',
  !larcSrc.includes('return null;') && larcSrc.includes('अभी कोई AI scan रिपोर्ट सेव नहीं है'));
check('INV: flow badges unchanged (readings / remarks cameras)',
  larcSrc.includes("readings: '📷 Daily Entry — readings camera'") && larcSrc.includes("remarks: '⚡ Supply Position — टिप्पणी camera'"));
check('INV: card still rendered in Settings + Supply Position',
  readFileSync('src/components/Settings.jsx', 'utf-8').includes('<LastAgentReportCard />') && spSrc.includes('<LastAgentReportCard />'));
check('INV: vote semantics untouched (≥75% verified, weak → conflict chips)',
  ocrSrc.includes('agreeFrac >= 0.75') && ocrSrc.includes('merged.__conflict = conflicts'));
check('INV: sanity prev-chain rule parity with the chip rule',
  ocrSrc.includes('val.prev === ydCurr') && ocrSrc.includes('OCR prev=${val.prev} ≠ yesterday\'s curr'));
check('INV: duo race order untouched (anchor 3.8-flash first)',
  /'gemini-3\.8-flash'/.test(ocrSrc) && ocrSrc.indexOf("'gemini-3.8-flash'") < ocrSrc.indexOf("'gemini-3.1-pro'"));
check('INV: no new TODO/FIXME markers left behind',
  ![deSrc, spSrc, ziSrc, larcSrc, zmSrc].some(s => /\/\/\s*(TODO|FIXME|XXX)\b/.test(s)));

console.log(`\n${'─'.repeat(50)}`);
console.log(`RESULT: ${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail > 0 ? 1 : 0);

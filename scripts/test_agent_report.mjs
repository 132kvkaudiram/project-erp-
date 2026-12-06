// AGENT TELEMETRY CONTRACT TESTS — "how many AIs read perfectly?"
// Pins the per-agent scorecard attached to every consensus read:
//   scoreReaderAgreement / buildAgentReport / agentReportLine +
//   the voteReadings integration that answers the owner's question
//   (3 PERFECT + 1 PARTIAL when 3 of 4 readers agree on every row).
// Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_agent_report.mjs
import assert from 'node:assert';
import fs from 'node:fs';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

console.log('\n── Agent scorecard: pure-function contracts ──');

const { scoreReaderAgreement, buildAgentReport, agentReportLine, voteReadings } =
  await import('../src/lib/ocr.js');

// ── scoreReaderAgreement ─────────────────────────────────────────
const merged = {
  f1: { prev: 100, curr: 200 },
  f2: { prev: 1.5, curr: 2.5 },
  f3: { prev: null, curr: null },   // empty final row — never graded
  __verified: ['f1'],               // metadata — skipped
};

const perfectReader = { f1: { prev: 100, curr: 200 }, f2: { prev: 1.5, curr: 2.5 } };
const s1 = scoreReaderAgreement(perfectReader, merged);
check('perfect reader: seen 2 matched 2', s1.rowsSeen === 2 && s1.rowsMatched === 2);
check('perfect reader: perfect=true, accuracy=1', s1.perfect === true && s1.accuracy === 1);

const partialReader = { f1: { prev: 100, curr: 200 }, f2: { prev: 1.5, curr: 9.9 } };
const s2 = scoreReaderAgreement(partialReader, merged);
check('partial reader: mismatched 1, perfect=false', s2.rowsMismatched === 1 && s2.perfect === false);
check('partial reader: accuracy 0.5', s2.accuracy === 0.5);

const abstainer = { f1: { prev: 100, curr: 200 } };
const s3 = scoreReaderAgreement(abstainer, merged);
check('abstained row counts, does not penalize', s3.rowsAbstained === 1 && s3.rowsSeen === 1 && s3.perfect === true);

const blank = scoreReaderAgreement({}, merged);
check('blank reader: accuracy null, perfect false', blank.accuracy === null && blank.perfect === false);

const strNums = scoreReaderAgreement({ f1: { prev: '100', curr: '200' } }, merged);
check('string numbers normalize ("200" == 200)', strNums.rowsMatched === 1);

check('null merged does not throw', scoreReaderAgreement(perfectReader, null).rowsSeen === 0);
check('null reader does not throw', scoreReaderAgreement(null, merged).rowsSeen === 0);

// ── buildAgentReport ─────────────────────────────────────────────
const entries = [
  { tag: 'gemini-3.7-flash', role: 'anchor', status: 'ok', ms: 2345.6, result: perfectReader },
  { tag: 'gemini-3.1-pro', role: 'pro', status: 'timeout', ms: 12000, detail: 'abstained at 12s budget' },
  { tag: 'gemini-3.1-flash-lite', role: 'flashLite', status: 'error', ms: 800,
    detail: '429 quota exceeded', result: null },
  { tag: 'muse-spark-1.3', role: 'muse', status: 'single', ms: 3100, result: perfectReader,
    detail: 'sole survivor — race degraded to a single read' },
  { tag: 'mimo-2.5', role: 'lastResort', status: 'last-resort', ms: null,
    detail: 'engaged after all 4 fast readers failed' },
];
const report = buildAgentReport(entries, { mode: 'fast', merged, totalMs: 3456.7, votedWith: 2 });

check('ok agent scored against merged (perfect)', report.agents[0].perfect === true && report.agents[0].rowsMatched === 2);
check('ok agent ms rounded', report.agents[0].ms === 2346);
check('timeout agent NOT scored (accuracy null)', report.agents[1].accuracy === null && report.agents[1].perfect === false);
check('timeout agent keeps detail + ms', report.agents[1].detail === 'abstained at 12s budget' && report.agents[1].ms === 12000);
check('error agent detail captured', report.agents[2].detail === '429 quota exceeded');
check('single agent NOT scored even with merged present', report.agents[3].accuracy === null);
check('last-resort agent shape', report.agents[4].status === 'last-resort' && report.agents[4].ms === null);
check('race totalMs rounded', report.race.totalMs === 3457);
check('race votedWith override honored', report.race.votedWith === 2);
check('race flags default false', report.race.lastResortUsed === false && report.race.degraded === false);
check('race mode default fast', report.race.mode === 'fast');

const defaulted = buildAgentReport(
  [{ tag: 'a', status: 'ok', result: perfectReader }, { tag: 'b', status: 'ok', result: partialReader }],
  { merged }
);
check('votedWith defaults to count of ok agents', defaulted.race.votedWith === 2);
check('partial ok agent accuracy < 1', defaulted.agents[1].accuracy === 0.5);

const empty = buildAgentReport([], {});
check('empty entries → empty agents + race defaults', empty.agents.length === 0 && empty.race.totalMs === null);
check('null entries tolerated', buildAgentReport(null, {}).agents.length === 0);

// ── agentReportLine (console format) ─────────────────────────────
check('PERFECT line', agentReportLine(report.agents[0]).includes('PERFECT') && agentReportLine(report.agents[0]).includes('2/2'));
check('PARTIAL line shows offset count', agentReportLine(defaulted.agents[1]).includes('PARTIAL') && agentReportLine(defaulted.agents[1]).includes('1 off'));
check('TIMEOUT line', agentReportLine(report.agents[1]).includes('TIMED OUT'));
check('ERROR line carries detail', agentReportLine(report.agents[2]).includes('ERROR') && agentReportLine(report.agents[2]).includes('429'));
check('SOLE SURVIVOR line', agentReportLine(report.agents[3]).includes('SOLE SURVIVOR'));
check('LAST-RESORT line', agentReportLine(report.agents[4]).includes('LAST-RESORT'));
check('null-safe line', typeof agentReportLine(undefined) === 'string');
check('no-ms line uses dash', agentReportLine(report.agents[4]).includes('—'));

console.log('\n── Integration: 4-reader vote → who read perfectly ──');

// The owner's exact scenario: 3 of 4 readers agree everywhere, the 4th
// diverges on one row. The merged majority answer is the sheet; the
// scorecard must then say 3 PERFECT + 1 PARTIAL.
const quad = [
  { tag: 'gemini-3.7-flash', result: { A: { prev: 1, curr: 2 }, B: { prev: 3, curr: 4 } } },
  { tag: 'gemini-3.1-flash-lite', result: { A: { prev: 1, curr: 2 }, B: { prev: 3, curr: 4 } } },
  { tag: 'muse-spark-1.3', result: { A: { prev: 1, curr: 2 }, B: { prev: 3, curr: 4 } } },
  { tag: 'gemini-3.1-pro', result: { A: { prev: 1, curr: 2 }, B: { prev: 3, curr: 9 } } },
];
const voted = voteReadings(quad, {}, {});
check('3/4 vote → both rows verified', voted.__verified.length === 2 && voted.__conflict.length === 0);
check('merged picked the majority B=4', voted.B.curr === 4);

const quadReport = buildAgentReport(
  quad.map(r => ({ tag: r.tag, role: r.tag, status: 'ok', ms: 1000, result: r.result })),
  { mode: 'fast', merged: voted, totalMs: 1234, votedWith: 4 }
);
const perfectCount = quadReport.agents.filter(a => a.perfect).length;
const partialAgent = quadReport.agents.find(a => a.tag === 'gemini-3.1-pro');
check('scorecard: 3 of 4 agents PERFECT', perfectCount === 3);
check('divergent agent PARTIAL with 1 off', partialAgent && partialAgent.perfect === false && partialAgent.rowsMismatched === 1 && partialAgent.rowsMatched === 1);

// __-metadata must never leak into votes or scores.
const withMeta = { __agents: [{ tag: 'x', status: 'ok' }], A: { prev: 1, curr: 2 } };
const votedMeta = voteReadings([
  { tag: 'm1', result: withMeta },
  { tag: 'm2', result: { A: { prev: 1, curr: 2 } } },
], {}, {});
check('reader carrying __agents does not corrupt the vote', votedMeta.A.curr === 2 && !('__agents' in Object.keys(votedMeta)));
const metaScore = scoreReaderAgreement(withMeta, votedMeta);
check('scoreReaderAgreement skips __agents key', metaScore.rowsSeen === 1 && metaScore.rowsMatched === 1);

console.log('\n── Wiring: telemetry attached end-to-end ──');

const ocrSrc = fs.readFileSync('src/lib/ocr.js', 'utf8');
const deSrc = fs.readFileSync('src/components/DailyEntry.jsx', 'utf8');
const stSrc = fs.readFileSync('src/components/Settings.jsx', 'utf8');
const spSrc = fs.readFileSync('src/components/SupplyPosition.jsx', 'utf8');
const arpSrc = fs.readFileSync('src/components/AgentReportPanel.jsx', 'utf8');
const larcSrc = fs.readFileSync('src/components/LastAgentReportCard.jsx', 'utf8');

// ★ TIER34: wrapper now carries settlement tracking (early-exit) —
// shape updated from jobs.map(j => ...) to jobs.map((j, i) => ...).
check('ocr.js: per-job timing wrappers present',
  ocrSrc.includes('const timed = jobs.map((j, i) =>') &&
  ocrSrc.includes('onWrapperSettle(i, w)'));
check('ocr.js: scorecard attached to voted result', ocrSrc.includes('attachAgentReport(voted, report)'));
check('ocr.js: scorecard attached to single-read path', ocrSrc.includes('attachAgentReport(res, report)'));
check('ocr.js: scorecard attached to dual-read vote', ocrSrc.includes('attachAgentReport(voted, report);'));
check('ocr.js: console scorecard log', ocrSrc.includes('agent scorecard — who read perfectly'));
check('ocr.js: last-resort entry appended', ocrSrc.includes("status: 'last-resort'"));
check('ocr.js: duplicate reader relabeled', ocrSrc.includes("statusByJob[readers[i].jobIndex] = 'duplicate'"));
check('DailyEntry: AgentReportPanel rendered in modal', deSrc.includes('<AgentReportPanel agents={readings?.__agents}'));
check('DailyEntry: report persisted to localStorage', deSrc.includes("'ocrLastAgentReport'"));
check('DailyEntry: report marked flow:readings (which camera)', deSrc.includes("flow: 'readings'"));
check('Settings: LastAgentReportCard rendered', stSrc.includes('<LastAgentReportCard />'));

console.log('\n── Wiring (05-Sep-2026 owner device-round): BOTH cameras persist the report ──');

// Owner went to Settings → "Last AI Scan Report" after a टिप्पणी scan
// and found NOTHING: (1) the Supply-Position remarks camera never
// wrote the entry, (2) the card rendered null when empty. Both are
// now pinned here.
check('SupplyPosition: remarks scan persists agent report', spSrc.includes("'ocrLastAgentReport'"));
check('SupplyPosition: remarks report marked flow:remarks', spSrc.includes("flow: 'remarks'"));
check('SupplyPosition: remarks confirm-modal shows per-racer scorecard',
  spSrc.includes('<AgentReportPanel agents={remarks?.__agents}'));
check('SupplyPosition: Last AI Scan Report card rendered (next to push card)',
  spSrc.includes('<LastAgentReportCard />'));
check('AgentReportPanel.jsx shared component exists',
  arpSrc.includes('export default function AgentReportPanel'));
check('AgentReportPanel: TIMEOUT status label kept', arpSrc.includes('timeout: \'TIMEOUT\''));
check('LastAgentReportCard.jsx shared component exists',
  larcSrc.includes('export default function LastAgentReportCard'));
check('LastAgentReportCard: ALWAYS visible (no null-render when empty)',
  !larcSrc.includes('return null;') && larcSrc.includes('अभी कोई AI scan रिपोर्ट सेव नहीं है'));
check('LastAgentReportCard: flow badge distinguishes the two cameras',
  larcSrc.includes("readings: '📷 Daily Entry — readings camera'") &&
  larcSrc.includes("remarks: '⚡ Supply Position — टिप्पणी camera'"));
check('LastAgentReportCard: timeout line still rendered',
  larcSrc.includes("a.status === 'timeout'"));

console.log(`\n${'─'.repeat(50)}`);
console.log(`RESULT: ${pass} passed, ${fail} failed, ${pass + fail} total`);
process.exit(fail > 0 ? 1 : 0);

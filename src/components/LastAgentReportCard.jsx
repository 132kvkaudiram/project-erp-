import React, { useEffect, useState } from 'react';
import {
  readScanHistory,
  clearScanHistory,
  SCAN_HISTORY_CAP,
} from '../lib/scanHistory.js';

/* ── Last AI Scan Report (shared agent-scorecard viewer, 05-Sep-2026)
   EXTRACTED from Settings.jsx + upgraded after the owner's device
   round (05-Sep-2026 evening): the owner went to Settings →
   "Last AI Scan Report" to see which of the 4 racers had TIMEOUT —
   and the card was NOT THERE. Two root causes, both fixed here and
   in the callers:
     (1) only the Daily-Entry readings camera persisted the report —
         the Supply-Position टिप्पणी camera (the owner's main camera)
         never wrote 'ocrLastAgentReport', so the report stayed empty
         forever. Both flows now persist it (flow:'readings' /
         flow:'remarks') — see DailyEntry.jsx / SupplyPosition.jsx.
     (2) this card used to render NOTHING until a report existed —
         the operator could not even find the feature. It now ALWAYS
         renders: an explicit empty state points to the two OCR
         cameras, and a flow badge shows WHICH camera's last scan
         this scorecard belongs to.
   Reads the 'ocrLastAgentReport' entry both scanners write, so the
   owner can audit "who read perfectly / who timed out?" AFTER the
   confirm modal is closed. Rendered in BOTH the Settings tab and
   the Supply Position tab (next to the 🚀 AppSavy push card).

   ★ TIER34.2 (चरण 4 Review Speed): a collapsed-by-default
   "last 20 scans" history section at the bottom of the card —
   both cameras push every scan into the 'ocrScanHistory' ring
   buffer, so the owner can see the TREND (which racer keeps
   timing out, is the race getting slower) instead of a single
   snapshot. Quiet surface: one summary line until tapped. */
const OCR_REPORT_KEY = 'ocrLastAgentReport';

const FLOW_LABELS = {
  readings: '📷 Daily Entry — readings camera',
  remarks: '⚡ Supply Position — टिप्पणी camera',
};
const FLOW_SHORT = {
  readings: '📷 readings',
  remarks: '⚡ टिप्पणी',
};

export default function LastAgentReportCard() {
  const [report, setReport] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [openScan, setOpenScan] = useState(-1); // expanded history index

  useEffect(() => {
    try {
      const raw = localStorage.getItem(OCR_REPORT_KEY);
      if (raw) setReport(JSON.parse(raw));
    } catch { /* corrupt entry — ignore */ }
    setHistory(readScanHistory());
  }, []);

  const clear = () => {
    try { localStorage.removeItem(OCR_REPORT_KEY); } catch { /* ignore */ }
    setReport(null);
  };

  const clearHistory = () => {
    clearScanHistory();
    setHistory([]);
    setOpenScan(-1);
  };

  const hasReport = report && Array.isArray(report.agents) && report.agents.length > 0;
  const flowLabel = FLOW_LABELS[report?.flow] || null;

  const line = (a) => {
    const secs = typeof a.ms === 'number' ? `${(a.ms / 1000).toFixed(1)}s` : '—';
    if (a.status === 'ok') return a.perfect ? `✓ PERFECT — ${a.rowsMatched}/${a.rowsSeen} rows · ${secs}` : `PARTIAL — ${a.rowsMatched}/${a.rowsSeen} rows (${a.rowsMismatched} off) · ${secs}`;
    if (a.status === 'timeout') return `⏱ timed out — ${a.detail || 'abstained'}`;
    if (a.status === 'error') return `✗ error — ${a.detail || 'failed'}`;
    if (a.status === 'duplicate') return `dropped — ${a.detail || 'duplicate model'}`;
    if (a.status === 'single') return `sole survivor — ${a.detail || 'no vote'} · ${secs}`;
    if (a.status === 'last-resort') return `MiMo last-resort — engaged after all fast readers failed`;
    if (a.status === 'aborted') return `⏹ skipped — unanimous early-exit (quota saved)`;
    return a.status;
  };

  // History aggregate for the collapsed summary line (plain consts —
  // the card itself must never null-render, so no early returns).
  const histRaces = history.filter(s => typeof s.race?.totalMs === 'number');
  const histAvgSec = histRaces.length
    ? (histRaces.reduce((t, s) => t + s.race.totalMs, 0) / histRaces.length / 1000).toFixed(1)
    : null;
  const histTimeouts = history.reduce(
    (t, s) => t + s.agents.filter(a => a.status === 'timeout').length, 0
  );

  const scanTitle = (s) => {
    const dt = s.at ? new Date(s.at) : null;
    const when = dt && !Number.isNaN(dt.getTime())
      ? `${dt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} ${dt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`
      : (s.date || '—');
    return when;
  };

  return (
    <div className="card p-4 border-2 border-violet-100">
      <div className="flex items-start gap-3 mb-3">
        <span className="text-2xl">🤖</span>
        <div className="flex-1">
          <h3 className="font-bold text-violet-900">Last AI Scan Report</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            पिछले OCR scan में कौनसे AI ने कितनी rows एकदम सही पढ़ीं — scan के बाद भी यहाँ check करें।
          </p>
        </div>
        {hasReport && (
          <button onClick={clear} className="btn-ghost text-xs shrink-0">हटाएँ</button>
        )}
      </div>

      {!hasReport ? (
        <p className="text-xs text-slate-600 bg-violet-50/60 border border-dashed border-violet-200 rounded-lg px-3 py-2.5 leading-relaxed">
          अभी कोई AI scan रिपोर्ट सेव नहीं है। कोई भी OCR camera चलाएँ —
          <b> Daily Entry</b> का 📷 readings camera या <b>Supply Position</b> का
          ⚡ टिप्पणी (Trip/B-D/S-D) camera — scan पूरा होते ही यहाँ उस race के
          सारे AI readers का scorecard दिखेगा (PERFECT / PARTIAL / TIMEOUT / ERROR)।
        </p>
      ) : (
        <div className="text-xs text-slate-600 space-y-1">
          <p>
            {flowLabel && <><b className="text-violet-800">{flowLabel}</b> · </>}
            <b className="text-emerald-700">
              {report.agents.filter(a => a.status === 'ok' && a.perfect).length}/
              {report.agents.filter(a => a.status === 'ok' || a.status === 'single').length}
            </b> agents read perfectly
            {report.race?.totalMs ? <> · race <b>{(report.race.totalMs / 1000).toFixed(1)}s</b></> : null}
            {typeof report.race?.votedWith === 'number' ? <> · vote में {report.race.votedWith} readers</> : null}
            {report.race?.lastResortUsed ? <> · <b className="text-violet-700">MiMo last-resort</b></> : null}
            {report.date ? <> · entry date <b>{report.date}</b></> : null}
            {report.at ? <> · {new Date(report.at).toLocaleString()}</> : null}
          </p>
          <ul className="mt-1 space-y-0.5 text-[11px] text-slate-700">
            {report.agents.map((a, i) => (
              <li key={i} className="flex gap-2 items-baseline">
                <span className="text-slate-400 shrink-0">•</span>
                <span className="font-mono text-slate-800 shrink-0" title={a.tag}>{a.tag}</span>
                <span className="text-slate-500 truncate">{line(a)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* ★ TIER34.2 — rolling 20-scan history (collapsed by default) */}
      {history.length > 0 && (
        <div className="mt-3 border-t border-violet-100 pt-2">
          <button
            onClick={() => setHistoryOpen(o => !o)}
            className="w-full flex items-center justify-between gap-2 text-left hover:bg-violet-50/60 rounded-lg px-2 py-1.5 transition"
          >
            <span className="text-xs font-semibold text-violet-800 truncate">
              🕘 पिछले {history.length}/{SCAN_HISTORY_CAP} scans
              {histAvgSec && <span className="text-slate-500 font-normal"> · औसत race {histAvgSec}s</span>}
              {histTimeouts > 0 && <span className="text-rose-600 font-normal"> · {histTimeouts} TIMEOUT</span>}
            </span>
            <span className="text-slate-400 text-xs shrink-0">{historyOpen ? '▲' : '▼'}</span>
          </button>
          {historyOpen && (
            <div className="px-2 pb-1 space-y-1">
              <p className="text-[10px] text-slate-500">
                हर scan की race का scorecard (दोनों cameras) — trend देखें: कौनसा racer बार-बार timeout हो रहा है।
                एक scan पर tap करके उसके सारे AI readers देखें।
              </p>
              {history.map((s, i) => {
                const answered = s.agents.filter(a => a.status === 'ok' || a.status === 'single').length;
                const perfect = s.agents.filter(a => a.status === 'ok' && a.perfect).length;
                const sec = typeof s.race?.totalMs === 'number' ? (s.race.totalMs / 1000).toFixed(1) : null;
                return (
                  <div key={i} className="text-[11px]">
                    <button
                      onClick={() => setOpenScan(openScan === i ? -1 : i)}
                      className="w-full flex items-center gap-2 text-left rounded-lg px-2 py-1 hover:bg-slate-50 transition"
                    >
                      <span className="text-slate-400 shrink-0">{openScan === i ? '▾' : '▸'}</span>
                      <span className="font-semibold text-slate-700 tabular-nums shrink-0">{scanTitle(s)}</span>
                      <span className="shrink-0">{FLOW_SHORT[s.flow] || ''}</span>
                      <span className="tabular-nums shrink-0">
                        <b className={perfect === answered ? 'text-emerald-700' : 'text-amber-700'}>{perfect}/{answered}</b>
                      </span>
                      {sec && <span className="text-slate-500 tabular-nums shrink-0">{sec}s</span>}
                      {s.race?.lastResortUsed && <span className="text-violet-700 shrink-0">MiMo</span>}
                    </button>
                    {openScan === i && (
                      <ul className="ml-6 space-y-0.5 text-[10px] text-slate-600 border-l-2 border-violet-100 pl-2 my-1">
                        {s.agents.map((a, j) => (
                          <li key={j} className="flex gap-2 items-baseline">
                            <span className="text-slate-300 shrink-0">•</span>
                            <span className="font-mono text-slate-700 shrink-0" title={a.tag}>{a.tag}</span>
                            <span className="text-slate-500 truncate">{line(a)}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
              <div className="flex justify-end pt-1">
                <button onClick={clearHistory} className="btn-ghost text-[11px]">
                  पूरा history हटाएँ ({history.length})
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

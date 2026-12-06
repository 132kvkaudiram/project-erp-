import React, { useState } from 'react';

/* ── AI Agent Performance Report (shared, 05-Sep-2026) ──────
   EXTRACTED from DailyEntry.jsx so BOTH OCR cameras render the
   identical per-racer scorecard: the Daily-Entry meter-readings
   confirm modal AND the Supply-Position टिप्पणी (Trip/B-D/S-D)
   confirm modal. Answers the owner's question after every scan:
   "how many of the 4 AIs actually read the sheet perfectly —
   and who timed out?" Reads the __agents / __race telemetry
   attached by ocrWithQuadConsensus (readings race) and
   voteRemarkEvents (remarks race — same report shape, see
   remarksParser.js). Collapsed by default — one summary line;
   tap to expand the per-agent table (status badge, model, rows
   matched vs the vote, wall-clock seconds). */
export default function AgentReportPanel({ agents, race }) {
  const [open, setOpen] = useState(false);
  if (!Array.isArray(agents) || agents.length === 0) return null;

  const answered = agents.filter(a => a.status === 'ok' || a.status === 'single');
  const perfect = agents.filter(a => a.status === 'ok' && a.perfect);
  const fastest = answered.filter(a => typeof a.ms === 'number').sort((x, y) => x.ms - y.ms)[0];
  const totalSec = race?.totalMs ? (race.totalMs / 1000).toFixed(1) : null;

  const statusStyle = (a) => {
    if (a.status === 'ok') return a.perfect ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700';
    if (a.status === 'error') return 'bg-red-100 text-red-700';
    if (a.status === 'last-resort') return 'bg-violet-100 text-violet-700';
    if (a.status === 'single') return 'bg-teal-100 text-teal-700';
    if (a.status === 'aborted') return 'bg-sky-100 text-sky-700';
    // ★ TIER68: slow-network rescue — orange badge, it SAVED the scan
    if (a.status === 'rescue') return 'bg-orange-100 text-orange-700';
    return 'bg-slate-200 text-slate-500'; // timeout / duplicate
  };
  const statusLabel = (a) => ({
    ok: a.perfect ? 'PERFECT' : 'PARTIAL',
    timeout: 'TIMEOUT',
    error: 'ERROR',
    duplicate: 'DROPPED',
    single: 'SOLE READ',
    'last-resort': 'LAST-RESORT',
    // ★ TIER68: the read that recovered a slow-network scan
    rescue: 'RESCUE',
    // TIER34.1 early-exit: aborted = quota SAVED, not a failure —
    // sky-blue badge so the scorecard stays honest in the modals
    // and the TIER34.2 scan-history dashboard.
    aborted: 'SAVED',
  }[a.status] || a.status);
  const agentLine = (a) => {
    const secs = typeof a.ms === 'number' ? `${(a.ms / 1000).toFixed(1)}s` : '—';
    if (a.status === 'ok') {
      return `${a.rowsMatched}/${a.rowsSeen} rows · ${secs}`;
    }
    if (a.status === 'single' || a.status === 'last-resort' || a.status === 'rescue') {
      return `${a.detail || 'no vote'} · ${secs}`;
    }
    return a.detail || a.status;
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl overflow-hidden">
      <button
        onClick={() => setOpen(o => !o)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2 text-left hover:bg-slate-100 transition"
      >
        <span className="text-xs font-semibold text-slate-700 truncate">
          🤖 AI Agent Report — <b className="text-emerald-700">{perfect.length}/{answered.length}</b> read perfectly
          {totalSec && <span className="text-slate-500 font-normal"> · race {totalSec}s</span>}
          {race?.lastResortUsed && <span className="text-violet-700 font-normal"> · MiMo last-resort</span>}
        </span>
        <span className="text-slate-400 text-xs shrink-0">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="px-3 pb-3 pt-1 space-y-1.5">
          <p className="text-[10px] text-slate-500">
            हर AI ने फोटो अलग पढ़ा — final values majority vote से बनीं। PERFECT = उसकी सारी rows vote से match।
          </p>
          {agents.map(a => (
            <div key={`${a.role || ''}-${a.tag}`} className="flex items-center gap-2 text-[11px]">
              <span className={`text-[9px] font-bold rounded px-1.5 py-0.5 min-w-[74px] text-center shrink-0 ${statusStyle(a)}`}>
                {statusLabel(a)}
              </span>
              <span className="font-mono text-slate-700 truncate flex-1" title={a.tag}>{a.tag}</span>
              <span className="text-slate-500 tabular-nums shrink-0">{agentLine(a)}</span>
            </div>
          ))}
          {fastest && (
            <p className="text-[10px] text-slate-500 pt-1">
              ⚡ fastest: <b>{fastest.tag}</b> ({(fastest.ms / 1000).toFixed(1)}s)
              {typeof race?.votedWith === 'number' && ` · vote में ${race.votedWith} readers शामिल`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

import GlassKpi from './GlassKpi.jsx';
import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  daysInMonth,
  firstDayKey,
  lastDayKey,
  monthLabel,
  monthLabelHi,
  monthDateKeys,
  todayDDMMYYYY,
  monthYearOf,
  monthlyReportPeriod,
  ddmmyyyyToInput,
  inputToDDMMYYYY,
} from '../lib/dateUtils.js';
import { getDay, allDates, getDays } from '../lib/db.js';
import { computeMonthRange, computeMonthBySummation, fmt, fmtPct, round } from '../lib/calc.js';
import { SECTION_ORDER, DIR_SHORT } from '../config/feeders.js';
import { printMonthly } from '../lib/print.js';
import { exportMonthlyPdf, exportMonthlyJpg } from '../lib/pdf.js';

export default function MonthlyReport({ feeders, station }) {
  const today = monthYearOf(todayDDMMYYYY()) || { month: 8, year: 2026 };
  const prevToday = today.month === 1 ? { month: 12, year: today.year - 1 } : { month: today.month - 1, year: today.year };
  // Opening = previous month's date (its CURRENT reading);
  // Closing = current month's date (its PREVIOUS reading).
  const [openDate, setOpenDate] = useState(firstDayKey(prevToday.month, prevToday.year));
  const [closeDate, setCloseDate] = useState(firstDayKey(today.month, today.year));
  const reportPeriod = monthlyReportPeriod(openDate, closeDate);
  const [openRec, setOpenRec] = useState(null);
  const [closeRec, setCloseRec] = useState(null);
  const [savedCount, setSavedCount] = useState(0);
  const [missingDays, setMissingDays] = useState([]);
  const [sumMode, setSumMode] = useState(false);
  const [summation, setSummation] = useState(null);
  const [toast, setToast] = useState(null);
  // NEW (27-Aug-2026): JPG export state — first tap may take ~1-2s extra
  // while pdfjs-dist lazy-loads. Subsequent taps are fast.
  const [exportingJpg, setExportingJpg] = useState(false);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // audit-3 L4: daysInM is now DERIVED directly from reportPeriod on every
  // render — no state, no sync effect, no chance of a stale value.
  const daysInM = daysInMonth(reportPeriod.month, reportPeriod.year);

  const loadMonth = useCallback(async (signal) => {
    if (!feeders.length) return;
    // BUGFIX (27-Aug-2026, audit-3 M1): rapid open/close date edits could
    // let a slower, older loadMonth resolve LAST and overwrite the newer
    // period's records (same class of race as DailyEntry). AbortController
    // mirrors TrippingReport's pattern.
    const [o, c] = await Promise.all([getDay(openDate), getDay(closeDate)]);
    if (signal?.aborted) return;
    setOpenRec(o);
    setCloseRec(c);

    const all = await allDates();
    if (signal?.aborted) return;
    const keys = monthDateKeys(reportPeriod.month, reportPeriod.year);
    const present = new Set(all);
    const missing = keys.filter((k) => !present.has(k));
    setMissingDays(missing);
    setSavedCount(keys.length - missing.length);

    const monthRecords = await getDays(keys);
    if (signal?.aborted) return;
    // BUGFIX (27-Aug-2026, audit-1 L8): previously `recs` was built
    // by Map.forEach, which iterates in Map insertion order = Promise.all
    // resolution order (non-deterministic across dates). Sort chronologically
    // so the summation is reproducible.
    const recs = Array.from(monthRecords.values());
    recs.sort((a, b) => {
      const ka = (a.date || '').split('-').reverse().join('');
      const kb = (b.date || '').split('-').reverse().join('');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
    const sum = computeMonthBySummation(recs, feeders);
    if (signal?.aborted) return;
    setSummation(sum);
  }, [openDate, closeDate, reportPeriod.month, reportPeriod.year, feeders]);

  useEffect(() => {
    const controller = new AbortController();
    loadMonth(controller.signal).catch(() => {});
    return () => { controller.abort(); };
  }, [loadMonth]);

  const computed = useMemo(() => {
    if (!openRec || !closeRec) return null;
    return computeMonthRange(openRec, closeRec, feeders);
  }, [openRec, closeRec, feeders]);

  const active = sumMode && summation ? summation : computed;

  const handlePrint = async () => {
    window.dispatchEvent(
      new CustomEvent('substation:print-monthly', { detail: { openDate, closeDate } })
    );
    // Use the unified print helper — native Android plugin OR web fallback.
    await printMonthly(`Substation Monthly Energy Report - ${monthLabel(reportPeriod.month, reportPeriod.year)}`);
  };

  const handlePdf = async () => {
    if (!openRec || !closeRec) return;
    try {
      setToast(null);
      const result = await exportMonthlyPdf({
        openRec,
        closeRec,
        openDate,
        closeDate,
        feeders,
        station,
      });
      setToast({
        kind: 'success',
        msg:
          result.method === 'share'
            ? 'PDF generated — choose Save to Files / Drive to store it.'
            : 'PDF downloaded.',
      });
    } catch (e) {
      setToast({ kind: e.code==='SHARE_CANCELLED'?'info':'error', msg: e.code==='SHARE_CANCELLED'?e.message:`PDF export failed: ${e.message}` });
    }
  };

  // NEW (27-Aug-2026): JPG export — single-page image identical to the PDF.
  const handleJpg = async () => {
    if (!openRec || !closeRec) return;
    try {
      setToast(null);
      setExportingJpg(true);
      const result = await exportMonthlyJpg({
        openRec,
        closeRec,
        openDate,
        closeDate,
        feeders,
        station,
      });
      setToast({
        kind: 'success',
        msg:
          result.method === 'share'
            ? 'JPG generated — choose Save to Files / Drive / WhatsApp.'
            : 'JPG downloaded.',
      });
    } catch (e) {
      setToast({ kind: e.code==='SHARE_CANCELLED'?'info':'error', msg: e.code==='SHARE_CANCELLED'?e.message:`JPG export failed: ${e.message}` });
    } finally {
      setExportingJpg(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="card p-4 no-print flex flex-wrap gap-3 items-end">
        <div>
          <label className="label block mb-1">Opening Date (1st of month)</label>
          <input
            type="date"
            value={ddmmyyyyToInput(openDate)}
            onChange={(e) => setOpenDate(inputToDDMMYYYY(e.target.value) || openDate)}
            className="input border-slate-300 bg-white text-slate-900"
          />
        </div>
        <div>
          <label className="label block mb-1">Closing Date (next month 1st)</label>
          <input
            type="date"
            value={ddmmyyyyToInput(closeDate)}
            onChange={(e) => setCloseDate(inputToDDMMYYYY(e.target.value) || closeDate)}
            className="input border-slate-300 bg-white text-slate-900"
          />
        </div>
        <div className="chip-slate">
          {monthLabel(reportPeriod.month, reportPeriod.year)} · {monthLabelHi(reportPeriod.month, reportPeriod.year)}
        </div>
        <div className="chip-teal">{daysInM} days</div>
        <div className="chip-emerald">{savedCount} saved</div>
        {missingDays.length > 0 && (
          <div className="chip-rose" title={missingDays.join(', ')}>
            {missingDays.length} missing
          </div>
        )}
        <div className="flex-1" />
        <button
          onClick={() => setSumMode((s) => !s)}
          className={sumMode ? 'btn-primary' : 'btn-ghost'}
          title="Compare closing previous minus opening current with the sum of daily energy"
        >
          {sumMode ? '∑ Summation mode' : '↔ Period mode'}
        </button>
        <button data-export-format="pdf" onClick={handlePdf} disabled={!openRec || !closeRec} className="btn-ghost">
          📄 PDF
        </button>
        <button data-export-format="jpg"
          onClick={handleJpg}
          disabled={!openRec || !closeRec || exportingJpg}
          className="btn-ghost"
          title="Single-page JPG image — same look as the PDF"
        >
          {exportingJpg ? '⏳ Generating…' : '🖼 JPG'}
        </button>
        <></>
      </div>

      {!active ? (
        <div className="card p-8 text-center text-slate-500">
          No data for the selected period. Save readings for {openDate} (opening) and {closeDate}{' '}
          (closing), then come back here.
        </div>
      ) : (
        <>
          {/* KPI grid */}
          {/* Top KPI strip — Station Import/Export FIRST (per user request),
              then the four bus buckets. Losses are moved to the bottom strip. */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 no-print">
            <Kpi slot={0} label="Station Import = [A]" value={fmt(active.station?.importUnits) + ' U'} tone="teal" />
            <Kpi slot={1} label="Station Export = [D]" value={fmt(active.station?.exportUnits) + ' U'} tone="emerald" />
            <Kpi slot={2} label="[A] 132 KV In" value={fmt(active.buckets?.bus132In)} tone="teal" />
            <Kpi slot={3} label="[B] 132 KV Out" value={fmt(active.buckets?.bus132Out)} tone="amber" />
            <Kpi slot={4} label="[C] 33 KV In" value={fmt(active.buckets?.bus33In)} tone="teal" />
            <Kpi slot={5} label="[D] 33 KV Out" value={fmt(active.buckets?.bus33Out)} tone="amber" />
          </div>
          {/* Bottom KPI strip — losses in user-requested order */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 no-print">
            <Kpi slot={6} label="132 KV Bus Loss" value={fmtPct(active.losses?.bus132)} tone={lossTone(active.losses?.bus132)} />
            <Kpi slot={7} label="33 KV Bus Loss" value={fmtPct(active.losses?.bus33)} tone={lossTone(active.losses?.bus33)} />
            <Kpi slot={8} label="Station All-Over Loss" value={fmtPct(active.losses?.station)} tone={lossTone(active.losses?.station)} />
          </div>

          {/* Method banner */}
          <div className="card p-3 bg-teal-50/60 no-print">
            <div className="flex items-center gap-2 text-xs text-teal-900">
              <span className="font-bold">Method:</span>
              {sumMode ? (
                <span>
                  Summation — adds Total Units of every saved day in {monthLabel(reportPeriod.month, reportPeriod.year)}.
                  Use as a cross-check against period mode.
                </span>
              ) : (
                <span>
                  Period — ({closeDate} Prev) − ({openDate} Curr) × MF. This is the official
                  monthly energy figure.
                </span>
              )}
            </div>
          </div>

          {/* AUDIT FIX (04-Sep-2026, HIGH): reversed-reading warning banner.
              In the monthly view a Closing < Opening usually means a meter
              change/rollover or the wrong opening/closing dates — previously
              the whole row silently went to 0, corrupting the month's loss %. */}
          {!sumMode && (active?.lines || []).some((l) => l.negativeDiff) && (
            <div className="card p-3 bg-rose-50 border border-rose-300 no-print">
              <div className="text-xs text-rose-900">
                <div className="font-bold mb-0.5">
                  ⚠ Closing reading LOWER than Opening:
                </div>
                <div>
                  {active.lines.filter((l) => l.negativeDiff).map((l) => l.feeder).join(' · ')} — इन rows का Diff/Units अभी
                  खाली (—) है और ये month के totals/loss में शामिल नहीं हैं। संभावित कारण: meter change/rollover हुआ, या
                  opening/closing तिथियाँ गलत चुनी गईं। Verify करके या तो dates ठीक करें या meter-change वाली reading दर्ज करें।
                </div>
              </div>
            </div>
          )}

          {/* Lines table — 9 columns with T/F Subtotal at the end */}
          <div className="card overflow-hidden no-print">
            <div className="bg-teal-800 text-white px-4 py-2 flex items-center justify-between">
              <h3 className="font-bold text-sm">Monthly Energy Summary</h3>
              <span className="text-xs opacity-90">
                {sumMode ? '∑ Summation mode' : '↔ Period mode'}
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-full text-sm">
                <thead className="glass-table-head text-xs uppercase tracking-wide">
                  <tr>
                    <th className="text-left px-2 py-2 bg-teal-100" style={{ width: '22%' }}>Feeder / Equipment</th>
                    <th className="px-1 py-2 text-center" style={{ width: '5%' }}>Dir</th>
                    <th className="px-1 py-2 text-center" style={{ width: '4%' }}>MF</th>
                    {sumMode ? (
                      <>
                        <th className="px-1 py-2 text-right" style={{ width: '12%' }}>यूनिट रिसीव्ड<br/>Recv</th>
                        <th className="px-1 py-2 text-right" style={{ width: '12%' }}>यूनिट सेन्ट आउट<br/>Sent</th>
                      </>
                    ) : (
                      <>
                        <th className="px-1 py-2 text-right" style={{ width: '10%' }}>
                          Opening ({openDate})
                        </th>
                        <th className="px-1 py-2 text-right" style={{ width: '10%' }}>
                          Closing ({closeDate})
                        </th>
                        <th className="px-1 py-2 text-right" style={{ width: '7%' }}>Diff</th>
                        <th className="px-1 py-2 text-right" style={{ width: '12%' }}>यूनिट रिसीव्ड<br/>Recv</th>
                        <th className="px-1 py-2 text-right" style={{ width: '12%' }}>यूनिट सेन्ट आउट<br/>Sent</th>
                      </>
                    )}
                    <th className="px-1 py-2 text-right" style={{ width: '14%' }}>ट्रांसफार्मर उप-कुल<br/>T/F Subtotal</th>
                  </tr>
                </thead>
                <tbody>
                  {SECTION_ORDER.map((section,sectionIndex) => {
                    const rows = (active.lines || []).filter((l) => l.section === section);
                    if (!rows.length) return null;

                    // NEVER reorder. Count transformer rows for rowSpan.
                    const trCount = rows.filter(
                      (l) => l.section === '132/33 KV Power Transformers' && !l.isReference
                    ).length;
                    let trSeen = 0;

                    return (
                      <React.Fragment key={section}>
                        <tr>
                          <td
                            colSpan={sumMode ? 6 : 9}
                            data-glass-section={sectionIndex} className="glass-section font-bold uppercase text-xs px-3 py-1.5"
                          >
                            {section}
                          </td>
                        </tr>
                        {rows.map((l) => {
                          const isTransformer = l.section === '132/33 KV Power Transformers' && !l.isReference;

                          let subtotalCell;
                          if (isTransformer) {
                            trSeen++;
                            if (trSeen === 1) {
                              subtotalCell = (
                                <td
                                  rowSpan={trCount}
                                  className="bg-teal-700 text-white font-bold text-center align-middle"
                                >
                                  <div className="flex flex-col gap-1 px-1">
                                    <div>
                                      <span className="text-[9px] opacity-80">Total Import:</span>
                                      <br/>
                                      <span className="text-sm">{fmt(active.transformerSubtotal?.received)}</span>
                                    </div>
                                    <div className="border-t border-white/30 pt-1">
                                      <span className="text-[9px] opacity-80">Total Export:</span>
                                      <br/>
                                      <span className="text-sm">{fmt(active.transformerSubtotal?.sent)}</span>
                                    </div>
                                  </div>
                                </td>
                              );
                            } else {
                              subtotalCell = null;
                            }
                          } else {
                            subtotalCell = <td className="text-center text-slate-300">—</td>;
                          }

                          return (
                            <tr
                              key={l.key}
                              className={`border-b border-slate-100 ${
                                l.isReference
                                  ? 'bg-slate-50/60 italic text-slate-400'
                                  : l.negativeDiff
                                    ? 'bg-rose-50/70'   /* AUDIT FIX (HIGH): reversed row */
                                    : 'hover:bg-teal-50/40'
                              }`}
                            >
                              <td className="px-2 py-1.5 bg-white">
                                <div className="font-semibold text-slate-800 truncate">{l.feeder}</div>
                                <div className="text-[10px] text-slate-400 truncate">{l.feederEn}</div>
                              </td>
                              <td className="px-1 py-1.5 text-center">
                                <span className={dirChip(l.dir)}>{DIR_SHORT[l.dir]}</span>
                              </td>
                              <td className="px-1 py-1.5 text-center tabular-nums text-slate-700">
                                {l.isReference ? '—' : l.mf}
                              </td>
                              {sumMode ? (
                                <>
                                  <td className="px-1 py-1.5 text-right tabular-nums font-bold text-teal-700 text-xs">
                                    {l.isReference ? '—' : fmt(l.unitsReceived)}
                                  </td>
                                  <td className="px-1 py-1.5 text-right tabular-nums font-bold text-amber-700 text-xs">
                                    {l.isReference ? '—' : fmt(l.unitsSent)}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="px-1 py-1.5 text-right tabular-nums text-slate-700 text-xs">
                                    {l.isReference ? (l.prev || '—') : fmt(l.prev)}
                                  </td>
                                  <td className="px-1 py-1.5 text-right tabular-nums text-slate-700 text-xs">
                                    {l.isReference ? (l.curr || '—') : fmt(l.curr)}
                                  </td>
                                  <td className="px-1 py-1.5 text-right tabular-nums text-slate-700 text-xs">
                                    {l.isReference ? '—' : (
                                      <span
                                        className={l.negativeDiff ? 'font-bold text-rose-700' : ''}
                                        title={l.negativeDiff
                                          ? 'Closing < Opening — diff unknown (excluded from totals). Meter change or wrong dates?'
                                          : undefined}
                                      >
                                        {fmt(l.diff)}
                                      </span>
                                    )}
                                  </td>
                                  <td className="px-1 py-1.5 text-right tabular-nums font-bold text-teal-700 text-xs">
                                    {l.isReference ? '—' : fmt(l.unitsReceived)}
                                  </td>
                                  <td className="px-1 py-1.5 text-right tabular-nums font-bold text-amber-700 text-xs">
                                    {l.isReference ? '—' : fmt(l.unitsSent)}
                                  </td>
                                </>
                              )}
                              {subtotalCell}
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-xl shadow-premium text-sm font-semibold ${
            toast.kind === 'success'
              ? 'bg-emerald-600 text-white'
              : 'bg-rose-600 text-white'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

const Kpi=GlassKpi;

function lossTone(v) {
  if (v === null || v === undefined) return 'slate';
  if (v < 1) return 'emerald';
  if (v < 3) return 'amber';
  return 'rose';
}

function dirChip(dir) {
  if (dir === 'import') return 'chip-teal energy-dir-import';
  if (dir === 'export') return 'chip-amber energy-dir-export';
  return 'chip-slate';
}

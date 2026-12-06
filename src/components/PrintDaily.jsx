import React, { useEffect, useState } from 'react';
import { getDay } from '../lib/db.js';
import { computeDay, fmt, fmtPct, fmtReading } from '../lib/calc.js';
import { SECTION_ORDER, DIR_SHORT } from '../config/feeders.js';
import { prettyDate, weekdayHi, todayDDMMYYYY } from '../lib/dateUtils.js';

/**
 * Off-screen print container for the daily printout.
 *
 * Renders into #print-portal so the @media print rule that hides #root
 * leaves it visible. Listens for `substation:print-daily` window events
 * that carry the freshly-saved record payload, so the printed snapshot
 * is always the exact thing the user just saved — no IndexedDB polling.
 *
 * Also keeps an initial fallback by reading today's record on mount and
 * whenever the feeders change, so a plain Ctrl+P still works.
 */
export default function PrintDaily({ feeders, station }) {
  const [rec, setRec] = useState(null);

  // Initial / fallback load: read today's record from IndexedDB.
  useEffect(() => {
    let cancelled = false;
    async function init() {
      const r = await getDay(todayDDMMYYYY());
      if (!cancelled) setRec(r);
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [feeders]);

  // Listen for "print this record" events from DailyEntry.
  useEffect(() => {
    function onPick(e) {
      const detail = e.detail || {};
      if (detail.record) setRec(detail.record);
      else if (detail.date) {
        getDay(detail.date).then((r) => r && setRec(r));
      }
    }
    window.addEventListener('substation:print-daily', onPick);
    return () => window.removeEventListener('substation:print-daily', onPick);
  }, []);

  if (!rec || !feeders.length) {
    return <div id="print-root-daily" />;
  }

  const c = computeDay(rec, feeders);

  return (
    <div id="print-root-daily" className="print-sheet">
      <PrintLayout
        title={station?.name || '132/33 विद्युत उपकेन्द्र कौड़ीराम'}
        subtitle={[station?.place, station?.division].filter(Boolean).join(' · ')}
        rightTitle="Daily Energy Log"
        rightSubtitle={prettyDate(rec.date)}
        c={c}
        remarks={rec.remarks}
        savedAt={rec.savedAt}
        mode="daily"
      />
    </div>
  );
}

/**
 * Shared layout — used by both daily and monthly printouts to guarantee
 * the whole thing fits on a single A4 page.
 */
export function PrintLayout({
  title,
  subtitle,
  rightTitle,
  rightSubtitle,
  rightSubtitle2,
  c,
  remarks,
  savedAt,
  mode,
}) {
  return (
    <>
      {(mode === 'daily' || mode === 'monthly') && (
        <img className="print-daily-watermark" src="/icon.png" alt="" aria-hidden="true" />
      )}
      <div className="print-header">
        <table style={{ width: '100%' }}>
          <tbody>
            <tr>
              <td style={{ verticalAlign: mode === 'daily' ? 'middle' : 'top', width: '60%' }}>
                {mode === 'daily' ? (
                  <div className="print-daily-letterhead">
                    <img className="print-daily-header-icon" src="/icon.png" alt="UPPTCL" />
                    <div className="print-daily-letterhead-text">
                      <div className="print-daily-organization">Uttar Pradesh Power Transmission Corporation Ltd.</div>
                      <div className="print-title">{title}</div>
                      <div className="print-subtitle">{subtitle}</div>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="print-title">{title}</div>
                    <div className="print-subtitle">{subtitle}</div>
                  </>
                )}
              </td>
              <td style={{ verticalAlign: mode === 'daily' ? 'middle' : 'top', textAlign: 'right', width: '40%' }}>
                <div className="print-subtitle">{rightTitle}</div>
                <div className="print-title">{rightSubtitle}</div>
                {rightSubtitle2 && <div className="print-subtitle">{rightSubtitle2}</div>}
              </td>
            </tr>
            <tr>
              <td colSpan={2} className="print-developer-bar">
                Developed by <strong>Sandeep Kumar</strong> · ERP Code:{' '}
                <strong>17400793</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      {/* Top KPI strip — Station Import/Export FIRST (per user request),
          then the four bus buckets. Losses moved to bottom strip. */}
      <div className="print-kpi-row">
        <div className="print-kpi print-kpi-teal">
          <div className="print-kpi-label">Station Import = [A]</div>
          <div className="print-kpi-value">{fmt(c.station.importUnits)}</div>
        </div>
        <div className="print-kpi print-kpi-amber">
          <div className="print-kpi-label">Station Export = [D]</div>
          <div className="print-kpi-value">{fmt(c.station.exportUnits)}</div>
        </div>
        <div className="print-kpi print-kpi-teal">
          <div className="print-kpi-label">[A] 132 KV In</div>
          <div className="print-kpi-value">{fmt(c.buckets.bus132In)}</div>
        </div>
        <div className="print-kpi print-kpi-amber">
          <div className="print-kpi-label">[B] 132 KV Out</div>
          <div className="print-kpi-value">{fmt(c.buckets.bus132Out)}</div>
        </div>
        <div className="print-kpi print-kpi-teal">
          <div className="print-kpi-label">[C] 33 KV In</div>
          <div className="print-kpi-value">{fmt(c.buckets.bus33In)}</div>
        </div>
        <div className="print-kpi print-kpi-amber">
          <div className="print-kpi-label">[D] 33 KV Out</div>
          <div className="print-kpi-value">{fmt(c.buckets.bus33Out)}</div>
        </div>
      </div>

      <table className="print-table">
        <thead>
          <tr>
            <th style={{ width: '22%' }}>Feeder / Equipment</th>
            <th style={{ width: '5%' }}>Dir</th>
            <th style={{ width: '4%' }}>MF</th>
            <th style={{ width: '10%' }}>Previous</th>
            <th style={{ width: '10%' }}>Current</th>
            <th style={{ width: '7%' }}>Diff</th>
            <th style={{ width: '12%' }}>यूनिट रिसीव्ड<br/>(Received)</th>
            <th style={{ width: '12%' }}>यूनिट सेन्ट आउट<br/>(Sent Out)</th>
            <th style={{ width: '18%' }}>ट्रांसफार्मर उप-कुल<br/>(T/F Subtotal)</th>
          </tr>
        </thead>
        <tbody>
          {SECTION_ORDER.map((section,sectionIndex) => {
            const rows = c.lines.filter((l) => l.section === section);
            if (!rows.length) return null;

            // NEVER reorder. Keep the exact sequence from the feeder config.
            // Count transformer rows (non-reference) for the rowSpan.
            const trCount = rows.filter(
              (l) => l.section === '132/33 KV Power Transformers' && !l.isReference
            ).length;
            let trSeen = 0;

            return (
              <React.Fragment key={section}>
                <tr>
                  <td colSpan={9} data-glass-section={sectionIndex} className="print-section-bar glass-section">
                    {section}
                  </td>
                </tr>
                {rows.map((l) => {
                  const isTransformer =
                    l.section === '132/33 KV Power Transformers' && !l.isReference;

                  // Subtotal cell strategy:
                  // - First transformer row: ONE cell with rowSpan={trCount} containing
                  //   both Total Import and Total Export values, separated by a line.
                  // - Other transformer rows: covered by rowSpan, render nothing.
                  // - Non-transformer rows: show dash.
                  let subtotalCell;
                  if (isTransformer) {
                    trSeen++;
                    if (trSeen === 1) {
                      subtotalCell = (
                        <td
                          rowSpan={trCount}
                          className="print-subtotal-cell"
                          style={{
                            textAlign: 'center',
                            verticalAlign: 'middle',
                            padding: '3px 4px',
                          }}
                        >
                          <div style={{ fontSize: '6.5pt', opacity: 0.85, letterSpacing: '0.02em' }}>
                            TOTAL IMPORT
                          </div>
                          <div style={{ fontSize: '9pt', fontWeight: 800, marginBottom: '2px' }}>
                            {fmt(c.transformerSubtotal?.received)}
                          </div>
                          <div style={{ borderTop: '0.4pt solid rgba(255,255,255,0.4)', margin: '2px 0' }} />
                          <div style={{ fontSize: '6.5pt', opacity: 0.85, letterSpacing: '0.02em' }}>
                            TOTAL EXPORT
                          </div>
                          <div style={{ fontSize: '9pt', fontWeight: 800 }}>
                            {fmt(c.transformerSubtotal?.sent)}
                          </div>
                        </td>
                      );
                    } else {
                      subtotalCell = null;
                    }
                  } else {
                    subtotalCell = (
                      <td style={{ textAlign: 'center' }}>
                        <span style={{ color: '#cbd5e1' }}>—</span>
                      </td>
                    );
                  }

                  return (
                    <tr key={l.key} className={l.isReference ? 'print-reference-row' : ''}>
                      <td>
                        <span style={{ fontWeight: 600 }}>{l.feeder}</span>
                      </td>
                      <td style={{ textAlign: 'center' }}><span className={`energy-dir-${l.dir}`}>{DIR_SHORT[l.dir]}</span></td>
                      <td style={{ textAlign: 'center' }}>{l.isReference ? '—' : l.mf}</td>
                      <td style={{ textAlign: 'right' }}>{fmtReading(l.prev)}</td>
                      <td style={{ textAlign: 'right' }}>{fmtReading(l.curr)}</td>
                      <td style={{ textAlign: 'right' }}>{l.isReference ? '—' : fmt(l.diff)}</td>
                      <td className="energy-received" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {l.isReference ? '—' : fmt(l.unitsReceived)}
                      </td>
                      <td className="energy-sent" style={{ textAlign: 'right', fontWeight: 700 }}>
                        {l.isReference ? '—' : fmt(l.unitsSent)}
                      </td>
                      {subtotalCell}
                    </tr>
                  );
                })}
              </React.Fragment>
            );
          })}
        </tbody>
      </table>

      {/* Bottom KPI strip — losses grouped in user-requested order:
          132 KV Bus Loss → 33 KV Bus Loss → Station All-Over Loss */}
      <div className="print-kpi-row print-totals-row">
        <div className={`print-kpi ${printLossTone(c.losses.bus132)}`}>
          <div className="print-kpi-label">132 KV Bus Loss</div>
          <div className="print-kpi-value">{fmtPct(c.losses.bus132)}</div>
        </div>
        <div className={`print-kpi ${printLossTone(c.losses.bus33)}`}>
          <div className="print-kpi-label">33 KV Bus Loss</div>
          <div className="print-kpi-value">{fmtPct(c.losses.bus33)}</div>
        </div>
        <div className={`print-kpi ${printLossTone(c.losses.station)}`}>
          <div className="print-kpi-label">Station All-Over Loss</div>
          <div className="print-kpi-value">{fmtPct(c.losses.station)}</div>
        </div>
      </div>

      {remarks && (
        <div className="print-remarks">
          <strong>Remarks:</strong> {remarks}
        </div>
      )}

      {/* Signatures — 3 clean boxes: Name (Designation) */}
      <div className="print-sign-grid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
        <div className="print-sign-box">
          <div className="print-sign-label">Amrendra Yadav</div>
          <div className="print-sign-sub">(Junior Engineer)</div>
        </div>
        <div className="print-sign-box">
          <div className="print-sign-label">Amit Chaudhary-AE</div>
          <div className="print-sign-sub">(Sub-Divisional Officer)</div>
        </div>
        <div className="print-sign-box">
          <div className="print-sign-label">Arvind Kumar</div>
          <div className="print-sign-sub">(Executive Engineer)</div>
        </div>
      </div>

      <div className="print-footer">
        Developed by Sandeep Kumar (ERP Code: 17400793) · Generated{' '}
        {new Date().toLocaleString('en-IN')}
        {savedAt ? ` · Last saved ${new Date(savedAt).toLocaleString('en-IN')}` : ''}
      </div>
    </>
  );
}

/* Returns a CSS class for print KPI loss tone based on value. */
function printLossTone(v) {
  if (v === null || v === undefined) return 'print-kpi-slate';
  if (v < 1) return 'print-kpi-emerald';
  if (v < 3) return 'print-kpi-amber';
  return 'print-kpi-rose';
}

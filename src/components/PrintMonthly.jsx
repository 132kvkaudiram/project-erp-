import React, { useEffect, useState } from 'react';
import { getDay } from '../lib/db.js';
import { computeMonthRange, fmt, fmtPct } from '../lib/calc.js';
import { SECTION_ORDER, DIR_SHORT } from '../config/feeders.js';
import {
  daysInMonth,
  firstDayKey,
  lastDayKey,
  monthLabel,
  monthLabelHi,
  monthYearOf,
  monthlyReportPeriod,
  todayDDMMYYYY,
  prettyDate,
} from '../lib/dateUtils.js';
import { PrintLayout } from './PrintDaily.jsx';

/**
 * Off-screen print container for the monthly printout.
 * Listens for `substation:print-monthly` events carrying { openDate, closeDate }.
 */
export default function PrintMonthly({ feeders, station }) {
  const today = monthYearOf(todayDDMMYYYY()) || { month: 8, year: 2026 };
  const prevToday = today.month === 1 ? { month: 12, year: today.year - 1 } : { month: today.month - 1, year: today.year };
  const [openDate, setOpenDate] = useState(firstDayKey(prevToday.month, prevToday.year));
  const [closeDate, setCloseDate] = useState(firstDayKey(today.month, today.year));
  const reportPeriod = monthlyReportPeriod(openDate, closeDate);
  const [openRec, setOpenRec] = useState(null);
  const [closeRec, setCloseRec] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function refresh() {
      const [o, c] = await Promise.all([getDay(openDate), getDay(closeDate)]);
      if (!cancelled) {
        setOpenRec(o);
        setCloseRec(c);
      }
    }
    refresh();
    return () => {
      cancelled = true;
    };
  }, [openDate, closeDate, feeders]);

  useEffect(() => {
    function onPick(e) {
      if (e.detail?.openDate) setOpenDate(e.detail.openDate);
      if (e.detail?.closeDate) setCloseDate(e.detail.closeDate);
    }
    window.addEventListener('substation:print-monthly', onPick);
    return () => window.removeEventListener('substation:print-monthly', onPick);
  }, []);

  if (!openRec || !closeRec || !feeders.length) {
    return <div id="print-root-monthly" />;
  }

  const c = computeMonthRange(openRec, closeRec, feeders);
  const totalDays = daysInMonth(reportPeriod.month, reportPeriod.year);

  return (
    <div id="print-root-monthly" className="print-sheet">
      <PrintLayout
        title={station?.name || '132/33 KV विद्युत उपकेन्द्र'}
        subtitle={`${station?.place || ''} ${station?.division ? `· ${station.division}` : ''}`}
        rightTitle="Monthly Energy Report"
        rightSubtitle={`${monthLabel(reportPeriod.month, reportPeriod.year)} · ${monthLabelHi(reportPeriod.month, reportPeriod.year)}`}
        rightSubtitle2={`Total Days: ${totalDays} · Period: ${openDate} → ${closeDate}`}
        c={c}
        remarks={`Method: Monthly Difference = (Closing Previous Reading of ${closeDate}) − (Opening Current Reading of ${openDate}); Units = Difference × MF.`}
        savedAt={null}
        mode="monthly"
      />
    </div>
  );
}

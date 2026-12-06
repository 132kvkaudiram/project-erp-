/* ============================================================
   CALCULATION ENGINE
   ------------------------------------------------------------
   Bucket mapping (per user's corrected spec):
     [A] BUS132_IN  = 132 KV Lines (Import) ONLY
     [B] BUS132_OUT = 132/33 KV Power Transformers (Import) ONLY
     [C] BUS33_IN   = 132/33 KV Power Transformers (Export) ONLY
     [D] BUS33_OUT  = 33 KV Outgoing Feeders (Export) ONLY

   Loss formulas:
     132 KV Bus Loss (%) = ((A - B) / A) × 100
     33 KV Bus Loss (%)  = ((C - D) / C) × 100
     Station Loss (%)    = ((A - D) / A) × 100

   Reference meters (Check / Apex / Meter Check rows):
     - Diff / MF / Units are NEVER calculated.
     - UI shows "—" for those cells.
     - Never included in any bucket or subtotal.

   Per-line units are split into:
     - unitsReceived  (filled for import rows)
     - unitsSent      (filled for export rows)
   ============================================================ */

import { BUCKETS, rowKey } from '../config/feeders.js';

export const num = (v) => {
  if (v === '' || v === null || v === undefined) return null;
  const n = Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
};

/** Difference = Current - Previous.
 *  AUDIT FIX (04-Sep-2026, HIGH): curr < prev (operator reversed the
 *  two boxes, a meter change/rollover, or the wrong month selected in
 *  the monthly view) is NOT a silent 0 — zeroing it removes that
 *  feeder's contribution from the bucket sums and quietly corrupts
 *  every loss %. A negative diff is UNKNOWN (null): the row renders
 *  "—", contributes nothing to totals, and computeDay/computeMonth
 *  flag the line (negativeDiff) so DailyEntry/MonthlyReport show a
 *  warning banner (same pattern as the remarks durationMismatch).
 */
export function difference(prev, curr) {
  const p = num(prev);
  const c = num(curr);
  if (p === null || c === null) return null;
  const d = c - p;
  return d < 0 ? null : d;
}

/** AUDIT FIX (HIGH) companion: true when BOTH readings parse but
 *  curr < prev — the row is reversed and its diff is unknown. */
export function isNegativeDiff(prev, curr) {
  const p = num(prev);
  const c = num(curr);
  return p !== null && c !== null && c < p;
}

/** Total Units = Difference x MF.
 *  AUDIT FIX (04-Sep-2026, LOW): a missing/zero MF means the units
 *  are UNKNOWN (null), never diff x 0 = 0. Today's callers guard the
 *  input (27-Aug bugfix), but the function itself must not lie to a
 *  future caller with a confident-looking 0. */
export function totalUnits(prev, curr, mf) {
  const d = difference(prev, curr);
  if (d === null) return null;
  const m = num(mf);
  if (m === null || m <= 0) return null;
  return d * m;
}

/** Safe percentage loss. Returns null when input total is 0 / missing. */
export function lossPercent(inUnits, outUnits) {
  const i = num(inUnits);
  const o = num(outUnits);
  if (i === null || o === null) return null;
  if (i === 0) return null; // guard: division by zero
  const p = ((i - o) / i) * 100;
  return Number.isFinite(p) ? p : null;
}

export const round = (v, dp = 3) =>
  v === null || v === undefined ? null : Math.round((v + Number.EPSILON) * 10 ** dp) / 10 ** dp;

/**
 * Format a number for display.
 * - Empty string / null / undefined / NaN → "—" (NEVER "0.00")
 * - Otherwise → number formatted with exactly `dp` decimal places (default 3).
 *
 * CRITICAL: blank inputs must display "—", not "0.00".
 * This is what makes blank feeder rows match the physical log sheet.
 *
 * PLAIN NUMBERS — no comma separators (per user request).
 * e.g. 1493834 → "1493834.000", 72000 → "72000.000", 0.87 → "0.870"
 */
export const fmt = (v, dp = 3) => {
  if (v === null || v === undefined || v === '' || Number.isNaN(v)) return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return n.toLocaleString('en-IN', {
    minimumFractionDigits: dp,
    maximumFractionDigits: dp,
    useGrouping: false, // NO comma separators — plain numbers
  });
};

export const fmtPct = (v) => (v === null || v === undefined ? '—' : `${fmt(v, 2)} %`);

/**
 * Format a raw meter reading (Previous / Current) for the PRINT view.
 * - Blank → "—"
 * - Integer → no decimal places (e.g., "1493834")
 * - Decimal → up to 3 places, no trailing zeros beyond what was entered (e.g., "870.851")
 *
 * This preserves exactly what the user typed, unlike fmt() which forces 3 decimals.
 * PLAIN NUMBERS — no comma separators.
 */
export const fmtReading = (v) => {
  if (v === null || v === undefined || v === '' || Number.isNaN(v)) return '—';
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  if (Number.isInteger(n)) return String(n); // plain integer, no commas
  return n.toLocaleString('en-IN', {
    maximumFractionDigits: 3,
    useGrouping: false, // NO comma separators
  });
};

/* ------------------------------------------------------------
   Per-day computation
   ------------------------------------------------------------ */

/**
 * @returns {{
 *   lines:    [{ feederId, feeder, dir, mf, prev, curr, diff, units, unitsReceived, unitsSent, bucket, isReference }],
 *   buckets:  { bus132In, bus132Out, bus33In, bus33Out },     // [A], [B], [C], [D]
 *   transformerSubtotal: { received, sent },                  // sum of transformer import/export units
 *   station:  { importUnits, exportUnits },                   // A and D
 *   losses:   { bus132, bus33, station }
 * }}
 */
export function computeDay(record, feeders) {
  const lines = [];
  const buckets = {
    [BUCKETS.BUS132_IN]: 0,
    [BUCKETS.BUS132_OUT]: 0,
    [BUCKETS.BUS33_IN]: 0,
    [BUCKETS.BUS33_OUT]: 0,
  };
  const transformerSubtotal = { received: 0, sent: 0 };

  feeders.forEach((f) => {
    f.lines.forEach((l) => {
      const k = rowKey(f.id, l.dir);
      const cell = record?.rows?.[k] || {};
      const isReference = l.dir === 'reference';

      // ----- Reference meters: NO calculations, just show raw readings -----
      if (isReference) {
        lines.push({
          key: k,
          feederId: f.id,
          feeder: f.name,
          feederEn: f.nameEn,
          section: f.section,
          dir: l.dir,
          bucket: null,
          isReference: true,
          mf: null,          // display as —
          prev: cell.prev ?? '',
          curr: cell.curr ?? '',
          diff: null,        // never calculated
          units: null,       // never calculated
          unitsReceived: null,
          unitsSent: null,
        });
        return;
      }

      // ----- Normal rows: full calculation -----
      // BUGFIX (27-Aug-2026, audit-3 M2): `cell.mf === null` used to pass
      // through as an override (only '' and undefined were checked), making
      // totalUnits() compute diff × 0 = 0 units for corrupted/null rows
      // instead of falling back to the config MF. Null is now treated the
      // same as "not present".
      const mf = cell.mf == null || cell.mf === '' ? l.mf : cell.mf;
      const diff = difference(cell.prev, cell.curr);
      const units = totalUnits(cell.prev, cell.curr, mf);
      // AUDIT FIX (HIGH): reversed readings flag the line (diff/units
      // stay null → "—" and the row is excluded from every total).
      const negativeDiff = isNegativeDiff(cell.prev, cell.curr);

      // Add to loss-calc bucket (only if bucket is set AND units are valid)
      if (l.bucket && units !== null) {
        buckets[l.bucket] += units;
      }

      // Transformer subtotals (sum of import units + sum of export units)
      if (f.section === '132/33 KV Power Transformers') {
        if (l.dir === 'import' && units !== null) transformerSubtotal.received += units;
        if (l.dir === 'export' && units !== null) transformerSubtotal.sent += units;
      }

      lines.push({
        key: k,
        feederId: f.id,
        feeder: f.name,
        feederEn: f.nameEn,
        section: f.section,
        dir: l.dir,
        bucket: l.bucket,
        isReference: false,
        mf,
        prev: cell.prev ?? '',
        curr: cell.curr ?? '',
        diff,
        units,
        negativeDiff,
        // Split into received / sent based on direction
        unitsReceived: l.dir === 'import' ? units : null,
        unitsSent: l.dir === 'export' ? units : null,
      });
    });
  });

  return summarise(lines, buckets, transformerSubtotal);
}

function summarise(lines, buckets, transformerSubtotal) {
  const A = buckets[BUCKETS.BUS132_IN];   // 132 KV Lines Import
  const B = buckets[BUCKETS.BUS132_OUT];  // Transformers Import
  const C = buckets[BUCKETS.BUS33_IN];    // Transformers Export
  const D = buckets[BUCKETS.BUS33_OUT];   // 33 KV Feeders Export

  return {
    lines,
    buckets: {
      bus132In: round(A, 3),    // [A]
      bus132Out: round(B, 3),   // [B]
      bus33In: round(C, 3),     // [C]
      bus33Out: round(D, 3),    // [D]
    },
    transformerSubtotal: {
      received: round(transformerSubtotal.received, 3),
      sent: round(transformerSubtotal.sent, 3),
    },
    station: {
      importUnits: round(A, 3),                  // Station Import = [A]
      exportUnits: round(D, 3),                  // Station Export = [D]
      lossUnits: round(A - D, 3),
    },
    losses: {
      bus132: lossPercent(A, B),   // ((A - B) / A) × 100
      bus33: lossPercent(C, D),    // ((C - D) / C) × 100
      station: lossPercent(A, D),  // ((A - D) / A) × 100
    },
  };
}

/* ------------------------------------------------------------
   Monthly computation — same logic, opening vs closing readings
   ------------------------------------------------------------ */

export function computeMonth(firstRec, lastRec, feeders, opts = {}) {
  const lines = [];
  const buckets = {
    [BUCKETS.BUS132_IN]: 0,
    [BUCKETS.BUS132_OUT]: 0,
    [BUCKETS.BUS33_IN]: 0,
    [BUCKETS.BUS33_OUT]: 0,
  };
  const transformerSubtotal = { received: 0, sent: 0 };

  feeders.forEach((f) => {
    f.lines.forEach((l) => {
      const k = rowKey(f.id, l.dir);
      const openCell = firstRec?.rows?.[k] || {};
      const closeCell = lastRec?.rows?.[k] || {};
      const isReference = l.dir === 'reference';

      if (isReference) {
        lines.push({
          key: k,
          feederId: f.id,
          feeder: f.name,
          feederEn: f.nameEn,
          section: f.section,
          dir: l.dir,
          bucket: null,
          isReference: true,
          mf: null,
          prev: opts.openingFromCurr ? openCell.curr ?? '' : openCell.prev ?? '',
          curr: opts.closingFromPrev ? closeCell.prev ?? '' : closeCell.curr ?? '',
          diff: null,
          units: null,
          unitsReceived: null,
          unitsSent: null,
        });
        return;
      }

      const opening = opts.openingFromCurr ? openCell.curr : openCell.prev;
      const closing = opts.closingFromPrev ? closeCell.prev : closeCell.curr;
      // BUGFIX (27-Aug-2026, audit-3 M2): same null-MF guard as computeDay.
      const mf =
        closeCell.mf != null && closeCell.mf !== ''
          ? closeCell.mf
          : openCell.mf != null && openCell.mf !== ''
            ? openCell.mf
            : l.mf;
      const diff = difference(opening, closing);
      const units = totalUnits(opening, closing, mf);
      // AUDIT FIX (HIGH): closing < opening = meter change / wrong
      // month / reversed entry — flag, never a silent 0 row.
      const negativeDiff = isNegativeDiff(opening, closing);

      if (l.bucket && units !== null) buckets[l.bucket] += units;

      if (f.section === '132/33 KV Power Transformers') {
        if (l.dir === 'import' && units !== null) transformerSubtotal.received += units;
        if (l.dir === 'export' && units !== null) transformerSubtotal.sent += units;
      }

      lines.push({
        key: k,
        feederId: f.id,
        feeder: f.name,
        feederEn: f.nameEn,
        section: f.section,
        dir: l.dir,
        bucket: l.bucket,
        isReference: false,
        mf,
        prev: opening,
        curr: closing,
        diff,
        units,
        negativeDiff,
        unitsReceived: l.dir === 'import' ? units : null,
        unitsSent: l.dir === 'export' ? units : null,
      });
    });
  });

  return summarise(lines, buckets, transformerSubtotal);
}

/**
 * Monthly computation for an explicit period, per the manual log sheet
 * convention: opening = PREVIOUS month date's CURRENT reading, closing =
 * CURRENT month date's PREVIOUS reading. (e.g. 01-07-2026 curr → 01-08-2026 prev)
 *
 * Why: on the daily log sheet, day-N's PREV reading is auto-filled from
 * day-(N-1)'s CURR reading (continuity). So:
 *   openDate=01-07-2026, CURR = evening reading on 01-07 (= end of 01-07)
 *   closeDate=01-08-2026, PREV = morning reading on 01-08 (= end of 31-07)
 *   Difference = exactly July's energy.
 *
 * BUGFIX (27-Aug-2026, audit-1 #2 / audit-2 #2): previously passed
 * `{openingFromCurr:false, closingFromPrev:false}` which used openDate.PREV
 * and closeDate.CURR — over-counting the period by ~2 days (e.g., 30-Jun
 * evening → 01-Aug evening = 32 days instead of 30 days).
 */
export function computeMonthRange(openRec, closeRec, feeders) {
  return computeMonth(openRec, closeRec, feeders, {
    openingFromCurr: true,   // opening = openRec.curr (01-07 evening)
    closingFromPrev: true,   // closing = closeRec.prev (01-08 morning)
  });
}

/** Fallback / cross-check: sum of every saved day in the month. */
export function computeMonthBySummation(dayRecords, feeders) {
  const totals = {};
  const buckets = {
    [BUCKETS.BUS132_IN]: 0,
    [BUCKETS.BUS132_OUT]: 0,
    [BUCKETS.BUS33_IN]: 0,
    [BUCKETS.BUS33_OUT]: 0,
  };
  const transformerSubtotal = { received: 0, sent: 0 };

  dayRecords.forEach((rec) => {
    const day = computeDay(rec, feeders);
    day.lines.forEach((ln) => {
      if (ln.isReference || ln.units === null) return;
      totals[ln.key] = (totals[ln.key] || 0) + ln.units;
      if (ln.bucket) buckets[ln.bucket] += ln.units;
      if (ln.section === '132/33 KV Power Transformers') {
        if (ln.dir === 'import') transformerSubtotal.received += ln.units;
        if (ln.dir === 'export') transformerSubtotal.sent += ln.units;
      }
    });
  });

  // BUGFIX (27-Aug-2026, audit-3 H1): previously returned only
  // { perLine, buckets, transformerSubtotal, losses } — missing `lines`
  // and `station`. MonthlyReport.jsx does
  //   `active = sumMode ? summation : computed`
  // and then reads `active.lines` (→ [] → empty table) and
  // `active.station?.importUnits` (→ undefined → "—" KPIs). The whole
  // point of ∑ Summation mode is a visible cross-check against period
  // mode, so it must render the same table shape.
  //
  // Build a `lines` array in the SAME section/dir order as computeDay()
  // (feeders config order is authoritative — never reorder), with each
  // line's units = the summed total for that row.
  const lines = [];
  feeders.forEach((f) => {
    f.lines.forEach((l) => {
      const k = rowKey(f.id, l.dir);
      const isReference = l.dir === 'reference';
      if (isReference) {
        lines.push({
          key: k,
          feederId: f.id,
          feeder: f.name,
          feederEn: f.nameEn,
          section: f.section,
          dir: l.dir,
          bucket: null,
          isReference: true,
          mf: null,
          prev: null,   // no opening/closing readings in sum mode
          curr: null,
          diff: null,
          units: null,
          unitsReceived: null,
          unitsSent: null,
        });
        return;
      }
      const units = totals[k] ?? null;   // undefined when no day had data
      lines.push({
        key: k,
        feederId: f.id,
        feeder: f.name,
        feederEn: f.nameEn,
        section: f.section,
        dir: l.dir,
        bucket: l.bucket,
        isReference: false,
        mf: l.mf,
        prev: null,
        curr: null,
        diff: null,
        units,
        negativeDiff: false,   // sum mode has no readings to compare
        unitsReceived: l.dir === 'import' ? units : null,
        unitsSent: l.dir === 'export' ? units : null,
      });
    });
  });

  const A = buckets[BUCKETS.BUS132_IN];
  const B = buckets[BUCKETS.BUS132_OUT];
  const C = buckets[BUCKETS.BUS33_IN];
  const D = buckets[BUCKETS.BUS33_OUT];

  return {
    perLine: totals,
    lines,
    buckets: {
      bus132In: round(A, 3),
      bus132Out: round(B, 3),
      bus33In: round(C, 3),
      bus33Out: round(D, 3),
    },
    transformerSubtotal: {
      received: round(transformerSubtotal.received, 3),
      sent: round(transformerSubtotal.sent, 3),
    },
    // Station figures — same shape as summarise() so MonthlyReport's KPI
    // strip (`active.station?.importUnits`) renders real numbers.
    station: {
      importUnits: round(A, 3),   // Station Import = [A]
      exportUnits: round(D, 3),   // Station Export = [D]
      lossUnits: round(A - D, 3),
    },
    losses: {
      bus132: lossPercent(A, B),
      bus33: lossPercent(C, D),
      station: lossPercent(A, D),
    },
  };
}

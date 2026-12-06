/* ============================================================
   MONTHLY REMINDER — "Send report on 1st of next month"
   ------------------------------------------------------------
   Tracks whether the user has already "sent" (acknowledged) the
   consolidated monthly report for a given month key (MM-YYYY).

   Logic:
   - On app load, if today is the 1st, 2nd, or 3rd of a month AND
     the previous month's report hasn't been acknowledged yet,
     show a reminder banner in TrippingReport.

   - The banner offers two actions:
     1. "Generate & Send" → opens WhatsApp with a pre-filled
        consolidated summary text (uses generateMonthlySummaryText).
        Also generates the PDF in the background for attachment.
     2. "Mark as sent" → records the month key as acknowledged.
        The banner hides for this month.

   Acknowledgement is stored in localStorage under the key
   `monthlyReport_sent_<MM-YYYY>`, value = ISO timestamp.

   Why localStorage (not IndexedDB): tiny, synchronous, and the
   flag is metadata — not worth a separate IndexedDB store.
   ============================================================ */

const LS_PREFIX = 'monthlyReport_sent_';

/** Returns true if the user already acknowledged the given month. */
export function isMonthReportSent(monthKey) {
  if (!monthKey) return false;
  try {
    return !!localStorage.getItem(LS_PREFIX + monthKey);
  } catch {
    return false;
  }
}

/** Mark a month as acknowledged (sent). */
export function markMonthReportSent(monthKey) {
  if (!monthKey) return;
  try {
    localStorage.setItem(LS_PREFIX + monthKey, new Date().toISOString());
  } catch {
    /* localStorage may be unavailable in private mode — fail silently */
  }
}

/** Clear acknowledgement for a month (so the banner re-appears). */
export function clearMonthReportSent(monthKey) {
  if (!monthKey) return;
  try {
    localStorage.removeItem(LS_PREFIX + monthKey);
  } catch {
    /* ignore */
  }
}

/**
 * Figure out which month's report is "due" right now.
 *
 * - Days 1-5 of any month: the PREVIOUS month's report is due.
 *   (We give a 5-day grace window so operators who can't send on
 *   the 1st exactly still see the banner on the 2nd, 3rd, etc.)
 * - Any other day: no reminder (return null).
 *
 * Returns the month key (MM-YYYY) of the due report, or null.
 */
export function getDueMonthKey(today = new Date()) {
  const day = today.getDate();
  if (day > 5) return null; // grace window expired

  // Previous month.
  let m = today.getMonth() + 1; // 1-12
  let y = today.getFullYear();
  m -= 1;
  if (m < 1) { m = 12; y -= 1; }
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(m)}-${y}`;
}

/**
 * Returns true if the reminder banner should be shown right now.
 * Conditions:
 *  - Today is in the 1st–5th of the month
 *  - The previous month's report hasn't been acknowledged yet
 */
export function shouldShowReminder(today = new Date()) {
  const dueKey = getDueMonthKey(today);
  if (!dueKey) return false;
  return !isMonthReportSent(dueKey);
}

/* ── Rolling 20-scan history (TIER34.2 — चरण 4 Review Speed) ──
   The Last AI Scan Report card shows exactly ONE scan (the last
   'ocrLastAgentReport' entry — overwritten on every scan). The
   owner's recurring question after a bad day ("aaj ka scan kal
   se slow kyun tha? / kaunsa racer aksar timeout hota hai?")
   needs a TREND, not a snapshot. This module keeps the last 20
   scan reports in a SEPARATE 'ocrScanHistory' localStorage key
   (newest first, hard-capped at 20 — ~1-2 KB per entry, so the
   ring buffer stays well under any quota).

   Semantics:
     • pushScanReport(entry) — normalizes + unshifts + caps.
       Returns false (never throws) on quota/corrupt — telemetry
       must never break a scan. Entries without agents are
       skipped (nothing to audit).
     • readScanHistory() — tolerant read: corrupt JSON, wrong
       shape, or non-array all degrade to [].
     • clearScanHistory() — removes the key (the single-entry
       'ocrLastAgentReport' is managed by its own writers).
   Both OCR cameras (readings + टिप्पणी) push here with their
   flow tag, so the dashboard distinguishes the two flows. */

export const SCAN_HISTORY_KEY = 'ocrScanHistory';
export const SCAN_HISTORY_CAP = 20;

/** Normalize one scan entry for storage — field-whitelisted and
 *  size-bounded so the ring buffer stays tiny + shape-stable. */
export function normalizeScanEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const agents = Array.isArray(entry.agents)
    ? entry.agents
        .filter(a => a && typeof a === 'object')
        .slice(0, 10)
        .map(a => ({
          tag: typeof a.tag === 'string' ? a.tag : '',
          role: typeof a.role === 'string' ? a.role : '',
          status: typeof a.status === 'string' ? a.status : '',
          perfect: a.perfect === true,
          rowsMatched: Number.isFinite(a.rowsMatched) ? a.rowsMatched : null,
          rowsSeen: Number.isFinite(a.rowsSeen) ? a.rowsSeen : null,
          rowsMismatched: Number.isFinite(a.rowsMismatched) ? a.rowsMismatched : null,
          ms: Number.isFinite(a.ms) ? a.ms : null,
          detail: typeof a.detail === 'string' ? a.detail.slice(0, 160) : null,
        }))
    : [];
  const race = entry.race && typeof entry.race === 'object'
    ? {
        totalMs: Number.isFinite(entry.race.totalMs) ? entry.race.totalMs : null,
        votedWith: Number.isFinite(entry.race.votedWith) ? entry.race.votedWith : null,
        lastResortUsed: entry.race.lastResortUsed === true,
        mode: typeof entry.race.mode === 'string' ? entry.race.mode : null,
      }
    : null;
  return {
    at: typeof entry.at === 'string' ? entry.at : null,
    date: typeof entry.date === 'string' ? entry.date : null,
    flow: entry.flow === 'remarks' ? 'remarks' : 'readings',
    agents,
    race,
  };
}

/** Push one scan report into the rolling history (newest first).
 *  Returns true when stored, false when skipped or on any
 *  storage failure — NEVER throws. */
export function pushScanReport(entry) {
  try {
    const norm = normalizeScanEntry(entry);
    if (!norm || norm.agents.length === 0) return false;
    const list = readScanHistory();
    list.unshift(norm);
    if (list.length > SCAN_HISTORY_CAP) list.length = SCAN_HISTORY_CAP;
    localStorage.setItem(SCAN_HISTORY_KEY, JSON.stringify(list));
    return true;
  } catch {
    // quota / private-mode / corrupt — telemetry must never break the scan
    return false;
  }
}

/** Read the rolling history (newest first). Corrupt or missing
 *  storage degrades to []. */
export function readScanHistory() {
  try {
    const raw = localStorage.getItem(SCAN_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeScanEntry)
      .filter(e => e && e.agents.length > 0);
  } catch {
    return [];
  }
}

/** Remove the whole history (its own key only). Never throws. */
export function clearScanHistory() {
  try { localStorage.removeItem(SCAN_HISTORY_KEY); } catch { /* ignore */ }
}

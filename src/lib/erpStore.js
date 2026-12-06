/* ============================================================
   ERP READING-SET STORE + SAP FILE DELIVERY
   ------------------------------------------------------------
   Persists each day's reviewed reading-grid so the .txt can be
   regenerated/re-shared later (no re-photo, no re-OCR) and the
   station keeps a local history of what was uploaded to SAP.

   Storage: localforage (IndexedDB) — same offline-first pattern
   as the days/supply/tripping stores.

   Delivery: writes the .txt into the app cache and opens the
   Android share sheet (WhatsApp / Gmail / Save-to-Files …) —
   the same zero-permission route the PDF export uses. Web
   builds get a plain download.
   ============================================================ */

import localforage from 'localforage';
import { reviewedErpHours } from './erpMonthSummary.js';

export function getErpHistoryId() {
  const key = 'kauriram-erp-history-id';
  try {
    let id = localStorage.getItem(key);
    if (!id) { id = globalThis.crypto?.randomUUID?.() || `erp-${Date.now()}-${Math.random().toString(36).slice(2)}`; localStorage.setItem(key, id); }
    return id;
  } catch { return 'local-history'; }
}
const notify = () => { if (typeof window !== 'undefined') window.dispatchEvent(new Event('kauriram-erp-history-changed')); };

const STORE = localforage.createInstance({
  name: 'KauriramEnergyLog',
  storeName: 'erp_sets',
});

/* ------------------------------------------------------------
   1. Set shape
   ------------------------------------------------------------
   {
     date:     '2026-09-19',
     hours:    [9,10,...,16],
     grid:     { 9: { P01: { v: 96, s: 'ok' }, ... }, ... },
     readers?: { P01: '11007624' },       // "Reading taken by" overrides
     filename: 'LOGSHEET KAURIRAM 09 TO 16 HURS.txt',
     rowCount: 480,
     createdAt: 1695..., updatedAt: 1695...
   }
   ----------------------------------------------------------- */

/**
 * Save (create or update) the set for a date. Existing grid rows
 * for hours present in `grid` are replaced; other hours survive.
 */
export async function saveErpSet(set) {
  if (!set || !set.date) throw new Error('saveErpSet: date required');
  const key = set.date;
  const prev = (await STORE.getItem(key)) || {};
  const incomingHours = reviewedErpHours({ hours: set.hours || [] });
  const reviewedGrid = Object.fromEntries(incomingHours.filter(h => set.grid?.[h]).map(h => [h, set.grid[h]]));
  const next = {
    ...prev,
    date: set.date,
    hours: set.hours || prev.hours || [],
    reviewedHours: reviewedErpHours({ reviewedHours: [...reviewedErpHours(prev), ...incomingHours] }),
    grid: { ...(prev.grid || {}), ...reviewedGrid },
    readers: { ...(prev.readers || {}), ...(set.readers || {}) },
    filename: set.filename || prev.filename,
    rowCount: set.rowCount ?? prev.rowCount,
    updatedAt: Date.now(),
    createdAt: prev.createdAt || Date.now(),
  };
  await STORE.setItem(key, next);
  notify();
  return next;
}

export async function getErpSet(date) {
  return (await STORE.getItem(date)) || null;
}

/** All saved sets, newest date first. */
export async function listErpSets() {
  const keys = await STORE.keys();
  const sets = await Promise.all(keys.map(k => STORE.getItem(k)));
  return sets
    .filter(Boolean)
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Remove one hour column from a saved set. */
export async function deleteErpHour(date, hour) {
  const set = await STORE.getItem(date);
  if (!set) return null;
  delete set.grid[hour];
  set.hours = (set.hours || []).filter(h => Number(h) !== Number(hour));
  set.reviewedHours = reviewedErpHours(set).filter(h => h !== Number(hour));
  set.updatedAt = Date.now();
  await STORE.setItem(date, set);
  notify();
  return set;
}

export async function deleteErpSet(date) {
  await STORE.removeItem(date);
  notify();
}

/* ------------------------------------------------------------
   2. SAP .txt delivery — cache write + share sheet / download
   ------------------------------------------------------------ */

const isNativeAndroid = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  !!window.Capacitor.isNativePlatform?.();

/**
 * Deliver the built .txt to the operator.
 * Native: cache file + Share sheet (WhatsApp, Gmail, Files…).
 * Web: browser download.
 * @returns {ok, method}
 */
export async function deliverErpText(filename, text) {
  const {assertErpTextCurrentLimit}=await import('./erpTemplate.js');
  assertErpTextCurrentLimit(text);
  if (isNativeAndroid()) {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const base64 = btoa(unescape(encodeURIComponent(text)));
      await Filesystem.writeFile({
        path: filename,
        data: base64,
        directory: Directory.Cache,
        recursive: true,
      });
      const uriResult = await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache,
      });
      try {
        const { Share } = await import('@capacitor/share');
        /* ★ 20-Sep-2026 fix: files ONLY. Sharing `text` + `files`
           together makes Android targets (WhatsApp सबसे common)
           drop the attachment and keep just the text — that's why
           the operator was seeing copy-paste instead of a .txt
           attachment. The instructions ride in the share TITLE /
           dialog, never in `text`, while a file is attached. */
        await Share.share({
          title: filename.replace(/\.txt$/, ''),
          dialogTitle: 'SAP Upload फ़ाइल Share करें',
          files: [uriResult.uri],
        });
        return { ok: true, method: 'share' };
      } catch (shareErr) {
        // Share sheet failed/declined → the .txt is still safe in the
        // app cache; ALSO try a browser download before giving up so
        // the operator has TWO ways to reach the PC.
        console.warn('[erp] share sheet failed — download fallback:', shareErr);
        try {
          const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = filename;
          document.body.appendChild(a);
          a.click();
          setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
          return { ok: true, method: 'download', uri: uriResult.uri, shareError: String(shareErr?.message || shareErr) };
        } catch (dlErr) {
          return { ok: true, method: 'saved-cache', uri: uriResult.uri, shareError: String(shareErr?.message || shareErr), dlError: String(dlErr?.message || dlErr) };
        }
      }
    } catch (e) {
      console.warn('[erp] native write failed — web download fallback:', e);
    }
  }
  try {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1500);
    return { ok: true, method: 'download' };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

/* ------------------------------------------------------------
   3. WhatsApp quick-text (readings summary, no file)
      — handy when the operator just wants to tell the office
        "फ़ाइल भेज दी है, upload कर दो"
   ------------------------------------------------------------ */
export function buildErpSummaryText(date, rowCount, hours, filename) {
  const hh = (hours || []).map(h => String(h).padStart(2, '0')).join(', ');
  return (
    `*Kauriram ERP Reading File*\n` +
    `दिनांक: ${date}\n` +
    `घंटे: ${hh}\n` +
    `Rows: ${rowCount}\n` +
    `फ़ाइल: ${filename}\n\n` +
    `SAP → Measuring Point & Counter Reading → Select upload file → ` +
    `Text (TAB Delimited) → Execute`
  );
}

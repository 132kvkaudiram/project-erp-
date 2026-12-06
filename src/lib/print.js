/* ============================================================
   PRINT HELPER — native Android (PrintPlugin) + web fallback.
   ------------------------------------------------------------
   On Android (Capacitor), calls the registered PrintPlugin which
   delegates to Android's native PrintManager — letting the user
   pick "Save as PDF" or any installed printer, with A4 landscape
   enforced at the native level.

   On web (browser / PWA), falls back to window.print() so the
   @media print CSS takes over.

   Usage:
     import { printDaily, printMonthly } from '../lib/print.js';
     await printDaily();      // toggles print-daily class + calls native
     await printMonthly();
   ============================================================ */

const isNativeAndroid = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  !!window.Capacitor.isNativePlatform?.() &&
  typeof window.Capacitor.nativePromise === 'function';

/**
 * Generic print helper.
 *
 * @param {object} opts
 * @param {'daily'|'monthly'} opts.mode  — which body class to toggle
 * @param {string} opts.jobName          — title for the native print job
 */
export async function print({ mode = 'daily', jobName = 'Substation Energy Log' } = {}) {
  const bodyClass = ['monthly','tripping'].includes(mode) ? `print-${mode}` : 'print-daily';

  // Toggle the print class so the @media print stylesheet reveals only
  // the matching print container (#print-root-daily or #print-root-monthly).
  document.body.classList.add(bodyClass);

  // Brief delay so React flushes any pending state updates and the
  // browser has painted the print container before we invoke print().
  await new Promise((r) => setTimeout(r, 120));

  // Bundled letterhead/watermark images must be decoded before Android
  // snapshots the WebView. A missing asset never blocks the print dialog.
  if (['daily','monthly','tripping'].includes(mode)) {
    const images = [...document.querySelectorAll(mode==='tripping'?'.tripping-print-sheet img':`#print-root-${mode} img`)];
    await Promise.all(images.map(image => Promise.race([
      image.decode?.().catch(() => {}) || Promise.resolve(),
      new Promise(resolve => setTimeout(resolve, 1500)),
    ])));
  }

  // Keep native print mode until Android finishes the document. Browser
  // printing also has a timeout for engines that omit the afterprint event.
  let cleaned = false;
  const clean = () => {
    if (cleaned) return;
    cleaned = true;
    document.body.classList.remove(bodyClass);
  };
  // Android may keep the printer chooser open while the user changes options.
  // Its adapter's onFinish is the authoritative end of that snapshot lifetime.
  const safety = isNativeAndroid() ? null : setTimeout(clean, 120000);

  try {
    if (isNativeAndroid()) {
      // Native path — Android PrintManager with A4 landscape attributes.
      // Resolves when the dialog is dismissed (see PrintPlugin.onFinish),
      // so the print class stays applied while the PDF is rendered.
      const result = await window.Capacitor.nativePromise('PrintPlugin', 'print', { jobName, orientation:mode==='tripping'?'portrait':'landscape' });
      return { ok: true, native: true, result };
    } else {
      // Web path — open the browser print dialog.
      //
      // BUGFIX (27-Aug-2026, audit-3 L3): window.print() is NON-BLOCKING in
      // several modern browsers (Chrome ≥ 130, Safari) — the print preview
      // snapshots the DOM asynchronously AFTER print() returns. The old
      // code removed the body class in the `finally` block immediately,
      // so the preview could capture the page with the print container
      // hidden again (blank / wrong printout). We now wait for the
      // `afterprint` event before cleaning up, with a 60s safety net for
      // browsers that never fire it (e.g. print dialog cancelled in ways
      // that skip the event).
      window.print();
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          window.removeEventListener('afterprint', done);
          clearTimeout(safetyWait);
          resolve();
        };
        const safetyWait = setTimeout(done, 60000);
        window.addEventListener('afterprint', done);
      });
      return { ok: true, native: false };
    }
  } catch (err) {
    // If the native plugin rejects, fall back to window.print() so the
    // user is never left with no print action.
    console.warn('[print] native plugin failed, falling back to window.print():', err);
    try {
      window.print();
      return { ok: true, native: false, fallback: true, error: err?.message };
    } catch (e) {
      return { ok: false, error: e?.message || String(e) };
    }
  } finally {
    clearTimeout(safety);
    // Always clean up the body class — even if the user cancels the print
    // dialog, the screen should return to the normal app view.
    clean();
  }
}

/** Convenience: print the daily log (A4 landscape). */
export async function printDaily(jobName = 'Substation Daily Energy Log') {
  return print({ mode: 'daily', jobName });
}

/** Convenience: print the monthly report. */
export async function printMonthly(jobName = 'Substation Monthly Energy Report') {
  return print({ mode: 'monthly', jobName });
}

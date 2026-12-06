import { safeCloudText } from './cloudSyncStatus.js';

/* ============================================================
   APP ERROR LOG (v1.3.95)
   Error toasts vanish after a few seconds and errors thrown outside a
   React render (timers, promises, native plugins) were only visible in
   logcat. Every real error is now kept (redacted, newest first) so the
   operator can open it from the header ⚠ point and copy it verbatim.
   Cancellations and known browser noise are not errors and are skipped.
   ============================================================ */

export const APP_ERROR_KEY = 'kauriram_app_errors_v1';
export const APP_ERROR_EVENT = 'kauriram-app-errors-changed';
const MAX_ERRORS = 30;
const REPEAT_MS = 10000;
const NOISE = /ResizeObserver loop|user cancel|cancell?ed|dismiss|AbortError|The (?:user|operation) (?:aborted|was aborted)|SHARE_CANCELLED|Script error\.?$/i;

/** One stored entry, or null when the error is a cancellation / noise. */
export function normalizeAppError(where, error, at = Date.now()) {
  const raw = error?.message ?? error?.reason?.message ?? error?.reason ?? error;
  const message = safeCloudText(typeof raw === 'string' ? raw : raw == null ? '' : String(raw)).slice(0, 400);
  if (!message || NOISE.test(message) || error?.name === 'AbortError' || error?.code === 'SHARE_CANCELLED') return null;
  return { at, where: safeCloudText(where || 'App').slice(0, 60), message };
}

export function createAppErrorLog({ storage = null, now = Date.now, max = MAX_ERRORS, notify = () => {} } = {}) {
  let state = { errors: [], seenAt: 0 };
  try { const saved = JSON.parse(storage?.getItem(APP_ERROR_KEY) || 'null'); if (Array.isArray(saved?.errors)) state = { errors: saved.errors.slice(0, max), seenAt: Number(saved.seenAt) || 0 }; } catch { /* corrupt store starts empty */ }
  const save = () => { try { storage?.setItem(APP_ERROR_KEY, JSON.stringify(state)); } catch { /* storage full: keep in memory */ } notify(); };
  return {
    record(where, error) {
      const entry = normalizeAppError(where, error, now());
      if (!entry) return null;
      const last = state.errors[0];
      if (last && last.message === entry.message && last.where === entry.where && entry.at - last.at < REPEAT_MS) {
        last.count = (last.count || 1) + 1; last.at = entry.at;
      } else state.errors = [entry, ...state.errors].slice(0, max);
      console.warn('[app-error]', entry.where, entry.message);
      save();
      return entry;
    },
    list: () => state.errors.slice(),
    unseen: () => state.errors.filter(e => e.at > state.seenAt).length,
    markSeen() { state.seenAt = now(); save(); },
    clear() { state = { errors: [], seenAt: now() }; save(); },
    /** Plain text for copying into a WhatsApp / bug report. */
    text: (appVersion = '') => [`Kauriram app errors${appVersion ? ' · v' + appVersion : ''}`,
      ...state.errors.map(e => `${new Date(e.at).toISOString()} · ${e.where}${e.count > 1 ? ` ×${e.count}` : ''} · ${e.message}`)].join('\n'),
  };
}

const browser = typeof window !== 'undefined';
export const appErrors = createAppErrorLog({
  storage: browser ? (() => { try { return window.localStorage; } catch { return null; } })() : null,
  notify: () => { if (browser) window.dispatchEvent(new Event(APP_ERROR_EVENT)); },
});

/** Errors that never reach a React boundary: timers, promises, plugins. */
export function installGlobalErrorCapture(win = browser ? window : null, log = appErrors) {
  if (!win || win.__kauriramErrorCapture) return;
  win.__kauriramErrorCapture = true;
  win.addEventListener('error', event => log.record('App', event.error || event.message));
  win.addEventListener('unhandledrejection', event => log.record('Background task', event.reason));
}

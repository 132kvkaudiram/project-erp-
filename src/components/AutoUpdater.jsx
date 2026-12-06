import React, { useState, useEffect, useCallback } from 'react';
import {
  fetchManifest,
  isNewerVersion,
} from '../lib/updater.js';

/* ============================================================
   IN-APP UPDATE NOTIFIER — React shell
   ------------------------------------------------------------
   Rendered ONCE at the App root. On native Android it:
     • checks version.json on startup and on every app resume,
     • shows a modal when a newer version is published,
     • opens the APK download in the SYSTEM BROWSER.

   ★ v1.3.97 (Play Protect mitigation): the app NO LONGER
     downloads + installs the APK itself. REQUEST_INSTALL_PACKAGES
     is removed from the AndroidManifest — an "app that installs
     apps" is the classic riskware heuristic Play Protect has been
     flagging since v1.3.91 (see PLAY_PROTECT_REVIEW_1.3.91.md;
     VirusTotal 0/68 clean, Google appeal filed 11-Nov-2026).
     The operator now downloads the APK in the browser and
     installs it through the standard Android package installer.
     Package name + signing key are unchanged, so the new APK
     still updates in place over v1.3.96.

   Web/PWA renders nothing (APK updates don't apply there).
   ============================================================ */

const isNative = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor?.isNativePlatform?.();

/* Open the APK URL for download. Three-level chain, mirroring the
   SAP WebGUI flow (sapWebgui.js):
     1. native → official @capacitor/browser (Chrome Custom Tabs —
        reliable, no WebView window.open quirks)
     2. window.open('_blank') — Capacitor routes non-app http(s)
        targets to the default browser
     3. synthetic anchor navigation (popup-blocker fallback) */
async function openApkInBrowser(url) {
  if (window.Capacitor?.isNativePlatform?.()) {
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url });
      return { ok: true };
    } catch { /* plugin missing → next level */ }
  }
  try {
    const win = window.open(url, '_blank');
    if (win) return { ok: true };
  } catch { /* fall through to the anchor path */ }
  try {
    const a = document.createElement('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

export default function AutoUpdater() {
  const [native, setNative] = useState(isNative());
  const [update, setUpdate] = useState(null); // { latestVersion, apkUrl, releaseNotes, force, currentVersion }
  const [openError, setOpenError] = useState(null); // browser hand-off failure (rare)
  const [helpOpen, setHelpOpen] = useState(false); // install-fail checklist (installer result is invisible to us)
  const [lastCheck, setLastCheck] = useState(null); // { at, version } for the footer line

  /* ── Version check (never blocks / never throws) ─────────── */
  const checkForUpdate = useCallback(async () => {
    if (!isNative()) return;
    /* ★ T100: result को status object में इकट्ठा करो — अंत में
       'kauriram:update-status' event से Settings के "अभी जाँचें"
       बटन तक पहुँचेगा (manual check की स्थिति दिखाने के लिए)। */
    const status = { hasUpdate: false, currentVersion: null, latestVersion: null, error: null };
    try {
      const { App } = await import('@capacitor/app');
      const info = await App.getInfo();
      setLastCheck({ at: Date.now(), version: info.version });
      status.currentVersion = info.version;
      const { ok, manifest, error } = await fetchManifest();
      if (!ok) {
        status.error = error;
        console.warn('[updater] manifest check skipped:', error);
      } else if (isNewerVersion(manifest.latestVersion, info.version)) {
        status.hasUpdate = true;
        status.latestVersion = manifest.latestVersion;
        setUpdate({ ...manifest, currentVersion: info.version });
      } else {
        // Up to date — hide any stale modal (e.g. after they install
        // the new APK and come back without a cold start).
        setUpdate(null);
      }
    } catch (e) {
      status.error = e?.message || String(e);
      console.warn('[updater] version check failed (non-blocking):', e?.message || e);
    }
    /* ★ T100: Settings (या कोई भी UI) इस event से result दिखा सकता है */
    try {
      window.dispatchEvent(new CustomEvent('kauriram:update-status', { detail: status }));
    } catch { /* non-fatal */ }
  }, []);

  /* ── Startup check + re-check whenever the app resumes ──── */
  useEffect(() => {
    if (!native) return undefined;
    checkForUpdate();
    /* ★ T100: manual check का दरवाज़ा — Settings का "अभी जाँचें"
       बटन यही event भेजता है (AutoUpdater एक ही जगह mounted है,
       इसलिए global-event bridge सबसे साफ़ wiring है)। */
    window.addEventListener('kauriram:update-check', checkForUpdate);
    let listener = null;
    let disposed = false;
    (async () => {
      try {
        const { App } = await import('@capacitor/app');
        listener = await App.addListener('appStateChange', ({ isActive }) => {
          if (isActive && !disposed) {
            // Re-check quietly after a resume (e.g. the operator comes
            // back from the browser without installing the update).
            checkForUpdate();
          }
        });
      } catch { /* plugin missing — startup check already ran */ }
    })();
    return () => {
      window.removeEventListener('kauriram:update-check', checkForUpdate);
      disposed = true;
      listener?.remove?.()?.catch?.(() => {});
    };
  }, [native, checkForUpdate]);

  /* ── ★ v1.3.97: hand the download to the system browser ── */
  const handleUpdateNow = async () => {
    if (!update) return;
    setOpenError(null);
    const result = await openApkInBrowser(update.apkUrl);
    if (!result.ok) {
      setOpenError(result.error + ' — link manually खोलें: ' + update.apkUrl);
    }
  };

  const handleLater = () => {
    if (update?.force) return; // force → non-dismissible
    setUpdate(null);
  };

  /* ── Web/PWA: nothing to render ──────────────────────────── */
  if (!native || !update) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm no-print"
      role="dialog"
      aria-modal="true"
      aria-label="New update available"
    >
      <div className="card w-full max-w-md overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-700 to-teal-900 px-5 py-4 text-white">
          <div className="flex items-center gap-2">
            <span className="text-teal-300">⬇️</span>
            <h2 className="font-bold text-lg">New Update Available</h2>
          </div>
          <p className="text-teal-200 text-sm mt-0.5">
            v{update.currentVersion || '?'} → <span className="font-bold text-white">v{update.latestVersion}</span>
            {update.force && (
              <span className="ml-2 text-[10px] bg-amber-500/30 text-amber-200 px-2 py-0.5 rounded-full align-middle">
                REQUIRED
              </span>
            )}
          </p>
        </div>

        {/* Body */}
        <div className="p-5 bg-white space-y-4">
          {update.releaseNotes && (
            <div>
              <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wide mb-1">
                What's new
              </h3>
              <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed max-h-44 overflow-y-auto">
                {update.releaseNotes}
              </p>
            </div>
          )}

          {/* ★ v1.3.97 browser-download note */}
          <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-2.5 leading-relaxed">
            ⬇ बटन दबाने पर APK <strong>ब्राउज़र में खुलकर डाउनलोड</strong> होगा। डाउनलोड पूरा
            होने पर नोटिफिकेशन या Downloads से फ़ाइल खोलकर <strong>Install</strong> करें।
            (v1.3.97 से ऐप अपने अंदर APK install नहीं करती — यह Play Protect की
            &quot;harmful app&quot; चेतावनी का एक बड़ा कारण हटाता है।)
          </p>

          {openError && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5 break-words">
              ❌ {openError}
            </p>
          )}

          {/* Actions */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleUpdateNow}
              className="btn-primary flex-1"
            >
              ⬇ ब्राउज़र में डाउनलोड करें
            </button>
            {!update.force && (
              <button
                type="button"
                onClick={handleLater}
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-slate-100 text-slate-600 hover:bg-slate-200"
              >
                Later
              </button>
            )}
          </div>

          {/* Install-fail self-help — the browser/Android installer never
              reports success/failure back to this app, so this checklist
              lives inside the modal permanently (collapsed). */}
          <button
            type="button"
            onClick={() => setHelpOpen((v) => !v)}
            className="w-full text-left text-xs font-semibold text-slate-500 hover:text-teal-800"
          >
            {helpOpen ? '▾' : '▸'} Install नहीं हो रहा? ("App not installed" / Install failed) — मदद
          </button>
          {helpOpen && (
            <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2 leading-relaxed">
              <p>
                <strong>"Harmful app" / "Blocked by Play Protect" दिखे:</strong> इंस्टॉलेशन रोकें और
                चेतावनी व APK का वर्जन स्टेशन के ऐप प्रबंधक को भेजें। "Scan app" विकल्प मिले तो
                Google की जाँच चलाएँ। (11-11-2026 को VirusTotal ने यह APK 0/68 engines पर clean
                बताया; Google से appeal का निर्णय pending है।)
              </p>
              <p className="font-bold text-slate-700">ब्राउज़र से डाउनलोड की फ़ाइल install न हो — कारण, क्रम में:</p>
              <p>
                <strong>1. "Install unknown apps" permission:</strong> ब्राउज़र से install करते समय
                उस <strong>ब्राउज़र</strong> (जैसे Chrome) को अनुमति चाहिए: Settings → Apps → Chrome →
                Install unknown apps → <strong>Allow from this source</strong> ON करें → फिर से
                Install दबाएँ। ज़्यादातर phones पर यह पहले से allowed है।
              </p>
              <p>
                <strong>2. "App not installed" — पुराने version की signature अलग (सबसे आम):</strong> नया
                APK दूसरे computer / दूसरे keystore से sign हुआ है। इलाज (data बचाकर):
                (a) <strong>Settings tab → Backup &amp; Restore → ⬇ Export JSON</strong> से backup लें,
                (b) पुराना app <strong>uninstall</strong> करें, (c) नया APK install करें,
                (d) <strong>⬆ Import JSON</strong> से सारा data वापस लाएँ। हर build एक ही
                <strong> kauriram.keystore</strong> से sign होना चाहिए।
              </p>
              <p>
                <strong>3. Storage कम:</strong> phone में कम-से-कम ~300 MB free चाहिए — फ़ाइलें
                हटाकर दोबारा try करें।
              </p>
              <p className="text-slate-400">
                Note: install का result Android app को नहीं बताता — इसलिए यह checklist यहाँ हमेशा
                मौजूद है। नए phone (Android 12+) पर थोड़ी देर लगना normal है (पूरा APK verify
                होता है)।
              </p>
            </div>
          )}

          <p className="text-[10px] text-slate-400 text-center leading-snug">
            {update.force
              ? 'This update is required to keep using the app.'
              : 'APK browser से डाउनलोड होता है — no Play Store needed.'}
            {lastCheck?.version ? ` Current build: v${lastCheck.version}.` : ''}
          </p>
        </div>
      </div>
    </div>
  );
}

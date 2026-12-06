/* ============================================================
   IN-APP APK AUTO-UPDATER — logic layer
   ------------------------------------------------------------
   Self-hosted update architecture for an internal enterprise
   app (no Play Store):

     1. A version.json manifest is hosted on Supabase Storage
        (public bucket) — or any public CORS-enabled URL.
     2. On startup the app compares manifest.latestVersion with
        the installed native version (@capacitor/app getInfo).
     3. Newer → AutoUpdater.jsx shows a modal; "Update Now"
        opens the apkUrl in the SYSTEM BROWSER.

   ★ v1.3.97 (Play Protect mitigation): the app no longer
     downloads/installs the APK itself. REQUEST_INSTALL_PACKAGES
     has been REMOVED from the AndroidManifest — "app installs
     apps" is the riskware heuristic Play Protect has flagged
     since v1.3.91 (VirusTotal 0/68 clean; Google appeal filed
     11-Nov-2026, decision pending). The download helpers below
     stay exported for the regression tests / web tooling only;
     the shipped update UI never installs from inside the app.
   ============================================================ */

/** MIME type that routes an intent to the Android package installer. */
export const APK_MIME = 'application/vnd.android.package-archive';

/**
 * Manifest URL. Default: the station's Supabase Storage public bucket
 * ("updates" — create it once, upload version.json + app-release.apk).
 * Override for any generic public URL via VITE_UPDATE_MANIFEST_URL.
 */
const _envManifestUrl = typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_UPDATE_MANIFEST_URL || '').trim() : '';
const _envSupabaseUrl = typeof import.meta !== 'undefined' ? (import.meta.env?.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '') : '';
export const MANIFEST_URL =
  _envManifestUrl ||
  (_envSupabaseUrl ? `${_envSupabaseUrl}/storage/v1/object/public/updates/version.json` : '');

/**
 * Numeric-aware version comparison: is `remote` strictly newer than
 * `installed`? Accepts "1.2.0", "v1.2.0", "1.2", "1.2.0-build4"
 * (any non-numeric suffix segment is clamped to 0).
 *
 * @returns {boolean} true → an update is available.
 */
export function isNewerVersion(remote, installed) {
  const norm = (v) =>
    String(v ?? '')
      .trim()
      .replace(/^v/i, '')
      .split('.')
      .slice(0, 4)
      .map((seg) => parseInt(seg, 10) || 0);
  const a = norm(remote);
  const b = norm(installed);
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const x = a[i] || 0;
    const y = b[i] || 0;
    if (x !== y) return x > y;
  }
  return false; // equal / unparseable → no update prompt
}

/**
 * Validate + normalise a raw manifest object.
 * Accepted shape (extra fields are preserved):
 *   { latestVersion: "1.2.0",
 *     apkUrl: "https://…/app-release.apk",
 *     releaseNotes: "Bug fixes",
 *     force: false }
 *
 * @returns {{ok: boolean, manifest?: object, error?: string}}
 */
export function normalizeManifest(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'manifest is not an object' };
  }
  const latestVersion = String(raw.latestVersion ?? raw.version ?? '').trim();
  const apkUrl = String(raw.apkUrl ?? raw.apk_url ?? '').trim();
  if (!latestVersion) return { ok: false, error: 'latestVersion missing' };
  if (!/^https?:\/\//i.test(apkUrl)) {
    return { ok: false, error: 'apkUrl missing or not an http(s) URL' };
  }
  return {
    ok: true,
    manifest: {
      ...raw,
      latestVersion,
      apkUrl,
      releaseNotes: String(raw.releaseNotes ?? raw.release_notes ?? '').trim(),
      force: raw.force === true || raw.force === 'true' || raw.force === 1,
    },
  };
}

/**
 * Fetch the version manifest.
 * Native Android → @capacitor-community/http (native, no CORS limits);
 * Web/PWA → fetch(). Never throws — failures resolve to
 * { ok: false, error } so the updater can silently skip.
 *
 * @returns {Promise<{ok: boolean, manifest?: object, error?: string}>}
 */
export async function fetchManifest() {
  const baseUrl =
    MANIFEST_URL ||
    (typeof globalThis !== 'undefined' && globalThis.__SUPABASE_TEST_MOCK__
      ? 'https://mock.supabase.local/storage/v1/object/public/updates/version.json'
      : '');
  if (!baseUrl) {
    return { ok: false, error: 'Update manifest URL not configured' };
  }
  const url = `${baseUrl}?t=${Date.now()}`; // cache-buster
  try {
    let text;
    const isNative =
      typeof window !== 'undefined' &&
      !!window.Capacitor?.isNativePlatform?.();
    if (isNative) {
      try {
        const { Http } = await import('@capacitor-community/http');
        const resp = await Http.get({
          url,
          responseType: 'text',
          readTimeout: 15000,
          connectTimeout: 15000,
        });
        text = typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data);
      } catch {
        // Plugin missing (stale APK without cap:sync) → fall through to fetch
      }
    }
    if (text === undefined) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const resp = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!resp.ok) return { ok: false, error: `HTTP ${resp.status}` };
        text = await resp.text();
      } finally {
        clearTimeout(timer);
      }
    }
    return normalizeManifest(JSON.parse(text));
  } catch (e) {
    return { ok: false, error: e?.message || String(e) };
  }
}

/**
 * Uint8Array → base64 without blowing the call stack (32 KB chunks).
 * Works in Node (Buffer) and the browser (btoa).
 */
export function bytesToBase64(bytes) {
  if (!bytes || !bytes.length) return '';
  if (typeof Buffer !== 'undefined' && Buffer.from) {
    return Buffer.from(bytes).toString('base64');
  }
  const CHUNK = 0x8000; // 32 768 — safe for String.fromCharCode spread
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

/**
 * Download the APK with live progress, resolving to a base64 payload
 * ready for @capacitor/filesystem writeFile.
 *
 * Streams via fetch's ReadableStream when available (progress events);
 * otherwise falls back to a whole-blob fetch (single progress event).
 *
 * @param {string} apkUrl
 * @param {(p: {received: number, total: number}) => void} onProgress
 * @returns {Promise<string>} base64-encoded APK
 */
export async function downloadApkAsBase64(apkUrl, onProgress) {
  const resp = await fetch(apkUrl, { cache: 'no-store' });
  if (!resp.ok) throw new Error(`Download failed (HTTP ${resp.status})`);
  const total = Number(resp.headers.get('content-length')) || 0;
  const reader = resp.body?.getReader?.();
  const chunks = [];
  let received = 0;

  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      onProgress?.({ received, total });
    }
  } else {
    // No streaming support — one-shot blob fetch
    const blob = await resp.blob();
    chunks.push(new Uint8Array(await blob.arrayBuffer()));
    received = blob.size;
    onProgress?.({ received, total: blob.size });
  }

  // Concatenate chunks into a single Uint8Array
  const all = new Uint8Array(received);
  let off = 0;
  for (const c of chunks) {
    all.set(c, off);
    off += c.length;
  }
  return bytesToBase64(all);
}

/** Safe filename for the cached APK, derived from the version. */
export function apkFileName(version) {
  const safe = String(version ?? 'latest')
    .replace(/[^0-9A-Za-z.-]/g, '')   // strip path-hostile characters
    .replace(/\.{2,}/g, '.')          // collapse '..' runs (path-traversal guard)
    .replace(/^\.+/, '');             // no leading dots (hidden files)
  return `app-update-${safe || 'latest'}.apk`;
}

/**
 * Download the APK into the Capacitor CACHE directory.
 *
 * Native Android → @capacitor-community/http downloadFile: a NATIVE
 * HttpURLConnection stream that writes straight to the app-private
 * cache dir — no CORS restrictions, no multi-MB base64 across the
 * WebView bridge, and per-KB 'progress' events for the progress bar.
 * (The CACHE directory is app-private, so no storage permission is
 * needed — the plugin's permission check only applies to public dirs.)
 *
 * Web / fallback → streamed fetch with progress → base64 →
 * @capacitor/filesystem writeFile (used by the unit tests and as a
 * safety net if the native plugin is missing).
 *
 * @returns {Promise<{path: string|null}>} absolute path when natively
 *   downloaded (informational — use Filesystem.getUri for the URI).
 */
export async function downloadApkToCache(apkUrl, fileName, onProgress) {
  const isNative =
    typeof window !== 'undefined' &&
    !!window.Capacitor?.isNativePlatform?.();

  if (isNative) {
    try {
      const { Http } = await import('@capacitor-community/http');
      const { Directory } = await import('@capacitor/filesystem');
      let listener = null;
      let last = { received: 0, total: 0 };
      try {
        // Register BEFORE starting the download so no event is missed.
        // The event is global — filter to OUR url.
        listener = await Http.addListener('progress', (e) => {
          if (e?.type === 'DOWNLOAD' && e?.url === apkUrl) {
            last = { received: e.bytes || 0, total: e.contentLength || 0 };
            onProgress?.(last);
          }
        });
      } catch { /* progress events unavailable — download still works */ }
      try {
        const result = await Http.downloadFile({
          url: apkUrl,
          filePath: fileName,
          fileDirectory: Directory.Cache, // 'CACHE' — app-private, no permission
          progress: true,
          connectTimeout: 30000,  // 30 s to connect
          readTimeout: 300000,    // 5 min between bytes (slow substation WiFi)
        });
        // Final bump in case the last per-chunk event lagged behind the
        // completed file (keeps the bar at 100% when content-length is known).
        if (result?.path && last.total && last.received < last.total) {
          onProgress?.({ received: last.total, total: last.total });
        }
        return { path: result?.path || null };
      } finally {
        listener?.remove?.()?.catch?.(() => {});
      }
    } catch (e) {
      // Plugin missing (stale APK without cap:sync) or native failure →
      // fall through to the fetch-based path below.
      console.warn('[updater] native download failed, trying fetch fallback:', e?.message || e);
    }
  }

  // Web / fallback path
  const base64 = await downloadApkAsBase64(apkUrl, onProgress);
  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  await Filesystem.writeFile({
    path: fileName,
    data: base64,
    directory: Directory.Cache,
  });
  return { path: null };
}

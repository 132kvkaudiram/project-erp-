/** Save an actual backup file on Android; WebView blob downloads do not save it. */
export async function saveBackupFile(data, options = {}) {
  const now = options.now || new Date();
  const filename = `substation-backup-${now.toISOString().replace(/[:.]/g, '-')}.json`;
  const contents = JSON.stringify(data, null, 2);
  const native = options.native ?? globalThis.Capacitor?.isNativePlatform?.() ?? false;
  if (native) {
    const { Filesystem, Directory, Encoding } = options.filesystemModule || await import('@capacitor/filesystem');
    const path = `KauriramBackups/${filename}`;
    const file = { path, directory: Directory.Documents, encoding: Encoding.UTF8 };
    // Public Documents survives app uninstall. Cache would be erased with the app.
    await Filesystem.writeFile({ ...file, data: contents, recursive: true });
    const saved = await Filesystem.readFile(file);
    if (saved.data !== contents) {
      throw new Error('बैकअप फ़ाइल की जाँच पूरी नहीं हुई। ऐप न हटाएँ; दोबारा बैकअप लें।');
    }
    return { method: 'documents', filename, path: `Documents/${path}`, verified: true };
  }
  const blob = new Blob([contents], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try { anchor.click(); } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  }
  // A browser download has started; the browser does not confirm disk persistence.
  return { method: 'download', filename, verified: false };
}

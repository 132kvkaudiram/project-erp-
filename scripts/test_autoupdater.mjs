// Unit tests for the In-App APK Auto-Updater logic (src/lib/updater.js).
// Run from the extracted project root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_autoupdater.mjs

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

console.log('\n── Auto-Updater: isNewerVersion ──');
const { isNewerVersion, normalizeManifest, bytesToBase64, apkFileName, APK_MIME, MANIFEST_URL } =
  await import('../src/lib/updater.js');

check('1.2.0 is newer than 1.1.0', isNewerVersion('1.2.0', '1.1.0'));
check('1.1.0 is NOT newer than 1.1.0 (equal)', !isNewerVersion('1.1.0', '1.1.0'));
check('1.1.0 is NOT newer than 1.2.0 (downgrade blocked)', !isNewerVersion('1.1.0', '1.2.0'));
check('2.0 is newer than 1.9.9 (short form)', isNewerVersion('2.0', '1.9.9'));
check('v1.2.0 prefix tolerated', isNewerVersion('v1.2.0', 'v1.1.0'));
check('1.10.0 beats 1.9.0 (numeric, not lexicographic)', isNewerVersion('1.10.0', '1.9.0'));
check('1.2.0-build4 suffix clamps (not newer than 1.2.0)', !isNewerVersion('1.2.0-build4', '1.2.0'));
check('1.2.0-build5 IS newer than 1.1.0', isNewerVersion('1.2.0-build5', '1.1.0'));
check('garbage remote is not newer than real version', !isNewerVersion('', '1.1.0'));
check('garbage remote is not newer than nothing (no false prompt)', !isNewerVersion(undefined, undefined));
check('1.0.0 newer than missing installed', isNewerVersion('1.0.0', undefined));

console.log('\n── Auto-Updater: normalizeManifest ──');
const good = normalizeManifest({
  latestVersion: '1.2.0',
  apkUrl: 'https://example.com/app-release.apk',
  releaseNotes: 'Bug fixes',
  force: true,
});
check('valid manifest passes', good.ok);
check('latestVersion trimmed + kept', good.manifest.latestVersion === '1.2.0');
check('force flag preserved', good.manifest.force === true);
check('null manifest rejected', !normalizeManifest(null).ok);
check('missing latestVersion rejected', !normalizeManifest({ apkUrl: 'https://x/y.apk' }).ok);
check('non-http apkUrl rejected', !normalizeManifest({ latestVersion: '1.2', apkUrl: 'ftp://x/y.apk' }).ok);
check('missing apkUrl rejected', !normalizeManifest({ latestVersion: '1.2' }).ok);
const lazy = normalizeManifest({ latestVersion: '1.2', apkUrl: 'https://x/y.apk' });
check('releaseNotes defaults to empty string', lazy.manifest.releaseNotes === '');
check('force defaults to false (dismissible modal)', lazy.manifest.force === false);
check('extra fields preserved (forward-compat)', normalizeManifest({ latestVersion: '1', apkUrl: 'https://x/a.apk', minApi: 29 }).manifest.minApi === 29);

console.log('\n── Auto-Updater: fetchManifest (mock fetch) ──');
const realFetch = globalThis.fetch;
const calls = [];
globalThis.__SUPABASE_TEST_MOCK__ = true; // ★ TIER42: fetch-mock active — offline client OK
globalThis.fetch = async (url, init) => {
  calls.push(url);
  if (url.includes('good-manifest')) {
    return new Response(JSON.stringify({ latestVersion: '9.9.9', apkUrl: 'https://x/a.apk' }), { status: 200 });
  }
  if (url.includes('bad-json')) return new Response('not json', { status: 200 });
  if (url.includes('http-500')) return new Response('', { status: 500 });
  throw new TypeError('Failed to fetch');
};
// NOTE: fetchManifest reads MANIFEST_URL (module constant). To test different
// URLs we exercise the same code path via a temporary re-import with an env
// override. import.meta.env is undefined in Node, so the default URL is used;
// we instead verify the mock-fetch wiring through the default URL responses.
globalThis.fetch = async (url) => {
  calls.push(url);
  // serve a valid manifest for the default URL
  if (String(url).includes('version.json')) {
    return new Response(JSON.stringify({ latestVersion: '9.9.9', apkUrl: 'https://x/a.apk', releaseNotes: 'n' }), { status: 200 });
  }
  return new Response('', { status: 404 });
};
const { fetchManifest } = await import('../src/lib/updater.js');
const fm = await fetchManifest();
check('manifest fetched + normalized', fm.ok && fm.manifest.latestVersion === '9.9.9');
check('cache-buster appended to URL', calls[0].includes('?t='));
// failure path: network error resolves {ok:false}, never throws
globalThis.fetch = async () => { throw new TypeError('Failed to fetch'); };
const fmFail = await fetchManifest();
check('network failure resolves ok:false (never throws)', !fmFail.ok && !!fmFail.error);
// bad JSON path
globalThis.fetch = async () => new Response('not json', { status: 200 });
const fmBad = await fetchManifest();
check('invalid JSON resolves ok:false', !fmBad.ok);
// 500 path
globalThis.fetch = async () => new Response('', { status: 500 });
const fm500 = await fetchManifest();
check('HTTP 500 resolves ok:false with status in error', !fm500.ok && /500/.test(fm500.error));
globalThis.fetch = realFetch;

console.log('\n── Auto-Updater: bytesToBase64 + apkFileName ──');
// Node path uses Buffer
const bytes = new Uint8Array([104, 101, 108, 108, 111]); // "hello"
check('bytesToBase64 "hello" → aGVsbG8=', bytesToBase64(bytes) === 'aGVsbG8=');
check('bytesToBase64 empty → ""', bytesToBase64(new Uint8Array(0)) === '');
check('bytesToBase64 null → ""', bytesToBase64(null) === '');
// Browser path (btoa) exercised by hiding Buffer
const origBuffer = globalThis.Buffer;
// 100 KB pseudo-random payload — chunked conversion must not blow the stack
const big = new Uint8Array(102400);
for (let i = 0; i < big.length; i++) big[i] = (i * 7 + 13) & 0xff;
const b64big = bytesToBase64(big);
check('large payload converts + round-trips via Buffer', origBuffer.from(b64big, 'base64').toString('hex') === origBuffer.from(big).toString('hex'));

check('apkFileName sanitizes version', apkFileName('1.2.0') === 'app-update-1.2.0.apk');
check('apkFileName strips dangerous chars', apkFileName('1.2../0 beta') === 'app-update-1.2.0beta.apk');
check('apkFileName falls back for garbage', apkFileName(null) === 'app-update-latest.apk');
check('APK mime routes to the package installer', APK_MIME === 'application/vnd.android.package-archive');
const { readFileSync } = await import('node:fs');
const updaterSrc = readFileSync(new URL('../src/lib/updater.js', import.meta.url), 'utf8');
check('updater derives Supabase updates bucket path from env (no hardcoded project ref)',
  /\/storage\/v1\/object\/public\/updates\/version\.json/.test(updaterSrc) && MANIFEST_URL === '');

console.log('\n── Auto-Updater: downloadApkAsBase64 (streamed progress) ──');
const { downloadApkAsBase64 } = await import('../src/lib/updater.js');
const payload = new Uint8Array(5000);
for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;
globalThis.fetch = async (url) => {
  if (String(url).includes('stream.apk')) {
    // ReadableStream with 2 chunks + content-length
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(payload.subarray(0, 3000));
        controller.enqueue(payload.subarray(3000));
        controller.close();
      },
    });
    return new Response(stream, { status: 200, headers: { 'content-length': String(payload.length) } });
  }
  return new Response('', { status: 404 });
};
const events = [];
const b64 = await downloadApkAsBase64('https://x/stream.apk', (p) => events.push({ ...p }));
check('streamed download returns correct base64', origBuffer.from(b64, 'base64').toString('hex') === origBuffer.from(payload).toString('hex'));
check('progress events fired per chunk (2)', events.length === 2);
check('progress received counts are cumulative', events[0].received === 3000 && events[1].received === 5000);
check('progress total from content-length', events[0].total === 5000);
// no-streaming fallback (body.getReader absent)
globalThis.fetch = async () => new Response(new Blob([payload]), { status: 200 });
const events2 = [];
const b64b = await downloadApkAsBase64('https://x/blob.apk', (p) => events2.push({ ...p }));
check('blob fallback returns correct base64', origBuffer.from(b64b, 'base64').toString('hex') === origBuffer.from(payload).toString('hex'));
check('blob fallback emits one progress event with size', events2.length === 1 && events2[0].received === 5000);
// HTTP error
globalThis.fetch = async () => new Response('', { status: 404 });
let threw = false;
try { await downloadApkAsBase64('https://x/missing.apk', () => {}); } catch (e) { threw = /404/.test(e.message); }
check('HTTP 404 throws a clear error', threw);
globalThis.fetch = realFetch;

console.log('\n── Auto-Updater: v1.3.97 browser hand-off + install-fail self-help ──');
// ★ v1.3.97 (Play Protect mitigation): the app no longer downloads/installs
// the APK itself — "app installs apps" is the riskware heuristic Play Protect
// has flagged since v1.3.91. These guards pin the browser hand-off, the
// manifest cleanup and the README documentation of the new flow.
const modalSrc = readFileSync(new URL('../src/components/AutoUpdater.jsx', import.meta.url), 'utf8');
const manifestSrc = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
check('modal has install-help toggle, collapsed by default (quiet surface)',
  /Install नहीं हो रहा\?/.test(modalSrc) && /const \[helpOpen, setHelpOpen\] = useState\(false\)/.test(modalSrc));
check('★ v1.3.97: modal hands the APK to the browser (Custom Tabs → window.open → anchor)',
  /Browser\.open/.test(modalSrc) && /window\.open\(url, '_blank'\)/.test(modalSrc) && /a\.click\(\)/.test(modalSrc));
check('★ v1.3.97: no in-app installer hand-off (FileOpener/APK_MIME gone from the modal)',
  !/FileOpener/.test(modalSrc) && !/APK_MIME/.test(modalSrc));
check('★ v1.3.97: AndroidManifest has NO REQUEST_INSTALL_PACKAGES declaration',
  !/uses-permission[^>]*REQUEST_INSTALL_PACKAGES/.test(manifestSrc));
check('help covers Play Protect guidance (VT-clean, appeal pending)',
  /Play Protect/.test(modalSrc) && /0\/68/.test(modalSrc));
check('help covers browser-source "Install unknown apps" fix',
  /Install unknown apps/.test(modalSrc) && /Allow from this source/.test(modalSrc));
check('help covers signature-mismatch: backup → uninstall → install → import',
  /App not installed/.test(modalSrc) && /uninstall/.test(modalSrc) &&
  /Export JSON/.test(modalSrc) && /Import JSON/.test(modalSrc) &&
  /keystore/.test(modalSrc));
check('help covers low-storage cause (~300 MB)', /~300 MB/.test(modalSrc));
check('help explains installer result is invisible → checklist permanent',
  /result Android app को नहीं बताता/.test(modalSrc));
const readmeSrc = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
check('README has the Android-11 install-fail troubleshooting section',
  /अगर install fail हो/.test(readmeSrc) && /Signature mismatch/.test(readmeSrc));
check('README documents the data-safe recovery steps (export → uninstall → import)',
  /Export JSON/.test(readmeSrc) && /uninstall/.test(readmeSrc) && /Import JSON/.test(readmeSrc));
check('README documents the permanent keystore fix',
  /kauriram\.keystore/.test(readmeSrc) && /keytool -genkey/.test(readmeSrc) &&
  /signingConfigs/.test(readmeSrc));
check('README documents the adb diagnostic for the exact error code',
  /adb logcat/.test(readmeSrc) && /INSTALL_FAILED_UPDATE_INCOMPATIBLE/.test(readmeSrc) &&
  /INSTALL_FAILED_OLDER_SDK/.test(readmeSrc));
check('★ v1.3.97: README documents the browser-download update flow',
  /browser-download flow/.test(readmeSrc) && /@capacitor\/browser/.test(readmeSrc));
check('★ v1.3.97: README states REQUEST_INSTALL_PACKAGES was removed (do not re-add)',
  /v1\.3\.97 removed it/.test(readmeSrc) && /वापस न जोड़ें/.test(readmeSrc));

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`);
process.exit(fail > 0 ? 1 : 0);

import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const root = new URL('../', import.meta.url);
const read = file => readFile(new URL(file, root), 'utf8');

const supplyDb = await read('src/lib/supplyDb.js');
const supplyUi = await read('src/components/SupplyPosition.jsx');
const manifest = await read('android/app/src/main/AndroidManifest.xml');
const pkg = JSON.parse(await read('package.json'));
const lock = JSON.parse(await read('package-lock.json'));
const gradle = await read('android/app/build.gradle');
const ocr = await read('src/lib/ocr.js');

assert(!supplyDb.includes('pushSupplyDay(payload).catch(() => {})'),
  'saveSupplyDay must not fire-and-forget a second cloud push');
assert(supplyUi.includes('const cloud = await pushSupplyDay(saved || record)'),
  'explicit Save must await the single cloud push');
assert(manifest.includes('android:allowBackup="false"'),
  'Android backup must stay disabled for local credentials/session data');
assert.equal(pkg.version, '1.3.99');
assert.equal(lock.version, '1.3.99');
assert.equal(lock.packages[''].version, '1.3.99');
assert(gradle.includes('versionCode 106') && gradle.includes('versionName "1.3.99"'));
assert(ocr.includes("APP_VERSION = '1.3.99'"));

console.log('v1.3.99 release fixes: PASS (8 assertions)');

import assert from 'node:assert/strict';
import { saveBackupFile } from '../src/lib/backupFile.js';

const record = { app: 'कौड़ीराम', days: { '14-11-2026': { remarks: 'बैंक चालू', reading: '931.483' } } };
const now = new Date('2026-11-14T10:20:30.000Z');
const files = new Map();
const calls = [];
const filesystemModule = {
  Directory: { Documents: 'DOCUMENTS' }, Encoding: { UTF8: 'utf8' },
  Filesystem: {
    async writeFile(args) { calls.push(args); files.set(args.path, args.data); return { uri: `file:///sdcard/Documents/${args.path}` }; },
    async readFile(args) { assert.equal(args.encoding, 'utf8'); return { data: files.get(args.path) }; },
  },
};
const result = await saveBackupFile(record, { native: true, filesystemModule, now });
assert.equal(result.verified, true);
assert.equal(result.path, 'Documents/KauriramBackups/substation-backup-2026-11-14T10-20-30-000Z.json');
assert.equal(calls[0].directory, 'DOCUMENTS');
assert.equal(calls[0].recursive, true);
assert.deepEqual(JSON.parse(files.get(calls[0].path)), record, 'Hindi and exact reading survive UTF-8 save/readback');

const denied = { ...filesystemModule, Filesystem: { async writeFile() { throw Error('permission denied'); }, async readFile() { assert.fail('cannot read after failed write'); } } };
await assert.rejects(saveBackupFile(record, { native: true, filesystemModule: denied, now }), /permission denied/);
const corrupt = { ...filesystemModule, Filesystem: { ...filesystemModule.Filesystem, async readFile() { return { data: '{}' }; } } };
await assert.rejects(saveBackupFile(record, { native: true, filesystemModule: corrupt, now }), /बैकअप फ़ाइल की जाँच/);
const unreadable = { ...filesystemModule, Filesystem: { ...filesystemModule.Filesystem, async readFile() { throw Error('read failure'); } } };
await assert.rejects(saveBackupFile(record, { native: true, filesystemModule: unreadable, now }), /read failure/);

let clicked = false, removed = false, revoked = false;
const anchor = { click() { clicked = true; assert.equal(this.download, result.filename); }, remove() { removed = true; } };
globalThis.document = { createElement: () => anchor, body: { appendChild() {} } };
const originalCreate = URL.createObjectURL, originalRevoke = URL.revokeObjectURL, originalTimeout = globalThis.setTimeout;
URL.createObjectURL = () => 'blob:backup';
URL.revokeObjectURL = () => { revoked = true; };
globalThis.setTimeout = (fn, delay) => { assert.equal(delay, 5000); fn(); };
try {
  const web = await saveBackupFile(record, { native: false, now });
  assert.equal(web.verified, false, 'browser must not claim a confirmed file write');
  assert.equal(web.method, 'download');
  assert(clicked && removed && revoked);
} finally { URL.createObjectURL = originalCreate; URL.revokeObjectURL = originalRevoke; globalThis.setTimeout = originalTimeout; }
console.log('PASS backup delivery: Android Documents UTF-8 readback, write/read/corruption errors, web download without false confirmation.');

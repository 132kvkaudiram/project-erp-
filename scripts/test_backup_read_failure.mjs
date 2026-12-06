// Run with localforage-mock-loader.mjs and extensionless-loader.mjs.
import assert from 'node:assert/strict';
import { exportBackup } from '../src/lib/db.js';

const stores = globalThis.__lfStoreMap;
const supply = stores.get('supply');
assert(supply);
supply.set('14-11-2026', { date: '14-11-2026', remark: 'Cap/Bank ON' });
const complete = await exportBackup();
assert.equal(complete.version, 3);
assert.equal(complete.supplyDays['14-11-2026'].remark, 'Cap/Bank ON');
const originalGet = supply.get;
supply.get = () => { throw new Error('Supply storage unavailable'); };
try {
  await assert.rejects(exportBackup(), /Supply storage unavailable/, 'a failed store read cannot become a successful empty backup');
} finally { supply.get = originalGet; }
console.log('PASS record backup: saved supply included; failed section aborts export instead of silently losing data.');

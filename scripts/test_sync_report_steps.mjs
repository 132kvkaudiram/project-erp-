import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCloudSyncMonitor, runCloudSteps } from '../src/lib/cloudSyncStatus.js';

// Run with scripts/localforage-mock-loader.mjs and
// scripts/extensionless-loader.mjs. No requests leave this process.
globalThis.__SUPABASE_TEST_MOCK__ = true;
let failStation = true;
const requests = [];
globalThis.fetch = async (input, init) => {
  const path = new URL(input).pathname;
  requests.push([path, init?.method]);
  assert.equal(path, '/rest/v1/energy_meta');
  if (failStation) return Response.json({ code: '42501', message: 'Station settings permission denied' }, { status: 403 });
  if (init?.method === 'POST') return Response.json([JSON.parse(init.body)], { status: 201 });
  return Response.json([]);
};
const { autoPushPending, pushAll, pushStationSettings } = await import('../src/lib/sync.js');

const push = await pushAll();
assert.equal(push.ok, false);
assert.deepEqual(push.steps.map(({ operation, ok }) => ({ operation, ok })), [
  { operation: 'Push Daily Energy', ok: true },
  { operation: 'Push station settings', ok: false },
]);
assert.deepEqual(push.failures.map(({ operation, status, code, message }) => ({ operation, status, code, message })), [
  { operation: 'Push station settings', status: 403, code: '42501', message: 'Station settings permission denied' },
]);
let status;
const monitor = createCloudSyncMonitor({
  check: async () => ({ ok: true }),
  sync: async (report) => {
    const outcome = await autoPushPending();
    report('Push Daily Energy', outcome);
    return outcome;
  },
  onState: (value) => { status = value; },
});
monitor.report('Push station settings', push.steps[1]);
await monitor.start();
assert.equal(status.level, 'warn', 'Daily sync success cannot clear a separate Station Settings failure');
assert.equal(status.failures[0].operation, 'Push station settings');
failStation = false;
const retry = await pushStationSettings();
assert.equal(retry.ok, true);
monitor.report('Push station settings', retry);
assert.equal(status.level, 'ok');
monitor.dispose();
assert.equal(requests.filter(([, method]) => method === 'POST').length, 1);

const daily = readFileSync(new URL('../src/components/DailyEntry.jsx', import.meta.url), 'utf8');
const load = daily.slice(daily.indexOf('const handleCloudLoad'), daily.indexOf('// ── OCR Photo-to-Fill'));
assert.match(load, /runCloudSteps\(\[\s*\['Pull Daily Energy', pullAll\],\s*\['Pull Tripping', pullTrippingRecords\],\s*\['Pull Supply Position', pullSupplyDays\],\s*\], onCloudStep\)/);
assert.match(load, /kind: result\.ok \? 'success' : 'error'/);
assert.doesNotMatch(load, /\.catch\(\(\) => null\)/);
const reported = [];
const pull = await runCloudSteps([
  ['Pull Daily Energy', async () => ({ ok: true, count: 1 })],
  ['Pull Tripping', async () => ({ ok: false, status: 403, code: '42501', message: 'Tripping permission denied' })],
  ['Pull Supply Position', async () => ({ ok: true, count: 2 })],
], (operation, result) => reported.push({ operation, ...result }));
assert.equal(pull.ok, false);
assert.equal(pull.count, 3);
assert.match(pull.message, /Pull Tripping: Tripping permission denied/);
assert.equal(reported[1].status, 403);
console.log('PASS: Station settings 403 is kept separate with its code, a manual retry clears it, and a partial daily pull shows its failed store.');

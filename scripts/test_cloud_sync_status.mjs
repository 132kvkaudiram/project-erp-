import assert from 'node:assert/strict';
import { cloudFailure, cloudRequest, createCloudSyncMonitor } from '../src/lib/cloudSyncStatus.js';

let clock = 100000;
const timers = new Map();
const states = [];
const queue = [];
let calls = 0;
let syncCalls = 0;
let conflict = true;
let nextId = 0;
const networkError = cloudFailure('Cloud connection', { status: 0, message: 'Failed to fetch' });
const duplicateConflict = { ok: false, conflict: true, message: '12-10-2026: दो फोन के बदलाव अलग हैं।' };
const monitor = createCloudSyncMonitor({
  now: () => clock,
  schedule: (fn, delay) => {
    const id = ++nextId;
    timers.set(id, { fn, at: clock + delay });
    return id;
  },
  cancel: (id) => timers.delete(id),
  onState: (state) => states.push(state),
  check: () => {
    calls++;
    return queue.shift() || Promise.resolve({ ok: true });
  },
  sync: async (report) => {
    syncCalls++;
    const result = conflict ? duplicateConflict : { ok: true };
    report('Pull Daily Energy', result);
    report('Push Daily Energy', result);
    return { ...result, steps: [], failures: conflict ? [result] : [] };
  },
});

async function runTimer() {
  assert.equal(timers.size, 1);
  const [id, item] = [...timers.entries()][0];
  timers.delete(id);
  clock = item.at;
  item.fn();
  await new Promise((resolve) => setImmediate(resolve));
}

let finishCheck;
queue.push(new Promise((resolve) => { finishCheck = resolve; }));
const first = monitor.start();
assert.equal(first, monitor.start(), 'Concurrent events share the same request');
assert.equal(states.at(-1).level, 'checking');
finishCheck({ ok: true });
await first;
assert.equal(calls, 1);
assert.equal(syncCalls, 1);
assert.equal(states.at(-1).level, 'warn');
assert.equal(states.at(-1).failures.length, 1);
assert.deepEqual(states.at(-1).failures[0].operations, ['Pull Daily Energy', 'Push Daily Energy']);
assert.equal(states.at(-1).failures[0].conflict, true);

queue.push({ ...networkError, ok: false }, { ...networkError, ok: false },
  { ...networkError, ok: false }, { ...networkError, ok: false });
await monitor.start();
assert.equal(states.at(-1).level, 'checking');
assert.equal(states.at(-1).nextRetryAt, clock + 3000);
assert.equal(states.at(-1).failures.length, 2, 'Record conflict remains visible through connection failure');
await runTimer();
assert.equal(states.at(-1).nextRetryAt, clock + 10000);
await runTimer();
assert.equal(states.at(-1).nextRetryAt, clock + 25000);
await runTimer();
assert.equal(states.at(-1).nextRetryAt, null);
assert.equal(states.at(-1).level, 'offline');
assert.equal(timers.size, 0);

conflict = false;
await monitor.start();
assert.equal(states.at(-1).level, 'ok');
assert.deepEqual(states.at(-1).failures, []);
assert(states.some((state) => state.level === 'syncing'));
monitor.dispose();

const invalid = cloudFailure('Pull Tripping', { status: 403, code: '42501', message: 'permission denied; password=hidden' });
assert.equal(invalid.connection, false);
assert.equal(invalid.status, 403);
assert.equal(invalid.code, '42501');
assert.equal(invalid.message, 'permission denied; [redacted]');

let aborted = false;
await assert.rejects(cloudRequest({
  abortSignal(signal) {
    signal.addEventListener('abort', () => { aborted = true; });
    return new Promise(() => {});
  },
}, 1), { code: 'CLOUD_TIMEOUT' });
assert(aborted);
await assert.rejects(cloudRequest(Promise.resolve({
  status: 403,
  error: { code: '42501', message: 'permission denied' },
})), { status: 403, code: '42501', message: 'permission denied' });
console.log('PASS: one sync flight, no premature green, conflict dedupe and preservation, retry delays, recovery, timeout, status and redaction.');

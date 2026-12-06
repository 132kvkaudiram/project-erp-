// Reproduce + verify the fix for "daily tripping isn't getting saved" —
// full pipeline test. Runs the REAL src/lib/supplyDb.js + tripping.js +
// sync.js against the loader-injected localforage mock (see
// scripts/localforage-mock-loader.mjs) + a controllable cloud (fetch mock).
//
//   node --experimental-loader ./scripts/localforage-mock-loader.mjs \
//        --experimental-loader ./scripts/extensionless-loader.mjs \
//        scripts/test_tripping_pipeline.mjs
import assert from 'node:assert';

let pass = 0, fail = 0;
function check(name, cond) {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name); }
}

/* ── localforage mock (injected via loader) ──────────────── */
const instanceStores = (globalThis.__lfStoreMap ||= new Map());
const storeMap = (name) => instanceStores.get(name);

/* ── Cloud mock: a PostgREST-ish fetch interceptor ───────── */
// supabase-js v2 uses global fetch. We intercept and serve our own
// tables so we can simulate multi-device push/pull with full control.
const CLOUD = {
  supply_days: new Map(),   // key: log_date → row
  tripping_records: new Map(), // key: month_key → row
  energy_days: new Map(),
  energy_meta: new Map(),
  offline: false,           // when true, every fetch rejects (network fail)
  clock: () => Date.now(),  // overridable clock for updated_at
};
const enc = (v) => JSON.stringify(v);

async function mockFetch(url, init = {}) {
  if (CLOUD.offline) throw new TypeError('Failed to fetch');
  const u = String(url);
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;

  // Which table? supabase REST: /rest/v1/<table>
  const table = u.match(/\/rest\/v1\/([a-z_]+)/)?.[1];
  if (!table) throw new TypeError('unexpected url ' + u);

  const params=new URL(u).searchParams;
  const matches=row=>['log_date','month_key','updated_at'].every(k=>!params.has(k)||String(row[k])===params.get(k).replace(/^eq\./,''));
  const t=CLOUD[table];
  if(method==='POST'){
    const rows=Array.isArray(body)?body:[body];
    for(const row of rows){const key=row.log_date||row.month_key||'single';if(t.has(key))return new Response(enc({code:'23505',message:'Duplicate key'}),{status:409});t.set(key,structuredClone(row));}
    return new Response(enc(rows),{status:201,headers:{'content-type':'application/json'}});
  }
  if(method==='PATCH'){
    const updated=[];
    for(const [key,row] of t){if(matches(row)){const next={...row,...body};t.set(key,structuredClone(next));updated.push(next);}}
    return new Response(enc(updated),{status:200,headers:{'content-type':'application/json'}});
  }
  if(method==='GET')return new Response(enc([...t.values()].filter(matches)),{status:200,headers:{'content-type':'application/json'}});
  return new Response(null, { status: 400 });
}
globalThis.fetch = mockFetch;
// ★ TIER42: PostgREST fetch-mock लगा है — supabase.js का test-guard
// इसे offline cloud-mock client की इजाज़त दे (production vault अलग रहे)।
globalThis.__SUPABASE_TEST_MOCK__ = true;

/* ──1. Basic save → aggregation ──────────────────────────── */
console.log('\n── Scenario 1: save a supply day with tripping counts ──');
const supplyDb = await import('../src/lib/supplyDb.js');
const tripping = await import('../src/lib/tripping.js');

const DAY = '01-09-2026';
const rec = supplyDb.emptySupplyRecord(DAY);
rec.feeders.gajpur.oc = '2';
rec.feeders.gajpur.ef = '1';
rec.feeders.gajpur.ocMin = '30';
rec.feeders.unwal.ocef = '3';
await supplyDb.saveSupplyDay(rec);

const t1 = await tripping.getTrippingRecord('09-2026');
check('tripping record created for 09-2026', !!t1);
check('gajpur oc aggregated = 2', Number(t1.tripping.gajpur.oc) === 2);
check('gajpur ef aggregated = 1', Number(t1.tripping.gajpur.ef) === 1);
check('unwal ocef aggregated = 3', Number(t1.tripping.unwal.ocef) === 3);
check('goyal_edibles present & 0', Number(t1.tripping.goyal_edibles.oc) === 0);

/* ──2. Second day accumulates ────────────────────────────── */
console.log('\n── Scenario 2: second day accumulates ──');
const rec2 = supplyDb.emptySupplyRecord('02-09-2026');
rec2.feeders.gajpur.oc = '1';
await supplyDb.saveSupplyDay(rec2);
const t2 = await tripping.getTrippingRecord('09-2026');
check('gajpur oc accumulated across 2 days = 3', Number(t2.tripping.gajpur.oc) === 3);

/* ──3. Reload from storage (app restart simulation) ──────── */
console.log('\n── Scenario 3: persistence across "restart" ──');
const reloaded = await supplyDb.getSupplyDay(DAY);
check('supply day re-read has gajpur oc=2', reloaded && String(reloaded.feeders.gajpur.oc) === '2');
const t3 = await tripping.getTrippingRecord('09-2026');
check('tripping record persists gajpur oc=3', Number(t3.tripping.gajpur.oc) === 3);

/* ──4. Offline save → cloud stays stale → pull must not clobber ── */
console.log('\n── Scenario 4: offline save, then online pull (no data loss) ──');
CLOUD.offline = true;
const rec3 = supplyDb.emptySupplyRecord('03-09-2026');
rec3.feeders.bansgaon_tehsil.oc = '4';
await supplyDb.saveSupplyDay(rec3);   // push fails silently
CLOUD.offline = false;
const pulled = await tripping.pullTrippingRecords();
const t4 = await tripping.getTrippingRecord('09-2026');
check('offline-entered tripping survives (bansgaon_tehsil oc=4)', Number(t4.tripping.bansgaon_tehsil.oc) === 4);
check('gajpur oc still 3 after pulls', Number(t4.tripping.gajpur.oc) === 3);
const sup3 = await supplyDb.getSupplyDay('03-09-2026');
check('offline supply day survives locally', sup3 && String(sup3.feeders.bansgaon_tehsil.oc) === '4');

/* ──5. NEW DEVICE (empty local): pull everything ─────────── */
console.log('\n── Scenario 5: new device restore (the reinstall case) ──');
// push the offline-entered data up first (simulating autoSync's pushAll*)
await supplyDb.pushAllSupply();
await tripping.pushAllTripping();
const cloudSupply = CLOUD.supply_days.get('03-09-2026');
check('cloud now has 03-09 supply after pushAllSupply', !!cloudSupply && String(cloudSupply.payload.feeders.bansgaon_tehsil.oc) === '4');
const cloudTrip = CLOUD.tripping_records.get('09-2026');
check('cloud now has 09-2026 tripping after pushAllTripping', !!cloudTrip && Number(cloudTrip.tripping.bansgaon_tehsil.oc) === 4);

// simulate a fresh device: wipe local stores
for (const m of instanceStores.values()) m.clear();
const t5before = await tripping.getTrippingRecord('09-2026');
check('local wiped', t5before === null);
await tripping.pullTrippingRecords();
await supplyDb.pullSupplyDays();
const t5 = await tripping.getTrippingRecord('09-2026');
check('fresh device recovers tripping (bansgaon_tehsil oc=4)', t5 && Number(t5.tripping.bansgaon_tehsil.oc) === 4);
check('fresh device recovers gajpur oc=3', Number(t5.tripping.gajpur.oc) === 3);

/* ──6. THE STARTUP PUSH GAP — now closed by autoPushSupplyTripping ── */
console.log('\n── Scenario 6: offline save + restart-while-online (push gap FIXED) ──');
// New offline entry on the (now-restored) device:
CLOUD.offline = true;
const rec6 = supplyDb.emptySupplyRecord('04-09-2026');
rec6.feeders.unwal.oc = '7';
await supplyDb.saveSupplyDay(rec6);
CLOUD.offline = false;
const cloudSup4before = CLOUD.supply_days.get('04-09-2026');
check('cloud supply does NOT have 04-09 while offline (push failed)', !cloudSup4before);
const t6 = await tripping.getTrippingRecord('09-2026');
check('local still has unwal oc=7 (no local loss)', Number(t6.tripping.unwal.oc) === 7);

// NEW BEHAVIOUR (01-Sep-2026 fix): App.jsx startup now calls
// autoPushSupplyTripping() — mirror supply + tripping on every launch:
const sync = await import('../src/lib/sync.js');
const mirror = await sync.autoPushSupplyTripping();
check('autoPushSupplyTripping resolves ok', !!mirror.ok);
const cloudSup4 = CLOUD.supply_days.get('04-09-2026');
check('FIXED: cloud supply now has 04-09 after startup mirror push', !!cloudSup4 && String(cloudSup4.payload.feeders.unwal.oc) === '7');
const cloudTrip6 = CLOUD.tripping_records.get('09-2026');
check('FIXED: cloud tripping now carries unwal oc=7', !!cloudTrip6 && Number(cloudTrip6.tripping.unwal.oc) === 7);

/* ──7. Date-switch race — FIXED component semantics ───────── */
console.log('\n── Scenario 7: date switch flushes the pending save (FIXED) ──');
// Simulate the FIXED component logic: on date change (and unmount) the
// pending debounced save is FLUSHED for the record being edited BEFORE
// loadDay swaps the record, and the timer itself carries a date guard.
const state = { record: null, date: '05-09-2026' };
let timer = null;
const recordRef = { get current() { return state.record; } };
const recordDateRef = { get current() { return state.record?.date || null; } };

const flushPendingAutoSave = () => {
  if (!timer) return;
  clearTimeout(timer);
  timer = null;
  const rec = recordRef.current;
  if (rec) supplyDb.saveSupplyDay(rec).catch(() => {});
};

const scheduleAutoSave = () => {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = null;
    const rec = recordRef.current;
    if (!rec || rec.date !== recordDateRef.current) return; // date guard
    await supplyDb.saveSupplyDay(rec);
  }, 50);
};

// Day 05 edit:
state.record = supplyDb.emptySupplyRecord('05-09-2026');
state.record.feeders.gajpur.oc = '5';
scheduleAutoSave();
// 20ms later the user switches date → FIXED flow: flush FIRST, then swap:
setTimeout(() => {
  flushPendingAutoSave();                        // ← the fix: flush on date change
  state.date = '06-09-2026';
  state.record = supplyDb.emptySupplyRecord('06-09-2026'); // loadDay resolved
}, 20);
await new Promise((r) => setTimeout(r, 120));
const saved5 = await supplyDb.getSupplyDay('05-09-2026');
check('FIXED: 05-09 gajpur oc=5 saved by the flush', saved5 && String(saved5.feeders.gajpur.oc) === '5');
const t7 = await tripping.getTrippingRecord('09-2026');
check('FIXED: monthly aggregation includes the flushed trip (gajpur oc 3+5=8)',
  Number(t7.tripping.gajpur.oc) === 8);

/* ──8. Timestamp alignment — no spurious re-pull/re-aggregate ── */
console.log('\n── Scenario 8: savedAt-aligned pushes (no re-pull loop) ──');
// Give the scenario-7 flush chain (fire-and-forget save + aggregation +
// aligned push) a beat to finish, then snapshot both sides:
await new Promise((r) => setTimeout(r, 60));
const savedBefore = (await tripping.getTrippingRecord('09-2026')).savedAt;
const cloudBefore = CLOUD.tripping_records.get('09-2026').updated_at;
check('cloud updated_at is aligned with local savedAt (post-fix pushes)',
  Date.parse(cloudBefore) === Date.parse(savedBefore));
// With updated_at == savedAt, the next pull must skip everything:
const tripPull2 = await tripping.pullTrippingRecords();
const supplyPull2 = await supplyDb.pullSupplyDays();
check('tripping pull finds nothing newer (count 0)', tripPull2.count === 0);
check('supply pull finds nothing newer (count 0)', supplyPull2.count === 0);
// …which also means NO re-aggregation happened (savedAt unchanged):
const t8 = await tripping.getTrippingRecord('09-2026');
check('tripping savedAt not bumped by a spurious re-aggregation',
  Date.parse(t8.savedAt) === Date.parse(savedBefore));
// And multi-device freshness still works: a genuinely newer cloud row wins.
const newerCloud = JSON.parse(JSON.stringify(CLOUD.tripping_records.get('09-2026')));
newerCloud.tripping.gajpur.oc = 99;
newerCloud.updated_at = new Date(Date.now() + 60000).toISOString();
CLOUD.tripping_records.set('09-2026', newerCloud);
const tripPull3 = await tripping.pullTrippingRecords();
const t9 = await tripping.getTrippingRecord('09-2026');
check('genuinely newer cloud tripping row still wins (multi-device)', tripPull3.count === 1 && Number(t9.tripping.gajpur.oc) === 99);

console.log(`\n═══ RESULT: ${pass} passed, ${fail} failed ═══`);
process.exit(fail > 0 ? 1 : 0);

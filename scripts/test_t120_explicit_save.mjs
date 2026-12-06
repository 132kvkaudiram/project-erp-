#!/usr/bin/env node
/* T120 (v1.3.98) — explicit-Save semantics + live cloud-applied sync.
Owner rule (15-Nov-2026):
  1. "एक बार जो एंट्री कर दे वो डाटा सिंक हो जाए सबके फोन पर"
  2. "गलती से डाटा चेंज हो तो बिना Save दबाए परिवर्तित नहीं हो — पुराना डाटा"

Part A — drafts.js unit + notifyCloudApplied event (fake window)
Part B — source pins: DailyEntry/SupplyPosition auto-save पूरी तरह हटा,
          Save-ही-commit, draft flush, cloud listener wired
Part C — pullAll dispatches applied dates (PostgREST mock, audit-5 pattern)
*/
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

let passed = 0, failed = 0;
const check = (label, ok) => {
  if (ok) { passed++; console.log(`  ✓ ${label}`); }
  else { failed++; console.log(`  ✗ ${label}`); }
};

/* ── Part A: drafts + event ─────────────────────────────── */
console.log('── Part A: session drafts + cloud-applied event ──');

// fake window — dispatch capture
const events = [];
globalThis.window = {
  dispatchEvent: (e) => events.push(e),
};
// minimal CustomEvent for node
globalThis.CustomEvent = class CustomEvent {
  constructor(type, init) { this.type = type; this.detail = init?.detail; }
};

const drafts = await import('../src/lib/drafts.js');
const { setDraft, getDraft, clearDraft, markDraftCloudNewer, notifyCloudApplied, CLOUD_APPLIED_EVENT } = drafts;

const rec = { date: '15-11-2026', rows: { 'f_132_gola::import': { prev: '1', curr: '2', mf: 1 } }, remarks: '', savedAt: null };

setDraft('days', rec.date, rec);
check('draft saved & fetched', getDraft('days', rec.date)?.record === rec);
check('draft starts cloudNewer=false', getDraft('days', rec.date)?.cloudNewer === false);
check('stores are isolated', getDraft('supply', rec.date) === null);

// notifyCloudApplied marks pending draft + dispatches
notifyCloudApplied('days', [rec.date, '14-11-2026']);
const ev = events[events.length - 1];
check('event dispatched', ev?.type === CLOUD_APPLIED_EVENT);
check('event carries store+dates', ev?.detail?.store === 'days' && ev.detail.dates.length === 2);
check('pending draft flagged cloudNewer', getDraft('days', rec.date)?.cloudNewer === true);
check('unknown date flag is no-op', getDraft('days', '14-11-2026') === null);
check('supply draft untouched by days event', (() => { setDraft('supply', rec.date, { x: 1 }); notifyCloudApplied('days', [rec.date]); return getDraft('supply', rec.date)?.cloudNewer === false; })());

// discard/save clears
clearDraft('days', rec.date);
check('clearDraft removes draft', getDraft('days', rec.date) === null);
check('cleared draft cannot be flagged', (() => { markDraftCloudNewer('days', rec.date); return getDraft('days', rec.date) === null; })());

// notifyCloudApplied with no dates / no window — no crash
check('empty dates no-op', notifyCloudApplied('days', []) === undefined);

/* ── Part B: source pins ────────────────────────────────── */
console.log('\n── Part B: source pins (explicit-Save semantics) ──');
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const de = read('../src/components/DailyEntry.jsx');
const sp = read('../src/components/SupplyPosition.jsx');
const sync = read('../src/lib/sync.js');
const supplyDb = read('../src/lib/supplyDb.js');

// DailyEntry — auto-save पूरी तरह हटा
check('DailyEntry: scheduleAutoSave अनुपस्थित', !de.includes('scheduleAutoSave'));
check('DailyEntry: autoTimerRef अनुपस्थित', !de.includes('autoTimerRef'));
check('DailyEntry: 800ms debounce-save अनुपस्थित', !/setTimeout[\s\S]{0,120}saveDay/.test(de));
check('DailyEntry: unmount-flush saveDay अनुपस्थित', !/flush-on-unmount/.test(de));
check('DailyEntry: markDirty मौजूद', de.includes('const markDirty = useCallback'));
check('DailyEntry: updateCell → markDirty', /updateCell[\s\S]{0,400}markDirty\(\);/.test(de));
check('DailyEntry: OCR apply → markDirty', /setOcrPreview\(null\);\s*\r?\n\s*markDirty\(\);/.test(de));
check('DailyEntry: remarks → markDirty', /setRecord\(\{ \.\.\.record, remarks: e\.target\.value \}\);\s*\r?\n\s*markDirty\(\);/.test(de));
check('DailyEntry: MaxLoad33 → markDirty', /maximumLoad33\}\)\);markDirty\(\);\}\}/.test(de));
check('DailyEntry: handleSave में clearDraft', /const saved = await saveDay\(record\);[\s\S]{0,200}clearDraft\('days', saved\.date\)/.test(de));
check('DailyEntry: handleSave → pushDay (Save=sync)', /const cloud = await pushDay\(saved\);/.test(de));
check('DailyEntry: handleDiscard मौजूद', de.includes('const handleDiscard = async () =>'));
check('DailyEntry: draft-first loadDay', /const draft = getDraft\('days', d\);\s*\r?\n\s*if \(draft\?\.record\)/.test(de));
check('DailyEntry: leave-flush → setDraft', /autoStatusRef\.current === 'dirty'\) \{\s*\r?\n\s*setDraft\('days', rec\.date, rec\);/.test(de));
check('DailyEntry: cloud-applied listener', de.includes("window.addEventListener(CLOUD_APPLIED_EVENT, onCloudApplied)"));
check('DailyEntry: dirty को silent reload से बचाया', /autoStatusRef\.current === 'dirty'\) return;/.test(de));
check('DailyEntry: discard बटन render', de.includes('↺ बदलाव हटाएँ'));
check('DailyEntry: cloudNewer banner', de.includes('किसी और फोन से नया सेव आया है'));
check('DailyEntry: pill dirty label', de.includes('अनसेव्ड बदलाव — Save दबाएँ'));
check('DailyEntry: pill synced label', de.includes('सब फोन पर sync ✓'));
check('DailyEntry: पुराना "Auto-save on" label गया', !de.includes('Auto-save on'));
check('DailyEntry: Load-from-Cloud draft साफ़ करता है', /clearDraft\('days', date\);[\s\S]{0,200}await loadDay\(date\);/.test(de));

// SupplyPosition — वही semantics (नाम scheduleAutoSave test-regex के लिए बरकरार)
check('Supply: scheduleAutoSave timer-free', /const scheduleAutoSave = useCallback\(\(\) => \{\s*\r?\n\s*setIsDirty\(true\);\s*\r?\n\s*setAutoStatus\('typing'\);\s*\r?\n\s*\}, \[\]\);/.test(sp));
check('Supply: autoTimerRef अनुपस्थित', !sp.includes('autoTimerRef'));
check('Supply: flush → session draft (save नहीं)', /flushPendingAutoSave[\s\S]{0,200}setDraft\('supply', rec\.date, rec\);/.test(sp));
check('Supply: flush में saveSupplyDay अनुपस्थित', !/flushPendingAutoSave[\s\S]{0,300}saveSupplyDay\(rec\)/.test(sp));
check('Supply: handleSave clearDraft', /clearDraft\('supply', date\);/.test(sp));
check('Supply: handleSave push await (Save=sync)', /const cloud = await pushSupplyDay\(saved \|\| record\)/.test(sp));
check('Supply: handleDiscard मौजूद', sp.includes('const handleDiscard = async () =>'));
check('Supply: draft-first loadDay', /const draft = getDraft\('supply', d\);/.test(sp));
check('Supply: cloud listener supply-store only', /e\?\.detail\?\.store !== 'supply'/.test(sp));
check('Supply: pill synced label', sp.includes('सब फोन पर sync ✓'));
check('Supply: पुराना "Auto-saving…" गया', !sp.includes('Auto-saving'));
check('Supply: discard बटन render', sp.includes('↺ बदलाव हटाएँ'));

// sync layer — event dispatch
check('sync.js: pullAll दिनों की सूची भेजता है', /notifyCloudApplied\('days', appliedDates\);/.test(sync));
check('supplyDb: pullSupplyDays सूची भेजता है', /notifyCloudApplied\('supply', appliedDates\);/.test(supplyDb));
check('drafts.js: CLOUD_APPLIED_EVENT constant', CLOUD_APPLIED_EVENT === 'kauriram:cloud-applied');

/* ── Part C: pullAll dispatch (cloud mock) ─────────────── */
console.log('\n── Part C: pullAll live-dispatch (PostgREST mock) ──');
globalThis.__SUPABASE_TEST_MOCK__ = true;
// localforage mock (LF pattern)
const lfStore = new Map();
globalThis.localforage = {
  createInstance: () => ({
    getItem: async (k) => lfStore.get(k) ?? null,
    setItem: async (k, v) => lfStore.set(k, v),
    removeItem: async (k) => lfStore.delete(k),
    keys: async () => [...lfStore.keys()],
    iterate: async () => {},
    clear: async () => lfStore.clear(),
  }),
};

// PostgREST-style fetch mock (supabase-js needs a Response-like: json+text)
const CLOUD = {
  energy_days: new Map(),
  energy_meta: new Map(),
};
const respond = (status, data) => ({
  ok: status < 300, status,
  json: async () => data,
  text: async () => JSON.stringify(data),
  headers: { get: () => 'application/json' },
});
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  const method = (init.method || 'GET').toUpperCase();
  const body = init.body ? JSON.parse(init.body) : null;
  const table = u.includes('/energy_days') ? 'energy_days'
    : u.includes('/energy_meta') ? 'energy_meta' : null;
  if (!table) return respond(200, {});
  if (method === 'GET' || method === 'PATCH') {
    const rows = [...CLOUD[table].entries()].map(([, v]) => v);
    // real PostgREST: खाली maybeSingle का मतलब body "null" — undefined नहीं
    return respond(200, table === 'energy_meta' ? (rows[0] ?? null) : rows);
  }
  if (method === 'POST') {
    for (const r of [].concat(body || [])) CLOUD[table].set(r.log_date, r);
    return respond(201, [].concat(body || []));
  }
  return respond(400, { message: 'bad route' });
};

events.length = 0;
const syncMod = await import('../src/lib/sync.js');

// Phone A सेव करता है (दूसरे फोन की cloud row)
CLOUD.energy_days.set('15-11-2026', {
  station_id: 'kaudiram-132kv', log_date: '15-11-2026',
  payload: { date: '15-11-2026', rows: { a: { prev: '1', curr: '2', mf: 1 } }, remarks: '', savedAt: '2026-11-15T10:00:00.000Z' },
  updated_at: '2026-11-15T10:00:00.000Z',
});

const pulled = await syncMod.pullAll();
check('pullAll applied the day', pulled.ok && pulled.count === 1);
await new Promise((r) => setTimeout(r, 30));
const ev2 = events.find((e) => e.type === 'kauriram:cloud-applied');
check('pullAll dispatched cloud-applied for the date', ev2?.detail?.store === 'days' && ev2.detail.dates.includes('15-11-2026'));

// दूसरी pull — कोई बदलाव नहीं → count 0, पर event खाली dates से नहीं जाता
events.length = 0;
const pulled2 = await syncMod.pullAll();
check('unchanged re-pull: 0 applied', pulled2.ok && pulled2.count === 0);
await new Promise((r) => setTimeout(r, 30));
check('no spurious event on no-change pull', !events.some((e) => e.type === 'kauriram:cloud-applied' && e.detail.dates.length > 0));

console.log(`\n═══ T120 RESULT: ${passed} passed, ${failed} failed ═══`);
process.exit(failed ? 1 : 0);

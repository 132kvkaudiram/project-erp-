import {canRestoreRecord} from './backupMerge.js';
import {hasCurrentReadings,hasMaximumLoadReadings} from './dailyEnergySync.js';
/* ============================================================
   OFFLINE STORAGE — IndexedDB via localforage.
   The device is the source of truth. Cloud sync is optional.

   Stores
   ------
   days : key = "DD-MM-YYYY"          -> day record
   meta : key = "feeders" | "station" -> configuration
   ============================================================ */

import localforage from 'localforage';
import {
  DEFAULT_FEEDERS, DEFAULT_STATION, rowKey,
  STATION_TF_FEEDER, STATION_TF_FEEDER_ID, STATION_TF_INSERT_AFTER_ID,
} from '../config/feeders';
import { prevDay, nextDay, compareDateKeys } from './dateUtils';
// BUGFIX (27-Aug-2026, audit-3 H3): backup/restore previously touched ONLY
// the days store. The Supply Position (KauriramEnergyLog/supply) and
// Tripping (KauriramEnergyLog/tripping) stores were silently dropped —
// a reinstall + restore lost months of supply & capacitor-hour data.
// db.js importing supplyDb is safe: supplyDb imports tripping + supabase
// but NOT db, so there is no circular dependency.
import { exportSupplyBackup, importSupplyBackup } from './supplyDb.js';
import { exportTrippingBackup, importTrippingBackup } from './tripping.js';
// ★ A2 FIX: remarks events (push source of truth) ride the backup too.
import { exportRemarksEventsBackup, importRemarksEventsBackup } from './remarksEventsStore.js';

const DB_NAME = 'SubstationEnergyLog';

export const daysStore = localforage.createInstance({
  name: DB_NAME,
  storeName: 'days',
  description: 'One record per calendar date, keyed DD-MM-YYYY',
});

export const metaStore = localforage.createInstance({
  name: DB_NAME,
  storeName: 'meta',
  description: 'Feeder master + station identity',
});

/* ---------------- Day records ---------------- */

/**
 * A day record:
 * {
 *   date: "01-08-2026",
 *   rows: { "f_132_gola::import": { prev: 1488926, curr: 1489561, mf: 1 }, ... },
 *   remarks: "",
 *   savedAt: ISO
 * }
 */
export function emptyDayRecord(date, feeders = DEFAULT_FEEDERS) {
  const rows = {};
  feeders.forEach((f) =>
    f.lines.forEach((l) => {
      rows[rowKey(f.id, l.dir)] = { prev: '', curr: '', mf: l.mf };
    })
  );
  return { date, rows, remarks: '', maximumLoad33: { tf63Mva: '', tf40Mva: '', time: '' }, savedAt: null };
}

/** Ensure a stored record has a slot for every configured feeder line. */
export function normalise(record, feeders = DEFAULT_FEEDERS) {
  const base = emptyDayRecord(record.date, feeders);
  base.remarks = record.remarks || '';
  base.savedAt = record.savedAt || null;
  if (record.dailyCurrentsCleared) base.dailyCurrentsCleared = true;
  if (record.dailyMaximumLoadCleared) base.dailyMaximumLoadCleared = true;
  base.maximumLoad33 = { ...base.maximumLoad33, ...(record.maximumLoad33 || {}) };
  Object.keys(base.rows).forEach((k) => {
    if (record.rows?.[k]) {
      // Spread base first (config defaults), then stored values on top.
      //
      // BUGFIX (27-Aug-2026, audit-1 M2): previously the line forced
      // `mf: base.rows[k].mf` (config MF only), which silently discarded
      // any per-record MF override the user entered via the UI (e.g.
      // when a meter is replaced mid-month and the new meter's MF differs
      // from the config default in feeders.js). The override was wiped
      // on every page reload, leaving the user's edit invisible.
      //
      // Now: prefer the stored MF when present; fall back to config MF.
      // This preserves user overrides while still picking up config bumps
      // for newly-added feeders / rows that don't yet have stored data.
      const stored = record.rows[k];
      let storedMf =
        (stored.mf !== undefined && stored.mf !== '' && stored.mf !== null)
          ? stored.mf
          : base.rows[k].mf;
      // LEGACY FIX (31-Aug-2026): records written before the Barhua MF
      // bump carry the stale legacy MF=1 (see LEGACY_MF_FIXES below). A
      // stale 1 must NEVER win over the correct 480 — it corrupts both
      // the printed sheet AND the loss math (units come out 480× too
      // small). Self-heals records pulled from an old cloud backup too.
      const legacyFix = LEGACY_MF_FIXES[k];
      if (legacyFix !== undefined && Number(storedMf) === 1) storedMf = legacyFix;
      base.rows[k] = {
        ...base.rows[k],
        prev: stored.prev ?? '',
        curr: stored.curr ?? '',
        mf: storedMf,
      };
    }
  });
  return base;
}

export async function getDay(date) {
  return (await daysStore.getItem(date)) || null;
}

export async function saveDay(record) {
  const payload = { ...record, savedAt: new Date().toISOString() };
  const previous = await getDay(record.date);
  for (const [marker, hasValues] of [
    ['dailyCurrentsCleared', hasCurrentReadings],
    ['dailyMaximumLoadCleared', hasMaximumLoadReadings],
  ]) {
    if (hasValues(payload)) delete payload[marker];
    else if (hasValues(previous) || previous?.[marker]) payload[marker] = true;
  }
  await daysStore.setItem(record.date, payload);
  return payload;
}

export async function deleteDay(date) {
  await daysStore.removeItem(date);
}

export async function allDates() {
  const keys = await daysStore.keys();
  return keys.sort(compareDateKeys);
}

/** Fetch many day records at once; returns Map<date, record>. */
export async function getDays(dates) {
  const map = new Map();
  await Promise.all(
    dates.map(async (d) => {
      const rec = await daysStore.getItem(d);
      if (rec) map.set(d, rec);
    })
  );
  return map;
}

/**
 * MAGIC AUTO-FILL (read side):
 * Build the record for `date`. If it already exists, return it.
 * Otherwise create a fresh one and carry the previous day's CURRENT
 * readings forward into this day's PREVIOUS readings.
 */
export async function loadOrSeedDay(date, feeders = DEFAULT_FEEDERS) {
  const existing = await getDay(date);
  if (existing) return { record: normalise(existing, feeders), seeded: false };

  const fresh = emptyDayRecord(date, feeders);
  const yesterday = await getDay(prevDay(date));
  let seeded = false;
  if (yesterday) {
    Object.keys(fresh.rows).forEach((k) => {
      const y = yesterday.rows?.[k];
      if (y && y.curr !== '' && y.curr != null) {
        fresh.rows[k].prev = y.curr;
        seeded = true;
      }
    });
  }
  return { record: fresh, seeded };
}

/**
 * MAGIC AUTO-FILL (write side):
 * After saving today, push today's CURRENT readings into tomorrow's
 * PREVIOUS readings so the next day opens pre-filled.
 * Never overwrites a CURRENT reading already entered for tomorrow.
 */
export async function propagateToNextDay(record, feeders = DEFAULT_FEEDERS) {
  const tomorrow = nextDay(record.date);
  const existing = await getDay(tomorrow);
  const target = existing ? normalise(existing, feeders) : emptyDayRecord(tomorrow, feeders);

  // Config-default MF per row — used to detect whether tomorrow's stored
  // MF was deliberately changed by the user (audit-3 M3).
  const defaultMf = {};
  feeders.forEach((f) =>
    f.lines.forEach((l) => {
      defaultMf[rowKey(f.id, l.dir)] = l.mf;
    })
  );

  let touched = 0;
  Object.keys(target.rows).forEach((k) => {
    const today = record.rows?.[k];
    if (today && today.curr !== '' && today.curr != null) {
      target.rows[k].prev = today.curr;
      // BUGFIX (27-Aug-2026, audit-3 M3): this line used to blindly copy
      // today's MF onto tomorrow. If tomorrow already carried a deliberately
      // different MF (e.g. meter replaced and the operator already filled
      // tomorrow's row), saving today CLOBBERED it.
      //
      // Now: propagate today's MF only when tomorrow's value is
      //   (a) missing/blank, or
      //   (b) equal to the config default (i.e. never manually edited), or
      //   (c) already equal to today's MF (no-op anyway).
      // If tomorrow's MF differs from BOTH the config default AND today's
      // value, someone set it on purpose — leave it alone.
      const tm = target.rows[k].mf;
      const deliberatelySet =
        tm != null && tm !== '' && tm !== today.mf && tm !== defaultMf[k];
      if (today.mf !== '' && today.mf != null && !deliberatelySet) {
        target.rows[k].mf = today.mf;
      }
      touched++;
    }
  });
  if (!touched) return null;
  await daysStore.setItem(tomorrow, target);
  return tomorrow;
}

/* ---------------- Feeder master / station ---------------- */

/* ---------------- Legacy data fixes (31-Aug-2026) + additions (13-Sep-2026) ----------------
   Targeted corrections for data written by older app versions:

   1. f_33_bansgaon1 ("33 KV बाँसगाँव फीडर I") — REMOVED from
      DEFAULT_FEEDERS (the feeder is discontinued on the physical
      register: row struck out, no MF, no readings). It must also
      vanish from any SAVED feeder config and every stored day
      record, otherwise the row keeps printing on daily/monthly
      sheets and the OCR keeps hallucinating values into it.

   2. f_132_barhua import/export MF — an old app default shipped
      MF=1 for both lines. The correct physical MF is 480 (the
      register prints 480). Stale 1s in saved configs / day records
      make the printout show MF 1 AND compute units 480× too small.

   3. NEW FEEDER (13-Sep-2026): "33/0.4 KV Station T/F" (MF=0.001)
      was ADDED to the physical register. Existing installs hold a
      SAVED feeder config that predates the row — without a repair
      the row would never appear (getFeeders prefers the saved
      config over DEFAULT_FEEDERS). ensureStationTfFeeder() inserts
      the row into any config that lacks it; applyDayRowAdditions()
      seeds the row slot (blank readings, MF 0.001) into stored day
      records.

   These transforms are pure functions applied at THREE layers so
   nothing can re-introduce the bad data later (or lose the new row):
     - one-time storage migration (runConfigMigrations, boot)
     - every cloud pull / backup import (write-time sanitisation)
     - normalise() read-time self-healing for the Barhua MF +
       getFeeders() read-time self-healing for the new feeder
   --------------------------------------------------------------- */

/** Feeder rows to delete everywhere (by feeder id). */
export const LEGACY_REMOVE_FEEDER_IDS = ['f_33_bansgaon1'];

/**
 * NEW FEEDER (13-Sep-2026): insert the 33/0.4 KV Station T/F row
 * into a feeder config array when it is missing.
 *
 * Position rules (mirrors the physical register):
 *   1. right after STATION_TF_INSERT_AFTER_ID (गोयल एडेबल) — the
 *      register row sits between गोयल एडेबल and बाँसगाँव तहसील;
 *   2. if the anchor was renamed/removed: before the first
 *      बाँसगाँव row;
 *   3. if no बाँसगाँव rows either: at the end of the
 *      '33 KV Outgoing Feeders' section;
 *   4. failing everything: at the end of the array.
 *
 * Idempotent: returns the SAME reference when the feeder is already
 * present (so callers can skip pointless rewrites). Safe on
 * non-array input. A deliberately-renamed Station T/F (name/MF edit
 * via Settings) is LEFT ALONE — only the row's presence is ensured,
 * never its contents.
 */
export function ensureStationTfFeeder(feeders) {
  if (!Array.isArray(feeders) || !feeders.length) return feeders;
  if (feeders.some((f) => f?.id === STATION_TF_FEEDER_ID)) return feeders;

  const insertAt = (() => {
    const anchor = feeders.findIndex((f) => f?.id === STATION_TF_INSERT_AFTER_ID);
    if (anchor !== -1) return anchor + 1;
    const bansgaon = feeders.findIndex(
      (f) => typeof f?.id === 'string' && f.id.startsWith('f_33_bansgaon')
    );
    if (bansgaon !== -1) return bansgaon;
    const sectionEnd = (() => {
      let last = -1;
      feeders.forEach((f, i) => {
        if (f?.section === '33 KV Outgoing Feeders') last = i;
      });
      return last === -1 ? -1 : last + 1;
    })();
    if (sectionEnd !== -1) return sectionEnd;
    return feeders.length;
  })();

  const out = feeders.slice();
  out.splice(insertAt, 0, JSON.parse(JSON.stringify(STATION_TF_FEEDER)));
  return out;
}

/**
 * NEW FEEDER (13-Sep-2026): seed the Station T/F row slot into a
 * stored day record when missing (blank readings, config MF).
 * Returns the SAME object reference when nothing changed.
 * Deliberately does NOT seed readings — the operator (or OCR)
 * supplies them; this only guarantees the row exists with the
 * right MF so it renders/prints/pushes from day one.
 */
export function applyDayRowAdditions(record) {
  if (!record || typeof record !== 'object' || !record.rows) return record;
  const k = rowKey(STATION_TF_FEEDER_ID, 'export');
  if (record.rows[k]) return record;
  return {
    ...record,
    rows: {
      ...record.rows,
      [k]: { prev: '', curr: '', mf: STATION_TF_FEEDER.lines[0].mf },
    },
  };
}

/**
 * Row keys whose legacy stale MF=1 must be replaced with the correct
 * physical MF. Only the exact stale value is rewritten — any other MF
 * is a deliberate per-record override (audit-1 M2) and is respected.
 */
export const LEGACY_MF_FIXES = {
  'f_132_barhua::import': 480,
  'f_132_barhua::export': 480,
};

/** Remove discontinued feeders + fix stale MFs + ENSURE the new
 *  Station T/F feeder is present in a feeder CONFIG array.
 *  Runs on: saved config (migration), cloud pull, backup import,
 *  and getFeeders() read-time self-heal — every path that can hand
 *  us a config array. Returns the SAME reference when nothing
 *  changed so callers (migration, cloud pull) skip pointless
 *  rewrites; a new array otherwise. */
export function applyFeederConfigFixes(feeders) {
  if (!Array.isArray(feeders)) return feeders;
  const filtered = feeders.filter((f) => !LEGACY_REMOVE_FEEDER_IDS.includes(f?.id));
  const mapped = filtered.map((f) => {
    if (f?.id !== 'f_132_barhua') return f;
    const correctable = { import: LEGACY_MF_FIXES['f_132_barhua::import'], export: LEGACY_MF_FIXES['f_132_barhua::export'] };
    const needsFix = f.lines?.some(
      (l) => correctable[l.dir] !== undefined && Number(l.mf) === 1
    );
    if (!needsFix) return f;
    return {
      ...f,
      lines: f.lines.map((l) =>
        correctable[l.dir] !== undefined && Number(l.mf) === 1
          ? { ...l, mf: correctable[l.dir] }
          : l
      ),
    };
  });
  const ensured = ensureStationTfFeeder(mapped);
  // No-op detection: no removals, no MF rewrites, no insertion →
  // hand back the ORIGINAL reference (not just an equal copy).
  const unchanged =
    ensured === mapped &&
    filtered.length === feeders.length &&
    mapped.every((f, i) => f === filtered[i]);
  return unchanged ? feeders : ensured;
}

/** Remove discontinued rows + fix stale MFs + ADD the new Station T/F
 *  row slot in a DAY record. Returns the SAME object reference when
 *  nothing changed (so callers can skip pointless rewrites), a new
 *  object otherwise. */
export function applyDayRowFixes(record) {
  if (!record || typeof record !== 'object' || !record.rows) return record;
  let changed = false;
  const rows = { ...record.rows };
  for (const id of LEGACY_REMOVE_FEEDER_IDS) {
    for (const k of Object.keys(rows)) {
      if (k.startsWith(id + '::')) {
        delete rows[k];
        changed = true;
      }
    }
  }
  for (const [k, correct] of Object.entries(LEGACY_MF_FIXES)) {
    const cell = rows[k];
    if (
      cell &&
      cell.mf !== undefined && cell.mf !== null && cell.mf !== '' &&
      Number(cell.mf) === 1
    ) {
      rows[k] = { ...cell, mf: correct };
      changed = true;
    }
  }
  let out = changed ? { ...record, rows } : record;
  // NEW FEEDER (13-Sep-2026): ensure the Station T/F row slot exists.
  const added = applyDayRowAdditions(out);
  if (added !== out) out = added;
  return out;
}

/* ---------------- One-time migrations ---------------- */

const MIGRATION_KEY = 'data_migrations';

const MIGRATIONS = [
  {
    id: '2026-08-31-bansgaon1-removed-and-barhua-mf-480',
    description:
      'Remove discontinued 33 KV बाँसगाँव फीडर I from saved config + day records; ' +
      'replace stale Barhua MF=1 with the correct 480.',
    async run() {
      let daysFixed = 0;
      // 1) saved feeder config
      const saved = await metaStore.getItem('feeders');
      if (Array.isArray(saved) && saved.length) {
        const fixed = applyFeederConfigFixes(saved);
        if (fixed !== saved) await metaStore.setItem('feeders', fixed);
      }
      // 2) every stored day record (incl. today + tomorrow propagation)
      const keys = await daysStore.keys();
      for (const k of keys) {
        const rec = await daysStore.getItem(k);
        if (!rec) continue;
        const fixed = applyDayRowFixes(rec);
        if (fixed !== rec) {
          await daysStore.setItem(k, fixed);
          daysFixed++;
        }
      }
      return { daysFixed };
    },
  },
  {
    id: '2026-09-13-station-tf-feeder-added',
    description:
      'NEW register row: insert 33/0.4 KV Station T/F (MF=0.001) into the ' +
      'saved feeder config + seed its (blank) row slot into every stored ' +
      'day record, so the row appears on daily/monthly sheets, printouts, ' +
      'OCR prompts and loss totals without a config reset.',
    async run() {
      let daysFixed = 0;
      // 1) saved feeder config (insert after गोयल एडेबल, register order)
      const saved = await metaStore.getItem('feeders');
      if (Array.isArray(saved) && saved.length) {
        const fixed = applyFeederConfigFixes(saved);
        if (fixed !== saved) await metaStore.setItem('feeders', fixed);
      }
      // 2) every stored day record gets the row slot (blank, MF 0.001)
      const keys = await daysStore.keys();
      for (const k of keys) {
        const rec = await daysStore.getItem(k);
        if (!rec) continue;
        const fixed = applyDayRowFixes(rec);
        if (fixed !== rec) {
          await daysStore.setItem(k, fixed);
          daysFixed++;
        }
      }
      return { daysFixed };
    },
  },
];

/**
 * Run pending data migrations exactly once (tracked in the meta store).
 * Called at app boot BEFORE any feeder config / day record is read or
 * synced, so the whole app sees corrected data from the first render.
 */
export async function runConfigMigrations() {
  try {
    const done = (await metaStore.getItem(MIGRATION_KEY)) || [];
    const pending = MIGRATIONS.filter((m) => !done.includes(m.id));
    if (!pending.length) return { ran: [], results: [] };
    const results = [];
    for (const m of pending) {
      results.push({ id: m.id, ...(await m.run()) });
    }
    await metaStore.setItem(MIGRATION_KEY, [...done, ...pending.map((m) => m.id)]);
    return { ran: pending.map((m) => m.id), results };
  } catch (e) {
    console.warn('[db] config migrations failed (will retry next boot):', e);
    return { ran: [], results: [], error: e?.message };
  }
}

export async function getFeeders() {
  const saved = await metaStore.getItem('feeders');
  if (!Array.isArray(saved) || !saved.length) return DEFAULT_FEEDERS;
  // NEW FEEDER (13-Sep-2026) read-time self-heal: a saved config from
  // before the Station T/F register row would otherwise hide the row
  // forever (saved config wins over DEFAULT_FEEDERS). Cloud pulls and
  // backup imports sanitise on write; this catches every other path
  // (e.g. a failed one-time migration, or a cloud mirror written by an
  // old APK). Pure + idempotent — deliberately NOT persisted here so
  // it can never fight a future deliberate edit.
  return applyFeederConfigFixes(saved);
}
export async function saveFeeders(feeders) {
  await metaStore.setItem('feeders', feeders);
  await metaStore.setItem('master_saved_at',new Date().toISOString());
}
export async function resetFeeders() {
  await metaStore.removeItem('feeders');
  return DEFAULT_FEEDERS;
}
export async function getStation() {
  return (await metaStore.getItem('station')) || DEFAULT_STATION;
}
export async function saveStation(station) {
  await metaStore.setItem('station', station);
  await metaStore.setItem('master_saved_at',new Date().toISOString());
}

/* ---------------- Backup / restore ---------------- */

/**
 * Full backup: days + supply position + tripping records + remarks
 * events.
 * BUGFIX (27-Aug-2026, audit-3 H3): version bumped to 2 and the supply /
 * tripping stores added. Version-1 backup files (days only) still import
 * cleanly — the importer treats missing keys as "nothing to restore".
 * ★ A2 FIX (05-Sep-2026 full-audit): version 3 adds the remarks_events
 * store (the 🚀 AppSavy push source of truth) — before this a
 * reinstall + restore lost the reviewed events while grid/monthly
 * data survived. v1/v2 files still import cleanly (missing key =
 * nothing to restore).
 */
export async function exportBackup() {
  const keys = await daysStore.keys();
  const days = {};
  await Promise.all(
    keys.map(async (k) => {
      days[k] = await daysStore.getItem(k);
    })
  );
  // Do not produce a seemingly complete backup when one record store is unreadable.
  const [supply, tripping, remarksEvents] = await Promise.all([
    exportSupplyBackup(),
    exportTrippingBackup(),
    exportRemarksEventsBackup(),
  ]);
  return {
    app: 'Substation Daily & Monthly Energy Log',
    version: 3,
    exportedAt: new Date().toISOString(),
    station: await getStation(),
    feeders: await getFeeders(),
    days,
    supplyDays: supply,         // { 'DD-MM-YYYY': supplyRecord, ... }
    trippingRecords: tripping,  // { 'MM-YYYY': trippingRecord, ... }
    remarksEvents,              // { 'DD-MM-YYYY': {events,...}, ... } (A2)
  };
}

export async function importBackup(json) {
  if (!json || typeof json !== 'object' || !json.days) throw new Error('Invalid backup file.');
  let count = 0;
  for (const [k, v] of Object.entries(json.days)) {
    // LEGACY FIX (31-Aug-2026): backups taken on older app versions can
    // carry the discontinued बाँसगाँव फीडर I row and the stale Barhua MF=1.
    // NEW FEEDER (13-Sep-2026): they can also pre-date the Station T/F
    // row. Sanitise both ways on the way in — a restore can neither
    // resurrect the dead row nor drop the new one.
    if(!v||!canRestoreRecord(await daysStore.getItem(k),v))continue;
    await daysStore.setItem(k, applyDayRowFixes(v));
    count++;
  }
  // audit-3 H3: restore supply + tripping when present (v2+ backups).
  // Best-effort — a corrupt section must not abort the days restore.
  let extra = 0;
  if (json.supplyDays && typeof json.supplyDays === 'object') {
    try { extra += await importSupplyBackup(json.supplyDays); } catch (e) {
      console.warn('[backup] supply restore failed:', e);
    }
  }
  if (json.trippingRecords && typeof json.trippingRecords === 'object') {
    try { extra += await importTrippingBackup(json.trippingRecords); } catch (e) {
      console.warn('[backup] tripping restore failed:', e);
    }
  }
  // ★ A2 FIX: remarks events (push source of truth) restored best-effort
  // — a corrupt section must not abort the rest of the restore, and
  // v1/v2 files (no key) simply skip it.
  if (json.remarksEvents && typeof json.remarksEvents === 'object') {
    try { extra += await importRemarksEventsBackup(json.remarksEvents); } catch (e) {
      console.warn('[backup] remarks events restore failed:', e);
    }
  }
  if (Array.isArray(json.feeders) && json.feeders.length) await saveFeeders(applyFeederConfigFixes(json.feeders));
  if (json.station) await saveStation(json.station);
  return count + extra;
}

export async function clearAllDays() {
  await daysStore.clear();
}

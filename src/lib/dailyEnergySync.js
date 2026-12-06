import {mergeCloudRecord} from './cloudRecordSync.js';

const filled = value => value != null && String(value).trim() !== '';
export const hasCurrentReadings = record =>
  Object.values(record?.rows || {}).some(row => filled(row?.curr));

const maximumLoadKeys = ['tf63Mva', 'tf40Mva', 'time'];
export const hasMaximumLoadReadings = record =>
  ['tf63Mva', 'tf40Mva'].some(key => filled(record?.maximumLoad33?.[key]));

function carryForwardCurrents(seed, entered, baseline) {
  if (!seed?.rows || seed.dailyCurrentsCleared || hasCurrentReadings(seed)) return seed;
  if (!hasCurrentReadings(entered)) return seed;

  // A day containing only previous readings is a carry-forward record.
  // Give its placeholders the baseline value so any real edit can win.
  const rows = {...seed.rows};
  for (const [key, row] of Object.entries(entered.rows)) {
    if (!filled(row?.curr)) continue;
    const old = baseline?.rows?.[key]?.curr;
    rows[key] = {...rows[key], curr: baseline ? old : row.curr};
  }
  return {...seed, rows};
}

function mergeEmptyMaximumLoad(seed, entered, baseline) {
  if (!seed || seed.dailyMaximumLoadCleared || hasMaximumLoadReadings(seed)) return seed;
  if (!hasMaximumLoadReadings(entered)) return seed;

  const maximumLoad33 = {...seed.maximumLoad33};
  for (const key of maximumLoadKeys) {
    const actual = entered.maximumLoad33[key];
    if (filled(actual)) maximumLoad33[key] = baseline ? baseline.maximumLoad33?.[key] : actual;
  }
  return {...seed, maximumLoad33};
}

function alignEmptySections(seed, entered, baseline) {
  return mergeEmptyMaximumLoad(carryForwardCurrents(seed, entered, baseline), entered, baseline);
}

export function mergeDailyEnergyRecord(baseline, local, remote) {
  return mergeCloudRecord(
    baseline,
    alignEmptySections(local, remote, baseline),
    alignEmptySections(remote, local, baseline),
  );
}

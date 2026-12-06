import localforage from 'localforage';
import { getSupplyDaysForMonth, aggregateMonthTripping } from './supplyDb.js';
import { getTrippingRecord, emptyTrippingRecord } from './tripping.js';
import { stationCalendar, summarizeSupplyMonth } from './supplyMonthSummary.js';
import { getRemarkEventsForDate } from './remarksEventsStore.js';
import { listErpSets, getErpHistoryId } from './erpStore.js';
import { summarizeErpMonth, mergeErpMonthExtrema } from './erpMonthSummary.js';

const reports = localforage.createInstance({ name: 'KauriramEnergyLog', storeName: 'monthly_supply_reports' });
export async function prepareSupplyMonthReport(key, { now = new Date(), base } = {}) {
  const [days, saved, erpSets] = await Promise.all([getSupplyDaysForMonth(key), base ? Promise.resolve(base) : getTrippingRecord(key), listErpSets()]);
  const summary = summarizeSupplyMonth(key, days, now);
  const original = saved || emptyTrippingRecord(key);
  // With no local source, preserve the saved report; zero is not evidence.
  const retainSaved = !!original.savedAt && (summary.missingDates.length > 0 || summary.incompleteDates.length > 0);
  const record = summary.records.length && !retainSaved ? await aggregateMonthTripping(key, { preview: true, records: summary.records, base: original }) : structuredClone(original);
  const { records, ...coverage } = summary;
  coverage.totalsSource = retainSaved ? 'saved-monthly-report' : 'available-supply-days';
  return { ...mergeErpMonthExtrema(record, summarizeErpMonth(key, erpSets, now, getErpHistoryId())), supplyCoverage: coverage };
}
export async function prepareCompletedSupplyMonth(now = new Date()) {
  const key = stationCalendar(now).completed;
  const report = await prepareSupplyMonthReport(key, { now });
  // Local derived snapshot only. Source records and manual values remain intact.
  const previous = await reports.getItem(key);
  if (JSON.stringify(previous) !== JSON.stringify(report)) await reports.setItem(key, report);
  return report;
}
export async function getSupplyMonthExport(key, base) {
  const days = await getSupplyDaysForMonth(key);
  const summary = summarizeSupplyMonth(key, days);
  const events = await Promise.all(summary.savedDates.map(date => getRemarkEventsForDate(date)));
  const record = await prepareSupplyMonthReport(key, { base });
  return { record, days: summary.records, eventDays: events.filter(Boolean) };
}

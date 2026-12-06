import { SUPPLY_FEEDERS } from '../config/supplyFeeders.js';

const columns = ['record_type','date','feeder','supply_hhmm','oc_count','oc_minutes','ef_count','ef_minutes','ocef_count','ocef_minutes','ufr_count','ufr_minutes','bd_sd_minutes','bd_sd_type','location','remark','start_time','end_time','fault_type','duration_minutes','reading','time','source'];
function cell(value) {
  let text = String(value ?? '');
  // Quoted fields alone do not prevent spreadsheet formula execution.
  if (/^[\s]*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}
export function buildSupplyMonthCsv({ record, days, eventDays }) {
  const rows = [];
  const add = row => rows.push(columns.map(key => cell(row[key])).join(','));
  for (const day of days) for (const feeder of SUPPLY_FEEDERS) {
    const f = day.feeders?.[feeder.id];
    add({ record_type: f ? 'DAILY_SUPPLY' : 'MISSING_FEEDER', date: day.date, feeder: feeder.name,
      supply_hhmm: f?.supply, oc_count: f?.oc, oc_minutes: f?.ocMin, ef_count: f?.ef, ef_minutes: f?.efMin,
      ocef_count: f?.ocef, ocef_minutes: f?.ocefMin, ufr_count: f?.ufr, ufr_minutes: f?.ufrMin,
      bd_sd_minutes: f?.bdMinutes, bd_sd_type: f?.bdType, location: f?.location, remark: f?.remark, source: 'Saved Supply Position' });
  }
  for (const date of record.supplyCoverage?.missingDates || []) add({ record_type: 'MISSING_DAY', date, source: 'No saved Supply Position record; not zero' });
  for (const day of eventDays) for (const event of day.events || []) add({ record_type: 'CONFIRMED_EVENT', date: day.date,
    feeder: SUPPLY_FEEDERS.find(f => f.id === event.feederId)?.name || event.feederName || event.feederId,
    start_time: event.startTime, end_time: event.endTime, fault_type: event.faultType,
    duration_minutes: event.isCapBank ? event.runMins : event.durationMins, remark: event.remark, source: 'Reviewed event on this device' });
  for (const [id, value] of Object.entries(record.tripping || {})) add({ record_type: 'MONTH_TRIPS', date: record.key,
    feeder: SUPPLY_FEEDERS.find(f => f.id === id)?.name || id, oc_count: value.oc, ef_count: value.ef, ocef_count: value.ocef, ufr_count: value.ufr, source: 'Monthly report (includes manual overrides)' });
  for (const [id, value] of Object.entries(record.maxLoad || {})) add({ record_type: 'MAX_LOAD', date: value.date, feeder: id, reading: value.load, time: value.time, source: 'Saved monthly reading' });
  for (const [id, value] of Object.entries(record.voltage || {})) add({ record_type: 'VOLTAGE', date: value.date, feeder: id, reading: value.value, time: value.time, source: 'Saved monthly reading' });
  add({ record_type: 'CAPACITOR_MONTH', date: record.key, supply_hhmm: record.capacitorRunHours, source: 'Monthly run hours (may exceed 24)' });
  return '\uFEFF' + [columns.join(','), ...rows].join('\r\n') + '\r\n';
}
export async function exportSupplyMonthCsv(bundle) {
  const contents = buildSupplyMonthCsv(bundle), filename = `Supply-Month-${bundle.record.key}.csv`;
  const { Capacitor } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem');
    await Filesystem.writeFile({ path: filename, data: contents, directory: Directory.Cache, encoding: Encoding.UTF8 });
    const { uri } = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
    const { Share } = await import('@capacitor/share');
    await Share.share({ title: filename, dialogTitle: 'मासिक रिकॉर्ड सेव करें', files: [uri] });
  } else {
    const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

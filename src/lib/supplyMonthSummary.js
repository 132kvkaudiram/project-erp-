import { monthDateKeys } from './dateUtils.js';
import { SUPPLY_FEEDERS } from '../config/supplyFeeders.js';

const pad = n => String(n).padStart(2, '0');
export function stationCalendar(now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map(p => [p.type, p.value]));
  const year = +parts.year, month = +parts.month;
  return { day: +parts.day, current: `${pad(month)}-${year}`, completed: `${pad(month === 1 ? 12 : month - 1)}-${month === 1 ? year - 1 : year}` };
}
const order = key => { const [m, y] = key.split('-').map(Number); return y * 12 + m; };

export function summarizeSupplyMonth(key, records, now = new Date()) {
  if (!/^(0[1-9]|1[0-2])-\d{4}$/.test(key)) throw Error('महीना सही चुनें।');
  const [month, year] = key.split('-').map(Number);
  const dates = monthDateKeys(month, year), calendar = stationCalendar(now);
  const closed = order(key) < order(calendar.current);
  const expected = closed ? dates : order(key) === order(calendar.current) ? dates.slice(0, calendar.day) : [];
  const byDate = new Map();
  for (const rec of records || []) {
    if (!dates.includes(rec?.date) || !rec?.feeders || !rec.savedAt) continue;
    const previous = byDate.get(rec.date);
    if (!previous || String(rec.savedAt) >= String(previous.savedAt)) byDate.set(rec.date, rec);
  }
  const savedDates = dates.filter(date => byDate.has(date));
  const missingDates = expected.filter(date => !byDate.has(date));
  const incompleteDates = expected.filter(date => byDate.has(date) && SUPPLY_FEEDERS.some(f => !byDate.get(date).feeders[f.id]));
  return { key, closed, totalDays: dates.length, expectedDays: expected.length, savedDays: savedDates.length, savedDates, missingDates, incompleteDates,
    complete: closed && missingDates.length === 0 && incompleteDates.length === 0,
    sourceUpdatedAt: [...byDate.values()].map(r => r.savedAt).sort().at(-1) || null,
    records: savedDates.map(date => byDate.get(date)) };
}

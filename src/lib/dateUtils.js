/* ============================================================
   Date utilities — EVERYTHING is DD-MM-YYYY.
   DB keys, UI labels and printouts all use this single format.
   ============================================================ */

export const MONTHS_EN = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const MONTHS_HI = [
  'जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून',
  'जुलाई', 'अगस्त', 'सितम्बर', 'अक्टूबर', 'नवम्बर', 'दिसम्बर',
];

const pad = (n) => String(n).padStart(2, '0');

/** Date object -> "DD-MM-YYYY" */
export function toDDMMYYYY(date) {
  return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

/** "DD-MM-YYYY" -> Date object (local midnight). Returns null if invalid. */
export function fromDDMMYYYY(str) {
  if (!/^\d{2}-\d{2}-\d{4}$/.test(str || '')) return null;
  const [d, m, y] = str.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getDate() !== d || dt.getMonth() !== m - 1 || dt.getFullYear() !== y) return null;
  return dt;
}

/** "DD-MM-YYYY" -> "YYYY-MM-DD" for <input type="date"> */
export function ddmmyyyyToInput(str) {
  const dt = fromDDMMYYYY(str);
  if (!dt) return '';
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

/** "YYYY-MM-DD" (from <input type="date">) -> "DD-MM-YYYY" */
export function inputToDDMMYYYY(str) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str || '')) return '';
  const [y, m, d] = str.split('-');
  return `${d}-${m}-${y}`;
}

export function todayDDMMYYYY() {
  return toDDMMYYYY(new Date());
}

/** Shift a DD-MM-YYYY string by n days. */
export function addDays(ddmmyyyy, n) {
  const dt = fromDDMMYYYY(ddmmyyyy);
  if (!dt) return ddmmyyyy;
  dt.setDate(dt.getDate() + n);
  return toDDMMYYYY(dt);
}
export const nextDay = (d) => addDays(d, 1);
export const prevDay = (d) => addDays(d, -1);

/** Shift a date-input value by calendar days without converting midnight to UTC. */
export function addIsoDays(iso, n) {
  const day = inputToDDMMYYYY(iso);
  if (!fromDDMMYYYY(day)) return iso;
  return ddmmyyyyToInput(addDays(day, n));
}

/** Correctly handles 28 / 29 (leap) / 30 / 31 day months. */
export function daysInMonth(month /* 1-12 */, year) {
  return new Date(year, month, 0).getDate();
}
export function isLeapYear(year) {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** All DD-MM-YYYY keys of a month, in order. */
export function monthDateKeys(month, year) {
  const total = daysInMonth(month, year);
  const out = [];
  for (let d = 1; d <= total; d++) out.push(`${pad(d)}-${pad(month)}-${year}`);
  return out;
}

export function firstDayKey(month, year) {
  return `01-${pad(month)}-${year}`;
}
export function lastDayKey(month, year) {
  return `${pad(daysInMonth(month, year))}-${pad(month)}-${year}`;
}

export function monthLabel(month, year) {
  return `${MONTHS_EN[month - 1]} ${year}`;
}
export function monthLabelHi(month, year) {
  return `${MONTHS_HI[month - 1]} ${year}`;
}

/** Month/year of a DD-MM-YYYY key. */
export function monthYearOf(ddmmyyyy) {
  const dt = fromDDMMYYYY(ddmmyyyy);
  return dt ? { month: dt.getMonth() + 1, year: dt.getFullYear() } : null;
}

/** Opening month is the reported month; closing is normally next month's 1st. */
export function monthlyReportPeriod(openDate, closeDate) {
  const my = monthYearOf(openDate) || monthYearOf(prevDay(closeDate));
  if (!my) throw new Error('Monthly report dates are invalid.');
  return {...my, days:daysInMonth(my.month,my.year), keys:monthDateKeys(my.month,my.year),
    fileMonth:`${pad(my.month)}-${my.year}`, label:monthLabel(my.month,my.year)};
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const WEEKDAYS_HI = ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'];

export function weekday(ddmmyyyy) {
  const dt = fromDDMMYYYY(ddmmyyyy);
  return dt ? WEEKDAYS[dt.getDay()] : '';
}
export function weekdayHi(ddmmyyyy) {
  const dt = fromDDMMYYYY(ddmmyyyy);
  return dt ? WEEKDAYS_HI[dt.getDay()] : '';
}

export function prettyDate(ddmmyyyy) {
  const w = weekday(ddmmyyyy);
  return w ? `${ddmmyyyy} (${w})` : ddmmyyyy;
}

/** Sort helper for DD-MM-YYYY keys (chronological). */
export function compareDateKeys(a, b) {
  const A = a.split('-').reverse().join('');
  const B = b.split('-').reverse().join('');
  return A < B ? -1 : A > B ? 1 : 0;
}

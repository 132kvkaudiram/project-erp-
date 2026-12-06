// Monthly extrema from operator-reviewed ERP history. No OCR/network call.
export const ERP_MONTH_LOAD_POINTS = {
  goyal_edibles: ['P39', 'P40', 'P41'], bansgaon_tehsil: ['P42', 'P43', 'P44'],
  gajpur: ['P32', 'P33', 'P34'], bansgaon_1st: ['P54', 'P55', 'P56'],
  unwal: ['P51', 'P52', 'P53'],
  // Station owner confirmed: legacy ERP 10MVA = 1st; legacy 8MVA = 2nd.
  '10mva_1st': ['P29', 'P30', 'P31'], '10mva_2nd': ['P48', 'P49', 'P50'],
};
const voltagePoints = { kv132: ['P13', 'P61', 'P62', 'P03', 'P08', 'P12'], kv33: ['P28', 'P38'] };
const pad = n => String(n).padStart(2, '0');
const number = cell => {
  const raw = cell && typeof cell === 'object' ? cell.v : cell;
  return raw !== null && raw !== undefined && /^\d+(?:\.\d+)?$/.test(String(raw).trim()) ? Number(raw) : null;
};
export const reviewedErpHours = set => [...new Set((set.reviewedHours ?? set.hours ?? []).map(Number).filter(h => Number.isInteger(h) && h >= 1 && h <= 24))].sort((a,b) => a-b);

function readings(row, points, min, max) {
  const found = points.map(point => ({ point, cell: row?.[point], value: number(row?.[point]) }))
    .filter(r => r.value !== null && r.value >= min && r.value <= max);
  // Generated companion phases must not create a new maximum/minimum.
  const actual = found.filter(r => !r.cell?.estimated && (r.cell?.observed || r.cell?.s === 'manual' || r.cell?.source === 'operator-approved'));
  if (actual.length) return actual;
  // Old grids did not tag generated ±1 companions. Their first point is the anchor.
  const anchor = found.find(r => r.point === points[0] && !r.cell?.estimated);
  if (anchor) return [anchor];
  const known = found.filter(r => !r.cell?.estimated && r.cell?.gridReviewed);
  if (known.length) return known;
  // Approved estimates remain usable, visibly identified in provenance.
  return found.filter(r => r.cell?.estimated).slice(0, 1);
}

export function summarizeErpMonth(key, sets, now = new Date(), historyId = '') {
  if (!/^(0[1-9]|1[0-2])-\d{4}$/.test(key)) throw Error('महीना सही चुनें।');
  const [month, year] = key.split('-').map(Number), totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(p => [p.type,p.value]));
  const order = year * 12 + month, currentOrder = +parts.year * 12 + +parts.month;
  const closed = order < currentOrder, expectedDays = closed ? totalDays : order === currentOrder ? +parts.day : 0;
  const dates = Array.from({ length: totalDays }, (_,i) => `${year}-${pad(month)}-${pad(i+1)}`);
  const byDate = new Map();
  for (const set of sets || []) {
    if (!dates.includes(set?.date)) continue;
    if (!byDate.has(set.date) || Number(set.updatedAt || 0) >= Number(byDate.get(set.date).updatedAt || 0)) byDate.set(set.date, set);
  }
  const result = { maxLoad: {}, voltage: {} }, counts = {}, missingHours = [], missingDates = [];
  let savedHours = 0, expectedHours = 0, estimatedHours = 0;
  function update(section, id, reading, date, hour, minimum = false) {
    if (!reading) return;
    counts[id] = (counts[id] || 0) + 1;
    const field = section === 'maxLoad' ? 'load' : 'value', old = result[section][id];
    if (old && !(minimum ? reading.value < +old[field] : reading.value > +old[field])) return;
    result[section][id] = { [field]: String(reading.value), date: date.split('-').reverse().join('-'), time: `${pad(hour)}:00`,
      source: 'erp-logsheet', historyId, sourceDate: date, sourceHour: hour, point: reading.point,
      estimated: !!reading.cell?.estimated, manual: false };
  }
  for (const date of dates) {
    const day = +date.slice(8), due = day <= expectedDays ? (closed || day < +parts.day ? 24 : +parts.hour) : 0;
    expectedHours += due;
    const set = byDate.get(date), hours = set ? reviewedErpHours(set) : [];
    const available = hours.filter(hour => set.grid?.[hour]);
    if (due && !available.length) missingDates.push(date.split('-').reverse().join('-'));
    const absent = Array.from({ length: due }, (_,i) => i+1).filter(hour => !available.includes(hour));
    if (absent.length) missingHours.push({ date: date.split('-').reverse().join('-'), hours: absent });
    for (const hour of available) {
      if (!closed && (day > +parts.day || hour > due)) continue;
      savedHours++;
      const row = set.grid[hour]; let estimated = false;
      for (const [id,points] of Object.entries(ERP_MONTH_LOAD_POINTS)) {
        const values = readings(row, points, 0, 1200).sort((a,b) => b.value-a.value);
        update('maxLoad', id, values[0], date, hour); estimated ||= !!values[0]?.cell?.estimated;
      }
      for (const [bus,points] of Object.entries(voltagePoints)) {
        // Outage zero is not an operating bus minimum. Do not invent a voltage.
        const values = readings(row, points, bus === 'kv132' ? 100 : 25, bus === 'kv132' ? 160 : 42).sort((a,b) => a.value-b.value);
        update('voltage', `${bus}_min`, values[0], date, hour, true);
        update('voltage', `${bus}_max`, values.at(-1), date, hour);
        estimated ||= values.some(v => v.cell?.estimated);
      }
      if (estimated) estimatedHours++;
    }
  }
  const missingReadings = [...Object.keys(ERP_MONTH_LOAD_POINTS), 'kv132_max', 'kv33_max']
    .filter(id => (counts[id] || 0) < savedHours).map(id => ({ id, hours: savedHours - (counts[id] || 0) }));
  return { ...result, coverage: { key, closed, totalDays, expectedHours, savedHours, estimatedHours,
    savedDays: dates.filter(d => reviewedErpHours(byDate.get(d) || {}).some(h => byDate.get(d)?.grid?.[h])).length,
    missingDates, missingHours, missingReadings, complete: closed && savedHours === expectedHours && !missingReadings.length,
    historyId, hourlySamples: true, localHistory: true } };
}

export function mergeErpMonthExtrema(record, summary) {
  const next = structuredClone(record);
  for (const section of ['maxLoad', 'voltage']) {
    next[section] ||= {};
    const field = section === 'maxLoad' ? 'load' : 'value';
    const ids = new Set([...Object.keys(next[section]), ...Object.keys(summary[section])]);
    for (const id of ids) {
      const old = next[section][id], fresh = summary[section][id];
      if (old?.manual || (old?.source !== 'erp-logsheet' && [field,'date','time'].some(k => String(old?.[k] ?? '') !== ''))) continue;
      // Recompute own history (including corrections/deletions). Other phones
      // may have only a partial local history; never shrink their saved bound.
      if (old?.source === 'erp-logsheet' && old.historyId !== summary.coverage.historyId) {
        if (!fresh || (id.endsWith('_min') ? +old[field] <= +fresh[field] : +old[field] >= +fresh[field])) continue;
      }
      next[section][id] = fresh || { [field]: '', date: '', time: '' };
    }
  }
  next.erpCoverage = summary.coverage;
  return next;
}

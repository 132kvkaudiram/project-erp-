import {ERP_HOURLY_POINTS, ERP_EQ_BY_NUM, ERP_CONSTANT_DEFAULTS, hourLabel} from './erpTemplate.js';

// This is a read-only coverage report, not an OCR repair or approval pass.
// Use the current SAP template so removed/legacy points never count as gaps.
export function erpReadingValue(cell) {
  const value = cell && typeof cell === 'object' ? cell.v : cell;
  return value === null || value === undefined ? '' : String(value).trim();
}

function missingReason(cell, hasAnyReading) {
  if (typeof cell?.reason === 'string' && cell.reason.trim()) return cell.reason.trim();
  if (cell?.s === 'manual' || cell?.source === 'manual') return 'मैनुअल खाने में अभी कोई अंक नहीं भरा है।';
  if (!hasAnyReading) return 'इस घंटे की कोई reading नहीं भरी गई है।';
  return 'इस खाने का अंक OCR से नहीं मिला या अभी नहीं भरा गया। फोटो और ग्रिड जाँचें।';
}

/** True empty SAP readings, grouped by selected whole hour. Nonempty accepted
 * estimates/suspected values and valid zero remain filled, regardless of status.
 * Existing export constants are counted only for a nonempty hour, exactly as
 * withErpConstants does. No reading, approval or source grid is changed. */
export function collectErpMissingReadings(grid, hours) {
  const points = ERP_HOURLY_POINTS.filter(point => point.active !== false && point.required !== false);
  const selected = [...new Set((hours || []).map(Number).filter(hour => Number.isInteger(hour) && hour >= 1 && hour <= 24))].sort((a,b) => a-b);
  const summary = {groups:[], total:0, expected:selected.length * points.length, filled:0, autoConstants:0};
  for (const hour of selected) {
    const row = grid?.[hour] || {};
    const hasAnyReading = points.some(point => erpReadingValue(row[point.key]) !== '');
    const readings = [];
    for (const point of points) {
      if (erpReadingValue(row[point.key]) !== '') {
        summary.filled++;
        continue;
      }
      if (hasAnyReading && Object.hasOwn(ERP_CONSTANT_DEFAULTS, point.key)) {
        summary.filled++;
        summary.autoConstants++;
        continue;
      }
      readings.push({hour, key:point.key, eq:point.eq, equipment:ERP_EQ_BY_NUM[point.eq]?.desc || point.eq,
        reading:point.desc, mp:point.mp, reason:missingReason(row[point.key], hasAnyReading)});
    }
    if (readings.length) summary.groups.push({hour, label:hourLabel(hour), readings});
    summary.total += readings.length;
  }
  return summary;
}

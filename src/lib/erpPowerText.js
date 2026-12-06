import {transformerPowerReviewLimit} from './transformerPower.js';

// A comma in the transformer's small decimal load can be the decimal separator.
export function normalizeErpPowerText(raw) {
  if (typeof raw !== 'number' && typeof raw !== 'string') return '';
  const text = String(raw).trim().replace(/[०-९]/g, digit => '०१२३४५६७८९'.indexOf(digit));
  return /^\d+(?:[.,]\d+)?$/.test(text) ? text.replace(',', '.') : '';
}

export function readLegacyPhotoPower(key, raw) {
  const limit = transformerPowerReviewLimit(key);
  const text = normalizeErpPowerText(raw);
  if (!text || limit === null) return null;
  const value = Number(text);
  // The prompt requests quoted power readings to retain a written .0.
  if (value > limit || (value !== 0 && !text.includes('.'))) return null;
  return value;
}

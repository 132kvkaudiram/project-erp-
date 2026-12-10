import {reviewStationReadings,applyStationTemperatureEstimates} from '../config/erpStationRules.js';
import {reviewImpossibleMwOverMva,reviewTransformerPowerFromCurrent} from './transformerPower.js';
import {ERP_FEEDER_CURRENT_LIMITS,erpCurrentLimit} from './erpCurrentLimits.js';
import {ERP_CANONICAL_BY_KEY} from './erpTemplate.js';

// Physical order on the printed logsheet, including the Bansgaon/Unwal distinction.
const feeders = ['CUR_GOEL', 'CUR_TEHSIL', 'CUR_BASGAON', 'CUR_UNVAL', 'CUR_GAJPUR'];
const manual = cell => !!cell?.operatorApproval || ['edited', 'operator-approved', 'manual'].includes(cell?.status) || cell?.s === 'manual';
function numberOnPaper(value,key) {
  const text = String(value ?? '').trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));
  const normalized = /^CUR_/.test(key) && /^-?\d{1,3}(?:,\d{3})+$/.test(text) ? text.replace(/,/g,'') : text.replace(',', '.');
  return /^-?\d+(?:\.\d+)?$/.test(normalized) && Number.isFinite(Number(normalized)) ? Number(normalized) : null;
}

// Recover literal candidates even when a first-pass format/range check blanked
// the field. Never feed a formula suggestion or invented companion into this check.
function observedNumbers(cell) {
  if (manual(cell)) return [];
  const raw = (Array.isArray(cell.evidence) ? cell.evidence : []).map(e => numberOnPaper(e.text,cell.key)).filter(n => n !== null);
  if (raw.length) return raw;
  const literal = numberOnPaper(cell.rawOcrValue ?? cell.photoCandidate,cell.key);
  if (literal !== null) return [literal];
  if (cell.temperatureEstimate || cell.mvaEstimate || cell.powerEstimate || cell.estimated) return [];
  const value = numberOnPaper(cell.value ?? cell.v,cell.key);
  // Older checkpoints can retain just the original rejected number in the
  // suggested field. Only statuses known to store a literal reading qualify.
  if(value === null && ['current-limit-review','station-voltage','station-load-ratio','station-current-ratio','station-temperature'].includes(cell.status)){
    const original=numberOnPaper(cell.suggested,cell.key);
    return original===null?[]:[original];
  }
  return value === null ? [] : [value];
}

export function assessErpShift(readings) {
  const hours = new Map(), errors = [], warnings = [];
  for (const cell of readings || []) {
    const values = observedNumbers(cell);
    if (!values.length) continue;
    const row = hours.get(cell.hour) || new Map();
    hours.set(cell.hour, row);
    row.set(cell.key,[...(row.get(cell.key)||[]),...values]);
  }
  for(const [hour,row] of hours)for(const [key,values] of row){
    // One observation per feeder and hour in the block score, even when all
    // three phases were read. Check every observed phase against the hard bounds.
    const sorted = [...values].sort((a,b) => a-b);
    row.set(key, sorted[Math.floor(sorted.length / 2)]);
    const limit = erpCurrentLimit(key,ERP_CANONICAL_BY_KEY[key]?.kind);
    const bad = values.find(n => limit !== null && (n < 0 || n > limit));
    if (bad !== undefined) errors.push({id:`limit:${hour}:${key}`, hour,key,
      reason:`${hour}:00 · ${key} ${bad} A, सीमा ${limit} A। तीनों फेज़ और कॉलम जाँचें।`});
    const voltage = key === 'V132' ? values.find(n => n < 80 || n > 160) : undefined;
    if (voltage !== undefined) errors.push({id:`v132:${hour}`,hour,key,
      reason:`${hour}:00 · 132 kV के बॉक्स में ${voltage} पढ़ा गया। वोल्टेज कॉलम जाँचें।`});
  }
  for (const [hour, row] of hours) {
    for (const tf of ['TF1','TF2']) {
      const mw = row.get('LOAD_' + tf), mva = row.get('MVA_' + tf);
      if (mw !== undefined && mva !== undefined && mw > mva * 1.05 + 1e-9) errors.push({
        id:`mwmva:${hour}:${tf}`,hour,key:'LOAD_' + tf,reason:`${hour}:00 · ${tf} के MW ${mw} और MVA ${mva} वाले खाने जाँचें।`});
    }
    for(const [prefix,unit] of [['LOAD','MW'],['MVA','MVA']]){
      const key=prefix+'_TF1',first=row.get(key),second=row.get(prefix+'_TF2');
      if(first !== undefined && first > 0 && second > 0 && Math.abs(first / second - 2) > .35 + 1e-9)
        warnings.push({id:`tfdouble:${hour}:${prefix}`,hour,key,reason:`${hour}:00 · 63/40 MVA T/F के ${unit} का अनुपात ${(first/second).toFixed(2)} है। दोनों रीडिंग जाँचें।`});
    }
  }
  for (const direction of [-1,1]) {
    let base = 0, shifted = 0, total = 0;
    for (const row of hours.values()) for (let i=0; i<feeders.length; i++) {
      const neighbor = feeders[i+direction], key = feeders[i], value = row.get(key);
      if (!neighbor || value === undefined || value < 0) continue;
      total++;
      if (value <= ERP_FEEDER_CURRENT_LIMITS[key]) base++;
      if (value <= ERP_FEEDER_CURRENT_LIMITS[neighbor]) shifted++;
    }
    if (total >= 6 && (shifted-base)/total > .18) {
      errors.push({id:'feeder-block-shift',direction,base:base/total,shifted:shifted/total,total,
        reason:'करंट का क्रम पड़ोसी फीडरों की सीमा से अधिक मेल खाता है। फीडर की हेडिंग और कॉलम जाँचें।'});
      break;
    }
  }
  return {ok:errors.length===0,errors,warnings};
}

/*
 * One deterministic value gate for every ERP OCR route.
 *
 * The OCR provider is allowed to return a candidate, but a candidate that
 * contradicts a station rule must stay in review.  The gate intentionally
 * keeps the original candidate in `suggested`/`photoCandidate` and clears
 * `value`, so a caller cannot accidentally write it to the SAP text file.
 * Manual edits and explicit operator approvals are preserved by the rules
 * used below.
 */
export function applyErpValueGate(readings) {
  const source = Array.isArray(readings) ? readings : [];
  const checked = applyStationTemperatureEstimates(
    reviewStationReadings(
      reviewTransformerPowerFromCurrent(
        reviewImpossibleMwOverMva(source),
      ),
    ),
  );
  const reviewStatuses = new Set([
    'current-limit-review',
    'station-voltage',
    'low-voltage-review',
    'station-temperature',
    'temperature-gap-review',
    'station-load-ratio',
    'station-current-ratio',
    'transformer-power-column-review',
    'transformer-power-current-review',
    'mva-estimate-range',
  ]);
  const issues = checked
    .filter(cell => reviewStatuses.has(cell.status))
    .map(cell => ({
      hour: cell.hour,
      key: cell.key,
      status: cell.status,
      suggested: cell.suggested ?? cell.photoCandidate ?? '',
      reason: cell.reason || 'इस reading को फोटो से जाँचें।',
    }));
  return { readings: checked, issues };
}

export function erpValueGateWarnings(issues, limit = 8) {
  return (issues || []).slice(0, limit).map(issue => {
    const at = issue.hour === undefined ? '' : `घंटा ${issue.hour}: `;
    const value = issue.suggested === '' ? '' : ` (${issue.suggested})`;
    return `${at}${issue.key}${value} — ${issue.reason}`;
  });
}

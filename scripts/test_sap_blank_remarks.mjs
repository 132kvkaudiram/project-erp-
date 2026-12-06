import assert from 'node:assert/strict';
import { buildErpText } from '../src/lib/erpTemplate.js';

const grid = {
  1: {
    P01: '90',
    P02: '138',
  },
};
const provenance = {
  1: {
    P01: { estimated: true, referencePhase: 'B', phaseEstimateTolerance: 3, operatorApproval: true },
    P02: { temperatureEstimate: { referenceKey: 'OIL_TF1', referenceValue: 50, delta: 3 }, estimated: true },
  },
};

// The local/non-SAP representation may retain provenance for operator review.
const review = buildErpText('2026-11-13', grid, { hours: [1], provenance });
assert.match(review.text, /Estimated from B phase/);

// The SAP wire representation must never carry internal estimates, approvals,
// marker notes, or any other OCR provenance in its Remarks column.
const sap = buildErpText('2026-11-13', grid, { hours: [1], sapLegacy: true, provenance });
const rows = sap.text.trimEnd().split(/\r?\n/).slice(1).map(line => line.split('\t'));
assert(rows.length > 0);
assert(rows.every(cols => cols.length === 11), 'SAP rows must use the 11-column WebGUI wire format');
assert(rows.every(cols => cols[9] === ''), 'SAP Remarks column must be empty for every row');
assert(!sap.text.includes('Estimated from'));
assert(!sap.text.includes('Operator approved'));

console.log(`PASS: ${rows.length} SAP rows have a blank Remarks column; local review retains provenance.`);

// APPSAVY-BRIDGE-1 — mapping + formatting contracts for the 3rd-party
// government outage app entry helper. Run from extracted/ root:
//   node --experimental-loader ./scripts/extensionless-loader.mjs scripts/test_appsavy_bridge.mjs
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  APPSAVY_HIERARCHY,
  APPSAVY_OUTAGE_TYPES,
  mapOutageType,
  formatAppSavyDate,
  formatAppSavyTime,
  splitDuration,
  buildAppSavySteps,
  buildRestorationNote,
  buildAppSavyText,
  pushRemarkText,
  pushRestorationRemark,
} from '../src/lib/appsavyBridge.js';

let pass = 0, fail = 0;
function check(name, cond, extra = '') {
  if (cond) { pass++; console.log('  ✓', name); }
  else { fail++; console.log('  ✗', name, extra); }
}

console.log('\n── F1: outage-type mapping (our fault model → AppSavy enum) ──');
check('oc → Tripping', mapOutageType({ faultType: 'oc' }) === 'Tripping');
check('ef → Tripping', mapOutageType({ faultType: 'ef' }) === 'Tripping');
check('ocef → Tripping', mapOutageType({ faultType: 'ocef' }) === 'Tripping');
check('★ T80: ufr → Tripping (UFR trip portal पर भी trip ही)', mapOutageType({ faultType: 'ufr' }) === 'Tripping');
check('sd → Shutdown/Breakdown(Distribution)',
  mapOutageType({ faultType: 'sd' }) === 'Shutdown/Breakdown(Distribution)');
check('bd → Shutdown/Breakdown(Distribution)',
  mapOutageType({ faultType: 'bd' }) === 'Shutdown/Breakdown(Distribution)');
check('sd + "(T)" remark → Shutdown/Breakdown(Transmission) (2.jpg Trans End grammar)',
  mapOutageType({ faultType: 'sd', remark: 'S/D taken by JE Amrendar Kr. Yadav (T)' }) ===
    'Shutdown/Breakdown(Transmission)');
check('bdsd + "(T)" remark → Transmission variant',
  mapOutageType({ faultType: 'bdsd', remark: 'B/D+S/D (T)' }) === 'Shutdown/Breakdown(Transmission)');
check('roasting → Scheduled Rostering',
  mapOutageType({ faultType: 'roasting' }) === 'Scheduled Rostering');
check('outageType Emergency Rostering wins over faultType',
  mapOutageType({ faultType: 'oc', outageType: 'Emergency Rostering' }) === 'Emergency Rostering');
check('outageType Scheduled Rostering wins over faultType',
  mapOutageType({ faultType: 'sd', outageType: 'Scheduled Rostering' }) === 'Scheduled Rostering');
check('cap-bank event → null (never entered in AppSavy)',
  mapOutageType({ faultType: 'cap' }) === null &&
  mapOutageType({ isCapBank: true }) === null);
check('unknown class → null (operator decides)',
  mapOutageType({ faultType: '???', remark: 'xyz' }) === null);
check('every mapped value is a member of AppSavy\'s enum',
  ['oc', 'ef', 'ocef', 'sd', 'bd', 'bdsd', 'roasting', 'cap']
    .map((ft) => mapOutageType({ faultType: ft, remark: '' }))
    .filter(Boolean)
    .every((v) => APPSAVY_OUTAGE_TYPES.includes(v)));
check('hierarchy constants match the video walkthrough',
  APPSAVY_HIERARCHY.zone === 'TNE GORAKHPUR' &&
  APPSAVY_HIERARCHY.circle === 'ETC GORAKHPUR' &&
  APPSAVY_HIERARCHY.division === 'ETD-II GORAKHPUR' &&
  APPSAVY_HIERARCHY.substation === '132 KV KAURIRAM');

console.log('\n── F2: date / time / duration formatting (AppSavy pickers) ──');
check('date DD-MM-YYYY → dd-MMM-yyyy', formatAppSavyDate('03-09-2026') === '03-Sep-2026');
check('date January', formatAppSavyDate('01-01-2026') === '01-Jan-2026');
check('date December', formatAppSavyDate('31-12-2026') === '31-Dec-2026');
check('bad date passes through unchanged', formatAppSavyDate('n/a') === 'n/a');
check('10:18 → 10:18 AM (video example)', formatAppSavyTime('10:18') === '10:18 AM');
check('13:05 → 1:05 PM', formatAppSavyTime('13:05') === '1:05 PM');
check('00:45 → 12:45 AM (midnight)', formatAppSavyTime('00:45') === '12:45 AM');
check('12:00 → 12:00 PM (noon)', formatAppSavyTime('12:00') === '12:00 PM');
check('21:30 → 9:30 PM', formatAppSavyTime('21:30') === '9:30 PM');
check('duration 25 → 00h / 25m (video example)',
  JSON.stringify(splitDuration(25)) === JSON.stringify({ hour: '00', min: '25' }));
check('duration 125 → 02h / 05m',
  JSON.stringify(splitDuration(125)) === JSON.stringify({ hour: '02', min: '05' }));
check('duration 60 → 01h / 00m',
  JSON.stringify(splitDuration(60)) === JSON.stringify({ hour: '01', min: '00' }));
check('duration null/NaN → 00/00 (never crashes)',
  splitDuration(null).hour === '00' && splitDuration('x').min === '00');

console.log('\n── F3: step sequence mirrors AppSavy\'s form order ──');
const ev = {
  faultType: 'oc',
  feederName: '33 KV UNWAL',
  startTime: '10:18',
  endTime: '10:43',
  durationMins: 25,
  remark: 'OC flag distribution end',
};
const steps = buildAppSavySteps(ev, '03-09-2026');
check('12 steps in AppSavy field order',
  steps.length === 12 &&
  steps.map((s) => s.label).join('|') ===
    'Zone|Circle|Division|Transmission Substation|Outage Type|Outage Date|Outage Start Time|Duration (Hour)|Duration (Min)|Feeder Under Outage|Remarks|Save');
check('hierarchy rows are reference-only (copy=false)',
  steps.slice(0, 4).every((s) => s.copy === false));
check('field rows are copyable (copy=true)',
  steps.slice(4, 11).every((s) => s.copy === true));
check('values match the video example flow',
  steps[4].value === 'Tripping' &&
  steps[5].value === '03-Sep-2026' &&
  steps[6].value === '10:18 AM' &&
  steps[7].value === '00' &&
  steps[8].value === '25' &&
  steps[9].value === '33 KV UNWAL' &&
  steps[10].value === 'O/C Trip Dist End');
check('SHORT-REMARK (owner 05-Sep-2026): Remarks step carries the office code, verbatim rides in the note',
  steps[10].value === 'O/C Trip Dist End' &&
  String(steps[10].note || '').startsWith('मूल:'));
check('pushRemarkText: (T) event → "S/D taken by JE (T)"',
  pushRemarkText({ faultType: 'sd', remark: 'S/D taken by JE Amrendar Kr. Yadav (T)' }) === 'S/D taken by JE (T)');
check('pushRestorationRemark: dist → "Restored Dist End", transco → "Restored Transco End"',
  pushRestorationRemark({ faultType: 'sd' }) === 'Restored Dist End' &&
  pushRestorationRemark({ faultType: 'sd', restorationEnd: 'transco' }) === 'Restored Transco End');
check('cap-bank event → outage type row empty (operator decides)',
  buildAppSavySteps({ faultType: 'cap', isCapBank: true, runMins: 40 }, '03-09-2026')[4].value === '');

console.log('\n── F4: restoration + full-text export ──');
const rest = buildRestorationNote(ev);
check('restoration note uses the FEEDER RESTORATION ENTRY FORM',
  rest.form === 'FEEDER RESTORATION ENTRY FORM');
check('restoration carries hierarchy, feeder, end-time line',
  rest.steps[0].includes('132 KV KAURIRAM') &&
  rest.steps[1] === 'Feeder: 33 KV UNWAL' &&
  rest.steps[2] === 'Restoration time (सप्लाई वापसी): 10:43 AM');
check('no end time → no restoration note', buildRestorationNote({ endTime: null }) === null);

const txt = buildAppSavyText(ev, '03-09-2026');
check('full text has header + all copyable fields + restoration',
  txt.startsWith('AppSavy — Transmission Outage Entry') &&
  txt.includes('Outage Type: Tripping') &&
  txt.includes('Outage Date: 03-Sep-2026') &&
  txt.includes('Outage Start Time: 10:18 AM') &&
  txt.includes('Duration (Hour): 00') &&
  txt.includes('Duration (Min): 25') &&
  txt.includes('Feeder: 33 KV UNWAL') &&
  txt.includes('Restoration'));
check('full text skips the constant hierarchy rows (operator knows them)',
  !txt.includes('TNE GORAKHPUR'));

console.log('\n── F5: wiring — panel button + modal + scanDate ──');
const here = dirname(fileURLToPath(import.meta.url));
const panelSrc = readFileSync(join(here, '../src/components/RemarksEventsPanel.jsx'), 'utf8');
const modalSrc = readFileSync(join(here, '../src/components/AppSavyBridgeModal.jsx'), 'utf8');
const supplySrc = readFileSync(join(here, '../src/components/SupplyPosition.jsx'), 'utf8');
check('panel imports + renders the bridge modal',
  panelSrc.includes("import AppSavyBridgeModal from './AppSavyBridgeModal.jsx'") &&
  /bridgeEvent && \(\s*<AppSavyBridgeModal/.test(panelSrc));
check('panel 📱 button stops label-toggle propagation (checkbox untouched)',
  /setBridgeEvent\(ev\)/.test(panelSrc) &&
  /e\.preventDefault\(\); e\.stopPropagation\(\)/.test(panelSrc) &&
  panelSrc.includes('type="button"'));
check('panel accepts scanDate prop', panelSrc.includes('scanDate }) {') || panelSrc.includes('scanDate,'));
check('SupplyPosition passes scanDate into the panel',
  /<RemarksEventsPanel[^>]*scanDate=\{scanDate\}/s.test(supplySrc));
check('modal renders steps + copy-all + restoration block',
  modalSrc.includes('buildAppSavySteps') &&
  modalSrc.includes('buildAppSavyText') &&
  modalSrc.includes('buildRestorationNote'));
check('modal has clipboard fallback for older WebViews',
  modalSrc.includes('navigator.clipboard.writeText') &&
  modalSrc.includes('execCommand'));

console.log(`\n${pass}/${pass + fail} checks passed`);
process.exit(fail ? 1 : 0);

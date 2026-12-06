#!/usr/bin/env node
/* ============================================================
   OCR + SAP UPLOAD — End-to-End Script
   ------------------------------------------------------------
   1. Read logsheet photo → Gemini Flash Vision API → JSON grid
   2. Expand canonical grid → 60 P-key grid → build SAP .txt
   3. Upload .txt to SAP via Playwright (F4 method)
   ============================================================ */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─── Configuration ───────────────────────────────────────────
const IMAGE_PATH = process.env.IMAGE_PATH || 'C:\\Users\\Sandeep\\Desktop\\recent uploads\\IMG20261001171631.jpg';
const DATE_ISO   = process.env.DATE_ISO || '2026-09-30';   // sheet date (30th September 2026)
const HOURS      = Array.from({ length: 24 }, (_, i) => i + 1); // 1..24 full day

// SAP credentials
const SAP_URL    = process.env.SAP_URL || 'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui';
const SAP_USER   = process.env.SAP_USER || '4126_KARM';
const SAP_PASS   = process.env.SAP_PASS || 'Welcome@kauriram';
const SAP_CLIENT = process.env.SAP_CLIENT || '300';

// ★ T96: OCR अलग से test करने के लिए — `node scripts/ocr_and_upload.mjs --ocr-only`
// (या OCR_ONLY=1) से सिर्फ़ picture→grid→.txt बनता है, SAP upload नहीं चलता।
const OCR_ONLY = process.argv.includes('--ocr-only') || process.env.OCR_ONLY === '1';

// Gemini API keys — read from environment or local .env (never hardcoded)
const _envText = (() => { try { return fs.readFileSync(path.join(__dirname, '..', '.env'), 'utf8'); } catch { return ''; } })();
const _envVal = (k) => (process.env[k] || _envText.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] || '').trim();
const GEMINI_KEYS = [
  'GEMINI_PRIMARY_KEY',
  'GEMINI_PREMIUM_KEY_2',
  'GEMINI_PREMIUM_KEY_3',
  'GEMINI_GENERAL_KEY_4',
].map(_envVal).filter(Boolean);
if (!GEMINI_KEYS.length) {
  console.error('Missing GEMINI_* keys in environment or .env');
  process.exit(1);
}
/* ★ T105 FIX: 3.1-pro HTTP 404 मर चुका (13-Oct-2026 confirmed), 3.7
   deprecated — अब सिर्फ gemini-3.8-flash (इकलौता ज़िंदा model) */
const GEMINI_MODELS = ['gemini-3.8-flash'];

// ─── Import from existing codebase ──────────────────────────
// We'll inline the needed functions since the codebase uses ES modules
// intended for Vite/browser. For the script we replicate the core logic.

// ============================================================
// PART A: ERP TEMPLATE DATA (from erpTemplate.js)
// ============================================================

const ERP_EQUIPMENTS = [
  { num: '11138112', desc: '132kV S/C GOLA(220kV)-KAURIRAM',  floc: '132kV S/C GOLA(220kV)-KAURIRAM BAY' },
  { num: '11138113', desc: '132kV S/C BARAHUWA-KAURIRAM',     floc: '132kV S/C BARAHUWA-KAURIRAM BAY' },
  { num: '11138114', desc: '132kV TBC',                       floc: '132kV TBC BAY' },
  { num: '11138115', desc: '132kV BUS PT 1 RPH',              floc: '132 KV MAIN BUS' },
  { num: '11138124', desc: '132kV I/C-63MVA T/F 1',           floc: '132kV I/C-63MVA T/F 1 BAY' },
  { num: '11138125', desc: '132kV I/C-40MVA T/F 2',           floc: '132kV I/C-40MVA T/F 2 BAY' },
  { num: '11138126', desc: '132/33kV 63MVA T/F 1',            floc: '132kV I/C-63MVA T/F 1 BAY' },
  { num: '11138127', desc: '132/33kV 40MVA T/F 2',            floc: '132kV I/C-40MVA T/F 2 BAY' },
  { num: '11138132', desc: '33kV BUS PT BPH',                 floc: '33 KV MAIN BUS' },
  { num: '11138134', desc: '33kV I/C-10MVA T/F -I',           floc: '33kV I/C-10MVA T/F Ist BAY' },
  { num: '11138136', desc: '33kV GAJPUR',                      floc: '33kV GAJPUR BAY' },
  { num: '11138137', desc: '33kV CAP BNK',                     floc: '132kV KAURIRAM' },
  { num: '11138141', desc: '33kV GOEL',                        floc: '33kV GOEL BAY' },
  { num: '11138142', desc: '33kV BASGAON TEHSIL',             floc: '33kV BASGAON TEHSIL BAY' },
  { num: '11138145', desc: '33kV JACK BUS BAY 1',             floc: '33kV JACK BUS BAY' },
  { num: '11138146', desc: '33kV I/C-10MVA T/F -II',           floc: '33kV I/C-10MVA T/F -II  BAY' },
  { num: '11138148', desc: '33kV UNVAL',                       floc: '33kV UNVAL BAY' },
  { num: '11138149', desc: '33kV BASGAON',                     floc: '33kV BASGAON BAY' },
  { num: '11144373', desc: '110V DCDB',                        floc: '132kV KAURIRAM CONTROL ROOM' },
  { num: '11144374', desc: '110V BATTERY CHARGER',             floc: '132kV KAURIRAM CONTROL ROOM' },
];

const ERP_EQ_BY_NUM = Object.fromEntries(ERP_EQUIPMENTS.map(e => [e.num, e]));

const ERP_POINTS = [
  { key: 'P01', eq: '11138112', mp: '51272668', desc: 'Current B',                  kind: 'cur132', reader: '12000504' },
  { key: 'P02', eq: '11138112', mp: '51272666', desc: 'Current R',                  kind: 'cur132', reader: '12000504' },
  { key: 'P03', eq: '11138112', mp: '51272661', desc: 'Voltage Y-B',                 kind: 'volt132', reader: '12000504' },
  { key: 'P04', eq: '11138112', mp: '51272667', desc: 'Current Y',                  kind: 'cur132', reader: '12000504' },
  { key: 'P05', eq: '11138113', mp: '51272688', desc: 'Current B',                   kind: 'cur132', reader: '12000504' },
  { key: 'P06', eq: '11138113', mp: '51272686', desc: 'Current R',                  kind: 'cur132', reader: '12000504' },
  { key: 'P07', eq: '11138113', mp: '51272691', desc: 'Frequency',                  kind: 'freq',   reader: '11007624' },
  { key: 'P08', eq: '11138113', mp: '51272681', desc: 'Voltage Y-B',                 kind: 'volt132', reader: '12000504' },
  { key: 'P09', eq: '11138113', mp: '51272687', desc: 'Current Y',                  kind: 'cur132', reader: '12000504' },
  { key: 'P10', eq: '11138114', mp: '51272708', desc: 'Current B',                   kind: 'cur132', reader: '' },
  { key: 'P11', eq: '11138114', mp: '51272706', desc: 'Current R',                  kind: 'cur132', reader: '' },
  { key: 'P12', eq: '11138114', mp: '51272701', desc: 'Voltage Y-B',                 kind: 'volt132', reader: '' },
  { key: 'P13', eq: '11138115', mp: '51452538', desc: 'Voltage Value on C/R Panel', kind: 'crpanel', reader: '' },
  { key: 'P14', eq: '11138124', mp: '51272728', desc: 'Current B',                  kind: 'cur132', reader: '12000504' },
  { key: 'P15', eq: '11138124', mp: '51272726', desc: 'Current R',                  kind: 'cur132', reader: '12000504' },
  { key: 'P16', eq: '11138124', mp: '51272731', desc: 'Frequency',                  kind: 'freq',   reader: '12000504' },
  { key: 'P17', eq: '11138124', mp: '51272729', desc: 'Load',                       kind: 'load',   reader: '12000504' },
  { key: 'P18', eq: '11138124', mp: '51272727', desc: 'Current Y',                  kind: 'cur132', reader: '12000504' },
  { key: 'P19', eq: '11138125', mp: '51272748', desc: 'Current B',                  kind: 'cur132', reader: '12000504' },
  { key: 'P20', eq: '11138125', mp: '51272746', desc: 'Current R',                  kind: 'cur132', reader: '12000504' },
  { key: 'P21', eq: '11138125', mp: '51272751', desc: 'Frequency',                  kind: 'freq',   reader: '11007624' },
  { key: 'P22', eq: '11138125', mp: '51272749', desc: 'Load',                       kind: 'load',   reader: '12000504' },
  { key: 'P23', eq: '11138125', mp: '51272747', desc: 'Current Y',                  kind: 'cur132', reader: '12000504' },
  { key: 'P24', eq: '11138126', mp: '51517107', desc: 'T/F Oil temp.',              kind: 'oiltemp', reader: '12000504' },
  { key: 'P25', eq: '11138126', mp: '51517101', desc: 'T/F Winding temp HV',         kind: 'windtemp', reader: '11007624' },
  { key: 'P26', eq: '11138127', mp: '51517256', desc: 'T/F Oil temp.',              kind: 'oiltemp', reader: '12000504' },
  { key: 'P27', eq: '11138127', mp: '51517250', desc: 'T/F Winding temp HV',        kind: 'windtemp', reader: '' },
  { key: 'P28', eq: '11138132', mp: '51452830', desc: 'Voltage Value on C/R Panel', kind: 'crpanel33', reader: '' },
  { key: 'P29', eq: '11138134', mp: '51272808', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P30', eq: '11138134', mp: '51272806', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P31', eq: '11138134', mp: '51272807', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P32', eq: '11138136', mp: '51272848', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P33', eq: '11138136', mp: '51272846', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P34', eq: '11138136', mp: '51272847', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P35', eq: '11138137', mp: '51119353', desc: 'Current B',                  kind: 'cur33', reader: '' },
  { key: 'P36', eq: '11138137', mp: '51119351', desc: 'Current R',                  kind: 'cur33', reader: '' },
  { key: 'P37', eq: '11138137', mp: '51119352', desc: 'Current Y',                  kind: 'cur33', reader: '' },
  { key: 'P38', eq: '11138137', mp: '51119346', desc: 'Voltage Y-B',                kind: 'volt33', reader: '' },
  { key: 'P39', eq: '11138141', mp: '51272928', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P40', eq: '11138141', mp: '51272926', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P41', eq: '11138141', mp: '51272927', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P42', eq: '11138142', mp: '51272948', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P43', eq: '11138142', mp: '51272946', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P44', eq: '11138142', mp: '51272947', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P45', eq: '11138145', mp: '51273008', desc: 'Current B',                  kind: 'cur33', reader: '' },
  { key: 'P46', eq: '11138145', mp: '51273006', desc: 'Current R',                  kind: 'cur33', reader: '' },
  { key: 'P47', eq: '11138145', mp: '51273007', desc: 'Current Y',                  kind: 'cur33', reader: '' },
  { key: 'P48', eq: '11138146', mp: '51273028', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P49', eq: '11138146', mp: '51273026', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P50', eq: '11138146', mp: '51273027', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P51', eq: '11138148', mp: '51273068', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P52', eq: '11138148', mp: '51273066', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P53', eq: '11138148', mp: '51273067', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P54', eq: '11138149', mp: '51273088', desc: 'Current B',                  kind: 'cur33', reader: '12000504' },
  { key: 'P55', eq: '11138149', mp: '51273086', desc: 'Current R',                  kind: 'cur33', reader: '12000504' },
  { key: 'P56', eq: '11138149', mp: '51273087', desc: 'Current Y',                  kind: 'cur33', reader: '12000504' },
  { key: 'P57', eq: '11144373', mp: '51295885', desc: 'Current',                    kind: 'dci',    reader: '' },
  { key: 'P58', eq: '11144373', mp: '51295884', desc: 'Voltage -ve to E',           kind: 'dcv',    reader: '' },
  { key: 'P59', eq: '11144373', mp: '51295883', desc: 'Voltage +ve to E',           kind: 'dcv',    reader: '' },
  { key: 'P60', eq: '11144374', mp: '51116184', desc: 'Battery charger Load Current', kind: 'chgcur', reader: '' },
];

const ERP_CANONICAL_READINGS = [
  { key: 'CUR_GOLA',    kind: 'cur132',   fill: ['P01', 'P02', 'P04'] },
  { key: 'V132',         kind: 'volt132',  fill: ['P03', 'P08', 'P12', 'P13'] },
  { key: 'CUR_TF1',     kind: 'cur132',   fill: ['P14', 'P15', 'P18'] },
  { key: 'LOAD_TF1',    kind: 'load',     fill: ['P17'] },
  { key: 'CUR_TF2',     kind: 'cur132',   fill: ['P19', 'P20', 'P23'] },
  { key: 'LOAD_TF2',    kind: 'load',     fill: ['P22'] },
  { key: 'OIL_TF1',     kind: 'oiltemp',  fill: ['P24'] },
  { key: 'WIND_TF1',    kind: 'windtemp', fill: ['P25'] },
  { key: 'OIL_TF2',     kind: 'oiltemp',  fill: ['P26'] },
  { key: 'WIND_TF2',    kind: 'windtemp', fill: ['P27'] },
  { key: 'V33_TF1',     kind: 'volt33',   fill: [] },
  { key: 'V33_TF2',     kind: 'volt33',   fill: [] },
  { key: 'V33',          kind: 'volt33',   fill: ['P28', 'P38'] },
  { key: 'CUR_TFI',     kind: 'cur33',    fill: ['P29', 'P30', 'P31'] },
  { key: 'CUR_GAJPUR',  kind: 'cur33',    fill: ['P32', 'P33', 'P34'] },
  { key: 'CUR_CAP',     kind: 'cur33',    fill: ['P35', 'P36', 'P37'] },
  { key: 'CUR_GOEL',    kind: 'cur33',    fill: ['P39', 'P40', 'P41'] },
  { key: 'CUR_TEHSIL',  kind: 'cur33',    fill: ['P42', 'P43', 'P44'] },
  { key: 'CUR_TFII',    kind: 'cur33',    fill: ['P48', 'P49', 'P50'] },
  { key: 'CUR_UNVAL',   kind: 'cur33',    fill: ['P51', 'P52', 'P53'] },
  { key: 'CUR_BASGAON', kind: 'cur33',    fill: ['P54', 'P55', 'P56'] },
  { key: 'DCV',          kind: 'dcv',      fill: ['P58', 'P59'] },
];

const ERP_CONSTANT_DEFAULTS = {
  P05: '0', P06: '0', P09: '0', P07: '50',
  P10: '0', P11: '0', P16: '50', P21: '50',
  P45: '0', P46: '0', P47: '0', P57: '3', P60: '5',
};

const ERP_HEADER = [
  'Equipment Number', 'Description of technical object',
  'Installed Functional Location Desc.', 'Measuring Point',
  'Description of Measuring Point',
  'Date of Measurement Format : (MM/DD/YYYY',
  'Time of Measurement: (HH:MM:SS) AM/PM',
  'Measurement Reading', 'Reading in Text (Eg: Silica Gel Reading)',
  'Remarks ( If any)', 'Reading taken by',
].join('\t');

// Load MW measuring points — integer only
const T76_LOAD_MPS = new Set(['51272729', '51272749']);

// ============================================================
// PART B: HELPER FUNCTIONS
// ============================================================

function formatErpDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso).trim());
  if (!m) return String(iso);
  return `${m[2]}-${m[3]}-${m[1]}`;
}

function formatErpTime(slot) {
  let s = Number(slot);
  if (!Number.isFinite(s)) return String(slot);
  s = ((s % 24) + 24) % 24;
  const h = Math.floor(s);
  const half = (s - h) >= 0.5;
  const ampm = h < 12 ? 'AM' : 'PM';
  let h12 = h % 12;
  if (h12 === 0) h12 = 12;
  return `${h12}.${half ? '30' : '00'}.00 ${ampm}`;
}

function hourLabel(slot) {
  const s = Number(slot) || 0;
  const h = Math.floor(s);
  const half = (s - h) >= 0.5;
  return String(h).padStart(2, '0') + (half ? ':30' : ':00');
}

function erpFilename(dateIso, hours) {
  const hs = (hours || []).slice().sort((a, b) => a - b).map(Number);
  const d = formatErpDate(dateIso);
  const dTxt = /^\d{2}-\d{2}-\d{4}$/.test(d) ? d : String(dateIso).replace(/-/g, '');
  if (!hs.length) return `LOGSHEET KAURIRAM ${dTxt}.txt`;
  const h1 = String(Math.floor(hs[0])).padStart(2, '0');
  const h2 = String(Math.floor(hs[hs.length - 1])).padStart(2, '0');
  return `LOGSHEET KAURIRAM ${h1} TO ${h2} HURS ${dTxt}.txt`;
}

function normalizeReaderId(raw) {
  const digits = String(raw == null ? '' : raw).replace(/\D/g, '');
  if (!digits) return '';
  return digits.slice(0, 8).padStart(8, '0');
}

function cellValue(v) {
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  if (!s || s.toLowerCase() === 'null') return '';
  const c = s.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(c) ? c : s;
}

function isZeroWord(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return false;
  if (/\d/.test(s) && /^-?[\d.,]+$/.test(s)) return false;
  const u = s.toUpperCase();
  if (/^[-\u2013\u2014.\s]*ON[-\u2013\u2014.\s]*$/.test(u)) return true;
  if (/^[-\u2013\u2014.\/\s]+$/.test(s)) return true;
  const c = u.replace(/[\s\u2215\/\-\u2013\u2014._]/g, '');
  return new Set([
    'BD', 'SD', 'TR', 'TRI', 'TRIP', 'TRIPPED', 'NIL', 'OFF',
    'DOWN', 'BREAK', 'BREAKDOWN', 'SHUT', 'SHUTDOWN', 'ZERO',
    'ISOLATED', 'CUT', 'BROKEN',
  ]).has(c);
}

const ERP_CURRENT_KEYS = new Set(
  ERP_POINTS.filter(p => p.kind === 'cur132' || p.kind === 'cur33').map(p => p.key)
);

// ============================================================
// PART C: OCR via Gemini Flash Vision API
// ============================================================

function buildOcrPrompt(hours) {
  const targetList = hours.map(h => `"${hourLabel(h)}"`).join(', ');
  const hourLabels = hours.map(s => {
    const h = Math.floor(s);
    if (h === 24 || h === 0) return '24-00 / 24:00 / 0-00 / 00:00 (the midnight row at the END of the day)';
    return `${h}-00 / ${String(h).padStart(2, '0')}:00`;
  }).join(' | ');

  const readingLines = ERP_CANONICAL_READINGS.map((r, i) =>
    `${String(i + 1).padStart(2, '0')}. ${r.key}`
  ).join('\n');

  return ''
    + 'TASK: Read the handwritten readings of a 132/33 kV substation DAILY LOG SHEET (Kauriram, UP) — ONE row per hour, into a JSON grid.\n\n'
    + 'ORIENTATION: the photo may be rotated 90° (taller than wide). First find the hour/TIME column — its cells carry printed hour labels (1-00, 2-00 … 24-00). Hours are ROWS running top→bottom (1 at the top, 24 = midnight at the bottom).\n'
    + `TARGET_HOURS: [${targetList}]\n`
    + '(the operator selected EXACTLY these times — this request wants ONLY this part of the sheet)\n\n'
    + 'RULE 0 — TIME COLUMN FIRST: Read the sheet\'s FIRST column — the hour / TIME column (leftmost; labels like 1-00, 2-00 … 24-00) — BEFORE reading any data.\n'
    + `(the time labels may be written as: ${hourLabels})\n\n`
    + 'RULE 1 — "-ON-" AND BLANK MEAN ZERO: a cell that contains "ON"/"-ON-"/"-", a dash, or nothing → 0. A column NOT in the photo → null.\n\n'
    + 'RULE 1b — BREAKDOWN WORDS MEAN ZERO: "B/D", "S/D", "TRIP", "BD", "SD", "NIL", "OFF" in current cells → 0.\n\n'
    + 'RULE 2 — R-Y-B PHASE CLONE, B-PHASE FIRST: read B-phase cell (cleanest), fallback to R then Y. Report value ONCE.\n\n'
    + 'RULE 3 — VOLTAGE CLONE: 132kV bus voltage is ONE value (≈132–140). 33kV likewise (≈32–35).\n\n'
    + 'RULE 4 — FIXED CONSTANTS — DO NOT READ: frequency, tap position, battery-charger load, DCDB voltage.\n\n'
    + 'PHYSICAL BLOCKS left→right:\n'
    + '  B01 TIME column\n'
    + '  B02 132kV BARHUA bay — skip (constant 0)\n'
    + '  B03 132kV GOLA bay → CUR_GOLA\n'
    + '  B04 132kV BUS-BAR Voltage → V132 (≈132–140)\n'
    + '  B05 63MVA T/F-1: TAP(skip) | WINDING→WIND_TF1 | 33kV V(≈33–35)→V33_TF1 | R|Y|B→CUR_TF1 | OIL→OIL_TF1 | MW→LOAD_TF1\n'
    + '  B06 40MVA T/F-2: same layout → WIND_TF2, V33_TF2, CUR_TF2, OIL_TF2, LOAD_TF2\n'
    + '  B07 33kV JACK BUS-I — skip (constant 0)\n'
    + '  B08 33kV GOEL → CUR_GOEL\n'
    + '  B09 33kV BANSGAON FEEDER — skip (usually blank)\n'
    + '  B10 33kV BANSGAON TEHSIL → CUR_TEHSIL\n'
    + '  B11 33kV BANSGAON GRAMIN → CUR_BASGAON\n'
    + '  B12 33kV UNVAL → CUR_UNVAL\n'
    + '  B13 33kV GAJPUR → CUR_GAJPUR\n'
    + '  B14 33kV JACK BUS-II — skip (constant 0)\n'
    + '  B15 33kV I/C-10MVA T/F-I → CUR_TFI\n'
    + '  B16 33kV I/C-10MVA T/F-II → CUR_TFII\n'
    + '  B17 DC battery voltage (≈60) → DCV\n'
    + '  Then 33kV CAPACITOR bank → CUR_CAP\n\n'
    + '  V33 = same as V33_TF1 (33kV bus voltage)\n\n'
    + `THE ${ERP_CANONICAL_READINGS.length} READINGS per hour:\n${readingLines}\n\n`
    + 'RULES:\n'
    + '1. Devanagari digits → 0-9. Keep decimals exact.\n'
    + '2. Values must respect range hints — far-out = misread.\n'
    + '3. Read ONLY the hourly grid. Ignore bottom tables.\n'
    + '4. NEVER invent. Not on sheet → null.\n'
    + '5. Handwriting confusion: 3 vs 8, 5 vs 8, 7 vs 2, 4 vs 9.\n\n'
    + 'OUTPUT: JSON ONLY, no markdown fences, no commentary. Shape:\n'
    + `{"SHEET_DATE":"DD-MM-YYYY","<hour>":{${ERP_CANONICAL_READINGS.map(r => `"${r.key}":<number|null>`).join(',')}}}\n`
    + 'SHEET_DATE = printed date on sheet header. Hour keys as plain numbers — "1" style; 24 = midnight.\n';
}

async function callGeminiVision(base64jpeg, prompt, apiKey, model, retries = 8) {
  const isAqKey = apiKey.startsWith('AQ.');
  const url = isAqKey
    ? `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`
    : `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
  const body = {
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: 'image/jpeg', data: base64jpeg } },
      ],
    }],
    generationConfig: {
      temperature: 0.0,
      responseMimeType: 'application/json',
      maxOutputTokens: 16384,
      thinkingConfig: { thinkingBudget: 0 },
    },
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(isAqKey ? { 'x-goog-api-key': apiKey } : {}),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120000),
      });

      if (resp.status === 503 || resp.status === 429) {
        const wait = Math.min(2000 * Math.pow(2, attempt), 30000);
        console.warn(`    ⏳ ${model} HTTP ${resp.status} — ${Math.round(wait/1000)}s रुककर retry #${attempt+1}...`);
        await new Promise(r => setTimeout(r, wait));
        continue;
      }

      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        throw new Error(`Gemini ${model} HTTP ${resp.status}: ${errText.slice(0, 200)}`);
      }

      const json = await resp.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!text) throw new Error(`Gemini ${model}: no text in response`);

      const tryParse = (s) => { try { return JSON.parse(s); } catch { return null; } };
      let obj = tryParse(String(text).trim());
      if (obj === null) {
        const fence = String(text).match(/```(?:json)?\s*([\s\S]*?)```/);
        if (fence) obj = tryParse(fence[1].trim());
      }
      if (obj === null) {
        const brace = String(text).match(/\{[\s\S]*\}/);
        if (brace) obj = tryParse(brace[0]);
      }
      if (obj === null) throw new Error(`Gemini ${model}: response was not usable JSON`);
      return obj;
    } catch (err) {
      if (attempt < retries && /fetch failed|ECONNRESET|ETIMEDOUT|socket hang up|forcibly closed/i.test(String(err?.message || err))) {
        const wait = Math.min(3000 * Math.pow(2, attempt), 30000);
        console.warn(`    ⏳ ${model} network error — ${Math.round(wait/1000)}s रुककर retry #${attempt+1}... (${String(err?.message||'').slice(0,60)})`);
        await new Promise(r => setTimeout(r, wait));
        continue;
      }
      throw err;
    }
  }
  throw new Error(`Gemini ${model}: ${retries+1} attempts all failed (503/network)`);
}

/** One Gemini model, PREMIUM-key-first (no quota for flash/pro), rotating
 *  to the remaining keys only on timeout / quota(429) / overload(503) /
 *  empty-grid — mirrors the app's buildGeminiAttemptList chain. */
async function callModelWithFallback(base64jpeg, prompt, model) {
  let lastErr = null;
  for (let k = 0; k < GEMINI_KEYS.length; k++) {
    try {
      const parsed = await callGeminiVision(base64jpeg, prompt, GEMINI_KEYS[k], model);
      const extracted = extractCanonicalGrid(parsed);
      if (extracted && extracted.filled > 0) return extracted;
      lastErr = new Error(`${model}: empty grid (${extracted?.filled || 0} values)`);
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '');
      // truly fatal — retrying another key can never fix these
      if (/invalid key|API key|permission|location is not supported|not available \(404\)/i.test(msg)) throw err;
      // AbortError (timeout), 429, 503, 500, generic 400, empty-grid → rotate key
    }
  }
  throw lastErr || new Error(`${model}: all keys failed`);
}

function extractCanonicalGrid(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  let src = parsed;
  if (parsed.grid) src = parsed.grid;
  if (parsed.readings) src = parsed.readings;

  const sheetDate = normalizeSheetDate(src.SHEET_DATE || parsed.SHEET_DATE);
  const canonKeys = new Set(ERP_CANONICAL_READINGS.map(r => r.key));
  const grid = {};
  let filled = 0;

  for (const [hk, cells] of Object.entries(src)) {
    if (!cells || typeof cells !== 'object') continue;
    const h = normalizeHour(hk);
    if (h === null) continue;
    const row = grid[h] || (grid[h] = {});
    for (const [rk, v] of Object.entries(cells)) {
      const key = String(rk).trim().toUpperCase();
      if (!canonKeys.has(key)) continue;
      const n = normalizeValue(v);
      if (n !== null) { row[key] = n; filled++; }
    }
  }

  return { grid, sheetDate, filled };
}

function normalizeHour(k) {
  const s = String(k).trim().replace(/\s+/g, '');
  const m = /^(\d{1,2})(?:[.:h\-]00)?$/.exec(s);
  if (!m) return null;
  let h = +m[1];
  if (h === 0) h = 24;
  return (h >= 1 && h <= 24) ? h : null;
}

function normalizeValue(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));
  if (!s || s.toLowerCase() === 'null' || s === '-') return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function normalizeSheetDate(raw) {
  const s = String(raw || '').trim();
  let m = /^(\d{2})[-.\/](\d{2})[-.\/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = /^(\d{4})[-.\/](\d{2})[-.\/](\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  return null;
}

// ============================================================
// PART D: EXPAND CANONICAL → 60-KEY GRID → BUILD SAP TEXT
// ============================================================

function expandCanonicalGrid(canonGrid) {
  const out = {};
  for (const [hStr, canon] of Object.entries(canonGrid || {})) {
    const h = Number(hStr);
    const row = {};
    for (const r of ERP_CANONICAL_READINGS) {
      const val = canon ? canon[r.key] : undefined;
      if (val === null || val === undefined) continue;
      for (const pk of r.fill) {
        row[pk] = String(val);
      }
    }
    // Add constants for hours that have data
    if (Object.keys(row).length > 0) {
      for (const [k, v] of Object.entries(ERP_CONSTANT_DEFAULTS)) {
        if (!(k in row)) row[k] = v;
      }
    }
    if (Object.keys(row).length) out[h] = row;
  }
  return out;
}

function buildErpText(dateIso, grid, hours) {
  const dateTxt = formatErpDate(dateIso);
  const lines = [ERP_HEADER];
  let rowCount = 0;

  for (const h of hours) {
    const cells = (grid && grid[h]) || {};
    const values = ERP_POINTS.map(p => {
      let v = cellValue(cells[p.key]);
      if (v !== '' && ERP_CURRENT_KEYS.has(p.key) && isZeroWord(v)) v = '0';
      return { p, v };
    });
    const filled = values.filter(x => x.v !== '');
    if (!filled.length) continue;

    for (const { p, v } of values) {
      if (v === '') continue;
      const eq = ERP_EQ_BY_NUM[p.eq];
      const reader = normalizeReaderId(p.reader || '');
      let reading = v;
      // Load MW → integer
      if (T76_LOAD_MPS.has(p.mp) && /^-?\d+\.\d+$/.test(reading)) {
        reading = String(Math.trunc(Number(reading)));
      }
      lines.push([
        eq.num, eq.desc, eq.floc, p.mp, p.desc,
        dateTxt, formatErpTime(h), reading,
        '', '', cellValue(reader),
      ].join('\t'));
      rowCount++;
    }
  }

  return { text: lines.join('\r\n') + '\r\n', rowCount };
}

// ============================================================
// PART E: SAP UPLOAD VIA PLAYWRIGHT
// ============================================================

async function uploadToSap(filePath) {
  const { chromium } = await import('playwright');

  console.log('\n═══════════════════════════════════════════════════');
  console.log('   SAP WEB GUI UPLOAD — Playwright Automation');
  console.log('═══════════════════════════════════════════════════');
  console.log(`  File: ${filePath}`);

  const browser = await chromium.launch({
    headless: false,
    args: ['--ignore-certificate-errors', '--no-sandbox', '--start-maximized'],
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: null });
  const page = await context.newPage();

  try {
    // STEP 1: LOGIN
    console.log('\n[1/6] Logging in...');
    await page.goto(SAP_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle').catch(() => {});

    const userInput = page.locator('#sap-user, input[name="sap-user"]').first();
    if (await userInput.isVisible({ timeout: 15000 }).catch(() => false)) {
      await userInput.fill(SAP_USER);
      const passInput = page.locator('#sap-password, input[type="password"]').first();
      await passInput.fill(SAP_PASS);
      const clientInput = page.locator('#sap-client, input[name="sap-client"]').first();
      if (await clientInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await clientInput.fill(SAP_CLIENT);
      }
      // SAP uses a div button, not input[type=submit]
      const logonBtn = page.locator('#LOGON_BUTTON, input[type="submit"], button:has-text("Log On")').first();
      if (await logonBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await logonBtn.click();
      } else {
        await passInput.press('Enter');
      }
      console.log('  ✓ Login submitted. Waiting 8s...');
      await page.waitForTimeout(8000);
    }

    // Handle Multiple Logon popup
    const popupBtn = page.locator('button:has-text("Continue"), button:has-text("Yes"), button:has-text("OK")').first();
    if (await popupBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      console.log('  Dismissing popup...');
      await popupBtn.click();
      await page.waitForTimeout(3000);
    }

    // STEP 2: NAVIGATE TO UPLOAD SCREEN
    console.log('\n[2/6] Navigating to upload screen...');

    async function dblclickMenuItem() {
      const strategies = [
        () => page.getByText('Measuring Point & Counter Reading', { exact: true }).first(),
        () => page.locator('span').filter({ hasText: /Measuring Point.*Counter Reading/ }).last(),
        () => page.locator('text=/Measuring Point.*Counter Reading/i').last(),
      ];
      for (const [i, strat] of strategies.entries()) {
        const el = strat();
        if (await el.isVisible({ timeout: 3000 }).catch(() => false)) {
          console.log(`  [S${i + 1}] Found menu item, double-clicking...`);
          await el.dblclick({ force: true });
          return true;
        }
      }
      // Coordinate fallback
      console.log('  [S4] Coordinate fallback: dblclick(234, 324)');
      await page.mouse.dblclick(234, 324);
      return true;
    }

    let uploadLoaded = false;
    for (let attempt = 1; attempt <= 3 && !uploadLoaded; attempt++) {
      console.log(`  Navigation attempt ${attempt}/3...`);
      await dblclickMenuItem();
      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(2000);
        const bodyText = await page.locator('body').innerText({ timeout: 2000 }).catch(() => '');
        if (/select upload file/i.test(bodyText) || /Program for Measuring/i.test(bodyText)) {
          uploadLoaded = true;
          console.log(`  ✓ Upload screen loaded! (attempt ${attempt}, ${(i + 1) * 2}s)`);
          break;
        }
      }
    }

    if (!uploadLoaded) {
      await page.screenshot({ path: path.join(__dirname, 'sap_nav_failed.png') });
      console.log('  ❌ Upload screen not found. Screenshot saved.');
      await page.waitForTimeout(60000);
      return { ok: false, error: 'Upload screen not found' };
    }

    // STEP 3: SELECT TEXT(TAB DELIMITED) FORMAT
    console.log('\n[3/6] Selecting "Text(TAB Delimited)"...');
    const tabFormat = page.getByText('Text(TAB Delimited)', { exact: false }).first();
    if (await tabFormat.isVisible({ timeout: 3000 }).catch(() => false)) {
      await tabFormat.click();
      console.log('  ✓ Clicked "Text(TAB Delimited)".');
    }

    // STEP 4: UPLOAD FILE (F4 method)
    console.log('\n[4/6] Uploading file via F4...');
    const inputField = page.locator('input[name="InputField"][title*="Local file"]').first();
    if (await inputField.isVisible({ timeout: 5000 }).catch(() => false)) {
      await inputField.click({ force: true });
    } else {
      await page.evaluate(() => {
        const el = document.getElementById('M0:46:::0:34');
        if (el) el.focus();
      });
    }
    await page.waitForTimeout(500);

    // Press F4 → SAP creates input[type="file"]
    await page.keyboard.press('F4');
    await page.waitForTimeout(3000);

    const fileInput = page.locator('input[type="file"]').first();
    let fileInputFound = false;
    for (let w = 0; w < 8; w++) {
      if (await fileInput.count() > 0) {
        fileInputFound = true;
        console.log(`  ✓ File input appeared! (${w + 1}s)`);
        break;
      }
      await page.waitForTimeout(1000);
    }

    if (fileInputFound) {
      await fileInput.setInputFiles(filePath);
      console.log(`  ✓ File injected: ${filePath}`);
      await page.waitForTimeout(1500);

      // Click confirm
      for (const sel of ['#webgui_filebrowser_open', '#webgui_filebrowser_upload', '#webgui_filebrowser_ok']) {
        const btn = page.locator(sel).first();
        if (await btn.count() > 0) {
          await btn.click({ force: true }).catch(() => {});
          console.log(`  ✓ Confirm: ${sel}`);
          break;
        }
      }
      await page.waitForTimeout(2000);
    } else {
      console.log('  ❌ File input did not appear after F4!');
      await page.screenshot({ path: path.join(__dirname, 'sap_no_file_input.png') });
    }

    // STEP 5: EXECUTE
    console.log('\n[5/6] Clicking Execute...');
    await page.waitForTimeout(3000);

    const execBtn = page.locator('div[id$="::btn[8]"]').first();
    /* ★ FIX (AGENTS.md): btn[8] render में 5s+ लग सकते हैं — पहले 8s तक
       retry करो; F8 backup CRITICAL बग है (double-press cancel कर देता है) */
    let execClicked = false;
    for (let retry = 0; retry < 4 && !execClicked; retry++) {
      if (await execBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await execBtn.click({ force: true });
        execClicked = true;
        console.log('  ✓ Execute clicked!');
      }
    }
    if (!execClicked) {
      /* btn[8] 8s में नहीं मिला — F8 last resort, BUT 3s guard delay
         ताकि अगर btn[8] ने background में click register कर लिया हो
         तो double-press न हो */
      await page.waitForTimeout(3000);
      await page.keyboard.press('F8');
      console.log('  ⚠ btn[8] not found — F8 fallback (with 3s guard delay)');
    }

    // STEP 6: WAIT FOR RESULT
    console.log('\n[6/6] Waiting for SAP result...');
    await page.waitForTimeout(5000);

    let processingDone = false;
    for (let w = 0; w < 150; w++) {
      await page.waitForTimeout(2000);
      const state = await page.evaluate(() => {
        const loadBox = document.getElementById('ur-loading-box');
        let isLoading = false;
        if (loadBox) {
          const style = window.getComputedStyle(loadBox);
          isLoading = loadBox.offsetWidth > 0 &&
                      style.display !== 'none' &&
                      style.visibility !== 'hidden' &&
                      parseFloat(style.opacity || '1') > 0.1;
        }
        const bodyText = document.body.innerText || '';
        const hasUploadForm = /select upload file/i.test(bodyText) && /Upload Mode/i.test(bodyText);
        return { isLoading, hasUploadForm, textLength: bodyText.length };
      });

      if (state.isLoading) {
        if (w % 5 === 0) console.log(`  ⏳ Processing... (${(w + 1) * 2}s)`);
        continue;
      }
      if (!state.hasUploadForm && state.textLength > 100) {
        processingDone = true;
        console.log(`  ✓ Done! (${(w + 1) * 2}s)`);
        break;
      }
      if (w > 30 && state.hasUploadForm && !state.isLoading) {
        console.log('  Upload form still showing after 60s — breaking.');
        break;
      }
    }

    // Capture result
    const bodyText = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
    if (processingDone || !/select upload file/i.test(bodyText)) {
      const lines = bodyText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      let successCount = 0, errorCount = 0;
      for (const line of lines) {
        if (/success|created|saved|document/i.test(line)) { successCount++; }
        else if (/error|fail|invalid|rejected/i.test(line)) { errorCount++; }
      }
      console.log(`\n  📊 Result: ${successCount} success, ${errorCount} errors`);
    }

    await page.screenshot({ path: path.join(__dirname, 'sap_final_result.png'), fullPage: true });
    console.log('  📸 Final screenshot saved.');

    console.log('\n✅ Upload complete! Browser stays open 60s...');
    await page.waitForTimeout(60000);
    return { ok: true };

  } catch (err) {
    console.error('\n❌ SAP ERROR:', err);
    await page.screenshot({ path: path.join(__dirname, 'sap_error.png') }).catch(() => {});
    return { ok: false, error: err.message };
  } finally {
    await browser.close();
  }
}

// ============================================================
// MAIN
// ============================================================

async function main() {
  console.log('═══════════════════════════════════════════════════');
  console.log('   OCR → SAP UPLOAD — End-to-End Pipeline');
  console.log('═══════════════════════════════════════════════════');
  console.log(`  Image: ${IMAGE_PATH}`);
  console.log(`  Date:  ${DATE_ISO}`);
  console.log(`  Hours: ${HOURS[0]}..${HOURS[HOURS.length - 1]} (${HOURS.length} slots)`);

  // ── Step 1: Read image + resize (★ FIX: raw ~1.5MB → resized ~200KB)
  console.log('\n[STEP 1] Reading image...');
  if (!fs.existsSync(IMAGE_PATH)) {
    console.error(`❌ Image not found: ${IMAGE_PATH}`);
    process.exit(1);
  }
  const imageBuffer = fs.readFileSync(IMAGE_PATH);
  const rawB64 = imageBuffer.toString('base64');
  console.log(`  ✓ Image loaded: ${(imageBuffer.length / 1024).toFixed(0)} KB (raw)`);

  // ★ FIX: Resize to 1600px long edge — 7-8× smaller upload,
  //   3-4× faster API response (matches app's prepErpImage)
  let base64jpeg = rawB64;
  try {
    const sharp = (await import('sharp')).default;
    const resized = await sharp(imageBuffer)
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .grayscale()           // OCR enhancement — same as app
      .sharpen({ sigma: 1 }) // unsharp mask
      .jpeg({ quality: 78 })
      .toBuffer();
    base64jpeg = resized.toString('base64');
    console.log(`  ✓ Resized: ${(resized.length / 1024).toFixed(0)} KB (${Math.round(100 - resized.length / imageBuffer.length * 100)}% smaller)`);
  } catch (e) {
    console.warn(`  ⚠ sharp resize failed (${e.message}) — using raw image (slower API calls)`);
  }

  // ── Step 2: OCR via Gemini (race 2 models — ★ FIX: only non-deprecated)
  console.log(`\n[STEP 2] Running OCR (${GEMINI_MODELS.length} Gemini models in parallel)...`);

  // Split hours into chunks of 6
  const CHUNK_SIZE = 6;
  const chunks = [];
  for (let i = 0; i < HOURS.length; i += CHUNK_SIZE) {
    chunks.push(HOURS.slice(i, i + CHUNK_SIZE));
  }
  console.log(`  Chunks: ${chunks.length} (${chunks.map(c => `${c[0]}-${c[c.length - 1]}`).join(', ')})`);

  const mergedCanonGrid = {};
  let totalFilled = 0;

  // ★ T96: चारों भाग अब PARALLEL चलते हैं (premium key पर quota नहीं —
  //   8 साथ-साथ vision calls ठीक हैं)। पहले sequential थे (4 × भाग-समय),
  //   और 3.1-pro अपने thinking-minute के साथ — दोनों मिलकर यही
  //   30-मिनट अटकन थी (pro अब thinkingConfig:0 से तुरंत JSON देता है)।
  const perChunk = chunks.map(async (chunk, ci) => {
    console.log(`  ── Chunk ${ci + 1}/${chunks.length} (hours ${chunk[0]}..${chunk[chunk.length - 1]}) शुरू ──`);
    const prompt = buildOcrPrompt(chunk);

    // दोनों models parallel; हर model premium-key-first + key-rotation
    const racers = GEMINI_MODELS.map((model) => callModelWithFallback(base64jpeg, prompt, model)
      .then(extracted => {
        console.log(`    ✓ Chunk ${ci + 1} ${model}: ${extracted?.filled || 0} values`);
        return { model, extracted };
      })
      .catch(err => {
        console.log(`    ✗ Chunk ${ci + 1} ${model}: ${String(err?.message || err).slice(0, 120)}`);
        return { model, extracted: null };
      }));

    const results = await Promise.allSettled(racers);
    const grids = results
      .filter(r => r.status === 'fulfilled' && r.value.extracted?.filled > 0)
      .map(r => r.value.extracted.grid);

    if (!grids.length) {
      console.log(`    ⚠ Chunk ${ci + 1} — कोई भी model नहीं पढ़ पाया!`);
      return null;
    }

    // Majority vote per cell
    const partial = {};
    for (const h of chunk) {
      const merged = {};
      for (const r of ERP_CANONICAL_READINGS) {
        const vals = grids
          .map(g => g[h]?.[r.key])
          .filter(v => v !== null && v !== undefined);
        if (!vals.length) continue;

        // Tally votes
        const tally = new Map();
        for (const v of vals) tally.set(v, (tally.get(v) || 0) + 1);
        const sorted = [...tally.entries()].sort((a, b) => b[1] - a[1]);
        merged[r.key] = sorted[0][0]; // majority value
      }
      if (Object.keys(merged).length > 0) {
        partial[h] = merged;
      }
    }

    console.log(`    → Chunk ${ci + 1} तैयार: ${Object.keys(partial).length} hours`);
    return partial;
  });

  const chunkResults = await Promise.all(perChunk);
  for (const partial of chunkResults) {
    if (!partial) continue;
    for (const [h, cells] of Object.entries(partial)) {
      mergedCanonGrid[h] = cells;
      totalFilled += Object.keys(cells).length;
    }
  }

  console.log(`\n  ✓ OCR complete: ${Object.keys(mergedCanonGrid).length} hours, ${totalFilled} total values`);

  // Print OCR summary
  console.log('\n  ── OCR Summary ──');
  for (const h of HOURS) {
    const row = mergedCanonGrid[h];
    if (!row) { console.log(`    ${hourLabel(h)}: (empty)`); continue; }
    const keys = Object.keys(row);
    const sample = keys.slice(0, 5).map(k => `${k}=${row[k]}`).join(', ');
    console.log(`    ${hourLabel(h)}: ${keys.length} values — ${sample}...`);
  }

  // ── Step 3: Expand canonical → 60-key grid ─────────────
  console.log('\n[STEP 3] Expanding canonical grid → 60 P-keys...');
  const fullGrid = expandCanonicalGrid(mergedCanonGrid);
  const filledHours = Object.keys(fullGrid).length;
  console.log(`  ✓ ${filledHours} hours with data`);

  // ── Step 4: Build SAP .txt file ─────────────────────────
  console.log('\n[STEP 4] Building SAP upload file...');
  const filename = erpFilename(DATE_ISO, HOURS);
  const { text, rowCount } = buildErpText(DATE_ISO, fullGrid, HOURS);
  console.log(`  ✓ ${rowCount} rows in "${filename}"`);

  // Save the file
  const outputPath = path.join('C:\\Users\\Sandeep\\Desktop', filename);
  fs.writeFileSync(outputPath, text, 'utf-8');
  console.log(`  ✓ Saved to: ${outputPath}`);

  // Also save in the project directory
  const projectPath = path.join(__dirname, '..', filename);
  fs.writeFileSync(projectPath, text, 'utf-8');
  console.log(`  ✓ Saved to: ${projectPath}`);

  if (rowCount === 0) {
    console.log('\n⚠ No readings extracted — OCR may have failed. Skipping SAP upload.');
    process.exit(1);
  }

  if (OCR_ONLY) {
    console.log('\n⏭ OCR_ONLY mode — SAP upload skipped (picture → grid → .txt done).');
    console.log('\n═══════════════════════════════════════════════════');
    console.log('   DONE (OCR)');
    console.log('═══════════════════════════════════════════════════');
    return;
  }

  // ── Step 5: Upload to SAP ──────────────────────────────
  console.log('\n[STEP 5] Uploading to SAP...');
  const result = await uploadToSap(outputPath);
  if (!result.ok) {
    console.log(`\n⚠ SAP upload issue: ${result.error || 'unknown'}`);
    console.log('  The .txt file has been saved. You can upload it manually.');
  }

  console.log('\n═══════════════════════════════════════════════════');
  console.log('   DONE');
  console.log('═══════════════════════════════════════════════════');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});

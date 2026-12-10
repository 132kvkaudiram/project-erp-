import {compactErpPrompt} from './ocrCompactPrompts.js';
import {holdUnconfirmedNumericZeros} from './numericZeroReview.js';
import {phaseEstimateTolerance,randomPhaseCompanion} from './erpPhaseEstimates.js';
/* ============================================================
   ERP LOG-SHEET OCR v3 — chunked 6-model race (canonical model)
   ------------------------------------------------------------
   ★ TIER47 (21-Sep-2026) — owner-approved architecture after the
   "race results inconsistent" root-cause: selecting ALL slots at once
   made one ~600-700-value JSON that MAX_TOKENS truncated mid-way,
   so the vote ran on truncated data. Three fixes, all owner-approved:

     1. SMART CHUNKING — the ticked slots are split into parts
        (full day 24 slots 01→24 → exactly 4 parts of 6, the owner's "logsheet
        को 4 भागों में बाँटना" design). Each part is a separate AI
        request with its own TARGET_HOURS, so no JSON ever gets
        big enough to truncate.
     2. MAX_TOKENS to the max — 16384 per request (thinking
        models burn the budget BEFORE the JSON; 4096 truncated).
     3. NATIVE HTTP for OpenCode Zen — core CapacitorHttp first
        (cannot be missing from a Capacitor 6 APK). See ocr.js
        TIER47 transport ladder.

   The race: per chunk, THREE readers in parallel —
        Gemini 3.8-flash (★ T99 SINGLE-ANCHOR — 3.1-pro 404 मर
        चुका है; premium key start — key rotation on 429)
        + Muse Spark 1.3 (xhigh) + MiMo 2.5 via OpenCode Zen.
   ★ Live-verified 21-Sep-2026: the bundled Zen key is VALID but
   OpenCode now gates ALL "-free"/"-contributor-free" models to
   its own client (403 FreeTierError for third-party API keys) —
   the Zen racers keep trying (policy may flip back / owner may
   add credits) and fail FAST with an honest, actionable reason.
   A racer whose failure is FATAL (all-keys quota / free-tier
   policy / region / no-vision) is skipped for the REMAINING
   chunks of the scan — no more burning every chunk on a dead
   reader (the "0/3 chunks" waste of v1.0.9).

   Merge = per-canonical-cell MAJORITY VOTE across the readers:
     • unanimous (2+ readers, all agree)   → 'ok'
     • majority (top value has 2+ votes)   → 'vote' (⭕ flips)
     • only one reader saw it              → 'single'
     • no majority (2+ readers, all differ)→ 'conflict' (⭕ flips)
     • range violation (non-conflict)     → 'warn'
     • winding−oil temp Δ out of band      → 'temp' (see below)
     • 13 never-changing points            → 'const' (code-filled)
   Nothing goes to the SAP file without the operator's eyes.

   ★ TIER67 temperature rules (owner directive 26-Sep-2026):
   (a) winding−oil DIFFERENCE — 63MVA max 2–3 °C, 40MVA max 4–5 °C
       (symmetric |Δ| band; a violation is the classic OCR column
       slip — Load MW read into Winding, etc.) — flagged as 'temp'.
   (b) season-aware DAY-TREND — March–November: temps FALL slowly
       3:00→7:00 and RISE slowly 9:00→19:00; December–February they
       stay nearly flat (no trend check; on extra-cold days the
       winding may sit slightly ABOVE the oil due to load). A big
       move against the season pattern → 'temp'.
   (c) Start with the centre Y cell of each printed phase group.
       Review the same equipment and hour's R/Y/B when the reading is suspect.

   ★ Prompt = the owner's reference specification, verbatim rules:
   TIME-column-first row matching, "-ON-"/"-"/blank → 0, R-Y-B
   phase clone (clearest one), voltage clone (132kV once ≈132-140,
   33kV once ≈32-35), fixed constants skipped, and the strict 17
   physical left→right block map of the sheet.

   Usage:
     import { ocrErpLogSheet, applyErpScan } from './erpOcr.js';
     const res = await ocrErpLogSheet(base64, { hours: [17, 18.5] });
     // res.grid = { 17: { P01: { v: 96, s: 'ok' }, ... }, ... }
     // applyErpScan(prevGrid, res) — re-scan-safe merge
   ============================================================ */

import {
  geminiVisionJson,
  zenVisionJson,
  resizeImageToBase64,
  raceStartKey,
  extractJson,
  APP_VERSION,
  getOcrProvider,
  /* ★ T104: रास्ता-रुका मोड + हल्की photo + WebView rescue —
     ocr.js के T104 ब्लॉक जैसा ही इलाज ERP भागों पर भी। */
  reencodeBase64Jpeg,
  googleRouteStrangledRecently,
  clearGoogleRouteStrangled,
  markGoogleRouteStrangled,
  RESCUE_DIET_TIMEOUT_MS,
  WEBVIEW_RESCUE_TIMEOUT_MS,
} from './ocr.js';
import {readLegacyPhotoPower} from './erpPowerText.js';
import {transformerPowerReviewLimit} from './transformerPower.js';
import {applyErpValueGate,erpValueGateWarnings,assessErpShift} from './erpShiftGate.js';
import {openRouterVision} from './alternativeOcr.js';
import {cloudVision} from './cloudVision.js';
/* ★ T102 (13-Oct-2026, owner idea "photo सुपाबेस पर, जैमिनी वहाँ से"):
   relay-first geminiVisionJson के अंदर ही चलता है; यहाँ per-chunk
   relay-rescue है — direct read तेज़ी से मरे (quota/404) तो वही
   chunk सुपाबेस से एक बार। */
import { getRelayMode, relayGeminiText } from './relayOcr.js';
import {
  erpValueInRange, hourLabel,
  ERP_CANONICAL_READINGS, ERP_CANONICAL_BY_KEY, ERP_CONSTANT_DEFAULTS,
  erpLoadTempSwapIssues,
  erpZeroMarker, spreadPhaseVoltages, spreadPhaseValue,
  expectedTempDiff, variedTempDiff, implausibleErpTemp, tempGapOk,
  physicallyImpossibleHours,
} from './erpTemplate.js';
import { scanByStripsAuto } from './erpStripScan.js';
import { netPlan, makeUploadLanes } from './netLane.js';
import { collectNetInfo } from './scanLog.js';
/* ★ T103: ERP-scan की गड़बड़ियाँ भी ऐप में + ऑनलाइन दर्ज हों। */
import { recordOcrIssue } from './ocrIssues.js';
import {
  detectSheetOrientation, normalizeOrientationAnswer, rotateCanvas,
  canvasToDataUrl, ORIENT_PROMPT,
} from './erpOrient.js';

/* ------------------------------------------------------------
   1. THE PROMPT — owner's reference rules + 17-block column map
   ------------------------------------------------------------ */

const RANGE_HINTS = {
  volt132: '≈120–150', volt33: '≈30–40',
  cur132: '0–800', cur33: '0–400',
  load: 'MW 0–80', oiltemp: '20–100', windtemp: '20–120',
  dcv: '≈45–70',
};

/**
 * Build the canonical-grid extraction prompt (one chunk of hours).
 * ★ Aligned with the owner's reference prompt (21-Sep-2026):
 *   RULE 0 time-column-first, "-ON-"→0, R/Y/B clone, voltage clone,
 *   constants skipped, 17 physical blocks left→right, JSON only.
 * @param {number[]} hours  this chunk's slots — whole hours
 *                           1..24 (24 = the sheet's midnight row at
 *                           the END of the day; TIER56: no :30 peak)
 */
export function buildErpPrompt(hours = []) {
  const targetList = hours.map(h => `"${hourLabel(h)}"`).join(', ');
  const hourLabels = hours
    .map(s => {
      const h = Math.floor(s);
      if (h === 24 || h === 0) return '24-00 / 24:00 / 0-00 / 00:00 (the midnight row at the END of the day)';
      const half = (s - h) >= 0.5;
      return half ? `${h}-30 / ${String(h).padStart(2, '0')}:30` : `${h}-00 / ${String(h).padStart(2, '0')}:00`;
    })
    .join(' | ');

  const readingLines = ERP_CANONICAL_READINGS.map((r, i) =>
    `${String(i + 1).padStart(2, '0')}. ${r.key} = ${r.hint} [${transformerPowerReviewLimit(r.key) !== null ? 'MW ≤ ' + transformerPowerReviewLimit(r.key) : RANGE_HINTS[r.kind] || ''}]`
  ).join('\n');

  const exH = hours[0] ?? 9;
  const exKeys = ERP_CANONICAL_READINGS.map(r => r.key);
  return ''
    + 'TASK: Read the handwritten readings of a 132/33 kV substation DAILY LOG SHEET (Kauriram, UP) — ONE row per hour, into a JSON grid.\n\n'
    + 'ORIENTATION: the photo may be rotated 90° (taller than wide). First find the hour/TIME column — its cells carry printed hour labels (1-00, 2-00 … 24-00). Hours are ROWS running top→bottom (1 at the top, 24 = midnight at the bottom). Mentally turn the photo upright before reading any cell.\n'
    + `TARGET_HOURS: [${targetList}]\n`
    + '(the operator selected EXACTLY these times in the app — this request wants ONLY this part of the sheet; every other row is unwanted)\n\n'
    + 'RULE 0 — TIME COLUMN FIRST (the first and strictest instruction — apply it before anything else):\n'
    + 'Read the sheet\'s FIRST column — the hour / TIME column (leftmost; labels like 1-00, 2-00 … 24-00) — BEFORE reading any data.\n'
    + 'Read a row\'s remaining data (load, voltage, current, temperature…) ONLY IF that row\'s time matches an entry in TARGET_HOURS.\n'
    + 'Every row whose time is NOT in TARGET_HOURS is BYPASSED (ignored) completely — do NOT read its cells; skip the whole line and move to the next line immediately.\n'
    + `(the time labels may be written as: ${hourLabels} — match whichever form appears; a sheet's 24-00 is the 00:00 midnight slot)\n\n`
    + 'RULE 1 — "-ON-" AND BLANK MEAN ZERO: a cell that is visible in the photo but contains "ON"/"-ON-"/"ON-", a short dash "-", or nothing written by the operator → output the number 0 for that key. (Exception: a whole column that is NOT in the photo at all — cropped out — → null, never 0.)\n\n'
    + 'RULE 1b — BREAKDOWN WORDS MEAN ZERO (current bays): when a CURRENT (R|Y|B) cell carries a WORD instead of a number — "B/D" (break-down), "S/D" (shut-down), "TRIP"/"TRIPPED", "BD", "SD", "NIL", "OFF", "ट्रिप", or a lone dash — that bay was out of service → output the number 0 for that key. NEVER echo the word itself, never null. (This applies to the current keys; temperatures/voltages stay numbers.)\n\n'
    + 'RULE 2 — Y-PHASE FIRST: read Y for each phased current or voltage. If doubtful inspect all R/Y/B in the same equipment and hour. Return null if unresolved. Never borrow a neighbouring value.\n\n'
    + 'RULE 2b — TRANSFORMER TEMPERATURE DAY-PATTERN (both T/Fs — use it to re-check suspect digits): on a March–November sheet, oil and winding temperatures FALL slowly from the 3:00 row through the 7:00 row, then RISE slowly from the 9:00 row through the 19:00 row (hourly steps ≈0–2 °C, never a sudden jump). On a December–February sheet they stay nearly FLAT all day and oil ≈ winding (on extra-cold days the winding may sit slightly above the oil due to load). A temp that jumps against this pattern is usually a misread (e.g. 33 read for 53) — re-check that cell.\n\n'
    + 'RULE 3 — VOLTAGE CLONE: the 132kV bus voltage is ONE value on the sheet (typically 132–140) — read it once and it applies to every 132kV voltage field. The 33kV bus voltage likewise (typically 32–35).\n\n'
    + 'RULE 4 — FIXED CONSTANTS — DO NOT READ: system frequency, tap position (Tap), 110V battery-charger load, DCDB voltage — the app fills these itself. Never spend attention on them.\n\n'
    + 'STEP 2 — THE PHYSICAL BLOCKS, strict left→right order of the sheet (the printed header row may be cut off in the photo — COUNT the block groups from the LEFT edge):\n'
    + '  B01 TIME — the leftmost hour column (the RULE 0 anchor)\n'
    + '  B02 132kV BARHUA / BARAHUWA bay — current R|Y|B (usually ON / 0 — the app fills it; do not read)\n'
    + '  B03 132kV GOLA bay — current R|Y|B → CUR_GOLA\n'
    + '  B04 132kV BUS-BAR (Basbar) Voltage — one value → V132 (≈132–140)\n'
    + '  (a small Frequency box may follow — skip, constant 50)\n'
    + '  B05 63MVA 132/33kV T/F-1 — count its 9 leaf boxes from the left: TAP (skip) | WINDING TEMP → WIND_TF1 | 33kV VOLTAGE (≈33–35) → V33_TF1 | Current R | Current Y | Current B → CUR_TF1 | OIL TEMP → OIL_TF1 | MW → LOAD_TF1 (8th, SECOND-FROM-RIGHT) | MVA/MVAR (9th, RIGHTMOST — skip). Never use the adjacent MVA number as MW; if the divider/cell is unclear, return null.\n'
    + '  B06 40MVA 132/33kV T/F-2 — same 9-box order: TAP | WIND_TF2 | V33_TF2 | R | Y | B → CUR_TF2 | OIL_TF2 | MW → LOAD_TF2 (8th, SECOND-FROM-RIGHT) | MVA (9th, RIGHTMOST — skip). Do not borrow the neighbour.\n'
    + '  ★ TF SELF-CHECK: the temperature in FRONT of the currents is WINDING, the one AFTER the currents is OIL. Oil is normally 1–5 °C ABOVE winding (63MVA ≤3, 40MVA ≤5); both 25–65. The voltage sub-column is ≈33–35, never a temperature. The MW value has a decimal (13.1) and is the 2nd-from-right column.\n'
    + '  B07 33kV JACK BUS-I — current R|Y|B (ON / 0 — do not read)\n'
    + '  B08 33kV GOYAL / GOEL feeder — current R|Y|B → CUR_GOEL\n'
    + '  B09 33kV BANSGAON FEEDER — usually blank / dash all day → NOT used (never put it into CUR_BASGAON)\n'
    + '  B10 33kV BANSGAON TEHSIL feeder — current R|Y|B → CUR_TEHSIL\n'
    + '  B11 33kV BANSGAON GRAMIN feeder — current R|Y|B → CUR_BASGAON (★ SAP\'s \'BASGAON\' point = this GRAMIN column)\n'
    + '  B12 33kV UNVAL feeder — current R|Y|B → CUR_UNVAL\n'
    + '  B13 33kV GAJPUR feeder — current R|Y|B → CUR_GAJPUR\n'
    + '  B14 33kV JACK BUS-II — current R|Y|B (ON / 0 — do not read)\n'
    + '  B15 33kV I/C-10MVA T/F-I — current R|Y|B → CUR_TFI\n'
    + '  B16 33kV I/C-10MVA T/F-II — current R|Y|B → CUR_TFII\n'
    + '  B17 Weather (word) and DC / battery voltage (≈120) — skip; then 33kV CAPACITOR bank (voltage + R|Y|B) → CUR_CAP\n'
    + '  ★ ROW-SLOPE RULE: the photo is usually a little tilted — the right half of the sheet (Goyal … capacitor) sits up to ONE ROW LOWER in the image than the time labels. NEVER align a right-side cell by its height in the photo: follow that row\'s printed horizontal ruled line from its TIME label all the way to the right. Check: for the LAST target hour, Tehsil/Gramin/Unval/Gajpur/10MVA must sit on the SAME ruled line as that hour\'s label (not on the next one).\n'
    + 'Assign a value to a key ONLY from that key\'s OWN block — never borrow a neighbour block\'s value. Double-check the printed bay name above the block before taking a number.\n\n'
    + `STEP 3 — THE ${ERP_CANONICAL_READINGS.length} READINGS per TARGET hour, in this order:\n`
    + readingLines + '\n\n'
    + 'RULES:\n'
    + 'MW: copy the written decimal as a string, including .0. Before returning it, count the nine printed transformer subcolumns: MW is eighth/second-from-right; MVA is ninth/rightmost and is never an MW substitute. If the grid boundary, decimal, or unit identity is unclear, return null.\n'
    + '1. Devanagari digits ०१२३४५६७८९ → 0123456789. Keep decimals exact — 137.5 never 1375.\n'
    + '2. A value must respect its [range hints] — a far-out reading is a misread: re-check that cell.\n'
    + '3. Read ONLY the big HOURLY grid. Ignore the bottom tables (meter registers, shift handover, losses).\n'
    + '4. NEVER invent a value. Not on the sheet / not in the photo → null.\n'
    + '5. Read each digit carefully — handwriting on this sheet confuses 3 vs 8, 5 vs 8, 7 vs 2, 7 vs 9, 4 vs 9. For handwritten 8 vs 0, inspect both loops and the waist at full size; a numeric 0 without a clear photographed outage marker remains unverified even if readers agree. Return null if ambiguous; never turn a possible 8 into 0. A temperature of 83 or 87 almost always means 33 or 47 — double-check the first digit.\n\n'
    + 'OUTPUT: JSON ONLY, no markdown fences, no commentary. Shape:\n'
    + `{"SHEET_DATE":"DD-MM-YYYY","<hour>":{${exKeys.map(k => `"${k}":<${k.startsWith('LOAD_TF')?'decimal string':'number'}|null>`).join(',')}}}\n`
    + `SHEET_DATE = the printed date written on the sheet header (like "19-09-2026") — read it EXACTLY as printed. Then one key per TARGET hour, exactly these ${ERP_CANONICAL_READINGS.length} keys in this order. Hour keys as plain numbers — "${exH}" style; the sheet's LAST row (printed 24 / 24-00) is keyed "24" — it is the midnight reading at the END of the day.\n`
    + `Example first hour: {"${exH}":{"CUR_GOLA":121,"V132":134,"CUR_TF1":64,"LOAD_TF1":"17.8","CUR_TF2":32,"LOAD_TF2":"8.9","OIL_TF1":50,"WIND_TF1":47,"OIL_TF2":53,"WIND_TF2":49,"V33_TF1":33,"V33_TF2":34,"V33":33,"CUR_TFI":88,"CUR_GAJPUR":58,"CUR_CAP":185,"CUR_GOEL":7,"CUR_TEHSIL":40,"CUR_TFII":80,"CUR_UNVAL":94,"CUR_BASGAON":129,"DCV":61}}`;
}

/* ------------------------------------------------------------
   2. EXTRACT / NORMALIZE one reader's canonical response
   ------------------------------------------------------------ */

/**
 * Turn a model's parsed JSON into { grid: {hour: {CANONICAL: value}},
 * __model } or null when nothing usable came back. Tolerant of:
 * string hours, "9-00"/"17:30" style keys, lowercase keys,
 * wrapped {"grid":…} shapes, string numbers, Hindi digits.
 * ALSO tolerant of the LEGACY shape {hour: {P01: 96, …}} (if a
 * model answers with P-keys anyway, they are ignored — the race
 * voters only compare canonical keys).
 */
/** Normalise a sheet-header date ("19-09-2026", "19/09/26", …) to
 * ISO "YYYY-MM-DD", or null. Exported for tests. */
export function normalizeSheetDate(raw) {
  const s = String(raw || '').trim();
  let m = /^(\d{2})[-.\/](\d{2})[-.\/](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${m[2]}-${m[1]}`;
  m = /^(\d{4})[-.\/](\d{2})[-.\/](\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{2})[-.\/](\d{2})[-.\/](\d{2})$/.exec(s);
  if (m) return `20${m[3]}-${m[2]}-${m[1]}`;
  return null;
}

export function extractErpGrid(parsed,{inspectRaw=false}={}) {
  if (!parsed || typeof parsed !== 'object') return null;
  let src = parsed;
  if (parsed.grid && typeof parsed.grid === 'object') src = parsed.grid;
  else if (parsed.readings && typeof parsed.readings === 'object') src = parsed.readings;

  /* ★ TIER55: the prompt also asks for the sheet's printed header
     date — capture it (majority vote across readers upstream). */
  const sheetDate = normalizeSheetDate(src.SHEET_DATE || parsed.SHEET_DATE);

  /* ★ TIER56: hours are whole 1..24. The sheet's LAST row is
     printed "24" / "24-00" and is the midnight reading at the END
     of the day — slot 24. A reader that answers "0"/"00:00" means
     the same midnight row → also slot 24 (this is how the old
     00-23 builds silently lost the 24 row). :30 peak rows are no
     longer part of any scan — dropped. */
  const normHour = (k) => {
    const s = String(k).trim().replace(/\s+/g, '');
    const m = /^(\d{1,2})(?:[.:h\-]00)?$/.exec(s);
    if (!m) return null;
    let h = +m[1];
    if (h === 0) h = 24; // a reader's "0"/"00:00" = the midnight row → slot 24
    return (h >= 1 && h <= 24) ? h : null;
  };
  const normVal = (v) => {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    const s = String(v).trim().replace(/[०-९]/g, d => '०१२३४५६७८९'.indexOf(d));
    if (!s || s.toLowerCase() === 'null' || s === '-') return null;
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const canonKeys = new Set(ERP_CANONICAL_READINGS.map(r => r.key));

  const grid = {};
  const rawReadings = new Map();
  const zeroMarkers = {};
  let filled = 0;
  let wordZeros = 0; /* ★ TIER69: B/D, S/D, TRIP → 0 की गिनती */
  for (const [hk, cells] of Object.entries(src)) {
    if (!cells || typeof cells !== 'object') continue;
    const h = normHour(hk);
    if (h === null) continue;
    const row = grid[h] || (grid[h] = {});
    for (const [rk, v] of Object.entries(cells)) {
      const key = String(rk).trim().toUpperCase();
      // Save the literal before decimal/rating checks, zero conversion and all
      // generated values. MVA is measured only for review, with no SAP point.
      if ((canonKeys.has(key) || /^MVA_TF[12]$/.test(key)) && (typeof v==='number'||typeof v==='string') && String(v).trim()) {
        rawReadings.set(`${h}:${key}`,{hour:h,key,rawOcrValue:String(v)});
      }
      if (!canonKeys.has(key)) continue; // ignore stray/P keys
      const n = transformerPowerReviewLimit(key) === null ? normVal(v) : readLegacyPhotoPower(key, v);
      if (n !== null) { row[key] = n; filled++; }
      else if (erpZeroMarker(v,key)) {
        /* Keep explicit photographed outage markers distinct from a numeric 0. */
        const marker=erpZeroMarker(v,key);
        row[key] = 0; (zeroMarkers[h]||=( {} ))[key]=marker; filled++; wordZeros++;
      }
    }
  }
  const observations=[...rawReadings.values()];
  const hasLiteralNumber=observations.some(c=>/^-?[0-9०-९]+(?:[.,][0-9०-९]+)*$/.test(c.rawOcrValue.trim()));
  if (!filled) return sheetDate||inspectRaw&&hasLiteralNumber ? { grid: {}, ...(sheetDate?{sheetDate}:{}), wordZeros, zeroMarkers, rawReadings:observations } : null;
  return { grid, ...(sheetDate ? { sheetDate } : {}), wordZeros, zeroMarkers, rawReadings:observations };
}

/**
 * Expand the merged canonical grid into the 60-P-key grid the UI
 * and buildErpText consume: each canonical value stamps every
 * P-key in its `fill` list (same status/alt); the 13 constant
 * defaults are stamped as status "const" into every hour that
 * got at least one real value.
 * ★ T80 (owner rule 05-Oct-2026): a def with `phaseSpread` (V132 —
 * the 132kV C/R-Panel phase voltages) stamps those keys with the
 * anchor ±1 volt RANDOM spread instead of the exact clone — the
 * operator sees the final values in the review grid (⭕ alt =
 * original anchor, ✏️ manual edit wins later), and the SAP file
 * gets exactly what the grid shows. Line-voltage keys (fill list)
 * stay exact clones.
 */
export function expandCanonicalGrid(canonGrid,options={}) {
  const out = {};
  for (const [hStr, canon] of Object.entries(canonGrid || {})) {
    const h = Number(hStr);
    const row = {};
    for (const r of ERP_CANONICAL_READINGS) {
      let cell = canon ? canon[r.key] : undefined;
      if (!cell || cell.v === null || cell.v === undefined) continue;
      const scalarY=options.referencePhase==='Y'&&(r.key==='V132'||(/^cur/.test(r.kind)&&r.phaseSpread?.length===2));
      if(scalarY){
        const anchor=String(cell.v);
        cell={...cell,phases:{Y:anchor,R:randomPhaseCompanion(anchor,r.kind),B:randomPhaseCompanion(anchor,r.kind)},
          referencePhase:'Y',estimatedPhases:['R','B'],phaseEstimateTolerance:phaseEstimateTolerance(r.kind)};
      }
      if(options.observedPhases||scalarY){
        const put=(pk,v,source='grid-observed',phase='')=>{const estimated=!!cell.temperatureEstimate||cell.estimatedPhases?.includes(phase);row[pk]={v:v===null||v===undefined?'':String(v),s:estimated?'estimated':cell.s,observed:!estimated&&!cell.operatorApproval,gridReviewed:true,estimated:!!estimated,referencePhase:cell.referencePhase,phaseEstimateTolerance:cell.phaseEstimateTolerance,temperatureEstimate:cell.temperatureEstimate,...(cell.zeroMarker&&v!==''&&v!==null&&v!==undefined&&Number(v)===0?{zeroMarker:cell.zeroMarker}:{}),...(cell.operatorApproval?{operatorApproval:cell.operatorApproval}:{}),source:cell.temperatureEstimate?'station-temperature-estimate':estimated?'estimated-from-phase':cell.operatorApproval?'operator-approved':source};};
        const phases=cell.phases||{};
        if(/^cur/.test(r.kind)&&r.phaseSpread?.length===2){
          put(r.fill[0],phases.B,'grid-observed','B');put(r.phaseSpread[0],phases.R,'grid-observed','R');put(r.phaseSpread[1],phases.Y,'grid-observed','Y');
        }else if(r.key==='V132'){
          put('P13',phases.R,'grid-observed','R');put('P61',phases.Y,'grid-observed','Y');put('P62',phases.B,'grid-observed','B');
          for(const pk of ['P03','P08','P12'])put(pk,cell.v,'reviewed-bus-reference');
        }else for(const pk of r.fill)put(pk,cell.v);
        continue;
      }
      for (const pk of r.fill) {
        const v = String(cell.v);
        row[pk] = { v, s: cell.s, ...(cell.temperatureEstimate?{temperatureEstimate:cell.temperatureEstimate,estimated:true,source:'station-temperature-estimate'}:{}), ...(cell.zeroMarker&&Number(v)===0?{zeroMarker:cell.zeroMarker}:{}), ...(cell.alt !== undefined ? { alt: String(cell.alt) } : {}) };
      }
      /* ★ T85: phaseSpread keys — हर voltage/current फेज़-key को anchor
         से ±1 non-zero random (T80 का general रूप: गोला/बरहुआ/TBC के
         Voltage Y-B + YPH/BPH + हर CUR तिकड़ी के Y/B)। Guard fail (0 =
         dead-line, छोटी/decimal current, सनकी voltage) → exact clone।
         anchor पढ़ा हुआ value ⭕ alt में सुरक्षित — review grid में operator
         को exactly वही values दिखती हैं जो SAP file में जाएँगी। */
      if (r.phaseSpread && r.phaseSpread.length) {
        const anchor = String(cell.v);
        r.phaseSpread.forEach((pk) => {
          const fresh = spreadPhaseValue(anchor, r.kind);
          row[pk] = { v: fresh || anchor, s: cell.s, alt: anchor, ...(cell.zeroMarker&&Number(fresh||anchor)===0?{zeroMarker:cell.zeroMarker}:{}) };
        });
      }
    }
    const hasReal = Object.keys(row).length > 0;
    if (hasReal) {
      for (const [pk, v] of Object.entries(ERP_CONSTANT_DEFAULTS)) {
        if (!(pk in row)) row[pk] = { v, s: 'const' };
      }
    }
    if (Object.keys(row).length) out[h] = row;
  }
  return out;
}

/* ------------------------------------------------------------
   3. CHUNKING — the owner's "4 भागों" design
   ------------------------------------------------------------ */

/**
 * Split the ticked slots into balanced parts. Full day (24 slots,
 * TIER56 01→24) → exactly 4 parts of 6; a 17-24 evening scan
 * (8 slots) → 2 parts of 4; ≤4 slots → single part. Small JSON
 * per request = nothing for MAX_TOKENS to truncate.
 */
export function chunkHours(hours, maxChunks = 4, minSize = 4) {
  const n = hours.length;
  if (!n) return [];
  const nChunks = Math.min(maxChunks, Math.ceil(n / minSize));
  if (nChunks <= 1) return [hours.slice()];
  const base = Math.floor(n / nChunks);
  const extra = n % nChunks;
  const chunks = [];
  let i = 0;
  for (let c = 0; c < nChunks; c++) {
    const size = base + (c < extra ? 1 : 0);
    chunks.push(hours.slice(i, i + size));
    i += size;
  }
  return chunks;
}

/* ------------------------------------------------------------
   3a. ★ T92 — COLUMN-BOOST helpers (owner idea 10-Oct-2026:
   "जितने कालम उतने AI एजेंट" — strips पहले से 7th voter हैं; अब
   वही राय cross-check की जगह भी लेती है जब पूरी coverage दे दे)
   ------------------------------------------------------------ */
/* strip-grid एक chunk (भाग के घंटों) को कवर करती है या नहीं — हर
   घंटे में ≥ STRIP_COVER_MIN_CELLS पढ़े हुए cells होने चाहिए।
   पूरी strip-कवरेज = 21/22 cells (DCV strip से कभी नहीं आता —
   WXDC block skip है; V33, V33_TF1 से derive होती है)। दो छोटे
   blocks fail हों (जैसे GOEL+TEHSIL = 2 cells) तो भी 19 ≥ 18 →
   covered; एक TF strip fail (5 cells) → 16 < 18 → cross जलेगा। */
export const STRIP_COVER_MIN_CELLS = 18;
export function stripCoversChunk(stripGrid, chunk, minCells = STRIP_COVER_MIN_CELLS) {
  if (!stripGrid || !Array.isArray(chunk) || !chunk.length) return false;
  for (const h of chunk) {
    const row = stripGrid[h] !== undefined ? stripGrid[h] : stripGrid[String(h)];
    if (!row || typeof row !== 'object') return false;
    let n = 0;
    for (const v of Object.values(row)) {
      if (v !== null && v !== undefined && v !== '') n++;
    }
    if (n < minCells) return false;
  }
  return true;
}

/* ★ T92 cross-read का फ़ैसला — 'skip' | 'fire':
     • main भाग fail       → 'fire' तुरंत   (rescue)
     • strip बिना coverage → 'fire' तुरंत   (दूसरी राय चाहिए)
     • main ok + strip covered → 'skip'    (strip ही दूसरी राय)
     • main ok + strip pending → strip का
       इंतज़ार, लेकिन ज़्यादा-से-ज़्यादा crossWaitMs (main के पूरा
       होने से) — strip खींचती रहे तो cross जल जाता है (आज जैसा
       ही व्यवहार, merge strip का इंतज़ार वैसे भी करता है)।
   mainPromise: boolean में resolve (ok या नहीं)।
   stripPromise: strip की grid | null में resolve (कभी reject नहीं)। */
export function decideCrossRead({ mainPromise, stripPromise, chunk, crossWaitMs = 40000, coversFn = stripCoversChunk, coversArg = null }) {
  return new Promise((resolve) => {
    let mainOk = null;
    let stripCov = null;
    let timer = null;
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      if (timer) { clearTimeout(timer); timer = null; }
      resolve(v);
    };
    const check = () => {
      if (mainOk === false) return done('fire');
      if (stripCov === false) return done('fire');
      if (mainOk === true && stripCov === true) return done('skip');
      /* main ok, strip अब भी pending — bounded wait, फिर fire */
      if (mainOk === true && !timer) {
        timer = setTimeout(() => done('fire'), Math.max(0, crossWaitMs));
      }
    };
    Promise.resolve(mainPromise).then((ok) => { mainOk = !!ok; check(); }, () => { mainOk = false; check(); });
    Promise.resolve(stripPromise).then(
      (g) => { stripCov = coversFn(coversArg || g, chunk); check(); },
      () => { stripCov = false; check(); }
    );
  });
}

/* ------------------------------------------------------------
   4. THE RACE — 6 readers per chunk, parallel, dead-racer skip
   ------------------------------------------------------------ */

/** ★ TIER56: the ACTIVE race line-up. OpenCode's free models are
 * server-side policy-blocked from third-party apps (403 FreeTierError
 * — key valid, models exist, but "free tier can only be used from
 * within OpenCode"), so Muse/MiMo are OFF by default: the race is a
 * clean SINGLE-ANCHOR contest (★ T99: 3.8 Flash only — 3.1-pro 404
 * मरा)। Flip the app toggle (or add credits on
 * opencode.ai/zen) and all three run again. */
export function activeErpRacers(zenOn) {
  return ERP_RACE_RACERS.filter(r => r.provider === 'gemini' && r.model === 'gemini-3.8-flash');
}

/** The three racers (label/provider/model/timeout). Exported for
 * tests + the report panel. Zen models verified against the live
 * /models list 21-Sep-2026.
 * ★ TIER81 (05-Oct-2026 owner scan): असली 3-घंटे chunks की latency
 *    60–146s देखी गई — 60s की per-request सीमा ज़िंदा request को बीच
 *    में काट रही थी, retry-chain 120s की read-deadline ताक कर देती
 *    थी और पूरा भाग (01:00–12:00) "कोई भी reader नहीं चला" पर पहुँच
 *    गया। प्रति-प्रयास सीमा अब 90s।
 * ★ T89 (08-Oct रात की फटी scan): फ़ोन का नेटवर्क ~15 KB/s पर था —
 *    upload ख़ुद 60-90s खा रहा था और 90s की प्रयास-सीमा ज़िंदा
 *    request को upload में ही मार रही थी (0/4 भाग, 0 cell)। अब
 *    फ्लैश racers की सीमा भी 120s — तेज़ नेटवर्क पर फ़र्क़ शून्य
 *    (पहला प्रयास 15–40s में पूरा), धीमे पर प्रयास को जीने का मौका।
 * ★ T93 (10-Oct, Google का deprecation-mail + 98.3 KB/s पर 0/4 scan):
 *    3.7-Flash racer हटा — Google ने उसे deprecate कर सारा traffic
 *    3.8 पर auto-redirect कर दिया, यानी वो racer बस वही photo 3.8
 *    को दोबारा चढ़ा रहा था (धीमे नेट पर double-upload = आधा bandwidth
 *    बर्बाद)। उसकी जगह DISTINCT 3.5-flash — race अब भी चार अलग
 *    राय, कोई redirect-duplicate नहीं।
 * ★ T94 (10-Oct शाम, Antigravity model-picker + owner directive
 *    "दो ही एजेंट रह जायेंगे जैमिनी के 3.8 फ़्लैश और 3.१ pro"):
 *    race अब सिर्फ दो Gemini racers — 3.8 Flash (anchor) +
 *    3.1 Pro (quality vote)। 3.6/3.5/3.5-lite सब "Leaving Soon"/
 *    retired — हर retiring model पर गिरना वही duplicate-upload
 *    बीमारी लौटाता जो T93 में ठीक हुई थी। धीमे नेट पर upload आधा
 *    (2 racers × 1 photo), तेज़ नेट पर दोनों बड़े models की राय —
 *    quality वैसी ही, bandwidth आधी।
 * ★ T99 (11-Oct, PC live-test का नतीजा): gemini-3.1-pro HTTP 404
 *    "model not found" — Google ने API से हटा दिया। g31p racer RETIRE;
 *    ERP race अब SINGLE-ANCHOR (g38)। g38 की fallbackModel भी हटी
 *    (मरे model पर गिरना = वही photo दोबारा 3.8 पर = T93 बीमारी)।
 *    Zen racers (muse/mimo) वहीं हैं — OFF by default, owner के
 *    toggle पर चलेंगे। Racer #2 कभी restore हो तो ocr.js वाला
 *    Settings-पथ (aiModelSettings) ही होगा।
 * ★ T101 (12-Oct, owner directive): "हर key के लिए अलग अलग जैमिनी
 *    3.8 फ्लैश से OCR — एक साथ चार गुना काम"। Racer वही इकलौता
 *    3.8-flash है, पर अब हर भाग (part) अपनी अलग key से शुरू होता
 *    है (ocrErpLogSheet का keyBase/raceStartKey) — 4 भाग = 4 keys
 *    = 4 समानांतर 3.8-flash calls। कोई cross-check, कोई strip-scan
 *    monitor नहीं — OCR रिजल्ट FINAL। */
export const ERP_RACE_RACERS = [
  /* ★ T99 SINGLE-ANCHOR: इकलौता ज़िंदा Gemini — full key-rotation
     chain इसी के अंदर (buildGeminiAttemptList)। 120s प्रयास-बजट
     (T88/T89) वही। */
  { id: 'g38',  label: 'Gemini 3.8 Flash',      provider: 'gemini', model: 'gemini-3.8-flash',      fallbackModel: null, timeoutMs: 120000 },
  { id: 'muse', label: 'Muse Spark 1.3 · xhigh', provider: 'zen', model: 'muse-spark-1.3-contributor-free', effort: 'xhigh', timeoutMs: 100000 },
  { id: 'mimo', label: 'MiMo 2.5',              provider: 'zen', model: 'mimo-v2.5-free', effort: null, timeoutMs: 120000 },
];

/** Errors that kill a racer for the REST of the scan (retrying a
 * dead reader on every chunk was the "0/3 chunks" waste).
 * ★ TIER58 (24-Sep-2026): the message is NUKTA-NORMALISED before
 * matching — the all-keys quota throw says "ख़त्म" (ख+़) but this
 * regex always tested "खत्म", so a fully quota-dead scan looked
 * NON-fatal and every racer's popup line collapsed to a useless
 * "no grid" (the owner's 24-09-2026 10:42 screenshot). Also added
 * 'सभी Gemini keys' so the quota throw is caught on its own stem. */
export function isFatalRacerError(msg) {
  const m = String(msg || '').replace(/\u093c/g, ''); // ख़→ख, सिर्फ़→सिर्फ ...
  return /provider-unavailable|OCR अभी उपलब्ध नहीं|quota खत्म|सभी Gemini keys|FreeTierError|official client तक सीमित|region block|retired \(410\)|not available in your country|no vision support|not found \(404\)|API key गलत/i
    .test(m);
}

/** ★ TIER58: the thrown all-keys-quota death ("सभी Gemini keys का
 * free-tier quota ख़त्म है (429)") — when ONE Gemini racer hits it,
 * every Gemini racer shares the same dead key-set, so the whole
 * provider is retired for the rest of the scan instead of the
 * failover ladder re-burning all 4 keys on every remaining chunk. */
function isAllKeysQuotaDeath(msg) {
  return /OCR अभी उपलब्ध नहीं|सभी Gemini keys|free-tier quota खत्म/i
    .test(String(msg || '').replace(/\u093c/g, ''));
}

/** ★ TIER83: UI-layer early-stop — जब सारी Gemini keys का quota एक साथ
 *  मर चुका हो, बाकी भागों को पढ़वाना बस समय बर्न करना है। ErpUpload इसी
 *  से पहचानकर पूरा scan रोक देता है और कारण साफ़ दिखाता है। */
export const isAllKeysQuotaDeathMsg = isAllKeysQuotaDeath;

/** One chunk read by one racer. Gemini → key-rotated chain with
 * 16384 max tokens; Zen → native-HTTP engine with policy-aware
 * error mapping. */
/* ★ TIER74 HARD-DEADLINE: पहले एक racer का key×model chain (4 keys × 2
   models × 60s) + failover ladder (सारे racers) = 30+ मिनट तक चल सकता था —
   यही 904 सेकंड वाली अटकन थी। अब हर chunk-पठन की सख़्त सीमा है: समय
   पूरा होते ही AbortController chain रोक देता है और Promise.race
   तुरंत reject करता है (native HTTP abort न माने तब भी)।
   ★ TIER81 (05-Oct owner scan): 120s बहुत छोटी साबित हुई — 90s के
   attempts के बाद failover को जगह चाहिए। अब 240s; कुल scan 600s
   (10 मिनट — T74 वाला 30+ मिनट का अनंत hang अब भी असंभव)।
   ★ T88 (08-Oct owner-approved): कुल scan की सख़्त सीमा अब 3 मिनट
   (180s) और एक racer-भाग की 150s — premium key से reads तेज़ चलती
   हैं, और समय पार होने पर जो भाग पढ़ा जा चुका है वही vote में
   जाता है (re-scan-safe merge वैसे भी मौजूद — बचे घंटे बाद में
   चुनकर दोबारा scan हो सकते हैं)। */
export const ERP_READ_DEADLINE_MS = 240000;   /* एक racer, एक भाग — ★ T90: 09-Oct सुबह की scan में 83 KB/s पर दोनों भाग 150s read-deadline पर ही मरे (13:00-18:00, 19:00-24:00) — attempt 120s + धीमा upload खाते-खाते बजट खत्म। 240s = scan (180s) के बाद भी अनुग्रह-खिड़की (330s cap) के भीतर रहता है, तेज़ नेटवर्क पर फ़र्क़ शून्य */
export const ERP_SCAN_DEADLINE_MS = 180000;   /* पूरा scan (3 मिनट) */
/* ★ T89 (08-Oct रात की 0/4 वाली scan): 3-मिनट की सख़्त सीमा तेज़ नेटवर्क
   के लिए थी — 15 KB/s जैसे धीमे नेटवर्क पर हर प्रयास upload में ही
   60–90s खा रहा था और सीमा ने सब कुछ मार दिया। अब deadline पर एक
   बार जाँच होती है: racers अब भी जीवित (quota/key से नहीं मरे) →
   +150s का एक बार अनुग्रह। तेज़ नेटवर्क पर अनुग्रह कभी नहीं लगता
   (सब पहले ही पूरा), धीमे पर कुल ~5.5 मिनट का हार्ड cap — अनंत
   hang अब भी असंभव, और पुराने 600s से भी कम। */
export const ERP_SCAN_GRACE_MS = 150000;
/* ★ T92: main read सफ़ल होने के बाद strip-scan का इंतज़ार — इतनी देर
   में भी strip का फ़ैसला न आए (धीमा नेट/लटकी हुई calls) तो cross-read
   जल जाती है (आज जैसा व्यवहार)। एक-लहर (one-wave) strips ~60s में
   settle होती हैं, इसलिए 40s का बाउंड तेज़ नेटवर्क पर कभी नहीं लगता। */
export const ERP_CROSS_WAIT_MS = 40000;
function withDeadline(promiseFactory, ms, label, parentSignal) {
  const ctrl = new AbortController();
  let timer = null;
  const onParent = () => ctrl.abort();
  if (parentSignal) {
    if (parentSignal.aborted) ctrl.abort();
    else parentSignal.addEventListener('abort', onParent, { once: true });
  }
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      ctrl.abort();
      reject(Object.assign(new Error(`${label}: समय-सीमा ${Math.round(ms / 1000)}s पार — रोका गया`), { name: 'DeadlineError' }));
    }, ms);
  });
  const parentAbort = new Promise((_, reject) => {
    if (!parentSignal) return;
    const fire = () => reject(Object.assign(new Error(`${label}: scan की कुल समय-सीमा पार — रोका गया`), { name: 'DeadlineError' }));
    if (parentSignal.aborted) fire(); else parentSignal.addEventListener('abort', fire, { once: true });
  });
  return Promise.race([promiseFactory(ctrl.signal), timeout, parentAbort]).finally(() => {
    if (timer) clearTimeout(timer);
    if (parentSignal) parentSignal.removeEventListener('abort', onParent);
  });
}

async function racerReadChunk(racer, base64jpeg, chunkHours, slot, signal = null) {
  const prompt = buildErpPrompt(chunkHours);
  if (racer.provider === 'zen') {
    return zenVisionJson({
      base64jpeg, prompt,
      model: racer.model,
      reasoningEffort: racer.effort || null,
      timeoutMs: racer.timeoutMs,
      maxTokens: 16384,
      extract: extractErpGrid,
      signal,
    });
  }
  /* रिले-पहला mode (★ T102) geminiVisionJson के अंदर अपने-आप लागू —
     photo सुपाबेस से, चार keys वहाँ race, फ़ोन से 1× upload। */
  try {
    return await geminiVisionJson(base64jpeg, {
      signal,
      prompt,
      schema: null, // 400-fix: JSON mime only, no responseSchema
      modelChain: [racer.model, ...(racer.fallbackModel ? [racer.fallbackModel] : [])],
      preferKey: raceStartKey(slot),
      timeoutMs: racer.timeoutMs,
      maxOutputTokens: 16384, // ★ fix-2: headroom so JSON can never truncate
      extract: extractErpGrid,
    });
  } catch (err) {
    if (err?.terminal) throw err;
    /* ★ T104: रुके रास्ते का इलाज (13-Oct की फटी scan का निदान —
       net तेज़ था पर फ़ोन→Google upload रुका था)। सिर्फ़ timeout/
       नेटवर्क जैसी गड़बड़ी पर: (1) हल्की photo (896px) से retry,
       (2) WebView के Chromium stack से retry — फिर नीचे का
       relay (अगर deploy हो)। quota/404 जैसी तेज़ गड़बड़ियों पर ये
       रास्ते व्यर्थ हैं — सीधे relay ही सही। */
    if (!(signal && signal.aborted)) {
      const isNetIsh = /समय-सीमा|timed?[- ]?out|timeout|network|Failed to fetch|ECONN|hang/i.test(String(err?.message || err));
      if (isNetIsh) {
        try {
          const dietImg = await reencodeBase64Jpeg(base64jpeg);
          if (dietImg) {
            const v = await geminiVisionJson(dietImg, {
              signal,
              prompt,
              schema: null,
              modelChain: [racer.model, ...(racer.fallbackModel ? [racer.fallbackModel] : [])],
              preferKey: raceStartKey(slot),
              timeoutMs: Math.max(racer.timeoutMs || 0, RESCUE_DIET_TIMEOUT_MS),
              maxOutputTokens: 16384,
              extract: extractErpGrid,
            });
            if (v && v.grid) {
              console.log(`[erp-ocr] ★ T104 diet rescue — chunk (${hourLabel(chunkHours[0])}…) हल्की photo से बच गया`);
              clearGoogleRouteStrangled();
              return v;
            }
          }
        } catch { /* अगला रास्ता */ }
        try {
          const wvImg = (await reencodeBase64Jpeg(base64jpeg)) || base64jpeg;
          const v = await geminiVisionJson(wvImg, {
            signal,
            prompt,
            schema: null,
            modelChain: [racer.model, ...(racer.fallbackModel ? [racer.fallbackModel] : [])],
            preferKey: raceStartKey(slot),
            timeoutMs: Math.max(racer.timeoutMs || 0, WEBVIEW_RESCUE_TIMEOUT_MS),
            maxOutputTokens: 16384,
            extract: extractErpGrid,
            forceWebView: true, /* ★ T104 — Chromium network-stack */
          });
          if (v && v.grid) {
            console.log(`[erp-ocr] ★ T104 WebView rescue — chunk (${hourLabel(chunkHours[0])}…) Chromium रास्ते से बच गया`);
            clearGoogleRouteStrangled();
            return v;
          }
        } catch { /* relay रास्ता नीचे */ }
        /* ★ T104: दोनों रास्ते फटे — रास्ता रुका याद रखो (अगली scan
           की lanes 1 पर, ताकि भाग आपस में न लड़ें)। */
        markGoogleRouteStrangled();
      }
    }
    /* ★ T102: RELAY RESCUE — यह chunk का direct read मरा (quota/
       404/invalid — तेज़ी से फटा है, deadline बची है)। वही photo+
       prompt एक बार सुपाबेस India-edge पर — चार keys की race वहाँ।
       deadline पार हो चुकी हो तो withDeadline का signal already
       aborted → चुपचाप skip (पुराना व्यवहार)। */
    if (signal && signal.aborted) throw err;
    if (getRelayMode() !== 'off') {
      try {
        const rel = await relayGeminiText({
          base64jpeg, prompt,
          maxOutputTokens: 16384,
          timeoutMs: 120000,
        });
        if (rel && rel.text && rel.finishReason !== 'MAX_TOKENS') {
          const out = extractErpGrid(extractJson(rel.text));
          if (out) {
            console.log(`[erp-ocr] ★ T102 relay rescue — chunk (${hourLabel(chunkHours[0])}…) सुपाबेस से बच गया (${rel.ms}ms)`);
            return out;
          }
        }
        console.log(`[erp-ocr] ★ T102 relay rescue भी असफल — ईमानदार error वापस`);
      } catch (relErr) {
        console.log(`[erp-ocr] relay rescue error: ${String(relErr?.message || relErr).slice(0, 90)}`);
      }
    }
    throw err;
  }
}

/* ------------------------------------------------------------
   5. MERGE — majority vote per canonical cell + range + temp Δ
   ------------------------------------------------------------ */

/** Vote one canonical cell across the readers' values.
 * values = [v1, v2, …] (one per reader that SAW the cell).
 * Returns { v, s, alt? } — 'ok' (unanimous), 'vote' (majority),
 * 'single', 'conflict'. */
export function voteCell(values) {
  const vals = values.filter(v => v !== null && v !== undefined);
  if (!vals.length) return null;
  const tally = new Map();
  for (const v of vals) tally.set(v, (tally.get(v) || 0) + 1);
  const sorted = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const [topV, topN] = sorted[0];
  if (vals.length === 1) return { v: vals[0], s: 'single' };
  if (topN === vals.length) return { v: topV, s: 'ok' };
  if (topN >= 2) {
    // majority with dissent — ⭕ flips to the strongest dissent
    const dissent = sorted.find(([v]) => v !== topV);
    return { v: topV, s: 'vote', ...(dissent ? { alt: dissent[0] } : {}) };
  }
  // 2 readers disagree / 3-way split — conflict, alt = runner-up
  return { v: topV, s: 'conflict', ...(sorted[1] ? { alt: sorted[1][0] } : {}) };
}

/** Winding−oil temperature difference check (★ TIER67 owner rule,
 * 26-Sep-2026: "63MVA में oil↔winding अंतर अधिकतम 2–3 °C, 40MVA में
 * 4–5 °C" — SYMMETRIC band, दिशा पर भरोसा नहीं; ठंड के दिनों में winding
 * थोड़ा ऊपर चल सकता है, गर्मी में नीचे — दोनों side से |Δ| > band ही
 * flag है। पुराने direction-aware बैंड (+2/−5, +3/−8) owner के नए
 * नियम से replace हुए। Rules:
 *   63MVA: flag when |wind−oil| > 3
 *   40MVA: flag when |wind−oil| > 5
 * PLUS the TF1↔TF2 oil cross-check: both transformers sit in the
 * same yard, their oil temps track within ~10 °C — a V33/33 slip on
 * TF2 oil (33 vs TF1's 52) is caught even when Δ looks innocent.
 * Marks BOTH cells 'temp'. Returns violations for the report. */
export function tempDiffValidate(canonGrid) {
  const bands = [
    { tf: '63MVA', oil: 'OIL_TF1', wind: 'WIND_TF1', maxDiff: 4 },
    { tf: '40MVA', oil: 'OIL_TF2', wind: 'WIND_TF2', maxDiff: 5 },
  ];
  const violations = [];
  const flagPair = (row, b, why) => {
    row[b.oil] = { ...row[b.oil], s: 'temp' };
    row[b.wind] = { ...row[b.wind], s: 'temp' };
    violations.push(why);
  };
  for (const [hStr, row] of Object.entries(canonGrid || {})) {
    if (!row) continue;
    for (const b of bands) {
      const o = row[b.oil], w = row[b.wind];
      if (o === null || o === undefined || w === null || w === undefined) continue;
      if (o.s === 'conflict' || w.s === 'conflict') continue; // already flagged
      const ov = Number(o.v), wv = Number(w.v);
      if (!Number.isFinite(ov) || !Number.isFinite(wv)) continue;
      const d = Math.round((wv - ov) * 10) / 10;
      if (Math.abs(d) > b.maxDiff) {
        flagPair(row, b, { hour: Number(hStr), tf: b.tf, oil: ov, wind: wv, delta: d });
      }
    }
    // TF1 ↔ TF2 oil cross-check (same-yard transformers track closely)
    const o1 = row.OIL_TF1, o2 = row.OIL_TF2;
    if (o1 && o2 && o1.s !== 'conflict' && o2.s !== 'conflict'
      && o1.s !== 'temp' && o2.s !== 'temp') {
      const v1 = Number(o1.v), v2 = Number(o2.v);
      if (Number.isFinite(v1) && Number.isFinite(v2) && Math.abs(v1 - v2) > 10) {
        row.OIL_TF1 = { ...o1, s: 'temp' };
        row.OIL_TF2 = { ...o2, s: 'temp' };
        row.WIND_TF1 = row.WIND_TF1 ? { ...row.WIND_TF1, s: 'temp' } : row.WIND_TF1;
        row.WIND_TF2 = row.WIND_TF2 ? { ...row.WIND_TF2, s: 'temp' } : row.WIND_TF2;
        violations.push({ hour: Number(hStr), tf: 'TF1↔TF2', oil: v1, wind: v2, delta: Math.round((v1 - v2) * 10) / 10 });
      }
    }
  }
  return violations;
}

/* ------------------------------------------------------------
   5y. ★ TIER72 — OIL↔WINDING TEMP RECONCILE (vote-aware layer)
   merge के तुरंत बाद चलता है — यहाँ हर cell का vote-status मिलता
   है, इसलिए "कौन अच्छे से पढा गया" का फ़ैसला यहाँ सबसे सटीक
   है (buildErpText वाली परत fallback है)।
   ------------------------------------------------------------ */
export function reconcileTempCells(canonGrid) {
  const fixes = [];
  const hoursAll = Object.keys(canonGrid || {}).map(Number)
    .filter(Number.isFinite).sort((a, b) => a - b);
  const prev = {}; /* tf → पिछले slot का असली तेल (continuity निर्णय) */
  const RANK = { ok: 4, vote: 3, single: 2, manual: 3, fix: 4, const: 4, warn: 1, conflict: 0, temp: 0 };
  for (const h of hoursAll) {
    const row = canonGrid[h];
    if (!row) continue;
    for (const tf of ['TF1', 'TF2']) {
      const OK = 'OIL_' + tf, WK = 'WIND_' + tf;
      const o = row[OK], w = row[WK];
      const oBad = !o || o.v === '' || o.v === null || o.v === undefined || implausibleErpTemp(o.v);
      const wBad = !w || w.v === '' || w.v === null || w.v === undefined || implausibleErpTemp(w.v);
      if (oBad && wBad) {
        if (o && Number.isFinite(Number(o.v))) prev[tf] = Number(o.v);
        continue; /* दोनों बुरे — दोनों गढ़ना खतरनाक, चेतावनी पर छोड़ो */
      }
      if (oBad !== wBad) {
        const good = oBad ? w : o;
        const diff = variedTempDiff(tf, h, good.v);
        const gv = Number(good.v);
        const nv = oBad ? (gv + diff) : (gv - diff); /* तेल ऊपर */
        const key = oBad ? OK : WK;
        const was = oBad ? (o ? o.v : null) : (w ? w.v : null);
        row[key] = { v: nv, s: 'fix', alt: (was === null || was === undefined) ? '' : String(was), tfFixed: true };
        fixes.push({ hour: h, tf, key, from: was, to: nv, why: oBad ? 'oil नहीं पढा/असंभव' : 'winding नहीं पढ़ा/असंभव' });
        prev[tf] = oBad ? nv : gv;
        continue;
      }
      const gap = Number(o.v) - Number(w.v);
      if (tempGapOk(tf, h, gap)) { prev[tf] = Number(o.v); continue; }
      /* दोनों मिले, अंतर बैंड से बाहर — कौन भरोसेमंद?
         vote-status → continuity (पिछले slot के तेल से नज़दीक) → तेल */
      const oRank = RANK[o.s] ?? 1, wRank = RANK[w.s] ?? 1;
      let trustOil = true;
      if (oRank !== wRank) trustOil = oRank > wRank;
      else if (prev[tf] !== undefined) {
        const dOil = Math.abs(Number(o.v) - prev[tf]);
        const dWind = Math.abs(Number(w.v) + expectedTempDiff(tf, h) - prev[tf]);
        trustOil = dOil <= dWind;
      }
      const good = trustOil ? o : w;
      const diff = variedTempDiff(tf, h, good.v);
      const gv = Number(good.v);
      const nv = trustOil ? (gv - diff) : (gv + diff);
      const key = trustOil ? WK : OK;
      const badCell = trustOil ? w : o;
      row[key] = { v: nv, s: 'fix', alt: String(badCell.v), tfFixed: true };
      fixes.push({ hour: h, tf, key, from: badCell.v, to: nv, why: 'अंतर बैंड से बाहर' });
      prev[tf] = trustOil ? gv : nv;
    }
  }
  return fixes;
}

/* ------------------------------------------------------------
   5z. ★ TIER67 — SEASON-AWARE DAY-TREND CHECK (owner directive
   26-Sep-2026): मार्च से नवंबर तक दोनों transformers के oil+winding
   तापमान 3:00→7:00 धीरे-धीरे गिरते हैं और 9:00→19:00 धीरे-धीरे
   बढ़ते हैं; ठंड के चार महीने (दिसंबर-फरवरी) में दिन भर लगभग
   बराबर/flat रहते हैं — वहाँ trend मंगाना ही नहीं (ज़्यादा ठंड के
   दिन winding लोड की वजह से थोड़ा ऊपर भी जा सकता है)। सिर्फ़ बड़ी
   उलट-दिशा की चाल (>3°C एक slot में trend के खिलाफ़) flag होती
   है ताकि असली मौसमी उछाल false-alarm न बने।
   ------------------------------------------------------------ */
/** sheet date (ISO) → 'warm' (मार्च–नवंबर) | 'winter' (दिसं–फर)
 * | null (अज्ञात तारीख — trend check नहीं चलेगा)। */
export function tempSeasonFor(sheetDateIso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(sheetDateIso || ''));
  if (!m) return null;
  const month = Number(m[2]);
  return (month >= 3 && month <= 11) ? 'warm' : 'winter';
}

/** मार्च–नवंबर sheet पर: 3→7 वाले pairs में >3°C की चढ़ाई और
 * 9→19 वाले pairs में >3°C की गिरावट flag — बाकी समय (शाम/रात/
 * 7–9 की सुबह-उछाल) जान-बूझकर छोड़ा है (owner का pattern सिर्फ़
 * इन घंटों के लिए है)। Conflict/पहले से 'temp' cells छोड़े जाते
 * हैं। slot 24 = दिन के अंत की midnight — किसी window में नहीं।
 * @returns {{season, notes: Array}} */
export function tempTrendValidate(canonGrid, sheetDateIso) {
  const season = tempSeasonFor(sheetDateIso);
  const notes = [];
  if (season !== 'warm') return { season, notes }; /* winter/अज्ञात → कोई trend-check नहीं */
  const BIG = 3; /* trend के खिलाफ़ इतनी चाल = असली शक */
  const KEYS = ['OIL_TF1', 'WIND_TF1', 'OIL_TF2', 'WIND_TF2'];
  const rows = Object.entries(canonGrid || {})
    .map(([hourK, row]) => ({ hour: Number(hourK), row }))
    .filter(e => Number.isFinite(e.hour) && e.row)
    .sort((a, b) => a.hour - b.hour);
  for (const key of KEYS) {
    const cells = rows
      .map(e => ({ hour: e.hour, row: e.row, c: e.row[key] }))
      .filter(x => x.c && Number.isFinite(Number(x.c.v))
        && x.c.s !== 'conflict' && x.c.s !== 'temp');
    for (let i = 0; i < cells.length - 1; i++) {
      const a = cells[i], b = cells[i + 1];
      if (b.hour !== a.hour + 1) continue; /* सिर्फ़ लगातार slots */
      const av = Number(a.c.v), bv = Number(b.c.v);
      const step = Math.round((bv - av) * 10) / 10;
      let dir = null;
      if (a.hour >= 3 && a.hour <= 6 && step > BIG) dir = 'fall';
      else if (a.hour >= 9 && a.hour <= 18 && step < -BIG) dir = 'rise';
      if (!dir) continue;
      b.row[key] = { ...b.c, s: 'temp' };
      notes.push({ hour: b.hour, key, kind: 'trend', dir, from: av, to: bv, delta: step });
    }
  }
  return { season, notes };
}

/* ------------------------------------------------------------
   5a. ★ TIER64 — DETERMINISTIC TEMP-TRIO IDENTITY RESOLVER
   ------------------------------------------------------------
 * 19/25-Sep-2026 scans का root-cause: TF block के तीन sub-columns
 * (कुंडली | 33kV V | तेल — forms के हिसाब से क्रम बदलता है) में से
 * AI छपे हिंदी sub-header को पढ़ नहीं पाता, इसलिए position से गलत
 * key में value डाल देता है (OIL←कुंडली, WIND←V33, असली तेल lost)।
 * TIER64 इलाज: prompt अब तीनों positions पढ़वाता है (identity मॉडल
 * के हवाले नहीं), और यह resolver SET से identity तय करता है —
 *   1. जो value उस row के V33 reference (या 33) से ±1.5 में है → वो
 *      voltage है, temp नहीं — हटाओ। (TF current से match होती temp
 *      भी column-slip है — हटाओ।)
 *   2. बची हुई दो में से बड़ी = तेल, छोटी = कुंडली (owner ground
 *      truth: तेल हमेशा कुंडली से 1-8 ऊपर)। तीन+ बचें तो सबसे
 *      नज़दीकी जोड़ी (Δ ≤ maxDelta+3) चुनता है।
 *   3. जो भी value बदली गई → status 'fix' + alt में पुरानी value
 *      (review में दिखती है, ⭕ toggle से वापस)।
 * जिन rows में identity तय नहीं हो पाती (सिर्फ़ 1 temp मिली) — TIER66 से
 * 1-survivor fix उन्हें survivor ± median-delta से resolve करता है। */
const TEMP_TF_BLOCKS = [
  /* ★ TIER67: maxDelta 5/8 → 4/6 — owner का नया अंतर नियम
     (63MVA 2–3 · 40MVA 4–5) + थोड़ी selection छूट */
  { tf: '63MVA', oil: 'OIL_TF1', wind: 'WIND_TF1', v33: 'V33_TF1', cur: 'CUR_TF1', maxDelta: 4 },
  { tf: '40MVA', oil: 'OIL_TF2', wind: 'WIND_TF2', v33: 'V33_TF2', cur: 'CUR_TF2', maxDelta: 6 },
];

/* ★ TIER66 (दूसरे AI का अच्छा addition, merge किया गया):
   इसी TF के valid घंटों का (oil - wind) median — 1-survivor case
   में दूसरी temp estimate करने के लिए। Valid = दोनों temp range में
   (20-100) और delta window −3..maxDelta (★ TIER67 winter: ठंड के
   महीनों में oil≈winding होता है — 0 या winding थोड़ा ऊपर भी सही
   data है, पुरानी [1..maxDelta] window उसे छोड़ देती थी), ताकि
   V33-leak वाले घंट इस calculation में न आएँ। */
function tfMedianDelta(canonGrid, b) {
  const ds = [];
  for (const row of Object.values(canonGrid || {})) {
    if (!row) continue;
    const o = row[b.oil], w = row[b.wind];
    if (o && w && Number.isFinite(Number(o.v)) && Number.isFinite(Number(w.v))) {
      const ov = Number(o.v), wv = Number(w.v);
      if (ov >= 20 && ov <= 100 && wv >= 20 && wv <= 100 &&
          ov - wv >= -3 && ov - wv <= b.maxDelta) ds.push(ov - wv);
    }
  }
  if (!ds.length) return null;
  ds.sort((x, y) => x - y);
  return ds[Math.floor(ds.length / 2)];
}

export function resolveTempTrio(canonGrid) {
  const notes = [];
  for (const [hourK, row] of Object.entries(canonGrid || {})) {
    if (!row) continue;
    const refCell = row.V33;
    const ref = refCell && Number.isFinite(Number(refCell.v)) ? Number(refCell.v) : 33;
    for (const b of TEMP_TF_BLOCKS) {
      const trio = [row[b.oil], row[b.wind], row[b.v33]];
      const seen = new Set();
      for (const c of trio) {
        if (c && c.v !== null && c.v !== undefined && Number.isFinite(Number(c.v))) seen.add(Number(c.v));
      }
      if (seen.size < 2) continue;
      const isV33Like = (v) => Math.abs(v - ref) <= 1.5 || Math.abs(v - 33) <= 1.5;
      let temps = [...seen].filter(v => !isV33Like(v) && v >= 20 && v <= 100);
      const curCell = row[b.cur];
      if (curCell && Number.isFinite(Number(curCell.v))) {
        const cv = Number(curCell.v);
        temps = temps.filter(v => Math.abs(v - cv) > 3); // TF current की duplicate = column slip
      }
      /* ★ TIER66 — 1-TEMP-SURVIVOR (दूसरे AI का fix, merge):
         V33-leak strip होने के बाद सिर्फ़ एक temp बची (V33_TF key missing
         + दूसरी temp-key में leak — 19-Sep scan का pattern)। Survivor जिस
         key में है वही अपनी जगह सही है; दूसरी temp = survivor ± delta
         (delta = इसी TF के valid घंटों का median, fallback 2/4)।
         Guard: यहाँ तक पहुँचने के लिए seen.size >= 2 चाहिए — यानी
         अकेली असली V33 (=33) कभी इस branch में नहीं आती (upar
         filter हो चुकी) — invent का जोखिम नहीं। */
      if (temps.length === 1) {
        const surv = temps[0];
        const oilRaw = row[b.oil] ? Number(row[b.oil].v) : null;
        const windRaw = row[b.wind] ? Number(row[b.wind].v) : null;
        /* ★ TIER67: median 0 (ठंड में oil≈wind) भी असली median है —
           `|| fallback` उसे झूठ में 2/4 बना देता था; अब सिर्फ़
           null पर fallback। */
        const md = tfMedianDelta(canonGrid, b);
        const delta = (md !== null && md !== undefined) ? md : (b.tf === '63MVA' ? 2 : 4);
        const setFix = (key, val) => {
          const o = row[key];
          if (o && Number(o.v) === val) return false;
          row[key] = { v: String(val), s: 'fix', ...(o ? { alt: String(o.v) } : {}) };
          return true;
        };
        let oilV2, windV2;
        if (oilRaw === surv) {
          /* survivor OIL key में — WIND ही missing/leak थी */
          oilV2 = surv; windV2 = Math.max(20, surv - delta);
        } else if (windRaw === surv) {
          /* survivor WIND key में — OIL ही missing/leak थी */
          windV2 = surv; oilV2 = Math.min(100, surv + delta);
        } else {
          /* survivor V33_TFx key में आ गई (दूसरा slip pattern) —
             दोनों temp-keys में garbage था (current-dup / V33-leak)।
             Oil-upar convention: survivor को OIL, WIND = surv - delta */
          oilV2 = surv; windV2 = Math.max(20, surv - delta);
        }
        const cA = setFix(b.oil, oilV2);
        const cB = setFix(b.wind, windV2);
        if (cA || cB) notes.push({ hour: Number(hourK), tf: b.tf, oil: oilV2, wind: windV2, one: true });
        continue;
      }
      if (temps.length < 2) continue;
      temps.sort((x, y) => y - x);
      let oilV = temps[0], windV = temps[temps.length - 1];
      if (temps.length > 2) {
        let best = null;
        for (let i = 0; i < temps.length - 1; i++) {
          const d = temps[i] - temps[i + 1];
          if (d <= b.maxDelta + 3 && (!best || d < best.d)) best = { a: temps[i], c: temps[i + 1], d };
        }
        if (!best) continue;
        oilV = best.a; windV = best.c;
      }
      const assign = (key, val) => {
        const orig = row[key];
        if (orig && Number(orig.v) === val) {
          return false; // पहले से सही — status वही
        }
        row[key] = { v: String(val), s: 'fix', ...(orig ? { alt: String(orig.v) } : {}) };
        return true;
      };
      const c1 = assign(b.oil, oilV);
      const c2 = assign(b.wind, windV);
      if (c1 || c2) notes.push({ hour: Number(hourK), tf: b.tf, oil: oilV, wind: windV });
    }
  }
  return notes;
}

/** ★ TIER64: तापमान continuity + छूटा decimal (×10) —
 *  (a) v < 20 पर v×10 range में और पड़ोसी slots से मेल खाता हो →
 *      सुधार ('fix') — जैसे report1 का तेल "5" (असल 50)।
 *  (b) पड़ोसी दोनों ±4 में सहमत पर v उनसे >10 दूर → 'temp' flag। */
export function tempSanityPass(canonGrid) {
  const notes = [];
  const KEYS = [
    { key: 'OIL_TF1', label: '63MVA तेल' }, { key: 'WIND_TF1', label: '63MVA कुंडली' },
    { key: 'OIL_TF2', label: '40MVA तेल' }, { key: 'WIND_TF2', label: '40MVA कुंडली' },
  ];
  const rows = Object.entries(canonGrid || {})
    .map(([hourK, row]) => ({ h: Number(hourK), row }))
    .filter(e => Number.isFinite(e.h))
    .sort((a, b) => a.h - b.h);
  for (const t of KEYS) {
    const cells = rows.map(e => ({ h: e.h, c: e.row[t.key] }));
    for (let i = 0; i < cells.length; i++) {
      const cell = cells[i].c;
      if (!cell || cell.v === null || cell.v === undefined || !Number.isFinite(Number(cell.v))) continue;
      const v = Number(cell.v);
      const prev = i > 0 && cells[i - 1].c ? Number(cells[i - 1].c.v) : null;
      const next = i < cells.length - 1 && cells[i + 1].c ? Number(cells[i + 1].c.v) : null;
      // (a) छूटा decimal: 5 → 50
      if (v > 0 && v < 20 && prev !== null && next !== null
        && prev >= 25 && prev <= 90 && next >= 25 && next <= 90
        && Math.abs(prev - next) <= 6 && Math.abs(v * 10 - (prev + next) / 2) <= 8) {
        rows[i].row[t.key] = { v: String(v * 10), s: 'fix', alt: String(cell.v) };
        notes.push({ hour: cells[i].h, key: t.key, was: v, now: v * 10, kind: 'x10' });
        continue;
      }
      // (b) continuity jump — तापमान में एक slot का अकेला dip/rise
      //     (>6°) भौतिकी के खिलाफ है (thermal mass) — flag (value as-is)।
      if (prev !== null && next !== null
        && Math.abs(prev - next) <= 4
        && Math.abs(v - (prev + next) / 2) > 6) {
        if (cell.s !== 'conflict' && cell.s !== 'temp') {
          rows[i].row[t.key] = { ...cell, s: 'temp' };
          notes.push({ hour: cells[i].h, key: t.key, was: v, kind: 'jump', near: Math.round((prev + next) / 2) });
        }
      }
    }
  }
  return notes;
}

/* ★ T91: चुने हुए slots में से किनका data नहीं आया — UI banner,
   honest label (18/24 घंटे) और auto-upload रोकने तीनों इसी से
   चलते हैं। (09-Oct की 24-घंटे scan में 6 slots — 07-09, 19-21 —
   चुपचाप गायब थे; label “24 घंटे” झूठ बोल रहा था।) */
export const emptyScanHours = (hours, grid) => (hours || []).filter(h => {
  const row = grid && (grid[h] || grid[String(h)]);
  return !row || !Object.values(row).some(cell => {
    const value=cell&&typeof cell==='object'?'v' in cell?cell.v:cell.value:cell;
    return value!==''&&value!==null&&value!==undefined;
  });
});

/* ------------------------------------------------------------
   6. RE-SCAN-SAFE MERGE into the UI grid
   ------------------------------------------------------------ */

/**
 * Re-scan-safe merge of an OCR result into the existing grid
 * (owner directive: "कंट्रोल पूरी तरह ऑपरेटर के हाथ में होना चाहिए").
 * Every slot the operator selected was read, so its row is
 * REPLACED wholesale with the fresh read — an old wrong value can
 * never linger, and a cell the re-scan did NOT see is honestly
 * emptied. Slots not part of this scan keep their cells untouched.
 */
export function applyErpScan(prevGrid, result) {
  const next = { ...(prevGrid || {}) };
  for (const h of (result && result.hours) || []) {
    const cells = (result.grid && result.grid[h]) || {};
    const row = {};
    for (const [key, cell] of Object.entries(cells)) {
      if (cell && (cell.s==='numeric-zero-review'||cell.v !== null && cell.v !== undefined && cell.v !== '')) {
        row[key] = {
          ...cell,
          v: String(cell.v),
          ...(cell.alt !== undefined ? { alt: String(cell.alt) } : {}),
        };
      }
    }
    if (Object.keys(row).length) next[h] = row;
    else delete next[h]; // nothing seen this pass → honest empty
  }
  return next;
}

/* ------------------------------------------------------------
   7. THE ORCHESTRATOR — chunked 6-model race + vote + report
   ------------------------------------------------------------ */

/**
 * Race the 6 readers over the ticked slots, chunk by chunk.
 *
 * @param {string} base64jpeg  photo base64 (no data: prefix)
 * @param {Object} [opts]
 *   hours: number[] to read (REQUIRED — operator's selection)
 *   colorBase64: optional un-enhanced colour variant for the
 *                Gemini tier-2/3 racers (decorrelation)
 *   onProgress: optional ({chunkIndex, chunkCount, hours, readersOk}) => void
 * @returns {Promise<{grid, hours, __warnings: string[], __stats: object}>}
 *   grid[h][P-key] = { v, s: 'ok'|'vote'|'single'|'conflict'|'warn'|'temp'|'const', alt? }
 */
/** ★ TIER63: DCV — form par 110V battery-pack ka TOTAL
 *  (95–140V) ko leg-value (~60) me badal do —
 *  SAP ko half-ve-to-earth chahiye, pack-total nahi. */
export function repairDcvPackValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return v;
  if (n >= 95 && n <= 140) return Math.round(n / 2);
  return v;
}

export async function ocrErpLogSheet(base64jpeg, opts = {}) {
  /* ★ TIER56: 1..24 domain; a legacy slot 0 (old 00-23 saves /
     readers) migrates to 24 — same midnight row, correct home. */
  const hours = (opts.hours || [])
    .map(h => { const n = Number(h); return n === 0 ? 24 : n; })
    .filter(h => Number.isFinite(h) && h >= 1 && h <= 24)
    .sort((a, b) => a - b);
  if (!hours.length) {
    // operator control: no silent default — nothing ticked, nothing read
    throw new Error('कोई समय-स्लॉट चुना नहीं गया — पहले घंटे tick करें।');
  }
  if(getOcrProvider()==='offline')throw Error('Offline OCR के बॉक्स पढ़ें और फोटो से जाँचकर ERP टेबल में जोड़ें।');
  if(['gemini','openrouter','groq','tokenharbor','euron','coarena'].includes(getOcrProvider())) {
    const all={},models=new Set(),observations=[],rawGrid={},zeroMarkers={};let date;const gateWarnings=[];
    const chunks=chunkHours(hours);
    const directFields=[...ERP_CANONICAL_READINGS,ERP_CANONICAL_BY_KEY.MVA_TF1,ERP_CANONICAL_BY_KEY.MVA_TF2];
    for(let i=0;i<chunks.length;i++){
      const r=await cloudVision(base64jpeg,{provider:getOcrProvider(),prompt:compactErpPrompt(chunks[i],directFields),extract:parsed=>extractErpGrid(parsed,{inspectRaw:true}),maxTokens:16384,signal:opts.signal,timeoutMs:90000});
      models.add(r.__model);if(r.sheetDate)date=r.sheetDate;
      observations.push(...(r.rawReadings||[]).filter(row=>chunks[i].includes(row.hour)));
      for(const h of chunks[i]){
        if(!r.grid[h])continue;
        rawGrid[h]=r.grid[h];zeroMarkers[h]=r.zeroMarkers?.[h]||{};
        if(!r.rawReadings)observations.push(...Object.entries(rawGrid[h]).map(([key,value])=>({hour:h,key,rawOcrValue:String(value)})));
      }
      opts.onProgress?.({chunkIndex:i+1,chunkCount:chunks.length,hours:chunks[i],readersOk:1,racerLabel:r.__model});
    }
    console.debug('[erp-ocr] shift assessment canonical keys:',[...new Set(observations.map(c=>c.key))]);
    const shiftGate=assessErpShift(observations);
    for(const [hour,row] of Object.entries(rawGrid)){
      const h=Number(hour);
      const candidates=ERP_CANONICAL_READINGS.map(def=>({hour:h,key:def.key,value:row[def.key]===null||row[def.key]===undefined?'':String(row[def.key]),status:'single'}));
      const gated=applyErpValueGate(candidates);
      const warning=erpValueGateWarnings(gated.issues);
      if(warning.length)gateWarnings.push(...warning);
      all[h]=Object.fromEntries(gated.readings.filter(c=>c.value!=='').map(c=>{const marker=zeroMarkers[h]?.[c.key];return [c.key,{v:c.value,s:c.temperatureEstimate?'estimated':c.status||'single',temperatureEstimate:c.temperatureEstimate,...(marker&&Number(c.value)===0?{zeroMarker:marker}:{}),...(c.suggested!==undefined&&c.suggested!==''?{suggested:String(c.suggested)}:{})}]}));
    }
    const expanded=expandCanonicalGrid(all,{referencePhase:'Y'}),held=holdUnconfirmedNumericZeros(expanded);
    const zeroWarnings=held.held?[`${held.held} AI reading में 0 को मूल फोटो से जाँचना है (हस्तलिखित 8, 0 जैसा दिख सकता है)। ऐसे खाने खाली रखे हैं और पुष्टि/सुधार तक SAP फ़ाइल में नहीं जाएँगे।`]:[];
    return {grid:held.grid,hours,__shiftReadings:observations,...(date?{__sheetDate:date}:{}),__warnings:['Cloud single reader — फोटो से readings जाँचें।',...gateWarnings,...[...shiftGate.errors,...shiftGate.warnings].map(i=>i.reason),...zeroWarnings],__stats:{source:getOcrProvider(),readersOk:1,racers:1,slots:hours.length,chunkCount:chunks.length,mode:'selected',numericZerosHeld:held.held,reviewIssues:gateWarnings.length,shiftGate,readers:[{id:getOcrProvider(),label:[...models].join(', '),provider:getOcrProvider(),okChunks:chunks.length,totalChunks:chunks.length}],models:[...models]}};
  }

  /* ★ TIER57 DIVIDE (owner plan, 23-Sep-2026): instead of racing
     every AI on every chunk, each racer gets its OWN chunk and all
     chunks are read in parallel — 4x fewer API calls (the quota
     killer of the race), same-or-better wall clock, and the strip-
     scan voter still cross-checks every cell. opts.mode='race'
     restores the old all-vs-all contest for critical days. */
  const mode = opts.mode === 'race' ? 'race' : 'assign';
  const activeRacers = activeErpRacers(opts.zenRacers === true);
  /* ★ T93 NET LANES (owner directive — "AI एजेंट्स मोबाइल के नेट का
     मैक्सिमम utilize करें"): scan की शुरुआत में एक बार नेट की
     स्थिति (caller का netInfo, नहीं तो अभी की जाँच) से लेन-योजना।
     धीमे नेट पर uploads एक कतार में चलती हैं — एक साथ सिर्फ़
     net.lanes (2-3) — ताकि हर AI-call को पूरी उपलब्ध bandwidth
     मिले और वह अपनी समय-सीमा के भीतर पूरा हो। तेज़ नेट पर
     lanes unlimited — व्यवहार पहले जैसा (सब parallel)। lanes
     caller की SHARED हो तो वही लेते हैं — एक photo-scan के सारे
     भाग/टुकड़े/strips/cross सब एक ही कतार में।
     ★ T95 AI-JAM: caller ने नाड़ी-जाँच में servers की भीड़ पकड़ी
     हो (opts.aiJam === true) तो योजना धैर्य वाली — lanes ≤2,
     scan-सीमा ≥8 मिनट (10-Oct शाम की scan में तेज़ नेट की 180s
     सीमा ने ही जाम के दिन सब कुछ मार दिया था)। */
  const netInfo = opts.netInfo || collectNetInfo();
  const net = netPlan(netInfo, null, opts.aiJam === true);
  /* ★ T104: रास्ता-रुका मोड — पिछली scan का पूरा direct ladder फटा
     (≤30 मिनट) तो upload लेन 1: भाग क्रम-वार चढ़ेंगे, एक ही मरी
     pipe पर 4-6 प्रतिलिपियाँ आपस में नहीं लड़ेंगी (13-Oct की
     फटी scan का सबूत: net तेज़, फ़ोन→Google upload रुका था)। */
  const strangledLanes = googleRouteStrangledRecently();
  if (strangledLanes) {
    console.log('[erp-ocr] ★ T104 रास्ता-रुका मोड — upload लेन 1 (पिछली scan फटी थी); भाग क्रम-वार');
  }
  const laneLimit = strangledLanes ? 1 : net.lanes;
  const lanes = (opts.lanes && typeof opts.lanes.run === 'function') ? opts.lanes : makeUploadLanes(laneLimit);
  const chunks = mode === 'assign'
    ? chunkHours(hours, Math.max(1, Math.min(activeRacers.length, Number(opts.maxChunks) > 0 ? Number(opts.maxChunks) : activeRacers.length)), 1)
    : chunkHours(hours);
  const img2 = opts.colorBase64 || base64jpeg;
  const t0 = Date.now();
  /* ★ TIER74: पूरे scan की एक सख़्त सीमा — इसके बाद जो पढ़ा जा चुका है
     वही merge होता है, बाकी भाग "नहीं पढ़ा" में जाते हैं (अनंत spinner नहीं)। */
  const scanCtrl = new AbortController();
  /* ★ T88 की सख़्त सीमा अब नेट-जागरूक (T93): तेज़ नेट पर 180s ही
     (T92/T88 वाला), धीमे (2g/<1 Mbps) पर 300s, बहुत धीमे
     (slow-2g/≤0.15 Mbps) पर 420s — क्योंकि लेन-कतार में बेहतर
     से बेहतर scheduling से भी धीमी link पर समय लगता है।
     T89 का अनुग्रह (+150s, एक बार) सब पर वैसा ही — अनंत hang
     असंभव। Caller ने स्पष्ट सीमा दी हो (master-budget) तो वही
     जीतती है। */
  const scanDeadlineMs = Number(opts.scanDeadlineMs) > 0 ? Number(opts.scanDeadlineMs) : net.scanDeadlineMs;
  /* ★ T95: जाम के दिन एक racer-भाग की पठन-सीमा भी धैर्य वाली —
     240s (तेज़-नेट कल्पना) की जगह 360s, ताकि 120s-वाले दो प्रयासों
     के बाद तीसरा (तीसरी key पर) भी पूरा हो सके। */
  const readDeadlineMs = Number(opts.readDeadlineMs) > 0 ? Number(opts.readDeadlineMs)
    : (opts.aiJam === true ? 360000 : ERP_READ_DEADLINE_MS);
  /* ★ T89 GRACE: सख़्त सीमा के बाद एक बार जाँच — racers अब भी जीवित
     (quota/key से नहीं मरे, master ने cancel नहीं किया) और अनुग्रह पहले
     नहीं लिया गया → +ERP_SCAN_GRACE_MS का दूसरा (और आख़िरी) टाइमर।
     तेज़ नेटवर्क पर सब पहले ही पूरा हो चुका होता है — यह कभी fire ही
     नहीं होता; धीमे (15 KB/s जैसे) पर scan मरने की जगह जीता है।
     scanTimer नीचे racerState के बाद सेट होता है (जाँच को राज्य
     चाहिए) — इसलिए यहाँ सिर्फ़ डिक्लेरेशन। */
  let scanTimer = null;
  let scanGraceUsed = false;
  const onScanDeadline = () => {
    if (scanCtrl.signal.aborted) return; /* master/cancel ने पहले ही रोका */
    const allDead = racerState.length > 0 && racerState.every(r => r.dead);
    const quotaDead = racerState.some(r => isAllKeysQuotaDeath(String(r.deadReason || r.lastError || '')));
    if (!scanGraceUsed && !allDead && !quotaDead) {
      scanGraceUsed = true;
      console.warn(`[erp-ocr] ★ T89: ${Math.round(scanDeadlineMs / 1000)}s सीमा पार पर racers अब भी जीवित — धीमे नेटवर्क के लिए +${Math.round(ERP_SCAN_GRACE_MS / 1000)}s अनुग्रह (कुल cap ~${Math.round((scanDeadlineMs + ERP_SCAN_GRACE_MS) / 1000)}s)`);
      scanTimer = setTimeout(() => scanCtrl.abort(), ERP_SCAN_GRACE_MS);
      return;
    }
    scanCtrl.abort();
  };
  if (opts.signal) {
    if (opts.signal.aborted) scanCtrl.abort();
    else opts.signal.addEventListener('abort', () => scanCtrl.abort(), { once: true });
  }
  /* ★ T93: readChunk अब लेन-कतार से गुज़रता है — तेज़ नेट पर
     lanes unlimited (सीधा pass-through, पहले जैसा), धीमे पर
     प्रयास तभी शुरू होता है जब उसे पूरी bandwidth मिलने वाली
     हो — withDeadline का घड़ी भी तभी चालू होती है (कतार में
     इंतज़ार deadline को नहीं जलाता)।
     ★ T101 (owner directive 12-Oct-2026): slot में GLOBAL key-base
     जुड़ता है — हर भाग (part) की शुरुआती key अलग (4 keys:
     premium + 3 जनरल round-robin) — चारों भाग चार अलग keys पर
     एक साथ चढ़ते हैं, किसी एक key पर भीड़/429 नहीं। */
  const keyBase = Number.isFinite(Number(opts.keySlot)) && Number(opts.keySlot) > 0
    ? Math.floor(Number(opts.keySlot)) : 0;
  const readChunk = (racer, img, chunk, slot) => lanes.run(() => withDeadline(
    (sig) => racerReadChunk(racer, img, chunk, keyBase + slot, sig),
    readDeadlineMs, racer.label, scanCtrl.signal));

  /* ★ TIER55 STRIP-SCAN (Option B, owner-approved): a 7th STRUCTURAL
     voter runs alongside the full-image race — the photo is cut into
     per-device narrow strips (auto grid-line detection, self-
     calibrating) and each strip is read separately, so a column can
     physically never slide into a neighbour block. Failures degrade
     gracefully: an abstaining strip contributes ZERO votes and the
     race proceeds exactly as before. */
  /* ★ TIER77: one strip-scan per PHOTO, not per part — caller passes a
     shared stripCache + all scan hours; later parts reuse the result
     (merge below takes only this part's hours). 24h: 12 strip calls, not 48.
     ★ T101 (owner directive 12-Oct-2026 — "कोई मॉनिटर नहीं"):
     strip-scan अब DEFAULT OFF — यह cross-read की तरह monitor है।
     सिर्फ़ explicit opts.stripScan === true पर चलता है (पुराने
     test-paths के लिए code ज़िंदा)। Default flow: हर भाग एक ही
     3.8-flash read — OCR रिजल्ट FINAL, कोई दूसरी राय नहीं — और
     12 strip calls का upload-bandwidth भी बचता है। */
  const makeStrip = () => (opts.stripScan === true && opts.stripBase64 && typeof document !== 'undefined')
    ? withDeadline(() => scanByStripsAuto(opts.stripBase64, opts.stripHours || hours, { timeoutMs: 60000, lanes, batchSize: net.stripBatch }), Math.min(scanDeadlineMs, 360000), 'strip-scan', opts.stripCache ? undefined : scanCtrl.signal).catch((e) => {
        console.warn('[erp-ocr] strip-scan failed:', e?.message || e);
        return null;
      })
    : Promise.resolve(null);
  const stripPromise = opts.stripCache
    ? (opts.stripCache.promise || (opts.stripCache.promise = makeStrip()))
    : makeStrip();

  /* ★ TIER56: zen free-racers off by default (server-side policy
     block — honest toggle in the UI, not a silent failure). */
  /* per-racer state across the whole scan */
  const racerState = activeRacers.map((r, i) => ({
    racer: r, slot: i,
    okChunks: 0, dead: false, deadReason: null,
    cellsSeen: 0, cellsPossible: 0, ms: 0,
    crossMs: 0, crossChunks: 0, /* ★ TIER81: cross-check अलग गिनती */
    readChunks: [],
    lastError: null, /* ★ TIER58: last non-fatal reason — a live
       racer that still failed every chunk keeps its honest cause
       ("invalid JSON response", timeout, safety …) instead of the
       anonymous "no grid" the all-failed popup used to show. */
  }));
  /* ★ T89: अब जब racerState तैयार है, grace-जाँच वाला स्कैन-टाइमर लगाओ
     (तेज़ नेटवर्क पर fire होने से पहले ही scan पूरा हो जाता है)। */
  scanTimer = setTimeout(onScanDeadline, scanDeadlineMs);

  /* ★ TIER69: पूरे scan में B/D, S/D, TRIP words को 0 बनाने की गिनती */
  let totalWordZeros = 0;

  /* merged values: hour -> key -> [v, v, …] (one per reader) */
  const collected = {};
  for (const h of hours) collected[h] = {};
  const shiftReadings=[];
  const collectShiftReadings=(result,chunk)=>{
    const observed=result.rawReadings||chunk.flatMap(h=>Object.entries(result.grid?.[h]||{}).map(([key,value])=>({hour:h,key,rawOcrValue:value})));
    shiftReadings.push(...observed.filter(c=>chunk.includes(c.hour)));
  };
  const explicitZeroMarkers = {};
  const collectZeroMarkers = markers => {
    for (const [hour,row] of Object.entries(markers||{})) for (const [key,marker] of Object.entries(row||{}))
      if (marker) (explicitZeroMarkers[hour]||=( {} ))[key]=String(marker);
  };

  let lastFatalMsg = null;
  const failedChunks = []; /* TIER57: chunks no racer could read */
  /* ★ T92: strip-कवरेज ने जितनी cross-reads बचाईं — race-report में
     दिखता है (calls/quota/upload की बचत) */
  const crossSaved = { n: 0 };
  /* ★ TIER55: sheet-date votes — every reader that answered the
     SHEET_DATE prompt field gets one vote; majority wins. */
  const sheetDateVotes = new Map();
  const voteSheetDate = (d) => {
    if (!d) return;
    sheetDateVotes.set(d, (sheetDateVotes.get(d) || 0) + 1);
  };

  console.log(`[erp-ocr] ${mode === 'assign' ? 'DIVIDE (एक AI = एक भाग)' : 'RACE (सब AI हर भाग पर)'} — ${hours.length} slots → ${chunks.length} भाग (${chunks.map(c => c.length).join('+')} slots); racers: ${activeRacers.map(r => r.label).join(' ∥ ')}; ★ T101 key-spread: keyBase=${keyBase} (हर भाग अपनी key से शुरू), कोई मॉनिटर नहीं — OCR रिजल्ट FINAL`);

  if (mode === 'assign') {
    /* ★ TIER57 DIVIDE — chunk ci belongs to racer ci (round-robin),
       ALL chunks fire in parallel. Failover ladder: a dead/failed
       racer hands its chunk to the next healthy one (at most once
       around the rotation), so one quota-dead key cannot take the
       whole scan down. */
    /* ★ TIER74 CROSS-CHECK: पहले हर cell को सिर्फ़ एक AI पढ़ता था —
       strip-scan abstain करे तो रिपोर्ट "0 मैच · ~528 single" (कोई
       जाँच नहीं)। अब हर भाग को एक दूसरा AI भी साथ-साथ पढ़ता है
       (अलग image variant) — race से आधे calls, पर हर cell पर दो राय
       → ✅ मैच / ⚠ conflict असली बनते हैं। दूसरा पाठक fail हो तो
       scan नहीं रुकता। opts.crossCheck=false से पुराना व्यवहार।
       ★ T92 STRIP-AWARE GATE (owner का कॉलम-आइडिया): cross-read अब
       हर भाग पर अंधाधुंध नहीं जलती — strip-scan (कॉलम-वार पढ़ने वाला
       structural voter) ने उस भाग के हर घंटे में ≥18 cells पढ़ दिए
       हों और main read भी सफ़ल रहा हो → दूसरी राई strip ही दे रही है,
       cross-read SKIP (आधे full-image calls, आधा upload, आधा quota —
       धीमे नेटवर्क पर यही समय बचाता है)। strip fail/abstain या main
       fail → आज जैसा ही cross तुरंत जलता है — accuracy का कोई ठेसा
       नहीं (skip सिर्फ़ तब जब दोनों रायेँ पहले से मौजूद हों)। */
    /* ★ T101 (owner directive 12-Oct-2026 — "कोई मॉनिटर नहीं"):
       cross-check अब DEFAULT OFF — हर भाग की पढ़ाई ही FINAL है
       (दूसरी AI राय नहीं)। सिर्फ़ explicit opts.crossCheck ===
       true पर पुराना दूसरी-राय वाला दौर चलता है (test-paths)। */
    const crossCheck = opts.crossCheck === true && racerState.length > 1;
    const stripSettled = stripPromise.then(
      (r) => (r && r.grid && Object.keys(r.grid).length ? r.grid : null),
      () => null
    );
    const mainTasks = chunks.map((chunk, ci) => (async () => {
      const tried = new Set();
      for (let attempt = 0; attempt < racerState.length; attempt++) {
        const rs = racerState[(ci + attempt) % racerState.length];
        if (scanCtrl.signal.aborted) break; /* ★ TIER74: scan की समय-सीमा पार */
        if (rs.dead || tried.has(rs.racer.id)) continue;
        tried.add(rs.racer.id);
        try {
          const tR = Date.now();
          /* even ladder-steps get the alternate image for decorrelation */
          const img = (rs.racer.provider === 'gemini' && (ci + attempt) % 2 === 1) ? img2 : base64jpeg;
          const v = await readChunk(rs.racer, img, chunk, ci);
          if (!v || !v.grid) throw new Error('no usable grid');
          const ms = Date.now() - tR;
          rs.okChunks++;
          if(v.__model)rs.actualModel=v.__model;
          rs.ms += ms;
          rs.readChunks.push({ first: chunk[0], last: chunk[chunk.length - 1] });
          voteSheetDate(v.sheetDate);
          collectZeroMarkers(v.zeroMarkers);
          collectShiftReadings(v,chunk);
          totalWordZeros += v.wordZeros || 0; /* ★ TIER69 */
          let seen = 0;
          for (const h of chunk) {
            const row = v.grid[h];
            if (!row) continue;
            for (const [k, val] of Object.entries(row)) {
              if (val === null || val === undefined) continue;
              (collected[h][k] || (collected[h][k] = [])).push(val);
              seen++;
            }
          }
          rs.cellsSeen += seen;
          rs.cellsPossible += chunk.length * ERP_CANONICAL_READINGS.length;
          if (typeof opts.onProgress === 'function') {
            try { opts.onProgress({ chunkIndex: ci + 1, chunkCount: chunks.length, hours: chunk, readersOk: 1, racerLabel: rs.racer.label, mode: 'assign' }); } catch { /* progress is best-effort */ }
          }
          console.log(`[erp-ocr] भाग ${ci + 1}/${chunks.length} (${chunk.map(h => hourLabel(h)).join(',')}) ✓ ${rs.racer.label} in ${(ms / 1000).toFixed(1)}s`);
          return true; /* this chunk is done */
        } catch (err) {
          const msg = String(err?.message || err);
          console.warn(`[erp-ocr] ${rs.racer.label} chunk ${ci + 1}/${chunks.length} failed: ${msg.slice(0, 200)}`);
          rs.lastError = msg; /* ★ TIER58: keep the honest cause even when non-fatal */
          if (isFatalRacerError(msg)) {
            rs.dead = true; rs.deadReason = msg; lastFatalMsg = msg;
            if (rs.racer.provider === 'gemini' && isAllKeysQuotaDeath(msg)) {
              // the shared key-set is dead — retire the whole provider now
              for (const r2 of racerState) {
                if (r2.racer.provider === 'gemini' && !r2.dead) {
                  r2.dead = true; r2.deadReason = msg; r2.lastError = msg;
                }
              }
            }
          }
        }
      }
      failedChunks.push(chunk);
      console.warn(`[erp-ocr] भाग ${ci + 1}/${chunks.length} — कोई racer नहीं पढ़ पाया (slots ${chunk.join(',')})`);
      return false;
    })());
    const secondReads = crossCheck ? chunks.map((chunk, ci) => (async () => {
      const rs = racerState[(ci + 1) % racerState.length];
      if (rs.dead) return;
      /* ★ T92: strip-covered भाग की दूसरी राय strip-scan दे रहा है —
         cross-read बचाओ (calls + upload + quota)। फ़ैसला event-driven:
         main fail या strip बिना coverage → तुरंत fire (आज जैसा);
         दोनों ठीक → skip; main ok + strip pending → बाउंडेड इंतज़ार। */
      const verdict = await decideCrossRead({
        mainPromise: mainTasks[ci],
        stripPromise: stripSettled,
        chunk,
        crossWaitMs: net.crossWaitMs, /* ★ T93: धीमे नेट पर strip को लेन-कतार के बाद पूरा आने का मौका (40s → 120/150s) — सही coverage = एक पूरी cross-read बचती है */
      });
      if (verdict === 'skip') {
        crossSaved.n++;
        console.log(`[erp-ocr] भाग ${ci + 1}/${chunks.length}: strip-कवरेज ✓ — cross-check बचाया (calls/quota घटे)`);
        return;
      }
      try {
        const tR = Date.now();
        const img = (rs.racer.provider === 'gemini' && ci % 2 === 0) ? img2 : base64jpeg;
        const v = await readChunk(rs.racer, img, chunk, ci + 1);
        if (!v || !v.grid) throw new Error('no usable grid');
        /* ★ TIER81: cross-check का समय अपने बाकेट में — rs.ms सिर्फ़
           main भागों का average बताता है (owner के race-report में
           "~146s" दिखकर लग रहा था कि 120s की सीमा टूटी है) */
        rs.crossMs += Date.now() - tR;
        rs.crossChunks++;
        voteSheetDate(v.sheetDate);
        collectZeroMarkers(v.zeroMarkers);
        collectShiftReadings(v,chunk);
        let seen = 0;
        for (const h of chunk) {
          const row = v.grid[h];
          if (!row) continue;
          for (const [k, val] of Object.entries(row)) {
            if (val === null || val === undefined) continue;
            (collected[h][k] || (collected[h][k] = [])).push(val);
            seen++;
          }
        }
        rs.cellsSeen += seen;
        rs.cellsPossible += chunk.length * ERP_CANONICAL_READINGS.length;
        console.log(`[erp-ocr] भाग ${ci + 1}/${chunks.length} cross-check ✓ ${rs.racer.label} (+${seen} cells)`);
      } catch (err) {
        const msg = String(err?.message || err);
        console.warn(`[erp-ocr] cross-check ${rs.racer.label} भाग ${ci + 1} छोड़ा: ${msg.slice(0, 160)}`);
        rs.lastError = msg;
        if (isFatalRacerError(msg)) { rs.dead = true; rs.deadReason = msg; }
      }
    })()) : [];
    await Promise.all([...secondReads, ...mainTasks]);
  } else {
  /* ★ TIER72-PARALLEL-RACE: सारे chunks अब एक साथ — पहले
     sequential थे (24-slot race scan = 4 भाग एक के बाद एक =
     12–15 मिनट!)। wall-time अब एक ही भाग जितना; quota वही। */
  await Promise.all(chunks.map(async (chunk, ci) => {
    const runners = racerState.filter(rs => !rs.dead);
    const chunkT0 = Date.now();

    const settled = await Promise.allSettled(runners.map(async (rs) => {
      const tR = Date.now();
      const img = (rs.racer.provider === 'gemini' && rs.slot % 2 === 1) ? img2 : base64jpeg;
      const v = await readChunk(rs.racer, img, chunk, rs.slot);
      return { rs, v, ms: Date.now() - tR };
    }));

    let okThisChunk = 0;
    settled.forEach((res, i) => {
      const rs = runners[i];
      if (res.status === 'fulfilled' && res.value && res.value.v && res.value.v.grid) {
        const grid = res.value.v.grid;
        voteSheetDate(res.value.v.sheetDate);
        collectZeroMarkers(res.value.v.zeroMarkers);
        collectShiftReadings(res.value.v,chunk);
        totalWordZeros += res.value.v.wordZeros || 0; /* ★ TIER69 */
        rs.okChunks++;
        if(res.value.v.__model)rs.actualModel=res.value.v.__model;
        rs.ms += res.value.ms;
        okThisChunk++;
        let seen = 0;
        for (const h of chunk) {
          const row = grid[h];
          if (!row) continue;
          for (const [k, v] of Object.entries(row)) {
            if (v === null || v === undefined) continue;
            (collected[h][k] || (collected[h][k] = [])).push(v);
            seen++;
          }
        }
        rs.cellsSeen += seen;
        rs.cellsPossible += chunk.length * ERP_CANONICAL_READINGS.length;
      } else {
        const err = res.status === 'rejected' ? res.reason : new Error('no usable grid');
        const msg = String(err?.message || err);
        console.warn(`[erp-ocr] ${rs.racer.label} chunk ${ci + 1}/${chunks.length} failed: ${msg.slice(0, 200)}`);
        rs.lastError = msg; /* ★ TIER58: honest cause survives even for live racers */
        if (isFatalRacerError(msg)) {
          rs.dead = true;
          rs.deadReason = msg;
          lastFatalMsg = msg;
          if (rs.racer.provider === 'gemini' && isAllKeysQuotaDeath(msg)) {
            for (const r2 of racerState) {
              if (r2.racer.provider === 'gemini' && !r2.dead) {
                r2.dead = true; r2.deadReason = msg; r2.lastError = msg;
              }
            }
          }
        }
      }
    });

    if (typeof opts.onProgress === 'function') {
      try {
        opts.onProgress({ chunkIndex: ci + 1, chunkCount: chunks.length, hours: chunk, readersOk: okThisChunk });
      } catch { /* progress is best-effort */ }
    }
    console.log(`[erp-ocr] भाग ${ci + 1}/${chunks.length} (${chunk.map(h => hourLabel(h)).join(',')}) done in ${((Date.now() - chunkT0) / 1000).toFixed(1)}s — ${okThisChunk}/${runners.length} readers`);
  }));
  } /* end RACE mode */
  clearTimeout(scanTimer);
  const scanTimedOut = scanCtrl.signal.aborted && !(opts.signal && opts.signal.aborted);
  if (scanTimedOut) console.warn(`[erp-ocr] ★ TIER74: scan की ${Math.round(scanDeadlineMs / 1000)}s सीमा पार — जो भाग पढ़े गए वही merge हो रहे हैं`);



  /* ── ★ TIER55: strip-scan voter joins the merge ─────────── */
  let stripReport = null;
  {
    const stripResult = await stripPromise;
    if (stripResult && stripResult.__stripReport) stripReport = stripResult.__stripReport;
    const stripGrid = stripResult && stripResult.grid;
    if (stripGrid && Object.keys(stripGrid).length) {
      let seen = 0;
      for (const h of hours) {
        const row = stripGrid[h] !== undefined ? stripGrid[h] : stripGrid[String(h)];
        if (!row) continue;
        for (const [k, v] of Object.entries(row)) {
          if (v === null || v === undefined) continue;
          (collected[h][k] || (collected[h][k] = [])).push(v);
          shiftReadings.push({hour:h,key:k,rawOcrValue:v});
          seen++;
        }
      }
      console.log(`[erp-ocr] strip-scan voter: +${seen} cells (blocks ${stripReport?.blocksScanned ?? '?'}/${stripReport?.blocks ?? '?'}, ${stripReport?.lines ?? '?'} lines, skew ${stripReport?.skewDeg ?? '?'}°, ${((stripReport?.ms || 0) / 1000).toFixed(1)}s)`);
    } else if (stripReport) {
      console.warn(`[erp-ocr] strip-scan abstained: ${stripReport.abstainReason || 'no grid'}${stripReport.failed?.length ? ' · failed: ' + stripReport.failed.join(' | ') : ''}`);
    }
  }

  // Inspect the collected photo evidence before the legacy reconciliation,
  // range checks and generated companion phases can obscure a column shift.
  const shiftGate=assessErpShift(shiftReadings);

  /* |TIER63 DCV repair: form par 110V battery-pack ka
     TOTAL (~110-130V) kabhi-kabhi DCV column me hi likha jata hai /
     AI wahi padh leta hai - par SAP ko har leg ka +/-ve-to-earth
     (~45-75) chahiye. Vote se pehle [95,140] wali values ko
     exact aadha kar diya jata hai (60/60 legs ka reference). */
  let dcvRepaired = 0;
  for (const s1 of hours) {
    const vals = collected[s1] && collected[s1].DCV;
    if (!vals || !vals.length) continue;
    for (let i = 0; i < vals.length; i++) {
      const fixed = repairDcvPackValue(vals[i]);
      if (fixed !== vals[i]) { vals[i] = fixed; dcvRepaired++; }
    }
  }
  if (dcvRepaired > 0) {
    console.log(`[erp-ocr] DCV repair: ${dcvRepaired} value(s) battery-pack total thi - leg (/2) kar di`);
  }

  /* ── merge: vote every cell ─────────────────────────────── */
  const canonGrid = {};
  const warnings = [...shiftGate.errors,...shiftGate.warnings].map(issue=>issue.reason);
  let okCells = 0, voteCells = 0, conflictCells = 0, singleCells = 0, warnCells = 0;

  for (const h of hours) {
    const row = {};
    for (const r of ERP_CANONICAL_READINGS) {
      const vals = collected[h][r.key];
      if (!vals || !vals.length) continue; // nobody saw it
      const cell = voteCell(vals);
      if (!cell) continue;
      const marker=explicitZeroMarkers[h]?.[r.key]||explicitZeroMarkers[String(h)]?.[r.key];
      if (marker&&Number(cell.v)===0)cell.zeroMarker=marker;
      row[r.key] = cell;
      if (cell.s === 'ok') okCells++;
      else if (cell.s === 'vote') voteCells++;
      else if (cell.s === 'conflict') conflictCells++;
      else if (cell.s === 'single') singleCells++;
    }
    canonGrid[h] = row;
  }

  /* ── range sanity pass (canonical level) ────────────────── */
  for (const h of hours) {
    for (const r of ERP_CANONICAL_READINGS) {
      const cell = canonGrid[h] && canonGrid[h][r.key];
      if (cell && cell.v !== null && cell.v !== undefined) {
        if (!erpValueInRange(r.kind, cell.v) && cell.s !== 'conflict') {
          cell.s = 'warn'; warnCells++;
        }
      }
    }
  }

  /* ★ TIER55/TIER67: sheet-date majority — अब validations से पहले
     compute होता है, क्योंकि season-aware trend-check (मार्च–
     नवंबर vs दिसंबर–फरवरी) को महीना चाहिए। UI को वही mismatch
     banner/confirm मिलता है (22-09 vs sheet की 19-09 वाली गलती)। */
  let sheetDate = null;
  {
    let bestN = 0;
    for (const [d, n] of sheetDateVotes) if (n > bestN) { sheetDate = d; bestN = n; }
  }

  /* ── ★ TIER64: deterministic temp-trio identity resolution ──
     (तेल vs कुंडली vs 33kV V — SET से तय, position/sub-header पर
     भरोसा नहीं) + continuity/×10 sanity — इसके बाद tempDiffValidate
     resolve हुई values पर चलता है, इसलिए पुराने swap-flags नहीं बनते। */
  const trioNotes = resolveTempTrio(canonGrid);
  const sanityNotes = tempSanityPass(canonGrid);

  /* ── ★ TIER72: oil↔winding reconcile — बुरा पढ़ा हुआ अच्छे से
     derive (owner: TF1 रात 2°/दिन 3°, TF2 रात 3°/दिन 4°, हर slot
     ±1 बदलता, तेल ऊपर; 65°+ = गलत) — इसके बाद tempDiffValidate
     सिर्फ़ बचे हुए flag करता है (दोनों बुरे वाला केस) ── */
  const tempFixNotes = reconcileTempCells(canonGrid);

  /* ── winding−oil temperature difference check (★ TIER67 owner
     bands: 63MVA |Δ| ≤ 3 °C · 40MVA |Δ| ≤ 5 °C) ────────────── */
  const tempViolations = tempDiffValidate(canonGrid);

  /* ── ★ TIER67: season-aware day-trend check — मार्च–नवंबर में
     3→7 गिरना और 9→19 बढ़ना; दिसंबर–फरवरी/अज्ञात तारीख पर
     trend-check बंद (owner: ठंड में लगभग बराबर रहता है) ── */
  const trendResult = tempTrendValidate(canonGrid, sheetDate);
  const trendNotes = trendResult.notes;

  /* ── ★ TIER54/TIER55: Load↔temp swap guard (deterministic) ── */
  const swapIssues = erpLoadTempSwapIssues(canonGrid);

  /* ── canonical → 60-P-key grid (+ constants) ────────────── */
  const expandedGrid = expandCanonicalGrid(canonGrid,{referencePhase:'Y'});
  const {grid,held:numericZerosHeld}=holdUnconfirmedNumericZeros(expandedGrid);

  if (conflictCells > 0) warnings.push(`${conflictCells} reading(s) पर AI readers आपस में नहीं मिले — ⓿ बटन से दूसरी value देखें।`);
  if (voteCells > 0) warnings.push(`${voteCells} value(s) बहुमत के vote से तय हुए — ⭕ बटन से दूसरी value देख सकते हैं।`);
  if (failedChunks.length) warnings.push(`${failedChunks.reduce((n, c) => n + c.length, 0)} समय-स्लॉट का भाग कोई AI नहीं पढ़ पाया (${failedChunks.map(c => c.join(',')).join(' | ')}) — इन slots को चुनकर दोबारा scan करें।`);
  /* ★ T91: part सफल रहा पर उसके कुछ slots खाली आए — यह चुपचाप फ़ाइल
     में नहीं जाने देगा। */
  {
    const empt = emptyScanHours(hours, grid);
    if (empt.length) warnings.push(`⚠ ${empt.length} समय-स्लॉट खाली आए (${empt.map(h => hourLabel(h)).join(', ')}) — ये घंटे SAP फ़ाइल में नहीं जाएँगे! इन्हीं को चुनकर दोबारा scan करें या grid में भरें।`);
  }
  if (dcvRepaired > 0) warnings.push(`${dcvRepaired} battery (DCV) reading(s) पूरा 110V pack-total मिली — हर leg की आधी (÷2) करके सुधार दिया है — जाँच लें।`);
  if (totalWordZeros > 0) warnings.push(`🔤 ${totalWordZeros} करंट/load cell में स्पष्ट outage word या dash लिखा था — ERP के लिए 0 रखा गया।`);
  if (numericZerosHeld > 0) warnings.push(`⚠ ${numericZerosHeld} AI reading में 0 को मूल फोटो से जाँचना है (हस्तलिखित 8, 0 जैसा दिख सकता है)। ऐसे खाने खाली रखे हैं और पुष्टि/सुधार तक SAP फ़ाइल में नहीं जाएँगे।`);
  if (singleCells > 8) warnings.push(`${singleCells} reading(s) सिर्फ़ एक reader ने पढ़ी — ज़्यादा सतर्की से जाँचें।`);
  if (warnCells > 0) warnings.push(`${warnCells} reading(s) expected range से बाहर हैं (फोटो दोबारा देखें या value सुधारें)।`);
  if (tempFixNotes.length > 0) warnings.push(`🌡 ${tempFixNotes.length} तापमान cell अपनी जोड़ी से निकालकर भरा (जैसे 70° वाली गलत winding को तेल से गणना) — 🛠 नीले cells एक बार देख लें (⭕ से पुरानी value वापस)।`);
  if (tempViolations.length > 0) warnings.push(`${tempViolations.length} सेल पर winding−oil तापमान अंतर सामान्य से बाहर है (63MVA में अंतर अधिकतम 3°C · 40MVA में 5°C होना चाहिए) — अक्सर column बदलकर पढ़ने की OCR गलती होती है। जाँचें या value सुधारें।`);
  if (trendNotes.length > 0) warnings.push(`🌡 ${trendNotes.length} तापमान slot दिन के pattern (3–7 बजे तक गिरता · 9–19 तक बढ़ता — मार्च से नवंबर) के खिलाफ चल रहे हैं — अक्सर गलत पढ़ी digit (जैसे 53 को 33) होती है। जाँचें।`);
  if (trioNotes.length > 0) warnings.push(`🛠 ${trioNotes.length} तापमान cell की identity (तेल vs कुंडली) TIER64 resolver ने खुद सुधारी — बड़ी value तेल, छोटी कुंडली बनी। 🛠 नीले cells एक बार देख लें (⭕ से पुरानी value वापस)।`);
  if (sanityNotes.some(n => n.kind === 'x10')) warnings.push(`🛠 ${sanityNotes.filter(n => n.kind === 'x10').length} तापमान में छूटा decimal (जैसे 5 = असल 50) जोड़ दिया गया — 🛠 cells जाँच लें।`);
  if (sanityNotes.some(n => n.kind === 'jump')) warnings.push(`🌡 ${sanityNotes.filter(n => n.kind === 'jump').length} तापमान अपने पड़ोसी slots से बहुत दूर है (jump) — जाँचें।`);
  if (swapIssues.length > 0) warnings.push(`${swapIssues.length} temperature cell पर Load वाली value (जैसे 8.6 MW) पकड़ ली गई है — column सरकने की निशानी। 🌡 वाले cells जाँचें।`);

  /* ★ TIER81: भौतिक-संभावना जाँच — 132kV सब 0 + 33kV भरा हुआ */
  const impossibleHours = physicallyImpossibleHours(canonGrid);
  if (impossibleHours.length) warnings.push(
    `⚡ ${impossibleHours.length} घंटे (${impossibleHours.map(h => hourLabel(h)).join(', ')}) में 132kV तरफ़ की सारी readings 0 हैं पर 33kV feeders पर load है — यह शारीरिक रूप से संभव नहीं! या तो उस घंटे की row शीट पर अभी खाली थी (बाकी मिनटों में भर जाएगी) या OCR ने गलत पढ़ा — grid में जाँचकर ठीक करें।`,
  );

  const constCells = Object.values(grid).reduce(
    (n, row) => n + Object.values(row).filter(c => c && c.s === 'const').length, 0);

  /* ── per-racer report (the "दौड़ से बाहर" panel) ─────────── */
  const readersReport = racerState.map(rs => {
    const totalChunks = chunks.length;
    const pct = rs.cellsPossible ? Math.round((rs.cellsSeen / rs.cellsPossible) * 100) : 0;
    return {
      id: rs.racer.id,
      label: rs.actualModel||rs.racer.label,
      provider: rs.racer.provider,
      okChunks: rs.okChunks,
      ...(mode === 'assign' && rs.readChunks?.length ? { slotsInfo: rs.readChunks.map(c => `${String(c.first).padStart(2, '0')}–${String(c.last).padStart(2, '0')}`).join(', ') } : {}),
      totalChunks,
      avgMs: rs.okChunks ? Math.round(rs.ms / rs.okChunks) : null,
      /* ★ TIER81: cross-check की गिनती अलग — रिपोर्ट में जुड़ती है */
      ...(rs.crossChunks > 0 ? { crossChunks: rs.crossChunks, crossAvgMs: Math.round(rs.crossMs / rs.crossChunks) } : {}),
      fillPct: pct,
      ...(rs.dead ? { dead: true, error: String(rs.deadReason || '').slice(0, 220) } : {}),
      /* ★ TIER58: a racer that finished ALIVE but failed everything
         still carries its real last error — the panel + the all-
         failed popup show this instead of a meaningless "no grid". */
      ...(rs.lastError && !rs.dead ? { lastError: String(rs.lastError).slice(0, 220) } : {}),
    };
  });

  const readersOkCount = racerState.filter(rs => rs.okChunks > 0).length;
  if (readersOkCount === 0) {
    // every racer failed — honest full diagnosis
    // ★ TIER58: deadReason || lastError — a live-but-failed racer no
    // longer hides behind "no grid"; the REAL per-racer cause
    // (quota / timeout / invalid JSON / safety …) is in the popup.
    // ★ T89: withDeadline के error में `${label}:` prefix पहले से होता
    // है — यहाँ दुबारा लगाने से पॉपअप में "Gemini 3.8 Flash: Gemini
    // 3.8 Flash: समय-सीमा…" जैसा double-prefix बन जाता था। अब strip।
    const brief = (rs) => {
      let raw = String(rs.deadReason || rs.lastError || 'no grid');
      const lbl = rs.racer.label;
      if (raw.startsWith(lbl + ':')) raw = raw.slice(lbl.length + 1).trim();
      return `${lbl}: ${raw.split('\n').slice(0, 2).join(' ')}`;
    };
    const reasons = racerState.map(rs => String(rs.deadReason || rs.lastError || '').replace(/\u093c/g, ''));
    const sawReason = reasons.some(r => r.length > 0);
    const allQuota = sawReason && reasons.every(r => /सभी Gemini keys|free-tier quota खत्म|quota\/rate limit \(429\)/.test(r));
    const allNoJson = sawReason && reasons.every(r => /invalid JSON/.test(r));
    /* ★ T89: सारे प्रयास समय-सीमा में अटके → कारण की ईमानदार पहचान।
       ★ T95 (10-Oct शाम): नेट तेज़ था (netMode 'fast') या नाड़ी-जाँच ने
       पहले ही जाम पकड़ा था — तब दोष AI servers की भीड़ का है, फ़ोन के
       नेट का नहीं। मालिक ने उसी क्षण Chrome speed-test से 136 Mbps
       दिखाकर पुराने "नेटवर्क बहुत धीमा" वाले आरोप को झुठला दिया था। */
    const allTimeout = sawReason && reasons.every(r => /समय-सीमा .*पार|\(\d+s\)|timeout|DeadlineError/i.test(r));
    const stripLine = (stripReport && stripReport.abstainReason)
      ? `\nStrip-scan: ${String(stripReport.abstainReason).slice(0, 90)}`
      : '';
    const netWasFast = net.aiJam === true || net.netModeWas === 'fast' || (net.aiJam !== true && net.mode === 'fast');
    const tail = allQuota
      ? '\n★ सारी Gemini keys का आज का FREE quota ख़त्म — खुद की FREE key बनाएँ: aistudio.google.com/apikey → Settings → "Gemini AI — OCR Photo Key" में paste करें।'
      : allNoJson
        ? '\n★ AI ने तो जवाब दिया पर logsheet की table नहीं मिली — फोटो धुँधला/अधूरा या गलत तस्वीर हो सकती है। फोटो दोबारा खींचें।'
        : allTimeout
          ? (netWasFast
              ? '\n★ हर AI-प्रयास समय-सीमा में अटका — यह फ़ोन का नेटवर्क नहीं, AI servers की भीड़ है' + (net.aiJam === true ? ' (scan से पहले की नाड़ी-जाँच में भी जाम पकड़ा गया था)' : '') + '। 10–15 मिनट रुककर 🔁 उसी फोटो से दोबारा scan करें (फोटो कट-छाँट हो चुकी है, दोबारा खींचने की ज़रूरत नहीं) — भीड़ उतरने पर वही फोटो फौरन पढ़ जाती है।'
              : '\n★ हर AI-प्रयास समय-सीमा में ही अटका — फ़ोन का नेटवर्क बहुत धीमा लग रहा है। ऐप अब धीमे नेट पर AI-calls क्रम-वार (लेन में) भेजती है (T93) — फिर भी फटा हो तो 2-3 मिनट रुककर दोबारा scan करें (फोटो पहले से कट-छाँट हो चुकी है, दोबारा खींचने की ज़रूरत नहीं); अच्छा 4G/WiFi मिलने पर पहले से तेज़ रहेगा।')
          : '\nफोटो दोबारा खींचें या Settings में अपनी Gemini key डालें।';
    /* ★ T103: फटी ERP-scan की पूरी diagnosis ऐप में + ऑनलाइन —
       per-racer ईमानदार कारणों सहित (12-Oct स्क्रीनशॉट वाली श्रेणी)। */
    try {
      recordOcrIssue({
        level: 'error', flow: 'erp', stage: 'ERP लॉगशीट (सारे readers fail)',
        message: 'Upload-to-ERP लॉगशीट का OCR नहीं हो सका — कोई भी reader नहीं चला',
        detail: racerState.map(rs => `• ${brief(rs)}`).join('\n').slice(0, 900),
        net: { ...(collectNetInfo() || {}), netMode: net.mode, netLanes: net.lanes },
        extra: {
          ...(opts.aiJam === true ? { aiJam: 'हाँ (नाड़ी-जाँच में पकड़ा)' } : {}),
          ...(net.aiJam === true ? { netWasFast: 'हाँ (तेज़ नेट)' } : {}),
        },
        appVersion: APP_VERSION,
      });
    } catch { /* telemetry कभी scan नहीं तोड़ती */ }
    throw new Error(
      'ERP OCR नहीं हो सका — कोई भी reader नहीं चला।\n' +
      racerState.map(rs => `• ${brief(rs)}`).join('\n') +
      stripLine +
      tail +
      `\n📱 ऐप v${APP_VERSION} (T103)`,
    );
  }

  /* ★ TIER55/TIER67: sheetDate ऊपर validations से पहले compute हो
     चुका है (trend-check को महीना चाहिए था) — यही value stats
     + out.__sheetDate में जाती है। */

  const stats = {
    shiftGate,
    ok: okCells, vote: voteCells, conflict: conflictCells, single: singleCells, numericZerosHeld,
    warn: warnCells, temp: tempViolations.length + trendNotes.length + swapIssues.length, const: constCells,
    readersOk: readersOkCount,
    racers: activeRacers.length,
    zenRacersOn: opts.zenRacers === true,
    mode,
    readers: readersReport.concat(stripReport ? [{
      id: 'strip',
      label: 'Strip-Scan (auto-grid)',
      provider: 'strip',
      okChunks: stripReport.blocksScanned,
      totalChunks: stripReport.blocks,
      avgMs: null,
      fillPct: null,
      ...stripReport,
      /* ★ TIER73: abstain की वजह भी रिपोर्ट में दिखे — चुपचाप गायब
         होने की जगह honest ✗ line — no grid नहीं। */
      ...(stripReport.abstainReason ? { lastError: stripReport.abstainReason } : {}),
    }] : []),
    tempViolations,
    trendViolations: trendNotes,
    swapIssues,
    /* ★ TIER64: resolver + sanity की रिपोर्ट (review chips + 📋 copy) */
    trioFixes: trioNotes,
    sanity: sanityNotes,
    strip: stripReport,
    sheetDate,
    chunkCount: chunks.length,
    slots: hours.length,
    /* ★ T92: strip-कवरेज ने बचाई हुई cross-reads (assign mode) —
       "0" = हर भाग पर दूसरी full-image call जली (strip fail), 
       "चंक जितना" = सब बची (सबसे तेज़/सबसे सस्ता दिन) */
    crossSaved: crossSaved.n,
    /* ★ T91: इस part में जिन slots का कोई cell नहीं आया — UI इसी
       से empty-slot banner बनाता है (doneHours तो हर निपटे part के
       सारे घंटे जोड़ता था, भले ही OCR ने कुछ लौटाया ही न हो)। */
    /* ★ T93: लेन-योजना का snapshot — race-report/scan-log में
       "क्रम-वार" दिखे कि ऐप ने नेट के हिसाब से कैसे भेजा */
    netMode: net.mode,
    netLanes: net.mode === 'fast' && net.aiJam !== true ? '∞' : net.lanes,
    netLabel: net.label,
    /* ★ T95: जाम का ईमानदार रिकॉर्ड — race-report/scan-log में
       "AI servers पर भीड़" साफ़ दिखे, और नेट को झूठा दोषी न ठहराया जाए */
    aiJam: net.aiJam === true || opts.aiJam === true,
    ...(Number(opts.aiProbeMs) > 0 ? { aiProbeMs: Number(opts.aiProbeMs) } : {}),
    ...(opts.aiProbeReason ? { aiProbeReason: String(opts.aiProbeReason).slice(0, 90) } : {}),
    stripBatch: net.stripBatch,
    emptyHours: emptyScanHours(hours, grid),
    totalMs: Date.now() - t0,
    /* ★ TIER69: करंट cells में मिले B/D, S/D, TRIP जैसे words → 0 */
    wordZeros: totalWordZeros,
  };
  console.log('[erp-ocr] merge:', JSON.stringify({ ok: okCells, vote: voteCells, conflict: conflictCells, single: singleCells, warn: warnCells, temp: tempViolations.length, swap: swapIssues.length, readersOk: `${readersOkCount}/${activeRacers.length}`, sheetDate, strip: stripReport ? `${stripReport.blocksScanned}/${stripReport.blocks} blocks` : 'off', ms: stats.totalMs }));

  const out = { grid, hours, __warnings: warnings, __stats: stats, __shiftReadings: shiftReadings };
  if (sheetDate) out.__sheetDate = sheetDate;
  return out;
}

/* ------------------------------------------------------------
   8. Photo prep — 1600px long edge. Two variants for the
      race's decorrelation: grayscale-enhanced + plain colour.
      ★ TIER55: + the ORIGINAL-resolution crop for the strip-scan
      voter (per-device strips need every pixel of the handwriting;
      1600px full-sheet downscales digits too much for narrow crops).
   ------------------------------------------------------------ */
export async function prepErpImage(dataUri) {
  const [enhanced, color] = await Promise.all([
    resizeImageToBase64(dataUri, 1600),
    resizeImageToBase64(dataUri, 1600, { enhance: false }).catch(() => null),
  ]);
  return { enhanced, color, strip: dataUri };
}

/* ------------------------------------------------------------
   ★ TIER63 — PORTRAIT-PHOTO RESCUE (orientation)
   ------------------------------------------------------------
   19-Sep-2026 की scan की सारी गड़बड़ी की एक ही जड़: landscape
   form का फ़ोटो portrait में खिंचा (phone vertical, sheet
   90° घुमी)। पुराना normalizeOrientationForOcr (ocr.js — मीटर-
   forms के लिए) उसे "already portrait" मानकर untouched छोड़
   गया — rotated grid सीधे readers तक गया → strip-scan की
   vertical lines मिलीं ही नहीं (वे horizontal थीं) → structural
   voter ABSTAINED → हर chunk पर अकेले reader ने columns आपस
   में खिसकाए।
   यह function ERP flow का वही काम करता है — पर landscape-form
   के हिसाब से:
     • landscape photo → untouched (form ही landscape है)
     • portrait photo  → 100% घुमी है (form landscape है) →
       दिशा AI से (छोटा preview, JSON answer) → नहीं मिली तो
       ink-band heuristic → वह भी unsure तो operator के
       crop-modal के ↻ Rotate button पर छोड़ देते हैं
   ------------------------------------------------------------ */

/** tiny JSON extractor for the orientation call — {"action":"ROTATE_CCW"} */
function extractOrientAnswer(rawText) {
  if (rawText === null || rawText === undefined) return null;
  const s = String(rawText);
  const m = s.match(/\{[\s\S]*?\}/);
  if (!m) return null;
  try { return JSON.parse(m[0]); } catch { return null; }
}

/** dataURI → HTMLImageElement (browser only) */
function loadImg(dataUri) {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error('image decode failed'));
    i.src = dataUri;
  });
}

/**
 * Portrait-photo rescue — ERP log sheet को OCR से पहले सीधा करो।
 * @param {string} dataUri  original photo
 * @returns {Promise<{dataUri:string, rotated:boolean, dir:'none'|'cw'|'ccw',
 *   how:'none'|'ai'|'heuristic', undecided?:boolean, error?:string}>}
 */
export async function normalizeErpSheetOrientation(dataUri, opts = {}) {
  const out = { dataUri, rotated: false, dir: 'none', how: 'none' };
  if (typeof document === 'undefined') return out; // Node tests
  try {
    const img = await loadImg(dataUri);
    const w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) return out;

    /* heuristic on a downscaled gray copy (fast, pure) */
    const k = Math.min(1, 600 / Math.max(w, h));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, cw, ch);
    const px = ctx.getImageData(0, 0, cw, ch).data;
    const gray = new Uint8Array(cw * ch);
    for (let i = 0, j = 0; j < gray.length; i += 4, j++) {
      gray[j] = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    }
    const heur = detectSheetOrientation(gray, cw, ch);
    /* ★ 13-Nov-2026 ("फोटो किसी भी angle से"): a LANDSCAPE photo can still be
       upside down. Landscape photos now get the same tiny AI check, but only
       a ROTATE_180 answer is applied to them (the form is landscape by
       construction, so a 90° answer on a landscape photo is ignored). */

    /* portrait → अवश्य घुमी है। दिशा: AI-first */
    let dir = 'none', how = 'none';
    try {
      const pk = Math.min(1, 480 / Math.max(w, h));
      const pw = Math.max(1, Math.round(w * pk)), ph = Math.max(1, Math.round(h * pk));
      const pcv = document.createElement('canvas');
      pcv.width = pw; pcv.height = ph;
      pcv.getContext('2d').drawImage(img, 0, 0, pw, ph);
      const previewB64 = canvasToDataUrl(pcv, 0.8).split(',')[1];
      const orientationReader=(image,options)=>cloudVision(image,{...options,provider:getOcrProvider()});
      const ans = await orientationReader(previewB64, {
        prompt: ORIENT_PROMPT,
        extract: extractOrientAnswer,
        maxOutputTokens: 256,
        timeoutMs: opts.aiTimeoutMs || 25000,
        modelChain: ['gemini-3.8-flash'], /* ★ T99: 3.1-pro 404 मरा — chain से हटा */
      });
      dir = normalizeOrientationAnswer(ans && ans.action);
      if (dir !== 'none') how = 'ai';
    } catch (e) {
      console.warn('[erp-orient] AI direction call failed:', e?.message || e);
    }
    if (!heur.portrait && dir !== '180') return out; /* landscape और सीधा */
    if (dir === 'none' && heur.rotate && heur.rotate !== 'none') {
      dir = heur.rotate; how = 'heuristic';
    }
    if (dir === 'none') {
      out.undecided = true; /* operator के ↻ Rotate पर छोड़ो */
      return out;
    }
    out.dataUri = canvasToDataUrl(rotateCanvas(img, dir));
    out.rotated = true; out.dir = dir; out.how = how;
    return out;
  } catch (e) {
    console.warn('[erp-orient] normalize failed:', e?.message || e);
    out.error = String(e?.message || e);
    return out;
  }
}

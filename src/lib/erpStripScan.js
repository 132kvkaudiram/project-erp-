/* ============================================================
   ERP STRIP-SCAN — OPTION B (auto grid-line detection)
   ------------------------------------------------------------
   ★ TIER55 (22-Sep-2026) — owner-approved architecture.

   ROOT PROBLEM this kills: full-sheet photos make AI readers slide
   COLUMNS (Oil temp = Load 17.8, Winding = Load 8.6, MW catching
   MVAR …). Different operators photograph at different angles and
   zoom, so hardcoded pixel ratios never survive — the detection
   must SELF-CALIBRATE on every photo.

   PIPELINE (per photo, runs alongside the full-image 6-reader race
   as ONE extra structural voter):
     1. loadImage        — data URI → canvas (downscale ≤3000px)
     2. toGray/binarise  — adaptive mean threshold (31px window),
                           immune to uneven lighting/shadows
     3. detectVerticalLines — vertical projection in the 18%–72%
                           height band; a column is a RULE LINE when
                           ≥55% of the band's pixels are dark
     4. estimateSkewDeg  — coarse→fine angle search that maximises
                           the projection peak (photo tilt ~1°)
     5. assignBlocks     — ANCHORED: TIME block's left edge + the
                           rightmost feeder's right edge are located,
                           the 17 known blocks are distributed between
                           them by expected sub-column width, each
                           boundary SNAPPED to the nearest detected line
     6. cropStrip        — TIME column + one block's columns stitched
                           side-by-side into ONE tall narrow image
     7. scanStrip        — that strip → ONE small AI request; the
                           prompt names exactly the block's keys, so a
                           column slip is structurally IMPOSSIBLE
     8. enforceZeroRules — "-ON-"/"-"/blank cells → 0 AFTER the
                           strip recombination (owner fix #3)
     9. scanByStripsAuto — orchestrator; <6 detected lines or <2
                           usable blocks → graceful abstain (the
                           full-image race remains the only voter —
                           NEVER worse than today)

   Why strips beat whole-sheet reads: each request's image contains
   ONE device's 3–9 columns, so digits render ~4× larger per pixel
   and a value can never drift into a neighbour device's column.
   ============================================================ */

import {readLegacyPhotoPower} from './erpPowerText.js';
import {transformerPowerReviewLimit} from './transformerPower.js';
import { geminiVisionJson } from './ocr.js';
import { hourLabel, isErpZeroWord, ERP_CANONICAL_BY_KEY } from './erpTemplate.js';

/* ------------------------------------------------------------
   1. BLOCK SPEC — the 17 physical blocks, left→right, with the
      verified PHYSICAL sub-column order of the Kauriram sheet.
      weight = expected sub-columns (drives boundary placement).
      keys   = canonical keys this block owns (empty → not scanned).
   ------------------------------------------------------------ */
export const ERP_BLOCKS = [
  /* ★ TIER76: owner के 19-09 sheet से असली left→right क्रम */
  { id: 'TIME',     label: 'TIME',                       weight: 1, keys: [] },
  { id: 'BARAHUWA', label: '132kV BARHUA bay',           weight: 3, keys: [] },
  { id: 'GOLA',     label: '132kV GOLA bay',             weight: 3, keys: ['CUR_GOLA'] },
  { id: 'V132',     label: '132kV bus voltage',          weight: 1, keys: ['V132'] },
  { id: 'FREQ',     label: 'Frequency (skip)',           weight: 1, keys: [] },
  { id: 'TF1',      label: '63MVA T/F-1',                weight: 9, keys: ['CUR_TF1', 'LOAD_TF1', 'OIL_TF1', 'WIND_TF1', 'V33_TF1'] },
  { id: 'TF2',      label: '40MVA T/F-2',                weight: 9, keys: ['LOAD_TF2', 'OIL_TF2', 'WIND_TF2', 'V33_TF2', 'CUR_TF2'] },
  { id: 'JACK',     label: '33kV JACK BUS-I',            weight: 3, keys: [] },
  { id: 'GOEL',     label: '33kV GOYAL feeder',          weight: 3, keys: ['CUR_GOEL'] },
  { id: 'BASFDR',   label: '33kV BANSGAON feeder (blank)', weight: 3, keys: [] },
  { id: 'TEHSIL',   label: '33kV BANSGAON TEHSIL feeder', weight: 3, keys: ['CUR_TEHSIL'] },
  { id: 'BASGAON',  label: '33kV BANSGAON GRAMIN feeder', weight: 3, keys: ['CUR_BASGAON'] },
  { id: 'UNVAL',    label: '33kV UNVAL feeder',          weight: 3, keys: ['CUR_UNVAL'] },
  { id: 'GAJPUR',   label: '33kV GAJPUR feeder',         weight: 3, keys: ['CUR_GAJPUR'] },
  { id: 'JACK2',    label: '33kV JACK BUS-II',           weight: 3, keys: [] },
  { id: 'TFI',      label: '33kV I/C-10MVA T/F-I',       weight: 3, keys: ['CUR_TFI'] },
  { id: 'TFII',     label: '33kV I/C-10MVA T/F-II',      weight: 3, keys: ['CUR_TFII'] },
  { id: 'WXDC',     label: 'Weather + DC volt (skip)',   weight: 2, keys: [] },
  { id: 'CAP',      label: '33kV CAP BNK',               weight: 4, keys: ['CUR_CAP'] },
];

/* Tunables — calibrated on the 3630×1440 reference photo. */
export const STRIP_SCAN_TUNING = {
  lineBandY: [0.18, 0.72],   // vertical-line detection height band
  rowBandY: [0.20, 0.965],   // strip crop band (rows region, a bit wider)
  darkRatio: 0.55,           // ≥55% dark pixels in band → rule line
  minLines: 6,                // fewer → graceful abstain
  maxImagePx: 3000,           // working-resolution cap
  minBlockWidthPx: 28,        // thinner → block marked unreliable
  stripGapPx: 26,             // white gap between TIME and block crops
  minBlocksUsable: 2,
  /* ★ T92 (owner का कॉलम-आइडिया — full upgrade): scannable blocks
     (keys वाले) अधिकतम 12 होते हैं — पहले 8+8 की दो लहरें थीं
     (~120s, merge हर भाग में strip का इंतज़ार करता है = critical
     path)। अब सारे 12 एक ही लहर में — हर strip अपनी key पर बँटती
     है (T92 multi-key spread) तो एक key पर RPM का ढेर भी नहीं।
     strip की wall-time आधी। */
  batchSize: 12,
};

/* ★ T92: strips की लहरें — pure helper (tests + calibration)।
   12 blocks × batchSize 12 = ONE wave; भविष्य में blocks बढ़ें तो
   यही फ़ंक्शन अपने-आप 2 लहरें बना देगा। */
export function stripBatches(blocks, size = STRIP_SCAN_TUNING.batchSize) {
  const n = Math.max(1, Math.floor(size));
  const out = [];
  for (let i = 0; i < (blocks || []).length; i += n) out.push(blocks.slice(i, i + n));
  return out;
}

/* ------------------------------------------------------------
   2. IMAGE PLUMBING (browser canvas — the app runs in a WebView)
   ------------------------------------------------------------ */
export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('strip-scan: image load failed'));
    img.src = src;
  });
}

/** Draw the source onto a (possibly downscaled) canvas → {el,w,h,ctx}. */
import { raceStartKey } from './ocr.js';
import {assertPhotoCanvas} from './ocrCanvasRotation.js';
import { toGray, binarise } from './scanImagePixels.js';

export async function makeCanvas(imgSrc, maxPx = STRIP_SCAN_TUNING.maxImagePx) {
  const isCanvas=typeof imgSrc?.getContext==='function';
  const img = isCanvas?imgSrc:await loadImage(imgSrc);
  const sourceWidth=isCanvas?img.width:img.naturalWidth,sourceHeight=isCanvas?img.height:img.naturalHeight;
  const scale = Math.min(1, maxPx / Math.max(sourceWidth,sourceHeight));
  const w = Math.max(1, Math.round(sourceWidth * scale));
  const h = Math.max(1, Math.round(sourceHeight * scale));
  // Rectified grid canvases are already within this cap. Reuse their pixels
  // instead of encoding a large PNG, base64-copying it and decoding it again.
  if(isCanvas&&scale===1)return {el:img,w,h,ctx:img.getContext('2d',{willReadFrequently:true})};
  const el = document.createElement('canvas');
  el.width = w; el.height = h;
  try {
    const ctx = el.getContext('2d', { willReadFrequently: true });
    if(!ctx)throw Error('Canvas memory allocation failed');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, w, h);
    assertPhotoCanvas(el);
    return { el, w, h, ctx };
  } catch(error) {
    el.width=0;el.height=0;
    throw error;
  }
}

export { toGray, binarise } from './scanImagePixels.js';

/* ------------------------------------------------------------
   3. VERTICAL LINE DETECTION (the self-calibration core)
   ------------------------------------------------------------ */
/** Column-darkness histogram over the detection band. Pure — tests
 * feed synthetic arrays. */
export function columnDarkness(bin, w, h, bandY = STRIP_SCAN_TUNING.lineBandY) {
  const y0 = Math.floor(h * bandY[0]);
  const y1 = Math.floor(h * bandY[1]);
  const counts = new Uint32Array(w);
  for (let y = y0; y < y1; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) counts[x] += bin[row + x];
  }
  return { counts, bandH: y1 - y0 };
}

/** Lines = x positions where ≥55% of the band is dark, clustered.
 * Returns ascending cluster centers. */
export function detectVerticalLines(bin, w, h, opts = {}) {
  const tuning = { ...STRIP_SCAN_TUNING, ...opts };
  const { counts, bandH } = columnDarkness(bin, w, h, tuning.lineBandY);
  const need = Math.ceil(bandH * tuning.darkRatio);
  const raw = [];
  for (let x = 0; x < w; x++) if (counts[x] >= need) raw.push(x);
  // cluster adjacent/overlapping columns (a printed line is 2-5px wide,
  // tilt smears it a little more)
  const lines = [];
  let cluster = [];
  for (const x of raw) {
    if (cluster.length && x - cluster[cluster.length - 1] > 4) {
      lines.push(Math.round(cluster.reduce((a, b) => a + b, 0) / cluster.length));
      cluster = [];
    }
    cluster.push(x);
  }
  if (cluster.length) lines.push(Math.round(cluster.reduce((a, b) => a + b, 0) / cluster.length));
  return lines;
}

/* ------------------------------------------------------------
   4. SKEW — coarse 0.5° then fine 0.1° search on the projection
   ------------------------------------------------------------ */
export function estimateSkewDeg(bin, w, h) {
  const score = (deg) => {
    // project along tilted columns: sample the band at each x using
    // a shear; sharper peaks = better aligned
    const tan = Math.tan((deg * Math.PI) / 180);
    const y0 = Math.floor(h * STRIP_SCAN_TUNING.lineBandY[0]);
    const y1 = Math.floor(h * STRIP_SCAN_TUNING.lineBandY[1]);
    const bandH = y1 - y0;
    let best = 0;
    const stride = Math.max(2, Math.floor(w / 600));
    for (let x = 0; x < w; x += stride) {
      let c = 0;
      for (let y = y0; y < y1; y++) {
        const xx = Math.round(x + (y - y0) * tan);
        if (xx >= 0 && xx < w && bin[y * w + xx]) c++;
      }
      if (c > best) best = c;
    }
    return best / bandH;
  };
  let best = { deg: 0, s: score(0) };
  for (let d = -2.5; d <= 2.5; d += 0.5) {
    const s = score(d);
    if (s > best.s) best = { deg: d, s };
  }
  for (let d = best.deg - 0.4; d <= best.deg + 0.4; d += 0.1) {
    if (Math.abs(d - best.deg) < 1e-9) continue;
    const s = score(d);
    if (s > best.s) best = { deg: Math.round(d * 10) / 10, s };
  }
  return best.deg;
}

/* ------------------------------------------------------------
   5. ANCHORED BLOCK ASSIGNMENT
   ------------------------------------------------------------ */
/** Distribute the 17 blocks between the TIME anchor and the
 * rightmost feeder anchor, snapping boundaries to detected lines.
 * Returns per-block {x0,x1,lines,unreliable}. Pure. */
export function assignBlocks(lines, w, opts = {}) {
  const tuning = { ...STRIP_SCAN_TUNING, ...opts };
  if (!lines || lines.length < tuning.minLines) return null;
  // ANCHOR 1 — TIME block's left edge: first line inside the left 18%
  const leftLimit = w * 0.18;
  const timeLeft = lines.find((x) => x >= w * 0.02 && x <= leftLimit);
  if (timeLeft === undefined) return null;
  // ANCHOR 2 — rightmost strong line (the last feeder's right edge);
  // skip trailing margin lines that sit alone past 97% width
  const usable = lines.filter((x) => x > timeLeft && x < w * 0.985);
  if (!usable.length) return null;
  const rightEdge = usable[usable.length - 1];

  const totalWeight = ERP_BLOCKS.reduce((a, b) => a + b.weight, 0);
  const span = rightEdge - timeLeft;
  const out = [];
  let cursor = timeLeft;
  let wAcc = 0;
  for (const b of ERP_BLOCKS) {
    wAcc += b.weight;
    const ideal = timeLeft + (span * wAcc) / totalWeight;
    // snap to the nearest DETECTED line (self-calibration), staying
    // strictly right of the cursor
    let snap = ideal;
    let bestD = Infinity;
    for (const lx of lines) {
      if (lx <= cursor + 2) continue;
      const d = Math.abs(lx - ideal);
      if (d < bestD) { bestD = d; snap = lx; }
    }
    const x0 = cursor;
    const x1 = Math.min(w - 1, Math.max(cursor + 1, wAcc === totalWeight ? rightEdge : snap));
    const linesInside = lines.filter((lx) => lx > x0 && lx <= x1).length;
    out.push({
      id: b.id, label: b.label, keys: b.keys,
      x0, x1, w: x1 - x0, lines: linesInside,
      unreliable: (x1 - x0) < tuning.minBlockWidthPx || linesInside < 1,
    });
    cursor = x1;
  }
  return out;
}

/* ------------------------------------------------------------
   6. STRIP CROP — TIME labels + this block, one tall image
   ------------------------------------------------------------ */
export function cropStrip(canvasInfo, block, timeBlock, opts = {}) {
  const tuning = { ...STRIP_SCAN_TUNING, ...opts };
  const { el, w, h } = canvasInfo;
  const y0 = Math.floor(h * tuning.rowBandY[0]);
  const y1 = Math.floor(h * tuning.rowBandY[1]);
  const timeW = Math.max(24, timeBlock.w);
  const blockW = block.w;
  const gap = tuning.stripGapPx;
  const outW = timeW + gap + blockW;
  const outH = y1 - y0;

  const out = document.createElement('canvas');
  const scale = outH > 1600 ? 1600 / outH : 1;
  out.width = Math.round(outW * scale);
  out.height = Math.round(outH * scale);
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, out.width, out.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(el, timeBlock.x0, y0, timeW, outH, 0, 0, Math.round(timeW * scale), out.height);
  ctx.drawImage(el, block.x0, y0, blockW, outH, Math.round((timeW + gap) * scale), 0, Math.round(blockW * scale), out.height);
  return out.toDataURL('image/jpeg', 0.9).split(',')[1] || '';
}

/* ------------------------------------------------------------
   7. STRIP PROMPT + SCAN
   ------------------------------------------------------------ */
const TF_ORDER_NOTE =
  'This strip contains a TRANSFORMER block (★ TIER76 layout from the owner sheet). Sub-columns left→right: '
  + 'TAP (skip) | WINDING TEMP → WIND_TFx | 33kV VOLTAGE (≈33–35) → V33_TFx | Current R | Current Y | Current B → CUR_TFx | OIL TEMP → OIL_TFx | MW → LOAD_TFx | MVA (RIGHTMOST — do NOT read). '
  + 'The temperature BEFORE the currents is winding, the one AFTER the currents is oil (oil is 1–5 °C above winding, both 25–65). '
  + 'Copy MW as a decimal string, including a visible .0. If the point or digits are unclear, return null. MW is SECOND-from-right; MVA is the LAST column. Never swap them.';

export function buildStripPrompt(block, hours = []) {
  const targetList = hours.map((h) => `"${hourLabel(h)}"`).join(', ');
  const keyDesc = {
    CUR_GOLA: 'GOLA bay current — R|Y|B sub-cells, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_TF1: '63MVA T/F-1 current — R|Y|B sub-cells, Y-phase first; if smudged check R/Y/B for this bay and hour',
    LOAD_TF1: '63MVA T/F-1 Load MW',
    OIL_TF1: '63MVA T/F-1 oil temp — the sub-column right AFTER Current B',
    WIND_TF1: '63MVA T/F-1 winding temp — the 1st sub-column after TAP',
    V33_TF1: '63MVA T/F-1 33kV voltage — the 2nd sub-column after TAP (≈33–35)',
    CUR_TF2: '40MVA T/F-2 current — R|Y|B sub-cells, Y-phase first; if smudged check R/Y/B for this bay and hour',
    LOAD_TF2: '40MVA T/F-2 Load MW',
    OIL_TF2: '40MVA T/F-2 oil temp — the sub-column right AFTER Current B',
    WIND_TF2: '40MVA T/F-2 winding temp — the 1st sub-column after TAP',
    V33_TF2: '40MVA T/F-2 33kV voltage — the 2nd sub-column after TAP (≈33–35)',
    CUR_BASGAON: 'BANSGAON GRAMIN feeder current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_TEHSIL: 'BASGAON TEHSIL feeder current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_UNVAL: 'UNVAL feeder current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_GAJPUR: 'GAJPUR feeder current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_GOEL: 'GOEL feeder current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_TFI: '10MVA T/F-I current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_TFII: '10MVA T/F-II current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    CUR_CAP: 'CAP bank current — R|Y|B, Y-phase first; if smudged check R/Y/B for this bay and hour',
    V132: '132kV bus voltage, Y first; if unclear check the same hour R/Y/B',
    V33: '33kV bus voltage (≈32–35)',
  };
  const keyList = block.keys.map((k) => `"${k}"`).join(', ');
  const lines = block.keys.map((k) => `  "${k}" = ${keyDesc[k] || k}`).join('\n');
  return ''
    + 'TASK: A NARROW VERTICAL STRIP cut from a 132/33 kV substation daily log sheet (Kauriram). '
    + 'The LEFT thin column has the printed TIME labels (1-00 … 24-00). The RIGHT part has ONE equipment block\'s handwritten readings.\n'
    + (block.id === 'TF1' || block.id === 'TF2' ? TF_ORDER_NOTE + '\n' : '')
    + `TARGET_HOURS: [${targetList}] — read ONLY these rows (match the time label; the 24-00 row is the day's LAST row, midnight).\n`
    + 'RULES:\n'
    + '1. "ON"/"-ON-"/"-"/blank visible cell → 0. A WORD in a current cell — "B/D" (break-down), "S/D" (shut-down), "TRIP"/"TRIPPED", "BD", "SD", "NIL", "OFF", "ट्रिप" — ALSO means 0 (the bay was out of service) — output 0, never echo the word.\n'
    + '2. Devanagari digits ०१२३४५६७८९ → 0123456789. Keep decimals exact (137.5 ≠ 1375).\n'
    + '3. Values not visible in this strip → null. NEVER invent.\n'
    + '4. Read each digit carefully — distinguish 7 vs 2, 7 vs 9, 4 vs 9.\n'
    + '5. ★ TIER67 transformer-temperature day-pattern (helps re-check suspect digits): on a March–November sheet the oil/winding temps FALL slowly across the 3:00→7:00 rows and RISE slowly across the 9:00→19:00 rows (hourly steps ≈0–2 °C, never a sudden jump); on a December–February sheet they stay nearly FLAT (oil ≈ winding). A value jumping against this pattern is usually a misread (33 read for 53) — re-check that cell.\n\n'
    + 'OUTPUT: JSON ONLY, no markdown. Shape:\n'
    + `{"<hour>":{${block.keys.map((k) => `"${k}":<${k.startsWith('LOAD_TF')?'decimal string':'number'}|null>`).join(',')}}}\n`
    + `One key per TARGET hour, exactly these keys: ${keyList}\n`
    + (lines ? 'Column meanings:\n' + lines : '');
}

/* Strip-response extractor — tolerant hour/value normalisation WITHOUT
 * importing erpOcr.js (avoids a circular import). "-ON-"/"-"/blank
 * markers stay as strings so enforceZeroRules (owner fix #3) can do
 * its job on the RECOMBINED grid, never silently null them. */
export function stripExtract(parsed, blockKeys) {
  if (!parsed || typeof parsed !== 'object') return null;
  let src = parsed;
  if (parsed.grid && typeof parsed.grid === 'object') src = parsed.grid;
  const keys = new Set(blockKeys || []);
  /* ★ TIER56: whole hours 1..24; "0"/"00:00" = the midnight row
     at the day's END → slot 24; :30 peak rows are retired. */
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
    let s = String(v).trim().replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d));
    if (!s || s.toLowerCase() === 'null') return null;
    if (/^[-\u2013\u2014\s]*$/.test(s) || /^[-\u2013\u2014\s]*ON[-\u2013\u2014\s]*$/i.test(s)) return s; // marker → enforceZeroRules
    if (isErpZeroWord(s)) return s; // ★ TIER69: B/D, S/D, TRIP marker → enforceZeroRules
    const n = Number(s.replace(/,/g, ''));
    return Number.isFinite(n) ? n : null;
  };
  const grid = {};
  let filled = 0;
  for (const [hk, cells] of Object.entries(src)) {
    if (!cells || typeof cells !== 'object') continue;
    const h = normHour(hk);
    if (h === null) continue;
    const row = grid[h] || (grid[h] = {});
    for (const [rk, v] of Object.entries(cells)) {
      const key = String(rk).trim().toUpperCase();
      if (keys.size && !keys.has(key)) continue;
      const n = transformerPowerReviewLimit(key) !== null && !isErpZeroWord(v)
        ? readLegacyPhotoPower(key, v) : normVal(v);
      if (n !== null) { row[key] = n; filled++; }
    }
  }
  return filled ? { grid } : null;
}

/** Scan ONE strip via the shared Gemini engine (4-key rotation +
 * fallback chain). Returns {grid} of canonical rows for this block. */
export async function scanStrip(stripBase64, block, hours, opts = {}) {
  const prompt = buildStripPrompt(block, hours);
  return geminiVisionJson(stripBase64, {
    prompt,
    schema: null,
    modelChain: opts.modelChain || ['gemini-3.8-flash'], /* ★ T99: 3.1-pro 404 मरा — chain से हटा */
    preferKey: opts.preferKey,
    timeoutMs: opts.timeoutMs || 60000,
    maxOutputTokens: 8192,
    extract: (parsed) => stripExtract(parsed, block.keys),
  });
}

/* ------------------------------------------------------------
   8. ZERO RULES — after strip recombination (owner fix #3)
   ------------------------------------------------------------ */
export function enforceZeroRules(grid, keys) {
  const out = {};
  let zeros = 0;
  for (const [hStr, row] of Object.entries(grid || {})) {
    const nRow = {};
    for (const [k, v] of Object.entries(row || {})) {
      const sv = String(v);
      const curDef = ERP_CANONICAL_BY_KEY[k];
      const isCurKind = !!curDef && (curDef.kind === 'cur132' || curDef.kind === 'cur33');
      if (v === '-' || /^[-\u2013\u2014\s]*$/.test(sv) || /^[-\u2013\u2014\s]*ON[-\u2013\u2014\s]*$/i.test(sv)) {
        nRow[k] = 0; zeros++;
      } else if (isCurKind && isErpZeroWord(sv)) {
        /* ★ TIER69: B/D, S/D, TRIP जैसा word → 0 (करंट fields ही) */
        nRow[k] = 0; zeros++;
      } else {
        nRow[k] = v;
      }
    }
    out[hStr] = nRow;
  }
  return { grid: out, zerosApplied: zeros, keys: keys || [] };
}

/* ------------------------------------------------------------
   9. ORCHESTRATOR — the whole pipeline with graceful abstain
   ------------------------------------------------------------ */
/**
 * @param {string} imageDataUri  photo (data URI — original resolution
 *                               preferred; internal cap 3000px)
 * @param {number[]} hours      selected slots
 * @param {Object} opts         model/timeout/extract overrides
 * @returns {Promise<{grid, __stripReport}|null>} null = abstained
 */
export async function scanByStripsAuto(imageDataUri, hours, opts = {}) {
  const tuning = STRIP_SCAN_TUNING;
  const report = { skewDeg: 0, lines: 0, blocks: 0, blocksScanned: 0, unreliable: [], failed: [], ms: 0 };
  const t0 = Date.now();
  try {
    const canvasInfo = await makeCanvas(imageDataUri);
    const { ctx, w, h } = canvasInfo;
    const data = ctx.getImageData(0, 0, w, h).data;
    const gray = toGray(data, w, h);
    const bin = binarise(gray, w, h);

    const skew = estimateSkewDeg(bin, w, h);
    report.skewDeg = skew;
    let work = canvasInfo;
    let binWork = bin;
    if (Math.abs(skew) >= 0.3) {
      // de-skew: rotate the whole canvas once, re-binarise
      const rot = document.createElement('canvas');
      rot.width = w; rot.height = h;
      const rctx = rot.getContext('2d', { willReadFrequently: true });
      rctx.fillStyle = '#fff';
      rctx.fillRect(0, 0, w, h);
      rctx.translate(w / 2, h / 2);
      rctx.rotate((-skew * Math.PI) / 180);
      rctx.translate(-w / 2, -h / 2);
      rctx.drawImage(canvasInfo.el, 0, 0);
      const rdata = rctx.getImageData(0, 0, w, h).data;
      binWork = binarise(toGray(rdata, w, h), w, h);
      work = { el: rot, w, h };
    }

    const lines = detectVerticalLines(binWork, w, h);
    report.lines = lines.length;
    /* ★ TIER81 (05-Oct owner scan): strip-scan उस दिन "0 grid-lines"
       पर अब भी दम तोड़ रहा था। अब दो rescue-pass लगते हैं —
       (a) PORTRAIT RESCUE: Kauriram की sheet landscape है — अगर crop
           portrait आया (orientation-rescue उस दिन नहीं चला) तो
           vertical lines असल में horizontal हैं; पूरा canvas 90°
           घुमाकर दोबारा detect।
       (b) SENSITIVITY RESCUE: हल्की/धुँधली lines पर darkRatio 0.55
           बहुत सख़्त है — 0.40 + चौड़ा band (0.10–0.85) से दोबारा। */
    let effLines = lines;
    if (effLines.length < tuning.minLines) {
      const rot = document.createElement('canvas');
      rot.width = h; rot.height = w;
      const rctx = rot.getContext('2d', { willReadFrequently: true });
      rctx.fillStyle = '#fff';
      rctx.fillRect(0, 0, rot.width, rot.height);
      rctx.translate(h / 2, w / 2);
      rctx.rotate(Math.PI / 2);
      rctx.drawImage(work.el, -w / 2, -h / 2);
      const rdata = rctx.getImageData(0, 0, rot.width, rot.height).data;
      const rotBin = binarise(toGray(rdata, rot.width, rot.height), rot.width, rot.height);
      const rotLines = detectVerticalLines(rotBin, rot.width, rot.height);
      if (rotLines.length > effLines.length) {
        work = { el: rot, w: rot.width, h: rot.height };
        binWork = rotBin;
        effLines = rotLines;
        report.lines = rotLines.length;
        report.rescued = 'rotate90';
      }
    }
    if (effLines.length < tuning.minLines) {
      /* sensitivity pass — lower threshold + wider band on the CURRENT work */
      const softLines = detectVerticalLines(binWork, work.w, work.h, {
        darkRatio: 0.40,
        lineBandY: [0.10, 0.85],
      });
      if (softLines.length > effLines.length) {
        effLines = softLines;
        report.lines = softLines.length;
        report.rescued = report.rescued ? `${report.rescued}+sensitivity` : 'sensitivity';
      }
    }
    /* ★ T95 (10-Oct शाम की scan): तीनों pass के बाद भी "केवल 1
       grid-line" मिली थी — उस फोटो की स्याही इतनी हल्की थी कि
       c=12 वाली adaptive binarise ने rules को कागज़ से अलग ही
       नहीं पहचाना। चौथा SOFT-INK pass: उसी canvas को और मुलायम
       threshold (c=6) से दोबारा binarise — जो रेखाएँ आँख को
       दिखती हैं पर मशीन को नहीं दिखीं, वे यहाँ पकड़ में आती
       हैं। झूठी lines से बचने के लिए darkRatio 0.40 ही रखा —
       बस स्याही-पहचान मुलायम की, रेखा-गिनती की शर्त नहीं। */
    if (effLines.length < tuning.minLines) {
      try {
        const sctx = work.el.getContext('2d', { willReadFrequently: true });
        const sdata = sctx.getImageData(0, 0, work.w, work.h).data;
        const softBin = binarise(toGray(sdata, work.w, work.h), work.w, work.h, 31, 6);
        const softInkLines = detectVerticalLines(softBin, work.w, work.h, {
          darkRatio: 0.40,
          lineBandY: [0.12, 0.88],
        });
        if (softInkLines.length > effLines.length) {
          effLines = softInkLines;
          binWork = softBin; /* strips की cropping अब सॉफ्ट-स्याही नज़र से */
          report.lines = softInkLines.length;
          report.rescued = report.rescued ? `${report.rescued}+softink` : 'softink';
        }
      } catch { /* canvas पढ़ने में अड़चन — जो मिला है उसी से चलें */ }
    }
    if (effLines.length < tuning.minLines) {
      report.abstainReason = `केवल ${effLines.length} grid-lines मिलीं (≥${tuning.minLines} चाहिए) — strip-scan इस बार छोड़ रहा है`;
      return { grid: {}, __stripReport: report };
    }

    const blocks = assignBlocks(effLines, work.w);
    if (!blocks) {
      report.abstainReason = 'TIME/right anchor नहीं मिला — strip-sscan इस बार छोड़ रहा है';
      return { grid: {}, __stripReport: report };
    }
    report.blocks = blocks.length;
    const timeBlock = blocks[0];
    const scanBlocks = blocks.filter((b) => b.keys.length && !b.unreliable);
    report.unreliable = blocks.filter((b) => b.unreliable).map((b) => b.id);
    if (scanBlocks.length < tuning.minBlocksUsable) {
      report.abstainReason = `केवल ${scanBlocks.length} भरोसेमंद blocks — strip-scan इस बार छोड़ रहा है`;
      return { grid: {}, __stripReport: report };
    }

    const grid = {};
    let scanned = 0;
    /* ★ TIER72: batches 5 → 8 + हर strip अपनी Gemini key — कम
       sequential waves (12–15 मिनट वाली देरी का एक बड़ा हिस्सा
       यहीं था) और किसी एक key पर 429 का ढेर नहीं।
       ★ T92 (owner का कॉलम-आइडिया): एक ही लहर — 12 scannable
       blocks, batchSize 12 (हर strip अपनी key पर, T92 spread)।
       strip की wall-time आधी — और merge (हर भाग strip का इंतज़ार
       करता है) उतनी ही जल्दी खुलता है।
       ★ T93 NET LANES (10-Oct, 98.3 KB/s पर 0/4 scan के बाद):
       तेज़ नेट पर वही one-wave 12; धीमे पर लहरें छोटी (batchSize
       4) और हर strip-call लेन-कतार से — सारे भागों की uploads से
       मिलकर कुल concurrent uploads नेट-योजना (2-3) से ऊपर नहीं
       जाते (यही भीड़ 10-Oct की scan मार रही थी)। */
    const laneRun = (opts.lanes && typeof opts.lanes.run === 'function')
      ? (fn) => opts.lanes.run(fn)
      : (fn) => fn();
    const batchN = Number(opts.batchSize) > 0 ? Number(opts.batchSize) : STRIP_SCAN_TUNING.batchSize;
    for (const batch of stripBatches(scanBlocks, batchN)) {
      const settled = await Promise.allSettled(batch.map(async (b) => {
        const strip = cropStrip(work, b, timeBlock);
        return laneRun(() => scanStrip(strip, b, hours, { ...opts, preferKey: raceStartKey(scanBlocks.indexOf(b)) }));
      }));
      settled.forEach((res, j) => {
        const b = batch[j];
        if (res.status === 'fulfilled' && res.value && res.value.grid) {
          scanned++;
          for (const [hStr, cells] of Object.entries(res.value.grid)) {
            grid[hStr] = { ...(grid[hStr] || {}), ...cells };
          }
        } else {
          const err = res.status === 'rejected' ? res.reason : new Error('no grid');
          report.failed.push(`${b.id}: ${String(err?.message || err).slice(0, 120)}`);
        }
      });
    }
    report.blocksScanned = scanned;
    report.ms = Date.now() - t0;

    // ★ owner fix #3: zero rules AFTER strip recombination
    const zeroed = enforceZeroRules(grid);
    /* ★ TIER77: V33 (33kV bus) = T/F-1 voltage column — keep it as a strip voter */
    for (const row of Object.values(zeroed.grid || {})) {
      if (row && (row.V33 === undefined || row.V33 === null) && row.V33_TF1 !== undefined && row.V33_TF1 !== null) row.V33 = row.V33_TF1;
    }
    return { grid: zeroed.grid, __stripReport: { ...report, zerosApplied: zeroed.zerosApplied } };
  } catch (e) {
    report.abstainReason = `strip-scan error: ${String(e?.message || e).slice(0, 140)}`;
    report.ms = Date.now() - t0;
    return { grid: {}, __stripReport: report };
  }
}

/* ------------------------------------------------------------
   10. CALIBRATION OVERLAY (debug — draws detected lines/blocks)
   ------------------------------------------------------------ */
export function buildCalibrationOverlay(canvasInfo, lines, blocks) {
  const { el, w, h } = canvasInfo;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const ctx = out.getContext('2d');
  ctx.drawImage(el, 0, 0);
  ctx.strokeStyle = 'rgba(255,0,0,0.7)';
  ctx.lineWidth = 2;
  for (const x of lines || []) {
    ctx.beginPath();
    ctx.moveTo(x, h * 0.15);
    ctx.lineTo(x, h * 0.98);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(0,180,0,0.9)';
  for (const b of blocks || []) {
    ctx.strokeRect(b.x0, h * 0.15, b.x1 - b.x0, h * 0.83);
    ctx.fillStyle = 'rgba(0,120,0,1)';
    ctx.font = `${Math.max(10, Math.round(h / 90))}px sans-serif`;
    ctx.fillText(b.id, b.x0 + 3, h * 0.14);
  }
  return out.toDataURL('image/jpeg', 0.85);
}

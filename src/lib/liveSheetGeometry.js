import { detectErpTableQuad } from './erpTableDetection.js';
import { detectDailyReadingTable } from './dailyTableDetection.js';
import { estimateRuleSkew, rotateGrayToBinary } from './gridDeskew.js';
import { binarise } from './scanImagePixels.js';
import { findPaperQuad } from './autoCropBox.js';

function quarterTurn(gray, w, h) {
  const turned = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) turned[(w - 1 - x) * h + y] = gray[y * w + x];
  }
  return { gray: turned, w: h, h: w, toSource: ({ x, y }) => ({ x: w - 1 - y, y: x }) };
}

// Keep the longest ruled stroke on each scan line. A small gap allowance
// accommodates faint printing and the occasional handwritten interruption.
function longStrokes(binary, w, h, columns) {
  const lines = columns ? w : h, length = columns ? h : w;
  const pixel = (line, position) => columns ? binary[position * w + line] : binary[line * w + position];
  const strokes = [];
  let previous = -2;
  for (let line = 1; line < lines - 1; line++) {
    let start = -1, last = -4, bestStart = 0, bestEnd = 0;
    for (let position = 0; position < length; position++) {
      if (!(pixel(line, position) || pixel(line - 1, position) || pixel(line + 1, position))) continue;
      if (position - last > 3) start = position;
      last = position;
      if (last - start > bestEnd - bestStart) { bestStart = start; bestEnd = last; }
    }
    if (bestEnd - bestStart < length * (columns ? .26 : .37)) continue;
    const best = { line, start: bestStart, end: bestEnd, length: bestEnd - bestStart };
    if (line === previous + 1) {
      if (best.length > strokes.at(-1).length) strokes[strokes.length - 1] = best;
    } else strokes.push(best);
    previous = line;
  }
  return strokes;
}

function ruledTable(binary, w, h) {
  const rows = longStrokes(binary, w, h, false), cols = longStrokes(binary, w, h, true);
  if (rows.length < 8 || cols.length < 4) return null;
  const minRowCrossings = Math.max(4, Math.ceil(cols.length * .45));
  const inside = (v, a, b) => v >= a - 3 && v <= b + 3;
  const crossing = (r, c) => inside(c.line, r.start, r.end) && inside(r.line, c.start, c.end);
  const tableRows = rows.filter(r => cols.filter(c => crossing(r, c)).length >= minRowCrossings);
  if (tableRows.length < 8) return null;
  const tableCols = cols.filter(c => tableRows.filter(r => crossing(r, c)).length >= tableRows.length * .7);
  if (tableCols.length < 4) return null;
  const left = tableCols[0].line, right = tableCols.at(-1).line;
  const top = tableRows[0].line, bottom = tableRows.at(-1).line;
  if (right - left < w * .38 || bottom - top < h * .26) return null;
  return [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
}

// ERP's row detector alone can match evenly spaced stripes. Require actual
// vertical rules inside the quadrilateral before calling it a logsheet.
function hasErpColumns({ binary, w, h }, [tl, tr, br, bl]) {
  let peaks = 0, previous = false;
  for (let i = 3; i < 237; i++) {
    const u = i / 240;
    const top = { x: tl.x + (tr.x - tl.x) * u, y: tl.y + (tr.y - tl.y) * u };
    const bottom = { x: bl.x + (br.x - bl.x) * u, y: bl.y + (br.y - bl.y) * u };
    let ink = 0;
    for (let j = 0; j < 64; j++) {
      const v = .03 + .94 * (j + .5) / 64;
      const x = Math.round(top.x + (bottom.x - top.x) * v);
      const y = Math.round(top.y + (bottom.y - top.y) * v);
      if (x > 1 && x < w - 2 && y >= 0 && y < h) {
        const p = y * w + x;
        if (binary[p - 1] || binary[p] || binary[p + 1]) ink++;
      }
    }
    const supported = ink >= 33;
    if (supported && !previous) peaks++;
    if (peaks >= 6) return true;
    previous = supported;
  }
  return false;
}

function normalizedQuad(quad, map, w, h) {
  if (!quad || quad.length !== 4) return null;
  const points = quad.map(map).map(({ x, y }) => ({ x: x / w, y: y / h }));
  if (points.some(({ x, y }) => !Number.isFinite(x) || !Number.isFinite(y) || x < .006 || x > .994 || y < .006 || y > .994)) return null;
  const area = points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + p.x * next.y - p.y * next.x;
  }, 0) / 2;
  return Math.abs(area) >= .1 ? points : null;
}

function flipView(view) {
  const { binary, w, h } = view;
  return { binary: binary.slice().reverse(), w, h, toSource: ({ x, y }) => view.toSource({ x: w - 1 - x, y: h - 1 - y }) };
}

function detectionViews(frame) {
  const { gray, w, h } = frame;
  const binary = binarise(gray, w, h);
  const skew = estimateRuleSkew(binary, w, h, { maxDeg: 16 });
  const direct = { ...frame, binary };
  if (Math.abs(skew.deg) < 1.2 || skew.confidence < 1.15) return [direct];
  const corrected = rotateGrayToBinary(gray, w, h, skew.deg, binarise);
  return [{ ...corrected, toSource: p => frame.toSource(corrected.toSource(p)) }, direct];
}

// The camera preview is independent of the captured image: the coordinates
// below are for display only. The full-resolution OCR alignment still runs.
export function detectLiveSheet(gray, w, h, mode, checkPaper = true) {
  if (w < 100 || h < 100 || gray?.length !== w * h) return null;
  const stride = Math.max(1, Math.ceil(Math.max(w, h) / 360));
  const smallW = Math.floor(w / stride), smallH = Math.floor(h / stride);
  const small = new Uint8ClampedArray(smallW * smallH);
  for (let y = 0; y < smallH; y++) {
    for (let x = 0; x < smallW; x++) small[y * smallW + x] = gray[y * stride * w + x * stride];
  }
  const paper = checkPaper && findPaperQuad(small, smallW, smallH);
  if (paper) return { quad: paper, kind: 'paper' };
  const original = { gray, w, h, toSource: p => p };
  const daily = mode === 'daily';
  let ruled = null;
  const inspect = frame => {
    const views = detectionViews(frame);
    const detector = daily ? detectDailyReadingTable : detectErpTableQuad;
    for (const view of [...views, ...views.map(flipView)]) {
      const found = detector(view.binary, view.w, view.h);
      if (!found.ok || found.edgeClipped || found.bands < 4) continue;
      if (!daily && !hasErpColumns(view, found.quad)) continue;
      const quad = normalizedQuad(daily ? found.tableQuad : found.quad, view.toSource, w, h);
      if (quad) return { quad, kind: daily ? 'daily' : 'erp' };
    }
    for (const view of views) {
      const quad = normalizedQuad(ruledTable(view.binary, view.w, view.h), view.toSource, w, h);
      if (quad) { ruled = { quad, kind: 'ruled' }; break; }
    }
    return null;
  };
  // The wide ERP table may be sideways in a portrait preview. Try the wide
  // axis first; the display still uses the preview's original orientation.
  if (!daily) return inspect(w < h ? quarterTurn(gray, w, h) : original) || ruled;
  return inspect(original) || inspect(quarterTurn(gray, w, h)) || ruled;
}

/* ============================================================
   AUTO-FIT CROP (13-Nov-2026, owner request: "auto fit / Auto Grid")
   ------------------------------------------------------------
   Finds the sheet of paper in a photo so the crop screen opens
   already fitted to it instead of to the whole frame (table top,
   floor, fingers). The paper is the largest bright connected
   region; its bounding box (plus a small margin) is the crop.
   Returns null whenever the answer is doubtful — the crop screen
   then keeps its old full-image default, so this can never make a
   photo worse. Pure helpers are Node-testable.
   ============================================================ */

/** Otsu threshold of an 8-bit grey array. */
export function otsuThreshold(gray) {
  const hist = new Float64Array(256);
  for (let i = 0; i < gray.length; i++) hist[gray[i]]++;
  const total = gray.length;
  let sum = 0;
  for (let t = 0; t < 256; t++) sum += t * hist[t];
  let sumB = 0, wB = 0, best = 0, bestT = 127;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; bestT = t; }
  }
  return bestT;
}

/**
 * Bounding box of the paper in a grey image, as fractions of the image
 * ({x,y,w,h} in 0..1), or null when no clear sheet is visible.
 */
function findPaperComponent(gray, w, h) {
  if (gray?.length !== w * h || w < 16 || h < 16) return null;
  const t = otsuThreshold(gray);
  // Paper must be clearly brighter than the background.
  let bright = 0, dark = 0, nb = 0, nd = 0;
  for (let i = 0; i < gray.length; i++) {
    if (gray[i] > t) { bright += gray[i]; nb++; } else { dark += gray[i]; nd++; }
  }
  if (!nb || !nd || bright / nb - dark / nd < 40) return null;

  // Bright mask, closed a little so ink lines don't split the sheet.
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < mask.length; i++) mask[i] = gray[i] > t ? 1 : 0;
  const closed = new Uint8Array(w * h);
  const r = Math.max(1, Math.round(Math.min(w, h) / 120));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask[y * w + x]) { closed[y * w + x] = 1; continue; }
      let a = 0, b = 0, c = 0, d = 0;
      for (let k = 1; k <= r; k++) {
        if (x - k >= 0 && mask[y * w + x - k]) a = 1;
        if (x + k < w && mask[y * w + x + k]) b = 1;
        if (y - k >= 0 && mask[(y - k) * w + x]) c = 1;
        if (y + k < h && mask[(y + k) * w + x]) d = 1;
      }
      if ((a && b) || (c && d)) closed[y * w + x] = 1;
    }
  }

  // Largest 4-connected bright component.
  const label = new Int32Array(w * h);
  const stack = new Int32Array(w * h);
  let bestArea = 0, box = null, id = 0;
  for (let s = 0; s < closed.length; s++) {
    if (!closed[s] || label[s]) continue;
    id++;
    let top = 0, area = 0, x0 = w, y0 = h, x1 = -1, y1 = -1;
    stack[top++] = s; label[s] = id;
    while (top) {
      const p = stack[--top], x = p % w, y = (p / w) | 0;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x > 0 && closed[p - 1] && !label[p - 1]) { label[p - 1] = id; stack[top++] = p - 1; }
      if (x < w - 1 && closed[p + 1] && !label[p + 1]) { label[p + 1] = id; stack[top++] = p + 1; }
      if (y > 0 && closed[p - w] && !label[p - w]) { label[p - w] = id; stack[top++] = p - w; }
      if (y < h - 1 && closed[p + w] && !label[p + w]) { label[p + w] = id; stack[top++] = p + w; }
    }
    if (area > bestArea) { bestArea = area; box = { x0, y0, x1, y1, id }; }
  }
  return box ? { ...box, bestArea, label } : null;
}

export function findPaperBox(gray, w, h, { margin = 0.012, minArea = 0.2, maxArea = 0.94 } = {}) {
  const box = findPaperComponent(gray, w, h);
  if (!box) return null;
  const bw = box.x1 - box.x0 + 1, bh = box.y1 - box.y0 + 1;
  const boxArea = (bw * bh) / (w * h);
  // Too small = not a sheet; too large = sheet already fills the frame.
  if (boxArea < minArea || boxArea > maxArea) return null;
  // A real sheet fills most of its own bounding box.
  if (box.bestArea / (bw * bh) < 0.6) return null;
  const x = Math.max(0, box.x0 / w - margin), y = Math.max(0, box.y0 / h - margin);
  const x2 = Math.min(1, (box.x1 + 1) / w + margin), y2 = Math.min(1, (box.y1 + 1) / h + margin);
  return { x, y, w: x2 - x, h: y2 - y };
}

const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const areaOf = points => Math.abs(points.reduce((sum, p, i) => {
  const next = points[(i + 1) % points.length];
  return sum + p.x * next.y - p.y * next.x;
}, 0)) / 2;

function hullHalf(points) {
  const half = [];
  for (const point of points) {
    while (half.length >= 2 && cross(half.at(-2), half.at(-1), point) <= 0) half.pop();
    half.push(point);
  }
  return half.slice(0, -1);
}

/** Four visible paper corners as fractions of the original preview. */
export function findPaperQuad(gray, w, h) {
  return hullQuad(findPaperComponent(gray, w, h), w, h);
}

function hullQuad(sheet, w, h) {
  const border = Math.max(2, Math.round(Math.min(w, h) * .01));
  if (!sheet || sheet.bestArea < w * h * .14 || sheet.x0 <= border || sheet.y0 <= border || sheet.x1 >= w - 1 - border || sheet.y1 >= h - 1 - border) return null;
  const perimeter = [];
  for (let y = sheet.y0; y <= sheet.y1; y++) {
    let left = sheet.x0, right = sheet.x1;
    while (left <= right && sheet.label[y * w + left] !== sheet.id) left++;
    if (left > right) continue;
    while (right > left && sheet.label[y * w + right] !== sheet.id) right--;
    perimeter.push({ x: left, y }, { x: right, y });
  }
  perimeter.sort((a, b) => a.x - b.x || a.y - b.y);
  const hull = [...hullHalf(perimeter), ...hullHalf(perimeter.reverse())];
  const hullArea = areaOf(hull);
  if (hull.length < 4 || hullArea < w * h * .18 || sheet.bestArea / hullArea < .75) return null;
  const corners = [...hull];
  // Remove small convex deviations from the paper edge until four corners remain.
  while (corners.length > 4) {
    let min = Infinity, remove = 0;
    for (let i = 0; i < corners.length; i++) {
      const lost = cross(corners[(i + corners.length - 1) % corners.length], corners[i], corners[(i + 1) % corners.length]);
      if (lost < min) { min = lost; remove = i; }
    }
    corners.splice(remove, 1);
  }
  if (areaOf(corners) < hullArea * .92 || corners.some((p, i) => {
    const next = corners[(i + 1) % corners.length];
    return Math.hypot(p.x - next.x, p.y - next.y) < Math.min(w, h) * .2;
  })) return null;
  return corners.map(({ x, y }) => ({ x: x / w, y: y / h }));
}

// Fit each paper edge independently. A hand or cable attached to one part
// of the silhouette should not pull the whole quadrilateral towards it.
function fitPaperEdge(samples, tolerance) {
  let best = [];
  const stride = Math.max(1, Math.floor(samples.length / 18));
  for (let i = 0; i < samples.length; i += stride) {
    for (let j = i + stride; j < samples.length; j += stride) {
      const [a, b] = [samples[i], samples[j]];
      const slope = (b.v - a.v) / (b.u - a.u);
      if (Math.abs(slope) > .65) continue;
      const intercept = a.v - slope * a.u;
      const support = samples.filter(p => Math.abs(p.v - slope * p.u - intercept) <= tolerance);
      if (support.length > best.length) best = support;
    }
  }
  if (best.length < Math.max(8, samples.length * .62)) return null;
  const u = best.reduce((s, p) => s + p.u, 0) / best.length;
  const v = best.reduce((s, p) => s + p.v, 0) / best.length;
  let cov = 0, variance = 0;
  for (const p of best) { cov += (p.u - u) * (p.v - v); variance += (p.u - u) ** 2; }
  const slope = cov / variance;
  return { slope, offset: v - slope * u };
}

function scanPaperSides(sheet, w, h, vertical) {
  const [start, end, length] = vertical ? [sheet.y0, sheet.y1, w] : [sheet.x0, sheet.x1, h];
  const near = [], far = [];
  for (let n = 0; n < 56; n++) {
    const u = Math.round(start + (end - start) * (.12 + .76 * n / 55));
    const inside = v => sheet.label[vertical ? u * w + v : v * w + u] === sheet.id;
    let lo = 0, hi = length - 1;
    while (lo < hi && !inside(lo)) lo++;
    while (hi > lo && !inside(hi)) hi--;
    if (hi - lo < length * .2) continue;
    near.push({ u, v: lo }); far.push({ u, v: hi });
  }
  return [near, far].map(samples => fitPaperEdge(samples, Math.max(1.7, length * .009)));
}

// A bright sheet may just graze the frame. Require physical evidence on
// all four edges and keep any inferred intersections inside the photograph.
export function detectPaperOutline(gray, w, h) {
  const sheet = findPaperComponent(gray, w, h);
  if (!sheet || sheet.bestArea < w * h * .14) return null;
  const [left, right] = scanPaperSides(sheet, w, h, true);
  const [top, bottom] = scanPaperSides(sheet, w, h, false);
  if (left && right && top && bottom) {
    const meet = (col, row) => {
      const x = (col.offset + col.slope * row.offset) / (1 - col.slope * row.slope);
      return { x: x / w, y: (row.offset + row.slope * x) / h };
    };
    const quad = [meet(left, top), meet(right, top), meet(right, bottom), meet(left, bottom)];
    const area = areaOf(quad);
    if (area >= .18 && area <= .97 && sheet.bestArea / (w * h * area) > .73 &&
        quad.every((p,i) => cross(p,quad[(i+1)%4],quad[(i+2)%4]) > 0 && p.x >= -.024 && p.x <= 1.024 && p.y >= -.024 && p.y <= 1.024) &&
        quad.every((p,i) => {
          const b = quad[(i+1)%4], dx=(b.x-p.x)*w, dy=(b.y-p.y)*h, len=Math.hypot(dx,dy);
          const step=Math.max(2,Math.min(w,h)*.012), nx=-dy/len*step, ny=dx/len*step;
          let votes=0;
          for(let j=1;j<=20;j++){
            const x=(p.x+(b.x-p.x)*j/21)*w, y=(p.y+(b.y-p.y)*j/21)*h;
            const ix=Math.round(x+nx), iy=Math.round(y+ny), ox=Math.round(x-nx), oy=Math.round(y-ny);
            if(Math.min(ix,ox)<0 || Math.max(ix,ox)>=w || Math.min(iy,oy)<0 || Math.max(iy,oy)>=h) continue;
            if(gray[iy*w+ix]-gray[oy*w+ox]>18) votes++;
          }
          return votes>=6;
        })) {
      return quad.map(p=>({x:Math.max(0,Math.min(1,p.x)),y:Math.max(0,Math.min(1,p.y))}));
    }
  }
  const hull = hullQuad(sheet, w, h);
  if (!hull) return null;
  const first = hull.reduce((a, p, i) => p.x*w + p.y*h < hull[a].x*w + hull[a].y*h ? i : a, 0);
  return [...hull.slice(first), ...hull.slice(0, first)];
}

// Neutral paper stays bright even when a blue desk has similar luminance.
// Average source pixels in each sample: fine printed rules should not split
// the sheet into isolated white cells in either the live or shutter view.
export function paperOutlineFromPixels(rgba, width, height) {
  const scale = Math.min(1, 420 / Math.max(width, height));
  const w = Math.round(width * scale), h = Math.round(height * scale);
  const gray = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = 4 * (Math.floor((y + .5) * height / h) * width + Math.floor((x + .5) * width / w));
    const r = rgba[i], g = rgba[i+1], b = rgba[i+2];
    gray[y*w+x] = .7 * Math.min(r,g,b) + .3 * (.299*r + .587*g + .114*b);
  }
  return detectPaperOutline(gray,w,h);
}

/** Browser helper: paper box for an <img> element (fractions), or null. */
export function paperBoxForImage(img, size = 360) {
  try {
    const W = img.naturalWidth, H = img.naturalHeight;
    if (!W || !H) return null;
    const k = Math.min(1, size / Math.max(W, H));
    const w = Math.max(16, Math.round(W * k)), h = Math.max(16, Math.round(H * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data, gray = new Uint8Array(w * h);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) gray[i] = (d[p] * 299 + d[p + 1] * 587 + d[p + 2] * 114) / 1000;
    return findPaperBox(gray, w, h);
  } catch { return null; }
}

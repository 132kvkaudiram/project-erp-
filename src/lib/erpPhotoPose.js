import { detectErpTableQuadTilted } from './erpTableDetection.js';
import { validGridQuad } from './erpGridAlignment.js';
import { binarise } from './scanImagePixels.js';
import { estimateRuleConvergence } from './gridPerspective.js';
import { refineErpOuterEndpoints,measureErpOuterEndpoints } from './erpOuterRuleEvidence.js';

export function turnGray(gray, w, h, turns) {
  if (!turns) return { gray, w, h };
  const width = turns % 2 ? h : w, height = turns % 2 ? w : h;
  const result = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tx = turns === 1 ? y : turns === 2 ? w - 1 - x : h - 1 - y;
      const ty = turns === 1 ? w - 1 - x : turns === 2 ? h - 1 - y : x;
      result[ty * width + tx] = gray[y * w + x];
    }
  }
  return { gray: result, w: width, h: height };
}

export function erpPhotoTurnOrder(w, h) {
  return w < h ? [1, 3, 0, 2] : [0, 2, 1, 3];
}

// `cache` (a Map) keeps the turned frame, its binary image and the measured
// rule convergence of each quarter turn, so the wide second pass of the pose
// search does not repeat the most expensive measurements.
export function measureErpPhotoTurn(gray, w, h, turns, { wide = false, cache } = {}) {
  let prepared = cache?.get(turns);
  if (!prepared) {
    const frame = turnGray(gray, w, h, turns), binary = binarise(frame.gray, frame.w, frame.h);
    prepared = { frame, binary, convergence: estimateRuleConvergence(binary, frame.w, frame.h) };
    cache?.set(turns, prepared);
  }
  const { frame, binary, convergence } = prepared;
  let detection = detectErpTableQuadTilted(binary, frame.w, frame.h,
    { gray: frame.gray, threshold: binarise, wide, convergence });
  if (detection.ok && !validGridQuad(detection.quad, frame.w, frame.h)) {
    return { turns, w: frame.w, h: frame.h, detection: { ok: false, reason: 'टेबल के चार कोने साफ नहीं मिले।' } };
  }
  if(detection.ok){
    const refined=detection.edgeClipped?{quad:detection.quad,boundaryEvidence:measureErpOuterEndpoints(binary,frame.w,frame.h,detection.quad,detection.rowFractions)}:refineErpOuterEndpoints(binary,frame.w,frame.h,detection.quad,detection.rowFractions);
    detection={...detection,...refined,edgeClipped:!!detection.edgeClipped||refined.quad.some(p=>p.x<4||p.y<4||p.x>frame.w-5||p.y>frame.h-5)};
  }
  return { turns, w: frame.w, h: frame.h, detection };
}

// A valid 28-row sequence can be found upside down. Use the ruled form
// header as positive orientation evidence before switching an accepted turn.
export function chooseErpPhotoTurn(candidates, fallbackTurn) {
  const detected = candidates.filter(({ detection }) => detection.ok);
  const withHeader = detected.filter(({ detection }) => {
    const { above = 0, below = 0 } = detection.orientationEvidence || {};
    return above >= .62 && above - below >= .15;
  });
  if (withHeader.length === 1) return { ...withHeader[0], orientationBasis: 'printed-header' };
  // A clear header can establish orientation even when the far edge is cut.
  // Keep edgeClipped so the alignment view asks the operator to check that edge.
  const fallback = detected.find(candidate => candidate.turns === fallbackTurn && !candidate.detection.edgeClipped);
  if (fallback) return { ...fallback, orientationBasis: 'photo-orientation' };
  return null;
}

export async function findErpPhotoPose(gray, w, h, { signal, onProgress } = {}) {
  const order = erpPhotoTurnOrder(w, h), candidates = [], cache = new Map();
  // Check the expected direction AND its opposite, so a row chain cannot
  // silently label an upside-down 24:00 row as 01:00.
  for (const wide of [false, true]) {
    for (const turns of order) {
      if (signal?.aborted) return null;
      onProgress?.(`टेबल की दिशा और सीमा जाँच रहे हैं… ${turns * 90}°`);
      await new Promise(resolve => setTimeout(resolve, 0));
      const candidate = measureErpPhotoTurn(gray, w, h, turns, { wide, cache });
      const old = candidates.findIndex(item => item.turns === turns);
      if (old < 0) candidates.push(candidate);
      else if (candidate.detection.ok &&
        (!candidates[old].detection.ok || !candidate.detection.edgeClipped)) candidates[old] = candidate;
      if (turns === order[1]) {
        const found = chooseErpPhotoTurn(candidates, order[0]);
        if (found) return found;
      }
    }
    const found = chooseErpPhotoTurn(candidates, order[0]);
    if (found) return found;
  }
  return null;
}

/* ============================================================
   ERP SHEET ORIENTATION (TIER63) — portrait-photo rescue
   ------------------------------------------------------------
   ★ Root cause of the 19-Sep-2026 scan's "ढेर सारी गलतियाँ":
   the physical sheet is LANDSCAPE (references 4096×1864) but
   the phone photo came out PORTRAIT (2124×3816) — the sheet
   lay rotated 90° in the frame. That day:
     • strip-scan found no vertical rule lines (they were
       horizontal) → the structural voter ABSTAINED
     • each DIVIDE chunk had a single reader on a rotated grid
       → systematic column slips (oil↔winding swap in hours
       1-6, DCV=120 in 13-18, 3↔8 misreads like 33→83 in the
       evening)
   FIX STRATEGY (this module):
     1. Portrait photos (h > 1.15·w) are ALWAYS rotated — the
        form is landscape by construction.
     2. Direction is decided by ONE tiny Gemini call (a ~480px
        preview, JSON answer NONE/ROTATE_CW/ROTATE_CCW) — live
        word-verified 25-Sep-2026 on the owner's actual photo
        (answer ROTATE_CCW = the verified-correct rotation).
     3. If that call fails, a pure ink-band heuristic runs as
        fallback (header band vs foot band density); when even
        that is unconfident the pipeline does NOT guess — the
        operator's crop-modal Rotate button stays the fix.
   Pure helpers are Node-testable without canvas.
   ============================================================ */

/** mean of a grayscale array (Uint8|Float, any length) */
function meanOf(arr) {
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / Math.max(1, arr.length);
}

/** dark-pixel density of a VERTICAL band [x0,x1) of a WxH gray
 *  image (outer 4% of rows ignored — photo edges catch shadows). */
export function bandDensityTall(gray, w, x0, x1) {
  const h = Math.floor(gray.length / w);
  const y0 = Math.floor(h * 0.04);
  const y1 = Math.floor(h * 0.96);
  const thr = meanOf(gray) * 0.75; // paper bright, ink/shadow dark
  let dark = 0;
  for (let y = y0; y < y1 && y < h; y++) {
    const row = y * w;
    for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
      if (gray[row + x] < thr) dark++;
    }
  }
  return dark / Math.max(1, (Math.min(y1, h) - y0) * (Math.min(w, x1) - Math.max(0, x0)));
}

/**
 * Pure fallback heuristic — which edge of a PORTRAIT photo carries
 * the sheet's header. Rotating a portrait photo CW moves its LEFT
 * column to the top; CCW moves its RIGHT column to the top. The
 * printed header band (dense title + bay names) is always the
 * inkier edge, the foot (signatures/remarks) the sparser one.
 * Refuses to guess when the two bands are within 15% of each
 * other (on the owner's real photo they WERE too close — which is
 * exactly why the AI call comes first).
 * @returns {{rotate:'none'|'cw'|'ccw', portrait:boolean, confidence:number}}
 */
export function detectSheetOrientation(gray, w, h) {
  const portrait = h > w * 1.15;
  if (!portrait) {
    /* landscape: no auto-rotate (a wrong flip is worse than a rare
       upside-down photo — the crop modal's Rotate covers that) */
    return { rotate: 'none', portrait: false, confidence: 1 };
  }
  const b = Math.max(2, Math.round(w * 0.16));
  const left = bandDensityTall(gray, w, 0, b);
  const right = bandDensityTall(gray, w, w - b, w);
  if (left > right * 1.15) return { rotate: 'cw', portrait: true, confidence: Math.round((left / Math.max(1e-9, right)) * 100) / 100 };
  if (right > left * 1.15) return { rotate: 'ccw', portrait: true, confidence: Math.round((right / Math.max(1e-9, left)) * 100) / 100 };
  return { rotate: 'none', portrait: true, confidence: Math.round((left / Math.max(1e-9, right)) * 100) / 100 };
}

/** Map a model/llm answer string to a rotate direction.
 *  Accepts the JSON form {"action":"ROTATE_CCW"} already parsed
 *  (pass the string) or the bare token. Pure. */
export function normalizeOrientationAnswer(raw) {
  const a = String(raw || '').toUpperCase().replace(/[^A-Z_0-9]/g, '');
  if (a === 'ROTATE_CW' || a === 'CW' || a === '90') return 'cw';
  if (a === 'ROTATE_CCW' || a === 'CCW' || a === '270' || a === 'ROTATE_ANTI') return 'ccw';
  if (a === 'ROTATE_180' || a === '180' || a === 'UPSIDE_DOWN' || a === 'FLIP') return '180';
  return 'none'; // NONE / anything else — do not guess
}

/** The prompt used for the orientation AI call (exported for tests). */
export const ORIENT_PROMPT = ''
  + 'Look at this photo of a printed landscape-form log sheet (a substation daily log sheet with Hindi + English printed text and handwritten numbers). '
  + 'The printed text may be rotated. Decide the ONE action that makes the printed text upright and readable when applied to THIS photo. '
  + 'Reply JSON only, exactly one of: {"action":"NONE"} or {"action":"ROTATE_CW"} (turn the whole photo 90 degrees clockwise) '
  + 'or {"action":"ROTATE_CCW"} (turn the whole photo 90 degrees counter-clockwise) '
  + 'or {"action":"ROTATE_180"} (the photo is upside down: printed headings are at the bottom and read upside down). '
  + 'If the photo is TALLER than it is wide, it is definitely rotated 90 degrees — choose ROTATE_CW or ROTATE_CCW.';

/* ------------------------------------------------------------
   Canvas glue (browser only — thin; pure core stays testable)
   ------------------------------------------------------------ */

/** Rotate a canvas/image element 90° cw / ccw (or 180). Returns a
 *  NEW canvas; the source is untouched. Geometry verified:
 *  'cw'  → source LEFT  column becomes the top row
 *  'ccw' → source RIGHT column becomes the top row  */
export function rotateCanvas(sourceEl, dir) {
  const w = sourceEl.width, h = sourceEl.height;
  const out = document.createElement('canvas');
  if (dir === 'cw') {
    out.width = h; out.height = w;
    const ctx = out.getContext('2d');
    ctx.translate(h, 0); ctx.rotate(Math.PI / 2);
    ctx.drawImage(sourceEl, 0, 0);
  } else if (dir === 'ccw') {
    out.width = h; out.height = w;
    const ctx = out.getContext('2d');
    ctx.translate(0, w); ctx.rotate(-Math.PI / 2);
    ctx.drawImage(sourceEl, 0, 0);
  } else {
    out.width = w; out.height = h;
    const ctx = out.getContext('2d');
    ctx.translate(w, h); ctx.rotate(Math.PI);
    ctx.drawImage(sourceEl, 0, 0);
  }
  return out;
}

/** canvas → dataURL with EXIF-free, clean re-encode */
export function canvasToDataUrl(el, quality = 0.92) {
  return el.toDataURL('image/jpeg', quality);
}

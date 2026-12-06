/* ── Pure zoom-viewer math (TIER34.2 — चरण 4 Review Speed) ──
   Extracted from ZoomableImage.jsx so the gesture math is unit-
   testable from Node (tests can't import .jsx — no JSX parser).
   The component stays presentational; every rule below is a
   contract the tests pin.

   Coordinate model — CENTER-RELATIVE px: the image element is
   centered in the viewport and transformed with
   `translate(x,y) scale(s)`. A content point c (px from image
   center) lands at screen position (relative to viewport CENTER)
        screen = c·s + t          (t = {x, y} = the translate)
   Touch/mouse coordinates are ABSOLUTE (clientX/Y), so the
   component converts them with relPoint() before calling these
   functions — the pure math never needs the viewport size:
     • keeping content point c pinned under center-relative
       focus f:  t' = f − (f − t)·(s'/s)            (zoomAtTransform)
     • two-finger pinch anchored at the start midpoint m0
       (center-relative):
           s  = s0 · d/d0
           t' = m − (m0 − t0)·(s/s0)                (pinchTransform)
   All functions are pure + total (bad input → safe fallback). */

/** Convert an ABSOLUTE viewport point (clientX/Y) to
 *  CENTER-RELATIVE px (the frame the transform math needs). */
export function relPoint(clientX, clientY, viewportW, viewportH) {
  const w = Number.isFinite(viewportW) ? viewportW : 0;
  const h = Number.isFinite(viewportH) ? viewportH : 0;
  return {
    x: (Number.isFinite(clientX) ? clientX : 0) - w / 2,
    y: (Number.isFinite(clientY) ? clientY : 0) - h / 2,
  };
}

export const ZOOM_MAX_SCALE = 6;
export const ZOOM_MIN_SCALE = 1;
export const ZOOM_DOUBLE_TAP_SCALE = 2.5;

/** Clamp a zoom state to sane bounds: scale ∈ [1, 6], translate
 *  limited so the image center stays within 80·scale px of the
 *  viewport center (the photo can never fly fully off-screen). */
export function clampZoomState(scale, x, y, maxScale = ZOOM_MAX_SCALE) {
  const s = Number.isFinite(scale) ? Math.min(Math.max(scale, ZOOM_MIN_SCALE), maxScale) : ZOOM_MIN_SCALE;
  const slack = s * 80;
  const cx = Number.isFinite(x) ? Math.min(Math.max(x, -slack), slack) : 0;
  const cy = Number.isFinite(y) ? Math.min(Math.max(y, -slack), slack) : 0;
  return { scale: s, x: cx, y: cy };
}

/** Distance between two touches (0 when either is missing). */
export function touchDistance(t1, t2) {
  if (!t1 || !t2) return 0;
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

/** Midpoint of two touches ({0,0} when either is missing). */
export function touchMidpoint(t1, t2) {
  if (!t1 || !t2) return { x: 0, y: 0 };
  return { x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 };
}

/** Anchored pinch → next zoom state.
 *  @param g gesture start: { startScale, startDist, startMid:{x,y}
 *             (CENTER-RELATIVE), startTranslate:{x,y} }
 *  @param dist current finger distance (px)
 *  @param mid  current finger midpoint (CENTER-RELATIVE px)
 *  Uses ONLY gesture-start values — immune to stale React state
 *  during rAF-batched touchmove floods. Total: a missing/invalid
 *  gesture degrades to the IDENTITY transform (never a wild zoom). */
export function pinchTransform(g, dist, mid) {
  const gestureValid =
    g && Number.isFinite(g.startScale) && g.startScale > 0 &&
    Number.isFinite(g.startDist) && g.startDist > 0;
  if (!gestureValid) return { scale: ZOOM_MIN_SCALE, x: 0, y: 0 };
  const s0 = g.startScale;
  const d0 = g.startDist;
  const t0 = { x: Number.isFinite(g.startTranslate?.x) ? g.startTranslate.x : 0,
               y: Number.isFinite(g.startTranslate?.y) ? g.startTranslate.y : 0 };
  const m0 = { x: Number.isFinite(g.startMid?.x) ? g.startMid.x : 0,
               y: Number.isFinite(g.startMid?.y) ? g.startMid.y : 0 };
  const d = Number.isFinite(dist) && dist > 0 ? dist : d0;
  const m = { x: Number.isFinite(mid?.x) ? mid.x : m0.x,
              y: Number.isFinite(mid?.y) ? mid.y : m0.y };
  const s = (s0 * d) / d0;
  const k = s / s0;
  return {
    scale: s,
    x: m.x - (m0.x - t0.x) * k,
    y: m.y - (m0.y - t0.y) * k,
  };
}

/** Zoom by a factor keeping the CENTER-RELATIVE focus (fx, fy)
 *  anchored — the content under that point stays under it. */
export function zoomAtTransform(prev, factor, fx, fy, maxScale = ZOOM_MAX_SCALE) {
  const s = Number.isFinite(prev?.scale) ? prev.scale : ZOOM_MIN_SCALE;
  const x = Number.isFinite(prev?.x) ? prev.x : 0;
  const y = Number.isFinite(prev?.y) ? prev.y : 0;
  const nextScale = s * factor;
  const k = nextScale / s;
  return clampZoomState(nextScale, fx - (fx - x) * k, fy - (fy - y) * k, maxScale);
}

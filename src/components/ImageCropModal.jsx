import {rotateOcrCanvas} from '../lib/ocrCanvasRotation.js';
import {paperBoxForImage} from '../lib/autoCropBox.js';
import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';

/**
 * ImageCropModal — crop a captured / gallery photo before sending to OCR.
 *
 * Interaction model (upgraded 31-Aug-2026 — previously you could only
 * draw a rectangle from scratch; it could not be adjusted afterwards):
 *   - Drag on the photo          → draw a NEW selection rectangle
 *   - Drag INSIDE the rectangle  → MOVE the selection
 *   - Drag an EDGE handle        → resize left / right / top / bottom side
 *   - Drag a CORNER handle       → resize two sides at once
 *   - Double-click / double-tap  → reset selection to the full photo
 * All of the above work with mouse AND touch via unified Pointer Events
 * (single code path — no separate mouse/touch handlers).
 *
 * Usage:
 *   {cropModal && (
 *     <ImageCropModal
 *       imageSrc={cropModal}
 *       onCrop={handleCroppedPhoto}
 *       onCancel={() => setCropModal(null)}
 *     />
 *   )}
 *
 * QUIET SURFACE (05-Sep-2026, operator feedback “direction bar disturbs
 * while cropping”): the old violet header bar — the “✂️ Crop Photo”
 * heading plus its one-line interaction instructions — is GONE. It ate
 * ~64px of vertical space and visually competed with the photo while
 * the operator was mid-selection. Cancel is still one tap away in the
 * footer (“✕ बंद करें”), rotate / reset are footer buttons with Hindi
 * tooltips, and double-tap still resets to the full photo, so nothing
 * functional was lost — the crop surface is now just the photo.
 *
 * ★ PORTRAIT FIT FIX (07-Sep-2026, owner device report: “portrait फोटो
 *   में ऊपर और नीचे से crop करने के लिए बॉर्डर नहीं दिखता, सिर्फ बग़ाल
 *   से manage हो पाता है; landscape फोटो ठीक crop होती है”): the photo
 *   size used to be budgeted against a HARDCODED 190px chrome guess
 *   (window.innerHeight − 190). On narrow phones the footer actually
 *   eats far more (tip line + buttons wrapping into 2-3 rows + paddings
 *   ≈ 200-260px), so a tall portrait photo rendered TALLER than the
 *   visible area. The centered image area then clipped it symmetrically
 *   from the top AND bottom, and because the crop surface owns every
 *   touch (touch-action none — no scrolling), the operator could
 *   neither see nor reach the top/bottom edges: portrait photos were
 *   only croppable from the sides, exactly as reported. Landscape
 *   photos are width-limited so they always fit vertically — that is
 *   why they cropped “fine”. Four changes kill this bug class for good:
 *     1. MEASURED fit — the real footer height is read from the live
 *        DOM (footerRef) and the photo is fitted into
 *        (0.95 × viewport − measured footer − paddings), so the WHOLE
 *        photo is always on screen and every edge is reachable.
 *     2. The dim outside the selection is now drawn as FOUR rect
 *        divs instead of the old 9999px box-shadow. That shadow trick
 *        needed the photo container to clip it, which also half-sliced
 *        the top/bottom pill handles and corner handles that overhang
 *        the photo edge (they translate 50% beyond the edge — a 4px
 *        sliver was all that survived). With rect dims nothing clips,
 *        so every handle is fully visible on all four sides.
 *     3. A resize listener re-fits the photo and proportionally
 *        rescales the selection when the window / device orientation
 *        changes — a portrait photo can never silently re-overflow.
 *     4. <img onError> is handled: a corrupt / unreadable photo now
 *        shows a friendly note (photo stays retained) instead of a
 *        dead 0×0 crop surface with no way forward.
 */

// Grab tolerances in DISPLAY coordinates (px).
const EDGE_HIT = 14;   // how close to a side counts as a side-grab
const CORNER_HIT = 18; // how close to a corner counts as a corner-grab
const MIN_CROP = 10;   // minimum selectable size (display px)

const CURSORS = {
  draw: 'crosshair',
  move: 'move',
  left: 'ew-resize',
  right: 'ew-resize',
  top: 'ns-resize',
  bottom: 'ns-resize',
  tl: 'nwse-resize',
  br: 'nwse-resize',
  tr: 'nesw-resize',
  bl: 'nesw-resize',
};
const RESIZE_L = ['left', 'tl', 'bl'];
const RESIZE_R = ['right', 'tr', 'br'];
const RESIZE_T = ['top', 'tl', 'tr'];
const RESIZE_B = ['bottom', 'bl', 'br'];

export default function ImageCropModal({ imageSrc, onCrop, onCancel, autoFit = true }) {
  const imgRef = useRef(null);
  const containerRef = useRef(null);
  const footerRef = useRef(null);
  const canvasRef = useRef(null);
  const [imgLoaded, setImgLoaded] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [imgSize, setImgSize] = useState({ w: 0, h: 0 });
  const [displaySize, setDisplaySize] = useState({ w: 0, h: 0 });
  const [crop, setCrop] = useState(null); // { x, y, w, h } in display coordinates
  const [autoFitted, setAutoFitted] = useState(false);
  const [cursor, setCursor] = useState('crosshair');
  // Working image — starts as the incoming photo; changes when the user
  // rotates it with the ↻ button (re-encoded at natural resolution, so
  // rotation is lossless-ish and the crop math stays in fresh dimensions).
  const [src, setSrc] = useState(imageSrc);
  // Active drag session: { pointerId, mode, start:{x,y}, orig:{x,y,w,h} }
  const dragRef = useRef(null);

  /* ── MEASURED available box (07-Sep-2026 portrait fix) ──────
     No more magic “−190” chrome guess. The footer is measured from the
     live DOM — it wraps to 2-3 button rows on narrow phones, and that
     exact height decides how much room the photo really gets. Vertical
     budget = 95vh modal cap − measured footer − overlay p-3 (24) −
     image-area p-4 (32) − 8px safety. Because the photo is fitted to
     this MEASURED box, it can never overflow the visible area, so the
     top and bottom edges (and their handles) are always on screen —
     the “portrait फोटो के ऊपर/नीचे के बॉर्डर नहीं दिखते” bug dies at
     the root. Width budget is unchanged (max 700px, inset by the same
     paddings). Scale never exceeds 1 — small photos stay at natural
     size (no blurry blow-up, crop math unchanged). */
  const measureAvail = useCallback(() => {
    const footH = footerRef.current ? footerRef.current.getBoundingClientRect().height : 0;
    const availH = Math.max(150, Math.floor(window.innerHeight * 0.95) - footH - 64);
    const availW = Math.max(150, Math.min(700, window.innerWidth - 60));
    return { w: availW, h: availH };
  }, []);

  const fitDisplay = useCallback((natW, natH) => {
    const avail = measureAvail();
    const scale = Math.min(avail.w / natW, avail.h / natH, 1);
    return {
      w: Math.max(1, Math.round(natW * scale)),
      h: Math.max(1, Math.round(natH * scale)),
    };
  }, [measureAvail]);

  const onLoad = useCallback(() => {
    const img = imgRef.current;
    if (!img) return;
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    if (!natW || !natH) return;
    setImgSize({ w: natW, h: natH });
    setLoadError(false);
    const disp = fitDisplay(natW, natH);
    setDisplaySize(disp);
    // Default crop = the sheet of paper when it is clearly visible
    // (★ 13-Nov-2026 auto-fit), otherwise the full image.
    const box = autoFit ? paperBoxForImage(img) : null;
    if (box) {
      setCrop({ x: Math.round(box.x * disp.w), y: Math.round(box.y * disp.h), w: Math.round(box.w * disp.w), h: Math.round(box.h * disp.h) });
      setAutoFitted(true);
    } else {
      setCrop({ x: 0, y: 0, w: disp.w, h: disp.h });
      setAutoFitted(false);
    }
    setImgLoaded(true);
  }, [fitDisplay, autoFit]);

  useEffect(() => {
    if (!imgLoaded && imgRef.current?.complete) onLoad();
  }, [imgLoaded, onLoad]);

  /* ── Re-fit on window resize / device rotation (07-Sep-2026) ──
     A tall photo fitted for portrait orientation would overflow after
     a rotate to landscape if the display size stayed stale. On resize
     we re-measure the (possibly re-wrapped) footer, re-fit the photo,
     and rescale the operator's selection PROPORTIONALLY (clamped
     inside the new bounds) so mid-crop work is never lost. */
  useEffect(() => {
    if (!imgLoaded) return;
    const onResize = () => {
      const img = imgRef.current;
      if (!img?.naturalWidth || !img?.naturalHeight) return;
      const disp = fitDisplay(img.naturalWidth, img.naturalHeight);
      if (disp.w === displaySize.w && disp.h === displaySize.h) return;
      const kx = displaySize.w > 0 ? disp.w / displaySize.w : 1;
      const ky = displaySize.h > 0 ? disp.h / displaySize.h : 1;
      setDisplaySize(disp);
      setCrop((prev) => {
        if (!prev) return { x: 0, y: 0, w: disp.w, h: disp.h };
        let w = Math.max(MIN_CROP, Math.min(prev.w * kx, disp.w));
        let h = Math.max(MIN_CROP, Math.min(prev.h * ky, disp.h));
        const x = Math.max(0, Math.min(prev.x * kx, disp.w - w));
        const y = Math.max(0, Math.min(prev.y * ky, disp.h - h));
        return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [imgLoaded, displaySize, fitDisplay]);

  /* ── Hit-testing: which grab zone is a point in? ─────────── */
  const hitTest = (x, y) => {
    if (!crop || crop.w <= 0 || crop.h <= 0) return 'draw';
    const { x: cx, y: cy, w, h } = crop;
    const nearL = Math.abs(x - cx) <= EDGE_HIT;
    const nearR = Math.abs(x - (cx + w)) <= EDGE_HIT;
    const nearT = Math.abs(y - cy) <= EDGE_HIT;
    const nearB = Math.abs(y - (cy + h)) <= EDGE_HIT;
    const inX = x >= cx - EDGE_HIT && x <= cx + w + EDGE_HIT;
    const inY = y >= cy - EDGE_HIT && y <= cy + h + EDGE_HIT;

    // Corners win over edges (more specific).
    if (nearL && nearT) return 'tl';
    if (nearR && nearT) return 'tr';
    if (nearL && nearB) return 'bl';
    if (nearR && nearB) return 'br';
    // Single sides.
    if (nearL && inY) return 'left';
    if (nearR && inY) return 'right';
    if (nearT && inX) return 'top';
    if (nearB && inX) return 'bottom';
    // Inside the rectangle → move.
    if (x > cx && x < cx + w && y > cy && y < cy + h) return 'move';
    return 'draw';
  };

  /* ── Pointer position clamped to the image ───────────────── */
  const pos = (e) => {
    const rect = containerRef.current.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(e.clientX - rect.left, displaySize.w)),
      y: Math.max(0, Math.min(e.clientY - rect.top, displaySize.h)),
    };
  };

  const onPointerDown = (e) => {
    if (!imgLoaded) return;
    if (dragRef.current) return; // another pointer is already dragging
    const p = pos(e);
    const mode = hitTest(p.x, p.y);
    dragRef.current = {
      pointerId: e.pointerId,
      mode,
      start: p,
      orig: crop ? { ...crop } : null,
    };
    try { containerRef.current.setPointerCapture(e.pointerId); } catch { /* older WebView */ }
    if (mode === 'draw') setCrop({ x: p.x, y: p.y, w: 0, h: 0 });
    setCursor(CURSORS[mode] || 'crosshair');
  };

  const onPointerMove = (e) => {
    if (!imgLoaded) return;
    const p = pos(e);
    const d = dragRef.current;

    // No active drag → just hover feedback (which zone are we over?).
    if (!d || d.pointerId !== e.pointerId) {
      setCursor(CURSORS[hitTest(p.x, p.y)] || 'crosshair');
      return;
    }

    const W = displaySize.w;
    const H = displaySize.h;

    if (d.mode === 'draw') {
      // Draw a new rectangle anchored at the press point (any direction).
      setCrop({
        x: Math.min(d.start.x, p.x),
        y: Math.min(d.start.y, p.y),
        w: Math.abs(p.x - d.start.x),
        h: Math.abs(p.y - d.start.y),
      });
    } else if (d.mode === 'move') {
      // Translate the rectangle, clamped so it stays fully inside the photo.
      const dx = p.x - d.start.x;
      const dy = p.y - d.start.y;
      setCrop({
        x: Math.max(0, Math.min(d.orig.x + dx, W - d.orig.w)),
        y: Math.max(0, Math.min(d.orig.y + dy, H - d.orig.h)),
        w: d.orig.w,
        h: d.orig.h,
      });
    } else {
      // Side / corner resize — move only the grabbed edges.
      let x1 = d.orig.x;
      let y1 = d.orig.y;
      let x2 = d.orig.x + d.orig.w;
      let y2 = d.orig.y + d.orig.h;
      if (RESIZE_L.includes(d.mode)) x1 = p.x;
      if (RESIZE_R.includes(d.mode)) x2 = p.x;
      if (RESIZE_T.includes(d.mode)) y1 = p.y;
      if (RESIZE_B.includes(d.mode)) y2 = p.y;
      // Clamp inside the photo.
      x1 = Math.max(0, Math.min(x1, W));
      x2 = Math.max(0, Math.min(x2, W));
      y1 = Math.max(0, Math.min(y1, H));
      y2 = Math.max(0, Math.min(y2, H));
      // Enforce a minimum size without letting the box invert.
      if (x2 - x1 < MIN_CROP) {
        if (RESIZE_L.includes(d.mode)) x1 = Math.max(0, x2 - MIN_CROP);
        else x2 = Math.min(W, x1 + MIN_CROP);
      }
      if (y2 - y1 < MIN_CROP) {
        if (RESIZE_T.includes(d.mode)) y1 = Math.max(0, y2 - MIN_CROP);
        else y2 = Math.min(H, y1 + MIN_CROP);
      }
      setCrop({ x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1) });
    }
  };

  const endDrag = (e) => {
    const d = dragRef.current;
    if (!d) return;
    if (e && e.pointerId !== undefined && d.pointerId !== e.pointerId) return;
    dragRef.current = null;
    try { containerRef.current?.releasePointerCapture(d.pointerId); } catch { /* not captured */ }
    // A tap WITHOUT dragging (draw mode, no movement) → restore the full
    // selection so a stray tap never leaves an invisible 0×0 crop behind.
    if (d.mode === 'draw') {
      setCrop((prev) =>
        prev && prev.w < 5 && prev.h < 5
          ? { x: 0, y: 0, w: displaySize.w, h: displaySize.h }
          : prev
      );
    }
    setCursor('crosshair');
  };

  const resetCrop = () => {
    setCrop({ x: 0, y: 0, w: displaySize.w, h: displaySize.h });
  };

  const handleDoubleClick = () => {
    if (imgLoaded) resetCrop();
  };

  /* ── Rotate the whole photo 90° (portrait fix before OCR) ─────
     Photos that arrive sideways (landscape shot of a portrait log
     sheet, or an auto-rotation in the wrong direction) read poorly
     with AI OCR. One tap rotates the WORKING image at its natural
     resolution; the selection resets to the full (rotated) photo
     and all crop coordinates re-measure from scratch. Each further
     tap adds 90°, so 2 taps fix an upside-down photo.
     ★ Owner directive (20-Sep-2026): the button now rotates
     COUNTER-CLOCKWISE (逆时针) — the direction the operator
     expected for a sideways landscape photo of the portrait sheet. */
  const rotateImage = () => {
    const img = imgRef.current;
    if (!img || !imgLoaded) return;
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) return;
    const canvas = canvasRef.current;
    canvas.width = w;canvas.height = h;
    canvas.getContext('2d',{willReadFrequently:true}).drawImage(img,0,0);
    let rotated;try{rotated=rotateOcrCanvas(canvas,1).toDataURL('image/png')}catch{setLoadError(true);return}
    // Re-measure from scratch: onLoad() fires again for the new src
    // (the <img> element persists), resetting size + full selection.
    setImgLoaded(false);
    setCrop(null);
    setLoadError(false);
    setSrc(rotated);
  };

  /* ── Natural-pixel size of the current selection (footer readout) ── */
  const selPx = useMemo(() => {
    if (!imgLoaded || !crop || crop.w <= 0 || crop.h <= 0) return null;
    const sx = imgSize.w / (displaySize.w || 1);
    const sy = imgSize.h / (displaySize.h || 1);
    return { w: Math.round(crop.w * sx), h: Math.round(crop.h * sy) };
  }, [imgLoaded, crop, imgSize, displaySize]);

  /* ── Crop + hand off to OCR ──────────────────────────────── */
  const handleCrop = () => {
    if (!crop || crop.w < 10 || crop.h < 10) {
      // No meaningful crop selected — use full image
      onCrop(src);
      return;
    }

    // Fast-path: if the crop rectangle is essentially the full image
    // (within a 2% margin on each axis), skip the canvas re-encode
    // entirely and pass through the current (possibly rotated) photo
    // data URI. Re-encoding at JPEG 0.95 would only bloat the payload
    // (~30% larger than the camera's original JPEG) without any quality
    // benefit since resizeImageToBase64 downstream will resize + re-encode.
    const cropArea = crop.w * crop.h;
    const fullArea = displaySize.w * displaySize.h;
    if (cropArea >= fullArea * 0.98) {
      onCrop(src);
      return;
    }

    // Convert display crop coords to natural image coords
    const scaleX = imgSize.w / displaySize.w;
    const scaleY = imgSize.h / displaySize.h;
    const sx = Math.round(crop.x * scaleX);
    const sy = Math.round(crop.y * scaleY);
    const sw = Math.round(crop.w * scaleX);
    const sh = Math.round(crop.h * scaleY);

    // Draw cropped region to canvas
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    canvas.width = sw;
    canvas.height = sh;
    ctx.drawImage(imgRef.current, sx, sy, sw, sh, 0, 0, sw, sh);
    const croppedDataUri = canvas.toDataURL('image/png');
    onCrop(croppedDataUri);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[95vh] flex flex-col">
        {/* Direction bar REMOVED (05-Sep-2026): the violet “✂️ Crop Photo”
            header + instruction line sat here and disturbed mid-crop
            selections. Cancel lives in the footer, so the bar carried no
            unique function. The photo below is now the first thing the
            operator sees and gets the reclaimed vertical space. */}

        {/* Image + crop overlay */}
        <div className="flex-1 overflow-auto p-4 flex items-center justify-center">
          {loadError ? (
            /* 07-Sep-2026: a photo that fails to decode used to leave a
               dead 0×0 crop surface. Now: a quiet explanation + the photo
               stays retained (parent keeps pendingPhoto), बंद करें works. */
            <div className="text-center text-slate-500 text-sm px-6 py-12">
              <div className="text-3xl mb-2">🖼️⚠️</div>
              यह फोटो खुल नहीं पाई (फाइल पूरी पढ़ी नहीं गई)।
              <br />
              नीचे <b>✕ बंद करें</b> दबाकर फिर से खींचें — फोटो सुरक्षित रहेगी।
            </div>
          ) : (
            <div
              ref={containerRef}
              className="relative inline-block"
              style={{
                width: displaySize.w,
                height: displaySize.h,
                cursor,
                touchAction: 'none', // pointer events own all touches on the photo
              }}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onLostPointerCapture={endDrag}
              onDoubleClick={handleDoubleClick}
            >
              <img
                ref={imgRef}
                src={src}
                alt="Capture"
                onLoad={onLoad}
                onError={() => setLoadError(true)}
                className="block select-none"
                style={{ width: displaySize.w, height: displaySize.h }}
                draggable={false}
              />

              {imgLoaded && crop && crop.w > 0 && crop.h > 0 && (
                <>
                  {/* Dim OUTSIDE the selection — FOUR rect divs (07-Sep-2026).
                      The old single box-shadow (0 0 0 9999px) needed the
                      photo container to clip it, which also half-sliced the
                      edge/corner handles overhanging the photo border —
                      on portrait photos the top/bottom handles were barely
                      visible slivers. Four rects cover exactly the same
                      area with zero clipping, and the container needs no
                      clipping at all, so every handle stays fully visible. */}
                  <div className="absolute pointer-events-none" style={{ left: 0, top: 0, width: '100%', height: crop.y, background: 'rgba(0,0,0,0.55)' }} />
                  <div className="absolute pointer-events-none" style={{ left: 0, top: crop.y + crop.h, width: '100%', bottom: 0, background: 'rgba(0,0,0,0.55)' }} />
                  <div className="absolute pointer-events-none" style={{ left: 0, top: crop.y, width: crop.x, height: crop.h, background: 'rgba(0,0,0,0.55)' }} />
                  <div className="absolute pointer-events-none" style={{ left: crop.x + crop.w, top: crop.y, right: 0, height: crop.h, background: 'rgba(0,0,0,0.55)' }} />

                  {/* Selection rectangle. Purely visual — all interaction is
                      hit-tested by the container itself. */}
                  <div
                    className="absolute border-2 border-violet-400 pointer-events-none"
                    style={{
                      left: crop.x,
                      top: crop.y,
                      width: crop.w,
                      height: crop.h,
                    }}
                  >
                    {/* Edge handles (pill bars) — affordance for side resizing.
                        They overhang the photo edge by half — the surrounding
                        image-area padding (16px) always has room for them now
                        that nothing clips the container. */}
                    <div className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 w-8 h-2 rounded-full bg-violet-400 shadow pointer-events-none" />
                    <div className="absolute left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2 w-8 h-2 rounded-full bg-violet-400 shadow pointer-events-none" />
                    <div className="absolute top-1/2 left-0 -translate-y-1/2 -translate-x-1/2 h-8 w-2 rounded-full bg-violet-400 shadow pointer-events-none" />
                    <div className="absolute top-1/2 right-0 -translate-y-1/2 translate-x-1/2 h-8 w-2 rounded-full bg-violet-400 shadow pointer-events-none" />

                    {/* Corner handles (squares) — affordance for corner resizing */}
                    <div className="absolute left-0 top-0 -translate-x-1/2 -translate-y-1/2 w-3 h-3 bg-white border-2 border-violet-500 rounded-sm shadow pointer-events-none" />
                    <div className="absolute right-0 top-0 translate-x-1/2 -translate-y-1/2 w-3 h-3 bg-white border-2 border-violet-500 rounded-sm shadow pointer-events-none" />
                    <div className="absolute left-0 bottom-0 -translate-x-1/2 translate-y-1/2 w-3 h-3 bg-white border-2 border-violet-500 rounded-sm shadow pointer-events-none" />
                    <div className="absolute right-0 bottom-0 translate-x-1/2 translate-y-1/2 w-3 h-3 bg-white border-2 border-violet-500 rounded-sm shadow pointer-events-none" />
                  </div>
                </>
              )}
            </div>
          )}
          {/* Hidden canvas for cropping / rotation */}
          <canvas ref={canvasRef} className="hidden" />
        </div>

        {/* Footer — height is MEASURED (footerRef) by the fit logic above,
            so however the buttons wrap on a narrow phone, the photo always
            gets exactly the space that is actually left. */}
        <div ref={footerRef} className="px-5 py-3 border-t border-slate-100 flex gap-3 justify-end items-center flex-wrap">
          {/* Live selection size in original photo pixels */}
          <div className="text-xs text-slate-500 tabular-nums mr-auto">
            {selPx ? `Selected: ${selPx.w} × ${selPx.h} px` : 'Selection: full photo'}
            {autoFitted && <span data-auto-fit className="ml-2 text-emerald-600">✨ कागज़ अपने-आप चुना</span>}
          </div>
          {/* ★ TIER34 tight-crop tip: one quiet line, footer-only (the
              crop surface itself stays photo-only per the 05-Sep
              operator "quiet surface" directive). A tight table crop
              renders each handwritten digit 15-25px tall for the AI
              instead of 8-11px — the marginal zone where 4/9, 0/6 and
              2/9 mis-reads live. */}
          <div className="w-full text-[11px] text-slate-400 -mt-1 mb-1 text-left">
            💡 टिप: सिर्फ़ पढ़ने वाली टेबल पर crop करें — अंक AI को करीब 3× बड़े दिखेंगे और गलतियाँ घटेंगी।
          </div>
          <button
            onClick={rotateImage}
            className="btn-ghost text-sm"
            title="फोटो 90° घुमाएँ — sideways / उल्टी फोटो को portrait में सीधा करें (AI बेहतर पढ़ेगा)"
          >
            ↺ Rotate 90°
          </button>
          <button onClick={resetCrop} className="btn-ghost text-sm" title="Reset selection to the full photo (or double-click the photo)">
            ↺ Full Photo
          </button>
          {/* Cancel RETAINS the photo (04-Sep-2026, “फोटो दोबारा खींचनी पड़
              रही थी”): the parent keeps the captured image and shows a
              re-crop strip, so closing this modal never forces a re-shoot. */}
          <button onClick={onCancel} className="btn-ghost text-sm" title="बंद करें — फोटो सेव रहेगी, दोबारा खींचने की ज़रूरत नहीं">
            ✕ बंद करें (फोटो सेव रहेगी)
          </button>
          <button
            onClick={handleCrop}
            disabled={!imgLoaded || loadError}
            className="btn-primary bg-violet-600 hover:bg-violet-700 text-sm disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ✂️ Use Cropped → OCR
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   IN-APP HD CAMERA (13-Nov-2026, owner request:
   "फोटो जिस भी मोबाइल से लिया जाए, कैमरा Max/HD/UltraHD पर
   अपने-आप सेट होकर फोटो ले")
   ------------------------------------------------------------
   @capacitor/camera opens the phone's own camera app through an
   intent; another app's resolution setting can NOT be changed from
   here, and the plugin then shrank the result to 2560 px. This
   module opens the rear camera inside the WebView instead and asks
   the sensor for its largest still size:
     1. getUserMedia with the largest preview the device accepts;
     2. ImageCapture.takePhoto() at photoCapabilities.imageWidth.max
        (the full still-sensor resolution, e.g. 4000×3000 / 50 MP);
     3. if the browser lacks ImageCapture, the largest video frame.
   The still is matched against the live preview frame so the saved
   pixels always face the way the operator saw them on screen.
   Pure helpers below are Node-testable.
   ============================================================ */

/** Largest {width,height} a capability range allows (null when unknown). */
export function maxFromCapabilities(caps) {
  const w = caps?.width?.max, h = caps?.height?.max;
  return w > 0 && h > 0 ? { width: w, height: h } : null;
}

/** Megapixel label for the UI: 4000×3000 → "12 MP". */
export function megapixelLabel(w, h) {
  const mp = (w * h) / 1e6;
  return mp >= 10 ? `${Math.round(mp)} MP` : `${Math.round(mp * 10) / 10} MP`;
}

/** Scale so the long side is at most `max` (never enlarges). */
export function fitLongSide(w, h, max = Infinity) {
  const k = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

/** Mean absolute difference of two equal-length grey thumbnails. */
export function thumbDistance(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / Math.max(1, a.length);
}

/* ---- Rear lens choice ----------------------------------------------
   Phones with several rear cameras may hand the WebView an ultra-wide,
   macro or depth lens for facingMode "environment"; those have fewer
   pixels and bend the sheet's straight rules. Labels are only readable
   after camera permission, so the choice is made after the first stream. */
const SPECIAL_LENS = /ultra|wide|macro|tele|depth|mono|infra|\bir\b/i;
const REAR_LENS = /back|rear|environment|पीछे/i;
const lensIndex = label => { const m = String(label || '').match(/(?:camera2?|cam)\s*(\d+)/i); return m ? Number(m[1]) : 999; };

/** Rear cameras from enumerateDevices(), main lens first. */
export function rearCameras(devices) {
  return (devices || []).filter(d => d.kind === 'videoinput' && d.deviceId && REAR_LENS.test(d.label || ''))
    .sort((a, b) => (SPECIAL_LENS.test(a.label) - SPECIAL_LENS.test(b.label)) || (lensIndex(a.label) - lensIndex(b.label)));
}

/** deviceId to switch to, or null when the current lens should stay. */
export function pickRearCamera(devices, currentId, savedId) {
  const rear = rearCameras(devices);
  if (rear.length < 2) return null;
  const wanted = rear.find(d => d.deviceId === savedId) || rear[0];
  return wanted.deviceId === currentId ? null : wanted.deviceId;
}

/* ---- Still quality -------------------------------------------------
   Checked right after the shutter, while the operator is still holding
   the phone over the sheet, so a soft or dark photo can be retaken at
   once instead of failing later in OCR. Same limits as the OCR intake. */
export const STILL_QUALITY = { blurLaplacianVar: 60, darkMeanLum: 70, glareFraction: 0.45, analyzePx: 512 };

/** Sharpness, brightness and glare of a grey image (Float32/Uint8 array). */
export function measureStill(lum, w, h) {
  if (w < 3 || h < 3) return { laplacianVar: 0, meanLum: 0, glareFrac: 0 };
  let sum = 0, sumSq = 0, n = 0, total = 0, blown = 0;
  for (let i = 0; i < w * h; i++) { total += lum[i]; if (lum[i] >= 253) blown++; }
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, lap = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w];
    sum += lap; sumSq += lap * lap; n++;
  }
  const mean = sum / n;
  return { laplacianVar: sumSq / n - mean * mean, meanLum: total / (w * h), glareFrac: blown / (w * h) };
}

/** Issues the operator can fix by shooting again: 'blur' | 'dark' | 'glare'. */
export function stillIssues(measure, limits = STILL_QUALITY) {
  const issues = [];
  if (measure.laplacianVar < limits.blurLaplacianVar) issues.push('blur');
  if (measure.meanLum < limits.darkMeanLum) issues.push('dark');
  if (measure.glareFrac > limits.glareFraction) issues.push('glare');
  return issues;
}

/** Decode a captured photo and judge it. Never throws; [] when unknown. */
export async function assessStill(dataUri) {
  try {
    const img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = reject; i.src = dataUri; });
    const k = Math.min(1, STILL_QUALITY.analyzePx / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(3, Math.round(img.naturalWidth * k)), h = Math.max(3, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data, lum = new Float32Array(w * h);
    for (let i = 0, j = 0; j < lum.length; i += 4, j++) lum[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    const measure = measureStill(lum, w, h);
    return { ...measure, issues: stillIssues(measure) };
  } catch { return { issues: [] }; }
}

const STREAM_TRIES = [
  { width: { ideal: 4096 }, height: { ideal: 3072 } },
  { width: { ideal: 3840 }, height: { ideal: 2160 } },
  { width: { ideal: 1920 }, height: { ideal: 1080 } },
  {},
];

export function hdCameraSupported() {
  return typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

/** Rear cameras of this phone (labels need camera permission first). */
export async function listRearCameras() {
  try { return rearCameras(await navigator.mediaDevices.enumerateDevices()); } catch { return []; }
}

/** Open the rear camera (or the given lens) at the largest preview size the device accepts. */
export async function openHdStream({ deviceId } = {}) {
  if (!hdCameraSupported()) throw new Error('इस फोन में in-app camera उपलब्ध नहीं है।');
  let last = null;
  for (const size of STREAM_TRIES) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: { ideal: 'environment' } }), ...size },
      });
      const track = stream.getVideoTracks()[0];
      try {
        const caps = track.getCapabilities?.() || {};
        const max = maxFromCapabilities(caps);
        const advanced = [];
        if (caps.focusMode?.includes?.('continuous')) advanced.push({ focusMode: 'continuous' });
        if (caps.exposureMode?.includes?.('continuous')) advanced.push({ exposureMode: 'continuous' });
        if (caps.whiteBalanceMode?.includes?.('continuous')) advanced.push({ whiteBalanceMode: 'continuous' });
        if (max) await track.applyConstraints({ width: { ideal: max.width }, height: { ideal: max.height }, ...(advanced.length ? { advanced } : {}) }).catch(() => {});
        else if (advanced.length) await track.applyConstraints({ advanced }).catch(() => {});
      } catch { /* optional tuning only */ }
      return stream;
    } catch (e) {
      last = e;
      if (/NotAllowed|Permission|Security/i.test(String(e?.name || e?.message))) break;
    }
  }
  throw last || new Error('Camera नहीं खुला।');
}

/** Largest still size this track can shoot (via ImageCapture), else null. */
export async function stillResolution(track) {
  try {
    if (typeof ImageCapture === 'undefined') return null;
    const caps = await new ImageCapture(track).getPhotoCapabilities();
    const w = caps?.imageWidth?.max, h = caps?.imageHeight?.max;
    return w > 0 && h > 0 ? { width: w, height: h } : null;
  } catch { return null; }
}

function greyThumb(source, sw, sh, size = 48) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, sw, sh, 0, 0, size, size);
  const d = ctx.getImageData(0, 0, size, size).data, out = new Float32Array(size * size);
  for (let i = 0, j = 0; j < out.length; i += 4, j++) out[j] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
  return out;
}

function drawTurned(bitmap, quarter, maxSide) {
  const turned = quarter % 2 === 1;
  const W = turned ? bitmap.height : bitmap.width, H = turned ? bitmap.width : bitmap.height;
  const { w, h } = fitLongSide(W, H, maxSide);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.translate(w / 2, h / 2);
  ctx.rotate((quarter * Math.PI) / 2);
  const dw = turned ? h : w, dh = turned ? w : h;
  ctx.drawImage(bitmap, -dw / 2, -dh / 2, dw, dh);
  return c;
}

/**
 * Shoot one photo at the highest resolution available and return a JPEG
 * data URL, upright as shown in the preview `video`.
 */
export async function captureHdStill(video, track, { quality = 0.98 } = {}) {
  const vw = video.videoWidth, vh = video.videoHeight;
  if (!vw || !vh) throw new Error('Camera preview तैयार नहीं है।');
  const preview = greyThumb(video, vw, vh);
  let bitmap = null, nativeBlob = null;
  try {
    if (typeof ImageCapture !== 'undefined') {
      const ic = new ImageCapture(track);
      const caps = await ic.getPhotoCapabilities().catch(() => null);
      const settings = {};
      if (caps?.imageWidth?.max) settings.imageWidth = caps.imageWidth.max;
      if (caps?.imageHeight?.max) settings.imageHeight = caps.imageHeight.max;
      nativeBlob = await ic.takePhoto(settings).catch(() => ic.takePhoto());
      bitmap = await createImageBitmap(nativeBlob, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(nativeBlob));
    }
  } catch { bitmap = null; }
  if (bitmap && bitmap.width * bitmap.height >= vw * vh) {
    // Some phones return the still in raw sensor orientation; pick the turn
    // whose thumbnail matches the live preview the operator was looking at.
    const portraitPreview = vh > vw;
    let best = 0, bestScore = Infinity;
    for (const q of [0, 1, 2, 3]) {
      const turnedPortrait = (q % 2 ? bitmap.width > bitmap.height : bitmap.height > bitmap.width);
      if (Math.abs(bitmap.width - bitmap.height) > 4 && turnedPortrait !== portraitPreview) continue;
      const small = drawTurned(bitmap, q, 256);
      const score = thumbDistance(preview, greyThumb(small, small.width, small.height));
      if (score < bestScore) { bestScore = score; best = q; }
    }
    const capturedWidth = bitmap.width, capturedHeight = bitmap.height;
    // The usual camera result already has its orientation in EXIF. Passing it
    // through avoids a second JPEG encode and retains even a 50 MP still.
    if (best === 0 && nativeBlob?.type === 'image/jpeg') {
      bitmap.close?.(); bitmap = null;
      const dataUri = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result); reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(nativeBlob);
      });
      return { dataUri, width: capturedWidth, height: capturedHeight, via: 'native-still' };
    }
    // Preserve the delivered still dimensions, including a quarter turn.
    const out = drawTurned(bitmap, best);
    bitmap.close?.();
    return { dataUri: await canvasJpeg(out, quality), width: out.width, height: out.height, capturedWidth, capturedHeight, via: 'rotated-still' };
  }
  bitmap?.close?.();
  const w = vw, h = vh;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(video, 0, 0, w, h);
  return { dataUri: await canvasJpeg(c, quality), width: w, height: h, via: 'video' };
}

export async function canvasJpeg(canvas, quality = .98) {
  const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob?.size) throw new Error('फोन इस आकार की फोटो तैयार नहीं कर सका।');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

import {drawGlassPanel} from './reportGlass.js';
import {getReportTheme} from '../config/themePalette.js';
// The same bundled UPPTCL artwork used in the app header. No remote image
// request is needed, including when exports run inside the Android WebView.
let iconPromise;
let artworkPromise;

function loadReportIcon() {
  if (iconPromise) return iconPromise;
  if (typeof Image === 'undefined') return Promise.resolve(null);
  iconPromise = new Promise(resolve => {
    const icon = new Image();
    const finish = loaded => {
      clearTimeout(timeout);
      icon.onload = null;
      icon.onerror = null;
      resolve(loaded ? icon : null);
    };
    const timeout = setTimeout(() => finish(false), 5000);
    icon.onload = () => finish(icon.naturalWidth > 0 && icon.naturalHeight > 0);
    icon.onerror = () => finish(false);
    icon.src = '/icon.png';
  }).then(icon => {
    // A missing asset must not block report delivery or poison later retries.
    if (!icon) iconPromise = undefined;
    return icon;
  });
  return iconPromise;
}

// Remove only the white paper behind the monochrome artwork. Keeping its ink
// in alpha lets the same watermark work over white rows and tinted panels.
async function reportArtwork() {
  if (artworkPromise) return artworkPromise;
  artworkPromise = (async () => {
    const icon = await loadReportIcon();
    if (!icon || typeof document === 'undefined') return null;
    const original = document.createElement('canvas');
    original.width = icon.naturalWidth;
    original.height = icon.naturalHeight;
    const ctx = original.getContext('2d');
    ctx.drawImage(icon, 0, 0);
    const iconDataUrl = original.toDataURL('image/png');
    const ink = document.createElement('canvas');
    ink.width = original.width;
    ink.height = original.height;
    const inkContext = ink.getContext('2d');
    const pixels = ctx.getImageData(0, 0, original.width, original.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      const darkness = (255 - (pixels.data[i] + pixels.data[i + 1] + pixels.data[i + 2]) / 3) / 255;
      pixels.data[i] = 60;
      pixels.data[i + 1] = 60;
      pixels.data[i + 2] = 60;
      pixels.data[i + 3] = Math.round(pixels.data[i + 3] * darkness);
    }
    inkContext.putImageData(pixels, 0, 0);
    return {iconDataUrl, ink, watermarkDataUrl: ink.toDataURL('image/png')};
  })().catch(() => null).then(artwork => {
    if (!artwork) artworkPromise = undefined;
    return artwork;
  });
  return artworkPromise;
}

export async function getStationReportIconDataUrl() {
  return (await reportArtwork())?.iconDataUrl || null;
}

export async function getStationReportWatermarkDataUrl() {
  return (await reportArtwork())?.watermarkDataUrl || null;
}

/** One large faint icon, contained in the body bounds and never in the header.
 * Call after opaque body fills and before text, optionally with a caller clip. */
export async function drawStationReportWatermark(ctx, x, y, width, height, {opacity = 0.075} = {}) {
  const artwork = await reportArtwork();
  if (!artwork || !(width > 0 && height > 0)) return false;
  const scale = Math.min(width * 0.92 / artwork.ink.width, height * 0.92 / artwork.ink.height);
  const w = artwork.ink.width * scale;
  const h = artwork.ink.height * scale;
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.globalAlpha = Math.min(0.08, Math.max(0, Number(opacity) || 0));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(artwork.ink, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
  return true;
}

/** Draw a small, aspect-correct app icon; return false if its asset is missing. */
export async function drawStationReportLogo(ctx, x, y, size) {
  const icon = await loadReportIcon();
  if (!icon) return false;
  const inset = size * 0.12;
  const scale = (size - inset * 2) / Math.max(icon.naturalWidth, icon.naturalHeight);
  const width = icon.naturalWidth * scale;
  const height = icon.naturalHeight * scale;
  ctx.save();
  // Theme-tinted glass plate (cool for Teal, warm ivory for Kesariya).
  drawGlassPanel(ctx,x,y,size,size,getReportTheme().design.plate,{radius:size*.14,shadow:true});
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(icon, x + (size - width) / 2, y + (size - height) / 2, width, height);
  ctx.restore();
  return true;
}

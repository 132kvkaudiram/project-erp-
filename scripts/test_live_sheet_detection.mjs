import assert from 'node:assert/strict';
import sharp from 'sharp';
import { findPaperQuad, detectPaperOutline } from '../src/lib/autoCropBox.js';
import { detectLiveSheet } from '../src/lib/liveSheetGeometry.js';
import { stableLiveSheet } from '../src/lib/liveSheetDetection.js';
import { toGray } from '../src/lib/scanImagePixels.js';

const w = 360, h = 270;
const corners = [[56, 40], [293, 64], [316, 225], [43, 242]];
const raster = async (body) => new Uint8ClampedArray(await sharp(Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#485052"/>${body}</svg>`
)).greyscale().raw().toBuffer());
const paper = (points) => `<polygon points="${points.map(p => p.join(',')).join(' ')}" fill="#ede9d8"/>`;
const view = await raster(paper(corners) + '<path d="M70 90L283 102M66 130L287 135M64 180L296 176" stroke="#555"/>');
const original = detectLiveSheet(view, w, h, 'erp');
assert.equal(original?.kind, 'paper');
for (const [x, y] of corners) assert(original.quad.some(p => Math.hypot(p.x * w - x, p.y * h - y) < 9));
assert(stableLiveSheet(original, original));
const moved = detectLiveSheet(await raster(paper(corners.map(([x, y]) => [x + 24, y - 20]))), w, h, 'erp');
assert(moved && !stableLiveSheet(original, moved));
assert.equal(findPaperQuad(await raster(paper([[-20, 40], [293, 64], [316, 225], [-30, 242]])), w, h), null);
assert.equal(findPaperQuad(await raster('<ellipse cx="180" cy="135" rx="120" ry="95" fill="#eee"/>'), w, h), null);
const cable = await raster(paper(corners) + '<path d="M298 170L357 180" stroke="#eee" stroke-width="5"/>');
const fitted = detectPaperOutline(cable,w,h);
assert(fitted, 'A narrow object touching the page should not prevent detection');
corners.forEach(([x,y],i)=>assert(Math.hypot(fitted[i].x*w-x, fitted[i].y*h-y)<9,'Paper corner should exclude the protruding object'));
assert.equal(detectPaperOutline(await raster(paper([[-20,40],[293,64],[316,225],[-30,242]])),w,h),null);
assert.equal(detectPaperOutline(await raster('<ellipse cx="180" cy="135" rx="120" ry="95" fill="#eee"/>'),w,h),null);

const blank = new Uint8ClampedArray(640 * 480).fill(230);
assert.equal(detectLiveSheet(blank, 640, 480, 'erp'), null);
for (let y = 70; y < 420; y += 12) blank.fill(20, y * 640 + 50, y * 640 + 600);
assert.equal(detectLiveSheet(blank, 640, 480, 'erp'), null);

async function detectSample(file, mode, angle) {
  const source = await sharp(file).rotate().toBuffer();
  const { data, info } = await sharp(source).rotate(angle, { background: '#555' })
    .resize({ width: 960, height: 960, fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return detectLiveSheet(toGray(data, info.width, info.height), info.width, info.height, mode);
}

assert.equal((await detectSample('public/logsheet-reference.jpg', 'daily', 0))?.kind, 'daily');
if (process.argv[2]) {
  for (const angle of [0, 90, 180, 270, 8, -8]) {
    const result = await detectSample(process.argv[2], 'erp', angle);
    assert(['erp', 'paper'].includes(result?.kind), `ERP sample at ${angle}°`);
  }
}
console.log('PASS: perspective paper outline, cropped and round objects, blank and striped frames, motion, and form detection.');

import assert from 'node:assert';
import { otsuThreshold, findPaperBox } from '../src/lib/autoCropBox.js';
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ✓', n); } catch (e) { fail++; console.log('  ✗', n, '\n   ', e.message); } };
function scene(w, h, paper, { bg = 60, sheet = 225, ink = true } = {}) {
  const g = new Uint8Array(w * h).fill(bg);
  const [x0, y0, x1, y1] = paper;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) g[y * w + x] = sheet;
  if (ink) { // ruled table lines across the sheet
    for (let y = y0 + 10; y < y1 - 10; y += 12) for (let x = x0 + 8; x < x1 - 8; x++) g[y * w + x] = 30;
    for (let x = x0 + 8; x < x1 - 8; x += 25) for (let y = y0 + 8; y < y1 - 8; y++) g[y * w + x] = 30;
  }
  return g;
}
console.log('autoCropBox');
t('otsu splits a two-tone image', () => { const g = scene(100, 100, [20, 20, 80, 80], { ink: false }); const th = otsuThreshold(g); assert.ok(th >= 60 && th < 225, th); });
t('finds a sheet lying on a dark table (with ruled lines)', () => {
  const b = findPaperBox(scene(360, 270, [50, 30, 310, 240]), 360, 270);
  assert.ok(b, 'box');
  assert.ok(Math.abs(b.x - 50 / 360) < 0.03 && Math.abs(b.y - 30 / 270) < 0.03, JSON.stringify(b));
  assert.ok(Math.abs(b.x + b.w - 310 / 360) < 0.03 && Math.abs(b.y + b.h - 240 / 270) < 0.03, JSON.stringify(b));
});
t('sheet filling the whole frame → null (keep full image)', () => assert.strictEqual(findPaperBox(scene(200, 150, [0, 0, 200, 150]), 200, 150), null));
t('flat grey photo → null', () => assert.strictEqual(findPaperBox(new Uint8Array(200 * 150).fill(128), 200, 150), null));
t('tiny bright patch → null', () => assert.strictEqual(findPaperBox(scene(200, 150, [90, 70, 110, 80], { ink: false }), 200, 150), null));
t('low-contrast background → null', () => assert.strictEqual(findPaperBox(scene(200, 150, [40, 30, 160, 120], { bg: 200, sheet: 225, ink: false }), 200, 150), null));
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);

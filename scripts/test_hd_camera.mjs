import assert from 'node:assert';
import { maxFromCapabilities, megapixelLabel, fitLongSide, thumbDistance, rearCameras, pickRearCamera, measureStill, stillIssues } from '../src/lib/hdCamera.js';
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const t = (n, f) => { try { f(); pass++; console.log('  ✓', n); } catch (e) { fail++; console.log('  ✗', n, '\n   ', e.message); } };
console.log('hdCamera helpers');
t('maxFromCapabilities reads width/height max', () => assert.deepStrictEqual(maxFromCapabilities({ width: { min: 1, max: 4000 }, height: { max: 3000 } }), { width: 4000, height: 3000 }));
t('maxFromCapabilities null when unknown', () => { assert.strictEqual(maxFromCapabilities({}), null); assert.strictEqual(maxFromCapabilities(null), null); });
t('megapixelLabel', () => { assert.strictEqual(megapixelLabel(4000, 3000), '12 MP'); assert.strictEqual(megapixelLabel(1920, 1080), '2.1 MP'); assert.strictEqual(megapixelLabel(8160, 6144), '50 MP'); });
t('fitLongSide never enlarges, caps long side', () => {
  assert.deepStrictEqual(fitLongSide(1920, 1080), { w: 1920, h: 1080 });
  assert.deepStrictEqual(fitLongSide(8160, 6144), { w:8160, h:6144 });
  assert.equal(fitLongSide(8160, 6144, 256).w, 256);
});
t('thumbDistance: identical 0, differs otherwise', () => { assert.strictEqual(thumbDistance([1, 2, 3], [1, 2, 3]), 0); assert.ok(thumbDistance([0, 0], [10, 20]) === 15); });
console.log('rear lens + still quality');
const cams = [
  { kind: 'videoinput', deviceId: 'uw', label: 'camera2 2, facing back' },
  { kind: 'videoinput', deviceId: 'front', label: 'camera2 1, facing front' },
  { kind: 'videoinput', deviceId: 'main', label: 'camera2 0, facing back' },
  { kind: 'audioinput', deviceId: 'mic', label: 'back microphone' },
];
t('rearCameras: only rear video inputs, main lens first', () => assert.deepStrictEqual(rearCameras(cams).map(c => c.deviceId), ['main', 'uw']));
t('rearCameras: named ultra-wide / macro lenses go last', () => assert.deepStrictEqual(rearCameras([
  { kind: 'videoinput', deviceId: 'a', label: 'Back Ultra Wide Camera' }, { kind: 'videoinput', deviceId: 'b', label: 'Back Camera' }, { kind: 'videoinput', deviceId: 'c', label: 'Back Macro Camera' },
]).map(c => c.deviceId)[0], 'b'));
t('rearCameras: IR sensor is not selected before the main camera', () => assert.deepStrictEqual(rearCameras([
  { kind: 'videoinput', deviceId: 'ir', label: 'camera2 0, facing back IR' },
  { kind: 'videoinput', deviceId: 'main', label: 'camera2 2, facing back' },
]).map(c => c.deviceId), ['main', 'ir']));
t('pickRearCamera: switch to main, keep when already main, honour saved lens', () => {
  assert.strictEqual(pickRearCamera(cams, 'uw'), 'main'); assert.strictEqual(pickRearCamera(cams, 'main'), null);
  assert.strictEqual(pickRearCamera(cams, 'main', 'uw'), 'uw'); assert.strictEqual(pickRearCamera(cams, 'main', 'gone'), null);
});
t('pickRearCamera: single or unlabelled cameras are left alone', () => {
  assert.strictEqual(pickRearCamera([cams[2]], 'x'), null); assert.strictEqual(pickRearCamera([{ kind: 'videoinput', deviceId: 'q', label: '' }], 'x'), null); assert.strictEqual(pickRearCamera(null, 'x'), null);
});
const W = 64, H = 64, sharp = new Float32Array(W * H), soft = new Float32Array(W * H), dark = new Float32Array(W * H), glare = new Float32Array(W * H).fill(255);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { sharp[y * W + x] = (x >> 2) % 2 ? 235 : 40; soft[y * W + x] = 150 + 10 * Math.sin(x / 20); dark[y * W + x] = (x >> 2) % 2 ? 60 : 5; }
t('measureStill/stillIssues: sharp ruled sheet passes', () => assert.deepStrictEqual(stillIssues(measureStill(sharp, W, H)), []));
t('stillIssues: soft → blur, dim → dark, blown → glare', () => {
  assert.ok(stillIssues(measureStill(soft, W, H)).includes('blur')); assert.ok(stillIssues(measureStill(dark, W, H)).includes('dark')); assert.ok(stillIssues(measureStill(glare, W, H)).includes('glare'));
  assert.deepStrictEqual(measureStill(sharp, 2, 2), { laplacianVar: 0, meanLum: 0, glareFrac: 0 });
});
console.log('wiring');
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');
for (const f of ['ErpUpload', 'DailyEntry', 'SupplyPosition', 'OfflineOcrPanel']) {
  const s = read(`../src/components/${f}.jsx`);
  t(`${f} shoots through takeSheetPhoto, no direct Camera.getPhoto`, () => { assert.ok(/takeSheetPhoto\(source/.test(s)); assert.ok(!/Camera\.getPhoto\(/.test(s)); });
}
const modal = read('../src/components/HdCameraModal.jsx');
t('HD modal: max-resolution still + cancel path + fallback rejection', () => { assert.ok(/captureHdStill\(/.test(modal)); assert.ok(/onCancel=\{\(\) => finish\(resolve\)\(null\)\}/.test(modal)); assert.ok(/onFail=\{finish\(reject\)\}/.test(modal)); });
t('HD modal: lens switch + photo quality and document review', () => {
  assert.ok(/pickRearCamera\(/.test(modal) && /data-hd-lens/.test(modal));
  assert.ok(/assessStill\(shot\.dataUri\)/.test(modal) && /<DocumentPhotoReview/.test(modal));
  const review = read('../src/components/DocumentPhotoReview.jsx');
  assert.ok(/data-hd-retake/.test(review) && /data-hd-keep/.test(review));
});
const sc = read('../src/lib/sheetCamera.js');
t('system camera requests full size without a resize limit', () => assert.ok(/captureHdPhoto/.test(sc) && !/width:\s*4096/.test(sc) && /source === 'camera' \? 100/.test(sc)));
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);

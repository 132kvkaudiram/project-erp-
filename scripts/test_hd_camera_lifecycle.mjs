// The operator must not be able to shoot while automatic rear-lens selection
// is still pending. Exercise the modal's actual effect with delayed devices.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transform } from 'esbuild';

const { code } = await transform(readFileSync('src/components/HdCameraModal.jsx', 'utf8'), { loader: 'jsx', format: 'cjs' });
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const stream = deviceId => {
  const track = { stopped: false, stop() { this.stopped = true; }, getSettings: () => ({ deviceId, width: 1920, height: 1080 }), getCapabilities: () => ({}) };
  return { track, getTracks: () => [track], getVideoTracks: () => [track] };
};

for (const cancel of [false, true]) {
  const devices = deferred(), selected = deferred(), first = stream('ultra'), main = stream('main');
  const readiness = [], cleanups = [];
  let stateIndex = 0, refIndex = 0, opened = 0;
  const video = { play: async () => {}, videoWidth: 1920, videoHeight: 1080 };
  const React = {
    createElement: () => null,
    useState(initial) { const index = stateIndex++; return [initial, value => { if (index === 0) readiness.push(value); }]; },
    useRef(initial) { return { current: refIndex++ === 0 ? video : initial }; },
    useEffect(effect) { const cleanup = effect(); if (cleanup) cleanups.push(cleanup); },
  };
  const helpers = {
    openHdStream: async () => ++opened === 1 ? first : selected.promise,
    stillResolution: async () => ({ width: 4000, height: 3000 }),
    listRearCameras: () => devices.promise,
    pickRearCamera: () => 'main',
    megapixelLabel: () => '12 MP',
  };
  const module = { exports: {} };
  vm.runInNewContext(code, {
    module, exports: module.exports,
    require: name => name === 'react' ? React : name === 'react-dom/client' ? {} : name.includes('hdCamera') ? helpers : {},
    window: { addEventListener() {}, removeEventListener() {} },
    document: { body: { style: {} } },
    localStorage: { getItem: () => null },
  });
  module.exports.default({ onFail: error => { throw error; } });
  await flush();
  assert.equal(readiness.includes(true), false, 'shutter disabled while camera list loads');
  devices.resolve([{ deviceId: 'main' }]);
  await flush();
  assert.equal(first.track.stopped, true, 'first lens closes before replacement opens');
  assert.equal(readiness.includes(true), false, 'shutter disabled while replacement opens');
  if (cancel) cleanups.forEach(cleanup => cleanup());
  selected.resolve(main);
  await flush();
  if (cancel) {
    assert.equal(main.track.stopped, true, 'late replacement closes after cancel');
    assert.equal(readiness.includes(true), false, 'cancel never enables shutter');
  } else {
    assert.equal(readiness.at(-1), true, 'shutter enabled after chosen lens is ready');
    cleanups.forEach(cleanup => cleanup());
    assert.equal(main.track.stopped, true, 'unmount closes chosen lens');
  }
}
console.log('PASS HD camera lifecycle: delayed lens discovery/open keeps shutter disabled; selected lens enables it; cancel closes a late stream.');

const MAX_PREVIEW_SIDE = 960;
const PROBE_TIMEOUT_MS = 2500;

export function stableLiveSheet(previous, next) {
  if (!previous || !next || previous.kind !== next.kind) return false;
  return previous.quad.every(({ x, y }, index) => Math.hypot(x - next.quad[index].x, y - next.quad[index].y) < .045);
}

export function createLiveSheetProbe() {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  let worker, pending, timeout;

  function complete(result) {
    clearTimeout(timeout);
    const resolve = pending;
    pending = null;
    resolve?.(result);
  }

  function stop() {
    worker?.terminate();
    worker = null;
    complete(null);
  }

  function probe(video, mode) {
    if (!context || typeof Worker === 'undefined' || pending || !video.videoWidth || !video.videoHeight) return Promise.resolve(null);
    const scale = Math.min(1, MAX_PREVIEW_SIDE / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.round(video.videoWidth * scale), height = Math.round(video.videoHeight * scale);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    context.drawImage(video, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height).data;
    if (!worker) {
      worker = new Worker(new URL('./liveSheetDetection.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => complete(data);
      worker.onerror = stop;
    }
    return new Promise(resolve => {
      pending = resolve;
      timeout = setTimeout(stop, PROBE_TIMEOUT_MS);
      try {
        worker.postMessage({ pixels, width, height, mode }, [pixels.buffer]);
      } catch {
        stop();
      }
    });
  }

  probe.dispose = stop;
  return probe;
}

import { detectLiveSheet } from './liveSheetGeometry.js';
import { paperOutlineFromPixels } from './autoCropBox.js';
import { toGray } from './scanImagePixels.js';

self.onmessage = ({ data: { pixels, width, height, mode } }) => {
  try {
    const quad = paperOutlineFromPixels(pixels, width, height);
    self.postMessage(quad ? { kind: 'paper', quad } : detectLiveSheet(toGray(pixels, width, height), width, height, mode, false));
  } catch {
    self.postMessage(null);
  }
};

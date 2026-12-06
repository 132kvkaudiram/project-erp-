import {reportShareError} from './reportShareErrors.js';
/* ============================================================
   PDF-TO-JPG — Render a jsPDF doc to a single JPEG image.
   ------------------------------------------------------------
   Lazy-loaded ONLY when the user taps "Export JPG", so the
   main app bundle stays small. pdfjs-dist is downloaded on
   demand (or bundled by Vite as a separate chunk).

   Design goals:
     1. Output a SINGLE JPG file (one image), even if the PDF
        has multiple pages — pages are stacked vertically on
        one tall canvas.
     2. Pixel-perfect match with the PDF (we render the PDF
        bytes through pdfjs, so the JPG is a faithful copy).
     3. White background — pdfjs may render empty areas as
        transparent; we fill white so the JPG looks like
        printed paper.
     4. Android (Capacitor) → write to cache + open Share
        sheet (same UX as the PDF export). Web → download.

   Usage:
     import { exportDocAsJpg } from './pdfToJpg.js';
     await exportDocAsJpg(doc, { filename: 'Daily-Energy-Log.jpg' });
   ============================================================ */

import {REPORT_JPEG_QUALITY,REPORT_PDF_SCALE,REPORT_MAX_PIXELS,REPORT_MAX_SIDE} from './reportImageQuality.js';
import * as pdfjsLib from 'pdfjs-dist';
// Use Vite's `?worker` syntax — this directly constructs a Web Worker
// instance from the bundled worker code, avoiding URL-resolution
// issues on Capacitor Android WebView (where file:// or capacitor://
// origins can break URL-based worker loading). The worker file is
// still emitted as a separate chunk (~1MB), so the main bundle stays
// small.
//
// We use `workerPort` (not `workerSrc`) so pdfjs-dist uses the Worker
// instance directly.
//
// NOTE: This file is lazy-loaded via dynamic import(), so the worker
// chunk + pdfjs-dist only download when the user taps "Export JPG".
import PdfWorker from 'pdfjs-dist/build/pdf.worker.min.js?worker';

// Construct the worker once on module load. The `workerPort` API in
// pdfjs-dist 3.x accepts a Worker instance directly.
if (typeof Worker !== 'undefined') {
  try {
    pdfjsLib.GlobalWorkerOptions.workerPort = new PdfWorker();
  } catch (e) {
    // Worker construction failed (rare; e.g., very old WebView).
    // pdfjs will fall back to running on the main thread, which is
    // slower but still produces correct output.
    console.warn('pdfjs Worker construction failed; falling back to main-thread:', e);
  }
}

/* ------------------------------------------------------------ */
/* Helpers                                                       */
/* ------------------------------------------------------------ */
const isNativeAndroid = () =>
  typeof window !== 'undefined' &&
  !!window.Capacitor &&
  !!window.Capacitor.isNativePlatform?.();

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      // reader.result = "data:image/jpeg;base64,...."
      const idx = String(reader.result).indexOf(',');
      resolve(idx >= 0 ? reader.result.slice(idx + 1) : reader.result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

/* ------------------------------------------------------------ */
/* Core: jsPDF doc → JPG Blob                                    */
/* ------------------------------------------------------------ */
/**
 * @param {import('jspdf').jsPDF} doc       any jsPDF document
 * @param {{ quality?: number, scale?: number }} opts
 *   quality  0..1   JPEG quality (default 0.98)
 *   scale    float  render scale (default 300 DPI; bounded for large documents)
 * @returns {Promise<Blob>}  JPEG blob (all pages stacked vertically)
 */
export async function pdfDocToJpgBlob(doc, {quality=REPORT_JPEG_QUALITY,scale=REPORT_PDF_SCALE}={}) {
  const loadingTask=pdfjsLib.getDocument({data:doc.output('arraybuffer')});
  let master;
  try {
    const pdf=await loadingTask.promise,pages=[];
    let width=0,height=0;
    for(let n=1;n<=pdf.numPages;n++){
      const page=await pdf.getPage(n),v=page.getViewport({scale:1});
      pages.push({page,w:v.width,h:v.height});width=Math.max(width,v.width);height+=v.height;
    }
    // Bound memory for unusually long reports, but render a single A4 at 300 DPI.
    const requested=Number.isFinite(scale)&&scale>0?scale:REPORT_PDF_SCALE;
    const renderScale=Math.min(requested,REPORT_MAX_SIDE/width,(REPORT_MAX_SIDE-pages.length)/height,Math.sqrt(REPORT_MAX_PIXELS/(width*(height+pages.length))))*.9999;
    const sizes=pages.map(p=>({ ...p,viewport:p.page.getViewport({scale:renderScale}) }));
    master=document.createElement('canvas');master.width=Math.ceil(width*renderScale);master.height=sizes.reduce((v,p)=>v+Math.ceil(p.viewport.height),0);
    const ctx=master.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,master.width,master.height);
    let y=0;
    for(const p of sizes){
      const canvas=pages.length===1?master:document.createElement('canvas');
      if(canvas!==master){canvas.width=Math.ceil(p.viewport.width);canvas.height=Math.ceil(p.viewport.height)}
      try {
        await p.page.render({canvasContext:canvas.getContext('2d'),viewport:p.viewport,background:'#fff'}).promise;
        if(canvas!==master)ctx.drawImage(canvas,Math.floor((master.width-canvas.width)/2),y);
        y+=canvas.height;
      } finally {if(canvas!==master){canvas.width=0;canvas.height=0}p.page.cleanup()}
    }
    return await new Promise((resolve,reject)=>master.toBlob(blob=>blob?resolve(blob):reject(new Error('Report image could not be created')),'image/jpeg',quality));
  } finally {
    if(master){master.width=0;master.height=0}
    await loadingTask.destroy();
  }
}

/* ------------------------------------------------------------ */
/* Delivery: Android share sheet OR web download                 */
/* ------------------------------------------------------------ */
/**
 * @param {Blob} blob     JPEG blob
 * @param {string} filename  e.g. 'Daily-Energy-Log-27-08-2026.jpg'
 * @returns {Promise<{ ok: boolean, method: 'share' | 'download' | 'fallback-download' }>}
 */
export async function deliverJpg(blob, filename) {
  if (isNativeAndroid()) {
    try {
      const base64Data = await blobToBase64(blob);
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      await Filesystem.writeFile({
        path: filename,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      const uriResult = await Filesystem.getUri({
        path: filename,
        directory: Directory.Cache,
      });
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title: filename.replace(/\.jpe?g$/i, ''),
        dialogTitle: 'JPG Export करें / Share करें',
        files: [uriResult.uri],
      });
      return { ok: true, method: 'share' };
    } catch (e) {
      throw reportShareError(e);
    }
  }
  // Web
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return { ok: true, method: 'download' };
}

/* ------------------------------------------------------------ */
/* Public: build JPG from a jsPDF doc + deliver                  */
/* ------------------------------------------------------------ */
/**
 * @param {import('jspdf').jsPDF} doc
 * @param {{ filename: string, quality?: number, scale?: number }} opts
 */
export async function exportDocAsJpg(doc, { filename, quality, scale } = {}) {
  const blob = await pdfDocToJpgBlob(doc, { quality, scale });
  return deliverJpg(blob, filename);
}

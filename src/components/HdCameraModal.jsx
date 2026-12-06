import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { openHdStream, stillResolution, captureHdStill, megapixelLabel, listRearCameras, pickRearCamera, assessStill } from '../lib/hdCamera.js';
import { createLiveSheetProbe, stableLiveSheet } from '../lib/liveSheetDetection.js';
import { inspectDocument } from '../lib/documentPhoto.js';
import DocumentPhotoReview from './DocumentPhotoReview.jsx';

const LIVE_SHEET_INTERVAL_MS = 800;
const LENS_KEY = 'hdCameraLens';
const STILL_ISSUE_TEXT = {
  blur: 'फोटो धुंधली लग रही है — फोन स्थिर रखकर दोबारा लें',
  dark: 'रोशनी कम है — 🔦 चालू करें या उजाले में लें',
  glare: 'कागज़ पर चमक है — कोण थोड़ा बदलें',
};
const LIVE_SHEET_LABELS = {
  paper: 'कागज़ के चारों किनारे मिले',
  erp: 'टेबल मिली',
  daily: 'Daily Energy की टेबल मिली',
  ruled: 'टेबल की लाइनें मिलीं',
};

/**
 * Full-screen in-app camera that always shoots at the sensor's largest
 * still size. Resolves via onDone(dataUri) / onCancel() / onFail(error).
 */
export default function HdCameraModal({ title = 'लॉगशीट की फोटो', mode, onDone, onCancel, onFail }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState('');
  const [torch, setTorch] = useState(null); // null = not supported
  const [tilt, setTilt] = useState(null);
  const [liveSheet, setLiveSheet] = useState(null);
  const [lenses, setLenses] = useState([]);
  const [review, setReview] = useState(null); // { shot, issues } — a soft/dark still waiting for the operator
  const aliveRef = useRef(true);

  // Show one stream in the preview and read what its lens can shoot.
  const attach = async (stream, { enableShutter = true } = {}) => {
    streamRef.current = stream;
    const video = videoRef.current;
    video.srcObject = stream;
    await video.play().catch(() => {});
    const track = stream.getVideoTracks()[0];
    const still = await stillResolution(track);
    const s = track.getSettings?.() || {};
    const w = still?.width || s.width || video.videoWidth, h = still?.height || s.height || video.videoHeight;
    if (!aliveRef.current) return;
    setRes(w && h ? `${Math.max(w, h)}×${Math.min(w, h)} · ${megapixelLabel(w, h)}` : '');
    setTorch(track.getCapabilities?.().torch ? false : null);
    setReady(enableShutter);
  };

  // Change lens. The old stream is closed first: most phones cannot keep
  // two rear cameras open. If the lens will not open, the default returns.
  const useLens = async deviceId => {
    setReady(false);
    setTorch(null);
    streamRef.current?.getTracks().forEach(t => t.stop());
    let stream;
    try { stream = await openHdStream({ deviceId }); }
    catch { stream = await openHdStream(); }
    if (!aliveRef.current) { stream.getTracks().forEach(t => t.stop()); return; }
    await attach(stream);
  };

  useEffect(() => {
    let alive = true;
    aliveRef.current = true;
    (async () => {
      try {
        const stream = await openHdStream();
        if (!alive) { stream.getTracks().forEach(t => t.stop()); return; }
        // Keep the shutter disabled until automatic lens choice finishes:
        // stopping this first stream must never interrupt an operator's shot.
        await attach(stream, { enableShutter: false });
        // Main rear lens (or the lens the operator chose last time).
        const rear = await listRearCameras();
        if (!alive) return;
        setLenses(rear);
        let saved = null;
        try { saved = localStorage.getItem(LENS_KEY); } catch { /* optional */ }
        const current = stream.getVideoTracks()[0]?.getSettings?.().deviceId;
        const wanted = pickRearCamera(rear, current, saved);
        if (wanted) await useLens(wanted);
        else if (alive) setReady(true);
      } catch (e) {
        if (alive) onFail?.(e);
      }
    })();
    // Live level hint: a sheet photographed at an angle reads worse.
    const onTilt = e => {
      if (e.beta == null || e.gamma == null) return;
      const flat = Math.abs(e.beta) < 40; // phone held over a table
      const off = flat ? Math.max(Math.abs(e.beta), Math.abs(e.gamma)) : Math.abs(e.gamma);
      setTilt(Math.round(off));
    };
    window.addEventListener('deviceorientation', onTilt);
    return () => {
      alive = false;
      aliveRef.current = false;
      window.removeEventListener('deviceorientation', onTilt);
      streamRef.current?.getTracks().forEach(t => t.stop());
    };
  }, []);

  useEffect(() => {
    setLiveSheet(null);
    if (!ready || busy || !mode) return;

    const video = videoRef.current;
    const probe = createLiveSheetProbe();
    let timer;
    let previous = null;
    let active = true;
    let inFlight = false;
    let revision = 0;

    async function sample() {
      if (!active || document.hidden || inFlight) return;
      inFlight = true;
      const sampledRevision = revision;
      const width = video.videoWidth, height = video.videoHeight;
      let next = null;
      if (!video.paused && width && height && video.readyState >= 2) {
        try { next = await probe(video, mode); } catch { /* Shutter still works. */ }
      }
      inFlight = false;
      if (!active || document.hidden) return;
      if (sampledRevision !== revision) {
        timer = window.setTimeout(sample, 0);
        return;
      }
      if (video.paused || video.videoWidth !== width || video.videoHeight !== height) next = null;

      const stable = next && previous && previous.width === width && previous.height === height
        && stableLiveSheet(previous.result, next);
      setLiveSheet(stable ? { ...next, width, height } : null);
      previous = next ? { result: next, width, height } : null;
      timer = window.setTimeout(sample, LIVE_SHEET_INTERVAL_MS);
    }

    function restart() {
      window.clearTimeout(timer);
      revision++;
      previous = null;
      setLiveSheet(null);
      if (!document.hidden && !inFlight) timer = window.setTimeout(sample, 0);
    }

    document.addEventListener('visibilitychange', restart);
    video.addEventListener('resize', restart);
    restart();
    return () => {
      active = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', restart);
      video.removeEventListener('resize', restart);
      probe.dispose?.();
    };
  }, [ready, busy, mode]);

  const toggleTorch = async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track || torch === null) return;
    try { await track.applyConstraints({ advanced: [{ torch: !torch }] }); setTorch(!torch); } catch { setTorch(null); }
  };

  const nextLens = async () => {
    if (!ready || lenses.length < 2 || busy) return;
    const current = streamRef.current?.getVideoTracks()[0]?.getSettings?.().deviceId;
    const at = lenses.findIndex(d => d.deviceId === current);
    const next = lenses[(at + 1) % lenses.length];
    try { localStorage.setItem(LENS_KEY, next.deviceId); } catch { /* optional */ }
    try { await useLens(next.deviceId); } catch (e) { onFail?.(e); }
  };

  const accept = shot => {
    try { localStorage.setItem('lastSheetCapture', JSON.stringify({ at: Date.now(), mode, width: shot.width, height: shot.height, via: shot.via, capturedWidth: shot.capturedWidth, capturedHeight: shot.capturedHeight, laplacianVar: Math.round(shot.quality?.laplacianVar ?? -1), issues: shot.quality?.issues || [] })); } catch { /* Capture must still work if storage is full. */ }
    streamRef.current?.getTracks().forEach(t => t.stop());
    onDone(shot.dataUri);
  };

  const shoot = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const track = streamRef.current.getVideoTracks()[0];
      const shot = await captureHdStill(videoRef.current, track);
      // Judge the still while the phone is still over the sheet: a soft or
      // dark photo is offered for an immediate retake, never silently used.
      const [quality, document] = await Promise.all([
        assessStill(shot.dataUri), inspectDocument(shot.dataUri).catch(()=>null),
      ]);
      shot.quality = quality;
      if (aliveRef.current) setReview({ shot, image:document?.image, detected:document?.quad, warnings:quality.issues.map(issue=>STILL_ISSUE_TEXT[issue] || issue) });
    } catch (e) {
      setBusy(false);
      onFail?.(e);
    }
  };
  const retake = () => { setReview(null); setBusy(false); };

  const level = tilt == null ? null : tilt <= 6 ? 'ok' : tilt <= 15 ? 'warn' : 'bad';
  return (
    <div data-hd-camera role="dialog" aria-modal="true" aria-label="HD camera" className="fixed inset-0 z-[90] bg-black text-white flex flex-col" style={{ height: '100dvh' }}>
      <div className="flex items-center justify-between px-3 py-2 text-sm" style={{ paddingTop: 'max(8px, env(safe-area-inset-top))' }}>
        <button className="px-3 py-2 rounded bg-white/10" onClick={onCancel}>✕ बंद</button>
        <div className="text-center leading-tight">
          <div className="font-bold">{title}</div>
          <div data-hd-resolution className="text-[11px] text-emerald-300">{res ? `📷 उपलब्ध ${res}` : 'Camera खुल रहा है…'}</div>
        </div>
        <div className="flex items-center gap-1">
          {lenses.length > 1 && <button data-hd-lens aria-label="दूसरा लेंस" title="दूसरा लेंस" disabled={!ready || busy} className="px-3 py-2 rounded bg-white/10 disabled:opacity-40" onClick={nextLens}>🔄</button>}
          {torch !== null
            ? <button aria-pressed={torch} disabled={!ready || busy} className={`px-3 py-2 rounded disabled:opacity-40 ${torch ? 'bg-amber-400 text-black' : 'bg-white/10'}`} onClick={toggleTorch}>🔦</button>
            : <span className="w-12" />}
        </div>
      </div>
      <div className="relative flex-1 min-h-0">
        <video ref={videoRef} playsInline muted autoPlay className="absolute inset-0 w-full h-full object-contain" />
        {liveSheet ? (
          <svg aria-hidden="true" data-hd-sheet-outline className="pointer-events-none absolute inset-0 w-full h-full"
            viewBox={`0 0 ${liveSheet.width} ${liveSheet.height}`} preserveAspectRatio="xMidYMid meet">
            <polygon points={liveSheet.quad.map(({ x, y }) => `${x * liveSheet.width},${y * liveSheet.height}`).join(' ')}
              fill="none" stroke={liveSheet.kind === 'paper' ? '#34d399' : '#fbbf24'} strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
            {liveSheet.kind === 'paper' && liveSheet.quad.map(({ x, y }, i) => (
              <circle key={i} cx={x * liveSheet.width} cy={y * liveSheet.height}
                r={Math.min(liveSheet.width, liveSheet.height) * .009} fill="#34d399" />
            ))}
          </svg>
        ) : null}
        <div className="pointer-events-none absolute left-0 right-0 bottom-3 text-center text-xs">
          <span role="status" data-hd-sheet-status={liveSheet?.kind || 'searching'}
            className={`rounded px-2 py-1 ${liveSheet?.kind === 'paper' ? 'bg-emerald-900 text-white' : liveSheet ? 'bg-amber-900 text-white' : 'bg-black/70'}`}>
            {liveSheet?.kind === 'paper' ? `✓ ${LIVE_SHEET_LABELS.paper} · फोटो लें` : liveSheet ? `${LIVE_SHEET_LABELS[liveSheet.kind]} · पूरे कागज़ के किनारे फ्रेम में लाएँ` : 'कागज़ के चारों किनारे फ्रेम में रखें'}
          </span>
        </div>
        {level && (
          <div data-hd-level className={`pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 text-xs rounded-full px-3 py-1 ${level === 'ok' ? 'bg-emerald-600' : level === 'warn' ? 'bg-amber-500 text-black' : 'bg-rose-600'}`}>
            {level === 'ok' ? '✓ फोन सीधा है' : `फोन ${tilt}° झुका है — सीधा करें`}
          </div>
        )}
      </div>
      {review && <DocumentPhotoReview {...review} onRetake={retake} onKeep={accept}/>}
      <div className="flex items-center justify-center py-4" style={{ paddingBottom: 'max(16px, env(safe-area-inset-bottom))' }}>
        <button aria-label="Take photo" disabled={!ready || busy} onClick={shoot}
          className="w-20 h-20 rounded-full border-4 border-white bg-white/20 active:scale-95 disabled:opacity-40 flex items-center justify-center text-sm">
          {busy ? '…' : ''}
        </button>
      </div>
    </div>
  );
}

/**
 * Open the HD camera. Resolves to a JPEG data URL, or null if the operator
 * cancelled. Rejects when the in-app camera cannot start, so callers can
 * fall back to the phone's own camera app.
 */
export function captureHdPhoto({ title, mode } = {}) {
  return new Promise((resolve, reject) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    let settled = false;
    const finish = fn => value => {
      if (settled) return;
      settled = true;
      setTimeout(() => { root.unmount(); host.remove(); }, 0);
      fn(value);
    };
    root.render(<HdCameraModal title={title} mode={mode} onDone={finish(resolve)} onCancel={() => finish(resolve)(null)} onFail={finish(reject)} />);
  });
}

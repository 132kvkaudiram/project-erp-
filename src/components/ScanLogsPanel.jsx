import React, { useEffect, useState } from 'react';
import {
  readScanLogs, clearScanLogs, formatScanLogEntry, buildScanLogText,
} from '../lib/scanLog.js';

/* ── ★ T88 Scan Logs panel (owner directive 08-Oct-2026:
   "जितनी बार भी scan की जाए हर बार log जनरेट हो") — तीनों OCR flows
   (ERP लॉगशीट · दैनिक ऊर्जा readings · सप्लाई पोजीशन टिप्पणी) के
   हर scan का record यहाँ एक जगह दिखता है — नए से पुराने। हर entry
   share हो सकती है (.txt), पूरा log एक फ़ाइल में निकल सकता है। ── */

const FLOW_ICON = { erp: '🧾', readings: '⚡', remarks: '📋' };
const FLOW_BADGE = {
  erp: 'bg-teal-100 text-teal-800',
  readings: 'bg-amber-100 text-amber-800',
  remarks: 'bg-indigo-100 text-indigo-800',
};

function fmtShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function summaryLine(e) {
  const s = e.stats;
  if (!s) {
    if (e.cancelled) return 'रद्द किया गया';
    if (e.errors?.length) return `⚠ ${e.errors.length} दिक्कत${e.durationMs ? ` · ${Math.round(e.durationMs / 1000)}s` : ''}`;
    return e.agents?.length ? `${e.agents.filter(a => a.perfect).length}/${e.agents.length} AI सहमत` : '';
  }
  const bits = [];
  if (s.ok !== null && s.ok !== undefined) bits.push(`✅${s.ok}`);
  if (s.vote) bits.push(`🗳${s.vote}`);
  if (s.conflict) bits.push(`⚠${s.conflict}`);
  if (s.temp) bits.push(`🌡${s.temp}`);
  if (s.filled !== null && s.filled !== undefined && s.expected) bits.push(`${s.filled}/${s.expected}`);
  if (e.cancelled) bits.push('⏹');
  if (e.durationMs) bits.push(`${Math.round(e.durationMs / 1000)}s`);
  return bits.join(' · ');
}

async function shareTextFile(filename, text) {
  /* Native: cache .txt + Share sheet (erpStore का ही files-only pattern)।
     Web/test: clipboard-copy fallback — panel कभी नहीं टूटता। */
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const base64 = btoa(unescape(encodeURIComponent(text)));
    await Filesystem.writeFile({
      path: filename,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    const uriResult = await Filesystem.getUri({ path: filename, directory: Directory.Cache });
    try {
      const { Share } = await import('@capacitor/share');
      await Share.share({
        title: filename.replace(/\.txt$/, ''),
        dialogTitle: 'Scan Log Share करें',
        files: [uriResult.uri],
      });
      return { ok: true, method: 'share' };
    } catch (shareErr) {
      if (String(shareErr?.message || shareErr).includes('cancel')) return { ok: true, method: 'cancelled' };
      throw shareErr;
    }
  } catch (e) {
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return { ok: true, method: 'clipboard' };
      }
    } catch { /* fallthrough */ }
    return { ok: false, error: String(e?.message || e) };
  }
}

export default function ScanLogsPanel({ compact = false }) {
  const [open, setOpen] = useState(false);
  const [logs, setLogs] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  const refresh = () => setLogs(readScanLogs());
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    const h = () => refresh();
    window.addEventListener('kauriram-scanlog-updated', h);
    return () => window.removeEventListener('kauriram-scanlog-updated', h);
  }, []);

  const shareOne = async (e) => {
    if (busy) return;
    setBusy(true);
    const fname = `scanlog-${(e.at || '').replace(/[:.]/g, '-').slice(0, 19)}.txt`;
    const r = await shareTextFile(fname, formatScanLogEntry(e) + '\n');
    setNote(r.ok
      ? (r.method === 'clipboard' ? '📋 log text clipboard में copy हो गया (web mode)' : null)
      : `⚠ share नहीं हुआ: ${r.error}`);
    setBusy(false);
    if (note !== null) setTimeout(() => setNote(null), 4000);
  };

  const shareAll = async () => {
    if (busy || !logs.length) return;
    setBusy(true);
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const fname = `Kauriram-scanlog-${p(d.getDate())}-${p(d.getMonth() + 1)}.txt`;
    const r = await shareTextFile(fname, buildScanLogText(logs));
    setNote(r.ok
      ? (r.method === 'clipboard' ? '📋 पूरा log clipboard में copy हो गया (web mode)' : null)
      : `⚠ share नहीं हुआ: ${r.error}`);
    setBusy(false);
    if (note !== null) setTimeout(() => setNote(null), 4000);
  };

  const doClear = () => {
    clearScanLogs();
    setLogs([]);
    setExpanded(null);
    setNote('🗑 scan log साफ़ कर दिया गया।');
    setTimeout(() => setNote(null), 3000);
  };

  if (!logs.length && !open) {
    return (
      <div className={`card p-3 no-print ${compact ? '' : 'mt-3'}`}>
        <div className="text-[11px] text-slate-400">
          📋 हर scan का log यहाँ जुड़ता जाएगा (ERP लॉगशीट · दैनिक ऊर्जा · सप्लाई पोजीशन टिप्पणी) — अभी कोई entry नहीं है।
        </div>
      </div>
    );
  }

  return (
    <div className={`card p-3 no-print ${compact ? '' : 'mt-3'}`}>
      <div className="flex items-center justify-between gap-2">
        <button
          className="flex items-center gap-2 text-xs font-semibold text-slate-700"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span>{open ? '▾' : '▸'}</span>
          📋 Scan Logs ({logs.length})
          <span className="font-normal text-slate-400">— हर scan का record (तीनों cameras से)</span>
        </button>
        {open && (
          <div className="flex items-center gap-2">
            <button
              className="btn-ghost text-[11px]"
              onClick={shareAll}
              disabled={busy || !logs.length}
              title="पूरा log एक .txt में — WhatsApp/Email"
            >{busy ? '⏳…' : '📤 पूरा log'}</button>
            <button
              className="btn-ghost text-[11px] text-rose-600"
              onClick={doClear}
              disabled={busy}
              title="सारी log entries हटाएँ"
            >🗑</button>
          </div>
        )}
      </div>

      {note && <div className="mt-2 text-[11px] text-slate-600">{note}</div>}

      {open && (
        <div className="mt-2 divide-y divide-slate-100">
          {logs.slice(0, 30).map((e) => {
            const isOpen = expanded === e.id;
            return (
              <div key={e.id} className="py-1.5">
                <div className="flex items-center gap-2">
                  <button
                    className="flex-1 flex items-center gap-2 text-left"
                    onClick={() => setExpanded(isOpen ? null : e.id)}
                  >
                    <span className="text-sm">{FLOW_ICON[e.flow] || '📄'}</span>
                    <span className="text-[11px] font-mono text-slate-600">{fmtShort(e.at)}</span>
                    {e.date && <span className="text-[10px] text-slate-400">· {e.date}</span>}
                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] ${FLOW_BADGE[e.flow] || FLOW_BADGE.readings}`}>
                      {e.flow === 'erp' ? 'ERP' : e.flow === 'readings' ? 'readings' : 'टिप्पणी'}
                    </span>
                    <span className="text-[10px] text-slate-500 truncate">{summaryLine(e)}</span>
                  </button>
                  <button
                    className="text-[11px] text-teal-700 hover:text-teal-900"
                    onClick={() => shareOne(e)}
                    disabled={busy}
                    title="यह scan log share करें"
                  >📤</button>
                </div>
                {isOpen && (
                  <pre className="mt-1.5 mx-1 p-2 rounded-lg bg-slate-50 border border-slate-100 text-[10px] leading-relaxed text-slate-700 whitespace-pre-wrap font-mono">
                    {formatScanLogEntry(e)}
                  </pre>
                )}
              </div>
            );
          })}
          {logs.length > 30 && (
            <div className="pt-2 text-[10px] text-slate-400">
              पुरानी {logs.length - 30} entries और हैं — 📤 पूरा log में सब शामिल होंगी।
            </div>
          )}
        </div>
      )}
    </div>
  );
}

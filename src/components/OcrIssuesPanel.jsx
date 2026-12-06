import React, { useEffect, useState } from 'react';
import {
  readOcrIssues, clearOcrIssues, formatOcrIssue, buildOcrIssuesText,
  ocrIssueCounts, readOcrIssueMeta, ocrIssuesPending,
  flushOcrIssues, initOcrIssueSync, OCR_ISSUE_EVENT,
} from '../lib/ocrIssues.js';

/* ── ★ T103 OCR इश्यू panel (owner directive 13-Oct-2026: "ocr में जो
   भी इश्यू आये वो ऑनलाइन भी दिखे और एप पर भी") — तीनों OCR flows की
   हर गड़बड़ी यहाँ एक जगह दिखती है: 🔴 error (scan फटा) · 🟡 warn
   (कठिन रास्ते से बची पढ़ाई)। हर entry ऑनलाइन (सुपाबेस) भी जाती है —
   sync स्थिति हेडर में, 🔄 से मैन्युअल भेज सकते हैं। निदान के लिए
   पूरी रिपोर्ट 📤 share हो सकती है। ── */

const FLOW_ICON = { erp: '🧾', readings: '⚡', remarks: '📋', other: '📄' };
const FLOW_BADGE = {
  erp: 'bg-teal-100 text-teal-800',
  readings: 'bg-amber-100 text-amber-800',
  remarks: 'bg-indigo-100 text-indigo-800',
  other: 'bg-slate-100 text-slate-700',
};

function fmtShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

async function shareTextFile(filename, text) {
  /* ScanLogsPanel का ही files-only pattern — native: cache .txt + Share
     sheet; web/test: clipboard fallback। Panel कभी नहीं टूटता। */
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
        dialogTitle: 'OCR इश्यू रिपोर्ट share करें',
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

export default function OcrIssuesPanel({ compact = false }) {
  const [open, setOpen] = useState(false);
  const [issues, setIssues] = useState([]);
  const [meta, setMeta] = useState(readOcrIssueMeta());
  const [expanded, setExpanded] = useState(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState(null);

  /* mount पर: ऑनलाइन-लौटने/खुलने के listeners भी (एक बार, सब जगह से safe) */
  useEffect(() => { initOcrIssueSync(); }, []);

  const refresh = () => {
    setIssues(readOcrIssues());
    setMeta(readOcrIssueMeta());
  };
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    const h = () => refresh();
    window.addEventListener(OCR_ISSUE_EVENT, h);
    return () => window.removeEventListener(OCR_ISSUE_EVENT, h);
  }, []);

  const counts = { error: issues.filter(e => e.level === 'error').length, warn: issues.filter(e => e.level === 'warn').length };
  const pending = ocrIssuesPending();

  const shareOne = async (e) => {
    if (busy) return;
    setBusy(true);
    const fname = `ocr-issue-${(e.at || '').replace(/[:.]/g, '-').slice(0, 19)}.txt`;
    const r = await shareTextFile(fname, formatOcrIssue(e) + '\n');
    setNote(r.ok
      ? (r.method === 'clipboard' ? '📋 इश्यू text clipboard में copy हो गया (web mode)' : null)
      : `⚠ share नहीं हुआ: ${r.error}`);
    setBusy(false);
    setTimeout(() => setNote(null), 4000);
  };

  const shareAll = async () => {
    if (busy || !issues.length) return;
    setBusy(true);
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    const fname = `Kauriram-OCR-issues-${p(d.getDate())}-${p(d.getMonth() + 1)}.txt`;
    const r = await shareTextFile(fname, buildOcrIssuesText(issues));
    setNote(r.ok
      ? (r.method === 'clipboard' ? '📋 पूरी रिपोर्ट clipboard में copy हो गया (web mode)' : null)
      : `⚠ share नहीं हुआ: ${r.error}`);
    setBusy(false);
    setTimeout(() => setNote(null), 4000);
  };

  const sendNow = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await flushOcrIssues();
      setNote(r && r.ok
        ? `☁️ ${r.count ?? issues.length} इश्यू ऑनलाइन भेज दिए गए — AI-developer अब बिना स्क्रीनशॉट देख सकता है।`
        : `⚠ ऑनलाइन नहीं भेज पाए (${(r && (r.reason || r.error)) || 'अज्ञात'}) — नेट आते ही अपने-आप दोबारा कोशिश होगी।`);
    } catch (e) {
      setNote(`⚠ ऑनलाइन नहीं भेज पाए (${String(e?.message || e).slice(0, 80)})`);
    }
    refresh();
    setBusy(false);
    setTimeout(() => setNote(null), 5000);
  };

  const doClear = () => {
    clearOcrIssues();
    refresh();
    setExpanded(null);
    setNote('🗑 OCR इश्यू list साफ़ कर दी गई (यह फ़ोन से ही मिटती है — ऑनलाइन पहुँची entries रिपोर्ट में बची रहती हैं)।');
    setTimeout(() => setNote(null), 4000);
  };

  if (!issues.length && !open) {
    return (
      <div className={`card p-3 no-print ${compact ? '' : 'mt-3'}`}>
        <div className="text-[11px] text-slate-400">
          🩺 OCR इश्यू — अभी सब ठीक है। कोई scan फटे या कठिनाई से बचे तो उसका पूरा कारण यहाँ दिखेगा और अपने-आप ऑनलाइन भी जाएगा (AI-developer बिना स्क्रीनशॉट निदान कर पाएगा)।
        </div>
      </div>
    );
  }

  const syncChip = meta.lastSyncOk
    ? (pending > 0
        ? <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-amber-100 text-amber-700" title="नई entries अभी ऑनलाइन नहीं गईं">☁️ {pending} बाक़ी</span>
        : <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-emerald-100 text-emerald-700" title={`आख़िरी ऑनलाइन भेजा: ${fmtShort(meta.lastSyncAt)}`}>☁️ ऑनलाइन ✓</span>)
    : <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-slate-100 text-slate-500" title="अभी तक ऑनलाइन नहीं भेजा जा सका — नेट आते ही अपने-आप जाएगा">☁️ बाक़ी</span>;

  return (
    <div className={`card p-3 no-print ${compact ? '' : 'mt-3'}`}>
      <div className="flex items-center justify-between gap-2">
        <button
          className="flex items-center gap-2 text-xs font-semibold text-slate-700"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
        >
          <span>{open ? '▾' : '▸'}</span>
          🩺 OCR इश्यू
          {counts.error > 0 && <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-rose-100 text-rose-700">🔴 {counts.error}</span>}
          {counts.warn > 0 && <span className="px-1.5 py-0.5 rounded-full text-[9px] bg-amber-100 text-amber-700">🟡 {counts.warn}</span>}
          {syncChip}
        </button>
        {open && (
          <div className="flex items-center gap-2">
            <button
              className="btn-ghost text-[11px]"
              onClick={sendNow}
              disabled={busy}
              title="इश्यू अभी ऑनलाइन (सुपाबेस) भेजें — AI-developer दूर से पढ़ लेगा"
            >{busy ? '⏳…' : '🔄 ऑनलाइन भेजें'}</button>
            <button
              className="btn-ghost text-[11px]"
              onClick={shareAll}
              disabled={busy || !issues.length}
              title="पूरी इश्यू रिपोर्ट एक .txt में — WhatsApp/Email"
            >📤 पूरी रिपोर्ट</button>
            <button
              className="btn-ghost text-[11px] text-rose-600"
              onClick={doClear}
              disabled={busy}
              title="सारी इश्यू entries हटाएँ (इस फ़ोन से)"
            >🗑</button>
          </div>
        )}
      </div>

      {note && <div className="mt-2 text-[11px] text-slate-600">{note}</div>}

      {open && (
        <div className="mt-2 divide-y divide-slate-100">
          {issues.slice(0, 40).map((e) => {
            const isOpen = expanded === e.id;
            const firstLine = String(e.message || '').split('\n')[0];
            return (
              <div key={e.id} className="py-1.5">
                <div className="flex items-center gap-2">
                  <button
                    className="flex-1 flex items-center gap-2 text-left"
                    onClick={() => setExpanded(isOpen ? null : e.id)}
                  >
                    <span className="text-sm">{e.level === 'error' ? '🔴' : '🟡'}</span>
                    <span className="text-sm">{FLOW_ICON[e.flow] || '📄'}</span>
                    <span className="text-[11px] font-mono text-slate-600">{fmtShort(e.at)}</span>
                    <span className={`px-1.5 py-0.5 rounded-full text-[9px] ${FLOW_BADGE[e.flow] || FLOW_BADGE.other}`}>
                      {e.flow === 'erp' ? 'ERP' : e.flow === 'readings' ? 'readings' : e.flow === 'remarks' ? 'टिप्पणी' : 'अन्य'}
                    </span>
                    <span className="text-[10px] text-slate-500 truncate">{firstLine}</span>
                  </button>
                  <button
                    className="text-[11px] text-teal-700 hover:text-teal-900"
                    onClick={() => shareOne(e)}
                    disabled={busy}
                    title="यह इश्यू share करें"
                  >📤</button>
                </div>
                {isOpen && (
                  <pre className="mt-1.5 mx-1 p-2 rounded-lg bg-slate-50 border border-slate-100 text-[10px] leading-relaxed text-slate-700 whitespace-pre-wrap font-mono">
                    {formatOcrIssue(e)}
                  </pre>
                )}
              </div>
            );
          })}
          {issues.length > 40 && (
            <div className="pt-2 text-[10px] text-slate-400">
              पुरानी {issues.length - 40} entries और हैं — 📤 पूरी रिपोर्ट में सब शामिल होंगी।
            </div>
          )}
        </div>
      )}
    </div>
  );
}

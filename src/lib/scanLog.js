/* ============================================================
   scanLog.js — ★ T88 (08-Oct-2026, owner directive):
   "जितनी बार भी scan की जाए हर बार log जनरेट हो"
   ------------------------------------------------------------
   तीनों OCR flows का एक ही हर-स्कैन log (ring buffer, localStorage,
   cap 60 — ~1-2 KB प्रति entry):
     • flow 'erp'      — Upload-to-ERP लॉगशीट scan (ErpUpload)
     • flow 'readings' — दैनिक ऊर्जा meter-readings camera (DailyEntry)
     • flow 'remarks'  — दैनिक सप्लाई स्थिति टिप्पणी camera (SupplyPosition)
   DailyEntry/SupplyPosition पहले से scanHistory.pushScanReport
   (20-entry 'ocrScanHistory') में लिखते हैं — वह scorecard है; यह
   module उसी entry-shape को स्वीकार करता है (agents + race) और
   साथ में ERP वाले विस्तार (hours, duration, votes, failedParts,
   readers, cancelled…) भी रखता है। Cancelled/failed scans भी
   दर्ज होते हैं — असली debugging के लिए वही सबसे कीमती होते हैं।

   Semantics (scanHistory.js की तरह ही — telemetry कभी scan नहीं
   तोड़ती):
     • pushScanLog(entry)      — normalize + unshift + cap; false on
                                 quota/corrupt, कभी throw नहीं।
     • readScanLogs()          — tolerant read, corrupt → []।
     • clearScanLogs()         — key हटाता है।
     • scanLogCount()          — entries की संख्या।
     • formatScanLogEntry(e)   — एक scan का पढ़ने-योग्य हिंदी text।
     • buildScanLogText(list)  — पूरा export text (share/WhatsApp)।
   ============================================================ */

export const SCAN_LOG_KEY = 'kauriram_scan_log';
export const SCAN_LOG_CAP = 60;
export const SCAN_LOG_VERSION = 1;

/** मिनट:सेकंड पढ़ने योग्य अवधि। */
function fmtDur(ms) {
  const s = Math.max(0, Math.round(Number(ms) / 1000));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
}

/** dd-mm-yyyy hh:mm (IST शैली, लोकल टाइम)। */
function fmtAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

/** ★ T89: scan के वक़्त का network snapshot (जब उपलब्ध हो) — धीमे
 *  नेटवर्क पर फटी scan का कारण log में दिख जाए (08-Oct की रात वाली
 *  0/4 scan में status-bar पर 14.9 KB/s दिख रहा था पर log में कोई सबूत
 *  नहीं बचा था)। downlink Mbps का अनुमान है, rtt मिलीसेकंड। */
export function collectNetInfo() {
  try {
    const c = (typeof navigator !== 'undefined') && (navigator.connection || navigator.mozConnection || navigator.webkitConnection);
    if (!c) return null;
    const out = {};
    if (Number.isFinite(Number(c.downlink))) out.downlink = Number(c.downlink);
    if (typeof c.effectiveType === 'string' && c.effectiveType) out.effectiveType = c.effectiveType.slice(0, 12);
    if (Number.isFinite(Number(c.rtt))) out.rtt = Number(c.rtt);
    return Object.keys(out).length ? out : null;
  } catch {
    return null;
  }
}

const FLOW_LABEL = {
  erp: 'ERP लॉगशीट (Upload to ERP)',
  readings: 'दैनिक ऊर्जा (meter readings)',
  remarks: 'सप्लाई पोजीशन (टिप्पणी)',
};

/** एक entry को storage-shape में सामान्यीकृत करें — field-whitelist +
 *  size-bounds, ताकि ring buffer छोटा + shape-stable रहे। */
export function normalizeScanLogEntry(entry) {
  if (!entry || typeof entry !== 'object') return null;
  const flow = ['erp', 'readings', 'remarks'].includes(entry.flow) ? entry.flow : 'readings';
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const str = (v, cap = 300) => (typeof v === 'string' ? v.slice(0, cap) : null);

  const agents = Array.isArray(entry.agents)
    ? entry.agents
        .filter(a => a && typeof a === 'object')
        .slice(0, 12)
        .map(a => ({
          tag: typeof a.tag === 'string' ? a.tag : '',
          role: typeof a.role === 'string' ? a.role : '',
          status: typeof a.status === 'string' ? a.status : '',
          perfect: a.perfect === true,
          ms: Number.isFinite(a.ms) ? a.ms : null,
          detail: typeof a.detail === 'string' ? a.detail.slice(0, 200) : null,
        }))
    : [];

  /* ERP readers (जाँच-रिपोर्ट वाली per-racer lines) */
  const readers = Array.isArray(entry.readers)
    ? entry.readers
        .filter(r => r && typeof r === 'object')
        .slice(0, 10)
        .map(r => ({
          label: typeof r.label === 'string' ? r.label : '',
          okChunks: Number.isFinite(r.okChunks) ? r.okChunks : 0,
          totalChunks: Number.isFinite(r.totalChunks) ? r.totalChunks : null,
          avgMs: Number.isFinite(r.avgMs) ? r.avgMs : null,
          crossChunks: Number.isFinite(r.crossChunks) ? r.crossChunks : null,
          fillPct: Number.isFinite(r.fillPct) ? r.fillPct : null,
          error: str(r.error || r.lastError, 200),
        }))
    : [];

  const stats = entry.stats && typeof entry.stats === 'object'
    ? {
        ok: num(entry.stats.ok), vote: num(entry.stats.vote),
        conflict: num(entry.stats.conflict), single: num(entry.stats.single),
        warn: num(entry.stats.warn), temp: num(entry.stats.temp),
        fix: num(entry.stats.fix), const: num(entry.stats.const),
        filled: num(entry.stats.filled), expected: num(entry.stats.expected),
        readersOk: num(entry.stats.readersOk), racers: num(entry.stats.racers),
        totalMs: num(entry.stats.totalMs),
      }
    : null;

  const race = entry.race && typeof entry.race === 'object'
    ? {
        totalMs: num(entry.race.totalMs),
        votedWith: num(entry.race.votedWith),
        lastResortUsed: entry.race.lastResortUsed === true,
        mode: typeof entry.race.mode === 'string' ? entry.race.mode : null,
      }
    : null;

  return {
    v: SCAN_LOG_VERSION,
    id: typeof entry.id === 'string' ? entry.id : `scan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: typeof entry.at === 'string' ? entry.at : new Date().toISOString(),
    flow,
    date: typeof entry.date === 'string' ? entry.date : null,
    sheetDate: typeof entry.sheetDate === 'string' ? entry.sheetDate : null,
    hours: Array.isArray(entry.hours)
      ? entry.hours.filter(h => Number.isFinite(Number(h))).slice(0, 30).map(Number)
      : [],
    durationMs: num(entry.durationMs),
    mode: typeof entry.mode === 'string' ? entry.mode : null,
    budgetMs: num(entry.budgetMs),
    cancelled: entry.cancelled === true,
    stats, readers, agents, race,
    net: entry.net && typeof entry.net === 'object'
      ? {
          downlink: num(entry.net.downlink),
          effectiveType: typeof entry.net.effectiveType === 'string' ? entry.net.effectiveType.slice(0, 12) : null,
          rtt: num(entry.net.rtt),
          /* ★ T93: लेन-योजना का वर्ग — धीमे नेट पर "क्रम-वार (slow/crawling)"
             दर्ज रहे ताकि log खुद बताए कि ऐप ने uploads कैसे भेजी थीं */
          netMode: typeof entry.net.netMode === 'string' ? entry.net.netMode.slice(0, 10) : null,
          netLanes: num(entry.net.netLanes),
        }
      : null,
    strip: entry.strip && typeof entry.strip === 'object'
      ? {
          blocks: num(entry.strip.blocks), blocksScanned: num(entry.strip.blocksScanned),
          ms: num(entry.strip.ms), abstainReason: str(entry.strip.abstainReason, 200),
        }
      : null,
    errors: Array.isArray(entry.errors)
      ? entry.errors.filter(e => typeof e === 'string').slice(0, 10).map(e => e.slice(0, 200))
      : [],
    appVersion: typeof entry.appVersion === 'string' ? entry.appVersion : null,
  };
}

/** एक scan-entry जोड़ें (newest first, hard cap)। Storage कभी नहीं तोड़ता —
 *  false return = skip/quota/corrupt। Panel (अगर खुला है) तुरंत refresh
 *  हो जाता है — 'kauriram-scanlog-updated' window event से। */
export function pushScanLog(entry) {
  try {
    const norm = normalizeScanLogEntry(entry);
    if (!norm) return false;
    const list = readScanLogs();
    list.unshift(norm);
    if (list.length > SCAN_LOG_CAP) list.length = SCAN_LOG_CAP;
    localStorage.setItem(SCAN_LOG_KEY, JSON.stringify(list));
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new Event('kauriram-scanlog-updated'));
      }
    } catch { /* event भी best-effort */ }
    return true;
  } catch {
    return false; // quota / private-mode / corrupt — scan कभी नहीं रुकता
  }
}

/** पूरा log (newest first)। Corrupt/गायब → []। */
export function readScanLogs() {
  try {
    const raw = localStorage.getItem(SCAN_LOG_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeScanLogEntry)
      .filter(e => e && (e.agents.length || e.readers.length || e.stats || e.errors.length || e.cancelled));
  } catch {
    return [];
  }
}

/** Entries की गिनती (panel badge के लिए)। */
export function scanLogCount() {
  try { return readScanLogs().length; } catch { return 0; }
}

/** पूरा log हटाएँ (इसी key को)। कभी throw नहीं। */
export function clearScanLogs() {
  try { localStorage.removeItem(SCAN_LOG_KEY); } catch { /* ignore */ }
}

/** एक entry का पढ़ने-योग्य हिंदी text block (share/देखने के लिए)। */
export function formatScanLogEntry(e) {
  if (!e) return '';
  const L = [];
  L.push(`── ${FLOW_LABEL[e.flow] || e.flow} ─────────────`);
  L.push(`समय: ${fmtAt(e.at)}${e.date ? ` · तारीख़: ${e.date}` : ''}${e.sheetDate && e.sheetDate !== e.date ? ` · sheet पर छपी: ${e.sheetDate}` : ''}`);
  if (e.hours && e.hours.length) L.push(`घंटे (${e.hours.length}): ${e.hours.join(', ')}`);
  if (e.durationMs !== null && e.durationMs !== undefined) L.push(`अवधि: ${fmtDur(e.durationMs)}`);
  if (e.mode) L.push(`मोड: ${e.mode === 'assign' ? 'विभाजन (एक AI = एक भाग)' : 'race (सब AI हर भाग पर)'}${e.budgetMs ? ` · बजट ${fmtDur(e.budgetMs)}` : ''}`);
  if (e.net) {
    const nb = [];
    if (e.net.downlink !== null) nb.push(`~${e.net.downlink} Mbps`);
    if (e.net.effectiveType) nb.push(e.net.effectiveType);
    if (e.net.rtt !== null) nb.push(`rtt ${e.net.rtt}ms`);
    /* ★ T93: धीमे नेट पर लेन-योजना भी दिखे — "क्रम-वार 3 लेन" */
    if (e.net.netMode && e.net.netMode !== 'fast') {
      nb.push(e.net.netMode === 'crawling' ? `क्रम-वार (${e.net.netLanes || 2} लेन — बहुत धीमा नेट)` : `क्रम-वार (${e.net.netLanes || 3} लेन — धीमा नेट)`);
    }
    if (nb.length) L.push(`नेटवर्क: ${nb.join(' · ')}`);
  }
  if (e.cancelled) L.push('⏹ यह scan रद्द किया गया था (जो पढ़ा गया वह grid में सुरक्षित)');
  if (e.stats) {
    const s = e.stats;
    const parts = [];
    if (s.ok !== null) parts.push(`✅ मैच ${s.ok}`);
    if (s.vote !== null) parts.push(`🗳 vote ${s.vote}`);
    if (s.conflict !== null) parts.push(`⚠ conflict ${s.conflict}`);
    if (s.single !== null) parts.push(`~single ${s.single}`);
    if (s.warn !== null) parts.push(`⚠ range ${s.warn}`);
    if (s.temp !== null) parts.push(`🌡 ताप ${s.temp}`);
    if (s.fix !== null) parts.push(`🛠 fix ${s.fix}`);
    if (s.const !== null) parts.push(`⚡ const ${s.const}`);
    if (parts.length) L.push(`परिणाम: ${parts.join(' · ')}`);
    if (s.filled !== null && s.expected !== null) L.push(`भरी गईं: ${s.filled}/${s.expected} cells`);
    if (s.readersOk !== null && s.racers !== null) L.push(`readers: ${s.readersOk}/${s.racers} चल पाए`);
    if (s.totalMs !== null) L.push(`AI समय: ${fmtDur(s.totalMs)}`);
  }
  for (const r of e.readers || []) {
    if (r.okChunks > 0) {
      L.push(`✓ ${r.label} — ${r.totalChunks ? `${r.okChunks}/${r.totalChunks} भाग` : `${r.okChunks} भाग`}${r.avgMs ? ` · ~${Math.round(r.avgMs / 1000)}s` : ''}${r.crossChunks ? ` · +${r.crossChunks} जाँच` : ''}${r.fillPct ? ` · मिला ${r.fillPct}%` : ''}`);
    } else {
      L.push(`✗ ${r.label} — ${r.error || 'no grid'}`);
    }
  }
  for (const a of e.agents || []) {
    L.push(`${a.perfect === true ? '✓' : '~'} ${a.tag || a.role}${a.status ? ` (${a.status})` : ''}${a.ms ? ` · ${fmtDur(a.ms)}` : ''}${a.detail ? ` · ${a.detail}` : ''}`);
  }
  if (e.race) {
    const bits = [];
    if (e.race.totalMs !== null) bits.push(fmtDur(e.race.totalMs));
    if (e.race.votedWith !== null) bits.push(`${e.race.votedWith} राय मिलीं`);
    if (e.race.lastResortUsed) bits.push('last-resort चला');
    if (bits.length) L.push(`race: ${bits.join(' · ')}`);
  }
  if (e.strip) {
    L.push(`strip-scan: ${e.strip.blocksScanned ?? '?'}/${e.strip.blocks ?? '?'} ब्लॉक${e.strip.ms ? ` · ${fmtDur(e.strip.ms)}` : ''}${e.strip.abstainReason ? ` · ${e.strip.abstainReason}` : ''}`);
  }
  for (const err of e.errors || []) L.push(`⚠ ${err}`);
  if (e.appVersion) L.push(`ऐप: v${e.appVersion}`);
  return L.join('\n');
}

/** कई entries का पूरा export text (header सहित)। */
export function buildScanLogText(entries) {
  const list = Array.isArray(entries) && entries.length ? entries : readScanLogs();
  if (!list.length) return 'अभी कोई scan log नहीं है।';
  const head = [
    'Kauriram Daily Energy — Scan Log',
    `निकाला गया: ${fmtAt(new Date().toISOString())}`,
    `कुल entries: ${list.length} (नए से पुराने)`,
    '',
  ].join('\n');
  return head + list.map(formatScanLogEntry).join('\n\n') + '\n';
}

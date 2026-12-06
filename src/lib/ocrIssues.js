/* ============================================================
   ocrIssues.js — ★ T103 (13-Oct-2026, owner directive):
   "ocr में जो भी इशू आये वो ऑनलाइन भी दिखे और एप पर भी —
   इससे आपको डायग्नोस्टिक करने में इशू नहीं होगा"
   ------------------------------------------------------------
   तीनों OCR flows (दैनिक ऊर्जा readings · सप्लाई पोजीशन टिप्पणी ·
   Upload-to-ERP लॉगशीट) की हर गड़बड़ी दो जगह एक साथ दर्ज होती है:

     1. ऐप में  — 🩺 OCR इश्यू panel (OcrIssuesPanel.jsx) —
        localStorage ring buffer (key kauriram_ocr_issues, cap 80),
        level बैज (🔴 error / 🟡 warn), पूरा कारण, नेट snapshot।
     2. ऑनलाइन  — Supabase की system_config टेबल में हर फ़ोन की
        अपनी row: key = ocr_issues_<deviceId> → payload में device,
        ऐप version, station और issues की पूरी ring। यह टेबल पहले से
        ही ऐप के लिए खुली है (appsavy session vault वाली policy —
        anon को पूरा read/write) — इसलिए इसे चालू करने के लिए न कोई
        नई deploy, न SQL, न सेटिंग। फ़ोन से जाते-जाते issues अपने-
        आप सुपाबेस पहुँचते रहते हैं; AI-developer service key से
        पढ़कर बिना स्क्रीनशॉट के निदान कर सकता है
        (scripts/read_ocr_issues.mjs)।

   Level semantics:
     • 'error' — scan फटा (सारे workers fail / भाग नहीं पढ़ा /
                 prep-exception) — मालिक को उसी क्षण दिखता है।
     • 'warn'  — पढ़ाई बच गई पर कठिन रास्ते से (rescue / relay
                 rescue / Tier-2 / खाली घंटे) — निदान का सोना।

   Telemetry कभी scan नहीं तोड़ती — हर फंक्शन try/catch में,
   storage/quota/network गड़बड़ी पर चुपचाप false/null।
   ============================================================ */

import { supabase } from './supabase.js';
import { collectNetInfo } from './scanLog.js';

export const OCR_ISSUES_KEY = 'kauriram_ocr_issues';
export const OCR_ISSUES_META_KEY = 'kauriram_ocr_issues_meta';
export const OCR_ISSUES_DEVICE_KEY = 'kauriram_device_id';
export const OCR_ISSUES_CAP = 80;
export const OCR_ISSUES_VERSION = 1;
export const OCR_ISSUE_EVENT = 'kauriram-ocrissues-updated';
/** Supabase row — system_config.key का prefix (read_ocr_issues.mjs यही ढूँढता है)। */
export const OCR_ISSUES_ROW_PREFIX = 'ocr_issues_';

const FLOWS = ['erp', 'readings', 'remarks', 'other'];
const LEVELS = ['error', 'warn'];

/* ── tests: client inject करने का दरवाज़ा (supabase.js की तरह ही
   TEST_RUN_ISOLATION में client null होता है) ─────────────── */
let _clientOverride = null;
let _clientOverrideSet = false;
export function _setIssueClientForTests(client) {
  _clientOverride = client;
  _clientOverrideSet = true;
}
const _client = () => (_clientOverrideSet ? _clientOverride : supabase);

/* ── deviceId: हर फ़ोन की पक्की पहचान (सुपाबेस row इसी पर बनती है) ── */
export function getDeviceId() {
  try {
    let id = (typeof localStorage !== 'undefined' && localStorage.getItem(OCR_ISSUES_DEVICE_KEY)) || '';
    if (/^[a-z0-9]{4,10}$/.test(id)) return id;
    id = 'd' + Math.random().toString(36).slice(2, 7);
    if (typeof localStorage !== 'undefined') localStorage.setItem(OCR_ISSUES_DEVICE_KEY, id);
    return id;
  } catch {
    return 'dunknown';
  }
}

/* ── normalize: whitelist + size-caps — ring छोटा और shape-stable ── */
export function normalizeOcrIssue(issue) {
  if (!issue || typeof issue !== 'object') return null;
  const level = LEVELS.includes(issue.level) ? issue.level : 'error';
  const flow = FLOWS.includes(issue.flow) ? issue.flow : 'other';
  const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
  const str = (v, cap) => (typeof v === 'string' && v.trim() ? v.slice(0, cap) : null);

  const extra = {};
  if (issue.extra && typeof issue.extra === 'object') {
    let n = 0;
    for (const [k, v] of Object.entries(issue.extra)) {
      if (n >= 6) break;
      if (typeof v === 'string' || Number.isFinite(v) || typeof v === 'boolean') {
        extra[String(k).slice(0, 24)] = typeof v === 'string' ? v.slice(0, 160) : v;
        n++;
      }
    }
  }

  return {
    v: OCR_ISSUES_VERSION,
    id: typeof issue.id === 'string' ? issue.id : `iss-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    at: typeof issue.at === 'string' ? issue.at : new Date().toISOString(),
    level, flow,
    stage: str(issue.stage, 60),
    message: str(issue.message, 600),
    detail: str(issue.detail, 900),
    ms: num(issue.ms),
    net: issue.net && typeof issue.net === 'object'
      ? {
          downlink: num(issue.net.downlink),
          effectiveType: typeof issue.net.effectiveType === 'string' ? issue.net.effectiveType.slice(0, 12) : null,
          rtt: num(issue.net.rtt),
          netMode: typeof issue.net.netMode === 'string' ? issue.net.netMode.slice(0, 10) : null,
          netLanes: num(issue.net.netLanes),
        }
      : (level === 'error' || level === 'warn' ? collectNetInfo() : null),
    extra: Object.keys(extra).length ? extra : null,
    appVersion: typeof issue.appVersion === 'string' ? issue.appVersion : null,
  };
}

/* ── read / clear ─────────────────────────────────────────── */
export function readOcrIssues() {
  try {
    const raw = (typeof localStorage !== 'undefined' && localStorage.getItem(OCR_ISSUES_KEY)) || '';
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(normalizeOcrIssue).filter(Boolean);
  } catch {
    return [];
  }
}

export function clearOcrIssues() {
  try { if (typeof localStorage !== 'undefined') localStorage.removeItem(OCR_ISSUES_KEY); } catch { /* ignore */ }
  _fire();
}

/** panel badge के लिए गिनती। */
export function ocrIssueCounts() {
  const list = readOcrIssues();
  return {
    total: list.length,
    error: list.filter(e => e.level === 'error').length,
    warn: list.filter(e => e.level === 'warn').length,
  };
}

function _fire() {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new Event(OCR_ISSUE_EVENT));
    }
  } catch { /* best-effort */ }
}

/* ── मुख्य एंट्री-पॉइंट: इश्यू दर्ज करो (ऐप + ऑनलाइन क्यू) ── */
export function recordOcrIssue(issue) {
  try {
    /* storage ही नहीं (private-mode/old webview) — ईमानदार false। */
    if (typeof localStorage === 'undefined') return false;
    const norm = normalizeOcrIssue(issue);
    if (!norm) return false;
    const list = readOcrIssues();
    list.unshift(norm);
    if (list.length > OCR_ISSUES_CAP) list.length = OCR_ISSUES_CAP;
    localStorage.setItem(OCR_ISSUES_KEY, JSON.stringify(list));
    _fire();
    scheduleOcrIssueFlush();
    return true;
  } catch {
    return false; /* quota/private-mode — कभी नहीं टूटता */
  }
}

/* ── sync meta (panel में "ऑनलाइन भेजा / बाक़ी" दिखाने के लिए) ── */
export function readOcrIssueMeta() {
  try {
    const raw = (typeof localStorage !== 'undefined' && localStorage.getItem(OCR_ISSUES_META_KEY)) || '';
    const m = raw ? JSON.parse(raw) : null;
    return (m && typeof m === 'object')
      ? {
          lastSyncAt: typeof m.lastSyncAt === 'string' ? m.lastSyncAt : null,
          lastSyncCount: Number.isFinite(Number(m.lastSyncCount)) ? Number(m.lastSyncCount) : null,
          lastSyncOk: m.lastSyncOk === true,
          lastSyncError: typeof m.lastSyncError === 'string' ? m.lastSyncError.slice(0, 200) : null,
        }
      : { lastSyncAt: null, lastSyncCount: null, lastSyncOk: false, lastSyncError: null };
  } catch {
    return { lastSyncAt: null, lastSyncCount: null, lastSyncOk: false, lastSyncError: null };
  }
}

function _writeMeta(patch) {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(OCR_ISSUES_META_KEY, JSON.stringify({ ...readOcrIssueMeta(), ...patch }));
  } catch { /* ignore */ }
}

/** आख़िरी सफल sync के बाद आई नई entries = बाक़ी (pending)।
 * सख़्त `>` — sync के क्षण तक की entries पहुँच चुकी मानी जाती हैं;
 * शून्य-मिलीसेकंड की race वाली entry अगली record पर अपने-आप दोबारा
 * जाएगी (हर record एक fresh flush schedule करता है)। */
export function ocrIssuesPending() {
  const meta = readOcrIssueMeta();
  if (!meta.lastSyncOk || !meta.lastSyncAt) return readOcrIssues().length;
  const t = new Date(meta.lastSyncAt).getTime();
  if (!Number.isFinite(t)) return readOcrIssues().length;
  return readOcrIssues().filter(e => {
    const et = new Date(e.at).getTime();
    return !Number.isFinite(et) || et > t;
  }).length;
}

/* ── ऑनलाइन फ्लश: system_config row upsert (anon key से) ────
   Row shape (read side — scripts/read_ocr_issues.mjs):
     key     = "ocr_issues_<deviceId>"
     payload = { station, device, appVersion, updatedAt, issues:[…] }
   Supabase-js upsert + onConflict:key — appsavy session vault का
   ही पैटर्न (टेबल/policy पहले से LIVE, बिना किसी deploy के)। */
let _flushTimer = null;
let _flushInflight = false;

export function scheduleOcrIssueFlush(delayMs = 4000) {
  if (typeof setTimeout !== 'function') return;
  if (_flushTimer) clearTimeout(_flushTimer);
  _flushTimer = setTimeout(() => {
    _flushTimer = null;
    flushOcrIssues().catch(() => { /* silent */ });
  }, delayMs);
}

export async function flushOcrIssues() {
  const client = _client();
  const list = readOcrIssues();
  if (!client) return { ok: false, reason: 'no-client' };
  if (!list.length) {
    /* खाली ring भी एक बार साफ़-सफ़ेद रूप में पहुँच जाए — पुरानी issues
       ऑनलाइन row से ग़ायब होने का भी ईमानदार संकेत। (पर हर बार नहीं —
       सिर्फ़ जब पिछली बार गैर-खाली गई थी।) */
    const meta = readOcrIssueMeta();
    if (!meta.lastSyncAt) return { ok: false, reason: 'empty' };
  }
  if (_flushInflight) return { ok: false, reason: 'inflight' };
  _flushInflight = true;
  try {
    const deviceId = getDeviceId();
    const payload = {
      station: 'kaudiram-132kv',
      device: deviceId,
      appVersion: list[0]?.appVersion || null,
      updatedAt: new Date().toISOString(),
      issues: list,
    };
    const { error } = await client
      .from('system_config')
      .upsert({ key: OCR_ISSUES_ROW_PREFIX + deviceId, payload },
        { onConflict: 'key' });
    if (error) {
      _writeMeta({ lastSyncOk: false, lastSyncError: String(error?.message || error).slice(0, 200) });
      scheduleOcrIssueFlush(60000); /* नेट आते ही दोबारा कोशिश (लंबी रफ़्तार पर) */
      return { ok: false, reason: 'upsert', error: String(error?.message || error) };
    }
    _writeMeta({ lastSyncAt: new Date().toISOString(), lastSyncCount: list.length, lastSyncOk: true, lastSyncError: null });
    _fire(); /* panel का "ऑनलाइन ✓" ताज़ा हो */
    return { ok: true, count: list.length };
  } catch (e) {
    _writeMeta({ lastSyncOk: false, lastSyncError: String(e?.message || e).slice(0, 200) });
    scheduleOcrIssueFlush(60000);
    return { ok: false, reason: 'exception', error: String(e?.message || e) };
  } finally {
    _flushInflight = false;
  }
}

/* ── बैकग्राउंड wiring: ऑनलाइन लौटने / ऐप खुलने पर फ्लश ────── */
let _wired = false;
export function initOcrIssueSync() {
  if (_wired || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  _wired = true;
  try { window.addEventListener('online', () => scheduleOcrIssueFlush(1500)); } catch { /* ignore */ }
  try {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && ocrIssuesPending() > 0) scheduleOcrIssueFlush(1500);
    });
  } catch { /* ignore */ }
  /* हर 5 मिनट में एक बार — नेट चलते-फिरते भी issues पहुँचते रहें। */
  try { setInterval(() => { if (ocrIssuesPending() > 0) scheduleOcrIssueFlush(500); }, 300000); } catch { /* ignore */ }
}

/* ── हिंदी formatter (panel + share) ─────────────────────── */
const FLOW_LABEL = {
  erp: 'ERP लॉगशीट (Upload to ERP)',
  readings: 'दैनिक ऊर्जा (meter readings)',
  remarks: 'सप्लाई पोजीशन (टिप्पणी)',
  other: 'अन्य',
};

function fmtAt(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export function formatOcrIssue(e) {
  if (!e) return '';
  const L = [];
  L.push(`${e.level === 'error' ? '🔴' : '🟡'} ${FLOW_LABEL[e.flow] || e.flow}${e.stage ? ` · ${e.stage}` : ''}`);
  L.push(`समय: ${fmtAt(e.at)}${e.ms != null ? ` · अवधि ${Math.round(e.ms / 1000)}s` : ''}`);
  if (e.message) L.push(`कारण: ${e.message}`);
  if (e.detail) L.push(e.detail);
  if (e.net) {
    const nb = [];
    if (e.net.downlink != null) nb.push(`~${e.net.downlink} Mbps`);
    if (e.net.effectiveType) nb.push(e.net.effectiveType);
    if (e.net.rtt != null) nb.push(`rtt ${e.net.rtt}ms`);
    if (e.net.netMode && e.net.netMode !== 'fast') nb.push(`${e.net.netMode === 'crawling' ? 'बहुत धीमा' : 'धीमा'} नेट (${e.net.netLanes || 2} लेन)`);
    if (nb.length) L.push(`नेटवर्क: ${nb.join(' · ')}`);
  }
  if (e.extra) {
    const bits = Object.entries(e.extra).map(([k, v]) => `${k}: ${v}`);
    if (bits.length) L.push(bits.join(' · '));
  }
  if (e.appVersion) L.push(`ऐप: v${e.appVersion}`);
  return L.join('\n');
}

/** पूरा export text (header सहित) — panel का "📤 पूरा रिपोर्ट"। */
export function buildOcrIssuesText(list) {
  const use = Array.isArray(list) && list.length ? list : readOcrIssues();
  if (!use.length) return 'अभी कोई OCR इश्यू दर्ज नहीं हुआ।';
  const meta = readOcrIssueMeta();
  const head = [
    'Kauriram Daily Energy — OCR इश्यू रिपोर्ट',
    `निकाला गया: ${fmtAt(new Date().toISOString())} · डिवाइस: ${getDeviceId()}`,
    `कुल ${use.length} entries (नए से पुराने) · 🔴 ${use.filter(e => e.level === 'error').length} error · 🟡 ${use.filter(e => e.level === 'warn').length} warn`,
    meta.lastSyncOk ? `ऑनलाइन आख़िरी बार भेजा: ${fmtAt(meta.lastSyncAt)} (${meta.lastSyncCount} entries)` : 'ऑनलाइन अभी तक नहीं भेजा जा सका',
    '',
  ].join('\n');
  return head + use.map(formatOcrIssue).join('\n\n') + '\n';
}

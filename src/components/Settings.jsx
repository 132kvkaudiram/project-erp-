import {runCloudSteps} from '../lib/cloudSyncStatus.js';
import React, { useEffect, useState, useRef } from 'react';
// APPSAVY MOVE (05-Sep-2026 owner directive): the AppSavy login/
// session card now lives in the SUPPLY POSITION tab, right above
// the 🚀 push card ("appsavy वाला सारा काम Supply Position tab में
// होना चाहिए था") — Settings keeps only a pointer note so nobody
// hunts for it here again.
// SHARED (05-Sep-2026): agent-scorecard viewer extracted from this
// file — now ALWAYS visible (explicit empty state) and ALSO rendered
// in the Supply Position tab next to the push card. Reads the
// 'ocrLastAgentReport' entry BOTH OCR cameras persist (flow badge
// shows which camera's scan this is).
import UserManual from './UserManual.jsx';
import ThemeSettings from './ThemeSettings.jsx';
import OcrMonitor from './OcrMonitor.jsx';
import CloudConflictsPanel from './CloudConflictsPanel.jsx';
import { saveBackupFile } from '../lib/backupFile.js';
import {
  getFeeders,
  saveFeeders,
  resetFeeders,
  getStation,
  saveStation,
  exportBackup,
  importBackup,
  clearAllDays,
  allDates,
} from '../lib/db.js';
import { autoPushPending, pushStationSettings, pullAll } from '../lib/sync.js';
// audit-3 H3/M6: full-fidelity cloud sync + clear-all for every store.
import { pushAllSupply, pullSupplyDays, clearAllSupplyDays } from '../lib/supplyDb.js';
import { pushAllTripping, pullTrippingRecords, clearAllTrippingRecords } from '../lib/tripping.js';
import { clearAllRemarkEvents } from '../lib/remarksEventsStore.js';
import { DEFAULT_STATION } from '../config/feeders.js';
import { getGeminiKeys, saveGeminiKeys, getMimoKey, saveMimoKey, getOcrProvider, setOcrProvider, verifyGeminiKey, verifyMimoKey } from '../lib/ocr.js';
import {OCR_SCAN_PROVIDERS} from '../lib/ocrProviderSelection.js';
import {OCR_LABELS} from '../lib/ocrProviderPolicy.js';
import OcrProviderRoute from './OcrProviderRoute.jsx';
import { probeNativeHttpBridge } from '../lib/httpBridge.js';
/* ★ T102: सुपाबेस रिले (owner idea) — photo एक बार सुपाबेस पर,
   जैमिनी वहाँ से 4 keys में race। */
import { getRelayMode, setRelayMode as persistRelayMode, relayAvailable, RELAY_MODES } from '../lib/relayOcr.js';

import SCHEMA_SQL from '../../supabase/schema.sql?raw';

function copySchemaSql() {
  try {
    navigator.clipboard.writeText(SCHEMA_SQL);
    alert('Schema SQL copied to clipboard. Paste it into the Supabase SQL Editor and click Run.');
  } catch {
    // Fallback for older browsers
    const ta = document.createElement('textarea');
    ta.value = SCHEMA_SQL;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    alert('Schema SQL copied to clipboard.');
  }
}

/* ── LastAgentReportCard moved to ./LastAgentReportCard.jsx
   (shared, 05-Sep-2026) — rendered here AND in SupplyPosition;
   always visible with an empty state, flow badge per camera. ── */

export default function Settings({ feeders, station, onChanged, showCloudConflicts, onCloudResult }) {
  const [localStation, setLocalStation] = useState(station || DEFAULT_STATION);
  const [localFeeders, setLocalFeeders] = useState(feeders || []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const fileRef = useRef(null);

  /* ★ T100: App Update (ऑटो-अपडेट) — Settings से manual जाँच।
     असली check AutoUpdater (App root) में होता है — वही एकमात्र
     जगह manifest fetch/modal संभालती है। यहाँ सिर्फ़ event-bridge:
     'kauriram:update-check' भेजो → AutoUpdater जाँचकर परिणाम
     'kauriram:update-status' में वापस भेजता है। */
  const [updBusy, setUpdBusy] = useState(false);
  const [updStatus, setUpdStatus] = useState(null); // {hasUpdate, currentVersion, latestVersion, error}
  useEffect(() => {
    const onStatus = (e) => {
      setUpdBusy(false);
      setUpdStatus(e?.detail || {});
    };
    window.addEventListener('kauriram:update-status', onStatus);
    return () => window.removeEventListener('kauriram:update-status', onStatus);
  }, []);
  const checkAppUpdate = () => {
    const native = typeof window !== 'undefined' && !!window.Capacitor?.isNativePlatform?.();
    if (!native) {
      setUpdStatus({ error: 'अपडेट जाँच सिर्फ़ Android app में चलती है (यह web preview है)' });
      return;
    }
    setUpdBusy(true);
    /* failsafe: किसी वजह से status event न लौटे (12s) तो बटन अटका न रहे */
    let answered = false;
    const once = () => { answered = true; };
    window.addEventListener('kauriram:update-status', once, { once: true });
    setTimeout(() => {
      window.removeEventListener('kauriram:update-status', once);
      if (!answered) {
        setUpdBusy(false);
        setUpdStatus({ error: 'जवाब नहीं मिला — कुछ देर बाद दोबारा जाँचें' });
      }
    }, 12000);
    window.dispatchEvent(new CustomEvent('kauriram:update-check'));
  };
  const [geminiKey, setGeminiKeyState] = useState(() => getGeminiKeys().join('\n'));
  /* ★ T92 multi-key verify का नतीजा — line-wise ✓/✗ */
  const [geminiVerify, setGeminiVerify] = useState(null);
  const [mimoKey, setMimoKeyState] = useState(() => getMimoKey());
  const [ocrProvider, setOcrProviderState] = useState(() => getOcrProvider());
  const [showKey, setShowKey] = useState(false);
  // ★ TIER35 — Native HTTP Bridge test state (Settings card).
  const [bridgeTest, setBridgeTest] = useState(null); // { running: bool, report: {ok,kind,message,ms} }
  /* ★ T102: सुपाबेस रिले mode + उपलब्धता-जाँच का नतीजा */
  const [relayMode, setRelayMode] = useState(() => getRelayMode());
  const [relayProbe, setRelayProbe] = useState(null); // null | 'up' | 'down'

  useEffect(() => setLocalStation(station || DEFAULT_STATION), [station]);
  useEffect(() => setLocalFeeders(feeders || []), [feeders]);

  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(() => setMsg(null), 5000);
    return () => clearTimeout(t);
  }, [msg]);

  const flash = (kind, m) => setMsg({ kind, msg: m });

  const runBridgeTest = async () => {
    setBridgeTest({ running: true, report: null });
    const report = await probeNativeHttpBridge();
    setBridgeTest({ running: false, report });
    flash(report.ok ? 'success' : 'error', report.message);
  };

  const saveStationLocal = async () => {
    setBusy(true);
    try {
      await saveStation(localStation);
      flash('success', 'Station details saved.');
      onChanged?.();
    } catch (e) {
      flash('error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveFeedersLocal = async () => {
    setBusy(true);
    try {
      await saveFeeders(localFeeders);
      flash('success', `Saved ${localFeeders.length} feeders.`);
      onChanged?.();
    } catch (e) {
      flash('error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const resetFeedersLocal = async () => {
    if (!confirm('Reset feeder master to defaults? Custom feeders will be lost.')) return;
    setBusy(true);
    try {
      const def = await resetFeeders();
      setLocalFeeders(def);
      flash('success', 'Feeders reset to defaults.');
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handleExport = async () => {
    setBusy(true);
    try {
      const data = await exportBackup();
      const saved = await saveBackupFile(data);
      const supplyCount = Object.keys(data.supplyDays || {}).length;
      const tripCount = Object.keys(data.trippingRecords || {}).length;
      flash(
        'success',
        `${saved.verified ? `Backup saved: ${saved.path}` : 'Backup download started'} — ${Object.keys(data.days || {}).length} day(s), ` +
          `${supplyCount} supply record(s), ${tripCount} tripping month(s).`
      );
    } catch (e) {
      flash('error', e.message);
    } finally {
      setBusy(false);
    }
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      const count = await importBackup(json);
      flash(
        'success',
        // audit-3 H3: count now includes supply + tripping records restored
        // from v2 backups (v1 backups restore days only — still supported).
        `Restored ${count} record(s) (days + supply + tripping).`
      );
      onChanged?.();
    } catch (err) {
      flash('error', err.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleClearAll = async () => {
    // audit-3 H3: "Clear all" must wipe ALL stores, not just days —
    // otherwise supply/tripping data survives and later mixes with a
    // fresh import or cloud pull.
    if (!confirm('PERMANENT: Delete ALL locally stored records — daily energy, Supply Position AND Tripping/Capacitor data? Feeders / station will remain.')) return;
    if (!confirm('Are you absolutely sure? This cannot be undone.')) return;
    setBusy(true);
    try {
      await clearAllDays();
      await clearAllSupplyDays().catch((e) => console.warn('[clear] supply:', e));
      await clearAllTrippingRecords().catch((e) => console.warn('[clear] tripping:', e));
      // TIER33: confirmed टिप्पणी events (push source) — wipe too, else a
      // stale event list would push to AppSavy after a data reset.
      await clearAllRemarkEvents().catch((e) => console.warn('[clear] remarks-events:', e));
      flash('success', 'All local records cleared (days + supply + tripping + remarks events).');
      onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    setBusy(true);
    try {
      // audit-3 M6: push EVERY store, not just days — otherwise a manual
      // "Push all" leaves supply/tripping mirrored from older auto-syncs.
      const result = await runCloudSteps([
        ['Push Daily Energy', autoPushPending], ['Push station settings', pushStationSettings], ['Push Supply Position', pushAllSupply], ['Push Tripping', pushAllTripping],
      ], onCloudResult);
      flash(result.ok ? 'success' : 'error', result.message);
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    if (!confirm('Pull from cloud? Newer local records will be kept.')) return;
    setBusy(true);
    try {
      // audit-3 M6: pull EVERY store. Tripping FIRST, then supply —
      // see sync.js autoSync for the ordering rationale.
      const result = await runCloudSteps([
        ['Pull Daily Energy', pullAll], ['Pull Tripping', pullTrippingRecords], ['Pull Supply Position', pullSupplyDays],
      ], onCloudResult);
      flash(result.ok ? 'success' : 'error', result.message);
      if (result.results.some(item => item.ok)) onChanged?.();
    } finally {
      setBusy(false);
    }
  };

  const updateFeeder = (idx, patch) => {
    setLocalFeeders((prev) =>
      prev.map((f, i) => (i === idx ? { ...f, ...patch } : f))
    );
  };

  const updateLine = (fIdx, lIdx, patch) => {
    setLocalFeeders((prev) =>
      prev.map((f, i) => {
        if (i !== fIdx) return f;
        return {
          ...f,
          lines: f.lines.map((l, j) => (j === lIdx ? { ...l, ...patch } : l)),
        };
      })
    );
  };

  return (
    <div className="space-y-4 no-print">
      <ThemeSettings/>
      <details data-settings-manual className="card p-4"><summary className="cursor-pointer font-bold text-teal-900">📖 यूज़र मैनुअल</summary><UserManual/></details>
      <details data-settings-ocr-monitor className="card p-4"><summary className="cursor-pointer font-bold text-teal-900">🔎 OCR स्थिति · समस्याएँ और scan log</summary><OcrMonitor/></details>

      {/* ── AppSavy moved to Supply Position (owner directive,
          05-Sep-2026): login + OTP + push सब एक ही tab में —
          यहाँ सिर्फ़ pointer, ताकि ढूँढने वाला इधर-उधर न भटके। ── */}
      <div className="card p-3 border-emerald-200 bg-emerald-50/60 flex items-center gap-3">
        <span className="text-xl">🚀</span>
        <p className="text-xs text-emerald-900 leading-relaxed flex-1">
          <b>AppSavy Login (OTP / Reg_Token / push-session) अब Supply
          Position tab में है</b> — 🚀 AppSavy Push वाले card के ठीक ऊपर।
          वहीं OTP भेजें, Business API Test, दोबारा login — सब होता है।
        </p>
      </div>

      {/* ── OCR Provider Selection ── */}
      <div className="card p-4 border-2 border-violet-100">
        <div className="flex items-start gap-3 mb-3">
          <span className="text-2xl">⚙️</span>
          <div>
            <h3 className="font-bold text-violet-900">OCR Provider चुनें</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Gemini, OpenRouter, Groq या TokenHarbor से पढ़ें। चुने provider की सीमा या उपलब्धता की समस्या पर उपलब्ध दूसरा provider बचे बॉक्स पढ़ेगा।
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <select
            aria-label="OCR provider setting"
            value={ocrProvider}
            onChange={e=>{setOcrProvider(e.target.value);setOcrProviderState(e.target.value)}}
            className="input flex-1 min-w-[200px] font-semibold"
          >
            {OCR_SCAN_PROVIDERS.map(p=><option key={p} value={p}>{OCR_LABELS[p]}</option>)}
          </select>
        </div>
        <p className="text-xs text-slate-500 mt-2">
          Provider की अपनी quota और reset सीमा लागू होगी। फोन पर handwritten Offline OCR पर्याप्त सही नहीं मिला, इसलिए नया offline scan हटाया गया है। टेबल की लाइनें और printed Previous/Present headings की स्थानीय पहचान चलती रहेगी।
        </p>
        <OcrProviderRoute selected={ocrProvider}/>
      </div>

      <details className="card p-3"><summary className="cursor-pointer font-semibold">AI की उन्नत सेटिंग्स और कनेक्शन जाँच</summary>
      <div className="card p-4" data-effective-gemini-policy>
        <h3 className="font-bold">Gemini OCR: gemini-3.8-flash</h3>
        <p className="text-xs mt-2">स्टेशन के अधिकृत मॉडल पर एक समय में एक request चलती है। Overload पर सीमित retry और बाकी चुने हुए providers का fallback इस्तेमाल होगा। Provider और keys ऊपर बदल सकते हैं।</p>
      </div>

      {/* ════════════════════════════════════════════════════════
          ★ T102 — सुपाबेस रिले (owner idea: photo सुपाबेस पर,
          जैमिनी वहाँ से OCR)
          फ़ोन की पतली pipe पर वही photo बार-बार Google के दूर
          servers पर चढ़ती थी (4-key race में 4×)। Relay में photo
          एक बार सुपाबेस (India-edge — नज़दीक, भरोसेमंद) पर जाती
          है और वहाँ बैठा छोटा function चारों keys × 3.8-flash की
          race ख़ुद चलाता है — जवाब वापस फ़ोन पर। Function deploy
          हो या न हो — ऐप हर हाल में चलती रहती है (404 =
          चुपचाप पुराना direct path)।
          ════════════════════════════════════════════════════════ */}
      <div className="card p-4 border-2 border-teal-200 bg-teal-50/40">
        <div className="flex items-start gap-3 mb-2">
          <span className="text-2xl">🛰️</span>
          <div>
            <h3 className="font-bold text-teal-900">सुपाबेस रिले — photo सुपाबेस से पढ़ाई (T102)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              फ़ोन से सिर्फ़ <b>1 upload</b> (नज़दीकी सुपाबेस server पर) → वहाँ से चारों जैमिनी keys
              × 3.8-Flash एक साथ race करती हैं → पढ़ाई वापस। धीमे नेट पर सबसे बड़ा फ़र्क़।
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {RELAY_MODES.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => { persistRelayMode(m); setRelayMode(m); }}
              className={
                relayMode === m
                  ? 'btn-primary bg-teal-600 hover:bg-teal-700 text-xs font-bold'
                  : 'btn-ghost text-xs font-bold'
              }
            >
              {m === 'auto' ? 'ऑटो (rescue)' : m === 'first' ? 'पहले रिले' : 'बंद'}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 items-center mt-2">
          <button
            type="button"
            onClick={async () => {
              setRelayProbe(null);
              setRelayProbe(await relayAvailable({ force: true, timeoutMs: 8000 }) ? 'up' : 'down');
            }}
            className="btn-ghost text-xs font-bold border-teal-300 text-teal-800 hover:bg-teal-100"
          >🔎 रिले जाँचें</button>
          {relayProbe === 'up' && <span className="text-xs font-bold text-teal-700">✓ रिले deploy है — काम कर रहा है</span>}
          {relayProbe === 'down' && <span className="text-xs font-bold text-amber-700">✗ deploy नहीं मिला — नीचे के 2 मिनट के step से लगाएँ</span>}
        </div>
        <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
          <b>ऑटो</b>: पहले direct 4-key race; पूरा fail होने पर photo सुपाबेस से बचाव (default) |
          <b> पहले रिले</b>: हर OCR सबसे पहले सुपाबेस से — फ़ोन की pipe पर सिर्फ़ 1× upload (बहुत धीमे नेट के लिए); relay न हो तो direct वैसे ही चलेगा |
          <b> बंद</b>: पुराना direct-only व्यवहार।
          Deploy करने के 2 मिनट के step के लिए README (T102) देखें — तब तक यह सारी सुविधा चुपचाप बेकार नहीं पड़ती, direct path चलता रहता है।
        </p>
      </div>

      {/* ════════════════════════════════════════════════════════
          ★ TIER35 — NATIVE HTTP BRIDGE TEST
          The broken-APK root cause (07-Sep-2026 device report):
          APK बिना @capacitor-community/http plugin के बन गया था —
          हर AI/AppSavy request हमेशा के लिए pending रह जाता था
          (OCR 3-4 मिनट घूमता रहा, login "Failed to fetch")। यह
          card एक tap में बता देता है कि bridge जिंदा है या नहीं।
          ════════════════════════════════════════════════════════ */}
      <div className="card p-4 border-2 border-amber-200 bg-amber-50/40">
        <div className="flex items-start gap-3 mb-2">
          <span className="text-2xl">🔌</span>
          <div>
            <h3 className="font-bold text-amber-900">Native HTTP Bridge — जाँच</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              AI race और AppSavy push APK के अंदर के native HTTP plugin से चलते हैं (CORS-free)।
              अगर यह टूटा हो तो <b>हर AI agent fail</b> होता है और OCR <b>मिनटों तक</b> घूमता रहता है
              — बिलकुल वैसे ही जैसा पुराने टूटे APK में हुआ था।
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={runBridgeTest}
          disabled={!!bridgeTest?.running}
          className="btn-ghost text-sm font-bold border-amber-300 text-amber-800 hover:bg-amber-100 disabled:opacity-50"
          title="Plugin मौजूद है? request पहुँचता है? — एक tap में जाँच"
        >{bridgeTest?.running ? '⏳ जाँच चल रही है…' : '🧪 Bridge Test चलाएँ'}</button>
        {bridgeTest?.report && (
          <div className={`mt-2 rounded-lg px-3 py-2 text-xs font-semibold leading-relaxed ${
            bridgeTest.report.ok
              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
              : 'bg-rose-100 text-rose-800 border border-rose-300'
          }`}>
            {bridgeTest.report.ok ? '✓' : '✕'} {bridgeTest.report.message}
            {bridgeTest.report.ms ? <span className="ml-1 font-normal opacity-70">({bridgeTest.report.ms}ms)</span> : null}
          </div>
        )}
        <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
          अगर test fail हो: यह APK टूटे build से बना है — <b>Backup &amp; Restore से JSON export करें</b>,
          पुराना app uninstall करें, नया APK install करें, JSON import करें (README में पूरा तरीका)।
          Fail होने पर app अब खुद web-fetch पर चल जाता है (सबसे पहले 10s में) — पहले जैसा 3-4 मिनट का hang नहीं।
        </p>
      </div>

      {/* ── Last AI Scan Report (agent scorecard) ── */}


      {/* ── MiMo (OpenCode Zen) OCR Key ── */}
      <div className="card p-4 border-2 border-violet-100">
        <div className="flex items-start gap-3 mb-3">
          <span className="text-2xl">🆓</span>
          <div>
            <h3 className="font-bold text-violet-900">MiMo (OpenCode Zen) — OCR Key</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Free-tier OpenCode Zen API key। MiMo provider के लिए ज़रूरी।
              <a
                href="https://opencode.ai/zen/v1"
                target="_blank"
                rel="noreferrer"
                className="ml-1 text-violet-600 underline"
              >
                OpenCode Zen →
              </a>
            </p>
          </div>
        </div>
        <div className="flex gap-2 items-center">
          <input
            type={showKey ? 'text' : 'password'}
            value={mimoKey}
            onChange={e => setMimoKeyState(e.target.value)}
            placeholder="sk-..."
            className="input flex-1 font-mono text-sm"
          />
          <button
            onClick={() => setShowKey(s => !s)}
            className="btn-ghost px-3"
            title={showKey ? 'Hide' : 'Show'}
          >
            {showKey ? '🙈' : '👁'}
          </button>
          <button
            onClick={async () => {
              saveMimoKey(mimoKey);
              flash('success', '✅ MiMo key सेव हो गई।');
            }}
            className="btn-primary bg-violet-600 hover:bg-violet-700"
          >
            Save
          </button>
        </div>
        <div className="flex gap-2 mt-2">
          <button
            onClick={async () => {
              setBusy(true);
              const r = await verifyMimoKey(mimoKey);
              flash(r.ok ? 'success' : 'error', r.message);
              setBusy(false);
            }}
            disabled={busy}
            className="btn-ghost text-xs"
          >
            🔍 Verify Key
          </button>
        </div>
        {mimoKey && (
          <p className="text-xs text-emerald-600 mt-2">
            ✓ MiMo key set — provider = "MiMo" चुनें और OCR Photo दबाएँ।
          </p>
        )}
      </div>

      {/* ── Gemini OCR API Keys (★ T92 multi-key) ── */}
      <div className="card p-4 border-2 border-violet-100">
        <div className="flex items-start gap-3 mb-3">
          <span className="text-2xl">🤖</span>
          <div>
            <h3 className="font-bold text-violet-900">Gemini AI — OCR Keys (एक साथ कई)</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              एक लाइन में एक key — जितनी keys, उतना तेज़ और बर्बादी कम (हर AI अपनी key पर बँटता है)। पहली key = प्राथमिक।
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noreferrer"
                className="ml-1 text-violet-600 underline"
              >
                Free key लें →
              </a>
            </p>
          </div>
        </div>
        <div className="flex gap-2 items-stretch">
          <textarea
            type={showKey ? 'text' : 'password'}
            rows={4}
            value={geminiKey}
            onChange={e => setGeminiKeyState(e.target.value)}
            placeholder={'AIza... (पहली key — प्राथमिक)\nAIza... (दूसरी key)\nAQ... (प्रीमियम key)'}
            className="input flex-1 font-mono text-sm resize-y"
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
          />
          <div className="flex flex-col gap-2">
            <button
              onClick={() => setShowKey(s => !s)}
              className="btn-ghost px-3"
              title={showKey ? 'Hide' : 'Show'}
            >
              {showKey ? '🙈' : '👁'}
            </button>
          </div>
        </div>
        <div className="flex gap-2 mt-2 flex-wrap">
          <button
            onClick={() => {
              const saved = saveGeminiKeys(geminiKey);
              setGeminiVerify(null);
              flash('success', saved.length > 1
                ? `✅ ${saved.length} Gemini keys सेव — हर AI अपनी key पर बँटेगा (race में तेज़ी, 429 कम)।`
                : saved.length === 1
                  ? '✅ Gemini API Key सेव हो गई।'
                  : '✅ सारी user keys हट गईं — अब bundled प्रीमियम key चलेगी।');
            }}
            className="btn-primary bg-violet-600 hover:bg-violet-700"
          >
            Save Keys
          </button>
          <button
            onClick={async () => {
              const keys = saveGeminiKeys(geminiKey);
              if (!keys.length) { flash('error', 'पहले key डालें।'); return; }
              setBusy(true);
              setGeminiVerify('…');
              const results = [];
              for (let i = 0; i < keys.length; i++) {
                /* eslint-disable no-await-in-loop */
                const r = await verifyGeminiKey(keys[i]);
                results.push({ i: i + 1, key: keys[i], ...r });
                setGeminiVerify([...results]);
              }
              setBusy(false);
              const okN = results.filter(r => r.ok).length;
              flash(okN === keys.length ? 'success' : 'error',
                `🔍 ${okN}/${keys.length} keys valid${okN < keys.length ? ' — ग़लत लाइनें हटा दें' : ' ✓'}`);
            }}
            className="btn-ghost"
            disabled={busy}
          >
            🔍 Verify सब
          </button>
        </div>
        {geminiVerify && Array.isArray(geminiVerify) && (
          <div className="mt-2 text-xs font-mono bg-violet-50 rounded-lg p-2 border border-violet-100">
            {geminiVerify.map(r => (
              <div key={r.i} className={r.ok ? 'text-emerald-700' : 'text-red-600'}>
                key {r.i} ({String(r.key).slice(0, 8)}…): {r.message}
              </div>
            ))}
          </div>
        )}
        {(() => {
          const n = getGeminiKeys().length;
          if (!n) return (
            <p className="text-xs text-slate-500 mt-2">
              ✓ Bundled प्रीमियम key चल रही है — अपनी keys जोड़ने से ज़्यादा RPM और backup मिलेगा।
            </p>
          );
          return (
            <p className="text-xs text-emerald-600 mt-2">
              ✓ {n} key{n > 1 ? 's' : ''} सेट{n > 1 ? ` — ${n} AI एक साथ अलग-अलग keys पर बँटकर चलेंगे (T92 spread)` : ' — Daily Entry में 📷 OCR Photo button available है।'}
            </p>
          );
        })()}
      </div>

      </details>
      {/* Reference log sheet */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div>
            <h3 className="font-bold text-teal-900">Original Log Sheet Reference</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              The physical 132 KV Kauriram daily energy log this app digitises. Tap to enlarge.
            </p>
          </div>
          <a
            href="./logsheet-reference-v2.jpg"
            target="_blank"
            rel="noreferrer"
            className="btn-ghost"
          >
            🔍 Open full size
          </a>
        </div>
        <a href="./logsheet-reference-v2.jpg" target="_blank" rel="noreferrer" className="block">
          <img
            src="./logsheet-reference-v2.jpg"
            alt="132 KV Kauriram Daily Energy Log Sheet"
            className="w-full rounded-xl border border-teal-100 shadow-sm hover:shadow-premium transition-shadow cursor-zoom-in"
            loading="lazy"
          />
        </a>
      </div>

      {/* ★ T100: App Update — manual check + ऑटो-अपडेट की जानकारी */}
      <div className="card p-4">
        <h3 className="font-bold text-teal-900 mb-1">🔄 App Update (ऑटो-अपडेट)</h3>
        <p className="text-xs text-slate-500 leading-relaxed mb-3">
          App खुद-ब-खुद जाँचती रहती है (खोलते समय + वापस आने पर) — नया version मिलते ही
          popup आता है: <b>Update Now</b> दबाएँ, APK खुद download होकर Android installer
          खोल देगा। नीचे के बटन से कभी भी खुद जाँच सकते हैं।
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button className="btn-primary text-sm" onClick={checkAppUpdate} disabled={updBusy}>
            {updBusy ? '⏳ जाँच रहे हैं…' : '🔄 अभी जाँचें'}
          </button>
          {updStatus && !updBusy && (
            <span className={`text-xs leading-relaxed ${
              updStatus.hasUpdate ? 'text-teal-800 font-semibold'
              : updStatus.error ? 'text-rose-700' : 'text-emerald-700'}`}>
              {updStatus.hasUpdate
                ? `नया version मिला — v${updStatus.latestVersion || '?'}। अभी भी popup न दिखे तो app बंद करके दोबारा खोलें`
                : updStatus.error
                  ? `जाँच नहीं हो सकी: ${updStatus.error} — थोड़ी देर बाद दोबारा`
                  : `✅ आप latest version (v${updStatus.currentVersion || '?'}) पर हैं`}
            </span>
          )}
        </div>
        <p className="text-[10px] text-slate-400 mt-2 leading-relaxed">
          Install करते समय Android "Install unknown apps" माँगे तो Allow करें — APK आपके
          ही Supabase server से आता है (no Play Store)। दिक्कत हो तो update-popup के
          नीचे "Install नहीं हो रहा?" वाली मदद खोलें।
        </p>
      </div>

      {/* Station */}
      <div className="card p-4">
        <h3 className="font-bold text-teal-900 mb-3">Substation Identity</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="label block mb-1">Name (Hindi)</label>
            <input
              value={localStation.name || ''}
              onChange={(e) => setLocalStation({ ...localStation, name: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="label block mb-1">Name (English)</label>
            <input
              value={localStation.nameEn || ''}
              onChange={(e) => setLocalStation({ ...localStation, nameEn: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="label block mb-1">Place</label>
            <input
              value={localStation.place || ''}
              onChange={(e) => setLocalStation({ ...localStation, place: e.target.value })}
              className="input"
            />
          </div>
          <div>
            <label className="label block mb-1">Division</label>
            <input
              value={localStation.division || ''}
              onChange={(e) => setLocalStation({ ...localStation, division: e.target.value })}
              className="input"
            />
          </div>
        </div>
        <div className="mt-3">
          <button onClick={saveStationLocal} disabled={busy} className="btn-primary">
            Save Station
          </button>
        </div>
      </div>

      {/* Feeder master */}
      <div className="card p-4">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <h3 className="font-bold text-teal-900">Feeder Master ({localFeeders.length})</h3>
          <div className="flex gap-2">
            <button onClick={saveFeedersLocal} disabled={busy} className="btn-primary">
              Save Feeders
            </button>
            <button onClick={resetFeedersLocal} disabled={busy} className="btn-ghost">
              Reset to defaults
            </button>
          </div>
        </div>
        <p className="text-xs text-slate-500 mb-3">
          Edit feeder names, multiplying factors (MF) and bus buckets. Bucket options: <code>BUS132_IN</code>, <code>BUS132_OUT</code>, <code>BUS33_IN</code>, <code>BUS33_OUT</code>, or leave empty for reference meters.
        </p>
        <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1">
          {localFeeders.map((f, fIdx) => (
            <div key={f.id} className="border border-slate-200 rounded-xl p-3 bg-slate-50/50">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
                <input
                  value={f.name}
                  onChange={(e) => updateFeeder(fIdx, { name: e.target.value })}
                  placeholder="Hindi name"
                  className="input text-sm"
                />
                <input
                  value={f.nameEn}
                  onChange={(e) => updateFeeder(fIdx, { nameEn: e.target.value })}
                  placeholder="English name"
                  className="input text-sm"
                />
              </div>
              <div className="text-[11px] text-slate-500 mb-2">
                Section: <strong>{f.section}</strong>
              </div>
              <div className="space-y-1">
                {f.lines.map((l, lIdx) => (
                  <div key={lIdx} className="grid grid-cols-12 gap-1 items-center">
                    <span className="col-span-2 text-[11px] uppercase text-slate-500 font-bold">
                      {l.dir}
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={l.mf}
                      onChange={(e) => updateLine(fIdx, lIdx, { mf: Number(e.target.value) })}
                      className="input col-span-2 text-xs px-1 py-1"
                      placeholder="MF"
                    />
                    <select
                      value={l.bucket || ''}
                      onChange={(e) =>
                        updateLine(fIdx, lIdx, { bucket: e.target.value || null })
                      }
                      className="input col-span-8 text-xs px-1 py-1"
                    >
                      <option value="">(reference)</option>
                      <option value="BUS132_IN">BUS132_IN</option>
                      <option value="BUS132_OUT">BUS132_OUT</option>
                      <option value="BUS33_IN">BUS33_IN</option>
                      <option value="BUS33_OUT">BUS33_OUT</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      <CloudConflictsPanel onChanged={onChanged} reveal={showCloudConflicts}/>
      {/* Backup / restore */}
      <div className="card p-4">
        <h3 className="font-bold text-teal-900 mb-3">Backup & Restore</h3>
        <p className="text-xs text-slate-500 mb-3">
          Backup includes <strong>Daily Energy</strong>, <strong>Supply Position</strong> and{' '}
          <strong>Tripping / Capacitor-hours</strong> और remarks events (format v3).
          Android पर फ़ाइल Documents → KauriramBackups में मिलेगी। पुराने backup भी import होते हैं।
          यह रिकॉर्ड बैकअप है; ERP drafts, login और चल रही AppSavy queue शामिल नहीं हैं।
        </p>
        <div className="flex flex-wrap gap-2">
          <button onClick={handleExport} disabled={busy} className="btn-primary">
            ⬇ Export JSON
          </button>
          <label className="btn-ghost cursor-pointer">
            ⬆ Import JSON
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              onChange={handleImport}
              className="hidden"
            />
          </label>
          <button onClick={handleClearAll} disabled={busy} className="btn-danger">
            🗑 Clear ALL local data
          </button>
        </div>
      </div>

      {/* Cloud sync */}
      <div className="card p-4">
        <h3 className="font-bold text-teal-900 mb-1">Cloud Auto-Sync (Supabase)</h3>
        <p className="text-xs text-slate-500 mb-3">
          Auto-sync runs automatically: on app start, after every save, and whenever the device
          comes back online. Cloud is a mirror — local IndexedDB is always the source of truth.
        </p>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-3 text-xs text-amber-900">
          <div className="font-bold mb-1">⚠ First-time setup required</div>
          <ol className="list-decimal list-inside space-y-1">
            <li>
              Open the{' '}
              <a
                href={(() => {
                  const m = (import.meta.env?.VITE_SUPABASE_URL || '').match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
                  return m ? `https://supabase.com/dashboard/project/${m[1]}/sql/new` : 'https://supabase.com/dashboard/projects';
                })()}
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold"
              >
                Supabase SQL Editor
              </a>{' '}
              for your project.
            </li>
            <li>
              Paste the contents of <code className="bg-amber-100 px-1 rounded">supabase/schema.sql</code>{' '}
              (or click "Copy schema SQL" below to copy it).
            </li>
            <li>Click <strong>Run</strong>. Tables + RLS policies are created automatically.</li>
            <li>Refresh this page — the cloud pill will turn green.</li>
          </ol>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          <button onClick={copySchemaSql} className="btn-ghost">
            📋 Copy schema SQL
          </button>
          <button onClick={handlePush} disabled={busy} className="btn-primary">
            ☁ Push all to cloud
          </button>
          <button onClick={handlePull} disabled={busy} className="btn-ghost">
            ☁ Pull from cloud
          </button>
        </div>

        <details className="text-xs">
          <summary className="cursor-pointer text-teal-700 font-semibold">
            View schema SQL
          </summary>
          <pre className="mt-2 bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto text-[10px]">
{SCHEMA_SQL}
          </pre>
        </details>
      </div>

      {msg && (
        <div
          className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-xl shadow-premium text-sm font-semibold ${
            msg.kind === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
          }`}
        >
          {msg.msg}
        </div>
      )}
    </div>
  );
}

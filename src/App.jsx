import {initOcrIssueSync} from './lib/ocrIssues.js';
import React, { useEffect, useState, useCallback, useRef } from 'react';
import Header from './components/Header.jsx';
import Footer from './components/Footer.jsx';
import DailyEntry from './components/DailyEntry.jsx';
import MonthlyReport from './components/MonthlyReport.jsx';
import TrippingReport from './components/TrippingReport.jsx';
import SupplyPosition from './components/SupplyPosition.jsx';
import ErpUpload from './components/ErpUpload.jsx';
import DeveloperProfile from './components/DeveloperProfile.jsx';
import Settings from './components/Settings.jsx';
import PrintDaily from './components/PrintDaily.jsx';
import PrintMonthly from './components/PrintMonthly.jsx';
import PrintPortal from './components/PrintPortal.jsx';
import { getFeeders, getStation, runConfigMigrations } from './lib/db.js';
import { cloudStatus, autoSync } from './lib/sync.js';
import { createCloudSyncMonitor } from './lib/cloudSyncStatus.js';
import { syncSessionFromVault } from './lib/appsavySessionVault.js';
import AutoUpdater from './components/AutoUpdater.jsx';
import AppSavyBulkPushCard from './components/AppSavyBulkPushCard.jsx';
import { prepareCompletedSupplyMonth } from './lib/supplyMonthReport.js';

export default function App() {
  useEffect(()=>{initOcrIssueSync()},[]);
  const [tab, setTab]           = useState('daily');
  const [feeders, setFeeders]   = useState([]);
  const [station, setStation]   = useState(null);
  const [cloud, setCloud]       = useState({ level: 'checking', failures: [] });
  const cloudMonitor = useRef(null);
  const [showCloudConflicts, setShowCloudConflicts] = useState(0);
  const [reloadKey, setReloadKey]   = useState(0);
  const [monthlyKey, setMonthlyKey] = useState(0);

  const refreshMeta = useCallback(async () => {
    const [f, s] = await Promise.all([getFeeders(), getStation()]);
    setFeeders(f);
    setStation(s);
  }, []);

  // Trigger for TrippingReport refresh — bumped every time Supply Position
  // saves (manual or auto) and when cloud pulls bring in supply/tripping
  // data. TrippingReport's soft-retry useEffect picks this up if it's
  // currently mounted; otherwise the tab-switch remount already reads
  // fresh data. Declared BEFORE the startup effect that uses it.
  const [trippingRefreshSignal, setTrippingRefreshSignal] = useState(0);

  // Prepare the last closed month on launch, new local/cloud records and
  // foreground/month rollover. No OS background service or API quota needed.
  useEffect(() => {
    let busy = false;
    const prepare = async () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      try { await prepareCompletedSupplyMonth(); } catch (e) { console.warn('[monthly report]', e?.message); }
      finally { busy = false; }
    };
    prepare();
    const timer = setInterval(prepare, 60000);
    document.addEventListener('visibilitychange', prepare);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', prepare); };
  }, [trippingRefreshSignal]);

  useEffect(() => {
    let cancelled = false;

    // DATA MIGRATION (31-Aug-2026) — runs BEFORE anything reads feeder
    // config / day records or talks to the cloud:
    //   • removes the discontinued 33 KV बाँसगाँव फीडर I (struck out on the
    //     physical register) from the saved config + every stored day
    //   • replaces the stale Barhua MF=1 (legacy default) with the correct
    //     480, so printouts stop showing MF 1 and units compute correctly
    // Tracked in the meta store — executes exactly once per migration id.
    const migrationReady=(async () => {
      const migration = await runConfigMigrations();
      if (migration?.ran?.length) {
        console.log('[app] data migrations applied:', migration.ran, migration.results);
      }
      if (cancelled) return;
      await refreshMeta();
    })();

    // APPSAVY-TIER2-3 (05-Sep-2026): warm the session vault cache on app-open
    // so the first 🚀 push doesn't wait for a Supabase fetch. Also pulls the
    // shared (mobileNo, fakeImei_UUID, Reg_Token) from the cloud — if another
    // device completed an OTP login, this device adopts it silently.
    syncSessionFromVault().catch((e) => {
      console.warn('[app] AppSavy vault fetch failed (non-blocking):', e?.message || e);
    });

    const monitor = createCloudSyncMonitor({
      check: cloudStatus,
      sync: async (onStep) => {
        await migrationReady;
        return cancelled ? { ok: true, count: 0 } : autoSync(onStep);
      },
      onState: setCloud,
      onSync: (result) => {
        setTrippingRefreshSignal((n) => n + 1);
        if (result.count) setReloadKey((k) => k + 1);
      },
    });
    cloudMonitor.current = monitor;
    monitor.start();
    const refreshVisible = () => {
      if (document.visibilityState !== 'hidden') monitor.start();
    };
    const supplyTimer = setInterval(refreshVisible, 60000);
    document.addEventListener('visibilitychange', refreshVisible);
    window.addEventListener('online', refreshVisible);
    window.addEventListener('offline', refreshVisible);
    return () => {
      cancelled = true;
      monitor.dispose();
      cloudMonitor.current = null;
      window.removeEventListener('online', refreshVisible);
      window.removeEventListener('offline', refreshVisible);
      clearInterval(supplyTimer);
      document.removeEventListener('visibilitychange', refreshVisible);
    };
  }, [refreshMeta]);

  const triggerReload  = useCallback(() => setReloadKey((k) => k + 1), []);
  const triggerMonthly = useCallback(() => setMonthlyKey((k) => k + 1), []);
  const triggerTripping = useCallback(() => setTrippingRefreshSignal((n) => n + 1), []);
  const runCloudSync = useCallback(() => cloudMonitor.current?.start(), []);
  const reportDailySync = useCallback((result) => {
    cloudMonitor.current?.report('Save Daily Energy', result);
  }, []);
  const openCloudConflicts = useCallback(() => {
    setTab('settings');
    setShowCloudConflicts((n) => n + 1);
  }, []);

  /* 20-Sep-2026 (owner request): sections listed in the ☰ hamburger
     DROPDOWN (Header.jsx) — Daily Energy → Supply Position → Upload to
     ERP (3rd) → Max/Min & Tripping → Monthly Energy → Settings →
     Developer details LAST. Tapping an item hides the menu until ☰
     is touched again. */
  const tabs = [
    { id: 'daily',    label: 'Daily Energy',         labelHi: 'दैनिक ऊर्जा प्रविष्टि', icon: DailyIcon    },
    { id: 'supply',   label: 'Supply Position',     labelHi: 'दैनिक सप्लाई स्थिति',  icon: SupplyIcon   },
    { id: 'erp',      label: 'Upload to ERP',        labelHi: 'ERP अपलोड',           icon: ErpIcon       },
    { id: 'tripping', label: 'Max/Min & Tripping',  labelHi: 'ट्रिपिंग / लोड',      icon: TrippingIcon },
    { id: 'monthly',  label: 'Monthly Energy',      labelHi: 'मासिक ऊर्जा',          icon: MonthlyIcon  },
    { id: 'settings', label: 'Settings',            labelHi: 'सेटिंग्स',             icon: SettingsIcon },
    { id: 'developer', label: 'Developer Details',  labelHi: 'डेवलपर विवरण',         icon: DevIcon      },
  ];

  return (
    <div className="app-shell min-h-screen flex flex-col">
      <Header
        tabs={tabs}
        active={tab}
        onChange={setTab}
        station={station}
        cloud={cloud}
        onCloudSync={runCloudSync}
        onCloudConflicts={openCloudConflicts}
      />

      <main className="flex-1 w-full max-w-7xl mx-auto px-3 sm:px-6 py-5">
        {tab === 'daily' && (
          <DailyEntry
            feeders={feeders}
            station={station}
            refreshSignal={reloadKey}
            onSaved={triggerMonthly}
            onCloudResult={reportDailySync}
            onCloudStep={(operation, result) => cloudMonitor.current?.report(operation, result)}
          />
        )}
        {tab === 'supply' && (
          <SupplyPosition station={station} onSaved={triggerTripping} />
        )}
        {tab === 'monthly' && (
          <MonthlyReport key={monthlyKey} feeders={feeders} station={station} />
        )}
        {tab === 'tripping' && (
          <TrippingReport station={station} refreshSignal={trippingRefreshSignal} />
        )}
        {tab === 'erp' && (
          <ErpUpload />
        )}
        {tab === 'settings' && (
          <Settings
            feeders={feeders}
            station={station}
            showCloudConflicts={showCloudConflicts}
            onCloudResult={(operation, result) => cloudMonitor.current?.report(operation, result)}
            onChanged={() => { refreshMeta(); triggerReload(); runCloudSync(); }}
          />
        )}
        {tab === 'developer' && (
          <DeveloperProfile />
        )}
      </main>

      <Footer />

      {/* In-App APK Auto-Updater (self-hosted, no Play Store) — checks
          version.json on startup + on app resume, renders its own modal. */}
      <AutoUpdater />

      {/* ★ T107 AppSavy बैच card — module-level singleton queue का
          floating progress card; हर screen पर दिखता है, बैच tab
          बदलने पर भी background में चलती रहती है। */}
      <AppSavyBulkPushCard />

      <PrintPortal>
        <PrintDaily feeders={feeders} station={station} />
        <PrintMonthly feeders={feeders} station={station} />
      </PrintPortal>
    </div>
  );
}

/* ── Tab Icons ─────────────────────────────────────────── */

const DailyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="3" y="4" width="18" height="18" rx="2" /><path d="M16 2v4M8 2v4M3 10h18" />
  </svg>
);

const SupplyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M13 2L3 14h7l-1 8 10-12h-7l1-8z" />
  </svg>
);

const MonthlyIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M3 3v18h18" /><path d="M7 14l4-4 4 4 5-5" />
  </svg>
);

const TrippingIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

const ErpIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><polyline points="14 2 14 8 20 8" /><line x1="16" y1="13" x2="8" y2="13" /><line x1="16" y1="17" x2="8" y2="17" />
  </svg>
);

const DevIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="12" cy="7" r="4" />
  </svg>
);

const SettingsIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

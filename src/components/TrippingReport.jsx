import {print} from '../lib/print.js';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { stationCalendar } from '../lib/supplyMonthSummary.js';
import { prepareSupplyMonthReport, getSupplyMonthExport } from '../lib/supplyMonthReport.js';
import { exportSupplyMonthCsv } from '../lib/supplyMonthCsv.js';
import TimeInput from './TimeInput.jsx';
import { exportTrippingPdf, exportTrippingJpg, generateMonthlySummaryText } from '../lib/pdf.js';

import {
  monthKeyFromDDMMYYYY,
  firstOfNextMonth,
  emptyTrippingRecord,
  getTrippingRecord,
  saveTrippingRecord,
  pushTrippingRecord,
  pullTrippingRecords,
  TRIPPING_FEEDERS,
} from '../lib/tripping.js';
import { hhmToMins, minsToHHMM, minsToDurationHHMM } from '../lib/supplyDb.js';
import { todayDDMMYYYY, monthLabel, monthDateKeys, monthYearOf, prettyDate } from '../lib/dateUtils.js';
import {
  shouldShowReminder,
  getDueMonthKey,
  isMonthReportSent,
  markMonthReportSent,
} from '../lib/monthlyReminder.js';

/* ─────────────────────────────────────────────────────────────
   TRIPPING / MAX LOAD — Monthly Dashboard & Print
   ───────────────────────────────────────────────────────────── */

export default function TrippingReport({ station, refreshSignal = 0 }) {
  // BUGFIX (26-Aug-2026): Default to the FIRST DAY of the CURRENT MONTH
  // instead of a hardcoded '01-09-2026'. The old default meant that when
  // the user opened Tripping Report after entering supply data for, say,
  // August, they would see September (an empty month) by default and
  // conclude that the auto-sync from Supply Position had failed.
  // Today's date → split DD-MM-YYYY → build '01-MM-YYYY'.
  const [calendar, setCalendar] = useState(() => stationCalendar());
  const [selectedDate, setSelectedDate] = useState(() => `01-${stationCalendar().completed}`);
  const loadSequence = useRef(0);
  const dirty = useRef(false);
  const [record, setRecord]             = useState(null);
  const [toast, setToast]               = useState(null);
  const [saving, setSaving]             = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  // NEW (27-Aug-2026): JPG export state — separate from PDF state so the
  // user can fire JPG while a PDF export is still running.
  const [exportingJpg, setExportingJpg] = useState(false);
  // 1st-of-Month reminder state — banner visibility + "sending" flag.
  const [reminderVisible, setReminderVisible] = useState(() => shouldShowReminder());
  const [sendingMonthly, setSendingMonthly]   = useState(false);

  const monthKey = monthKeyFromDDMMYYYY(selectedDate);

  // BUGFIX (27-Aug-2026, audit-2 MEDIUM #3): loadRecord is an async
  // function. Rapid ◀/▶ month clicks can let an older loadRecord resolve
  // LAST and overwrite the correct month's record. The pattern mirrors
  // DailyEntry.jsx:62-71's cancelled-flag fix.
  const loadRecord = useCallback(async (date, signal) => {
    const key = monthKeyFromDDMMYYYY(date);
    if (!key) return;
    if (dirty.current) return;
    const sequence = ++loadSequence.current;
    const existing = await prepareSupplyMonthReport(key);
    if (signal?.aborted || sequence !== loadSequence.current || dirty.current) return;
    if (existing) {
      setRecord(existing);
    } else {
      const [, m, y] = date.split('-');
      const fresh = emptyTrippingRecord(key);
      fresh.date = `01/${m}/${y}`;
      setRecord(fresh);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    dirty.current = false;
    setRecord(null);
    loadRecord(selectedDate, controller.signal).catch(e => setToast({ kind: 'error', msg: e.message }));
    return () => { controller.abort(); };
  }, [selectedDate, loadRecord]);

  // BUGFIX (26-Aug-2026): Soft retry to handle the race condition where
  // the user saved Supply Position data and immediately switched to
  // this tab — the supply save + aggregateMonthTripping chain is async
  // and may not have completed by the time loadRecord ran above. By
  // re-reading 400ms later, we pick up the freshly-aggregated tripping
  // counts and capacitor hours.
  useEffect(() => {
    const controller = new AbortController();
    const t = setTimeout(() => { loadRecord(selectedDate, controller.signal).catch(() => {}); }, 400);
    return () => { clearTimeout(t); controller.abort(); };
  }, [selectedDate, loadRecord]);

  // BUGFIX (26-Aug-2026): Listen for supply-save signals from App.
  // When SupplyPosition calls onSaved() (after saveSupplyDay + aggregation
  // completes), App increments refreshSignal. We immediately reload to pick
  // up the freshly-aggregated tripping counts. This only fires while this
  // component is mounted — if the user is on Supply Position, this component
  // is unmounted and the next mount will read fresh data anyway.
  useEffect(() => {
    if (refreshSignal === 0) return; // skip initial mount
    loadRecord(selectedDate).catch(() => {});
  }, [refreshSignal, loadRecord, selectedDate]);

  useEffect(() => {
    const refresh = () => { loadRecord(selectedDate).catch(() => {}); };
    window.addEventListener('kauriram-erp-history-changed', refresh);
    return () => window.removeEventListener('kauriram-erp-history-changed', refresh);
  }, [loadRecord, selectedDate]);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'hidden') return;
      const next = stationCalendar();
      if (next.current !== calendar.current) {
        setCalendar(next);
        if (!dirty.current) setSelectedDate(`01-${next.completed}`);
      } else loadRecord(selectedDate).catch(() => {});
    };
    document.addEventListener('visibilitychange', check);
    const timer = setInterval(check, 60000);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', check); };
  }, [calendar.current, selectedDate, loadRecord]);

  // Manual refresh — let the user force a re-read from IndexedDB.
  const handleRefresh = useCallback(() => {
    dirty.current = false;
    loadRecord(selectedDate).catch(e => setToast({ kind: 'error', msg: e.message }));
    setToast({ kind: 'success', msg: '🔄 Refreshed from local storage' });
  }, [loadRecord, selectedDate]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const goNextMonth = () => {
    const next = firstOfNextMonth(selectedDate);
    if (next) setSelectedDate(next);
  };
  const goPrevMonth = () => {
    const [, m, y] = selectedDate.split('-').map(Number);
    let pm = m - 1; let py = y;
    if (pm < 1) { pm = 12; py--; }
    const pad = (n) => String(n).padStart(2, '0');
    setSelectedDate(`01-${pad(pm)}-${py}`);
  };

  const updateTripping = (feederId, field, value) =>
    setRecord((prev) => {
      // NEW (26-Aug-2026): When user manually edits a tripping cell,
      // set the manual-override flag for that cell. The next time
      // aggregateMonthTripping runs (on supply save), it will SKIP
      // this cell so the manual value persists.
      const prevManual = prev.trippingManual || {};
      const prevFeederManual = prevManual[feederId] || {};
      const newFeederManual = {
        ...prevFeederManual,
        [field]: true,
      };
      return {
        ...prev,
        tripping: {
          ...prev.tripping,
          [feederId]: { ...prev.tripping[feederId], [field]: value },
        },
        trippingManual: {
          ...prevManual,
          [feederId]: newFeederManual,
        },
      };
    });

  const updateMaxLoad = (feederId, field, value) =>
    setRecord((prev) => ({
      ...prev,
      maxLoad: { ...prev.maxLoad, [feederId]: { ...prev.maxLoad[feederId], [field]: value, manual: true } },
    }));

  const updateVoltage = (vKey, field, value) =>
    setRecord((prev) => ({
      ...prev,
      voltage: { ...prev.voltage, [vKey]: { ...prev.voltage[vKey], [field]: value, manual: true } },
    }));

  // NEW (26-Aug-2026): Daily Capacitor Bank Run Hours — per-day editor.
  // Sets the manual-override flag so the next aggregation from Supply
  // Position does NOT overwrite this cell.
  const updateDailyCapHours = (date, value) =>
    setRecord((prev) => ({
      ...prev,
      dailyCapHours: {
        ...(prev.dailyCapHours || {}),
        [date]: value,
      },
      dailyCapHoursManual: {
        ...(prev.dailyCapHoursManual || {}),
        [date]: true,
      },
    }));

  // Reset one day's manual override — next aggregation will re-populate
  // it from Supply Position.
  const resetDailyCapHours = (date) =>
    setRecord((prev) => {
      dirty.current = true;
      const newDaily = { ...(prev.dailyCapHours || {}) };
      const newManual = { ...(prev.dailyCapHoursManual || {}) };
      delete newDaily[date];
      delete newManual[date];
      return {
        ...prev,
        dailyCapHours: newDaily,
        dailyCapHoursManual: newManual,
      };
    });

  // Reset one tripping cell's manual override.
  const resetTrippingManual = (feederId, field) =>
    setRecord((prev) => {
      dirty.current = true;
      const newManual = { ...(prev.trippingManual || {}) };
      if (newManual[feederId]) {
        newManual[feederId] = { ...newManual[feederId], [field]: false };
      }
      return { ...prev, trippingManual: newManual };
    });

  // Edit the monthly capacitor run hours total. Marks it as manual
  // so the next aggregation does NOT recompute it from daily values.
  // BUGFIX (27-Aug-2026, audit-2 LOW #7): previously setting the value
  // marked `capacitorRunHoursManual = true` permanently. If the user
  // cleared the input (empty string) the flag stayed true, so the next
  // aggregation skipped recomputing and the field stayed blank forever.
  // Now: an empty value clears the flag too, so the next supply save
  // repopulates the monthly total from daily entries.
  const updateCapacitorRunHours = (value) =>
    setRecord((prev) => ({
      ...prev,
      capacitorRunHours: value,
      capacitorRunHoursManual: !!(value && String(value).trim()),
    }));

  // Reset the monthly capacitor run hours manual override — next
  // aggregation will recompute from daily values.
  const resetCapacitorRunHoursManual = () =>
    setRecord((prev) => (dirty.current = true, {
      ...prev,
      capacitorRunHoursManual: false,
    }));

  const trippingTotal = (feederId) => {
    if (!record?.tripping?.[feederId]) return 0;
    const t = record.tripping[feederId];
    return (Number(t.oc) || 0) + (Number(t.ef) || 0) + (Number(t.ocef) || 0)
         + (Number(t.ufr) || 0); // ★ T80: UFR trips भी TOTAL में
  };

  // Normalize a free-typed capacitor-hours value to canonical "HH:MM".
  // BUGFIX (27-Aug-2026, audit-3 M4): the daily editor accepted ANY text;
  // hhmToMins() summed colon-less values as 0, so "8" quietly vanished
  // from totals. Returns:
  //   ''      → ''        (blank stays blank)
  //   '8'     → '08:00'   (digits ≤ 2 = hours)
  //   '8:5'   → '08:05'
  //   '2400'  → '24:00'   (3-4 digits = HHMM)
  //   junk    → null      (invalid — caller keeps raw text & flags it)
  const normalizeCapHours = (raw) => {
    const s = String(raw ?? '').trim();
    if (!s) return '';
    if (/^\d{1,3}:\d{1,2}$/.test(s)) {
      const [h, m] = s.split(':').map(Number);
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
    if (/^\d{1,2}$/.test(s)) return `${s.padStart(2, '0')}:00`;
    if (/^\d{3,4}$/.test(s)) {
      const m = s.slice(-2);
      const h = s.slice(0, -2).padStart(2, '0');
      return `${h}:${m}`;
    }
    return null; // invalid
  };

  // Is a raw daily-cap value valid (blank, HH:MM, or normalizable digits)?
  const isValidCapHoursInput = (raw) => {
    const s = String(raw ?? '').trim();
    if (!s) return true; // blank is fine
    return normalizeCapHours(s) !== null;
  };

  const handleSave = async () => {
    if (!record) return;
    setSaving(true);
    try {
      // BUGFIX (27-Aug-2026, audit-3 M4): normalize every daily cap-hours
      // value (and the monthly total) to canonical HH:MM BEFORE saving so
      // hhmToMins() never sees a colon-less value in storage. Invalid text
      // is preserved as-is rather than blocking the save — the UI flags it
      // with a red border and the total safely treats it as 0.
      const dailyCap = { ...(record.dailyCapHours || {}) };
      let fixed = 0;
      for (const [d, v] of Object.entries(dailyCap)) {
        const n = normalizeCapHours(v);
        if (n !== null && n !== v) { dailyCap[d] = n; fixed++; }
      }
      let monthly = record.capacitorRunHours;
      {
        const n = normalizeCapHours(monthly);
        // Monthly totals may exceed 24h ("250:30") — normalizeCapHours only
        // accepts ≤ 3-digit hours, so pass through values it can't parse
        // when they at least look like H+:MM.
        if (n !== null) monthly = n;
      }
      const recordToSave = {
        ...record,
        dailyCapHours: dailyCap,
        capacitorRunHours: monthly,
      };
      // BUGFIX (01-Sep-2026): saveTrippingRecord stamps a NEW savedAt on a
      // COPY of recordToSave — the object we held on to kept the OLD one.
      // Pushing the old object sent a stale updated_at to the cloud (and,
      // with the new savedAt-aligned pushes, a BACKWARDS timestamp). Push
      // the returned payload instead so local + cloud timestamps match.
      const saved = await saveTrippingRecord(recordToSave);
      dirty.current = false;
      setRecord(saved);
      const cloud = await pushTrippingRecord(saved);
      setToast({
        kind: 'success',
        msg:
          (fixed > 0 ? `✅ ${fixed} cap-hour value(s) normalized to HH:MM. ` : '') +
          (cloud.ok
            ? `Saved + synced to cloud for ${monthKey}`
            : `Saved locally for ${monthKey}`),
      });
    } catch (e) {
      setToast({ kind: 'error', msg: e.message });
    } finally {
      setSaving(false);
    }
  };

  /* Print: add body class so CSS can show content inside #root */
  const handlePrint = () => print({mode:'tripping',jobName:'Monthly Tripping and Max Load Report'});

  /* Export PDF / Share to WhatsApp */
  const handleExportPdf = async () => {
    if (!record) return;
    setExportingPdf(true);
    try {
      await exportTrippingPdf({
        record,
        feeders: TRIPPING_FEEDERS,
        station,
        monthLabelStr,
      });
    } catch (e) {
      setToast({ kind: 'error', msg: '❌ PDF export failed: ' + e.message });
    } finally {
      setExportingPdf(false);
    }
  };

  /* NEW (27-Aug-2026): Export JPG / Share — single image, same look as PDF.
     Monthly tripping report uses one A4 page with one capacitor total.
     The JPG stacks all pages vertically into one tall image — still a
     single JPG file, as required by the user. */
  const handleExportJpg = async () => {
    if (!record) return;
    setExportingJpg(true);
    try {
      const result = await exportTrippingJpg({
        record,
        feeders: TRIPPING_FEEDERS,
        station,
        monthLabelStr,
      });
      setToast({
        kind: 'success',
        msg:
          result.method === 'share'
            ? '✅ JPG generated — choose Save to Files / Drive / WhatsApp.'
            : `✅ JPG downloaded: Tripping-MaxLoad-Report-${record.key || 'report'}.jpg`,
      });
    } catch (e) {
      setToast({ kind: 'error', msg: '❌ JPG export failed: ' + e.message });
    } finally {
      setExportingJpg(false);
    }
  };

  /* ── 1st-of-Month: Send consolidated monthly report ──
     Generates a WhatsApp-ready text summary containing tripping
     details, max load, max/min voltage, and capacitor run hours.
     Also generates the PDF in the background for attachment.
     BUGFIX (27-Aug-2026, audit-2 CRITICAL #1): the previous
     version marked the CURRENTLY-SELECTED month as sent instead
     of the DUE (previous) month. The banner says "Send the
     previous month's report", so the Send button must:
       (a) load the DUE month's tripping record from storage
       (b) generate the WhatsApp text from THAT month's data
       (c) mark the DUE month as sent (not the selected month)
     The user can still use the standalone Send button to send
     ANY month on demand — in that case we use the selected
     month's data, but mark the DUE month as sent (so the
     banner hides). */
  const handleSendMonthlyReport = async () => {
    if (!record) return;
    setSendingMonthly(true);
    try {
      const dueKey = getDueMonthKey();

      // If there's a due month AND the user is currently viewing
      // a DIFFERENT month, switch selectedDate to the due month
      // first — that re-runs loadRecord and we get the right data.
      // We then await the next render + load.
      let effectiveRecord = record;
      let effectiveMonthKey = monthKey;
      let effectiveLabel = monthLabelStr;

      if (dueKey && dueKey !== monthKey) {
        // Find the due month's record from storage.
        const dueRec = await prepareSupplyMonthReport(dueKey);
        if (dueRec) {
          effectiveRecord = dueRec;
          effectiveMonthKey = dueKey;
          const [dm, dy] = dueKey.split('-');
          effectiveLabel = monthLabel(Number(dm), Number(dy));
        } else {
          // No tripping record for the due month — alert the user.
          setToast({
            kind: 'error',
            msg: `No tripping data for ${dueKey}. Open that month in the date picker first, save it, then tap Send again.`,
          });
          return;
        }
      }

      const text = generateMonthlySummaryText({
        record: effectiveRecord,
        feeders: TRIPPING_FEEDERS,
        station,
        monthLabelStr: effectiveLabel,
      });

      // Generate PDF in the background — user can attach it from WhatsApp.
      // BUGFIX (27-Aug-2026, audit-2 MEDIUM #5): the previous version
      // called exportTrippingPdf which itself opens a Share sheet on
      // Android. This competes with the WhatsApp deep link below.
      // Now we just open WhatsApp — the standalone "Export PDF / Share"
      // button in the toolbar can be used for the PDF separately.
      // (Fire-and-forget is OK; if it fails, the toast already told
      // the user to use the dedicated PDF button.)

      if(window.Capacitor?.isNativePlatform?.()){
        const {Share}=await import('@capacitor/share');
        await Share.share({text,dialogTitle:`Monthly Summary — ${effectiveLabel}`});
      }else{
        const opened=window.open(`https://wa.me/?text=${encodeURIComponent(text)}`,'_blank');
        if(!opened)throw Error('WhatsApp window blocked है। PDF/JPG export से share करें।');
      }

      // Mark the DUE month as acknowledged so the banner hides.
      // If there's no due month (i.e., it's day 6+), mark the
      // currently-selected month instead.
      const keyToMark = dueKey || effectiveMonthKey;
      markMonthReportSent(keyToMark);
      setReminderVisible(shouldShowReminder());
      setToast({
        kind: 'success',
        msg: `✅ Monthly report for ${effectiveLabel} ready — WhatsApp opened with text summary. Tip: use "📄 PDF" to generate the PDF separately for attachment.`,
      });
    } catch (e) {
      setToast({ kind: 'error', msg: '❌ Failed: ' + e.message });
    } finally {
      setSendingMonthly(false);
    }
  };

  /* Dismiss the reminder banner — user said "I'll send it later". */
  const handleDismissReminder = () => {
    // Mark the due month as sent so the banner hides for this month.
    const dueKey = getDueMonthKey();
    if (dueKey) markMonthReportSent(dueKey);
    setReminderVisible(false);
    setToast({
      kind: 'success',
      msg: 'Reminder dismissed — you can re-open it from the toolbar.',
    });
  };

  if (!record) return (
    <div className="card p-8 text-center text-slate-500">{toast?.kind==='error'?<><p role="alert">{toast.msg}</p><button className="btn-primary mt-3" onClick={handleRefresh}>फिर खोलें</button></>:'Loading…'}</div>
  );

  const inputCls = 'w-full px-2 py-1 text-sm border border-slate-300 bg-white text-slate-900 rounded text-center focus:ring-2 focus:ring-teal-500 focus:border-transparent';
  const [mmStr, yyyyStr] = monthKey.split('-');
  const monthLabelStr = monthLabel(Number(mmStr), Number(yyyyStr));

  /* ── Voltage helper rows ── */
  const voltageRows = [
    { key: 'kv132_max', label: '132 KV — MAX Voltage' },
    { key: 'kv132_min', label: '132 KV — MIN Voltage' },
    { key: 'kv33_max',  label: '33 KV — MAX Voltage'  },
    { key: 'kv33_min',  label: '33 KV — MIN Voltage'  },
  ];

  return (
    <div className="space-y-4" onChangeCapture={e => { if (!e.target.hasAttribute('data-month-selector')) dirty.current = true; }}>
      <div className="card p-4 border border-teal-300 bg-teal-50 no-print" data-testid="supply-month-ready">
        <div className="font-bold text-teal-900">📅 मासिक रिकॉर्ड — {monthKey}</div>
        <p className="text-sm mt-1">{record.supplyCoverage?.complete && record.erpCoverage?.complete ? 'पूरा महीना सहेजा गया है — रिपोर्ट निर्यात के लिए तैयार।' : record.supplyCoverage?.closed ? 'महीना समाप्त — उपलब्ध रिकॉर्ड की रिपोर्ट तैयार है; छूटे दिन/घंटे जाँचें।' : 'चालू महीने का अब तक का रिकॉर्ड।'}</p>
        <p className="text-sm mt-1">सप्लाई पोजीशन: {record.supplyCoverage?.savedDays ?? 0} / {record.supplyCoverage?.totalDays ?? 0} दिन सेव। ट्रिपिंग और कैपेसिटर घंटे अपने आप जुड़े हैं।</p>
        {record.supplyCoverage?.totalsSource==='saved-monthly-report'&&<p className="text-xs text-amber-900 mt-1">कुछ दैनिक रिकॉर्ड इस फोन पर नहीं हैं; पहले से सेव मासिक कुल सुरक्षित रखे गए हैं। पूरी दैनिक सूची sync होने पर फिर मिलान होगा।</p>}
        {!!record.supplyCoverage?.missingDates?.length && <details className="text-sm text-amber-900 mt-1"><summary>⚠ {record.supplyCoverage.missingDates.length} दिनों का रिकॉर्ड नहीं मिला</summary><p className="break-words">{record.supplyCoverage.missingDates.join(', ')}</p></details>}
        {!!record.supplyCoverage?.incompleteDates?.length && <p className="text-sm text-amber-900">अधूरे फीडर रिकॉर्ड: {record.supplyCoverage.incompleteDates.join(', ')}</p>}
        <p className="text-sm mt-1" data-testid="erp-month-coverage">ERP: {record.erpCoverage?.savedHours ?? 0} / {record.erpCoverage?.expectedHours ?? 0} घंटे। 33 kV अधिकतम लोड और 132/33 kV मैक्स/मिन वोल्टेज तारीख व समय सहित जुड़े हैं।</p>
        <details className="text-xs mt-2 text-slate-600"><summary>मासिक मिलान / छूटे घंटे</summary>
          <p className="mt-1">इस फोन की जाँची गई ERP readings से मिलान होता है। सिर्फ पूरे घंटे शामिल हैं; बीच के वास्तविक peak की पुष्टि इनसे नहीं होती। हाथ से बदली या पहले से सेव readings सुरक्षित रहती हैं। पहली तारीख को पिछले महीने की रिपोर्ट तैयार मिलती है।</p>
          <p>नियम से बने ±1 फेज़ से Max/Min नहीं बढ़ता। अनुमानित मूल reading इस्तेमाल हुई हो तो उसके पास चिह्न दिखेगा।</p>
          {(record.erpCoverage?.missingHours || []).map(d => <p key={d.date}>{d.date}: {d.hours.map(h=>String(h).padStart(2,'0')+':00').join(', ')}</p>)}
          {(record.erpCoverage?.missingReadings || []).map(r => <p key={r.id}>⚠ {TRIPPING_FEEDERS.find(f=>f.id===r.id)?.name || (r.id==='kv132_max'?'132 kV वोल्टेज':'33 kV वोल्टेज')}: {r.hours} घंटे की reading नहीं मिली।</p>)}
        </details>
        <div className="flex flex-wrap gap-2 mt-2">
          <button className="btn-ghost" onClick={() => setSelectedDate(`01-${calendar.completed}`)}>पिछला पूरा महीना — {calendar.completed}</button>
          <button className="btn-ghost" onClick={() => setSelectedDate(`01-${calendar.current}`)}>चालू महीना — {calendar.current}</button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════
          1st-OF-MONTH REMINDER BANNER
          Auto-shows on days 1-5 of any month if the previous
          month's consolidated report hasn't been sent yet.
          Offers: "Send Monthly Report" (WhatsApp + PDF) +
          "Dismiss" (acknowledges without sending).
          ═══════════════════════════════════════════════════════ */}
      {reminderVisible && (() => {
        const dueKey = getDueMonthKey();
        if (!dueKey) return null;
        // Show the banner even when the user has switched to a different
        // month — the due report is always for the PREVIOUS month, no
        // matter what month the user is currently viewing.
        const [dueMm, dueYyyy] = dueKey.split('-');
        const dueLabel = monthLabel(Number(dueMm), Number(dueYyyy));
        return (
          <div
            className="card p-4 no-print border-2 border-amber-400 bg-gradient-to-r from-amber-50 to-teal-50 shadow-md"
            role="alert"
          >
            <div className="flex items-start gap-3 flex-wrap">
              <div className="text-2xl">📅</div>
              <div className="flex-1 min-w-[200px]">
                <div className="font-bold text-amber-900 text-sm">
                  {dueLabel} की मासिक रिपोर्ट तैयार करें
                </div>
                <div className="text-xs text-slate-700 mt-1">महीना चुनकर PDF या JPG निर्यात करें। ट्रिपिंग, max/min और capacitor का रिकॉर्ड शामिल होगा।</div>
                <></>
              </div>
              <div className="flex gap-2 flex-wrap items-center">
                <></>
                <button
                  onClick={handleDismissReminder}
                  className="btn-ghost text-xs"
                  title="Hide this banner — you can re-trigger from the toolbar"
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ── Toolbar ── */}
      <div className="card p-4 no-print flex flex-wrap gap-3 items-end">
        <div>
          <label className="label block mb-1">Select Month</label>
          <div className="flex items-center gap-2">
            <input
              type="date"
              data-month-selector="true"
              value={selectedDate.split('-').reverse().join('-')}
              onChange={(e) => {
                if (!e.target.value) return;
                const [y, m, d] = e.target.value.split('-');
                setSelectedDate(`${d}-${m}-${y}`);
              }}
              className="input border-slate-300 bg-white text-slate-900"
            />
            <button onClick={goPrevMonth} className="btn-ghost" title="Previous month">◀</button>
            <button onClick={goNextMonth} className="btn-ghost" title="Next month">▶</button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="chip-teal font-bold">{monthKey}</span>
          <span className="chip-slate text-xs">{monthLabelStr}</span>
          {isMonthReportSent(monthKey) && (
            <span className="chip-emerald text-[10px]" title="Marked as sent this month">
              ✓ Sent
            </span>
          )}
        </div>

        <div className="text-xs text-teal-700 bg-teal-50 border border-teal-200 px-3 py-1.5 rounded-xl flex items-center gap-1.5">
          <span>⚡</span>
          <span>Section A trippings &amp; Capacitor hours auto-aggregate from Supply Position entries</span>
        </div>

        <div className="flex-1" />
        <button
          onClick={handleRefresh}
          className="btn-ghost"
          title="Re-read tripping data from local storage — use this if you just saved Supply Position and don't see updated counts here"
        >
          🔄 Refresh
        </button>
        <button onClick={handleSave} disabled={saving} className="btn-primary">
          {saving ? 'Saving…' : '💾 Save'}
        </button>
        <button
          onClick={async () => {
            const r = await pullTrippingRecords();
            setToast({ kind: r.ok ? 'success' : 'error', msg: r.message });
            if (r.ok) loadRecord(selectedDate);
          }}
          className="btn-ghost"
        >
          ☁ Load from Cloud
        </button>
        <></>
        <button data-export-format="pdf"
          id="btn-export-tripping-pdf"
          onClick={handleExportPdf}
          disabled={exportingPdf}
          className="btn-primary"
          style={{ background: 'linear-gradient(135deg,rgb(var(--brand-700, 180 88 22)),rgb(var(--brand-600, 189 100 34)))' }}
        >
          {exportingPdf ? '⏳ Generating…' : '📄 PDF'}
        </button>
        <></>
        <button data-export-format="jpg"
          id="btn-export-tripping-jpg"
          onClick={handleExportJpg}
          disabled={exportingJpg}
          className="btn-primary"
          style={{ background: 'linear-gradient(135deg,rgb(var(--brand-700, 180 88 22)),rgb(var(--brand-600, 189 100 34)))' }}
          title="Single-page JPG image of the Tripping & Max Load report — same look as the PDF"
        >
          {exportingJpg ? '⏳ Generating…' : '🖼 JPG'}
        </button>
        {/* 1st-of-month: standalone Send Monthly Report button
            (always visible — not just on days 1-5 — so user can
            send any month's report on demand) */}
        <></>
      </div>

      {/* ══════════════════════════════════════════════════
          SECTION A: Feeder Tripping Report
          (auto-aggregated from Supply Position entries)
          ══════════════════════════════════════════════════ */}
      <div className="card overflow-hidden no-print">
        <SectionHeader
          label="A"
          title="Feeder Tripping Report"
          badge="Auto-aggregated from Supply Position"
          badgeTone="teal"
        />
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: 560 }}>
            <thead className="bg-teal-700 text-white text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-3 py-2" style={{ width: '40%' }}>Feeder Name</th>
                <th className="px-2 py-2 text-center">O/C</th>
                <th className="px-2 py-2 text-center">E/F</th>
                <th className="px-2 py-2 text-center">O/C + E/F</th>
                <th className="px-2 py-2 text-center">UFR</th> {/* ★ T80 */}
                <th className="px-2 py-2 text-center">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {TRIPPING_FEEDERS.map((f, i) => (
                <tr key={f.id} className={`border-b border-slate-100 ${i % 2 === 1 ? 'bg-teal-50/40' : 'bg-white'}`}>
                  <td className="px-3 py-1.5 font-semibold text-slate-800">{f.name}</td>
                  <td className="px-1 py-1.5">
                    <input type="number" min="0" value={record.tripping[f.id]?.oc || ''} onChange={(e) => updateTripping(f.id, 'oc', e.target.value)} className={inputCls} placeholder="0" />
                  </td>
                  <td className="px-1 py-1.5">
                    <input type="number" min="0" value={record.tripping[f.id]?.ef || ''} onChange={(e) => updateTripping(f.id, 'ef', e.target.value)} className={inputCls} placeholder="0" />
                  </td>
                  <td className="px-1 py-1.5">
                    <input type="number" min="0" value={record.tripping[f.id]?.ocef || ''} onChange={(e) => updateTripping(f.id, 'ocef', e.target.value)} className={inputCls} placeholder="0" />
                  </td>
                  <td className="px-1 py-1.5">
                    <input type="number" min="0" value={record.tripping[f.id]?.ufr || ''} onChange={(e) => updateTripping(f.id, 'ufr', e.target.value)} className={inputCls} placeholder="0" /> {/* ★ T80 */}
                  </td>
                  <td className="px-2 py-1.5 text-center font-bold text-teal-800 tabular-nums text-base">
                    {trippingTotal(f.id)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════
          SECTION B: Feeder Max Load Report
          ══════════════════════════════════════════════════ */}
      <div className="card overflow-hidden no-print">
        <SectionHeader label="B" title="Feeder Max Load Report" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm" style={{ minWidth: 560 }}>
            <thead className="bg-teal-700 text-white text-xs uppercase tracking-wide">
              <tr>
                <th className="text-left px-3 py-2" style={{ width: '35%' }}>Feeder Name</th>
                <th className="px-2 py-2 text-center">MAX LOAD (A)</th>
                <th className="px-2 py-2 text-center">Date</th>
                <th className="px-2 py-2 text-center">Time</th>
              </tr>
            </thead>
            <tbody>
              {TRIPPING_FEEDERS.map((f, i) => (
                <tr key={f.id} className={`border-b border-slate-100 ${i % 2 === 1 ? 'bg-teal-50/40' : 'bg-white'}`}>
                  <td className="px-3 py-1.5 font-semibold text-slate-800">{f.name}</td>
                  <td className="px-1 py-1.5">
                    <input type="number" step="any" value={record.maxLoad[f.id]?.load || ''} onChange={(e) => updateMaxLoad(f.id, 'load', e.target.value)} className={inputCls} placeholder="—" />
                    {record.maxLoad[f.id]?.source==='erp-logsheet'&&!record.maxLoad[f.id]?.manual&&<span className="block text-[10px] text-teal-700">ERP{record.maxLoad[f.id].estimated?' · अनुमानित':''}</span>}
                  </td>
                  <td className="px-1 py-1.5">
                    <input
                      type="date"
                      value={record.maxLoad[f.id]?.date ? record.maxLoad[f.id].date.split('-').reverse().join('-') : ''}
                      // BUGFIX (27-Aug-2026, audit-3 M5): clearing the date
                      // used to destructure ''.split('-') → undefined parts and
                      // store the garbage string "undefined-undefined-". Now
                      // an empty input writes '' (blank), and a real date is
                      // converted YYYY-MM-DD → DD-MM-YYYY via reverse().
                      onChange={(e) => {
                        const v = e.target.value;
                        updateMaxLoad(f.id, 'date', v ? v.split('-').reverse().join('-') : '');
                      }}
                      className={inputCls}
                    />
                  </td>
                  <td className="px-1 py-1.5">
                    <TimeInput
                      value={record.maxLoad[f.id]?.time || ''}
                      onChange={(v) => updateMaxLoad(f.id, 'time', v)}
                      className="text-xs"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════
          SECTION C: Max/Min Voltage & Capacitor Run Hours
          ══════════════════════════════════════════════════ */}
      <div className="card overflow-hidden no-print">
        <SectionHeader
          label="C"
          title="Max/Min Voltage & Capacitor Run Hours"
          badge="Capacitor hours auto-aggregated from Supply Position"
          badgeTone="amber"
        />
        <div className="p-4 space-y-4">
          {/* Voltage grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {voltageRows.map(({ key, label }) => (
              <div key={key} className="border border-teal-100 rounded-xl p-3 bg-teal-50/30">
                <h4 className="font-bold text-teal-800 text-sm mb-2">{label}{record.voltage[key]?.source==='erp-logsheet'&&!record.voltage[key]?.manual&&<span className="ml-2 text-[10px] font-normal">ERP{record.voltage[key].estimated?' · अनुमानित':''}</span>}</h4>
                <div className="flex gap-2 items-center flex-wrap">
                  <input
                    type="number" step="any"
                    value={record.voltage[key]?.value || ''}
                    onChange={(e) => updateVoltage(key, 'value', e.target.value)}
                    className={inputCls + ' max-w-[80px]'}
                    placeholder="kV"
                  />
                  <input
                    type="date"
                    value={record.voltage[key]?.date ? record.voltage[key].date.split('-').reverse().join('-') : ''}
                    // audit-3 M5: same empty-date guard as Section B above.
                    onChange={(e) => {
                      const v = e.target.value;
                      updateVoltage(key, 'date', v ? v.split('-').reverse().join('-') : '');
                    }}
                    className={inputCls + ' min-w-[130px]'}
                  />
                  <TimeInput
                    value={record.voltage[key]?.time || ''}
                    onChange={(v) => updateVoltage(key, 'time', v)}
                    className="text-xs"
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Capacitor Run Hours */}
          <div className="border border-teal-200 rounded-xl p-3 bg-teal-50">
            <h4 className="font-bold text-teal-800 text-sm mb-2 flex items-center gap-2 flex-wrap">
              🔋 Capacitor Run Hours (Monthly Total)
              {record.capacitorRunHoursManual ? (
                <span className="text-[10px] font-normal bg-amber-200 text-amber-900 px-2 py-0.5 rounded-full">
                  ✎ Manual override — sum of daily values below may differ
                </span>
              ) : (
                <span className="text-[10px] font-normal bg-teal-200 text-teal-800 px-2 py-0.5 rounded-full">
                  Auto-aggregated from Supply Position daily entries
                </span>
              )}
            </h4>
            <div className="flex gap-3 items-center flex-wrap">
              <input
                type="text"
                value={record.capacitorRunHours || ''}
                onChange={(e) => updateCapacitorRunHours(e.target.value)}
                // audit-3 M4: flag values that aren't HH:MM (monthly totals
                // may exceed 24h, e.g. 250:30, which stays valid).
                className={
                  inputCls +
                  ' font-bold text-teal-800' +
                  (/^\d{1,3}:\d{2}$/.test(String(record.capacitorRunHours || '').trim()) || !record.capacitorRunHours
                    ? ''
                    : ' border-rose-400 bg-rose-50')
                }
                placeholder="HH:MM"
                style={{ maxWidth: 100 }}
                title="Monthly total in hours — can exceed 24h (e.g. 250:30 for a 200-250 hr/month capacitor bank)"
              />
              <span className="text-xs text-slate-500">Format: HH:MM · Total for {monthLabelStr}</span>
              {record.capacitorRunHoursManual && (
                <button
                  onClick={resetCapacitorRunHoursManual}
                  className="text-[10px] px-2 py-1 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 font-semibold"
                  title="Reset to auto-aggregated value from Supply Position"
                >
                  ↺ Reset to auto
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════
          SECTION D (NEW, 26-Aug-2026): Daily Capacitor Bank Run Hours
          Per-day breakdown of the monthly capacitor hours total.
          Auto-populated from Supply Position's cap_bank.supply field.
          Each day is editable; manual edits are preserved across
          supply-position re-aggregations via dailyCapHoursManual[date].
          ══════════════════════════════════════════════════ */}
      <div className="card overflow-hidden no-print">
        <SectionHeader
          label="D"
          title="Daily Capacitor Bank Run Hours"
          badge="Auto-aggregated from Supply Position · all entries editable"
          badgeTone="teal"
        />
        <div className="p-3 bg-teal-50/30 text-[11px] text-teal-900 border-b border-teal-100">
          <strong>How it works:</strong> Each day's run-hours value is auto-filled from
          the Capacitor Bank "supply" field on that day's Supply Position page. If you
          manually edit a cell here, a 🟠 manual-override marker appears — your edit
          persists even when Supply Position is re-saved. Use <em>↺ Reset</em> to revert
          to the auto-aggregated value on the next save.
        </div>
        <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
          <table className="w-full text-sm" style={{ minWidth: 320 }}>
            <thead className="bg-teal-700 text-white text-xs uppercase tracking-wide sticky top-0 z-10">
              <tr>
                <th className="text-left px-3 py-2" style={{ width: '40%' }}>Date</th>
                <th className="px-2 py-2 text-center">Run Hours (HH:MM)</th>
                <th className="px-2 py-2 text-center" style={{ width: '15%' }}>Source</th>
                <th className="px-2 py-2 text-center" style={{ width: '10%' }}>Action</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                // Build the list of all dates in the currently-selected month
                const my = monthYearOf(selectedDate);
                if (!my) return null;
                const allDates = monthDateKeys(my.month, my.year);
                return allDates.map((dateKey, i) => {
                  const value = record.dailyCapHours?.[dateKey] || '';
                  const isManual = !!record.dailyCapHoursManual?.[dateKey];
                  return (
                    <tr
                      key={dateKey}
                      className={`border-b border-slate-100 ${i % 2 === 1 ? 'bg-teal-50/40' : 'bg-white'} ${isManual ? 'bg-amber-50/60' : ''}`}
                    >
                      <td className="px-3 py-1.5 font-semibold text-slate-800">
                        {prettyDate(dateKey)}
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="text"
                          value={value}
                          onChange={(e) => updateDailyCapHours(dateKey, e.target.value)}
                          // audit-3 M4: red border + tooltip on values that
                          // can't be interpreted as hours ("8", "8:30",
                          // "2400" are all fine — they normalize on save).
                          className={
                            inputCls +
                            (isManual ? ' border-amber-400 bg-amber-50' : '') +
                            (isValidCapHoursInput(value) ? '' : ' border-rose-400 bg-rose-50')
                          }
                          placeholder="HH:MM"
                          title={
                            isValidCapHoursInput(value)
                              ? undefined
                              : 'Invalid format — use HH:MM (e.g. 08:30). This value counts as 0 in totals until fixed.'
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center text-[10px]">
                        {value ? (
                          isManual ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-200 text-amber-900 font-bold">🟠 Manual</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-teal-100 text-teal-800 font-semibold">⚡ Auto</span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        {isManual && (
                          <button
                            onClick={() => resetDailyCapHours(dateKey)}
                            className="text-[10px] px-2 py-1 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200 font-semibold"
                            title="Clear manual override — next Supply Position save will re-populate this cell"
                          >
                            ↺ Reset
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                });
              })()}
            </tbody>
            <tfoot>
              <tr className="bg-teal-700 text-white font-bold">
                <td className="px-3 py-2">TOTAL (sum of all daily values)</td>
                <td className="px-2 py-2 text-center tabular-nums">
                  {(() => {
                    // Sum of all daily values — MONTHLY total, can exceed 24h.
                    // CRITICAL: use minsToDurationHHMM (no 24h clamp) — using
                    // minsToHHMM here would pin the total at 24:00 once 2+ days
                    // of cap_bank hours are aggregated, making it look like the
                    // aggregation stopped working.
                    let totalMins = 0;
                    if (record?.dailyCapHours) {
                      for (const v of Object.values(record.dailyCapHours)) {
                        totalMins += hhmToMins(v);
                      }
                    }
                    return minsToDurationHHMM(totalMins);
                  })()}
                </td>
                <td colSpan={2} className="px-2 py-2 text-center text-[10px] italic">
                  {record.capacitorRunHoursManual
                    ? 'Monthly total above is manually overridden — this sum may differ'
                    : 'Should match Section C total'}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ══════════════════════════════════════════════════
          PRINT-ONLY LAYOUT (visible only when body.print-tripping)
          ══════════════════════════════════════════════════ */}
      <TrippingPrintLayout record={record} station={station} monthLabelStr={monthLabelStr} />

      {/* Toast */}
      {toast && (
        <div className={`fixed bottom-4 right-4 z-50 px-4 py-3 rounded-xl shadow-premium text-sm font-semibold ${toast.kind === 'success' ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}>
          {toast.msg}
        </div>
      )}
    </div>
  );
}

/* ── Sub-components ─────────────────────────────────────── */

function SectionHeader({ label, title, badge, badgeTone = 'teal' }) {
  const badgeColors = {
    teal:  'bg-teal-200 text-teal-900',
    amber: 'bg-amber-100 text-amber-900',
  };
  return (
    <div className="bg-teal-800 text-white px-4 py-2.5 flex items-center gap-3 flex-wrap">
      <span className="w-6 h-6 rounded-full bg-white/20 flex items-center justify-center text-xs font-black">{label}</span>
      <h3 className="font-bold text-sm">{title}</h3>
      {badge && (
        <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${badgeColors[badgeTone]}`}>
          ⚡ {badge}
        </span>
      )}
    </div>
  );
}

/* Print-only sub-components */
function PrintSectionHeader({ label, title, slot = 0 }) {
  return (
    <h3 className="glass-section" data-glass-section={slot} style={{
      background: `var(--glass-section-${slot}, rgb(var(--brand-700, 156 66 8)))`, color: 'white',
      padding: '3px 8px', margin: '8px 0 2px', borderRadius: '1.2mm',
      fontSize: '8.5pt', fontWeight: 700, letterSpacing: '0.03em',
      display: 'flex', alignItems: 'center', gap: '6px',
    }}>
      <span style={{ background: 'rgba(255,255,255,0.25)', border: '0.2mm solid rgba(255,255,255,0.6)', borderRadius: '50%', width: '16px', height: '16px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '7pt', fontWeight: 900 }}>{label}</span>
      {title}
    </h3>
  );
}

const thStyle = (align = 'center') => ({
  border: '0.5pt solid rgb(var(--brand-700, 180 88 22))', padding: '2px 4px', textAlign: align,
});
const tdStyle = (align = 'center') => ({
  border: '0.5pt solid rgb(var(--neutral-300, 201 204 201))', padding: '2px 4px', textAlign: align,
});

/** A4 monthly summary; daily capacitor records are calculation inputs only. */
export function TrippingPrintLayout({record,station,monthLabelStr}){
  const voltageRows = [
    { key: 'kv132_max', label: '132 KV — MAX Voltage' },
    { key: 'kv132_min', label: '132 KV — MIN Voltage' },
    { key: 'kv33_max',  label: '33 KV — MAX Voltage'  },
    { key: 'kv33_min',  label: '33 KV — MIN Voltage'  },
  ];
return (
      <div className="print-only tripping-print-sheet" style={{ display: 'none', position: 'relative' }}>
        <img className="tripping-print-watermark" src="/icon.png" alt="" aria-hidden="true" />
        {/* Official UPPTCL Header */}
        <div className="glass-print-letterhead" style={{ textAlign: 'center', borderBottom: '2pt solid rgb(var(--brand-600, 189 100 34))', paddingBottom: '6px', marginBottom: '8px' }}>
          <img src="/icon.png" alt="UPPTCL" className="glass-print-logo"/>
          <div style={{ fontSize: '11pt', fontWeight: 900, color: 'rgb(var(--brand-600, 189 100 34))', letterSpacing: '0.02em' }}>
            U.P. POWER TRANSMISSION CORPORATION LIMITED
          </div>
          <div style={{ fontSize: '11pt', fontWeight: 800, color: 'rgb(var(--brand-700, 180 88 22))', marginTop: '2px' }}>
            {station?.name || '132/33 KV SUBSTATION KAURIRAM'}
          </div>
          <div style={{ fontSize: '8.5pt', color: 'rgb(var(--brand-700, 180 88 22))', marginTop: '1px' }}>
            {station?.division || 'Transmission Division-II, Gorakhpur'}
          </div>
          <div style={{ fontSize: '10pt', fontWeight: 700, color: 'rgb(var(--brand-600, 189 100 34))', marginTop: '3px' }}>
            Tripping &amp; Max Load Report — {monthLabelStr}
          </div>
        </div>

        {/* Section A */}
        {record.supplyCoverage&&<p style={{fontSize:'8pt',margin:'4px 0'}}>Supply records: {record.supplyCoverage.savedDays}/{record.supplyCoverage.totalDays} days. {record.supplyCoverage.complete?'Complete month.':'Partial/in-progress; missing records are not zero trips.'} Missing/incomplete days: {[...new Set([...(record.supplyCoverage.missingDates||[]),...(record.supplyCoverage.incompleteDates||[])])].map(d=>d.slice(0,2)).join(', ')||'None'}. {record.supplyCoverage.totalsSource==='saved-monthly-report'?'Saved monthly totals retained.':''}</p>}
        {record.erpCoverage&&<p style={{fontSize:'8pt',margin:'4px 0'}}>ERP reviewed history on this phone: {record.erpCoverage.savedHours}/{record.erpCoverage.expectedHours} hours. {record.erpCoverage.complete?'Complete hourly coverage.':'Partial/in-progress.'} Hourly samples can miss intermediate peaks. Manual/saved readings retained; generated companion phases excluded where observed readings exist.</p>}
        <PrintSectionHeader label="A" title="Feeder Tripping Report" slot={0} />
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
          <thead>
            <tr style={{ background: 'var(--glass-table)', color: 'white' }}>
              <th style={thStyle('left')}>Feeder</th>
              <th style={thStyle()}>O/C</th>
              <th style={thStyle()}>E/F</th>
              <th style={thStyle()}>O/C+E/F</th>
              <th style={thStyle()}>UFR</th>
              <th style={thStyle()}>TOTAL</th>
            </tr>
          </thead>
          <tbody>
            {TRIPPING_FEEDERS.map((f, i) => {
              const t = record.tripping[f.id] || {};
              const total = (Number(t.oc) || 0) + (Number(t.ef) || 0) + (Number(t.ocef) || 0)
                         + (Number(t.ufr) || 0); // ★ T80
              return (
                <tr key={f.id} style={{ background: i % 2 ? 'rgb(var(--neutral-100, 242 242 240))' : '#ffffff' }}>
                  <td style={tdStyle('left')}>{f.name}</td>
                  <td style={tdStyle()}>{t.oc || '—'}</td>
                  <td style={tdStyle()}>{t.ef || '—'}</td>
                  <td style={tdStyle()}>{t.ocef || '—'}</td>
                  <td style={tdStyle()}>{t.ufr || '—'}</td>
                  <td style={{ ...tdStyle(), fontWeight: 'bold', color: 'rgb(var(--brand-600, 189 100 34))' }}>{total || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Section B */}
        <PrintSectionHeader label="B" title="Feeder Max Load Report" slot={1} />
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
          <thead>
            <tr style={{ background: 'var(--glass-table)', color: 'white' }}>
              <th style={thStyle('left')}>Feeder</th>
              <th style={thStyle()}>MAX LOAD (A)</th>
              <th style={thStyle()}>Date</th>
              <th style={thStyle()}>Time</th>
            </tr>
          </thead>
          <tbody>
            {TRIPPING_FEEDERS.map((f, i) => {
              const ml = record.maxLoad[f.id] || {};
              return (
                <tr key={f.id} style={{ background: i % 2 ? 'rgb(var(--neutral-100, 242 242 240))' : '#ffffff' }}>
                  <td style={tdStyle('left')}>{f.name}</td>
                  <td style={tdStyle()}>{ml.load || '—'}</td>
                  <td style={tdStyle()}>{ml.date || '—'}</td>
                  <td style={tdStyle()}>{ml.time || '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* Section C */}
        <PrintSectionHeader label="C" title="Max/Min Voltage & Capacitor Run Hours" slot={2} />
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
          <thead>
            <tr style={{ background: 'var(--glass-table)', color: 'white' }}>
              <th style={thStyle('left')}>Parameter</th>
              <th style={thStyle()}>Value (kV)</th>
              <th style={thStyle()}>Date</th>
              <th style={thStyle()}>Time</th>
            </tr>
          </thead>
          <tbody>
            {voltageRows.map(({ key, label }, i) => {
              const v = record.voltage[key] || {};
              return (
                <tr key={key} style={{ background: i % 2 ? 'rgb(var(--neutral-100, 242 242 240))' : '#ffffff' }}>
                  <td style={tdStyle('left')}>{label}</td>
                  <td style={tdStyle()}>{v.value || '—'}</td>
                  <td style={tdStyle()}>{v.date || '—'}</td>
                  <td style={tdStyle()}>{v.time || '—'}</td>
                </tr>
              );
            })}
            <tr style={{ background: 'rgb(var(--brand-50, 255 250 245))' }}>
              <td style={{ ...tdStyle('left'), fontWeight: 'bold' }}>🔋 Capacitor Run Hours</td>
              <td colSpan={3} style={{ ...tdStyle(), fontWeight: 'bold', color: 'rgb(var(--brand-700, 180 88 22))' }}>
                {record.capacitorRunHours || '—'} hrs (total for {monthLabelStr})
              </td>
            </tr>
          </tbody>
        </table>

        {/* Signatures */}
        <div style={{ display: 'flex', gap: '10mm', marginTop: '5mm' }}>
          {[
            { title: 'Amrendra Yadav', sub: 'Junior Engineer' },
            { title: 'Amit Chaudhary-AE', sub: 'Sub-Divisional Officer' },
            { title: 'Arvind Kumar', sub: 'Executive Engineer' },
          ].map(({ title, sub }) => (
            <div key={title} style={{ border: '0.5pt solid rgb(var(--brand-700, 180 88 22))', padding: '6mm 3mm 2mm', textAlign: 'center', flex: 1, borderRadius: '2px' }}>
              <div style={{ fontSize: '8pt', fontWeight: 700, color: 'rgb(var(--brand-600, 189 100 34))' }}>{title}</div>
              <div style={{ fontSize: '6.5pt', color: 'rgb(var(--brand-700, 180 88 22))' }}>({sub})</div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={{ marginTop: '4px', borderTop: '0.5pt solid rgb(var(--brand-700, 180 88 22))', paddingTop: '2px', fontSize: '7pt', color: 'rgb(var(--neutral-600, 83 91 87))', textAlign: 'center' }}>
          Developed by Sandeep Kumar (ERP: 17400793) · Generated {new Date().toLocaleString('en-IN')}
        </div>
      </div>
);
}

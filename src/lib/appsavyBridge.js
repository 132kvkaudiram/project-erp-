/* ─────────────────────────────────────────────────────────────
   APPSAVY BRIDGE — export helper for the 3rd-party government
   outage app "AppSavy" (com.mobi.dds_iuv v5.20).
   ─────────────────────────────────────────────────────────────

   WHY THIS EXISTS (05-Sep-2026, owner directive):
   Operators must double-enter every tripping / B-D / S-D /
   roasting event from our logsheet into the government AppSavy
   app (TRANSMISSION OUTAGE ENTRY FORM → FEEDER RESTORATION ENTRY
   FORM). The APK was reverse-engineered to check for a machine
   integration:

   • Deep link / Share intent: IMPOSSIBLE — the manifest exposes
     no URL scheme, no <data> filters, and every form activity is
     android:exported="false". Only the launcher is exported.
   • Direct REST/SOAP push: BLOCKED for a 3rd party — AppSavy is
     a DataDesignStudio (IUV/Mobi) low-code client. Its forms are
     server-driven: the field CONTROL IDs (ctrl_XXXXX) are fetched
     at runtime after login, wrapped in a session XML envelope
     (<Request VERSION="2" …><Project Project_Id=…><User User_Id=…>)
     with device checks. No public API exists; spoofing a session
     against a government backend is neither stable nor sanctioned.

   So the bridge does the NEXT BEST THING with ZERO risk: it maps
   every parsed event to AppSavy's EXACT entry sequence and offers
   each value as a one-tap clipboard copy, so the operator pastes
   instead of re-typing. AppSavy's own demo video shows the form
   order used below:

     Zone → Circle → Division → Transmission Substation →
     Outage Type → Outage Date → Outage Start Time →
     Duration(Hour) → Duration(Min) → Feeder (IS_ACTIVE) →
     Remarks → Save → YES

   Outage Type enum in AppSavy (from the owner's walkthrough):
     Scheduled Rostering / Emergency Rostering / Tripping /
     Shutdown/Breakdown(Distribution) / Shutdown/Breakdown(Transmission)

   Mapping from our event model (remarksParser):
     outageType 'Emergency Rostering'          → Emergency Rostering
     outageType 'Scheduled Rostering'          → Scheduled Rostering
     faultType oc | ef | ocef | ufr (★ T80)   → Tripping
     faultType sd | bd | bdsd                  → Shutdown/Breakdown(...)
                                                 '(Transmission)' when the
                                                 remark carries "(T)"
                                                 (Trans End), else
                                                 '(Distribution)'
     faultType roasting                        → Scheduled Rostering
     cap-bank events                           → not entered (null) —
                                                 capacitor-bank uptime is
                                                 internal register data.

   Pure functions only — fully unit-testable in Node
   (scripts/test_appsavy_bridge.mjs).

   SHORT REMARKS (owner spec 05-Sep-2026): the office register keeps
   remarks SHORT — standard codes ("O/C Trip Dist End" … "S/D taken
   by JE (T)") instead of long details. pushRemarkText / 
   pushRestorationRemark (below) are the ONE source of that code for
   the copy-bridge AND the direct push, so the operator pastes and
   the server receives the same standardized remark. */

import { canonicalShortRemark, canonicalRestorationRemark } from './remarksParser.js';

export function pushRemarkText(ev) {
  return String(ev?.shortRemark || canonicalShortRemark(ev) || ev?.remark || '').trim();
}

export function pushRestorationRemark(ev) {
  return String(canonicalRestorationRemark(ev) || ev?.remark || 'restored').trim();
}

/* Kauriram's fixed grid hierarchy — constant for every entry,
   shown as reference (no copy needed after the first time). */
export const APPSAVY_HIERARCHY = {
  zone:        'TNE GORAKHPUR',
  circle:      'ETC GORAKHPUR',
  division:    'ETD-II GORAKHPUR',
  substation:  '132 KV KAURIRAM',
};

/** AppSavy's outage-type dropdown, in its own order. */
export const APPSAVY_OUTAGE_TYPES = [
  'Scheduled Rostering',
  'Emergency Rostering',
  'Tripping',
  'Shutdown/Breakdown(Distribution)',
  'Shutdown/Breakdown(Transmission)',
];

const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Map one parsed logsheet event → the AppSavy outage type.
 * Returns null when the event should NOT be entered in AppSavy
 * (cap-bank uptime rows).
 */
export function mapOutageType(ev) {
  if (!ev) return null;
  // Roster causes detected by the parser NLP win outright —
  // AppSavy has the exact same two roster categories.
  if (ev.outageType === 'Emergency Rostering') return 'Emergency Rostering';
  if (ev.outageType === 'Scheduled Rostering') return 'Scheduled Rostering';

  const ft = ev.faultType;
  /* ★ T80: UFR trip = चौथी TRIP class — portal पर भी Tripping ही */
  if (ft === 'oc' || ft === 'ef' || ft === 'ocef' || ft === 'ufr') return 'Tripping';
  if (ft === 'sd' || ft === 'bd' || ft === 'bdsd') {
    // Restoration-end detection (owner spec 05-Sep-2026): the parsed
    // event's restorationEnd field wins ("(T)" after the JE's name /
    // Transco / Trans End / Transmission → 'transco'); the raw "(T)"
    // regex stays as the backstop for hand-built events.
    const trans = ev.restorationEnd === 'transco' || /\(T\)/i.test(String(ev.remark || ''));
    return trans
      ? 'Shutdown/Breakdown(Transmission)'
      : 'Shutdown/Breakdown(Distribution)';
  }
  if (ft === 'roasting') return 'Scheduled Rostering';
  if (ft === 'cap' || ev.isCapBank) return null; // internal register only
  return null; // unknown class — let the operator decide in AppSavy
}

/** 'DD-MM-YYYY' (our record date) → '03-Sep-2026' (AppSavy picker). */
export function formatAppSavyDate(dateStr) {
  const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(String(dateStr || ''));
  if (!m) return String(dateStr || '');
  const [, d, mo, y] = m;
  const mon = MONTHS_EN[Number(mo) - 1] || mo;
  return `${d}-${mon}-${y}`;
}

/** 'HH:MM' (24h, our time boxes) → '10:18 AM' / '2:35 PM' (AppSavy picker). */
export function formatAppSavyTime(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return String(hhmm || '');
  let h = Number(m[1]);
  const mm = m[2];
  const ampm = h < 12 ? 'AM' : 'PM';
  h = h % 12 || 12; // 0 → 12, 13 → 1
  return `${h}:${mm} ${ampm}`;
}

/** minutes → AppSavy's two duration dropdowns (0-99 hours / 0-59 min). */
export function splitDuration(totalMins) {
  const n = Math.max(0, Math.round(Number(totalMins) || 0));
  const h = Math.floor(n / 60);
  const m = n % 60;
  // AppSavy shows leading-zero-padded 2-digit options; send padded.
  return { hour: String(h).padStart(2, '0'), min: String(m).padStart(2, '0') };
}

/**
 * Build the ordered step list for one event — mirrors AppSavy's
 * TRANSMISSION OUTAGE ENTRY FORM top-to-bottom. Each step carries
 * { n, label, value, copy } where copy=false marks reference-only
 * rows (the constant hierarchy — already stuck in the operator's
 * muscle memory / app defaults).
 */
export function buildAppSavySteps(ev, scanDate) {
  if (!ev) return [];
  const mins = ev.isCapBank ? ev.runMins : ev.durationMins;
  const dur = splitDuration(mins ?? 0);
  const feederName = ev.feederName || ev.feederId || '';
  const remark = String(ev.remark || '').trim();
  // SHORT-REMARK: the office code is what gets copied into the
  // government form; the verbatim quote rides along as the note
  // so the operator can still cross-check the handwriting.
  const shortRemark = pushRemarkText(ev);

  const steps = [
    { n: 1,  label: 'Zone',                     value: APPSAVY_HIERARCHY.zone,        copy: false, note: 'fixed' },
    { n: 2,  label: 'Circle',                   value: APPSAVY_HIERARCHY.circle,      copy: false, note: 'fixed' },
    { n: 3,  label: 'Division',                 value: APPSAVY_HIERARCHY.division,    copy: false, note: 'fixed' },
    { n: 4,  label: 'Transmission Substation',  value: APPSAVY_HIERARCHY.substation,  copy: false, note: 'fixed' },
    { n: 5,  label: 'Outage Type',              value: mapOutageType(ev) || '',      copy: true },
    { n: 6,  label: 'Outage Date',              value: formatAppSavyDate(scanDate),  copy: true },
    { n: 7,  label: 'Outage Start Time',        value: formatAppSavyTime(ev.startTime), copy: true },
    { n: 8,  label: 'Duration (Hour)',          value: dur.hour,                     copy: true },
    { n: 9,  label: 'Duration (Min)',           value: dur.min,                      copy: true },
    { n: 10, label: 'Feeder Under Outage',      value: feederName,                   copy: true, note: 'IS_ACTIVE चेक करें' },
    { n: 11, label: 'Remarks',                  value: shortRemark,                   copy: true,
      note: remark && remark !== shortRemark ? `मूल: ${remark.slice(0, 60)}` : undefined },
    { n: 12, label: 'Save',                     value: 'red Save → YES',             copy: false, note: 'confirm dialog' },
  ];
  return steps;
}

/** Restoration instructions when the event has an end time. */
export function buildRestorationNote(ev) {
  if (!ev || !ev.endTime) return null;
  return {
    form: 'FEEDER RESTORATION ENTRY FORM',
    steps: [
      `${APPSAVY_HIERARCHY.zone} → ${APPSAVY_HIERARCHY.circle} → ${APPSAVY_HIERARCHY.division} → ${APPSAVY_HIERARCHY.substation}`,
      `Feeder: ${ev.feederName || ev.feederId}`,
      `Restoration time (सप्लाई वापसी): ${formatAppSavyTime(ev.endTime)}`,
      `Remarks: ${pushRestorationRemark(ev)}`,
      'उसी outage को restored चिह्नित करें',
    ],
  };
}

/**
 * One-tap full-event clipboard text — paste anywhere (notes,
 * WhatsApp) as a backup when the step-by-step flow is overkill.
 */
export function buildAppSavyText(ev, scanDate) {
  if (!ev) return '';
  const steps = buildAppSavySteps(ev, scanDate).filter((s) => s.copy);
  const lines = [
    `AppSavy — Transmission Outage Entry`,
    `Feeder: ${ev.feederName || ev.feederId}`,
    ...steps.map((s) => `${s.label}: ${s.value}`),
  ];
  const rest = buildRestorationNote(ev);
  if (rest) lines.push(`Restoration (${rest.form}): ${rest.steps[2]}`);
  return lines.join('\n');
}

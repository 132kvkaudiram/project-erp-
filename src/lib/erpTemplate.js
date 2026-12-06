import {normalizeErpPowerText} from './erpPowerText.js';
import {transformerPowerReviewLimit} from './transformerPower.js';
import {stationTemperatureOk,transformerLoadRatioIssue} from '../config/erpStationRules.js';
import {randomPhaseCompanion,phaseEstimateTolerance} from './erpPhaseEstimates.js';
import {assertErpCurrentLimit} from './erpCurrentLimits.js';
/* ============================================================
   ERP / SAP — MEASURING POINT & COUNTER READING UPLOAD TEMPLATE
   ------------------------------------------------------------
   19-Sep-2026 (owner request: "logsheet का फोटो → सीधे SAP की
   upload फ़ाइल"). The substation currently does this BY HAND:

     logsheet कागज़ → Excel में 480 cells भरना → Save As →
     Text (Tab delimited) → SAP Logon → "Measuring Point & Counter
     Reading" → Select upload file → .txt (Tab delimited) → Execute

   This module is the machine-readable master of that exact file:
   the measuring points (equipment + MP number + reader ID), plus
   the formatters that stamp out the byte-format SAP expects.

   ★ TIER79 (05-Oct-2026, owner directive — naya 24-hour logsheet
   workflow): SAP की measuring-point सूची बदल गई है। Owner की
   working Google-Sheet ("Meauring Point 132 KV SS Kauriram.xlsx",
   02-10-2026) + उसका txt export ("LOGSHEET KAURIRAM 01 TO 08 HURS
   10-02-2026.txt") से live-diff:
     • हटाए गए (SAP ने हटाए): बरहुआ Frequency (P07), TBC करंट B/R
       (P10/P11), 110V DCDB के तीनों (P57-P59), Battery charger (P60)
     • नए जुड़े: 132kV BUS PT 1 YPH (P61) + BPH (P62) — C/R Panel
       वोल्टेज, V132 ही सब जगह; BATTERY & CHARGER का SPECIFIC
       GRAVITY (P63) — स्थिर 120
     • Format: अब 12 columns (Measurement Range Unit वापस),
       date MM/DD/YYYY (slashes), time HH:MM:SS 24-hour colons,
       reading हमेशा 2 decimals ("125.00") — बिल्कुल वैसे जैसे
       owner की अपनी Google-Sheet export होती है।
     • YPH/BPH दिन में एक बार 00:00:00 stamp पर जाते हैं (owner की
       sheet में यही pattern); बाकी 54 points हर घंटे।

   Usage:
     import { buildErpText, ERP_POINTS } from './erpTemplate.js';
     const txt = buildErpText('2026-09-19', { 9: { P01: 96, ... } });
     // → tab-delimited SAP upload text
   ============================================================ */

/* ------------------------------------------------------------
   1. EQUIPMENT MASTER — 20 technical objects
   ------------------------------------------------------------ */
export const ERP_EQUIPMENTS = [
  { num: '11138112', desc: '132kV S/C GOLA(220kV)-KAURIRAM',  floc: '132kV S/C GOLA(220kV)-KAURIRAM BAY' },
  { num: '11138113', desc: '132kV S/C BARAHUWA-KAURIRAM',     floc: '132kV S/C BARAHUWA-KAURIRAM BAY' },
  { num: '11138114', desc: '132kV TBC',                       floc: '132kV TBC BAY' },
  { num: '11138115', desc: '132kV BUS PT 1 RPH',              floc: '132 KV MAIN BUS' },
  /* TIER79: SAP ne YPH/BPH phase-PT jode (owner sheet 02-10-2026) */
  { num: '11138116', desc: '132kV BUS PT 1 YPH',              floc: '132 KV MAIN BUS' },
  { num: '11138117', desc: '132kV BUS PT 1 BPH',              floc: '132 KV MAIN BUS' },
  { num: '11138124', desc: '132kV I/C-63MVA T/F 1',           floc: '132kV I/C-63MVA T/F 1 BAY' },
  { num: '11138125', desc: '132kV I/C-40MVA T/F 2',           floc: '132kV I/C-40MVA T/F 2 BAY' },
  { num: '11138126', desc: '132/33kV 63MVA T/F 1',            floc: '132kV I/C-63MVA T/F 1 BAY' },
  { num: '11138127', desc: '132/33kV 40MVA T/F 2',            floc: '132kV I/C-40MVA T/F 2 BAY' },
  { num: '11138132', desc: '33kV BUS PT BPH',                 floc: '33 KV MAIN BUS' },
  /* TIER79: SAP ki asli desc — "-I" suffix nahi */
  { num: '11138134', desc: '33kV I/C-10MVA T/F',              floc: '33kV I/C-10MVA T/F BAY' },
  { num: '11138136', desc: '33kV GAJPUR',                      floc: '33kV GAJPUR BAY' },
  { num: '11138137', desc: '33kV CAP BNK',                     floc: '132kV KAURIRAM' },
  { num: '11138141', desc: '33kV GOEL',                        floc: '33kV GOEL BAY' },
  { num: '11138142', desc: '33kV BASGAON TEHSIL',             floc: '33kV BASGAON TEHSIL BAY' },
  { num: '11138145', desc: '33kV JACK BUS BAY 1',             floc: '33kV JACK BUS BAY' },
  /* TIER79: SAP desc — yeh T/F-II asal me 8MVA hai */
  { num: '11138146', desc: '33kV I/C-8MVA T/F',               floc: '33kV I/C-8MVA T/F BAY' },
  { num: '11138148', desc: '33kV UNVAL',                      floc: '33kV UNVAL BAY' },
  { num: '11138149', desc: '33kV BASGAON',                    floc: '33kV BASGAON BAY' },
  /* TIER79: 110V DCDB (11144373) + Battery charger (11144374)
     SAP se hat chuke — unki jagah ab conventional battery ka
     SPECIFIC GRAVITY point hai (P63) */
  { num: '11138152', desc: 'BATTERY & CHARGER',               floc: '132kV KAURIRAM CONTROL ROOM' },
];

/* ------------------------------------------------------------
   2. THE 60 MEASURING POINTS — row order EXACTLY as SAP expects
      key  : short internal key P01..P60 (used by the OCR grid,
             the review UI and the store — compact + stable)
      kind : sanity-check class → expected value range
   ------------------------------------------------------------ */
export const ERP_POINTS = [
  /* [11138112] 132kV GOLA */
  { key: 'P01', eq: '11138112', mp: '51272668', desc: 'Current B',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P02', eq: '11138112', mp: '51272666', desc: 'Current R',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P03', eq: '11138112', mp: '51272661', desc: 'Voltage Y-B',                 kind: 'volt132', unit: 'KV', reader: '12000504' },
  { key: 'P04', eq: '11138112', mp: '51272667', desc: 'Current Y',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  /* [11138113] 132kV BARAHUWA — T79: Frequency point (P07) SAP me nahi raha */
  { key: 'P05', eq: '11138113', mp: '51272688', desc: 'Current B',                   kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P06', eq: '11138113', mp: '51272686', desc: 'Current R',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P08', eq: '11138113', mp: '51272681', desc: 'Voltage Y-B',                 kind: 'volt132', unit: 'KV', reader: '12000504' },
  { key: 'P09', eq: '11138113', mp: '51272687', desc: 'Current Y',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  /* [11138114] 132kV TBC — T79: sirf voltage bacha (P10/P11 currents hataye) */
  { key: 'P12', eq: '11138114', mp: '51272701', desc: 'Voltage Y-B',                 kind: 'volt132', unit: 'KV', reader: '4126_KARM' },
  /* [11138115/16/17] 132kV BUS PT R/Y/B PH — teeno C/R Panel voltage
     (V132 canonical se bharte hain)
     ★ T84 (07-Oct-2026, owner की 24-hour Excel template): YPH/BPH अब
     हर घंटे जाते हैं (T79 का दिन-में-एक-बार dayStart RETIRED — owner की
     नई template में तीनों फेज़ हर hour-block में, RPH के ठीक बाद) */
  { key: 'P13', eq: '11138115', mp: '51452538', desc: 'Voltage Value on C/R Panel', kind: 'crpanel', unit: 'V',  reader: '4126_KARM' },
  { key: 'P61', eq: '11138116', mp: '51452564', desc: 'Voltage Value on C/R Panel', kind: 'crpanel', unit: 'V',  reader: '12000504' },
  { key: 'P62', eq: '11138117', mp: '51452589', desc: 'Voltage Value on C/R Panel', kind: 'crpanel', unit: 'V',  reader: '12000504' },
  /* [11138124] 132kV I/C-63MVA T/F 1 */
  { key: 'P14', eq: '11138124', mp: '51272728', desc: 'Current B',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P15', eq: '11138124', mp: '51272726', desc: 'Current R',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P16', eq: '11138124', mp: '51272731', desc: 'Frequency',                  kind: 'freq',   unit: 'HZ', reader: '12000504' },
  { key: 'P17', eq: '11138124', mp: '51272729', desc: 'Load',                       kind: 'load',   unit: 'MW', reader: '12000504' },
  { key: 'P18', eq: '11138124', mp: '51272727', desc: 'Current Y',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  /* [11138125] 132kV I/C-40MVA T/F 2 */
  { key: 'P19', eq: '11138125', mp: '51272748', desc: 'Current B',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P20', eq: '11138125', mp: '51272746', desc: 'Current R',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  { key: 'P21', eq: '11138125', mp: '51272751', desc: 'Frequency',                  kind: 'freq',   unit: 'HZ', reader: '11007624' },
  { key: 'P22', eq: '11138125', mp: '51272749', desc: 'Load',                       kind: 'load',   unit: 'MW', reader: '12000504' },
  { key: 'P23', eq: '11138125', mp: '51272747', desc: 'Current Y',                  kind: 'cur132', unit: 'A',  reader: '12000504' },
  /* [11138126] 63MVA T/F 1 — temperatures
     ★ T84: owner template में WINDING पहले, Oil बाद में (export order) */
  { key: 'P25', eq: '11138126', mp: '51517101', desc: 'T/F Winding temp HV',         kind: 'windtemp', unit: 'GC', reader: '11007624' },
  { key: 'P24', eq: '11138126', mp: '51517107', desc: 'T/F Oil temp.',              kind: 'oiltemp', unit: 'GC', reader: '12000504' },
  /* [11138127] 40MVA T/F 2 — temperatures (T84: Winding पहले) */
  { key: 'P27', eq: '11138127', mp: '51517250', desc: 'T/F Winding temp HV',        kind: 'windtemp', unit: 'GC', reader: '4126_KARM' },
  { key: 'P26', eq: '11138127', mp: '51517256', desc: 'T/F Oil temp.',              kind: 'oiltemp', unit: 'GC', reader: '12000504' },
  /* [11138132] 33kV BUS PT BPH */
  { key: 'P28', eq: '11138132', mp: '51452830', desc: 'Voltage Value on C/R Panel', kind: 'crpanel33', unit: 'V', reader: '4126_KARM' },
  /* [11138134] 33kV I/C-10MVA T/F */
  { key: 'P29', eq: '11138134', mp: '51272808', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P30', eq: '11138134', mp: '51272806', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P31', eq: '11138134', mp: '51272807', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138136] 33kV GAJPUR */
  { key: 'P32', eq: '11138136', mp: '51272848', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P33', eq: '11138136', mp: '51272846', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P34', eq: '11138136', mp: '51272847', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138137] 33kV CAP BNK */
  { key: 'P35', eq: '11138137', mp: '51119353', desc: 'Current B',                   kind: 'cur33', unit: 'A',  reader: '4126_KARM' },
  { key: 'P36', eq: '11138137', mp: '51119351', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '4126_KARM' },
  { key: 'P38', eq: '11138137', mp: '51119346', desc: 'Voltage Y-B',                kind: 'volt33', unit: 'KV', reader: '4126_KARM' },
  { key: 'P37', eq: '11138137', mp: '51119352', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '4126_KARM' },
  /* [11138141] 33kV GOEL */
  { key: 'P39', eq: '11138141', mp: '51272928', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P40', eq: '11138141', mp: '51272926', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P41', eq: '11138141', mp: '51272927', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138142] 33kV BASGAON TEHSIL */
  { key: 'P42', eq: '11138142', mp: '51272948', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P43', eq: '11138142', mp: '51272946', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P44', eq: '11138142', mp: '51272947', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138145] 33kV JACK BUS BAY 1 */
  { key: 'P45', eq: '11138145', mp: '51273008', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '4126_KARM' },
  { key: 'P46', eq: '11138145', mp: '51273006', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '4126_KARM' },
  { key: 'P47', eq: '11138145', mp: '51273007', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '4126_KARM' },
  /* [11138146] 33kV I/C-8MVA T/F */
  { key: 'P48', eq: '11138146', mp: '51273028', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P49', eq: '11138146', mp: '51273026', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P50', eq: '11138146', mp: '51273027', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138148] 33kV UNVAL */
  { key: 'P51', eq: '11138148', mp: '51273068', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P52', eq: '11138148', mp: '51273066', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P53', eq: '11138148', mp: '51273067', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138149] 33kV BASGAON */
  { key: 'P54', eq: '11138149', mp: '51273088', desc: 'Current B',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P55', eq: '11138149', mp: '51273086', desc: 'Current R',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  { key: 'P56', eq: '11138149', mp: '51273087', desc: 'Current Y',                  kind: 'cur33', unit: 'A',  reader: '12000504' },
  /* [11138152] BATTERY & CHARGER — T79 naya point: SPECIFIC GRAVITY
     (conventional battery) — sthir 120, ERP_CONSTANT_DEFAULTS se */
  { key: 'P63', eq: '11138152', mp: '52343784', desc: 'SPECIFIC GRAVITY(CONVENTIONAL BATTERY)', kind: 'sg', unit: 'NO', reader: '11007624' },
];

/** key → point lookup */
export const ERP_POINT_BY_KEY = Object.fromEntries(ERP_POINTS.map(p => [p.key, p]));
/** eq num → equipment lookup */
export const ERP_EQ_BY_NUM = Object.fromEntries(ERP_EQUIPMENTS.map(e => [e.num, e]));

/** Points grouped by equipment, in template order (for the UI). */
export function erpPointsByEquipment() {
  const out = [];
  for (const eq of ERP_EQUIPMENTS) {
    const pts = ERP_POINTS.filter(p => p.eq === eq.num);
    if (pts.length) out.push({ eq, points: pts });
  }
  return out;
}

/* ------------------------------------------------------------
   2b. ★ CANONICAL READING MODEL (owner directive 20-Sep-2026)
   ------------------------------------------------------------
   Analysis of the owner's 6 filled SAP files (288 readings ×
   48 value-rows) proved the 60-point grid is really only ~20
   DISTINCT readings per hour:

     • R = Y = B for EVERY equipment, EVERY hour (585/585 groups,
       zero mismatches) — the sheet carries ONE current per bay.
     • GOLA-V / BARAHUWA-V / TBC-V / C-R-PANEL are the SAME 132kV
       bus voltage (45/45 groups identical).
     • CAP-BNK-V / 33kV-C-R-PANEL are the SAME 33kV bus voltage.
     • DC +ve-to-E = DC −ve-to-E (45/45).
     • 13 MPs are ABSOLUTE constants (see ERP_CONSTANT_DEFAULTS):
       बरहुआ/TBC/JACK currents 0, frequencies 50, DCDB current 3,
       battery-charger load current 5 — never change, the owner
       says "बिना बदले repeat कर दी गई हैं".

   So the AI reads only the 20 canonical values (picking the
   CLEAREST-written phase cell), and expandCanonicalReadings()
   stamps them into every P-key they feed. Constants are filled
   by code, never by the AI — faster, and one less thing to
   misread.
   ------------------------------------------------------------ */

/**
 * The 20 canonical readings the AI must read per hour.
 *  - key   : short semantic key used in the OCR JSON
 *  - hint  : Hindi + English bay/parameter description (prompt)
 *  - kind  : range class (ERP_KIND_RANGES)
 *  - fill  : P-keys this one value stamps into
 * ORDER = the PHYSICAL left→right column order on the paper sheet
 * (live-validated 20-Sep-2026: a random-order list made the model
 * shift values one bay to the wrong key; sheet-order anchoring
 * keeps the column mapping straight).
 */
export const ERP_CANONICAL_READINGS = [
  { key: 'CUR_GOLA',    hint: '132kV गोला (GOLA) bay करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें (sheet का सबसे बाएँ bay) — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0', kind: 'cur132', fill: ['P01'], phaseSpread: ['P02', 'P04'] },
  /* ★ T80 (owner rule 05-Oct-2026): 132kV bus के तीनों फेज़ (R/Y/B
     C/R-Panel) कभी भरसब एक value नहीं — R PH (P13) sheet की पढ़ी हुई
     value, बाकी दो फेज़ (YPH P61 / BPH P62) उसी से ±1 volt random।
     ★ T85 (owner rule 07-Oct-2026): line-voltages (P03 गोला / P08 बरहुआ /
     P12 TBC "Voltage Y-B") भी अब exact clone नहीं — anchor से ±1; और हर
     CUR_* तिकड़ी में भी R/Y/B सामाम नहीं (anchor पहला P-key = exact,
     बाक़ी दो फेज़ ±1)। Offsets अब कभी 0 नहीं — तीनों फेज़ कभी एक साथ
     बिल्कुल बराबर नहीं दिखेंगे। */
  { key: 'V132',        hint: '132kV bus वोल्टेज — गोला/बरहुआ/TBC के V sub-cell या 132kV C/R panel पर (चारों जगह एक ही value)',            kind: 'volt132', fill: ['P13'], phaseSpread: ['P03', 'P08', 'P12', 'P61', 'P62'] },
  { key: 'CUR_TF1',     hint: '132kV I/C 63MVA T/F-1 करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें (गोला के बाद वाला transformer bay) — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                            kind: 'cur132', fill: ['P14'], phaseSpread: ['P15', 'P18'] },
  { key: 'LOAD_TF1',    hint: '63MVA T/F-1 का लोड MW — फोटो के अपने MW बॉक्स से दशमलव के साथ जैसा लिखा है वैसा पढ़ें, गोल न करें', kind: 'load', fill: ['P17'] },
  { key: 'CUR_TF2',     hint: '132kV I/C 40MVA T/F-2 करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                                                                 kind: 'cur132', fill: ['P19'], phaseSpread: ['P20', 'P23'] },
  { key: 'LOAD_TF2',    hint: '40MVA T/F-2 का लोड MW — दशमलव के साथ जैसा लिखा है वैसा ही पढ़ें (8.9, 5.5 जैसा — गोल न करें)',                    kind: 'load',   fill: ['P22'] },
  { key: 'OIL_TF1',     hint: '63MVA T/F-1 Oil (तेल) temperature — Current B के ठीक बाद वाला sub-column (MW से पहले), 25–65',                                                                               kind: 'oiltemp', fill: ['P24'] },
  { key: 'WIND_TF1',    hint: '63MVA T/F-1 Winding (कुंडली) temperature — TAP के ठीक बाद वाला पहला sub-column, 25–65',                                                                            kind: 'windtemp', fill: ['P25'] },
  { key: 'OIL_TF2',     hint: '40MVA T/F-2 Oil (तेल) temperature — Current B के ठीक बाद वाला sub-column (MW से पहले), 25–65',                                                                                kind: 'oiltemp', fill: ['P26'] },
  { key: 'WIND_TF2',    hint: '40MVA T/F-2 Winding (कुंडली) temperature — TAP के ठीक बाद वाला पहला sub-column, 25–65',                                                                            kind: 'windtemp', fill: ['P27'] },
  /* ★ TIER64: TF block का अपना 33kV V sub-column — position से पढ़वाना,
     identity (तेल vs कुंडली vs voltage) resolveTempTrio स deterministically
     तय होती है — printed Hindi sub-header पर भरोसा बंद (वह पढ़ा नहीं जाता)। */
  { key: 'V33_TF1',     hint: '63MVA T/F-1 का 33kV वोल्टेज — winding के बाद, Current R से पहले वाला sub-column (≈33–35)', kind: 'volt33', fill: [] },
  { key: 'V33_TF2',     hint: '40MVA T/F-2 का 33kV वोल्टेज — winding के बाद, Current R से पहले वाला sub-column (≈33–35)',                       kind: 'volt33', fill: [] },
  { key: 'V33',         hint: '33kV bus वोल्टेज — 63MVA T/F-1 block का voltage sub-column (V33_TF1 जैसी ही value, ≈33–35)',                      kind: 'volt33',  fill: ['P28', 'P38'] },
  { key: 'CUR_TFI',     hint: '33kV I/C 10MVA T/F-I करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें (GOEL के बाद, T/F-II से पहले वाला group) — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                              kind: 'cur33',  fill: ['P29'], phaseSpread: ['P30', 'P31'] },
  { key: 'CUR_GAJPUR',  hint: '33kV गजपुर (GAJPUR) फीडर करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                                                            kind: 'cur33',  fill: ['P32'], phaseSpread: ['P33', 'P34'] },
  { key: 'CUR_CAP',     hint: '33kV कैपासिटर बैंक (CAP BNK) करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                                                        kind: 'cur33',  fill: ['P35'], phaseSpread: ['P36', 'P37'] },
  { key: 'CUR_GOEL',    hint: '33kV गोयल (GOYAL/GOEL) फीडर करंट R|Y|B — Jack Bus-I के ठीक बाद वाला block — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                                                         kind: 'cur33',  fill: ['P39'], phaseSpread: ['P40', 'P41'] },
  { key: 'CUR_TEHSIL',  hint: '33kV बाँसगाँव तहसील (TEHSIL) फीडर करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें (Bansgaon feeder के बाद, Gramin से पहले) — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                          kind: 'cur33',  fill: ['P42'], phaseSpread: ['P43', 'P44'] },
  { key: 'CUR_TFII',    hint: '33kV I/C 10MVA T/F-II करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें (T/F-I के बाद, CAP BNK से पहले) — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                                             kind: 'cur33',  fill: ['P48'], phaseSpread: ['P49', 'P50'] },
  { key: 'CUR_UNVAL',   hint: '33kV उंवाल (UNVAL) फीडर करंट — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                                                              kind: 'cur33',  fill: ['P51'], phaseSpread: ['P52', 'P53'] },
  { key: 'CUR_BASGAON', hint: '33kV बाँसगाँव ग्रामीण (BANSGAON GRAMIN) फीडर करंट R|Y|B — Tehsil के बाद वाला block (खाली “बाँसगाँव फीडर” column नहीं) — पहले Y पढ़ें; संदेह हो तो इसी घंटे और उपकरण के R/Y/B जाँचें — cell में B/D, S/D, TRIP जैसा word लिखा हो तो 0',                   kind: 'cur33',  fill: ['P54'], phaseSpread: ['P55', 'P56'] },
  { key: 'DCV',         hint: '110V DC बैटरी का +ve/−ve to earth वोल्टेज — दोनों legs एक ही value (≈60)। रोकें: पूरी battery का कुल 120V यहाँ कभी नहीं लिखना — हर leg≈60 ही चाहिए',   kind: 'dcv',    fill: [] },
  /* T79: DC points (P57-P60) SAP se hat gaye — DCV padhai review/
     cross-check ke liye rehti hai, par kisi P-key me stamp nahi
     hoti (export me jaati hi nahi). */
];

/** key → canonical def */
export const ERP_CANONICAL_BY_KEY = Object.fromEntries(
  [...ERP_CANONICAL_READINGS,
    // The rightmost MVA boxes exist on paper. SAP exposes only the MW points.
    ...[1, 2].map(tf => ({key: `MVA_TF${tf}`, kind: 'mva', fill: [],
      hint: `${tf === 1 ? 63 : 40} MVA T/F · मूल लॉगशीट के MW के दाईं ओर वाला MVA`})),
  ].map(r => [r.key, r]),
);

/** every P-key covered by the canonical set (47 of 60).
 *  ★ T80: phaseSpread keys (YPH/BPH) भी इसी set में गिनते हैं —
 *  value अलग रखते हैं, coverage एक ही रहती है। */
export const ERP_CANONICAL_FILLED = new Set(
  ERP_CANONICAL_READINGS.flatMap(r => [...r.fill, ...(r.phaseSpread || [])]),
);

/* ── ★ T80 — 132kV PHASE-VOLTAGE SPREAD (owner rule 05-Oct-2026) ──
   "अगर किसी फेज़ (R, Y या B) का वोल्टेज 136 या 135 है तो बाकी दो
   फेज़ का वोल्टेज 1 volt कम या ज़्यादा (137/135/134/136) रखा जाए —
   ये परिवर्तन RANDOM हो। कोई deterministic '+1 ही लिखना है' नियम नहीं
   (R=134 हो तो Y/B को 135 ही नहीं — 133/134/135 कुछ भी)।"
   → sheet से पढ़ी value R PH (anchor) पर बरसब रहती है; YPH/BPH को
   anchor + random(-1..+1) मिलता है — हर फेज़ स्वतंत्र। */
const PHASE_SPREAD_OFFSETS = [-1, 0, 1];

/** ★ T80: एक random offset — -1, 0 या +1 (uniform). */
export function randomPhaseOffset() {
  return PHASE_SPREAD_OFFSETS[Math.floor(Math.random() * 3)];
}

/** ★ T85: NON-ZERO random offset — -1 या +1 (50/50)। offset 0 आता तो
 * फेज़ anchor के बराबर ही रह जाती → "सारे फेज़ सामान दिख रहे हैं" वाली
 * शिकायत लौट आती। इसलिए T85 से हर spread offset non-zero रहेगा। */
export function randomNonZeroPhaseOffset() {
  return Math.random() < 0.5 ? -1 : 1;
}

/* ── ★ T86 — CURRENT PHASE-SPREAD ±3-4 (owner rule 07-Oct-2026):
   "हम logsheet में मैक्सिमम लोड (जो तीनो फेज में सबसे ज्यादा होता है वही)
   लिखते हैं तीनो फेज में (चाहे वह 132KV फीडर हो या 33KV फीडर) लेकिन
   ERP में अपलोड करते समय हमें ±3 से 4 amp वेरिएशन/phase rule लगना
   चाहिए क्योंकि रियल में तीनो फेजों का लोड बराबर नहीं होता है।"
   → anchor (logsheet का max) EXACT रहता है; बाक़ी दो फेज़ anchor ±3
   या ±4 (random दिशा, हर फेज़ स्वतंत्र) पाते हैं। Result कभी 1 से
   नीचे नहीं जाता (0 = dead-line बन जाता, ग़लत संकेत)। ── */
const CURRENT_SPREAD_OFFSETS = [-4, -3, 3, 4];

/** ★ T85/T86: anchor से नई value — एक फेज़-key के लिए (हर call स्वतंत्र
 * random)। kind के हिसाब से guard:
 *  - volt132 / crpanel: anchor integer 100..200, offset ±1 non-zero (T80/T85)
 *  - cur132 / cur33 (★T86): anchor >= 3, offset ±3 या ±4 — result >= 1;
 *    decimal anchor की दशमलव-जगहें बरक़रार ("5.50" → "2.50"/"9.50")
 * Guard fail → null (spread नहीं, जो value है वही रहे — ERP में ग़लत
 * value बनाने से बेहतर)। */
export function spreadPhaseValue(anchorRaw,kind='volt132') { return Number(anchorRaw)===0?null:randomPhaseCompanion(anchorRaw,kind); }

/** ★ T85 legacy-compat (T80 API): y/b दोनों फेज़ की नई values — अब
 * हर फेज़ स्वतंत्र NON-ZERO offset के साथ (तीनों कभी सामान नहीं)। */
export function spreadPhaseVoltages(anchorRaw) {
  const n = Number(String(anchorRaw ?? '').trim());
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 100 || n > 200) return null;
  return {
    y: String(n + randomNonZeroPhaseOffset()),
    b: String(n + randomNonZeroPhaseOffset()),
  };
}

/** ★ T86: क्या यह value anchor के spread-window में है? (repair-pass
 * का फ़ैसला — बाहर/equal हो तो ही नया random spread लगता है)।
 * volt132/crpanel → ±1 (T80/T85), cur132/cur33 → ±4 (T86 का ±3-4)। */
export function withinPhaseSpread(anchorRaw, vRaw, kind = 'volt132') {
  const a = Number(String(anchorRaw ?? '').trim());
  const v = Number(String(vRaw ?? '').trim());
  if (!Number.isFinite(a) || !Number.isFinite(v)) return false;
  const tol = phaseEstimateTolerance(kind);
  return Math.abs(a - v) <= tol;
}

/**
 * The 13 never-changing points (proven across all 6 owner files,
 * 48 readings each) — filled by CODE, never read by the AI.
 * The operator can still override them in the review grid.
 */
export const ERP_CONSTANT_DEFAULTS = {
  P05: '0',   // बरहुआ Current B
  P06: '0',   // बरहुआ Current R
  P09: '0',   // बरहुआ Current Y
  P16: '50',  // 63MVA T/F-1 I/C Frequency
  P21: '50',  // 40MVA T/F-2 I/C Frequency
  P45: '0',   // JACK BUS Current B
  P46: '0',   // JACK BUS Current R
  P47: '0',   // JACK BUS Current Y
  /* ★ T79: SAP का नया point — conventional battery की SPECIFIC
     GRAVITY, owner की sheet में सदा 120 */
  P63: '120', // SPECIFIC GRAVITY(CONVENTIONAL BATTERY)
};

/**
 * Stamp the constant defaults into a PLAIN-VALUES grid — only for
 * hours that already carry at least one real value (an empty sheet
 * row must NOT sprout battery-only readings in the SAP file).
 * Existing values are never touched. Pure function (tests pin it).
 */
export function withErpConstants(valuesGrid) {
  const out = {};
  for (const [h, row] of Object.entries(valuesGrid || {})) {
    const src = row || {};
    const hasAny = Object.values(src).some(v => v !== '' && v !== null && v !== undefined);
    out[h] = { ...src };
    if (!hasAny) continue;
    for (const [k, v] of Object.entries(ERP_CONSTANT_DEFAULTS)) {
      if (out[h][k] === undefined || out[h][k] === '' || out[h][k] === null) out[h][k] = v;
    }
  }
  return out;
}

/* ------------------------------------------------------------
   2z. ★ TIER69 — ZERO-WORD RULE (owner directive 30-Sep-2026):
   "R Y या B फिल्ड में कोई भी word जैसे B/D, S/D या TRIP लिखा हो
   तो वह जीरो लिखा जाए" — जब operator किसी bay/feeder के करंट
   column में अंक की जगह कोई word लिख देता है (B/D = break-down,
   S/D = shut-down, TRIP …) तो वह bay बिजली से कटा हुआ है — ERP
   upload में उसकी करंट 0 ही जाएगी। यह rule केवल करंट (R|Y|B)
   fields पर लागू; voltage/temp/फ्रीक्वेंसी पर नहीं (वहाँ अंक
   न मिले तो चेतावनी मिलती है, चुपचाप 0 नहीं)।
   ------------------------------------------------------------ */

/** The current (R|Y|B) P-keys — the fields the owner's rule covers. */
export function erpEstimateRemark(cell){
 const t=cell?.temperatureEstimate;
 const approval=cell?.operatorApproval?'Operator approved':'';
 const estimate=t?`Estimated from ${t.referenceKey}=${t.referenceValue}C (${t.delta>=0?'+':''}${t.delta}C; station rule)`:cell?.estimated?`Estimated from ${cell.referencePhase||'reference'} phase (+/-${cell.phaseEstimateTolerance||1})`:'';
 const marker=cell?.zeroMarker?`Photographed marker ${cell.zeroMarker} = 0`:'';
 return [estimate,marker,approval].filter(Boolean).join('; ');
}
export const ERP_CURRENT_POINT_KEYS = new Set(
  ERP_POINTS.filter(p => p.kind === 'cur132' || p.kind === 'cur33').map(p => p.key),
);

/** ★ TIER69: करंट-किस्म canonical keys (OCR word→0 mapping के लिए)। */
export const ERP_ZERO_WORD_CANON_KEYS = new Set(
  ERP_CANONICAL_READINGS.filter(r => r.kind === 'cur132' || r.kind === 'cur33').map(r => r.key),
);

/** point → "33kV GOEL — Current B" (report/log label) */
export function erpPointLabel(p) {
  const eq = ERP_EQ_BY_NUM[p && p.eq];
  return `${(eq && eq.desc) || (p && p.eq) || ''} — ${p ? p.desc : ''}`.trim();
}

/** Is this handwritten value a ZERO-WORD (B/D, S/D, TRIP, NIL, OFF,
 * ट्रिप …)? अंक कभी नहीं; digit-garbage ("8D", "TR1P") भी नहीं —
 * केवल साफ़ बोले जाने वाले words ही 0 बनते हैं। "-ON-"/"-"/"ON"
 * भी यहीं पकड़े जाते हैं (RULE 1 का वही मतलब)। */
export function isErpZeroWord(raw) {
  const s = String(raw == null ? '' : raw).trim().replace(/[\u2010-\u2015\u2212\ufe58\ufe63\uff0d]/g,'-');
  if (!s) return false;
  if (/^(?:missing|unread(?:able)?|unclear|unknown|uncertain|blank|null|undefined|none|illegible|not[ _-]?(?:read|clear)|अस्पष्ट|खाली)$/i.test(s)) return false;
  if (/\d/.test(s) && /^-?[\d.,]+$/.test(s)) return false;       // अंक/decimal/comma
  if (/[०-९]/.test(s) && /^[०-९.,\s-]+$/.test(s)) return false; // देवनागरी अंक
  const u = s.toUpperCase();
  if (/^[-\u2013\u2014.\s]*ON[-\u2013\u2014.\s]*$/.test(u)) return true; // ON/-ON-
  if (/^[-\s]+$/.test(s)) return true;                       // explicit dash; a decimal dot/slash alone is not zero
  const c = u.replace(/[\s\u2215\/\-\u2013\u2014._]/g, ''); // B/D→BD, T-R-I-P→TRIP
  if (/^[A-Za-z\u0900-\u097f][A-Za-z\u0900-\u097f\s/._-]*$/.test(s)) return true; // Owner: a clearly transcribed word in a current box means zero.
  return new Set([
    'BD', 'SD', 'TR', 'TRI', 'TRIP', 'TRIPPED', 'TRIPE', 'TRIPED', 'TRIPP',
    'NIL', 'OFF', 'DOWN', 'BREAK', 'BREAKE', 'BREAKDOWN', 'BDOWN',
    'SHUT', 'SHUTDOWN', 'ZERO', 'TRIPON', 'TRIPOFF', 'ISOLATED', 'CUT', 'BROKEN',
  ]).has(c) || [
    'ट्रिप', 'ट्रिप्ड', 'ट्रीप', 'ब्रेकडाउन', 'शटडाउन', 'शट',
    'बंद', 'बीडी', 'एसडी', 'टीआर', 'कटे',
  ].includes(s.replace(/[\s\u2215\/\-\u2013\u2014._]/g, ''));
}

// The station's explicit outage/dash convention applies to measured current
// and MW load. A missing answer is never a marker; temperatures/kV still need
// their actual numeric reading or an explicit operator correction.
export function erpZeroMarker(raw,key){
 const kind=ERP_CANONICAL_BY_KEY[key]?.kind;
 if(kind==='mva')return /^\s*(?:[-–—]+|-?ON-?|OFF|TRIP(?:PED)?|[BS]\s*\/\s*D)\s*$/i.test(String(raw??''))?String(raw).trim():'';
 return (/^cur/.test(kind||'')||kind==='load')&&isErpZeroWord(raw)?String(raw).trim().replace(/\s+/g,' ').slice(0,40):'';
}

/**
 * ★ TIER69 — review-grid sanitizer: करंट (R|Y|B) cells में लिखे
 * zero-words को {v:'0', s:'fix', alt:word} बना देता है — operator
 * को ⭕ से पुराना word वापस मिलता है, और grid में जो दिखता है वही
 * ERP फ़ाइल में जाता है। Pure function. Returns { grid, conversions }।
 */
export function sanitizeGridZeroWords(cellsGrid) {
  const conversions = [];
  const out = {};
  for (const [hk, row] of Object.entries(cellsGrid || {})) {
    const nRow = { ...(row || {}) };
    for (const [pk, cell] of Object.entries(row || {})) {
      if (!ERP_CURRENT_POINT_KEYS.has(pk)) continue;
      if(cell?.zeroMarker&&String(cell.v)==='0'){conversions.push({hour:Number(hk),key:pk,label:erpPointLabel(ERP_POINT_BY_KEY[pk]),word:cell.zeroMarker});continue;}
      const raw = String(cell&&typeof cell==='object'?cell.v??'':cell??'').trim();
      if (!raw || (/\d/.test(raw) && /^-?[\d.,]+$/.test(raw))) continue;
      if (!isErpZeroWord(raw)) continue;
      nRow[pk] = { ...(cell || {}), v: '0', s: 'fix', alt: raw };
      conversions.push({ hour: Number(hk), key: pk, label: erpPointLabel(ERP_POINT_BY_KEY[pk]), word: raw });
    }
    for(const field of ERP_CANONICAL_READINGS.filter(f=>/^cur/.test(f.kind))){
      const keys=[...(field.fill||[]),...(field.phaseSpread||[])],marker=keys.map(k=>row?.[k]).find(c=>isErpZeroWord(typeof c==='object'?c?.v:c));
      if(!marker)continue;const raw=String(typeof marker==='object'?marker.v:marker);
      for(const key of keys)nRow[key]={...(typeof nRow[key]==='object'?nRow[key]:{}),v:'0',s:'fix',alt:raw,zeroMarker:raw};
    }
    out[hk] = nRow;
  }
  return { grid: out, conversions };
}

/* ------------------------------------------------------------
   3. FORMAT HELPERS — the exact stamps SAP expects
   ------------------------------------------------------------ */

/** ★ T79 (owner Google-Sheet export 02-10-2026): "2026-10-02" →
 *  "10/02/2026" (MM/DD/YYYY, slashes — पहले MM-DD-YYYY dashes थे). */
export function formatErpDate(dateIso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateIso || '').trim());
  if (!m) return String(dateIso || '');
  // Phone SAP test rejected DD/MM as a future date; wire format is MM/DD.
  return `${m[2]}/${m[3]}/${m[1]}`; // SAP wire MM/DD/YYYY, verified from future-date rejection.
}

/** ★ T79 (owner Google-Sheet export 02-10-2026): 24-hour colons —
 *  slot 1 → "01:00:00" … 23 → "23:00:00". Hour 24 (midnight, दिन की
 *  आख़िरी reading) → "00:00:00" — पुराने live-proven "12.00.00 AM"
 *  का ही नया रूप (वही midnight, वही date). Half-hour (peak) slots
 *  अब भी :30 पर: 17.5 → "17:30:00". */
export function formatErpTime(slot) {
  let s = Number(slot);
  if (!Number.isFinite(s)) return String(slot);
  s = ((s % 24) + 24) % 24;
  const h = Math.floor(s);
  const half = (s - h) >= 0.5;
  return `${String(h).padStart(2, '0')}:${half ? '30' : '00'}:00`;
}

/** hour-slot 24 (दिन का आख़िरी midnight reading) का SAP time-stamp। */
export const ERP_DAY_START_TIME = '00:00:00';

/** ★ T84: अब सब के सब 56 points हर घंटे फ़ाइल में जाते हैं — T79 का
 *  dayStart-only P61/P62 (YPH/BPH) hourly हो गए (owner की 24-hour
 *  Excel template में तीनों फेज़ हर hour-block में हैं)। */
export const ERP_HOURLY_POINTS = ERP_POINTS.filter(p => !p.dayStart);

export const ERP_HOURLY_POINT_COUNT = ERP_HOURLY_POINTS.length;

/** ★ T84: dayStart points अब कोई नहीं — पुराने imports न टूटें इसलिए
 *  export बना रहा (हमेशा खाली array)। */
export const ERP_DAY_START_POINTS = ERP_POINTS.filter(p => p.dayStart);

/** slot → display label, 9 → "09:00", 24 → "24:00" (midnight row) */
export function hourLabel(slot) {
  const s = Number(slot) || 0;
  const h = Math.floor(s);
  const half = (s - h) >= 0.5;
  return String(h).padStart(2, '0') + (half ? ':30' : ':00');
}

/** Default working hours of the day-shift sheet (09–16). */
export const DEFAULT_ERP_HOURS = [9, 10, 11, 12, 13, 14, 15, 16];

/* ★ TIER56 (23-Sep-2026, owner directive): full-day sheets run
 *  01:00 → 24:00 — slot 24 is the sheet's LAST row, the midnight
 *  reading at the END of the day (SAP time "12.00.00 AM"). The old
 *  00:00-based slot-0 system and the peak-hours (:30 half-hourly)
 *  machinery are RETIRED — hours are whole 1..24, nothing else. */
export const FULL_DAY_HOURS = Array.from({ length: 24 }, (_, i) => i + 1);

/**
 * Build the SAP upload filename in the station's established style,
 * now WITH the date so the operator never has to rename before
 * sharing/uploading (owner directive 20-Sep-2026):
 *   "LOGSHEET KAURIRAM 09 TO 16 HURS 19-09-2026.txt"
 * h1/h2 = 24h ints (first and last reading hour).
 */
export function erpFilename(dateIso, hours) {
  const hs = (hours || []).slice().sort((a, b) => a - b).map(Number);
  /* ★ T90: filename अब DD-MM-YYYY (station की स्थापित convention —
     "19-09-2026" style) — पहले MM-DD बनाता था, जिससे नाम "10-05-2026"
     और अंदर की date "05/10/2026" उलटी पढ़ रही थी (दोनों एक ही दिन थे,
     पर महीना उल्टा लगता था)। अब नाम भी वैसे ही पढ़ता है जैसे file का
     date-column (05-10-2026.txt ↔ 05/10/2026)। */
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateIso || '').trim());
  const d = iso ? `${iso[3]}-${iso[2]}-${iso[1]}` : String(dateIso || '');
  const dTxt = /^\d{2}-\d{2}-\d{4}$/.test(d) ? d : String(dateIso || '').replace(/-/g, '');
  if (!hs.length) return `LOGSHEET KAURIRAM ${dTxt || 'UNSORTED'}.txt`;
  // floor() — whole hours only in TIER56 (01 TO 24 for full day),
  // matching the station's "09 TO 16 HURS" naming convention.
  const h1 = String(Math.floor(hs[0])).padStart(2, '0');
  const h2 = String(Math.floor(hs[hs.length - 1])).padStart(2, '0');
  return `LOGSHEET KAURIRAM ${h1} TO ${h2} HURS${dTxt ? ` ${dTxt}` : ''}.txt`;
}

/* ------------------------------------------------------------
   4. THE TEXT BUILDER — tab-delimited SAP upload rows
   ------------------------------------------------------------ */

/** Header row — EXACT text from the owner's file (spelling quirks kept). */
export const ERP_HEADER = [
  'Equipment Number',
  'Description of technical object',
  'Installed Functional Location Desc.',
  'Measuring Point',
  'Description of Measuring Point',
  'Date of Measurement Format : (MM/DD/YYYY',
  'Time of Measurement: (HH:MM:SS) AM/PM',
  'Measurement Reading',
  'Measurement Range Unit',
  'Reading in Text (Eg: Silica Gel Reading)',
  'Remarks ( If any)',
  'Reading taken by',
].join('\t');

/** Cell value → text ("96", "137.5", "" for empty). Numbers keep
 *  their literal digits — no re-formatting (a typed 96.0 stays 96.0). */
function readingValue(cell) {
  return cell && typeof cell === 'object' ? cell.v : cell;
}
function cellValue(v) {
  v = readingValue(v);
  if (v === null || v === undefined) return '';
  const s = String(v).trim();
  if (!s || s.toLowerCase() === 'null') return '';
  // strip stray commas typed while entering thousands
  const c = s.replace(/,/g, '');
  return /^-?\d+(\.\d+)?$/.test(c) ? c : s;
}

/** ★ T79 (owner Google-Sheet export 02-10-2026): SAP file में reading
 *  हमेशा 2 decimals में — 125 → "125.00", 137.5 → "137.50" (owner की
 *  अपनी export "125.00" जैसी दिखती है)। Non-numeric word वैसा ही जाता
 *  है (upstream zero-word/wordWarn परतें पहले ही संभाल चुकी होती हैं)। */
function formatErpReading(v) {
  const n = Number(v);
  if (v !== '' && v !== null && v !== undefined && Number.isFinite(n) &&
      /^-?\d+(\.\d+)?$/.test(String(v).replace(/,/g, ''))) {
    return n.toFixed(2);
  }
  return v;
}

/**
 * Build the full tab-delimited upload text.
 *
 * @param {string} dateIso  'YYYY-MM-DD'
 * @param {Object} grid     { hour: { P01: 96, P02: null, ... } }
 *                          — hours can be numbers or strings, keys
 *                            must be P-keys from ERP_POINTS
 * @param {Object} [opts]
 *   hours   : ordered hour list to export (default: sorted grid keys)
 *   readers : overrides { P01: '11007624' } for "Reading taken by"
 *   includeEmptyHours : keep rows for hours with NO values (default
 *             false — hours whose cells are ALL empty are skipped)
 * @returns {{ text: string, rowCount: number, hourCount: number,
 *             skippedHours: number[] }}
 */
/* ★ TIER76 helpers (buildErpText) */
/* ★ T76 का Load-MW integer truncation (13.1 → 13) T79 में RETIRED —
   owner की नई Google-Sheet export में Load भी 2 decimals ("17.00")
   में जाता है; formatErpReading वही रूप देता है। t76Finish अब
   pass-through है — line-terminator/CRLF जॉइन वही रहता है। */
function t76Finish(lines) {
  return lines;
}
function t76Incomplete(lines, hours) {
  const per = {};
  for (const ln of lines) {
    const c = ln.split('\t');
    if (c.length < 8 || !/^\d+$/.test(c[3])) continue; // header / blank
    per[c[6]] = (per[c[6]] || 0) + 1;
  }
  /* ★ T84: हर time-bucket में अब सारे 56 points जाते हैं (YPH/BPH भी
     hourly — owner की 24-hour template)। Hour 24 का '00:00:00' भी वैसा
     ही 56-rows bucket है। hours न मिले तो strict-check skip। */
  if (!Array.isArray(hours) || !hours.length) return [];
  /* ★ T84: हर bucket में अब सब 56 (YPH/BPH भी hourly) — कोई +2 नहीं */
  const want = {};
  for (const h of hours) {
    const tm = formatErpTime(Number(h));
    want[tm] = (want[tm] || 0) + ERP_HOURLY_POINT_COUNT;
  }
  return Object.entries(per)
    .filter(([time, n]) => n !== (want[time] || 0))
    .map(([time, n]) => ({ time, rows: n, expected: want[time] || 0 }));
}

/** ★ TIER54/TIER55 (owner-approved): NUMERIC reader IDs land in SAP
 *  as EXACTLY 8 digits — pad-start with 0 ("1200050" → "12000504"),
 *  truncate anything longer, strip non-digits.
 *  ★ T79 (05-Oct-2026): SAP की नई सूची में कुछ readers LOGIN-NAME style
 *  हैं ("4126_KARM") — ऐसे alphanumeric IDs ज्यों-के-त्यों जाते हैं
 *  (owner की sheet में यही लिखा है); सिर्फ़ pure-digit IDs पर
 *  8-digit नियम चलता है। Empty stays empty. */
export function normalizeErpReaderId(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  /* letters हैं (login-name style "4126_KARM") → ज्यों-का-त्यों;
     सिर्फ़ digits/dashes वाले ("1200-0504") → पुराना strip+pad नियम */
  if (/[A-Za-z]/.test(s)) return s;
  const digits = s.replace(/\D/g, '');
  if (!digits) return '';
  return digits.slice(0, 8).padStart(8, '0');
}

/* ★ TIER77: requested hours that produced ZERO rows are flagged too
   (a fully failed OCR part used to stay silent). */
function t77Incomplete(lines, hours) {
  const out = t76Incomplete(lines, hours);
  if (Array.isArray(hours)) {
    const seen = new Set(out.map(o => o.time));
    const present = new Set();
    for (const ln of lines) { const c = ln.split('\t'); if (c.length >= 8 && /^\d+$/.test(c[3])) present.add(c[6]); }
    for (const h of hours) {
      const tm = formatErpTime(h);
      if (!present.has(tm) && !seen.has(tm)) out.push({ time: tm, rows: 0, expected: ERP_HOURLY_POINT_COUNT });
    }
  }
  return out;
}

export function buildErpText(dateIso, grid, opts = {}) {
  const gridHours = Object.keys(grid || {})
    .map(Number)
    .filter(h => Number.isFinite(h));

  const hours = (opts.hours && opts.hours.length
    ? opts.hours.map(Number)
    : gridHours
  ).filter(h => Number.isFinite(h)).sort((a, b) => a - b);

  const reviewGrid=opts.provenance||grid||{};
  const unverifiedZeros=hours.flatMap(h=>Object.entries(reviewGrid[h]||reviewGrid[String(h)]||{})
    .filter(([,cell])=>cell?.s==='numeric-zero-review')
    .map(([key])=>`${hourLabel(h)} · ${ERP_POINT_BY_KEY[key]?.desc||key}`));
  if(unverifiedZeros.length)throw Error(`8/0 की फोटो से पुष्टि बाकी है: ${unverifiedZeros.slice(0,3).join(' · ')}${unverifiedZeros.length>3?` · और ${unverifiedZeros.length-3} खाने`:''}। सही अंक ग्रिड में भरें; तब तक यह फ़ाइल नहीं बनेगी।`);

  assertErpCurrentLimit(grid,ERP_POINTS,hours);
  const zeroed = sanitizeGridZeroWords(grid);grid = zeroed.grid;
  const dateTxt = formatErpDate(dateIso);
  const readers = opts.readers || {};
  const lines = [ERP_HEADER];
  let rowCount = 0;
  const skippedHours = [];
  /* ★ T84: सारे 56 points हर घंटे rows बनाते हैं — कोई dayStart
     splice नहीं (owner template: तीनों फेज़ हर hour-block में)। */
  /* ★ TIER69 upload-report data: word→0 conversions, per-hour
     filled counts, non-numeric survivors (चेतावनी के लिए) */
  const conversions = [...zeroed.conversions];
  const wordWarn = [];
  const perHour = {};
  /* ★ TIER72: तापमान reconcile — final guard (word→0 की तरह
     पूरी फ़ाइल बनने से पहले एक बार पक्का) */
  const tempFixes = reconcileErpTemps(grid, hours, opts.provenance);
  const finalTempMetadata = Object.fromEntries(tempFixes.map(f => [`${f.hour}:${f.key}`, {temperatureEstimate:f.estimate,estimated:true}]));

  for (const h of hours) {
    const cells = (grid && grid[h]) || (grid && grid[String(h)]) || {};
    const powerCell = key => opts.provenance?.[h]?.[key] || cells[key];
    const powerText = key => normalizeErpPowerText(readingValue(cells[key]));
    if (transformerLoadRatioIssue(powerText('P17'),powerText('P22')) &&
        !['P17','P22'].every(key => powerCell(key)?.s === 'manual' || powerCell(key)?.operatorApproval)) {
      throw Error(`${hourLabel(h)} · 63/40 MVA ट्रांसफॉर्मरों के MW का अनुपात सामान्य सीमा से बाहर है। दोनों MW फोटो से अलग-अलग पुष्टि करें।`);
    }
    const values = ERP_HOURLY_POINTS.map(p => {
      const original = cells[p.key];
      let v = cellValue(original);
      if (p.kind === 'load' && v !== '') {
        const raw = readingValue(original);
        const load = normalizeErpPowerText(raw);
        const limit = transformerPowerReviewLimit(p.key);
        const review = opts.provenance?.[h]?.[p.key] || original;
        const explicitlyChecked=review?.s === 'manual' || !!review?.operatorApproval;
        if (!load || (Number(load) > limit && !explicitlyChecked) || (Number(load)>0&&!load.includes('.')&&!explicitlyChecked)) {
          throw Error(`${hourLabel(h)} · ${limit} MVA T/F · ${raw} MW की फोटो से पुष्टि करें और MW बॉक्स में सही रीडिंग भरें।`);
        }
        v = load;
      }
      if (v !== '' && ERP_CURRENT_POINT_KEYS.has(p.key) && isErpZeroWord(v)) {
        /* owner rule: करंट field का word (B/D, S/D, TRIP…) → 0 */
        conversions.push({ hour: h, key: p.key, label: erpPointLabel(p), word: v });
        v = '0';
      } else if (v !== '' && !/^-?[\d.,]+$/.test(v)) {
        /* गैर-करंट field में अंक नहीं — SAP की reading-line में दिक्कत
           हो सकती है; report में चेतावनी (चुपचाप नहीं बदलते) */
        wordWarn.push({ hour: h, key: p.key, label: erpPointLabel(p), val: v });
      }
      return { p, v };
    });
    const filled = values.filter(x => x.v !== '');
    perHour[h] = filled.length;
    if (!filled.length) {
      if (opts.includeEmptyHours) {
        // hour header row set with zero readings → nothing to stamp
        skippedHours.push(h);
      } else {
        skippedHours.push(h);
      }
      continue;
    }
    for (const { p, v } of values) {
      if (v === '') continue; // blank cells never produce rows
      const eq = ERP_EQ_BY_NUM[p.eq];
      const reader = normalizeErpReaderId(readers[p.key] !== undefined ? readers[p.key] : (p.reader || ''));
      lines.push([
        eq.num,
        eq.desc,
        eq.floc,
        p.mp,
        p.desc,
        dateTxt,
        formatErpTime(h),
        formatErpReading(v),      // ★ T79: हमेशा 2 decimals
        p.unit || '',             // ★ T79: Measurement Range Unit वापस
        '',   // Reading in Text
        // SAP must receive no operator/internal OCR commentary.  Keep the
        // provenance available to the local review UI and non-SAP exports,
        // but never put it in the measuring-value upload's Remarks column.
        opts.sapLegacy
          ? ''
          : erpEstimateRemark(finalTempMetadata[`${h}:${p.key}`] || opts.provenance?.[h]?.[p.key]),
        cellValue(reader),
      ].join('\t'));
      rowCount++;
    }
  }

  return {
    /* ★ TIER76 + T79: CRLF line endings, Load MW integer (13.1 → 13),
       और हर time-bucket की per-bucket rows की जाँच (54 hourly + 2
       day-start) */
    text: opts.sapLegacy ? toSapWebguiText(t76Finish(lines).join('\r\n') + '\r\n') : t76Finish(lines).join('\r\n') + '\r\n',
    incompleteHours: t77Incomplete(lines, hours),
    rowCount,
    /* ★ TIER69: upload log/report का data */
    conversions,
    wordWarn,
    tempFixes,
    perHour,
    hourCount: hours.filter(h => {
      const cells = (grid && (grid[h] || grid[String(h)])) || {};
      return ERP_HOURLY_POINTS.some(p => cellValue(cells[p.key]) !== '');
    }).length,
    skippedHours,
  };
}

// The live ZPM text uploader uses the station's proven 11-column wire
// format. The spreadsheet/reference format remains a separate 12-column
// round-trip representation. Convert values, never alter measured numbers.
export function toSapWebguiText(text){
 assertErpTextCurrentLimit(text);
 return String(text).trimEnd().split(/\r?\n/).map((line,index)=>{
  const c=line.split('\t');if(c.length!==12)return line;
  c.splice(8,1); // Measurement Range Unit belongs to the spreadsheet only.
  if(index){c[5]=c[5].replaceAll('/','-');const t=/^(\d{2}):(\d{2}):(\d{2})$/.exec(c[6]);if(t){const h=Number(t[1]);c[6]=`${h%12||12}.${t[2]}.${t[3]} ${h<12?'AM':'PM'}`;}
   if(c[7]!==''&&Number.isFinite(Number(c[7])))c[7]=String(Number(c[7]));}
  return c.join('\t');
 }).join('\r\n')+'\r\n';
}

/** Guard imported/saved TXT as well as freshly built grids. MP identity is
 * stable in both 11- and 12-column SAP layouts. */
export function assertErpTextCurrentLimit(text){
 const points=new Map(ERP_POINTS.filter(p=>p.kind==='cur33').map(p=>[p.mp,p]));
 for(const line of String(text||'').split(/\r?\n/)){
  const c=line.split('\t'),p=points.get(c[3]);
  if(p&&Number(String(c[7]).replace(/,/g,'').replace(/[०-९]/g,d=>'०१२३४५६७८९'.indexOf(d)))>400)throw Error(`400 A से ऊपर ${p.desc} (${p.key}): ${c[7]} A। TXT/SAP अपलोड रोक दिया गया।`);
 }
}

/* ------------------------------------------------------------
   5. SANITY RANGES — handwriting/OCR guard rails
      (WARNINGS only; the review grid flags, never blocks)
   ------------------------------------------------------------ */
export const ERP_KIND_RANGES = {
  volt132:  [105, 155, '132kV वोल्टेज'],
  crpanel:  [100, 160, 'C/R Panel वोल्टेज (132kV)'],
  volt33:   [28, 42, '33kV वोल्टेज'],
  crpanel33:[25, 42, '33kV C/R Panel वोल्टेज'],
  cur132:   [0, 1500, '132kV करंट'],
  cur33:    [0, 400, '33kV करंट'],
  freq:     [48, 52, 'फ्रीक्वेंसी (≈50)'],
  load:     [0, 100, 'लोड (MW/MVA)'],
  mva:      [0, 100, 'ट्रांसफॉर्मर लोड (MVA)'],
  oiltemp:  [15, 65, 'Oil temp (°C)'],   /* ★ TIER72: 65 से ऊपर = गलत पढ़ा (transformer trip हो जाता) */
  windtemp: [15, 65, 'Winding temp (°C)'],
  dcv:      [45, 75, 'DC वोल्टेज (110V बैटरी)'],
  dci:      [0, 100, 'DCDB करंट'],
  chgcur:   [0, 50, 'चार्जर करंट'],
  /* ★ T79: conventional battery की SPECIFIC GRAVITY (owner sheet: सदा 120) */
  sg:       [100, 125, 'Specific Gravity (बैटरी)'],
};

/* ------------------------------------------------------------
   5b. ★ TIER72 — OIL↔WINDING TEMPERATURE RECONCILIATION
   (owner rule 02-Oct-2026): दोनों में से जो तापमान अच्छे से पढा
   जाए, दूसरा उसी से निकाला जाए — 63MVA TF1: रात (21–07) में 2°,
   दिन (08–20) में 3° · 40MVA TF2: रात 3°, दिन 4° का अंतर — पर
   हर slot पर हमेशा एक ही फिक्स अंतर नहीं (±1 बदलता रहे)।
   Owner ground-truth XLSX: तेल हमेशा कुंडली से ऊपर (50/47 …)।
   ------------------------------------------------------------ */
/** owner band: TF1 (63MVA) रात 2 / दिन 3 · TF2 (40MVA) रात 3 / दिन 4 */
export function expectedTempDiff(tf, hour) {
  const day = Number(hour) >= 8 && Number(hour) <= 20;
  if (tf === 'TF2') return day ? 4 : 3;
  return day ? 3 : 2;
}
/** उसी slot के लिए deterministic ±1 variation — हर build पर same */
export function variedTempDiff(tf, hour, anchorVal) {
  const base = expectedTempDiff(tf, hour);
  const a = Number.isFinite(Number(anchorVal)) ? Math.floor(Math.abs(Number(anchorVal))) : 0;
  const seed = (Number(hour) * 7 + a) % 2;
  return base + seed; /* base या base+1 — कभी fix नहीं */
}
/** तापमान पढ़ाता ही असंभव? (70° जैसी OCR गलती — owner sheets में
 *  कभी 65 से ऊपर नहीं; इतना गर्म होता तो transformer trip हो जाता) */
export function implausibleErpTemp(v) {
  const n = Number(v);
  return !Number.isFinite(n) || n > 65 || n < 5;
}
/** oil−wind gap स्वीकार्य? (owner bands + ढील — असली sheets में 1–5) */
export function tempGapOk(tf, hour, gap) {
  const base = expectedTempDiff(tf, hour);
  return gap >= 1 && gap <= base + 2;
}

/** plain-value grid ({hour:{key:val}}) का final guard — buildErpText
 *  के अंदर चलता है (नया scan, पुराना saved set, हाथ से टाइप — सब
 *  cover)। दोनों में से बुरा पढ़ा हुआ अच्छे वाले से derive होता
 *  है; दोनों ही बुरे हों तो कुछ नहीं (चेतावनी पहले की परतें देती
 *  हैं — दोनों गढ़ना खतरनाक है)।
 *  @returns fixes[] — Upload Report के लिए {hour, tf, key, from, to, why} */
export function reconcileErpTemps(grid, hours, provenance = {}) {
  const fixes = [], unresolved = [];
  const hs = (hours?.length ? hours : Object.keys(grid || {})).map(Number).filter(Number.isFinite);
  const empty = v => v === '' || v == null;
  const protectedCell = c => c?.s === 'manual' || c?.source === 'manual' || !!c?.operatorApproval;
  for (const h of hs) for (const tf of ['TF1','TF2']) {
    const row = grid?.[h] || {}, oil = `OIL_${tf}`, wind = `WIND_${tf}`;
    const keyFor = canonical => Object.hasOwn(row, canonical) ? canonical : ERP_CANONICAL_BY_KEY[canonical].fill[0];
    const ok = keyFor(oil), wk = keyFor(wind);
    for (const [canonical,key,otherCanonical,otherKey] of [[oil,ok,wind,wk],[wind,wk,oil,ok]]) {
      const old = cellValue(row[key]), source = cellValue(row[otherKey]);
      if (stationTemperatureOk(canonical,old) && !empty(old) || protectedCell(provenance?.[h]?.[key])) continue;
      const sourceMeta = provenance?.[h]?.[otherKey];
      if (!empty(source) && stationTemperatureOk(otherCanonical,source) && !sourceMeta?.temperatureEstimate && !sourceMeta?.estimated && !fixes.some(f=>f.hour===h&&f.key===otherKey)) {
        const gap = (tf === 'TF1' ? 2 : 4) + (Math.floor(Number(h) + Number(source)) % 2), delta = canonical === oil ? gap : -gap;
        const next = String(Number(source) + delta);
        if (stationTemperatureOk(canonical,next)) {
          row[key] = next;
          fixes.push({hour:h,tf,key,canonicalKey:canonical,from:old,to:next,why:'अस्पष्ट/खाली तापमान: वास्तविक साथी reading से अनुमान',estimate:{referenceKey:otherCanonical,referenceValue:source,delta,gap,method:'station-rule'}});
          continue;
        }
      }
      if (!empty(old)) unresolved.push(`${h}:00 ${canonical} = ${old}`);
    }
  }
  if (unresolved.length) {
    const error = new Error('तापमान के अंक/सीमा जाँचें; साफ साथी reading नहीं मिली: '+unresolved.join('; '));
    error.code = 'ERP_TEMPERATURE_REVIEW'; error.cells = unresolved; throw error;
  }
  return fixes;
}

/** value → inside expected range? (empty always OK) */
export function erpValueInRange(kind, v) {
  const r = ERP_KIND_RANGES[kind];
  if (!r) return true;
  if (v === null || v === undefined || String(v).trim() === '') return true;
  const n = Number(String(v).replace(/,/g, ''));
  if (!Number.isFinite(n)) return true;
  return n >= r[0] && n <= r[1];
}

/* ------------------------------------------------------------
   6. REVERSE PARSER — load an existing SAP .txt back into a grid
      (round-trip for tests + "पुरानी फ़ाइल आयात करें")
   ------------------------------------------------------------ */
export function parseErpText(text) {
  const lines = String(text || '').split(/\r?\n/).filter(l => l.trim() !== '');
  if (!lines.length) return { grid: {}, date: null, hours: [] };
  const out = { grid: {}, date: null, hours: [] };
  const hour24FromTxt = (t) => {
    const s = String(t).trim();
    /* ★ T79: नया owner format — HH:MM:SS 24-hour colons ("08:00:00")।
       "00:00:00" = slot 24 (दिन की आख़िरी midnight reading — T56
       convention के अनुरूप; पुराने "12.00.00 AM" की जगह)। */
    let m = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(s);
    if (m) {
      const mm = parseInt(m[2], 10);
      if (mm !== 0 && mm !== 30) return null;
      let h = parseInt(m[1], 10);
      if (h === 0) h = 24; // midnight → the day's LAST slot
      return h + (mm === 30 ? 0.5 : 0);
    }
    /* legacy: "5.30.00 PM" — dots + 12-hour (पुरानी owner files) */
    m = /^(\d{1,2})\.(\d{2})\.(\d{2})\s*(AM|PM)$/i.exec(s);
    if (!m) return null;
    const mm = parseInt(m[2], 10);
    if (mm !== 0 && mm !== 30) return null; // whole / half hours only
    let h = parseInt(m[1], 10) % 12;   // 12→0 (AM या PM दोनों)
    if (/PM/i.test(m[4])) h += 12;     // 12.00.00 PM → 12 (noon) ✓
    if (h === 0) h = 24;               // 12.00.00 AM → 24 (T56 midnight)
    return h + (mm === 30 ? 0.5 : 0);
  };
  for (let i = 1; i < lines.length; i++) {
    const c = lines[i].split('\t');
    if (c.length < 8) continue;
    const h = hour24FromTxt(c[6]);
    if (h === null) continue;
    const pt = ERP_POINTS.find(p => p.mp === c[3].trim());
    if (!pt) continue;
    if (!out.grid[h]) out.grid[h] = {};
    // SAP exports every numeric reading with two decimal places, including
    // integer temperatures. Only decode that wire format on file import.
    const reading = c[7].trim();
    out.grid[h][pt.key] = (pt.kind === 'oiltemp' || pt.kind === 'windtemp') && /^\d+\.00$/.test(reading)
      ? reading.slice(0, -3) : reading;
    /* ★ T79: नया date stamp DD/MM/YYYY slashes + पुराना MM-DD-YYYY
       dashes — दोनों parse होते हैं (round-trip safe) */
    let dm = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(c[5].trim());
    if (dm && !out.date) out.date = `${dm[3]}-${dm[1]}-${dm[2]}`;
    dm = /^(\d{2})-(\d{2})-(\d{4})$/.exec(c[5].trim());
    if (dm && !out.date) out.date = `${dm[3]}-${dm[1]}-${dm[2]}`;
    if (!out.hours.includes(h)) out.hours.push(h);
  }
  out.hours.sort((a, b) => a - b);
  return out;
}

/* ------------------------------------------------------------
   9. ★ TIER54/TIER55 GUARDS (owner-approved 21-Sep-2026)
   ------------------------------------------------------------ */

/** Load↔temperature-swap deterministic guard. The classic column
 * slip: the temp cell catches that same hour's LOAD MW value (both
 * are small decimals like 17.8 / 8.6, so range checks pass). If a
 * transformer's OIL or WINDING cell EQUALS that hour's LOAD_TFx
 * value AND the number is < 15 (real temps are 40-90 °C), the
 * value almost certainly came from the wrong column — mark the
 * cell 'temp' so the review grid flags it. Operates on the
 * CANONICAL grid ({hour: {OIL_TF1: {v,s}, ...}}). */
export function erpLoadTempSwapIssues(canonGrid) {
  const issues = [];
  for (const [hStr, row] of Object.entries(canonGrid || {})) {
    if (!row) continue;
    for (const [loadKey, oilKey, windKey, tf] of [
      ['LOAD_TF1', 'OIL_TF1', 'WIND_TF1', '63MVA'],
      ['LOAD_TF2', 'OIL_TF2', 'WIND_TF2', '40MVA'],
    ]) {
      const load = row[loadKey];
      const lv = load ? Number(load.v) : NaN;
      if (!Number.isFinite(lv) || lv >= 15) continue;
      for (const [tempKey, tempLabel] of [[oilKey, 'Oil'], [windKey, 'Winding']]) {
        const cell = row[tempKey];
        if (!cell || cell.v === null || cell.v === undefined) continue;
        if (cell.s === 'conflict' || cell.s === 'temp') continue;
        const tv = Number(cell.v);
        if (Number.isFinite(tv) && tv === lv) {
          row[tempKey] = { ...cell, s: 'temp' };
          issues.push({ hour: Number(hStr), tf, key: tempKey, value: tv, load: lv });
        }
      }
    }
  }
  return issues;
}

/* ★ TIER81 (05-Oct owner scan evidence): 14:00 पर 132kV की सारी
   readings 0 थीं जबकि 33kV feeders पर भार था — शारीरिक रूप से
   असंभव (दोनों 132kV incomers मरे हों तो 33kV bus भी मरी होगी)।
   ऐसा घंटा या तो OCR की गलती है (row का बायाँ हिस्सा खाली पढ़
   लिया गया → RULE 1 से 0) या operator ने sheet अभी भरी नहीं थी।
   दोनों ही सूरतों में फ़ाइल बनने से पहले एक चेतावनी चाहिए।
   CANONICAL grid ({hour: {CUR_GOLA: {v,s}, ...}}) पर चलता है। */
export const ERP_132KV_CANON_KEYS = ['CUR_GOLA', 'V132', 'CUR_TF1', 'CUR_TF2'];
export const ERP_33KV_CUR_CANON_KEYS = [
  'CUR_TFI', 'CUR_TFII', 'CUR_GAJPUR', 'CUR_CAP',
  'CUR_GOEL', 'CUR_TEHSIL', 'CUR_UNVAL', 'CUR_BASGAON',
];

/** घंटे जिनमें 132kV तरफ़ पढ़ी हर value 0 है पर 33kV कोई भी
 *  feeder लोड पर है → उन घंटों की (sorted) सूची। जज करने के
 *  लिए 132kV तरफ़ कम-से-कम 3 keys भरी होनी चाहिए। */
export function physicallyImpossibleHours(canonGrid) {
  const out = [];
  for (const [hStr, row] of Object.entries(canonGrid || {})) {
    if (!row) continue;
    const seen132 = ERP_132KV_CANON_KEYS
      .map(k => (row[k] && row[k].v !== '' && row[k].v !== null && row[k].v !== undefined) ? Number(row[k].v) : null)
      .filter(v => v !== null && Number.isFinite(v));
    if (seen132.length < 3) continue; /* पढ़ा ही नहीं गया — कुछ मत बोलो */
    if (!seen132.every(v => v === 0)) continue;
    const anyLoad33 = ERP_33KV_CUR_CANON_KEYS.some(k => {
      const c = row[k];
      if (!c || c.v === '' || c.v === null || c.v === undefined) return false;
      const n = Number(c.v);
      return Number.isFinite(n) && n > 0;
    });
    if (anyLoad33) out.push(Number(hStr));
  }
  return out.sort((a, b) => a - b);
}

/* ★ TIER81: वही जाँच P-key grid पर (review-grid / push-gate के लिए)।
   P-key sets canonical के fill-lists से ही बनते हैं — दो जगह हाथ
   से list लिखने का ख़तरा नहीं। */
/* ★ T85: fill ∪ phaseSpread — anchor के साथ spread वाली फेज़-keys भी
   उसी canonical की coverage में गिनी जाती हैं (V132 का fill अब
   anchor-only है, line-voltages/Y-B spread में गए हैं)। */
const canonFills = (keys) => keys.flatMap(
  k => {
    const r = ERP_CANONICAL_READINGS.find(x => x.key === k) || {};
    return [...(r.fill || []), ...(r.phaseSpread || [])];
  },
);
export const ERP_132KV_P_KEYS = canonFills(ERP_132KV_CANON_KEYS);
export const ERP_33KV_CUR_P_KEYS = canonFills(ERP_33KV_CUR_CANON_KEYS);

export function physicallyImpossibleHoursP(pgrid) {
  const out = [];
  for (const [hStr, row] of Object.entries(pgrid || {})) {
    if (!row) continue;
    const seen132 = ERP_132KV_P_KEYS
      .map(k => (row[k] && row[k].v !== '' && row[k].v !== null && row[k].v !== undefined) ? Number(row[k].v) : null)
      .filter(v => v !== null && Number.isFinite(v));
    if (seen132.length < 3) continue;
    if (!seen132.every(v => v === 0)) continue;
    const anyLoad33 = ERP_33KV_CUR_P_KEYS.some(k => {
      const c = row[k];
      if (!c || c.v === '' || c.v === null || c.v === undefined) return false;
      const n = Number(c.v);
      return Number.isFinite(n) && n > 0;
    });
    if (anyLoad33) out.push(Number(hStr));
  }
  return out.sort((a, b) => a - b);
}

/** R-Y-B phase + voltage clone enforcement on the FINAL merged P-key
 * grid (owner fix #4). The canonical model already stamps clones at
 * scan time, but manual edits / re-scan merges can leave a group
 * half-updated (e.g. operator fixed Current R but B+Y still hold
 * the old value). This pass re-syncs every canonical group of P-keys
 * to ONE value (the operator's latest 'manual' edit wins, else the
 * majority, else the first non-empty). Statuses are kept sane: a
 * re-synced cell keeps its previous status unless the group's chosen
 * source was 'manual' (then 'manual'), so a 'conflict' badge never
 * lingers on a cell whose value was just unified. */
export function enforceCloneRules(pgrid) {
  const out = sanitizeGridZeroWords(pgrid).grid;
  let synced = 0;
  let phaseSynced = 0;
  for (const [hStr, row] of Object.entries(out)) {
    if (!row) continue;
    const newRow = { ...row };
    // Calibrated grid values are actual reviewed phase readings. Do not apply
    // legacy random phase spread, word voting or forced load arithmetic.
    if(Object.values(row).some(c=>c&&typeof c==='object'&&(c.observed===true||c.gridReviewed===true))){out[hStr]=newRow;continue;}
    for (const def of ERP_CANONICAL_READINGS) {
      /* ★ T85: group अब fill ∪ phaseSpread (anchor + बाक़ी फेज़ें)।
         पर majority-voting sync सिर्फ़ तब चलता है जब group में कोई
         non-numeric (word) value हो — जैसे एक फेज़ पर 'B/D' और दो पर
         96 (T69 mixed case: majority अंक जीते, word न बचे)। Pure-numeric
         groups में कुछ नहीं छेड़ा जाता — वरना loop-1 T85 का ±1 spread
         तुरंत पीट देता (121/120/122 → सब 121)। */
      const groupKeys = [...(def.fill || []), ...(def.phaseSpread || [])];
      if (groupKeys.length < 2) continue;
      const cells = groupKeys.map((k) => [k, newRow[k]]).filter(([, c]) => c && c.v !== '' && c.v !== null && c.v !== undefined);
      if (cells.length < 2) continue;
      const hasWord = cells.some(([, c]) => !Number.isFinite(Number(String(c.v ?? '').trim())));
      if (!hasWord) continue;
      const counts = new Map();
      for (const [, c] of cells) counts.set(String(c.v), (counts.get(String(c.v)) || 0) + 1);
      let bestV = null, bestN = 0;
      for (const [v, n] of counts) if (n > bestN) { bestV = v; bestN = n; }
      const manualSrc = cells.find(([, c]) => c.s === 'manual');
      const chosenV = manualSrc ? String(manualSrc[1].v) : bestV;
      const chosenS = manualSrc ? 'manual'
        : (bestN === cells.length ? (cells[0][1].s || 'ok') : 'vote');
      for (const [k, c] of cells) {
        if (String(c.v) === chosenV) {
          if (c.s === 'conflict' || c.s === 'temp') { newRow[k] = { ...c, s: chosenS === 'manual' ? 'manual' : c.s === 'temp' ? 'temp' : 'vote' }; }
          continue;
        }
        newRow[k] = { ...c, v: chosenV, s: chosenS };
        synced++;
      }
    }
    /* ★ T85/T86 — PHASE-SPREAD REPAIR (T80 का general रूप): हर phaseSpread
       वाला def — 132kV voltage समूह (गोला/बरहुआ/TBC/BUS-PT) और हर
       current तिकड़ी (R/Y/B) — की spread keys हमेशा anchor के window में
       रहती हैं (voltage ±1 / current ±4), और anchor के बिल्कुल बराबर
       कभी नहीं (owner rule 07-Oct-2026: "सारे फेज़ R, Y, B सामान दिख
       रहे हैं")। Scan-time पर expandCanonicalGrid ने spread डाला होता
       है — यहाँ तभी छेड़ा जाता है जब value anchor से सामान हो, window
       से बाहर चली गई हो, या cell ख़ाली हो। Operator का 'manual' edit
       कभी नहीं छेडते (idempotent — एक बार फैली values अगली pass में
       window-में-अलग मिलती हैं, बरक़रार)। */
    for (const def of ERP_CANONICAL_READINGS) {
      if (!def.phaseSpread || !def.phaseSpread.length) continue;
      const anchorCell = newRow[def.fill[def.fill.length - 1]];
      const anchor = anchorCell ? String(anchorCell.v) : '';
      if (anchor === '' || !Number.isFinite(Number(anchor))) continue;
      def.phaseSpread.forEach((pk) => {
        const fresh = spreadPhaseValue(anchor, def.kind);
        if (!fresh) return;                          /* guard fail — न फैलाओ */
        const c = newRow[pk];
        if (c && c.v !== '' && c.v !== null && c.v !== undefined) {
          if (c.s === 'manual') return;               // operator की मर्ज़ी
          if (withinPhaseSpread(anchor, c.v, def.kind) && String(c.v) !== anchor) return; /* cur ±4 / volt ±1 में अलग — बरक़रार */
          newRow[pk] = { ...c, v: fresh, s: 'vote', alt: String(c.v) }; /* value बदली → vote badge (conflict linger नहीं) */
          phaseSynced++;
        } else if (anchorCell) {
          /* ख़ाली phase cell + anchor मौजूद → नया random spread */
          newRow[pk] = { v: fresh, s: 'vote' };
          phaseSynced++;
        }
      });
    }
    out[hStr] = newRow;
  }
  return { grid: out, syncedCells: synced, phaseSynced, pairSynced:0 };
}

/* ------------------------------------------------------------
   7. SAP UPLOAD GUIDE DATA (rendered by the UI)
   ------------------------------------------------------------ */
export const SAP_UPLOAD_STEPS = [
  {
    icon: '📄',
    title: 'फ़ाइल तैयार',
    body: 'इस स्क्रीन से LOGSHEET KAURIRAM …txt बनाएँ → Share करके PC पर भेजें (WhatsApp/e-mail चलेगा)। फ़ाइल को Desktop जैसी जगह रखें जहाँ SAP से आसानी से select हो।',
  },
  {
    icon: '🖥️',
    title: 'SAP Logon → Measuring Point & Counter Reading',
    body: 'SAP Logon करें (User Menu 4126 132kV KAURIRAM) → बाईं सूची में "Measuring Point & Counter Reading" पर डबल-क्लिक करें।',
  },
  {
    icon: '⬆️',
    title: 'Upload + Execute',
    body: '"Select upload file" पर क्लिक कर बनी हुई .txt चुनें → नीचे "Text (TAB Delimited)" चुनें → Execute बटन दबाएँ। थोड़ी देर में readings सर्वर पर ऑनलाइन दिखने लगेंगी।',
  },
];

/* ------------------------------------------------------------
   8. SAP LOGIN REFERENCE — from the owner's system-entry
      screenshot (19-Sep-2026). Editable + persisted by the UI
      (localStorage key 'erp_sap_login'). Password is masked
      in display. When UPPTCL IT दे the WebGUI/API endpoint,
      direct push यहीं से wire होगा।
   ------------------------------------------------------------ */
export const SAP_LOGIN_DEFAULTS = {
  system: 'UPPTCL S/4 PRODUCTION SYSTEM',
  sid: 'S4P',
  instance: '05',
  router: '/H/115.124.116.29',
  group: 'S4_GRP',
  msgServer: '10.48.130.20',
  user: '4126_KARM',
  pass: 'Welcome@kauriram',
};

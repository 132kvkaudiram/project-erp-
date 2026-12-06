/* ============================================================
   FEEDER MASTER CONFIGURATION
   ------------------------------------------------------------
   Mirrors the physical log sheet, row by row. Every row can carry
   an "Import (आयात)" line and an "Export (निर्यात)" line. Each
   line is tagged with a BUCKET which decides how it feeds the
   loss formulas:

     BUS132_IN  -> energy entering the 132 KV bus (incoming lines)
     BUS132_OUT -> energy leaving the 132 KV bus (132 KV side of power transformers)
     BUS33_IN   -> energy entering the 33 KV bus (33 KV side of power transformers)
     BUS33_OUT  -> energy leaving the 33 KV bus (all 33 KV outgoing feeders)
     null       -> reference / cross-check reading only, excluded from totals

   Station Import  = Σ BUS132_IN
   Station Export  = Σ BUS33_OUT
   ============================================================ */

export const BUCKETS = {
  BUS132_IN: 'BUS132_IN',
  BUS132_OUT: 'BUS132_OUT',
  BUS33_IN: 'BUS33_IN',
  BUS33_OUT: 'BUS33_OUT',
};

export const BUCKET_LABELS = {
  BUS132_IN: '132 KV Bus — In',
  BUS132_OUT: '132 KV Bus — Out',
  BUS33_IN: '33 KV Bus — In',
  BUS33_OUT: '33 KV Bus — Out',
  NONE: 'Reference only',
};

/**
 * section : visual grouping in the UI / printout
 * lines  : [{ dir, mf, bucket }]
 */
export const DEFAULT_FEEDERS = [
  /* ---------- 132 KV INCOMING LINES ----------
     Per the corrected loss spec, only the IMPORT side of these lines
     feeds the [A] 132 KV IN bucket. The EXPORT side is recorded for
     billing/cross-check but is NOT used in any loss calculation
     (bucket = null). */
  {
    id: 'f_132_barhua',
    name: '132 के०वी० बरहुआ कौड़ीराम',
    nameEn: '132 KV Barhua Kauriram',
    section: '132 KV Lines',
    lines: [
      { dir: 'import', mf: 480, bucket: BUCKETS.BUS132_IN },
      { dir: 'export', mf: 480, bucket: null },
    ],
  },
  {
    id: 'f_132_gola',
    name: '132 के०वी० गोला कौड़ीराम',
    nameEn: '132 KV Gola Kauriram',
    section: '132 KV Lines',
    lines: [
      { dir: 'import', mf: 1, bucket: BUCKETS.BUS132_IN },
      { dir: 'export', mf: 1, bucket: null },
    ],
  },

  /* ---------- 132/33 KV POWER TRANSFORMERS ----------
     Aditya = 63 MVA, BBL = 40 MVA (per the physical log sheet).
     MFs: 132 KV side = 480 (Aditya) / 240 (BBL)
          33  KV side = 360 (Aditya) / 240 (BBL)
  */
  {
    id: 'f_tr_aditya',
    name: '63 एम०वी०ए० ट्रांसफार्मर 132/33 के०वी० आदित्या',
    nameEn: '63 MVA Transformer 132/33 KV Aditya',
    section: '132/33 KV Power Transformers',
    lines: [
      { dir: 'import', mf: 480, bucket: BUCKETS.BUS132_OUT },
      { dir: 'export', mf: 360, bucket: BUCKETS.BUS33_IN },
    ],
  },
  {
    id: 'f_tr_bbl',
    name: '40 एम०वी०ए० ट्रांसफार्मर 132/33 के०वी० बी०बी०एल०',
    nameEn: '40 MVA Transformer 132/33 KV B.B.L.',
    section: '132/33 KV Power Transformers',
    lines: [
      { dir: 'import', mf: 240, bucket: BUCKETS.BUS132_OUT },
      { dir: 'export', mf: 240, bucket: BUCKETS.BUS33_IN },
    ],
  },

  /* ---------- 33 KV OUTGOING FEEDERS ---------- */
  {
    id: 'f_33_jackbus1',
    name: '33 के०वी० जैक बस I फीडर',
    nameEn: '33 KV Jack Bus I Feeder',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 100, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_goyal',
    name: '33 के०वी० गोयल एडेबल',
    nameEn: '33 KV Goyal Edible',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 0.25, bucket: BUCKETS.BUS33_OUT }],
  },
  /* NOTE (13-Sep-2026): NEW REGISTER ROW — "33/0.4 KV Station T/F" with
     MF = 0.001 (owner supplied the physical register photo: the row is
     handwritten in ENGLISH right after गोयल एडेबल, first reading pair
     6854 → 7365). This is the station auxiliary transformer (33/0.4 KV)
     feeding the substation's own LT load — energy drawn FROM the 33 KV
     bus, hence a BUS33_OUT export row. db.js's runConfigMigrations()
     also inserts it into existing installs (saved config + every
     stored day record), so old devices see the row without a reset. */
  {
    id: 'f_33_station_tf',
    name: '33/0.4 के०वी० स्टेशन ट्रांसफार्मर',
    nameEn: '33/0.4 KV Station T/F',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 0.001, bucket: BUCKETS.BUS33_OUT }],
  },
  /* NOTE (31-Aug-2026): "33 KV बाँसगाँव फीडर I" (f_33_bansgaon1) is REMOVED.
     The feeder is discontinued on the physical register — its row is struck
     out with no MF and no readings (confirmed against the register photo).
     Keeping the row in the app only gave the OCR a blank line to hallucinate
     values into. db.js's runConfigMigrations() also strips it from existing
     installs (saved config + every stored day record), so daily/monthly
     sheets, printouts and loss totals all drop it. Only TWO Bansgaon rows
     remain: तहसील (MF=2) and ग्रामीण (MF=2). */
  {
    id: 'f_33_bansgaon_tehsil',
    name: '33 के०वी० बाँसगाँव तहसील',
    nameEn: '33 KV Bansgaon Tehsil',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 2, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_bansgaon_gramin',
    name: '33 के०वी० बाँसगाँव ग्रामीण',
    nameEn: '33 KV Bansgaon Gramin',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 2, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_unwal',
    name: '33 के०वी० उनवल',
    nameEn: '33 KV Unwal',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 0.25, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_gajpur',
    name: '33 के०वी० गजपुर फीडर',
    nameEn: '33 KV Gajpur Feeder',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 1, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_jackbus2',
    name: '33 के०वी० जैक बस II फीडर',
    nameEn: '33 KV Jack Bus II Feeder',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 1, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_tr1',
    name: '10 एम०वी०ए० 33/11 के०वी० ट्रांसफार्मर-I',
    nameEn: '10 MVA 33/11 KV Transformer-I',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 0.3, bucket: BUCKETS.BUS33_OUT }],
  },
  {
    id: 'f_33_tr2',
    name: '10 एम०वी०ए० 33/11 के०वी० ट्रांसफार्मर-II',
    nameEn: '10 MVA 33/11 KV Transformer-II',
    section: '33 KV Outgoing Feeders',
    lines: [{ dir: 'export', mf: 60, bucket: BUCKETS.BUS33_OUT }],
  },

  /* ---------- CHECK / REFERENCE METERS (excluded from totals) ----------
     MF matches the parent transformer so the check-meter units shown
     in the UI are directly comparable with the main-meter units.
     Aditya check meters → MF 480 (132 KV side reference)
     BBL    check meters → MF 240 (132 KV side reference)
  */
  {
    id: 'f_chk_aditya_main',
    name: '63 एम०वी०ए० 132/33 के०वी० आदित्या — एपेक्स मेन रीडिंग',
    nameEn: '63 MVA 132/33 KV Aditya — Apex Main Reading',
    section: 'Check / Reference Meters',
    lines: [{ dir: 'reference', mf: 480, bucket: null }],
  },
  {
    id: 'f_chk_aditya_check',
    name: '63 एम०वी०ए० 132/33 के०वी० आदित्या — मीटर चेक रीडिंग',
    nameEn: '63 MVA 132/33 KV Aditya — Meter Check Reading',
    section: 'Check / Reference Meters',
    lines: [{ dir: 'reference', mf: 480, bucket: null }],
  },
  {
    id: 'f_chk_bbl_main',
    name: '40 एम०वी०ए० 132/33 के०वी० बी०बी०एल० — एपेक्स मेन रीडिंग',
    nameEn: '40 MVA 132/33 KV B.B.L. — Apex Main Reading',
    section: 'Check / Reference Meters',
    lines: [{ dir: 'reference', mf: 240, bucket: null }],
  },
  {
    id: 'f_chk_bbl_check',
    name: '40 एम०वी०ए० 132/33 के०वी० बी०बी०एल० — मीटर चेक रीडिंग',
    nameEn: '40 MVA 132/33 KV B.B.L. — Meter Check Reading',
    section: 'Check / Reference Meters',
    lines: [{ dir: 'reference', mf: 240, bucket: null }],
  },
];

export const DIR_LABEL = {
  import: 'आयात (Import)',
  export: 'निर्यात (Export)',
  reference: 'रीडिंग (Reading)',
};

export const DIR_SHORT = {
  import: 'आयात',
  export: 'निर्यात',
  reference: 'रीडिंग',
};

export const SECTION_ORDER = [
  '132 KV Lines',
  '132/33 KV Power Transformers',
  '33 KV Outgoing Feeders',
  'Check / Reference Meters',
];

export const DEFAULT_STATION = {
  name: '132/33 विद्युत उपकेन्द्र कौड़ीराम',
  nameEn: '132/33 KV Substation Kauriram',
  place: '',
  placeEn: '',
  division: 'विद्युत पारेषण खंड-द्वितीय, गोरखपुर',
  divisionEn: 'Transmission Division-II, Gorakhpur',
};

/** Stable "row key" used inside a day record: feederId::dir */
export const rowKey = (feederId, dir) => `${feederId}::${dir}`;

/* ------------------------------------------------------------
   NEW-FEEDER ADDITION CONTRACT (13-Sep-2026)
   Single source of truth for the 33/0.4 KV Station T/F row so
   db.js (migration / config self-heal / cloud pull / backup
   import) and the DEFAULT_FEEDERS array above can never drift
   apart. `id` + `lines` must stay byte-identical to the entry
   above — test_station_tf_feeder.mjs pins this.
   ------------------------------------------------------------ */
export const STATION_TF_FEEDER_ID = 'f_33_station_tf';
export const STATION_TF_FEEDER = {
  id: STATION_TF_FEEDER_ID,
  name: '33/0.4 के०वी० स्टेशन ट्रांसफार्मर',
  nameEn: '33/0.4 KV Station T/F',
  section: '33 KV Outgoing Feeders',
  lines: [{ dir: 'export', mf: 0.001, bucket: BUCKETS.BUS33_OUT }],
};
/** Insert the Station T/F feeder after this anchor id in a saved config. */
export const STATION_TF_INSERT_AFTER_ID = 'f_33_goyal';

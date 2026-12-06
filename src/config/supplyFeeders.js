/* ============================================================
   SUPPLY POSITION FEEDER MASTER
   ------------------------------------------------------------
   Single source of truth for the Daily Supply Position page.

   IMPORTANT: IDs for non-cap-bank feeders MUST stay in sync
   with TRIPPING_FEEDERS in lib/tripping.js, except goyal_edibles
   which maps to 'gola' (see SUPPLY_TO_TRIPPING_ID below).
   ============================================================ */

/**
 * Ordered list of feeders on the Supply Position page.
 * - id          : strict internal key, used in storage
 * - name        : display name (for WhatsApp export, UI labels)
 * - defaultHrs  : default supply hours HH:MM
 * - isCapBank   : true → Capacitor Bank row (no tripping/B/D fields)
 */
export const SUPPLY_FEEDERS = [
  { id: 'goyal_edibles',   name: 'Goyal Edibles',   defaultHrs: '24:00', isCapBank: false },
  { id: 'bansgaon_tehsil', name: 'Bansgaon Tehsil',  defaultHrs: '24:00', isCapBank: false },
  { id: 'bansgaon_1st',    name: 'Bansgaon Grameen',  defaultHrs: '24:00', isCapBank: false },
  { id: 'gajpur',          name: 'Gajpur',            defaultHrs: '24:00', isCapBank: false },
  { id: 'unwal',           name: 'Unwal',             defaultHrs: '24:00', isCapBank: false },
  { id: '10mva_1st',       name: '10MVA T/F 1st',    defaultHrs: '24:00', isCapBank: false },
  { id: '10mva_2nd',       name: '10MVA T/F 2nd',    defaultHrs: '24:00', isCapBank: false },
  { id: 'cap_bank',        name: 'Capacitor Bank',    defaultHrs: '00:00', isCapBank: true  },
];

// Shared spelling memory for handwritten sheets and Appsavy display labels.
// Portal DATA_IDs remain separate and stable; no fuzzy nearest-name selection.
export const SUPPLY_NAME_VARIANTS = {
  goyal_edibles: ['Goyal Edible', 'Goel', 'गोयल'],
  bansgaon_tehsil: ['BASGAO TEHSIL', 'BASGAON TEHSIL', 'बाँसगाँव तहसील','बांसगांव त०','बासगाँव ट०'],
  bansgaon_1st: ['BASGAO RURAL', 'BASGAON RURAL', 'Bansgaon Gramin', 'Bansgaon I', 'Bansgaon Ist', 'Bansgaon 1st', 'Bansgaon Gramin I', 'Bansgaon Grameen Ist', 'बाँसगाँव ग्रामीण', 'बांसगांव ग्रामीण'],
  gajpur: ['Gaipur', 'गजपुर'],
  unwal: ['UNVAL', 'उनवल', 'उनवाल'],
  '10mva_1st': ['10MVA-1', '10 MVA TF I'],
  '10mva_2nd': ['10MVA-2', '10 MVA TF II'],
  cap_bank: ['CAP BANK', 'संधारित्र'],
};
const stationNameKey=s=>String(s??'').toLowerCase().replace(/^\s*33\s*k\s*v\s*/,'').replace(/\bfeeder\b/g,'').replace(/[^a-z0-9\u0900-\u097f]/g,'');
export function stationSupplyFeederId(name){
  const key=stationNameKey(name);if(!key)return null;
  const matches=SUPPLY_FEEDERS.filter(f=>[f.id,f.name,...(SUPPLY_NAME_VARIANTS[f.id]||[])].some(n=>stationNameKey(n)===key));
  return matches.length===1?matches[0].id:null;
}

/**
 * Maps Supply Position feeder IDs → Tripping store feeder IDs.
 * Used by aggregateMonthTripping() in supplyDb.js.
 * Only includes feeders that participate in tripping tracking
 * (cap_bank is excluded — it contributes to capacitorRunHours instead).
 */
export const SUPPLY_TO_TRIPPING_ID = {
  goyal_edibles:   'goyal_edibles',   // 33KV Goyal Edibles feeder (distinct from 132KV Gola line)
  bansgaon_tehsil: 'bansgaon_tehsil',
  bansgaon_1st:    'bansgaon_1st',
  gajpur:          'gajpur',
  unwal:           'unwal',
  '10mva_1st':     '10mva_1st',
  '10mva_2nd':     '10mva_2nd',
};

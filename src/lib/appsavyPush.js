import {stationSupplyFeederId} from '../config/supplyFeeders.js';
import {hasRecordedRestoration,isCapacitorOutage} from './appsavyOutagePolicy.js';
/* ─────────────────────────────────────────────────────────────
   APPSAVY TIER-2.6 — Auto-Push (LIVE-CAPTURE VERIFIED PROTOCOL)
   ─────────────────────────────────────────────────────────────

   PROTOCOL (100% verified via live network capture):

   TIER-2.6 (04-Sep-2026) — fixes decoded from the LIVE trip-save +
   restoration capture (Pasted Content_1788509130400.txt →
   appsavy_decoded_payloads.json / appsavy_save_restore_flow.md):
     1. UNIQUEID = 40 hex chars (portal-observed; was 50)
     2. DATA@DATE = NOW at save time (dd-MMM-yyyy HH:mm:ss) —
        the event's own date/time live in controls 151784/151329
     3. Control 151615 = the ORIGINAL outage date (the outage
        save's 151784 value), NOT the restoration date
     4. Restoration outage-id (151616) resolved from the live
        OPEN-OUTAGE LIST (GetRelationalDataA, Child 151607 /
        AC_ID 210470, matched by date+feeder+time); the save-
        response regex stays only as a fast-path fallback
     5. 151397/151399 + 151614/151646 = Duration dropdowns —
        ★ LIVE-PROVEN 07-Sep-2026 (options-probe): option-ids
        ARE literal hour/minute values (H: 0-24, M: 0-60 हर
        मिनट), NOT opaque constants. Owner incident 07-Sep:
        trip 06:30→06:35 (00:05) पर पोर्टल पर 00:15 दिखा —
        Tier-2.6 ने captured 0/15 को "option-id constant"
        समझकर hardcode कर दिया था। अब असली duration भेजते हैं।
     6. Session heartbeat (ValidateLoginDetails) before pushing

   ── AUTH ──
   The operator logs into https://1912.uppcl.org/ via
   a browser (one-time). The session cookies + auth token are
   captured (via our Chrome extension or DevTools) and stored
   in the Supabase Session Vault. All 5-6 devices share this
   one session.

   ── API CALLS ──
   Every business call is a POST to:
     https://1912.uppcl.org/api/AppsavyServices/{method}
   
   Required encrypted headers (AES-128-CBC, key=iv="8080808080808080"):
     appsavylogin = AES(mobileNo)           e.g. "+eQ8YRbgbfdC+0TfW+wYNg=="
     formid       = AES(formId)             e.g. "7CmVivzdXnIIBL1JVOlxPQ=="
     roleid       = AES("1940")             = "T7QJNtc0m4Fc4thYBR5zPw=="
     sourcetype   = AES("WEB")              = "tzoukK4N1FBlaVGohFL/oQ=="
     token        = AES(sessionToken)       ← the live session GUID
   
   Plus HTTP-only cookies (sent automatically by Capacitor HTTP):
     .AspNetCore.Session = CfDJ8...
     XSRF-TOKEN          = CfDJ8... (rotates per response)

   ── SAVE (UploadSurveyDataNewA) ──
   Body = { xmlString: base64(SAVE_XML), EventControlID, DocVersion: 1 }

   Form 13904 (Outage Entry):
   <FORM IUVLOGINID="9453043689" USERID="132_KV_KAURIRAM" ROLE_ID="1940"
         ID="13904" COMPANY_ID="64" EventControlID="151331" SRC="W">
     <DATA DATE="04-Sep-2026 04:42:30">
       <UNIQUEID VALUE="{hex-random-40}"/>
       <LATITUDE VALUE="" /><LONGITUDE VALUE="" />
       <CONTROL ID="151319" VALUE="1" />           ← Zone
       <CONTROL ID="151317" VALUE="1" />           ← Circle
       <CONTROL ID="151318" VALUE="2" />           ← Division
       <CONTROL ID="151320" VALUE="79" />          ← Substation
       <CONTROL ID="151321" VALUE="Tripping" />    ← Outage Type
       <CONTROL ID="151784" VALUE="04-Sep-2026" /> ← Outage Date
       <CONTROL ID="151329" VALUE="10:18" />       ← Start Time
       <CONTROL ID="151397" VALUE="0" />           ← Duration Hour (literal 0-24 — computed)
       <CONTROL ID="151399" VALUE="25" />          ← Duration Min (literal 0-60 — computed)
       <CONTROL ID="151586" VALUE="Open" />        ← Outage Status
       <CONTROL ID="151323">                       ← Feeder grid
         <CHILD>
           <Child_Control ID="31760" VALUE="33 KV BASGAO RURAL"/>
           <Child_Control ID="31761" VALUE="N"/>  ← IS_ACTIVE (Y for selected)
           <Child_Control ID="31772" VALUE=""/>   ← Remarks
           <Child_Control ID="31774" VALUE="343"/> ← Feeder DATA_ID
         </CHILD>
         ... (all 7 feeders, only selected one has IS_ACTIVE="Y")
       </CONTROL>
     </DATA>
   </FORM>

   Form 13923 (Restoration):
   <FORM IUVLOGINID="9453043689" USERID="132_KV_KAURIRAM" ROLE_ID="1940"
         ID="13923" COMPANY_ID="64" EventControlID="151606" SRC="W">
     <DATA DATE="04-Sep-2026 04:45:59">
       <UNIQUEID VALUE="{hex-random-40}"/>
       <LATITUDE VALUE="" /><LONGITUDE VALUE="" />
       <CONTROL ID="151610" VALUE="1" />           ← Zone
       <CONTROL ID="151611" VALUE="1" />           ← Circle
       <CONTROL ID="151612" VALUE="2" />           ← Division
       <CONTROL ID="151609" VALUE="79" />          ← Substation
       <CONTROL ID="151615" VALUE="04-Sep-2026" /> ← Restoration Date
       <CONTROL ID="151614" VALUE="0" />           ← Duration Hour (literal 0-24 — computed)
       <CONTROL ID="151646" VALUE="25" />          ← Duration Min (literal 0-60 — computed)
       <CONTROL ID="151617" VALUE="" />            ← Empty
       <CONTROL ID="151623" VALUE="restored" />    ← Remarks
       <CONTROL ID="151616" VALUE="{outageId}"/>   ← UNIQUE_OUTAGE_ID (link)
     </DATA>
   </FORM>

   ── HARDCODED TARGET IDS (DIRECT PATH — owner-approved) ──
   PROJECT_ID          = 324
   COMPANY_ID          = 64
   ROLE_ID             = 1940
   USERID              = "132_KV_KAURIRAM"
   Zone DATA_ID        = 1     (TNE GORAKHPUR)
   Circle DATA_ID      = 1     (ETC GORAKHPUR)
   Division DATA_ID    = 2     (ETD-II GORAKHPUR)
   Substation DATA_ID  = 79    (132 KV KAURIRAM)
   ============================================================ */

import {
  syncSessionFromVault,
  upsertSession,
  ensureSessionReady,
} from './appsavySessionVault.js';
import { mapOutageType, formatAppSavyDate, pushRemarkText, pushRestorationRemark } from './appsavyBridge.js';
// ★ TIER38: shared transport ladder — CapacitorHttp (@capacitor/core,
// हर Cap-6 APK में built-in) → community plugin → fetch। यही APK
// में push के "Failed to fetch" की जड़ का इलाज है।
import { appsavyRequest } from './appsavyHttp.js';

// ── Server constants ─────────────────────────────────────────
/* ★ T79 (T48, live-verified 05-Oct-2026): portal मigrated —
   www.appsavy.com बंद, नया domain 1912.uppcl.org (same backend, API
   path अब /api/AppsavyServices — casing बदला; control/form IDs,
   feeder DATA_IDs, AES key — सब identical)। */
export const APPSAVY_BASE     = 'https://1912.uppcl.org';
export const APPSAVY_API      = `${APPSAVY_BASE}/api/AppsavyServices`;
export const PROJECT_ID       = '324';
export const COMPANY_ID       = '64';
export const ROLE_ID          = '1940';
export const USERID           = '132_KV_KAURIRAM';
export const AES_KEY          = '8080808080808080'; // fallback (native-app key)
export const AES_KEY_FALLBACK = AES_KEY;

/* ── Captured-session crypto config ──────────────────────────
   The live portal's CommunicationManager encrypts every header
   with the AES key/iv defined by the logged-in form page. Those
   are captured during session capture and stored in the vault.
   When absent we fall back to the reverse-engineered native key. */
function resolveCrypto(session) {
  const key = (session?.aesKey && /^[\x20-\x7e]{16}$/.test(session.aesKey))
    ? session.aesKey : AES_KEY;
  const iv = (session?.aesIv && /^[\x20-\x7e]{16}$/.test(session.aesIv))
    ? session.aesIv : key;
  return { key, iv };
}

// ── Kauriram fixed hierarchy ────────────────────────────────
export const HIERARCHY = {
  zone:       { DATA_ID: '1',  name: 'TNE GORAKHPUR' },
  circle:     { DATA_ID: '1',  name: 'ETC GORAKHPUR' },
  division:   { DATA_ID: '2',  name: 'ETD-II GORAKHPUR' },
  substation: { DATA_ID: '79', name: '132 KV KAURIRAM' },
};

// ── Feeder list (all 7, always sent in the grid) ────────────
export const ALL_FEEDERS = [
  { name: '33 KV BASGAO RURAL', id: '343' },
  { name: '33 KV BASGAO TEHSIL', id: '346' },
  { name: '33 KV GAJPUR',        id: '348' },
  { name: '33 KV 10MVA-1',       id: '350' },
  { name: '33 KV UNWAL',         id: '352' },
  { name: '33 KV 10MVA-2',       id: '1013' },
  { name: 'GOYAL EDIBLE',        id: '154' },
];

/* ── ★ FIX H1 (05-Sep-2026 full audit): canonical feeder mapping ──
   resolveFeederId previously matched NAMES only. The real UI sends
   SUPPLY_FEEDERS display names ('Bansgaon Tehsil', 'Bansgaon Grameen',
   '10MVA T/F 1st', …) which never substring-match AppSavy's names
   ('33 KV BASGAO TEHSIL', '33 KV BASGAO RURAL', '33 KV 10MVA-1', …)
   → 4/7 feeders threw "का AppSavy ID नहीं मिला" at push time. The
   test suite only used AppSavy-style names, so it stayed green.

   Fix = ID-FIRST canonical map: the app's internal feeder ids are
   stable keys; map them straight to AppSavy DATA_IDs, and keep an
   explicit alias table (display-name ↔ AppSavy-name ↔ internal id)
   so list-lookup + matching also compare canonically instead of
   raw substring. Name-matching survives only as the LAST fallback. */
export const FEEDER_ID_MAP = {
  goyal_edibles:   '154', // AppSavy 'GOYAL EDIBLE'
  bansgaon_tehsil: '346', // AppSavy '33 KV BASGAO TEHSIL'
  bansgaon_1st:    '343', // AppSavy '33 KV BASGAO RURAL' (display: Bansgaon Grameen)
  gajpur:          '348',
  unwal:           '352',
  '10mva_1st':     '350',
  '10mva_2nd':     '1013',
};

/** Normalise any feeder label (internal id / display name / AppSavy
 *  grid name) to the canonical internal key — or null. */
export function feederKey(nameOrId) {
  if (nameOrId === null || nameOrId === undefined) return null;
  const s = String(nameOrId).trim();
  if (!s) return null;
  const stationKey=stationSupplyFeederId(s);if(stationKey&&FEEDER_ID_MAP[stationKey])return stationKey;
  if (Object.prototype.hasOwnProperty.call(FEEDER_ID_MAP, s)) return s;
  const n = s
    .toUpperCase()
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^33\s*KV\s*/i, '')        // '33 KV UNWAL' → 'UNWAL'
    .replace(/\bT\s*\/\s*F\b/g, 'TF')  // '10MVA T/F 1ST' → '10MVA TF 1ST'
    .replace(/\(.*?\)/g, ' ')           // parenthetical qualifiers
    .replace(/[^A-Z0-9 ]/g, ' ')         // '10MVA-1' → '10MVA 1'
    .replace(/\bBANSGAON\b/g, 'BASGAO') // spelling variant (display vs portal)
    .replace(/\bGOYAL EDIBLES\b/g, 'GOYAL EDIBLE')
    .replace(/\bBASGAO GRAMEEN\b/g, 'BASGAO RURAL') // display 'Grameen' = portal 'RURAL'
    .replace(/\bUNWAL FEEDER\b/g, 'UNWAL')
    .replace(/\s+/g, ' ')
    .trim();
  const ALIASES = {
    'GOYAL EDIBLE':     'goyal_edibles',
    'BASGAO TEHSIL':    'bansgaon_tehsil',
    'BASGAO RURAL':     'bansgaon_1st',
    'BASGAO 1ST':       'bansgaon_1st',
    'GAJPUR':           'gajpur',
    'UNWAL':            'unwal',
    '10MVA 1':          '10mva_1st',
    '10MVA 2':          '10mva_2nd',
    '10MVA 1ST':        '10mva_1st',
    '10MVA 2ND':        '10mva_2nd',
    '10MVA TF 1':       '10mva_1st',
    '10MVA TF 2':       '10mva_2nd',
    '10MVA TF 1ST':     '10mva_1st',
    '10MVA TF 2ND':     '10mva_2nd',
  };
  return ALIASES[n] || null;
}

export function resolveFeederId(nameOrId, internalId) {
  // ★ FIX H1: id-first — the internal key wins before any name guessing.
  const key = feederKey(internalId) || feederKey(nameOrId);
  if (key) return FEEDER_ID_MAP[key];
  if (!nameOrId) return null;
  const s = String(nameOrId).trim();
  if (/^\d+$/.test(s)) return s;
  // An unspecified pair must never select the first portal substring match.
  if (/^(?:33\s*kv\s*)?(?:bansgaon|basgao|basgaon|10\s*mva)(?:\s*feeder)?$/i.test(s)) return null;
  // Legacy name fallback (AppSavy-style names still resolve)
  const upper = s.toUpperCase().replace(/\s+/g, ' ');
  const direct = ALL_FEEDERS.find(f =>
    f.name.toUpperCase() === upper || f.id === s
  );
  if (direct) return direct.id;
  const stripped = upper.replace(/^(33\s*KV\s*FEEDER\s*[:\-]?\s*|33\s*KV\s*)/i, '').trim();
  const strippedMatch = ALL_FEEDERS.find(f =>
    f.name.toUpperCase().includes(stripped) ||
    stripped.includes(f.name.toUpperCase().replace(/^(33\s*KV\s*)/i, '').trim())
  );
  return strippedMatch ? strippedMatch.id : null;
}

// ── Form + Control IDs ──────────────────────────────────────
// ★ 07-Sep-2026 OWNER-INCIDENT FIX (live-probe से proof): ये
// duration hour/min dropdowns (GetRelationalDataA Event=0 —
// AC 209806/209803 on 13904, AC 210540/210541 on 13923) के
// option-ids LITERAL hour/minute values हैं (H 0-24, M 0-60
// हर मिनट मौजूद) — Tier-2.6 की "option-id constant, replicate
// 0/15" धारणा ग़लत थी: captured 0/15 उस entry की असली 15-min
// अवधि थी। Hardcode की वजह से 06:30→06:35 (00:05) वाली entry
// पोर्टल पर 00:15 दिखी (owner-reported)। अब resolveDurationOptions
// असली duration भेजता है; नीचे के constants सिर्फ़ legacy fallback
// हैं (duration पूरी तरह अनजान हो तब)।
export const DURATION_OPTION_HOUR = '0';
export const DURATION_OPTION_MIN  = '15';

// ── Duration resolution (★ 07-Sep-2026 owner-incident fix) ──
// hh:mm → minutes past midnight (null अगर parse न हो)
function parseHm(t) {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t || ''));
  if (!m) return null;
  const h = Number(m[1]), mm = Number(m[2]);
  if (h > 23 || mm > 59) return null;
  return h * 60 + mm;
}

/* असली trip-duration → { hour, min } — controls 151397/151399
   (form 13904) और 151614/151646 (form 13923) दोनों के लिए।
   Priority:
     1. ev.durationMins — parser-authoritative; review modal भी
        यही दिखाता है, अब XML भी यही भेजेगा (modal↔portal mismatch खत्म)
     2. startTime → endTime diff (midnight-crossing +24h)
     3. दोनों नहीं → legacy 0/15 (पुराना behavior, सिर्फ़ तब जब
        duration पता ही न हो — जैसे open outage बिना endTime के)
   Hour dropdown live-observed max 24 → 24+ घंटे clamp। */
export function resolveDurationOptions(ev) {
  let mins = null;
  const dm = Number(ev?.durationMins);
  if (Number.isFinite(dm) && dm >= 0) mins = Math.round(dm);
  if (mins == null) {
    const s = parseHm(ev?.startTime);
    const e = parseHm(ev?.endTime);
    if (s != null && e != null) mins = e >= s ? e - s : e + 1440 - s;
  }
  if (mins == null) {
    return { hour: DURATION_OPTION_HOUR, min: DURATION_OPTION_MIN };
  }
  return {
    hour: String(Math.min(Math.floor(mins / 60), 24)),
    min:  String(mins % 60),
  };
}

// ★ Tier-2.6: open-outage list lookup IDs (live-capture decoded):
// the portal resolves the outage-id for restoration from
// GetRelationalDataA on form 13923 — NOT from the save response.
export const OUTAGE_LIST = {
  CHILD_CONTROL: '151607',  // open-outage dropdown child
  AC_ID:         '210470',  // relational action id (list)
  DETAIL_CHILD:  '151616',  // selected-outage detail child
  DETAIL_AC_ID:  '210471',
};

export const FORM_OUTAGE_ENTRY      = '13904';
export const FORM_RESTORATION       = '13923';
export const SAVE_BTN_OUTAGE        = '151331';
export const SAVE_BTN_RESTORATION   = '151606';

// Form 13904 control IDs
export const C13904 = {
  ZONE:          '151319',
  CIRCLE:        '151317',
  DIVISION:      '151318',
  SUBSTATION:    '151320',
  OUTAGE_TYPE:   '151321',
  OUTAGE_DATE:   '151784',
  START_TIME:    '151329',
  DURATION_HOUR: '151397',
  DURATION_MIN:  '151399',
  OUTAGE_STATUS: '151586',
  FEEDER_GRID:   '151323',
};

// Form 13923 control IDs
export const C13923 = {
  ZONE:          '151610',
  CIRCLE:        '151611',
  DIVISION:      '151612',
  SUBSTATION:    '151609',
  REST_DATE:     '151615',
  DURATION_HOUR: '151614',
  DURATION_MIN:  '151646',
  EMPTY_FIELD:   '151617',
  REMARKS:       '151623',
  OUTAGE_LINK:   '151616',
};

// Grid child control IDs (same for both forms when grid is present)
export const GRID_CHILD = {
  FEEDER:          '31760',
  IS_ACTIVE:       '31761',
  REMARKS:         '31772',
  THREETHREEKV_ID: '31774',
};

// ── AES-128-CBC encryption (dynamic key/iv from captured session,
//    fallback = native key 8080808080808080) ─────────────────────
// ⚠ ROOT-CAUSE FIX (04-Sep-2026): the previous implementation
// manually PKCS#7-padded the plaintext AND relied on WebCrypto /
// Node's automatic padding — producing DOUBLE-padded ciphertext
// ("WEB\r\r\r…") that the server decrypted to garbage. That is
// exactly why every live login attempt returned "Error in
// authentication". WebCrypto AES-CBC and createCipheriv both
// apply PKCS#7 themselves, so we must pass RAW plaintext.
// Verified vectors (key=iv=8080808080808080, CryptoJS-compatible):
//   AES("WEB")  = "tzoukK4N1FBlaVGohFL/oQ=="
//   AES("1940") = "T7QJNtc0m4Fc4thYBR5zPw=="
async function aesEncrypt(plain, keyStr = AES_KEY, ivStr = null) {
  const keyBytes = asciiToBytes(keyStr);
  const ivBytes  = asciiToBytes(ivStr || keyStr);
  const plainBytes = utf8ToBytes(String(plain));

  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    try {
      const key = await globalThis.crypto.subtle.importKey(
        'raw', keyBytes, { name: 'AES-CBC' }, false, ['encrypt']);
      const buf = await globalThis.crypto.subtle.encrypt(
        { name: 'AES-CBC', iv: ivBytes }, key, plainBytes);
      return bytesToBase64(new Uint8Array(buf));
    } catch { /* fall through */ }
  }
  // Node fallback (createCipheriv applies PKCS#7 automatically)
  const { createCipheriv } = await import('node:crypto');
  const cipher = createCipheriv('aes-128-cbc', Buffer.from(keyBytes), Buffer.from(ivBytes));
  const enc = Buffer.concat([cipher.update(Buffer.from(plainBytes)), cipher.final()]);
  return enc.toString('base64');
}

function asciiToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

function utf8ToBytes(s) {
  const bytes = [];
  for (let i = 0; i < s.length; i++) {
    let c = s.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) bytes.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < s.length) {
      const c2 = s.charCodeAt(i + 1);
      const cp = 0x10000 + ((c & 0x3ff) << 10) + (c2 & 0x3ff);
      bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f),
                 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
      i++;
    } else {
      bytes.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(bytes);
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined' && Buffer.from) {
    return Buffer.from(bytes).toString('base64');
  }
  const CHUNK = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function b64Utf8(s) {
  return bytesToBase64(utf8ToBytes(String(s ?? '')));
}

// ── Universal HTTP (TIER38 shared ladder) ──
let _http = null;
export function _setHttpForTests(mock) { _http = mock; }
export function _resetHttpForTests()    { _http = null; }

async function httpRequest(method, url, { headers = {}, body, timeoutMs = 45000 } = {}) {
  if (_http) return _http(method, url, { headers, body, timeoutMs });

  const finalHeaders = { ...headers };
  let bodyStr = null;
  if (body !== undefined && body !== null) {
    bodyStr = typeof body === 'string' ? body : JSON.stringify(body);
    if (!finalHeaders['Content-Type']) {
      finalHeaders['Content-Type'] = 'application/json';
    }
  }

  // ★ TIER38: CapacitorHttp (core, हर Cap-6 APK में built-in) →
  // community plugin (sanity-raced) → fetch (web/Node)। पुराना
  // सिर्फ़-community-plugin वाला रास्ता APK में CORS-blocked
  // web-impl पर गिरता था — वही "Failed to fetch" की जड़ थी।
  return appsavyRequest(method, url, {
    headers: finalHeaders,
    body: bodyStr,
    timeoutMs,
  });
}

// ── Build encrypted auth headers (mirrors the portal's
//    CommunicationManager.vanilla.js — verified live) ─────────
/**
 * The live portal sends on EVERY business POST:
 *   Content-Type: application/json
 *   formid       = AES(FormId)
 *   appsavylogin = AES(IUVLOGIN)
 *   sourcetype   = AES("WEB")
 *   version      = 1          (plain, NOT encrypted)
 *   token        = AES(#xcode value)
 *   ROLEID       = AES(ROLE_ID)
 * plus the browser's cookies (Cookie header) and — when the
 * XSRF-TOKEN cookie exists — the X-XSRF-TOKEN header.
 *
 * @param {{token: string, cookies?: string, aesKey?: string,
 *          aesIv?: string, iuvLogin?: string, roleId?: string,
 *          mobileNo?: string}} session
 * @param {string} formId
 * @returns {Promise<object>} header dict
 */
export async function buildAuthHeaders(session, formId) {
  if (!session?.token) {
    throw new Error('buildAuthHeaders: session token (xcode) missing');
  }
  const { key, iv } = resolveCrypto(session);
  const iuvLogin = session.iuvLogin || session.mobileNo;
  const roleId   = session.roleId   || ROLE_ID;

  const [appsavylogin, encFormId, sourcetype, token, encRole] = await Promise.all([
    aesEncrypt(iuvLogin, key, iv),
    aesEncrypt(String(formId), key, iv),
    aesEncrypt('WEB', key, iv),
    aesEncrypt(session.token, key, iv),
    aesEncrypt(roleId, key, iv),
  ]);

  const headers = {
    'Content-Type':  'application/json',
    'Accept':        '*/*',
    'appsavylogin':  appsavylogin,
    'formid':        encFormId,
    'sourcetype':    sourcetype,
    'version':       '1',
    'token':         token,
    'ROLEID':        encRole,
  };

  // Session cookies captured from the logged-in browser.
  if (session.cookies) {
    headers['Cookie'] = session.cookies;
    // ASP.NET Core antiforgery pattern: echo the XSRF-TOKEN cookie.
    const m = /(?:^|;\s*)XSRF-TOKEN=([^;]+)/i.exec(session.cookies);
    if (m) headers['X-XSRF-TOKEN'] = decodeURIComponent(m[1]);
  }

  return headers;
}

// ── Build Outage Entry XML (Form 13904) ────────────────────
export async function buildOutageEntryXml(ev, scanDate, session, events = [ev]) {
  if(events.some(e=>e.requiresFaultChoice||e.faultType==='unknown'))throw Error('पहले ट्रिप फ्लैग चुनें।');
  const active=new Map();
  for(const item of events){
    const id=resolveFeederId(item.feederName||item.feederId,item.feederId);
    if(!id||active.has(id))throw Error('एक Create में feeder एक बार ही हो सकता है।');
    if(mapOutageType(item)!==mapOutageType(ev)||item.startTime!==ev.startTime||JSON.stringify(resolveDurationOptions(item))!==JSON.stringify(resolveDurationOptions(ev)))throw Error('अलग outage के लिए अलग Create चाहिए।');
    active.set(id,pushRemarkText(item).slice(0,120));
  }
  const outageType = mapOutageType(ev);
  if (!outageType) throw new Error('Event maps to null outage type (cap-bank?)');
  // ★ FIX H1: pass the internal feeder id so the canonical map resolves
  // first — display names alone never matched 4/7 AppSavy feeder names.
  const feederId = resolveFeederId(ev.feederName || ev.feederId, ev.feederId);
  if (!feederId) throw new Error(`Feeder "${ev.feederName || ev.feederId}" का AppSavy ID नहीं मिला`);
  // ★ SHORT-REMARK (owner spec 05-Sep-2026): the government form
  // gets the office's standard code ("O/C Trip Dist End" आदि) —
  // NOT the long verbatim details. pushRemarkText is the single
  // source (shared with the copy-bridge), so what the operator
  // sees in the review modal is exactly what lands in the XML.
  const remark = pushRemarkText(ev).slice(0, 120);
  const dateStr = formatAppSavyDate(scanDate);
  const timeStr = (ev.startTime || '00:00').padStart(5, '0');
  // ★ Tier-2.6 fix #2: DATA@DATE = NOW at save time (portal-observed:
  // 04-Sep-2026 04:42:30 = the moment SAVE was clicked, NOT the event
  // start). The event's own date/time live in controls 151784/151329.
  const dataDate = nowAppSavyStamp();
  const uniqueId = generateUniqueId();

  const ctrl = (id, val) => `<CONTROL ID="${id}" VALUE="${xmlEscape(val)}" />`;

  // Build feeder grid — ALL 7 feeders, only selected one has IS_ACTIVE="Y"
  const feederGrid = ALL_FEEDERS.map(f => {
    const isActive = active.has(f.id) ? 'Y' : 'N';
    const feederRemark = active.get(f.id) || '';
    return `<CHILD>` +
      `<Child_Control ID="${GRID_CHILD.FEEDER}" VALUE="${xmlEscape(f.name)}"/>` +
      `<Child_Control ID="${GRID_CHILD.IS_ACTIVE}" VALUE="${isActive}"/>` +
      `<Child_Control ID="${GRID_CHILD.REMARKS}" VALUE="${xmlEscape(feederRemark)}"/>` +
      `<Child_Control ID="${GRID_CHILD.THREETHREEKV_ID}" VALUE="${f.id}"/>` +
      `</CHILD>`;
  }).join('');

  // ★ 07-Sep-2026 fix (owner incident): duration dropdown के
  // option-ids literal values हैं (live-proven) — event का असली
  // duration भेजो। Hardcoded 0/15 ने 06:30→06:35 (00:05) वाली
  // entry को पोर्टल पर 00:15 दिखा दिया था (review modal तब भी
  // 00:05 दिखा रहा था — silent mismatch)।
  const durOpt = resolveDurationOptions(ev);

  const xml =
`<?xml version="1.0"?><FORM IUVLOGINID="${xmlEscape(session.mobileNo)}" USERID="${USERID}" ROLE_ID="${ROLE_ID}" ID="${FORM_OUTAGE_ENTRY}" COMPANY_ID="${COMPANY_ID}" EventControlID="${SAVE_BTN_OUTAGE}" SRC="W"><DATA DATE="${dataDate}">` +
  `<UNIQUEID VALUE="${uniqueId}"/>` +
  `<LATITUDE VALUE="" />` +
  `<LONGITUDE VALUE="" />` +
  ctrl(C13904.ZONE,          HIERARCHY.zone.DATA_ID) +
  ctrl(C13904.CIRCLE,        HIERARCHY.circle.DATA_ID) +
  ctrl(C13904.DIVISION,      HIERARCHY.division.DATA_ID) +
  ctrl(C13904.SUBSTATION,    HIERARCHY.substation.DATA_ID) +
  ctrl(C13904.OUTAGE_TYPE,   outageType) +
  ctrl(C13904.OUTAGE_DATE,   dateStr) +
  ctrl(C13904.START_TIME,    timeStr) +
  ctrl(C13904.DURATION_HOUR, durOpt.hour) +
  ctrl(C13904.DURATION_MIN,  durOpt.min) +
  ctrl(C13904.OUTAGE_STATUS, 'Open') +
  `<CONTROL ID="${C13904.FEEDER_GRID}">` +
    feederGrid +
  `</CONTROL>` +
`</DATA></FORM>`;

  return { xml, EventControlID: SAVE_BTN_OUTAGE };
}

// ── Build Restoration XML (Form 13923) ─────────────────────
export async function buildRestorationXml(ev, scanDate, session, outageId) {
  if (!hasRecordedRestoration(ev)) throw new Error('Restoration requires an actual confirmed endTime');
  const dateStr = formatAppSavyDate(scanDate);
  const endStr  = (ev.endTime).padStart(5, '0');
  // ★ Tier-2.6 fix #2: DATA@DATE = NOW at save time (portal-observed:
  // 04-Sep-2026 04:45:59 = the moment restoration SAVE was clicked).
  const dataDate = nowAppSavyStamp();
  const uniqueId = generateUniqueId();
  // ★ SHORT-REMARK: restoration form's Remarks control (151623)
  // carries the standard restoration code — where supply came back
  // from (live capture had the operator typing "restored"; the
  // office convention now derives it: "Restored Dist End" /
  // "Restored Transco End").
  const remark = pushRestorationRemark(ev);
  // Capture the restore wall-clock time for the report (not sent as a control)
  void endStr;

  const ctrl = (id, val) => `<CONTROL ID="${id}" VALUE="${xmlEscape(val)}" />`;

  /* ★ T79 (T48, live-verified on 1912.uppcl.org 05-Oct-2026): form
     13923 के controls 151614/151646 "Restoration Time (Hour)/(Min)"
     हैं — duration नहीं (GetControlsA captions + UI labels दोनों से
     प्रमाणित; पुराने Tier-2.6 decode ने इन्हें duration समझ लिया था)।
     पहले duration (जैसे 0/5) जाता था → portal का RESTORATION_DATETIME
     गलत बैठता था (12:00 AM दिखा)। अब ev.endTime का hour/min जाता है
     (11:47 → 11/47) — live push से सत्यापित। */
  const endMatch = /^(\d{1,2}):(\d{2})/.exec(String(ev.endTime || ''));
  const restHour = endMatch ? String(Number(endMatch[1])) : '0';
  const restMin  = endMatch ? String(Number(endMatch[2])) : '0';

  const xml =
`<?xml version="1.0"?><FORM IUVLOGINID="${xmlEscape(session.mobileNo)}" USERID="${USERID}" ROLE_ID="${ROLE_ID}" ID="${FORM_RESTORATION}" COMPANY_ID="${COMPANY_ID}" EventControlID="${SAVE_BTN_RESTORATION}" SRC="W"><DATA DATE="${dataDate}">` +
  `<UNIQUEID VALUE="${uniqueId}"/>` +
  `<LATITUDE VALUE="" />` +
  `<LONGITUDE VALUE="" />` +
  ctrl(C13923.ZONE,          HIERARCHY.zone.DATA_ID) +
  ctrl(C13923.CIRCLE,        HIERARCHY.circle.DATA_ID) +
  ctrl(C13923.DIVISION,      HIERARCHY.division.DATA_ID) +
  ctrl(C13923.SUBSTATION,    HIERARCHY.substation.DATA_ID) +
  // ★ Tier-2.6 fix #3: control 151615 must carry the ORIGINAL outage
  // date (= the outage save's control 151784 = the event's scanDate),
  // NOT the restoration date. Live capture: outage 151784=30-Jul-2026
  // and restoration 151615=30-Jul-2026 — identical.
  ctrl(C13923.REST_DATE,     dateStr) +
  ctrl(C13923.DURATION_HOUR, restHour) +
  ctrl(C13923.DURATION_MIN,  restMin) +
  ctrl(C13923.EMPTY_FIELD,   '') +
  ctrl(C13923.REMARKS,       remark) +
  ctrl(C13923.OUTAGE_LINK,   outageId || '') +
`</DATA></FORM>`;

  return { xml, EventControlID: SAVE_BTN_RESTORATION };
}

// ── Upload (POST to UploadSurveyDataNewA) ──────────────────
export async function uploadSurveyData(xml, EventControlID, session, formId) {
  const headers = await buildAuthHeaders(session, formId);
  const body = {
    xmlString:      b64Utf8(xml),
    EventControlID: String(EventControlID),
    DocVersion:     1,
  };
  const resp = await httpRequest('POST', `${APPSAVY_API}/UploadSurveyDataNewA`, {
    headers, body, timeoutMs: 45000,
  });

  if (resp.status === 401) {
    return { ok: false, status: 401, message: 'Session expired — re-login required' };
  }
  if (!resp.ok) {
    return { ok: false, status: resp.status, message: `HTTP ${resp.status}: ${resp.text.slice(0, 200)}` };
  }
  // Try to extract the UNIQUE_OUTAGE_ID from response (needed for restoration)
  const outageIdMatch = resp.text.match(/UNIQUEID[^>]*VALUE="(\d+)"/i) ||
                        resp.text.match(/"outageId"\s*:\s*"?(\d+)"?/i) ||
                        resp.text.match(/<OUTAGE_ID>(\d+)<\/OUTAGE_ID>/i) ||
                        resp.text.match(/RESULTVALUE[^>]*(\d{5,})/i);
  // ★ FIX M2 (05-Sep-2026 audit): the old `resp.text.length < 10` made
  // ANY short body count as success — a 200 with body "ERROR" or "Fail"
  // was green-lit, the modal showed ✓, pending restorations were marked
  // complete, while the server had actually REJECTED the save (silent
  // data loss). Now only a TRULY empty body (trim()==='') is an accepted
  // empty-200; explicit short failure bodies are named failures; any
  // other unrecognised body is an honest "unexpected response" failure
  // so the operator sees the raw text and the entry stays pending.
  //
  // ★ TIER41 (14-Sep-2026, owner-verified data loss "false रिपोर्ट"):
  // 200-OK का दावा अब NEGATIVE-FIRST सख़्त जाँच से गुज़रता है। जड़ें:
  //   (a) /SUCCESS/i SUBSTRING था — "Save **unsuccessful**" जैसी किसी भी
  //       error message में "success" substring मिल जाता है → ok:true →
  //       modal "✅ पुश सफल" दिखाता था जबकि सर्वर ने save REJECT की थी।
  //   (b) server की API convention (live-probed: ValidateLoginDetails
  //       मृत session पर भी 200 + {"Status":"0",...} देता है) — Status:"1"
  //       = success, "0"/अन्य = failure; पुराना कोड इस field को पढ़ता ही
  //       नहीं था।
  //   (c) "success" का word-boundary मैच (unsuccessful कभी नहीं)।
  // empty-200 (live-captured accepted shape) तभी जब कोई negative संकेत न हो।
  const respBody = resp.text.trim();
  let j = null;
  try { j = JSON.parse(respBody); } catch { /* not JSON */ }
  const isObj = !!(j && typeof j === 'object' && !Array.isArray(j));
  const statusField = isObj
    ? String(j.Status ?? j.STATUS ?? j.status ?? '') : '';
  const resultValue = isObj && j.RESULTVALUE !== undefined
    ? String(j.RESULTVALUE) : '';
  const msgField = isObj
    ? String(j.Message ?? j.message ?? '') : respBody;

  const explicitFail =
    /^(error|fail(ed)?|false|exception)\b/i.test(respBody) ||
    /unsuccessful|not\s+sav(e|ed)|not\s+success|session\s+expir|invalid\s+session|unauthor|logout/i.test(respBody) ||
    (statusField !== '' && statusField !== '1');
  const resultOk = explicitFail
    ? false
    : (statusField === '1' ||
       resultValue === '1' ||
       // ★ JSON-quote सहित: {"RESULTVALUE":1} — पुराने regex में `"` अनुमत नहीं था
       /RESULTVALUE["']?\s*[=:]\s*["']?1["']?(?!\d)/i.test(resp.text) ||
       /<STATUS>1<\/STATUS>/i.test(resp.text) ||
       /\b(?:success(?:ful)?|saved)\b/i.test(resp.text) ||
       respBody === ''); // empty 200 = accepted (live-captured)
  return {
    ok: resultOk,
    status: resp.status,
    outageId: outageIdMatch ? outageIdMatch[1] : null,
    message: resultOk ? 'SUCCESS'
      : explicitFail ? `Server rejected: ${msgField.slice(0, 200) || resp.text.slice(0, 200)}`
      : `Unexpected response: ${resp.text.slice(0, 200)}`,
    rawResponse: resp.text.slice(0, 1000),
  };
}

// ★ Tier-2.6: Session heartbeat — POST /UI/ValidateLoginDetails with
// cookies ONLY (no custom headers, no body). The live capture shows the
// portal calls this on every page load; a 200 = session alive, a
// 30x/401 = expired. Cheap pre-flight check before attempting a save.
// ★ FIX M3 (05-Sep-2026 audit): this function existed but had ZERO
// callers (dead code). It is now wired into pushRestorationOnly (and as
// a fail-fast pre-flight in pushEventDual). Extra hardening: a 200 whose
// body is an HTML LOGIN page (the portal's expired-session redirect
// target — fetch follows redirects, so a 302→login lands as 200) is NOT
// alive. `reason` field added for honest reporting.
export async function validateSessionAlive(session) {
  try {
    const resp = await httpRequest('POST', `${APPSAVY_BASE}/UI/ValidateLoginDetails`, {
      headers: session?.cookies
        ? { Cookie: session.cookies, Accept: '*/*' }
        : { Accept: '*/*' },
      body: undefined,
      timeoutMs: 15000,
    });
    // 200 with any body = alive; redirect/401 = expired
    if (resp.status === 200) {
      const looksLoginPage = /<html[\s>]/i.test(resp.text) && /(login|logout|sign\s*in)/i.test(resp.text);
      // ★ TIER41 (14-Sep-2026, live-probed): मृत session पर server HTTP 200 के
      // साथ JSON भेजता है —
      //   {"Status":"0","Message":"Your current session is expired.","Action":"LOGOUT"}
      // पुराना कोड सिर्फ़ HTML login-page देखता था → यह JSON अनदेखा → expired
      // session "alive" मान ली जाती थी → push मृत session से चलता था और
      // सर्वर डाटा नहीं लिखता था। अब server के अपने expiry-signal (Status=0 /
      // Action=LOGOUT / "expired" Message) को पढ़ते हैं।
      let j = null;
      try { j = JSON.parse(String(resp.text || '').trim()); } catch { /* not JSON */ }
      if (j && typeof j === 'object' && !Array.isArray(j)) {
        const status  = String(j.Status ?? j.STATUS ?? j.status ?? '');
        const action  = String(j.Action ?? j.ACTION ?? j.action ?? '');
        const message = String(j.Message ?? j.message ?? j.MESSAGE ?? '');
        if (status === '0' || action === 'LOGOUT' || /expir|invalid|unauthor/i.test(message)) {
          return {
            alive: false, status: resp.status, reason: 'server-expired',
            serverMessage: message || `Status: ${status}`,
          };
        }
        if (status === '1' || /valid|active/i.test(message)) {
          return { alive: true, status: resp.status, reason: 'ok' };
        }
      }
      return {
        alive: !looksLoginPage,
        status: resp.status,
        reason: looksLoginPage ? 'login-page' : 'ok',
      };
    }
    return { alive: false, status: resp.status, reason: `http-${resp.status}` };
  } catch {
    // Network error → alive:false, reason 'network'. Callers treat this
    // as UNKNOWN, not a definitive expiry — the real push still gets a
    // chance to surface the true error.
    return { alive: false, status: 0, reason: 'network' };
  }
}

// ★ Tier-2.6 fix #4: open-outage list lookup (GetRelationalDataA) —
// LIVE-VERIFIED 200 on 04-Sep-2026 with the web session (OTP route).
// The portal does NOT read the outage-id from the save response — after
// saving the trip, form 13923's dependent dropdown (child 151607,
// AC_ID 210470, parent = substation 151609=79) lists OPEN outages;
// the operator picks one → its record id goes into control 151616 and
// its date echoes into 151615.
// ★ XML must be byte-shaped: <IUVLogin> with CAPITAL L (lowercase → HTTP 500,
// A/B-verified), self-closing ` />`, single line. Response shape (live):
//   <RESULT EVENT_CONTROL="151609.0"><RESULTS CHILDCONTROLID="151607"
//   AC_ID="210470" SECCONTROLID="">…rows…</RESULTS></RESULT>
// (empty RESULTS = no open outages right now — observed live).
export async function fetchOpenOutages(session) {
  const xml =
'<?xml version="1.0"?><Request VERSION="2" LANGUAGE_ID="1" LOCATION="">' +
`<Company Company_Id="${COMPANY_ID}" />` +
`<Project Project_Id="${PROJECT_ID}" />` +
`<User User_Id="${xmlEscape(USERID)}" />` +
`<IUVLogin IUVLogin_Id="${xmlEscape(session.mobileNo)}" />` +
`<ROLE ROLE_ID="${ROLE_ID}" />` +
`<Event Control_Id="${C13923.SUBSTATION}" />` +
`<Child Control_Id="${OUTAGE_LIST.CHILD_CONTROL}" Report="HTML" AC_ID="${OUTAGE_LIST.AC_ID}">` +
`<Parent Control_Id="${C13923.SUBSTATION}" Value="${HIERARCHY.substation.DATA_ID}" Data_Form_Id="" XValue="${HIERARCHY.substation.DATA_ID}" YValue="" ZValue=""/>` +
'</Child></Request>';
  const headers = await buildAuthHeaders(session, FORM_RESTORATION);
  const resp = await httpRequest('POST', `${APPSAVY_API}/GetRelationalDataA`, {
    headers,
    body: { inputxml: b64Utf8(xml), DocVersion: 1 },
    timeoutMs: 30000,
  });
  if (resp.status === 401) {
    return { ok: false, status: 401, outages: [], message: 'Session expired' };
  }
  if (!resp.ok) {
    return { ok: false, status: resp.status, outages: [], message: `HTTP ${resp.status}` };
  }
  const outages=parseOpenOutageList(resp.text),src=resp.text.trim();
  const envelope=/<RESULTS\b[^>]*>([\s\S]*?)<\/RESULTS>/i.exec(src);
  let array;try{array=JSON.parse(src)}catch{/* XML */}
  const empty=!!envelope&&!envelope[1].trim()||/<RESULTS\b[^>]*\/>/i.test(src)||Array.isArray(array)&&array.length===0;
  const login=/session.*expir|invalid.*token|<input[^>]*password|"Status"\s*:\s*"?0/i.test(src);
  const rowCount=(src.match(/<(?:Rowset|ROW|RECORD|ITEM)\b/gi)||[]).length;
  const complete=empty||outages.length>0&&outages.every(o=>o.id&&feederKey(o.feeder))&&(!rowCount||rowCount===outages.length)&&(!Array.isArray(array)||array.length===outages.length);
  if(login||!complete)return {ok:false,status:login?401:resp.status,outages:[],message:login?'Session expired':'Open-outage सूची अस्पष्ट है; दोबारा भेजने से पहले स्थिति जाँचें।'};
  return { ok: true, status: resp.status, outages, raw: resp.text.slice(0, 2000) };
}

// Parse the open-outage HTML list → [{id, date, feeder, time}].
// Defensive: the exact markup was not present in the log export
// (requests only), so accept rows like
//   <option value="465081">30-Jul-2026 | 33 KV GAJPUR | 20:00</option>
//   <tr …><td>…</td>…<td>465081</td></tr>
// and any "id near date/feeder" pattern.
export function parseOpenOutageList(text) {
  const src = String(text || '');
  const out = [];
  const seen = new Set();
  const MONTHS = 'Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec';
  const push = (id, label, feederHint, eventTimeKnown=true) => {
    id = String(id || '').trim();
    if (!/^\d{4,}$/.test(id) || seen.has(id)) return;
    seen.add(id);
    out.push({ id, date: pickDate(label, MONTHS), feeder: String(feederHint || pickFeeder(label) || '').trim(), time: pickTime(label),eventTimeKnown });
  };

  // ★ Pattern 0 — LIVE-VERIFIED response shape (04-Sep-2026):
  //   <RESULT EVENT_CONTROL="151609.0"><RESULTS CHILDCONTROLID="151607"
  //   AC_ID="210470" SECCONTROLID="">…rows…</RESULTS></RESULT>
  //   (empty RESULTS = no open outages right now — observed live).
  const resMatch = /<RESULTS[^>]*>([\s\S]*?)<\/RESULTS>/i.exec(src);
  if (resMatch) {
    const inner = resMatch[1];
    // Nested XML row elements (ROW/DATA/RECORD/ITEM)
    // ★ LIVE BUGFIX (07-Sep-2026): पुराने regex का closing-tag
    // alternation `</(?:ROW|DATA|…)>`  `<Rowset>…</DATA_ID>` वाले असली
    // live response में पहले ही `</DATA_ID>` पर बंद हो जाता था (DATA,
    // `</DATA_ID>` का prefix है) → row का आधा हिस्सा कट जाता था →
    // id गायब → 0 पarsed rows (live देखा: entry 480378 मौजूद, list 0)।
    // इलाज: opening/closing एक ही tag-name (backreference \1) से —
    // `<Rowset>…</Rowset>` अब पूरा row देता है और `<DATA_ID …>value
    // </DATA_ID>` cells अंदर रहते हैं।
    const rows = [...inner.matchAll(/<(ROW|DATA|RECORD|ITEM)[^>]*>([\s\S]*?)<\/\1[^>]*>/gi)];
    for (const r of rows) {
      const body = r[2];
      const idFromTag = (/<[^>]*ID[^>]*>(\d{4,})</i.exec(body) || [])[1] || '';
      const cells = [...body.matchAll(/<[^>]+>([^<]*)<\//g)].map(c => stripTags(c[1]));
      const idCell = cells.find(c => /^\d{4,}$/.test(c.trim()));
      // ★ LIVE (07-Sep-2026): feeder एक standalone cell है — उसी से लो,
      // वरना pickFeeder पूरे label पर चलकर अगले field (O/C…) का पहला
      // अक्षर चटका लेता है ('BASGAO RURAL O')।
      const feederCell = cells.find(c => /^(33\s*KV|GOYAL\b)/i.test(c.trim()));
      const eventDate=(/<(?:OUTAGE_DATE|START_DATE|DATE)\b[^>]*>([^<]+)</i.exec(body)||[])[1];
      const eventTime=(/<(?:START_TIME|OUTAGE_TIME|TIME)\b[^>]*>([^<]+)</i.exec(body)||[])[1];
      const onlyEntryDate=/<ENTRYDATE\b/i.test(body)&&!eventDate&&!eventTime;
      push(idCell || idFromTag, eventTime?`${eventDate||pickDate(body,MONTHS)} ${eventTime}`:body.replace(/<[^>]*>/g, ' '), feederCell?.trim(),!onlyEntryDate);
    }
    if (!out.length && inner.trim()) collectHtmlRows(inner, push);
  }

  // Patterns A/B: HTML <option>/<tr> payloads (server may return raw HTML)
  if (!out.length) collectHtmlRows(src, push);
  // Pattern C: JSON array fallback
  if (!out.length) {
    try {
      const arr = JSON.parse(src);
      if (Array.isArray(arr)) {
        for (const o of arr) {
          push(o?.ID ?? o?.id ?? o?.DATA_ID ?? '', JSON.stringify(o));
        }
      }
    } catch { /* not JSON */ }
  }
  return out;
}

function collectHtmlRows(text, push) {
  let m;
  const optRe = new RegExp(
    `<option[^>]*value="(\\d{4,})"[^>]*>([\\s\\S]*?)</option>`, 'gi');
  while ((m = optRe.exec(text)) !== null) push(m[1], m[2]);
  const trRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  while ((m = trRe.exec(text)) !== null) {
    const cells = [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => stripTags(c[1]));
    const idCell = cells.find(c => /^\d{4,}$/.test(c.trim()));
    if (idCell) push(idCell, cells.join(' | '));
  }
}

function stripTags(s) { return String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim(); }
function pickDate(s, months) {
  const t = String(s || '');
  const m = new RegExp(`(\\d{1,2}-(${months})-\\d{4})`, 'i').exec(t);
  if (m) return m[1];
  // ★ LIVE (07-Sep-2026): server की Rowset rows में ENTRYDATE numeric
  // dd-MM-yyyy format में आता है ('07-09-2026 07:06:16') — dd-MMM नहीं।
  const n = /(\d{2}-\d{2}-\d{4})/.exec(t);
  return n ? n[1] : '';
}
function pickFeeder(s) {
  const m = /(33\s*KV[\w\s-]*|GOYAL EDIBLE)/i.exec(String(s || ''));
  return m ? m[1].trim() : '';
}
function pickTime(s) {
  const m = /(\d{1,2}:\d{2})/.exec(String(s || ''));
  return m ? m[1] : '';
}

// Match our just-saved outage against the live open-outage list:
// prefer feeder+date+start-time match, then feeder+date, then newest.
// ★ FIX H1: feeder comparison is now CANONICAL (both sides mapped to the
// internal key) — raw substring compare scored 0 on every
// 'BANSGAON …' vs 'BASGAO …' pair, leaving only date+time to match on.
export function matchOpenOutage(outages, ev, scanDate) {
  if (!Array.isArray(outages) || !outages.length) return null;
  // ★ LIVE (07-Sep-2026): want dd-MMM-yyyy (formatAppSavyDate) है पर
  // server row की ENTRYDATE dd-MM-yyyy numeric — दोनों को yyyy-mm-dd
  // में normalize करके तुलना, वरना date-score हमेशा 0।
  const dateNorm = (d) => {
    const t = String(d || '').trim();
    let m = /^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/.exec(t);
    if (m) {
      const mi = MONTHS_EN.findIndex((x) => x.toLowerCase() === m[2].toLowerCase());
      if (mi >= 0) return `${m[3]}-${String(mi + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    }
    m = /^(\d{1,2})-(\d{1,2})-(\d{4})$/.exec(t);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return t.toLowerCase();
  };
  const wantDate = dateNorm(formatAppSavyDate(scanDate));
  const wantKey = feederKey(ev?.feederName) || feederKey(ev?.feederId) || null;
  const wantFeeder = String(ev?.feederName || '').toUpperCase().replace(/\s+/g, ' ').trim();
  const wantTime = String(ev?.startTime || '').trim();
  const scored = outages.map(o => {
    if(o.eventTimeKnown===false)return {o,score:0};
    let score = 0;
    if (o.date && dateNorm(o.date) === wantDate) score += 4;
    const oKey = feederKey(o.feeder);
    if (wantKey && oKey && oKey === wantKey) {
      score += 2; // canonical feeder match (spelling-proof)
    } else if (wantFeeder && o.feeder && (
      o.feeder.toUpperCase().includes(wantFeeder.replace(/^33\s*KV\s*/, '')) ||
      wantFeeder.includes(o.feeder.toUpperCase().replace(/^33\s*KV\s*/, ''))
    )) {
      score += 1; // legacy fuzzy fallback — weak signal only
    }
    if (wantTime && o.time && o.time === wantTime) score += 1;
    return { o, score };
  });
  scored.sort((a, b) => b.score - a.score);
  const exact=scored.filter(x=>x.score===7);
  return exact.length===1?exact[0].o:null;
}

// ── Dual push with human-like delay ────────────────────────

/* ★ TIER41 (14-Sep-2026): SAVE के बाद SERVER-SIDE VERIFICATION ──
   Owner-report: "एप सर्वर पर डाटा भेज नहीं रहा है और false रिपोर्ट दिखा
   रहा है" — save-response का 200-OK अकेला भरोसेमंद सबूत नहीं है (देखें
   uploadSurveyData का TIER41 नोट)। इसलिए हर सेव के बाद हम सर्वर से ही
   पुष्टि करते हैं — OPEN-OUTAGE LIST (GetRelationalDataA, live-verified
   protocol) में हमारी entry दिखनी चाहिए:
     • outage सेव के बाद   → entry list में होनी CHAHIYE (नई outage तो
       151586="Open" के साथ जाती है) → मिली = VERIFIED (साथ में असली
       outageId भी मिल जाता है — restoration लिंकिंग का आधिकारिक स्रोत)
     • restoration के बाद → entry list से गायब होनी CHAHIYE (restore हुई
       outage बंद हो जाती है) → गायब = VERIFIED
   verdict:
     'verified'   — पुष्टि हुई (outageId भरोसेमंद)
     'missing'    — list मिली पर entry नहीं (DB write→read lag के लिए
                    retries के बाद भी) → सेव सच में नहीं बैठी
     'expired'    — list 401 → session मृत → सेव भी अस्वीकृत
     'unavailable'— list endpoint जवाब नहीं दे पाया (network/HTTP) →
                    पुष्टि नहीं हो सकी (ईमानदार ⚠ नोट के साथ आगे) */
async function verifyOutageOnServer(session, ev, scanDate, { attempts = 3, delayMs = 2000,expectedId=null,baselineIds=null } = {}) {
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let list;
    try {
      list = await fetchOpenOutages(session);
    } catch {
      return { kind: 'unavailable', outageId: null, outages: [] };
    }
    if (list.status === 401) return { kind: 'expired', outageId: null, outages: [] };
    if (!list.ok) return { kind: 'unavailable', outageId: null, outages: [] };
    let hit = expectedId?list.outages.find(o=>String(o.id)===String(expectedId)):matchOpenOutage(list.outages, ev, scanDate);
    if(!hit&&!expectedId&&baselineIds){const fresh=list.outages.filter(o=>o.eventTimeKnown===false&&!baselineIds.includes(String(o.id))&&feederKey(o.feeder)===(feederKey(ev.feederId)||feederKey(ev.feederName)));if(fresh.length===1)hit=fresh[0];}
    if (hit) return { kind: 'verified', outageId: hit.id, outages: list.outages };
    // पहली कोशिश में नहीं मिली — write→read lag संभव; रुक कर दोबारा
    if (attempt < attempts) await sleep(delayMs);
  }
  return { kind: 'missing', outageId: null, outages: [] };
}

// A single event uses the same durable phase journal as a batch. Reloads,
// login expiry and uncertain POST replies therefore cannot re-Create it.
export async function pushEventDual(ev, scanDate, {onProgress,onShouldCancel} = {}) {
  if (isCapacitorOutage(ev)) return {ok:false,outageSaved:false,restorationSaved:false,message:'Capacitor run feeder outage नहीं है।'};
  const queue = await import('./appsavyBulkQueue.js');
  const identity = item => JSON.stringify([item?.kind,item?.scanDate,item?.ev?.feederId||item?.ev?.feederName,item?.ev?.startTime]);
  const job = {kind:'event',ev,scanDate,label:`${ev.feederName||ev.feederId} ${ev.startTime}`};
  const before = queue.snapshot();
  const same = before.items?.length === 1 && identity(before.items[0]) === identity(job);
  if (same && before.phase === 'done') return before.results[0];
  if (['running','paused'].includes(before.phase) && !same) return {ok:false,message:'पहले चालू AppSavy बैच पूरी करें।'};
  const unsubscribe = queue.subscribe(state => {
    onProgress?.({phase:state.currentPhase||state.phase,message:state.pauseReason||queue.PHASE_LABELS[state.currentPhase]||state.label});
    if (state.phase === 'running' && onShouldCancel?.()) queue.cancelBatch();
  });
  try {
    const started = same && before.phase === 'paused' ? queue.resumeBatch() : before.phase === 'running' ? {ok:true} : queue.startBatch([job],{label:job.label});
    if (!started.ok) return {ok:false,message:started.message||'AppSavy बैच शुरू नहीं हो सकी: '+started.reason};
    await queue.drainBatch();
    const state = queue.snapshot(), member = state.groups?.[0]?.members?.[0];
    if (state.phase === 'done') return state.results[0];
    return {ok:false,outageSaved:!!member?.id,outageId:member?.id||null,restorationSaved:false,pendingRestoration:!!member?.id,needLogin:state.needLogin,message:state.pauseReason||'बैच इसी चरण पर रुकी है; स्थिति जाँचकर जारी करें।'};
  } finally { unsubscribe(); }
}

// ── Push ONLY restoration (for Pending Restorations feature) ─
// ★ FIX M3 (05-Sep-2026 audit): previously this pushed straight from
// the STORED outageId (often missing → control 151616 went EMPTY →
// orphan/garbage record on the server) and never checked the session
// (validateSessionAlive was dead code). Now:
//   1. heartbeat pre-flight — definitive expiry fails fast with needLogin
//   2. outage-id resolution — stored id, else live open-outage list
//      lookup (feeder+date+time scoring, same as the dual push)
//   3. NO id resolved → REFUSE to send (keep the entry pending) instead
//      of shipping an empty 151616.
export async function pushRestorationOnly(pendingItem, { onProgress } = {}) {
  const report = (phase, message) => onProgress?.({ phase, message });
  if(!hasRecordedRestoration(pendingItem))return {ok:false,needsRestorationTime:true,message:'पहले वास्तविक बहाली का समय भरें; 24:00 की लेखा-गणना बहाली नहीं है।'};

  const sessionState = await ensureSessionReady();
  if (sessionState.state !== 'ready') {
    return { ok: false, message: 'Session नहीं है', needLogin: true };
  }
  const session = sessionState.session;

  // 1. Heartbeat pre-flight (was dead code — now wired).
  report('check', 'Session heartbeat जाँची जा रही है …');
  const hb = await validateSessionAlive(session);
  if (!hb.alive && hb.reason !== 'network') {
    return {
      ok: false,
      message: 'Session expire हो गई — Settings → AppSavy में दोबारा login करें',
      needLogin: true,
    };
  }
  if (!hb.alive) {
    report('check', '⚠ Heartbeat अनजान (नेटवर्क) — फिर भी push की कोशिश करते हैं …');
  }

  // 2. Outage-id resolution: stored id first, live list-lookup fallback.
  let outageId = pendingItem?.outageId || null;
  if (!outageId) {
    report('lookup', 'Open-outage list से ID खोजी जा रही है …');
    try {
      const list = await fetchOpenOutages(session);
      if (list.ok) {
        const hit = matchOpenOutage(list.outages, pendingItem, pendingItem.scanDate);
        if (hit) {
          outageId = hit.id;
          report('lookup', `✓ Open-outage list से ID मिली: ${hit.id}`);
        } else {
          report('lookup', `⚠ Open-outage list में मैच नहीं मिला (${list.outages.length} entries)`);
        }
      }
    } catch { /* best-effort lookup */ }
  }

  // 3. Refuse to send an empty 151616 — that creates an orphan record.
  if (!outageId) {
    return {
      ok: false,
      message: 'Outage ID resolve नहीं हो सकी — empty restoration भेजने से server पर orphan record बनेगा। बाद में दोबारा try करें (list-lookup) या AppSavy में outage की ID खोजें।',
      noOutageId: true,
    };
  }

  report('restoration', 'Restoration भेजी जा रही है …');
  const ev = {
    endTime: pendingItem.endTime,
    restorationTimeConfirmed: pendingItem.restorationTimeConfirmed,
    durationMins: pendingItem.durationMins,
    remark: pendingItem.remark || 'restored',
    // SHORT-REMARK chain: the stored end (outage-time resolution)
    // decides Transco vs Dist; a (T)/Transco marker in the stored
    // remark is the backstop for legacy pending entries.
    restorationEnd: pendingItem.restorationEnd || undefined,
  };
  const restXml = await buildRestorationXml(ev, pendingItem.scanDate, session, outageId);
  const restResp = await uploadSurveyData(
    restXml.xml, restXml.EventControlID, session, FORM_RESTORATION);

  if (!restResp.ok) {
    return { ok: false, message: restResp.message, outageId, needLogin: restResp.status === 401 };
  }

  // ★ TIER41: restoration की server-side पुष्टि — restore होते ही outage
  // open-list से गायब हो जाती है। अब भी दिखे या verify न हो सके → ईमानदार
  // जवाब (चुपचाप ✓ नहीं — वही "false रिपोर्ट" शिकायत)।
  report('verify', 'Server पर restoration की पुष्टि हो रही है …');
  const rv = await verifyOutageOnServer(session, pendingItem, pendingItem.scanDate, { attempts: 3, delayMs: 2000,expectedId:outageId });
  if (rv.kind === 'verified') {
    // entry अब भी open-list में → restoration सच में नहीं बैठी
    report('verify', '⚠ Restoration verify नहीं हुई — entry अब भी open मिली');
    return {
      ok: false,
      message: '⚠ Save का दावा मिला पर server पर restoration बैठी नहीं दिखी (entry अब भी open है) — दोबारा try करें',
      outageId,
      restorationVerified: false,
    };
  }
  if (rv.kind === 'missing') {
    report('done', '✓ Restoration पुश + server-verify हुई (entry open-list से गायब)');
    return { ok: true, message: '✓ Restoration पुश + server-verify हुई', outageId, restorationVerified: true };
  }
  // unavailable / expired — पुष्टि नहीं हो सकी (save-response ok था)
  report('done', '✓ Restoration पुश हुई · ⚠ server-verify नहीं हो सकी');
  return {
    ok: true,
    message: '✓ Restoration पुश हुई · ⚠ server-verify नहीं हो सकी — portal पर एक बार देख लें',
    outageId,
    restorationVerified: false,
  };
}

// ── Helpers ─────────────────────────────────────────────────
// ★ Tier-2.6 fix #1: 40 hex chars — the portal-observed UNIQUEID length
// (live captures: 7e3e2026b61c951444b80f4d49142a52038c2f6 = 40 hex;
// the old app generated 50 — replicate the portal's exact shape).
function generateUniqueId() {
  let s = '';
  for (let i = 0; i < 40; i++) s += Math.floor(Math.random() * 16).toString(16);
  return s;
}

// ★ Tier-2.6 fix #2: "dd-MMM-yyyy HH:mm:ss" wall-clock stamp =
// the DATA@DATE the portal writes at the moment SAVE is clicked.
const MONTHS_EN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
export function nowAppSavyStamp(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(now.getDate())}-${MONTHS_EN[now.getMonth()]}-${now.getFullYear()} ` +
         `${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
}

function xmlEscape(s) {
  return String(s ?? '').replace(/[<>&"']/g, (c) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;'
  }[c]));
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

// Re-export vault helpers
export { syncSessionFromVault, upsertSession, ensureSessionReady };

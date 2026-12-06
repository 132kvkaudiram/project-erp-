/* ============================================================
   relayOcr.js — ★ T102 (13-Oct-2026, owner idea):
   "फोटो सुपाबेस पर जाए, जैमिनी वहाँ से OCR निकाले"
   ------------------------------------------------------------
   जड़: फ़ोन की पतली uplink से हर OCR में वही बड़ी photo बार-बार
   Google के दूर endpoints पर चढ़ती है — 4-key race में वही photo
   4×, और गाँव के नेट पर हर upload अपनी समय-सीमा खा जाता है।

   इलाज (owner का सुझाव, T102 में लागू): photo एक बार सुपाबेस
   के India-edge (Cloudflare) पर चढ़े; वहाँ बैठा छोटा relay-
   function चारों जैमिनी keys × gemini-3.8-flash की race ख़ुद
   चलाए (datacenter का नेट — 4 keys एक साथ, bandwidth की कोई
   चिंता नहीं) और सिर्फ़ पढ़ा हुआ जवाब वापस भेजे। फ़ोन के नेट
   पर सिर्फ़ 1× upload + कुछ KB का जवाब।

   Deploy (एक बार, ~2 मिनट): supabase/functions/ocr-relay/index.ts
   → Supabase Dashboard → Edge Functions → "New function" → नाम
   "ocr-relay" → कोड paste → Deploy। जब तक function deploy नहीं
   हुआ, ऐप चुपचाप पुराने direct path पर चलती रहती है — 404 =
   relay ग़ायब = no-op (कोई error नहीं, कोई व्यवहार-बदलाव नहीं)।

   Modes (Settings → "सुपाबेस रिले (photo सुपाबेस से)"):
     auto  — direct race पहले; पूरा fail होने पर relay rescue
             (default — function deploy होते ही अपने-आप जुड़ जाता है)
     first — हर OCR सबसे पहले relay से (फ़ोन की pipe पर सिर्फ़ 1×
             upload); relay ग़ायब/फेल → पुराना direct path
     off   — relay कभी नहीं (आज का व्यवहार)
   ============================================================ */

const SUPABASE_URL = (import.meta.env?.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_ANON_KEY = (import.meta.env?.VITE_SUPABASE_KEY || import.meta.env?.VITE_SUPABASE_ANON_KEY || '').trim();
const RELAY_SECRET = (import.meta.env?.VITE_OCR_RELAY_SECRET || '').trim();
export const RELAY_ENDPOINT = SUPABASE_URL ? `${SUPABASE_URL}/functions/v1/ocr-relay` : '';
export const RELAY_MODES = ['auto', 'first', 'off'];

const LS_KEY = 'ocr_relay_mode';

/** 'auto' | 'first' | 'off' (default 'auto')। */
export function getRelayMode() {
  try {
    const v = (typeof localStorage !== 'undefined' && localStorage.getItem(LS_KEY)) || '';
    return RELAY_MODES.includes(v) ? v : 'auto';
  } catch { return 'auto'; }
}
export function setRelayMode(m) {
  if (!RELAY_MODES.includes(m)) return;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(LS_KEY, m);
  } catch { /* private mode — चुपचाप */ }
  _availCache = null; /* mode बदला → उपलब्धता फिर जाँचेगी */
}

/* ── availability probe (10 min cache) ───────────────────
   404 = function deploy नहीं हुआ → false (चुपचाप)। */
let _availCache = null; // {ok:boolean, at:number}
let _relayTransport = null; /* tests inject; null → default */
export function _setRelayTransportForTests(t) { _relayTransport = t; _availCache = null; }
const _post = (url, headers, body, timeoutMs, signal) =>
  (_relayTransport || defaultRelayPost)(url, headers, body, timeoutMs, signal);

export async function relayAvailable({ timeoutMs = 6000, force = false } = {}) {
  if (!_relayTransport && (!RELAY_ENDPOINT || !SUPABASE_ANON_KEY || !RELAY_SECRET)) return false;
  const now = Date.now();
  if (!force && _availCache && now - _availCache.at < 600000) return _availCache.ok;
  let ok = false;
  try {
    const r = await _post(RELAY_ENDPOINT, {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      'x-relay-secret': RELAY_SECRET,
    }, JSON.stringify({ ping: 1 }), timeoutMs, null);
    ok = !!(r && r.ok);
  } catch { ok = false; }
  _availCache = { ok, at: now };
  if (ok) console.log('[relay] ★ सुपाबेस रिले उपलब्ध — photo वहाँ से पढ़ी जा सकती है');
  return ok;
}

/* ── the one relay read ───────────────────────────────────
   photo + prompt → सुपाबेस relay → वहाँ 4 keys race → text वापस।
   null = relay असफल/ग़ायब (कारण एक लाइन में लॉग)।
   NOTE: यहाँ सिर्फ़ RAW TEXT लौटता है — JSON-parse/validate
   caller अपने extract से करता है (direct path जैसा ही)। */
export async function relayGeminiText({
  base64jpeg, prompt, maxOutputTokens = 1024, timeoutMs = 90000, signal = null,
} = {}) {
  if (!_relayTransport && (!RELAY_ENDPOINT || !SUPABASE_ANON_KEY || !RELAY_SECRET)) return null;
  if (!base64jpeg || !prompt) return null;
  if (signal && signal.aborted) return null;
  const t0 = Date.now();
  try {
    const r = await _post(RELAY_ENDPOINT, {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'x-relay-secret': RELAY_SECRET,
    }, JSON.stringify({
      imageBase64: base64jpeg,
      prompt,
      maxOutputTokens,
    }), timeoutMs, signal);
    if (!r || !r.ok) {
      console.log(`[relay] जवाब नहीं आया${r ? ` (HTTP ${r.status})` : ''} — direct path जारी`);
      return null;
    }
    let j = null;
    try { j = JSON.parse(r.text); } catch { j = null; }
    if (j && j.ok === true && typeof j.text === 'string' && j.text.trim()) {
      console.log(`[relay] ★ T102 relay read ✓ ${Date.now() - t0}ms (server key #${(Number(j.keyIndex) || 0) + 1}) — फ़ोन से सिर्फ़ 1 upload गया`);
      return {
        text: j.text,
        finishReason: j.finishReason || null,
        ms: Date.now() - t0,
        keyIndex: Number.isFinite(Number(j.keyIndex)) ? Number(j.keyIndex) : null,
      };
    }
    console.log(`[relay] जवाब अधूरा${j && j.error ? ` — ${String(j.error).slice(0, 100)}` : ''} — direct path जारी`);
    return null;
  } catch (e) {
    console.log(`[relay] असफल (${String(e?.message || e).slice(0, 90)}) — direct path जारी`);
    return null;
  }
}

/* ── transport (ocr.js TIER47 ladder का छोटा रूप) ─────────
   Android APK: core CapacitorHttp (native, no CORS, हर build
   में compiled) → WebView fetch। Node/web: fetch।
   ★ Node TEST-run guard (supabase.js का IS_NODE_TEST_RUN pattern):
   tests की fetch-mock को relay कॉल से बचाओ — test में relay सिर्फ़
   _setRelayTransportForTests से inject होकर ही चलता है। */
const IS_NODE_TEST_RUN = (typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.length > 1 &&
  /(^|[\\/])(test[-_]|.*_test)[^\\/]*\.mjs$/i.test(String(process.argv[1] || '')));

async function defaultRelayPost(url, headers, body, timeoutMs, signal) {
  if (IS_NODE_TEST_RUN && !_relayTransport) {
    return { ok: false, status: 0, text: '' }; /* test-run: relay ग़ायब (चुपचाप no-op) */
  }
  const isNative = typeof window !== 'undefined' &&
    !!window.Capacitor && !!window.Capacitor.isNativePlatform && !!window.Capacitor.isNativePlatform();
  if (isNative) {
    try {
      const mod = await import('@capacitor/core');
      const Http = mod && mod.CapacitorHttp;
      if (Http && typeof Http.request === 'function') {
        let data = body;
        try { data = JSON.parse(body); } catch { /* raw जैसा ही जाए */ }
        const resp = await Promise.race([
          Http.request({
            url, method: 'POST', headers, data,
            connectTimeout: timeoutMs, readTimeout: timeoutMs,
          }),
          new Promise((res) => setTimeout(() => res({ hung: true }), timeoutMs + 5000)),
        ]);
        if (resp && resp.hung) throw new Error(`relay timeout (${Math.round(timeoutMs / 1000)}s)`);
        const txt = typeof resp.data === 'string' ? resp.data : JSON.stringify(resp.data);
        return { ok: resp.status >= 200 && resp.status < 300, status: resp.status, text: txt };
      }
    } catch (e) {
      console.log(`[relay] native transport फेल — fetch try (${String(e?.message || e).slice(0, 70)})`);
    }
  }
  const fr = await fetch(url, {
    method: 'POST', headers, body,
    signal: signal || AbortSignal.timeout(timeoutMs),
  });
  const txt = await fr.text().catch(() => '');
  return { ok: fr.ok, status: fr.status, text: txt };
}

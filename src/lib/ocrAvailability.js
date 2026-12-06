import { quotaRetryInfo } from './ocrProviderPolicy.js';
// Session health, scoped to each key. Never persist or expose API keys.
const unavailableKeys = new Map();
const CACHE_KEY = 'kauriram_gemini_availability_v1';
let hydrated = false;
function fingerprint(key) {
  let n = 2166136261;
  for (const c of String(key)) { n ^= c.charCodeAt(0); n = Math.imul(n, 16777619); }
  return (n >>> 0).toString(16).padStart(8, '0');
}
function hydrate() {
  if (hydrated) return;
  hydrated = true;
  try {
    const rows = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    for (const [id, value] of rows) if (/^[0-9a-f]{8}$/.test(id) && value.until > Date.now()) unavailableKeys.set(id, value);
  } catch { /* Node/private mode/corrupt cache */ }
}
function persist() {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify([...unavailableKeys].filter(([,s]) => s.until > Date.now()))); } catch { /* optional */ }
}

export function resetOcrAvailability() {
  hydrated = true; unavailableKeys.clear();
  try { localStorage.removeItem(CACHE_KEY); } catch { /* optional */ }
}

function retryDelayMs(error, fallback = 60000) {
  const detail = error?.details?.find(d => d?.retryDelay)?.retryDelay;
  if (detail && /^\d+(\.\d+)?s$/.test(detail)) return Number(detail.slice(0, -1)) * 1000;
  const message = String(error?.message || '');
  const match = message.match(/retry in\s+(?:(\d+)h)?(?:(\d+)m)?([\d.]+)s/i);
  return match ? ((Number(match[1] || 0) * 3600) + (Number(match[2] || 0) * 60) + Number(match[3])) * 1000 : fallback;
}

export function noteGeminiUnavailable(key, status, error = {}, now = Date.now(), headers = {}) {
  hydrate();
  let kind;
  if (status === 429) kind = 'quota';
  else if (status === 401 || status === 403) kind = 'permission';
  else if (status === 400 && /API key not valid|API_KEY_INVALID/i.test(error.message || '')) kind = 'invalid-key';
  else return;
  const hint = kind === 'quota' ? quotaRetryInfo(headers,error,'gemini',now) : {};
  const delay = kind === 'quota' ? (hint.retryAt ? hint.retryAt - now : retryDelayMs(error)) : 5 * 60 * 1000;
  const violation = error?.details?.find(d => d.violations)?.violations?.[0];
  unavailableKeys.set(fingerprint(key), { kind, status, until: now + Math.max(1000, delay), resetKnown: !!hint.resetKnown,
    quotaMetric: violation?.quotaMetric || null, quotaId: violation?.quotaId || null, quotaValue: violation?.quotaValue || null,
    message: String(error.message || '').slice(0, 300) });
  persist();
}

export function keyUnavailable(key, now = Date.now()) {
  hydrate();
  const id = fingerprint(key);
  const value = unavailableKeys.get(id);
  if (!value) return null;
  if (value.until <= now) { unavailableKeys.delete(id); persist(); return null; }
  return value;
}

export function unavailableGeminiError(keys, now = Date.now()) {
  const pool = [...new Set(keys)];
  const states = pool.map(key => keyUnavailable(key, now));
  if (!pool.length || states.some(s => !s)) return null;
  const quota = states.filter(s => s.kind === 'quota');
  const denied = states.filter(s => s.kind !== 'quota');
  const retryAt = quota.length ? Math.min(...quota.map(s => s.until)) : null;
  const resetKnown = quota.some(s => s.until === retryAt && s.resetKnown);
  const retry = retryAt ? new Date(retryAt).toLocaleString('hi-IN', { timeZone: 'Asia/Kolkata', hour12: false }) + ' IST' : null;
  const limits=[...new Set(quota.map(s=>[s.quotaId||s.quotaMetric,s.quotaValue?`limit ${s.quotaValue}`:''].filter(Boolean).join(' · ')).filter(Boolean))];
  const freeTier=quota.some(s=>/free.?tier/i.test((s.quotaMetric||'')+' '+(s.quotaId||'')));
  const error = new Error(
    'Gemini 3.8 Flash OCR अभी उपलब्ध नहीं। ' +
    (quota.length ? `${quota.length}/${pool.length} keys पर Google API quota/rate-limit (429) मिला। ` : '') +
    (limits.length?'Google की सीमा: '+limits.join('; ')+'. ':'')+
    (freeTier?'API का free-tier limit मिला है। Google AI/Antigravity सदस्यता API billing tier से अलग है। ':'')+
    (denied.length ? `${denied.length}/${pool.length} keys पर Google की अनुमति नहीं (403/401/invalid key)। ` : '') +
    (retry ? (resetKnown ? `Google की retry सूचना: ${retry} के बाद दोबारा कोशिश करें। ` : `अगली कोशिश ${retry} के बाद होगी; Google ने quota reset का समय नहीं बताया। `) : 'Google project access / API key की अनुमति ठीक करनी होगी। ') +
    'नेटवर्क ने जवाब दिया है; यह धीमे नेटवर्क का प्रमाण नहीं है।' +
    (denied.length ? '\nGoogle: ' + [...new Set(denied.map(s => s.message))].join('; ') : '')
  );
  return Object.assign(error, { terminal: true, kind: 'provider-unavailable', retryAt, resetKnown });
}

// Bridge calls cannot always be cancelled in Android. Stop waiting and stop the
// fallback chain immediately; attach handlers so late native answers are safe.
export async function boundedCall(promise, timeoutMs, signal = null) {
  let timer, abort;
  const aborted = () => Object.assign(new Error('aborted — request budget expired'), { name: 'AbortError' });
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Object.assign(new Error('request deadline exceeded'), { name: 'TimeoutError' })), Math.max(1, timeoutMs));
        abort = () => reject(aborted());
        if (signal?.aborted) abort(); else signal?.addEventListener('abort', abort, { once: true });
      }),
    ]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}

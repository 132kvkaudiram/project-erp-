import { boundedCall } from './ocrAvailability.js';
import { quotaRetryInfo, waitForProvider } from './ocrProviderPolicy.js';

// Model overload is shared across keys. Sending the same page through every
// key cannot bypass it. Serialize this model, retry briefly once, then allow
// the cloud page coordinator to hand only the unfinished page to a backup.
export function createGeminiRequestPolicy({ now = Date.now, wait = waitForProvider, random = Math.random } = {}) {
  const lanes = new Map();
  const health = new Map();
  const busyError = (model, state) => Object.assign(new Error(
    `${model}: Gemini server अभी व्यस्त है (${state.status || 503})। थोड़ी देर बाद स्वतः फिर कोशिश होगी; यह quota समाप्त होने का प्रमाण नहीं है।`
  ), { terminal: true, availability: 'busy', retryAt: state.until, resetKnown: state.resetKnown });

  async function post(model, request, { timeoutMs = 60000, signal } = {}) {
    const deadline = now() + timeoutMs;
    const remaining = () => Math.max(1, deadline - now());
    const check = () => {
      if (signal?.aborted) throw new DOMException('Scan cancelled', 'AbortError');
      if (now() >= deadline) throw Object.assign(new Error('Gemini request deadline exceeded'), { name: 'TimeoutError', terminal: true, availability: 'busy' });
    };
    const previous = lanes.get(model) || Promise.resolve();
    let unlock;
    const locked = new Promise(resolve => { unlock = resolve; });
    // A cancelled waiter must not release the next waiter before the active
    // request finishes. Keep the entire predecessor chain in the lane.
    const tail = previous.catch(() => {}).then(() => locked);
    lanes.set(model, tail);
    try {
      await boundedCall(previous.catch(() => {}), remaining(), signal);
      check();
      const blocked = health.get(model);
      if (blocked?.until > now()) throw busyError(model, blocked);
      for (let attempt = 0; attempt < 2; attempt++) {
        check();
        const response = await boundedCall(request(remaining()), remaining(), signal);
        if (![500, 502, 503, 504].includes(response.status)) {
          // A successful response or key-specific error proves that the
          // shared server can answer. Quota/auth remain handled per key.
          health.delete(model);
          return response;
        }
        let error = {};
        try { error = JSON.parse(await response.text()).error || {}; } catch { /* non-JSON gateway */ }
        const hint = quotaRetryInfo(response.headers, error, 'gemini', now());
        const failures = (health.get(model)?.failures || 0) + 1;
        const backoff = Math.min(2000 * 2 ** Math.min(failures - 1, 6), 120000) + Math.floor(random() * 500);
        const delay = Math.max(backoff, (hint.retryAt || now()) - now());
        const mayRetry = attempt === 0 && delay <= 5000 && deadline - now() >= delay + 5000;
        const state = { failures, status: response.status, resetKnown: !!hint.resetKnown,
          until: now() + (mayRetry ? delay : Math.max(delay, Math.min(30000 * 2 ** Math.max(0, failures - 2), 300000))) };
        health.set(model, state);
        if (!mayRetry) throw busyError(model, state);
        await wait(delay, signal);
      }
    } catch (error) {
      if (error.name === 'TimeoutError') {
        health.set(model, {until:now()+30000,status:'timeout',failures:1,resetKnown:false});
        Object.assign(error, { terminal: true, availability: 'busy', retryAt:now()+30000 });
      }
      throw error;
    } finally {
      unlock();
      if (lanes.get(model) === tail) tail.finally(() => { if (lanes.get(model) === tail) lanes.delete(model); });
    }
  }
  return post;
}

const RETRY_DELAYS = [3000, 10000, 25000];
const UNKNOWN_REASON = 'Supabase ने विफलता का विवरण नहीं दिया।';

export function safeCloudText(value) {
  return String(value ?? '')
    .replace(/(https?:\/\/)[^\s/@]+:[^\s/@]+@/gi, '$1[redacted]@')
    .replace(/([?&])(?:key|apikey|api[_-]?key|access[_-]?token|refresh[_-]?token|token|secret|password)=[^\s&#"']+/gi, '$1[redacted]')
    .replace(/["']?\b(?:apikey|api[_ -]?key|authorization|password|access[_ -]?token|refresh[_ -]?token|service[_ -]?role(?:[_ -]?key)?|token)["']?\s*[=:]\s*(?:"[^"\r\n]*"|'[^'\r\n]*'|(?:Bearer\s+)?[^\s,"'&};]+)/gi, '[redacted]')
    .replace(/\bBearer\s+[^\s,"'&}]+/gi, 'Bearer [redacted]')
    .replace(/\b(?:sb_(?:secret|publishable)_|sk-|gsk_|thk_|AIza)[\w.-]+|\bAQ\.[\w.-]+|\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[redacted]')
    .trim();
}

export function cloudFailure(operation, error) {
  const message = safeCloudText(error?.message || (typeof error === 'string' ? error : '')) || UNKNOWN_REASON;
  const rawStatus = error?.status;
  const status = rawStatus != null && /^\d{1,3}$/.test(String(rawStatus)) ? Number(rawStatus) : null;
  const code = safeCloudText(error?.code || error?.name || '');
  const conflict = !!error?.conflict;
  const answered = status >= 100;
  const transportError = /failed to fetch|fetch failed|networkerror|network (?:request failed|error|unavailable)|err_network|load failed|connection (?:refused|reset)|aborterror|timed? ?out|no internet|^offline$/i;
  const connection = !conflict && !answered && (error?.connection === true || status === 0 || code === 'CLOUD_TIMEOUT' ||
    transportError.test(message) || /^(?:AbortError|TimeoutError|NetworkError)$/i.test(code));
  const retryable = !conflict && (connection || [408, 500, 502, 503, 504].includes(status));
  return { operation, message, code, status, conflict, connection, retryable };
}

export function cloudFailureSummary(failure) {
  if (failure.conflict) return 'फोन और Supabase की readings अलग हैं।';
  if (failure.status === 401 || failure.status === 403 || failure.code === '42501') return 'Supabase ने अनुमति नहीं दी।';
  if (failure.status === 429) return 'Supabase की अनुरोध सीमा पूरी हुई।';
  if (failure.code === 'CLOUD_TIMEOUT') return 'Supabase ने समय पर जवाब नहीं दिया।';
  if (failure.connection) return 'Supabase से संपर्क नहीं हो सका।';
  if (failure.status >= 500) return `Supabase सर्वर त्रुटि (${failure.status})।`;
  return failure.message;
}

/** Keep partial sync failure visible even when another store succeeded. */
export async function runCloudSteps(steps, onResult) {
  const results = [];
  for (const [operation, run] of steps) {
    let result;
    try { result = await run(); }
    catch (error) { result = { ok: false, ...cloudFailure(operation, error) }; }
    if (!result) result = { ok: false, ...cloudFailure(operation, null) };
    onResult?.(operation, result);
    results.push({ ...result, operation });
  }
  const failed = results.filter(result => !result.ok);
  return { ok: !failed.length, count: results.reduce((n, result) => n + (result.count || 0), 0),
    message: failed.length ? failed.map(result => `${result.operation}: ${safeCloudText(result.message) || UNKNOWN_REASON}`).join(' · ') : 'Daily Energy, Supply Position और Tripping का sync पूरा हुआ।', results };
}

export async function cloudRequest(query, timeout = 15000) {
  const controller = new AbortController();
  let timer;
  try {
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(Object.assign(new Error(`Supabase ने ${timeout / 1000} सेकंड में जवाब नहीं दिया।`), { code: 'CLOUD_TIMEOUT' }));
        controller.abort();
      }, timeout);
    });
    const result = await Promise.race([query.abortSignal?.(controller.signal) ?? query, deadline]);
    if (result.error) throw {
      ...result.error,
      message: result.error.message,
      status: result.status ?? result.error.status,
    };
    return result.data;
  } finally {
    clearTimeout(timer);
  }
}

function failuresFor(operation, result) {
  if (result?.ok) return [];
  if (result?.failures?.length) return result.failures.map((error) => cloudFailure(error.operation || operation, error));
  return [cloudFailure(operation, result)];
}

export function createCloudSyncMonitor({ check, sync, onState, onSync, now = Date.now,
  schedule = setTimeout, cancel = clearTimeout }) {
  const issues = new Map();
  let retry = 0;
  let nextRetryAt = null;
  let retryTimer = null;
  let phase = 'checking';
  let flight = null;
  let disposed = false;
  let connected = false;

  function emit() {
    if (disposed) return;
    const grouped = new Map();
    for (const issue of [...issues.values()].flat()) {
      const key = JSON.stringify([issue.message, issue.code, issue.status]);
      const group = grouped.get(key);
      if (group) {
        group.operations = [...new Set([...group.operations, issue.operation])];
        group.at = Math.max(group.at, issue.at);
        group.conflict ||= issue.conflict;
        group.connection ||= issue.connection;
      } else {
        grouped.set(key, { ...issue, operations: [issue.operation] });
      }
    }
    const failures = [...grouped.values()].sort((a, b) => b.at - a.at);
    onState({
      level: phase || (!connected ? 'offline' : failures.length ? 'warn' : 'ok'),
      failures,
      nextRetryAt,
    });
  }

  function record(operation, result) {
    const previous = issues.get(operation) || [];
    const unique = new Map();
    for (const failure of failuresFor(operation, result)) {
      const key = JSON.stringify([failure.operation, failure.message, failure.code, failure.status]);
      if (unique.has(key)) continue;
      const existing = previous.find((issue) => issue.key === key);
      const issue = existing || { ...failure, key, at: now() };
      unique.set(key, issue);
      if (!existing) console.warn('[cloud]', issue.operation, issue.message, issue.status ?? (issue.code || ''), new Date(issue.at).toISOString());
    }
    if (unique.size) issues.set(operation, [...unique.values()]);
    else issues.delete(operation);
    emit();
  }

  function clearRetry() {
    if (retryTimer != null) cancel(retryTimer);
    retryTimer = null;
    nextRetryAt = null;
  }

  function scheduleRetry() {
    const delay = RETRY_DELAYS[retry++];
    if (delay === undefined) return;
    phase = 'checking';
    nextRetryAt = now() + delay;
    retryTimer = schedule(() => {
      retryTimer = null;
      start({ automaticRetry: true });
    }, delay);
  }

  function start({ automaticRetry = false } = {}) {
    if (disposed) return Promise.resolve();
    if (flight) return flight;
    clearRetry();
    if (!automaticRetry) retry = 0;
    phase = 'checking';
    emit();
    flight = (async () => {
      try {
        const result = await check();
        if (disposed) return;
        const checkFailures = failuresFor('Cloud connection', result);
        connected = !checkFailures.some((failure) => failure.connection);
        record('Cloud connection', result);
        if (checkFailures.some((failure) => failure.retryable)) {
          phase = null;
          scheduleRetry();
          return;
        }
        if (!result?.ok) return;
        phase = 'syncing';
        emit();
        const synced = await sync(record);
        if (disposed) return;
        record('Cloud sync', synced?.steps ? { ok: true } : synced);
        if (synced?.ok) issues.delete('Save Daily Energy');
        const syncFailures = failuresFor('Cloud sync', synced);
        if (syncFailures.some((failure) => failure.connection)) connected = false;
        if (syncFailures.some((failure) => failure.retryable)) {
          phase = null;
          scheduleRetry();
        }
        onSync?.(synced);
      } catch (error) {
        if (disposed) return;
        const failure = cloudFailure(phase === 'checking' ? 'Cloud connection' : 'Cloud sync', error);
        record(failure.operation, failure);
        connected = !failure.connection;
        if (failure.retryable) {
          phase = null;
          scheduleRetry();
        }
      } finally {
        flight = null;
        if (!nextRetryAt) phase = null;
        emit();
      }
    })();
    return flight;
  }

  return {
    start,
    report(operation, result) {
      if (disposed) return;
      record(operation, result);
      if (!flight && !nextRetryAt && failuresFor(operation, result).some((failure) => failure.retryable)) {
        start();
      }
    },
    dispose() {
      disposed = true;
      clearRetry();
    },
  };
}

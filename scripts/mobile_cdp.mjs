// Android APK WebView test connection. Requests run on the phone, not on the PC.
export async function connectMobile({ port = 9223, match = 'https://localhost' } = {}) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`,{signal:AbortSignal.timeout(5000)})).json();
  const target = targets.find(t => t.url.startsWith(match));
  if (!target) throw new Error(`APK WebView missing; targets: ${targets.map(t => t.url).join(', ')}`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    const timer=setTimeout(()=>{ws.close();reject(Error('APK WebView connection timeout; keep phone unlocked'))},5000);
    ws.onopen=()=>{clearTimeout(timer);resolve()};ws.onerror=()=>{clearTimeout(timer);reject(Error('APK WebView connection failed'))};
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = e => {
    const msg = JSON.parse(e.data);
    if (!msg.id) { events.push(msg); return; }
    const p = pending.get(msg.id);
    if (!p) return;
    clearTimeout(p.timer); pending.delete(msg.id);
    if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
  };
  const send = (method, params = {}, timeoutMs = 30000) => new Promise((resolve, reject) => {
    const callId = ++id;
    const timer = setTimeout(() => { pending.delete(callId); reject(new Error(`${method} timeout`)); }, timeoutMs);
    pending.set(callId, { resolve, reject, timer });
    ws.send(JSON.stringify({ id: callId, method, params }));
  });
  const evaluate = async (expression, timeoutMs = 30000) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, timeoutMs);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result?.value;
  };
  return { target, send, evaluate, events, close: () => ws.close() };
}

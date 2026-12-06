// ═══════════════════════════════════════════════════════════════
// ★ T102 — Kauriram OCR Relay (owner idea, 13-Oct-2026):
// "अगर जैमिनी को डायरेक्ट मोबाइल अपलोड से दिक्कत है तो फोटो क्रॉप
//  कर के जैसे अपलोड की जाए वो सुपाबेस पर चली जाए और जेमिनी
//  वहां से ocr निकाले तो?"
//
// यही वो function है: फ़ोन photo (base64) + prompt यहाँ भेजता है
// (एक upload — नज़दीकी India-edge पर), यह function सुपाबेस के
// datacenter-नेट से चारों जैमिनी keys × gemini-3.8-flash की race
// चलाता है — पहली वैध पढ़ाई वापस फ़ोन को। कोई vote/monitor नहीं
// (owner directive) — पहला valid जवाब ही FINAL।
//
// ── DEPLOY (एक बार, ~2 मिनट) ────────────────────────────────
// 1. https://supabase.com/dashboard → अपना project (<your-project-ref>)
// 2. बाएँ menu → "Edge Functions" → "Create a function"
// 3. नाम: ocr-relay   (नाम EXACT यही — ऐप इसी URL को कॉल करती है)
// 4. पूरा नीचे वाला कोड paste करें → "Deploy"
// 5. Function → Secrets में GEMINI_KEYS ("k1,k2,...") और RELAY_SECRET सेट करें।
// बस। ऐप अपने-आप पकड़ लेगी (Settings → सुपाबेस रिले → 🔎 रिले
// जाँचें → "✓ रिले deploy है" दिखना चाहिए)।
//
// ── REQUEST (ऐप से) ──────────────────────────────────────────
//   POST { imageBase64, prompt, maxOutputTokens, secret? }
//   ping: { ping: 1 } → { ok: true, pong: true }
// ── RESPONSE ─────────────────────────────────────────────────
//   { ok: true,  text, finishReason, keyIndex, ms }
//   { ok: false, error, attempts: [{ key, status, msg }] }
// ═══════════════════════════════════════════════════════════════

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, apikey, Authorization, x-relay-secret',
};

// Dashboard → Edge Functions → ocr-relay → Secrets में सेट करें:
//   GEMINI_KEYS = "k1,k2,k3,k4"
//   RELAY_SECRET = "<shared-secret-matching-VITE_OCR_RELAY_SECRET>"
const MODEL = 'gemini-3.8-flash';
const PER_KEY_TIMEOUT_MS = 45_000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'POST only' }, 405);

  let body = null;
  try { body = await req.json(); } catch { return json({ ok: false, error: 'invalid JSON body' }, 400); }

  const relaySecret = String(Deno.env.get('RELAY_SECRET') || '').trim();
  if (!relaySecret) {
    return json({ ok: false, error: 'RELAY_SECRET not configured' }, 500);
  }
  if (String(req.headers.get('x-relay-secret') || body.secret || '') !== relaySecret) {
    return json({ ok: false, error: 'bad relay secret' }, 401);
  }
  if (body.ping === 1) return json({ ok: true, pong: true });

  const { imageBase64, prompt } = body;
  if (!imageBase64 || !prompt) return json({ ok: false, error: 'imageBase64 + prompt required' }, 400);

  const pool = String(Deno.env.get('GEMINI_KEYS') || '')
    .split(',').map((s) => s.trim()).filter(Boolean);
  if (!pool.length) return json({ ok: false, error: 'GEMINI_KEYS not configured' }, 500);
  const maxTokens = Math.min(16384, Math.max(256, Number(body.maxOutputTokens) || 1024));

  // ★ T101 semantics server-side: 4 keys एक साथ, पहली वैध पढ़ाई =
  // FINAL — जवाब आते ही बाक़ी के attempts का काम खत्म।
  const shared = new AbortController();
  const t0 = Date.now();
  const attempts = pool.map(async (key, i) => {
    const timed = AbortSignal.any
      ? AbortSignal.any([shared.signal, AbortSignal.timeout(PER_KEY_TIMEOUT_MS)])
      : AbortSignal.timeout(PER_KEY_TIMEOUT_MS);
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
      {
        method: 'POST',
        signal: timed,
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify({
          contents: [{
            role: 'user',
            parts: [
              { text: String(prompt) },
              { inline_data: { mime_type: 'image/jpeg', data: String(imageBase64) } },
            ],
          }],
          generationConfig: { temperature: 0, maxOutputTokens: maxTokens },
        }),
      }
    );
    const j = await r.json().catch(() => null);
    if (!r.ok) {
      const msg = String(j?.error?.message || '').slice(0, 120);
      // 429 = इस key की quota — दूसरी keys race जीत लेंगी
      throw new Error(`HTTP ${r.status}${msg ? ` — ${msg}` : ''}`);
    }
    const cand = j?.candidates?.[0];
    const text = (cand?.content?.parts || []).map((p) => p?.text || '').join('');
    if (!text.trim()) throw new Error('empty response');
    return { text, finishReason: cand?.finishReason || null, keyIndex: i };
  });

  const settled = await Promise.allSettled(attempts);
  const win = settled.find((s) => s.status === 'fulfilled');
  if (win && win.value && win.value.text) {
    try { shared.abort(); } catch { /* already done */ }
    return json({
      ok: true,
      text: win.value.text,
      finishReason: win.value.finishReason,
      keyIndex: win.value.keyIndex,
      ms: Date.now() - t0,
    });
  }
  return json({
    ok: false,
    error: 'all relay keys failed',
    attempts: settled.map((s, i) => ({
      key: `#${i + 1}`,
      status: s.status === 'rejected' ? String(s.reason?.message || s.reason).slice(0, 140) : 'ok-but-not-winner',
    })),
  }, 502);
});

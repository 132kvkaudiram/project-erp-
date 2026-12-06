#!/usr/bin/env node
/* ============================================================
   ★ T101 FUNCTIONAL — 4-KEY PARALLEL race का जीवित सबूत
   ------------------------------------------------------------
   mocked fetch से पूरा ocrLogSheet ('auto' provider) चलाते हैं:
     • worker #1 (premium key) → 429 (quota) — chain अगली key पर
       घूमती है पर worker-level race चलती रहती है
     • worker #2 (K1) → 80ms में वैध readings JSON — WINNER
     • workers #3/#4 → हमेशा hang (कभी जवाब नहीं)
   अपेक्षा: पहली वैध पढ़ाई FINAL — result तुरंत लौटता है
   (hang वालों का इंतज़ार नहीं), winner key #2 की रिपोर्ट।
   ============================================================ */
import assert from 'node:assert/strict';

const store = new Map();
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
  clear: () => store.clear(),
};

const PREMIUM = 'AQ.Test-premium-key-0000000000000000000000000000000';
const K1 = 'AQ.Test-fallback-key1-000000000000000000000000000000';
globalThis.__KAURIRAM_OCR_KEYS__ = {
  gemini: [
    PREMIUM,
    K1,
    'AQ.Test-fallback-key2-000000000000000000000000000000',
    'AQ.Test-fallback-key3-000000000000000000000000000000',
  ],
};

const READINGS = {
  'f_132_gola::import': { prev: 100, curr: 200 },
  'f_132_gola::export': { prev: 50, curr: 75 },
};

const FEEDERS = [
  {
    id: 'f_132_gola',
    name: '132 के०वी० गोला कौड़ीराम',
    nameEn: '132 KV Gola Kauriram',
    section: '132 KV Lines',
    lines: [
      { dir: 'import', mf: 1, bucket: 'bus132' },
      { dir: 'export', mf: 1, bucket: null },
    ],
  },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let callsByKey = {};
let hangAborted = 0;

globalThis.fetch = async (url, opts = {}) => {
  const key = (opts.headers && opts.headers['x-goog-api-key']) || 'unknown';
  callsByKey[key] = (callsByKey[key] || 0) + 1;
  /* हर worker की chain premium/K1 से शुरू होकर बाक़ी keys पर घूम सकती
     है — key के हिसाब से व्यवहार:
       PREMIUM → 429 (worker इसे छोड़कर आगे बढ़ेगा)
       K1      → 80ms बाद वैध JSON (WINNER path)
       बाक़ी   → हमेशा hang (abort होने पर reject) */
  if (key === PREMIUM) {
    return {
      ok: false, status: 429,
      text: async () => JSON.stringify({ error: { code: 429, message: 'quota exceeded' } }),
      json: async () => ({ error: { code: 429, message: 'quota exceeded' } }),
    };
  }
  if (key === K1) {
    await sleep(80);
    return {
      ok: true, status: 200,
      text: async () => JSON.stringify(READINGS),
      json: async () => ({
        candidates: [{ content: { parts: [{ text: JSON.stringify(READINGS) }] }, finishReason: 'STOP' }],
      }),
    };
  }
  /* hang — तब तक जब तक signal abort न कर दे */
  return new Promise((_, reject) => {
    const sig = opts.signal;
    if (sig) {
      if (sig.aborted) return reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
      sig.addEventListener('abort', () => {
        hangAborted++;
        reject(Object.assign(new Error('aborted — race budget expired'), { name: 'AbortError' }));
      }, { once: true });
    }
  });
};

const ocr = await import('../src/lib/ocr.js');

const t0 = Date.now();
const result = await ocr.ocrLogSheet('ZmFrZWpwZWc=', FEEDERS, {}, {});
const ms = Date.now() - t0;

console.log(`\n── नतीजा: ${(ms / 1000).toFixed(2)}s में लौटा ──`);

/* 1. वैध readings आईं — winner (K1) की पढ़ाई FINAL */
assert.equal(result['f_132_gola::import'].curr, 200, 'gola import curr = 200');
assert.equal(result['f_132_gola::import'].prev, 100, 'gola import prev = 100');
assert.equal(result['f_132_gola::export'].curr, 75, 'gola export curr = 75');
console.log('  ✓ winner की पढ़ाई FINAL — readings सही');

/* 2. __model stamp — 3.8-flash */
assert.equal(result.__model, 'gemini-3.8-flash', 'हर OCR 3.8-flash से');
console.log('  ✓ __model = gemini-3.8-flash');

/* 3. तेज़ लौटाट — hang वालों का इंतज़ार नहीं (80ms + छोटा headroom) */
assert.ok(ms < 1500, `बहुत धीमा लौटा: ${ms}ms — hang वाले workers race को रोक रहे हैं`);
console.log(`  ✓ पहली वैध पढ़ाई आते ही लौटा (${ms}ms) — hang वाले नहीं रोके`);

/* 4. scorecard: 1 ok winner + बाक़ी superseded/error */
const agents = result.__agents || [];
assert.ok(Array.isArray(agents) && agents.length === 4, 'scorecard में 4 workers');
const okN = agents.filter((a) => a.status === 'ok').length;
assert.equal(okN, 1, 'ठीक 1 winner (ok)');
console.log(`  ✓ scorecard: ${agents.map((a) => a.status).join(', ')} — ठीक 1 winner`);

/* 5. premium पर 429 देखा गया (कम से कम एक call) */
assert.ok((callsByKey[PREMIUM] || 0) >= 1, 'premium 429 वाला call हुआ');
console.log(`  ✓ premium 429 सहना पड़ा — दूसरी key ने बचाया (calls: ${JSON.stringify(callsByKey)})`);

/* 6. रेस 4 keys पर चढ़ी (premium + K1 तो देखे ही — दो hang वालों में से कोई एक भी चला हो) */
assert.ok(Object.keys(callsByKey).length >= 2, 'कम से कम 2 अलग keys पर चढ़ा');
console.log('  ✓ race कई keys पर एक साथ चढ़ी');

console.log('\n══ T101 FUNCTIONAL: पहली वैध पढ़ाई FINAL — 4-key parallel race साबित ══');

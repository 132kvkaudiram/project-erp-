// PROBE: send the EXACT request body the app sends for ERP OCR
// (same prompt, same responseSchema, same generationConfig overrides,
//  same photo) and dump the FULL error body — the app truncates the
// message at 100 chars, hiding the fieldViolations that say WHICH
// part of the request is invalid.
//
// Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/probe_erp_400.mjs
import { readFileSync } from 'node:fs';

const _ls = {};
globalThis.localStorage = {
  getItem: (k) => _ls[k] ?? null,
  setItem: (k, v) => { _ls[k] = String(v); },
  removeItem: (k) => { delete _ls[k]; },
};

const { buildErpPrompt, buildErpSchema } = await import('../src/lib/erpOcr.js');
const { buildGeminiGenerationConfig } = await import('../src/lib/ocr.js');

let _envText = '';
try { _envText = readFileSync(new URL('../.env', import.meta.url), 'utf8'); } catch {}
const KEY = (process.env.GEMINI_PRIMARY_KEY || _envText.match(/^GEMINI_PRIMARY_KEY=(.*)$/m)?.[1] || '').trim();
if (!KEY) throw new Error('Set GEMINI_PRIMARY_KEY in environment or .env');
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// screenshot case: slots 17–23 selected + peak :30 (18:00–21:00)
const HOURS = [17, 18, 18.5, 19, 19.5, 20, 20.5, 21, 21.5, 22, 23];

const prompt = buildErpPrompt(HOURS);
const schema = buildErpSchema(HOURS);
console.log('[probe] prompt bytes:', prompt.length,
  '| schema bytes:', JSON.stringify(schema).length,
  '| hour keys:', Object.keys(schema.properties).join(','));

const PHOTO = '/home/z/my-project/scripts/erp_photo_1600.jpg';
const b64 = readFileSync(PHOTO).toString('base64');
console.log('[probe] photo base64 KB:', Math.round(b64.length / 1024));

async function attempt(model, genConfigOverride) {
  let genConfig = buildGeminiGenerationConfig(model, schema);
  genConfig.maxOutputTokens = 8192; // erpRead override — same as the app
  if (genConfigOverride) genConfig = { ...genConfig, ...genConfigOverride };
  const body = JSON.stringify({
    contents: [{
      parts: [
        { text: prompt },
        { inline_data: { mime_type: 'image/jpeg', data: b64 } },
      ],
    }],
    generationConfig: genConfig,
  });
  console.log(`\n[probe] ── ${model} (maxOutputTokens=${genConfig.maxOutputTokens}, thinkingConfig=${JSON.stringify(genConfig.thinkingConfig ?? null)}) body=${Math.round(body.length / 1024)}KB`);
  const res = await fetch(`${BASE}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
    body,
  });
  const text = await res.text();
  console.log('[probe] HTTP', res.status);
  try {
    const j = JSON.parse(text);
    if (j.error) {
      console.log('[probe] error.message:', j.error.message);
      if (j.error.status) console.log('[probe] error.status:', j.error.status);
      for (const d of j.error.details || []) {
        if (d.fieldViolations) {
          for (const fv of d.fieldViolations) {
            console.log('[probe] ★ FIELD VIOLATION:', fv.field, '→', fv.description);
          }
        } else if (d['@type']) console.log('[probe] detail:', d['@type']);
      }
    } else {
      console.log('[probe] SUCCESS-ish:', JSON.stringify(j).slice(0, 200));
    }
  } catch { console.log('[probe] raw:', text.slice(0, 500)); }
}

// A) exact app request on the fallback model from the screenshot
await attempt('gemini-3.7-flash');
// B) same on the primary anchor
await attempt('gemini-3.8-flash');
// C) if those 400: strip thinkingConfig
await attempt('gemini-3.7-flash', { thinkingConfig: undefined });

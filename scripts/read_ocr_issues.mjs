#!/usr/bin/env node
/* ============================================================
   read_ocr_issues.mjs — ★ T103 online diagnostic reader
   ------------------------------------------------------------
   ऐप के 🩺 OCR इश्यू panel से फ़ोन जो issues सुपाबेस की
   system_config टेबल में भेजता है (row: ocr_issues_<deviceId>),
   वो service key से पढ़कर हिंदी में छापता है — ताकि मालिक को
   स्क्रीनशॉट भेजने की ज़रूरत ही न पड़े।

   Usage:
     node scripts/read_ocr_issues.mjs [--json] [--device <id>]
   Key: /home/z/my-project/.supabase_service_key (600)
   ============================================================ */
import { readFileSync } from 'node:fs';

let _env = '';
try { _env = readFileSync(new URL('../.env', import.meta.url), 'utf8'); } catch {}
const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || _env.match(/^VITE_SUPABASE_URL=(.*)$/m)?.[1] || '').trim();
if (!SUPABASE_URL) { console.error('✗ VITE_SUPABASE_URL नहीं मिला (.env या env)'); process.exit(1); }
const args = process.argv.slice(2);
const asJson = args.includes('--json');
const devIdx = args.indexOf('--device');
const deviceFilter = devIdx >= 0 ? args[devIdx + 1] : null;

let SERVICE_KEY = '';
try {
  SERVICE_KEY = readFileSync('/home/z/my-project/.supabase_service_key', 'utf8').trim();
} catch {
  /* sandbox-reset fallback — src के पास की copy */
  try {
    SERVICE_KEY = readFileSync('/home/z/my-project/download/SUPABASE-SERVICE-ROLE-KEY.txt', 'utf8').trim();
  } catch {
    console.error('✗ service key नहीं मिली (.supabase_service_key)');
    process.exit(1);
  }
}

const fmtAt = (iso) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || '');
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}-${p(d.getMonth() + 1)} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

const url = deviceFilter
  ? `${SUPABASE_URL}/rest/v1/system_config?key=eq.ocr_issues_${encodeURIComponent(deviceFilter)}&select=*`
  : `${SUPABASE_URL}/rest/v1/system_config?key=like.ocr_issues_*&select=*&order=updated_at.desc`;

const r = await fetch(url, {
  headers: {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
  },
});
if (!r.ok) {
  console.error(`✗ Supabase read fail (HTTP ${r.status}): ${(await r.text()).slice(0, 300)}`);
  process.exit(1);
}
const rows = await r.json();

if (asJson) {
  console.log(JSON.stringify(rows, null, 2));
  process.exit(0);
}

if (!rows.length) {
  console.log('ℹ अभी किसी फ़ोन ने कोई OCR इश्यू ऑनलाइन नहीं भेजा (rows: 0)।');
  console.log('  (ऐप v1.3.43+ में scan फटने पर entries अपने-आप आती हैं)');
  process.exit(0);
}

for (const row of rows) {
  const p = row.payload || {};
  const issues = Array.isArray(p.issues) ? p.issues : [];
  const errs = issues.filter(e => e.level === 'error').length;
  const warns = issues.filter(e => e.level === 'warn').length;
  console.log('════════════════════════════════════════════════');
  console.log(`📱 डिवाइस: ${p.device || row.key.replace(/^ocr_issues_/, '')} · ऐप v${p.appVersion || '?'} · आख़िरी sync: ${fmtAt(p.updatedAt || row.updated_at)}`);
  console.log(`   कुल ${issues.length} entries · 🔴 ${errs} error · 🟡 ${warns} warn · (row updated: ${fmtAt(row.updated_at)})`);
  for (const e of issues.slice(0, 80)) {
    console.log('');
    console.log(`  ${e.level === 'error' ? '🔴' : '🟡'} [${e.flow}] ${fmtAt(e.at)}${e.stage ? ` · ${e.stage}` : ''}${e.ms != null ? ` · ${Math.round(e.ms / 1000)}s` : ''}`);
    if (e.message) console.log(`     ${String(e.message).split('\n')[0].slice(0, 180)}`);
    if (e.net) {
      const nb = [];
      if (e.net.downlink != null) nb.push(`~${e.net.downlink}Mbps`);
      if (e.net.effectiveType) nb.push(e.net.effectiveType);
      if (e.net.netMode && e.net.netMode !== 'fast') nb.push(`${e.net.netMode} (${e.net.netLanes || 2} लेन)`);
      if (nb.length) console.log(`     नेट: ${nb.join(' · ')}`);
    }
    if (e.detail) {
      for (const line of String(e.detail).split('\n').slice(0, 8)) {
        if (line.trim()) console.log(`       ${line.slice(0, 170)}`);
      }
    }
    if (e.extra && Object.keys(e.extra).length) {
      console.log(`     ${Object.entries(e.extra).map(([k, v]) => `${k}: ${v}`).join(' · ').slice(0, 170)}`);
    }
  }
}
console.log('════════════════════════════════════════════════');
console.log(`कुल ${rows.length} डिवाइस row(s) — ${new Date().toLocaleString('en-IN')}`);

#!/usr/bin/env node
/* ═══════════════════════════════════════════════════════════════
   RE-PUSH — Gajpur फीडर trip entry (13-09-2026, 13:54–13:59)
   Owner-approved (14-Sep-2026): "13/09/2026 की तरीक में फीड होगा डाटा"

   ऐप का ASLI code path इस्तेमाल करते हैं (pushEventDual) — यही
   तस्दीक है कि ऐप अब सच की entries करता है:
     1. vault का live session (browser-login 097bee43…)
     2. heartbeat → 3. outage save (form 13904)
     3. TIER41 server-verify (open-outage list में entry दिखनी चाहिए)
     4. human-like wait → 5. restoration save (form 13923)
     5. verify: entry open-list से गायब हो जानी चाहिए
   ═══════════════════════════════════════════════════════════════ */
import { pushEventDual, validateSessionAlive } from '../src/lib/appsavyPush.js';
import { syncSessionFromVault } from '../src/lib/appsavySessionVault.js';

// ── Owner's entry (app Supabase data: 13-09-2026 gajpur O/C&E/F 1× 5min) ──
const ev = {
  feederId: 'gajpur',                 // → FEEDER_ID_MAP → '348' (33 KV GAJPUR)
  feederName: 'gajpur',
  faultType: 'ocef',                  // → mapOutageType → 'Tripping'
  startTime: '13:54',
  endTime: '13:59',
  durationMins: 5,                    // → controls 151397/151399 = 0/5
  remark: 'O/C & E/F Trip Dist End',  // → canonical → same
  location: 'dist',                   // Dist End
};
const scanDate = '13-09-2026';        // ★ owner: entry की तारीख

console.log('═'.repeat(64));
console.log('GAJPUR RE-PUSH — ऐप के असली pushEventDual से');
console.log(`feeder=gajpur(348) type=Tripping date=${scanDate} 13:54→13:59 (5min)`);
console.log('═'.repeat(64));

// Pre-flight: vault session heartbeat
const sess = await syncSessionFromVault();
console.log(`vault session: token=${String(sess?.token).slice(0, 12)}… mobile=${sess?.mobileNo}`);
const hb = await validateSessionAlive(sess);
console.log(`heartbeat: alive=${hb.alive} reason=${hb.reason}` +
  (hb.serverMessage ? ` server="${hb.serverMessage}"` : ''));
if (!hb.alive && hb.reason !== 'network') {
  console.log('✗ सेशन मृत — re-push रद्द।');
  process.exit(2);
}

// ── ऐप का असली dual push ──
const t0 = Date.now();
const result = await pushEventDual(ev, scanDate, {
  onProgress: (p) => console.log(`  [${p.phase}] ${p.message}`),
});
console.log('─'.repeat(64));
console.log(`RESULT (${((Date.now() - t0) / 1000).toFixed(0)}s):`);
console.log(JSON.stringify(result, null, 2));
console.log(result.ok && result.restorationSaved
  ? '\n✓✓ GAJPUR ENTRY अब AppSavy DATABASE में है — outage + restoration दोनों server-verify हुए'
  : '\n⚠ ध्यान दें — परिणाम ऊपर देखें');

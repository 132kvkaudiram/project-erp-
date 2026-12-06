#!/usr/bin/env node
/* Task 4 helper-2 — 13-09-2026 (आज) का पूरा supply_days payload + गजपुर events */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

let _env = '';
try { _env = readFileSync(new URL('../.env', import.meta.url), 'utf8'); } catch {}
const _getEnv = (k) => (process.env[k] || _env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] || '').trim();
const URL = _getEnv('VITE_SUPABASE_URL');
const KEY = _getEnv('VITE_SUPABASE_KEY') || _getEnv('VITE_SUPABASE_ANON_KEY');
if (!URL || !KEY) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY (or VITE_SUPABASE_ANON_KEY) in .env');
const supabase = createClient(URL, KEY, { auth: { persistSession: false } });

const { data, error } = await supabase
  .from('supply_days')
  .select('log_date, updated_at, payload')
  .eq('station_id', 'kaudiram-132kv')
  .in('log_date', ['13-09-2026', '14-09-2026'])
  .order('log_date', { ascending: false });
if (error) { console.log('error:', error.message); process.exit(1); }

for (const row of data) {
  console.log('════════════════════════════════════════════════');
  console.log(`log_date=${row.log_date} updated_at=${row.updated_at}`);
  const p = row.payload || {};
  console.log('savedAt:', p.savedAt);
  const feeders = p.feeders || {};
  for (const [key, val] of Object.entries(feeders)) {
    if (typeof val !== 'object' || val === null) { console.log(`  ${key}: ${val}`); continue; }
    const events = Array.isArray(val.events) ? val.events : [];
    console.log(`  feeder "${key}": keys=[${Object.keys(val).join(',')}] events=${events.length}`);
    for (const e of events) {
      console.log(`    event: ${JSON.stringify(e)}`.slice(0, 400));
    }
    // events के बाहर भी कुछ खास fields दिखाओ
    for (const [k, v] of Object.entries(val)) {
      if (k === 'events') continue;
      const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
      if (s && s !== '{}' && s !== 'null' && s !== '[]') {
        console.log(`    ${k} = ${s}`.slice(0, 300));
      }
    }
  }
}

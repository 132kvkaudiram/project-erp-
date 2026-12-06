#!/usr/bin/env node
/* Task 4 helper — Supabase से ऐप का अपना डेटा: gajpur trip entries
   कब सेव हुईं, क्या shape में — push से पहले की ground truth। */
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';

let _env = '';
try { _env = readFileSync(new URL('../.env', import.meta.url), 'utf8'); } catch {}
const _getEnv = (k) => (process.env[k] || _env.match(new RegExp(`^${k}=(.*)$`, 'm'))?.[1] || '').trim();
const URL = _getEnv('VITE_SUPABASE_URL');
const KEY = _getEnv('VITE_SUPABASE_KEY') || _getEnv('VITE_SUPABASE_ANON_KEY');
if (!URL || !KEY) throw new Error('Set VITE_SUPABASE_URL and VITE_SUPABASE_KEY (or VITE_SUPABASE_ANON_KEY) in .env');
const STATION_ID = 'kaudiram-132kv';
const supabase = createClient(URL, KEY, { auth: { persistSession: false } });

console.log('══ Supabase: ऐप का ground-truth डेटा ══');

// 1. supply_days — हाल के 3 दिन
const { data: days, error: derr } = await supabase
  .from('supply_days')
  .select('log_date, updated_at, payload')
  .eq('station_id', STATION_ID)
  .order('updated_at', { ascending: false })
  .limit(5);
if (derr) console.log('supply_days error:', derr.message);
else {
  console.log(`\n■ supply_days (नवीनतम ${days.length}):`);
  for (const d of days) {
    const p = d.payload || {};
    const evs = [];
    // feeders/events किसी भी shape में हो सकते हैं — खोजो
    const scan = (obj, path) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) {
        for (const item of obj) {
          if (item && typeof item === 'object' &&
              /gajpur/i.test(JSON.stringify(item))) evs.push({ path, item });
          else scan(item, path);
        }
        return;
      }
      for (const [k, v] of Object.entries(obj)) scan(v, `${path}.${k}`);
    };
    scan(p.events, 'events');
    scan(p.feeders, 'feeders');
    const gajpurHits = evs.filter(e => /gajpur/i.test(JSON.stringify(e.item)));
    const feederGajpur = JSON.stringify(p).match(/gajpur/gi)?.length || 0;
    console.log(`  ${d.log_date} (upd ${d.updated_at}) — payload keys: [${Object.keys(p).join(', ')}]` +
      (feederGajpur ? ` · "gajpur" ${feederGajpur} जगह` : ''));
    if (gajpurHits.length) {
      for (const g of gajpurHits.slice(0, 4)) {
        console.log(`    ★ gajpur @${g.path}:`, JSON.stringify(g.item).slice(0, 300));
      }
    }
  }
}

// 2. system_config की सारी keys — pending store / रिपोर्ट आदि
const { data: cfg, error: cerr } = await supabase
  .from('system_config')
  .select('key, updated_at, payload')
  .order('updated_at', { ascending: false })
  .limit(20);
if (cerr) console.log('system_config error:', cerr.message);
else {
  console.log(`\n■ system_config keys (${cfg.length}):`);
  for (const c of cfg) {
    const s = JSON.stringify(c.payload || {});
    console.log(`  ${c.key} (upd ${c.updated_at}) — ${s.length} chars` +
      (/gajpur/i.test(s) ? ' · ★ gajpur शामिल' : ''));
  }
}

// 3. हाल की entries में से trip-type events का सार (कोई भी feeder)
if (days?.length) {
  console.log('\n■ नवीनतम दिन की सभी trip-type events:');
  const p = days[0].payload || {};
  const found = [];
  const scan2 = (obj, path) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      for (const item of obj) {
        if (item && typeof item === 'object' && (item.type || item.kind || item.startTime)) {
          found.push({ path, item });
        } else scan2(item, path);
      }
      return;
    }
    for (const [k, v] of Object.entries(obj)) scan2(v, `${path}.${k}`);
  };
  scan2(p, 'p');
  for (const f of found.slice(0, 12)) {
    console.log(`    @${f.path}:`, JSON.stringify(f.item).slice(0, 260));
  }
  if (!found.length) console.log('    (कोई event-shape नहीं मिला — payload ऊपर देखें)');
}

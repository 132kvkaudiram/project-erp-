/* Validate master-schema.sql against the app's upsert contracts.
 * Checks (static, no Postgres needed):
 *   1. All 5 tables the code writes to exist in the SQL with matching
 *      conflict-target columns (PK / onConflict keys).
 *   2. Every column the app's upsert payloads send exists in the DDL.
 *   3. Seed JSON contains every key of appsavySessionVault.emptyVault().
 *   4. Idempotency: every CREATE TABLE has IF NOT EXISTS, every policy
 *      has DROP POLICY IF EXISTS, bucket insert has ON CONFLICT DO NOTHING.
 *   5. Non-destructive seed: conflict-update uses new || existing order.
 */
import { readFileSync } from 'node:fs';
import assert from 'node:assert';

const sql = readFileSync(new URL('../supabase/master-schema.sql', import.meta.url), 'utf8');

let passed = 0, failed = 0;
const check = (name, cond) => {
  if (cond) { passed++; console.log(`  ✓ ${name}`); }
  else { failed++; console.log(`  ✗ ${name}`); }
};

console.log('── 1. Tables + conflict targets ──');
const tables = {
  energy_days: ['station_id', 'log_date'],
  energy_meta: ['station_id'],
  supply_days: ['station_id', 'log_date'],
  tripping_records: ['station_id', 'month_key'],
  system_config: ['key'],
};
for (const [t, cols] of Object.entries(tables)) {
  check(`create table if not exists public.${t} present`,
    new RegExp(`create table if not exists public\\.${t}\\b`, 'i').test(sql));
  // PK can be table-constraint form OR inline column form.
  const pkTable = new RegExp(`primary key \\(${cols.join('\\s*,\\s*')}\\)`, 'i');
  const pkInline = cols.length === 1 &&
    new RegExp(`${cols[0]}\\s+text\\s+primary\\s+key`, 'i');
  check(`${t} primary key (${cols.join(', ')})`,
    pkTable.test(sql) || (pkInline !== false && pkInline.test(sql)));
}

console.log('── 2. Columns the app upserts ──');
const colRe = (t, c) =>
  new RegExp(`create table if not exists public\\.${t}[\\s\\S]{0,2000}?${c}\\s+[a-z]`, 'i');
for (const c of ['station_id', 'log_date', 'payload', 'updated_at'])
  check(`energy_days.${c}`, colRe('energy_days', c).test(sql));
check('energy_meta.feeders', colRe('energy_meta', 'feeders').test(sql));
check('energy_meta.station', colRe('energy_meta', 'station').test(sql));
for (const c of ['station_id', 'log_date', 'payload', 'updated_at'])
  check(`supply_days.${c}`, colRe('supply_days', c).test(sql));
for (const c of ['station_id', 'month_key', 'record_date', 'tripping', 'max_load',
                 'voltage', 'capacitor_hours', 'daily_cap_hours', 'daily_cap_hours_manual',
                 'tripping_manual', 'capacitor_run_hours_manual', 'updated_at'])
  check(`tripping_records.${c}`, colRe('tripping_records', c).test(sql));
for (const c of ['key', 'payload', 'updated_at'])
  check(`system_config.${c}`, colRe('system_config', c).test(sql));
check('tripping migration: add column if not exists daily_cap_hours',
  /add column if not exists\s+daily_cap_hours\b/i.test(sql));

console.log('── 3. Vault seed keys (emptyVault contract) ──');
const vaultKeys = ['mobileNo', 'password', 'token', 'aesKey', 'aesIv',
                   'iuvLogin', 'roleId', 'cookies', 'regToken', 'nativeLoginAt', 'lastUpdated'];
const seedBlock = sql.match(/values \('appsavy_session', '\{[\s\S]*?\'::jsonb\)/)?.[0] || '';
for (const k of vaultKeys) check(`seed has "${k}"`, seedBlock.includes(`"${k}"`));
check('vault key name is appsavy_session', /'appsavy_session'/.test(sql));

console.log('── 4. Idempotency ──');
check('all 5 creates use IF NOT EXISTS',
  (sql.match(/create table if not exists/gi) || []).length === 5);
check('5 DROP POLICY IF EXISTS',
  (sql.match(/drop policy if exists/gi) || []).length === 5);
check('bucket insert on conflict do nothing',
  /on conflict \(id\) do nothing/i.test(sql));
check('RLS enabled on all 5 tables',
  (sql.match(/enable row level security/gi) || []).length === 5);

console.log('── 5. Non-destructive seed ──');
check('conflict update preserves existing payload (new || existing order)',
  /'\{"regToken": null, "nativeLoginAt": null\}'::jsonb\s*\|\|\s*public\.system_config\.payload/i.test(sql));

console.log('── 6. Camera/OCR layer untouched sanity (source contracts) ──');
const ocrSrc = readFileSync(new URL('../src/lib/ocr.js', import.meta.url), 'utf8');
const rpSrc = readFileSync(new URL('../src/lib/remarksParser.js', import.meta.url), 'utf8');
check('energy prompt SCOPE line (Daily Energy ONLY)',
  ocrSrc.includes('DAILY ENERGY register ONLY'));
check('remarks prompt dedicated section line',
  rpSrc.includes('TRIP / BREAKDOWN (B/D) / SHUTDOWN (S/D) / ROSTERING (roasting) remarks section'));
check('bilingual block in remarks prompt', rpSrc.includes('BILINGUAL (HINDI/DEVANAGARI'));
check('Hindi digit rule in energy prompt', ocrSrc.includes('०-९→0-9'));

console.log('──────────────────────────────────────────────');
console.log(failed === 0 ? `✅ ${passed}/${passed + failed} checks passed` : `❌ ${failed} FAILED of ${passed + failed}`);
process.exit(failed === 0 ? 0 : 1);

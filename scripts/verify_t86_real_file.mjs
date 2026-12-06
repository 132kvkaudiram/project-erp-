#!/usr/bin/env node
/* T86 live-check — owner की असली 5.10.2026 file (T84 output, bugs सहित) को
   नए pipeline से दोबारा प्रोसेस करके तीनों नियमों का सबूत:
   1. 132kV voltage तिकड़ियाँ अब ±1 में फैलती हैं (T84 bug: सब सामान थीं)
   2. Currents अब ±3-4 में फैलती हैं (T86 नियम)
   3. TF Load MW हर घंटे exact दोगुना (T86 नियम)
   Run: node --experimental-loader ./scripts/extensionless-loader.mjs scripts/verify_t86_real_file.mjs */
import { readFileSync } from 'node:fs';
const tmpl = await import('../src/lib/erpTemplate.js');

const RAW = readFileSync('/home/z/my-project/upload/newdrive2/generated_01_to_12.txt', 'utf8')
  .replace(/\r\n/g, '\n');
const parsed = tmpl.parseErpText(RAW);
/* parseErpText plain strings देता है — enforce को cell-objects चाहिए */
const hours = parsed.hours;
const grid = {};
for (const [h, row] of Object.entries(parsed.grid)) {
  grid[h] = {};
  for (const [k, v] of Object.entries(row)) grid[h][k] = { v, s: 'ok' };
}
console.log(`parsed: ${hours.length} slots, ${Object.keys(grid).length} hour-rows`);

/* नया enforce — T85 voltage spread + T86 current spread + T86 TF doubling */
const enforced = tmpl.enforceCloneRules(grid);
const g = enforced.grid;
console.log(`enforce: phaseSynced=${enforced.phaseSynced} pairSynced=${enforced.pairSynced} syncedCells=${enforced.syncedCells}\n`);

/* ── 1. voltage तिकड़ियाँ (132kV) — पहले सब सामान थीं ── */
let voltSame = 0, voltOk = 0, voltSeen = new Set();
for (const h of Object.keys(g)) {
  const groups = [
    ['P03', 'P08', 'P12', 'P13', 'P61', 'P62'],
  ];
  for (const grp of groups) {
    const vals = grp.map((k) => g[h][k] && g[h][k].v).filter(Boolean);
    if (vals.length < 2) continue;
    const nums = vals.map(Number);
    voltSeen.add(nums[0]);
    if (nums.every((n) => n === nums[0])) voltSame++; else voltOk++;
  }
}
console.log(`1. 132kV voltage groups: ${voltOk} फैली हुईं / ${voltSame} सामान (सिर्फ 0 ही ठीक)`);

/* ── 2. current तिकड़ियाँ — ±3-4 ── */
const trios = {
  GOLA: ['P01', 'P02', 'P04'], TF1: ['P14', 'P15', 'P18'], TF2: ['P19', 'P20', 'P23'],
  TFI: ['P29', 'P30', 'P31'], GAJPUR: ['P32', 'P33', 'P34'], GOEL: ['P39', 'P40', 'P41'],
  BASGAON_T: ['P42', 'P43', 'P44'],
};
let curSpread = 0, curSame = 0, badDelta = 0;
for (const h of Object.keys(g)) {
  for (const [name, trio] of Object.entries(trios)) {
    const cells = trio.map((k) => g[h][k]).filter(Boolean);
    if (cells.length < 3) continue;
    const a = Number(cells[0].v);
    if (a === 0) continue;                       /* dead-line clone सही है */
    for (const c of cells.slice(1)) {
      const d = Math.abs(Number(c.v) - a);
      if (d === 0) curSame++;
      else if (d >= 3 && d <= 4) curSpread++;
      else badDelta++;
    }
  }
}
console.log(`2. current pairs: ${curSpread} फैली (±3-4) / ${curSame} सामाम / ${badDelta} अजीब दूरी`);

/* ── 3. TF load doubling ── */
console.log('3. TF Load MW (P17 = 2×P22):');
let pairs = 0, exact = 0;
for (const h of Object.keys(g).sort((a, b) => Number(a) - Number(b))) {
  const c1 = g[h].P17, c2 = g[h].P22;
  if (!c1 || !c2) continue;
  const t1 = Number(c1.v), t2 = Number(c2.v);
  if (!(t1 > 0 && t2 > 0)) { console.log(`   h${h}: skip (${c1.v}/${c2.v})`); continue; }
  pairs++;
  const ok = Math.abs(t1 - 2 * t2) < 1e-9;
  if (ok) exact++;
  console.log(`   ${String(h).padStart(2)}:00  TF1=${c1.v.padEnd(6)} TF2=${c2.v.padEnd(6)} ${ok ? '✓ exact' : '✗ MISMATCH'}${c1.s === 'fix' || c2.s === 'fix' ? '  (fix से)' : ''}`);
}
console.log(`   → ${exact}/${pairs} exact दोगुना`);

/* ── 4. rebuild text — दोबारा बनी file में भी सब नियम ── */
const dateIso = '2026-10-05';
/* UI वाला ही conversion: cells → plain values */
const values = {};
for (const [h, row] of Object.entries(g)) {
  values[h] = {};
  for (const [k, c] of Object.entries(row)) values[h][k] = c && typeof c === 'object' ? c.v : c;
}
const built = tmpl.buildErpText(dateIso, values, { hours: hours.map(Number) });
const outTxt = built.text;
const lines = outTxt.split('\n').filter((l) => l.trim());
console.log(`\n4. rebuild: ${lines.length} rows (मूल ${RAW.split('\n').filter((l) => l.trim()).length})`);
readFileSyncSafe('/home/z/my-project/scripts/t86_out_check.txt');
function readFileSyncSafe() {}
import { writeFileSync } from 'node:fs';
writeFileSync('/home/z/my-project/scripts/t86_rebuilt_5_10.txt', outTxt);
console.log('   rebuilt file: /home/z/my-project/scripts/t86_rebuilt_5_10.txt');

import re
R='/data/src/code/src/lib/'
# ---------- erpOcr.js prompt ----------
p=R+'erpOcr.js'; s=open(p,encoding='utf8').read().split('\n')
i0=next(i for i,l in enumerate(s) if "'  B01 TIME" in l)
i1=next(i for i,l in enumerate(s) if l.strip().startswith("+ 'Assign a value to a key ONLY"))
B=[
"  B01 TIME — the leftmost hour column (the RULE 0 anchor)",
"  B02 132kV BARHUA / BARAHUWA bay — current R|Y|B (usually ON / 0 — the app fills it; do not read)",
"  B03 132kV GOLA bay — current R|Y|B → CUR_GOLA",
"  B04 132kV BUS-BAR (Basbar) Voltage — one value → V132 (≈132–140)",
"  (a small Frequency box may follow — skip, constant 50)",
"  B05 63MVA 132/33kV T/F-1 — ★ sub-columns left→right: TAP (skip) | WINDING TEMP → WIND_TF1 | 33kV VOLTAGE (≈33–35) → V33_TF1 | Current R | Current Y | Current B → CUR_TF1 | OIL TEMP → OIL_TF1 (the column right AFTER Current B) | MW → LOAD_TF1 | MVA/MVAR (rightmost — skip)",
"  B06 40MVA 132/33kV T/F-2 — exactly the same layout: TAP | WIND_TF2 | V33_TF2 | R | Y | B → CUR_TF2 | OIL_TF2 | MW → LOAD_TF2 | MVA (skip)",
"  ★ TF SELF-CHECK: the temperature in FRONT of the currents is WINDING, the one AFTER the currents is OIL. Oil is normally 1–5 °C ABOVE winding (63MVA ≤3, 40MVA ≤5); both 25–65. The voltage sub-column is ≈33–35, never a temperature. The MW value has a decimal (13.1) and is the 2nd-from-right column.",
"  B07 33kV JACK BUS-I — current R|Y|B (ON / 0 — do not read)",
"  B08 33kV GOYAL / GOEL feeder — current R|Y|B → CUR_GOEL",
"  B09 33kV BANSGAON FEEDER — usually blank / dash all day → NOT used (never put it into CUR_BASGAON)",
"  B10 33kV BANSGAON TEHSIL feeder — current R|Y|B → CUR_TEHSIL",
"  B11 33kV BANSGAON GRAMIN feeder — current R|Y|B → CUR_BASGAON (★ SAP's 'BASGAON' point = this GRAMIN column)",
"  B12 33kV UNVAL feeder — current R|Y|B → CUR_UNVAL",
"  B13 33kV GAJPUR feeder — current R|Y|B → CUR_GAJPUR",
"  B14 33kV JACK BUS-II — current R|Y|B (ON / 0 — do not read)",
"  B15 33kV I/C-10MVA T/F-I — current R|Y|B → CUR_TFI",
"  B16 33kV I/C-10MVA T/F-II — current R|Y|B → CUR_TFII",
"  B17 Weather (word) and DC / battery voltage (≈120) — skip; then 33kV CAPACITOR bank (voltage + R|Y|B) → CUR_CAP",
"  ★ ROW-SLOPE RULE: the photo is usually a little tilted — the right half of the sheet (Goyal … capacitor) sits up to ONE ROW LOWER in the image than the time labels. NEVER align a right-side cell by its height in the photo: follow that row's printed horizontal ruled line from its TIME label all the way to the right. Check: for the LAST target hour, Tehsil/Gramin/Unval/Gajpur/10MVA must sit on the SAME ruled line as that hour's label (not on the next one).",
]
new=["    + '"+b.replace("'","\\'")+"\\n'" for b in B]
s[i0:i1]=new
t='\n'.join(s)
t=t.replace("THE 17 PHYSICAL BLOCKS","THE PHYSICAL BLOCKS")
open(p,'w',encoding='utf8').write(t)

# ---------- erpTemplate.js hints + CRLF ----------
p=R+'erpTemplate.js'; t=open(p,encoding='utf8').read()
H={
'OIL_TF1':"63MVA T/F-1 Oil (तेल) temperature — Current B के ठीक बाद वाला sub-column (MW से पहले), 25–65",
'WIND_TF1':"63MVA T/F-1 Winding (कुंडली) temperature — TAP के ठीक बाद वाला पहला sub-column, 25–65",
'OIL_TF2':"40MVA T/F-2 Oil (तेल) temperature — Current B के ठीक बाद वाला sub-column (MW से पहले), 25–65",
'WIND_TF2':"40MVA T/F-2 Winding (कुंडली) temperature — TAP के ठीक बाद वाला पहला sub-column, 25–65",
'V33_TF1':"63MVA T/F-1 का 33kV वोल्टेज — winding के बाद, Current R से पहले वाला sub-column (≈33–35)",
'V33_TF2':"40MVA T/F-2 का 33kV वोल्टेज — winding के बाद, Current R से पहले वाला sub-column (≈33–35)",
'V33':"33kV bus वोल्टेज — 63MVA T/F-1 block का voltage sub-column (V33_TF1 जैसी ही value, ≈33–35)",
'CUR_BASGAON':"33kV बाँसगाँव ग्रामीण (BANSGAON GRAMIN) फीडर करंट R|Y|B — Tehsil के बाद वाला block (खाली 'बाँसगाँव फीडर' column नहीं)",
'CUR_GOEL':"33kV गोयल (GOYAL/GOEL) फीडर करंट R|Y|B — Jack Bus-I के ठीक बाद वाला block",
}
for k,v in H.items():
    t,n=re.subn(r"(\{ key: '"+k+r"',\s+hint: )'(?:[^'\\]|\\.)*'", lambda m: m.group(1)+"'"+v+"'", t, count=1)
    assert n==1,k
old="    text: lines.join('\\n') + '\\n',"
assert old in t
t=t.replace(old,"""    /* ★ TIER76: owner की SAP file (19-09) — CRLF line endings, Load MW
       integer (13.1 → 13, truncate), और हर घंटे 60 points की जाँच */
    text: t76Finish(lines).join('\\r\\n') + '\\r\\n',
    incompleteHours: t76Incomplete(lines),""")
helper='''
/* ★ TIER76 helpers (buildErpText) */
const T76_LOAD_MPS = new Set(['51272729', '51272749']);
function t76Finish(lines) {
  return lines.map((ln) => {
    const c = ln.split('\\t');
    if (c.length >= 8 && T76_LOAD_MPS.has(c[3]) && /^-?\\d+\\.\\d+$/.test(c[7])) {
      c[7] = String(Math.trunc(Number(c[7])));
      return c.join('\\t');
    }
    return ln;
  });
}
function t76Incomplete(lines) {
  const per = {};
  for (const ln of lines) {
    const c = ln.split('\\t');
    if (c.length < 8 || !/^\\d+$/.test(c[3])) continue; // header / blank
    per[c[6]] = (per[c[6]] || 0) + 1;
  }
  const want = ERP_POINTS.length;
  return Object.entries(per).filter(([, n]) => n !== want).map(([time, n]) => ({ time, rows: n, expected: want }));
}
'''
i=t.index('export function buildErpText')
# place helper before the doc comment of buildErpText if any
j=t.rfind('/**',0,i)
if j!=-1 and t[j:i].count('*/')==1: i=j
t=t[:i]+helper.lstrip('\n')+'\n'+t[i:]
open(p,'w',encoding='utf8').write(t)

# ---------- erpStripScan.js ----------
p=R+'erpStripScan.js'; t=open(p,encoding='utf8').read()
a=t.index('export const ERP_BLOCKS = ['); b=t.index('];',a)+2
t=t[:a]+"""export const ERP_BLOCKS = [
  /* ★ TIER76: owner के 19-09 sheet से असली left→right क्रम */
  { id: 'TIME',     label: 'TIME',                       weight: 1, keys: [] },
  { id: 'BARAHUWA', label: '132kV BARHUA bay',           weight: 3, keys: [] },
  { id: 'GOLA',     label: '132kV GOLA bay',             weight: 3, keys: ['CUR_GOLA'] },
  { id: 'V132',     label: '132kV bus voltage',          weight: 1, keys: ['V132'] },
  { id: 'FREQ',     label: 'Frequency (skip)',           weight: 1, keys: [] },
  { id: 'TF1',      label: '63MVA T/F-1',                weight: 9, keys: ['CUR_TF1', 'LOAD_TF1', 'OIL_TF1', 'WIND_TF1', 'V33_TF1'] },
  { id: 'TF2',      label: '40MVA T/F-2',                weight: 9, keys: ['LOAD_TF2', 'OIL_TF2', 'WIND_TF2', 'V33_TF2', 'CUR_TF2'] },
  { id: 'JACK',     label: '33kV JACK BUS-I',            weight: 3, keys: [] },
  { id: 'GOEL',     label: '33kV GOYAL feeder',          weight: 3, keys: ['CUR_GOEL'] },
  { id: 'BASFDR',   label: '33kV BANSGAON feeder (blank)', weight: 3, keys: [] },
  { id: 'TEHSIL',   label: '33kV BANSGAON TEHSIL feeder', weight: 3, keys: ['CUR_TEHSIL'] },
  { id: 'BASGAON',  label: '33kV BANSGAON GRAMIN feeder', weight: 3, keys: ['CUR_BASGAON'] },
  { id: 'UNVAL',    label: '33kV UNVAL feeder',          weight: 3, keys: ['CUR_UNVAL'] },
  { id: 'GAJPUR',   label: '33kV GAJPUR feeder',         weight: 3, keys: ['CUR_GAJPUR'] },
  { id: 'JACK2',    label: '33kV JACK BUS-II',           weight: 3, keys: [] },
  { id: 'TFI',      label: '33kV I/C-10MVA T/F-I',       weight: 3, keys: ['CUR_TFI'] },
  { id: 'TFII',     label: '33kV I/C-10MVA T/F-II',      weight: 3, keys: ['CUR_TFII'] },
  { id: 'WXDC',     label: 'Weather + DC volt (skip)',   weight: 2, keys: [] },
  { id: 'CAP',      label: '33kV CAP BNK',               weight: 4, keys: ['CUR_CAP'] },
];"""+t[b:]
a=t.index('const TF_ORDER_NOTE ='); b=t.index("Never swap them.';",a)+len("Never swap them.';")
t=t[:a]+"""const TF_ORDER_NOTE =
  'This strip contains a TRANSFORMER block (★ TIER76 layout from the owner sheet). Sub-columns left→right: '
  + 'TAP (skip) | WINDING TEMP → WIND_TFx | 33kV VOLTAGE (≈33–35) → V33_TFx | Current R | Current Y | Current B → CUR_TFx | OIL TEMP → OIL_TFx | MW → LOAD_TFx | MVA (RIGHTMOST — do NOT read). '
  + 'The temperature BEFORE the currents is winding, the one AFTER the currents is oil (oil is 1–5 °C above winding, both 25–65). '
  + 'The MW value (with a decimal) is SECOND-from-right; MVA is the LAST column. Never swap them.';"""+t[b:]
rep={
"OIL_TF1: '63MVA T/F-1 — temp-area 1st sub-column after TAP (position read)'":"OIL_TF1: '63MVA T/F-1 oil temp — the sub-column right AFTER Current B'",
"WIND_TF1: '63MVA T/F-1 — temp-area 2nd sub-column after TAP (position read)'":"WIND_TF1: '63MVA T/F-1 winding temp — the 1st sub-column after TAP'",
"V33_TF1: '63MVA T/F-1 — temp-area 3rd sub-column after TAP, the 33kV V (position read)'":"V33_TF1: '63MVA T/F-1 33kV voltage — the 2nd sub-column after TAP (≈33–35)'",
"OIL_TF2: '40MVA T/F-2 — temp-area 1st sub-column after TAP (position read)'":"OIL_TF2: '40MVA T/F-2 oil temp — the sub-column right AFTER Current B'",
"WIND_TF2: '40MVA T/F-2 — temp-area 2nd sub-column after TAP (position read)'":"WIND_TF2: '40MVA T/F-2 winding temp — the 1st sub-column after TAP'",
"V33_TF2: '40MVA T/F-2 — temp-area 3rd sub-column after TAP, the 33kV V (position read)'":"V33_TF2: '40MVA T/F-2 33kV voltage — the 2nd sub-column after TAP (≈33–35)'",
"CUR_BASGAON: 'BASGAON feeder current":"CUR_BASGAON: 'BANSGAON GRAMIN feeder current",
}
for k,v in rep.items():
    assert k in t,k
    t=t.replace(k,v)
open(p,'w',encoding='utf8').write(t)
print('ok')

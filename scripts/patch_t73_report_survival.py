#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TIER73 — AI OCR SCAN REPORT FIX (owner issue 02-Oct-2026, evening)
Problem: "करंट वर्शन में ai की ocr scan रिपोर्ट जनरेट नहीं होती है"
Root causes found (code-verified against T70/T71/T72 sources):
  R1. The 🏁 per-AI report lives in React state (ocrStats) and is WIPED by
      the [dateIso] effect (setOcrStats(null) ×2) — the post-scan sheet-date
      modal ("शीट की तारीख़") triggers exactly this, so the report dies before
      the operator ever scrolls to it. Worse: the fresh grid is replaced by
      an old saved set for that date.
  R2. ErpUpload unmounts on every section switch ({tab === 'erp' && …}) —
      grid + report are in-memory only → gone.
  R3. The 🏁 block sits BELOW all hint lines — even when alive it hides
      below the fold (owner screenshots cut exactly there).
  R4. Strip-scan abstains silently ("no grid") instead of showing why.
Fixes:
  F1. keepScanRef guard: sheet-date modal date-change skips saved-set load;
      date-change no longer nulls ocrStats (report carries scanDate tag).
  F2. 'erp_last_scan_snap' localStorage snapshot (grid+hours+stats, 12h TTL)
      + mount-restore — survives section switch & app restart.
  F3. 🏁 block moved to TOP of the जाँच-रिपोर्ट card + scan-date label.
  F4. strip-scan abstainReason surfaces in the ✗ reader line.
  F5. Version bump vc26/1.3.16 → vc27/1.3.17 + README changelog.
"""
import sys, io, re

P = 'src/components/ErpUpload.jsx'
L = 'src/lib/erpOcr.js'
G = 'android/app/build.gradle'
R = 'README.md'

def rd(p):
    with io.open(p, encoding='utf-8') as f: return f.read()
def wr(p, s):
    with io.open(p, 'w', encoding='utf-8') as f: f.write(s)

fails = []
def patch(path, anchor, repl, n=1, tag=''):
    s = rd(path)
    c = s.count(anchor)
    if c != n:
        fails.append(f'{path} [{tag}] anchor count {c} != {n}')
        return
    wr(path, s.replace(anchor, repl, n))
    print(f'  ✓ {tag}')

# ────────────────────────────────────────────────────────────
# F1a — gridRef + keepScanRef declarations
# ────────────────────────────────────────────────────────────
patch(P,
'''  /* ── the editable grid { hour: { Pxx: { v, s, alt? } } } ── */
  const [grid, setGrid] = useState({});
  const [ocrStats, setOcrStats] = useState(null);''',
'''  /* ── the editable grid { hour: { Pxx: { v, s, alt? } } } ── */
  const [grid, setGrid] = useState({});
  const [ocrStats, setOcrStats] = useState(null);
  /* ★ TIER73: (a) gridRef — scan पूरा होने पर merged grid का snapshot
     लेने के लिए current value चाहिए (async handler में stale closure
     से बचने के लिए); (b) keepScanRef — post-scan sheet-date modal से
     आई तारीख़-बदलाव पर saved-set load रोकने का guard: fresh scan ही
     उस तारीख़ का data है, पुराना saved set उसे मिटा देता था। */
  const gridRef = useRef(grid);
  useEffect(() => { gridRef.current = grid; }, [grid]);
  const keepScanRef = useRef(false);''', 1, 'F1a refs')

# ────────────────────────────────────────────────────────────
# F1b — date effect: guard + no ocrStats wipe
# ────────────────────────────────────────────────────────────
patch(P,
'''  /* load a saved set when the date changes */
  useEffect(() => {
    let dead = false;''',
'''  /* load a saved set when the date changes */
  useEffect(() => {
    /* ★ TIER73: sheet-date modal (post-scan) से आया date-change — fresh
       scan का ही data है, saved-set load नहीं (warna पुराना save fresh
       grid को replace कर देता था)। */
    if (keepScanRef.current) { keepScanRef.current = false; return; }
    let dead = false;''', 1, 'F1b guard')

patch(P,
'''          setGrid(migrateGridKeys(set.grid || {}));
          if (set.hours?.length) setHours(migrateHours(set.hours));
          setOcrStats(null);''',
'''          setGrid(migrateGridKeys(set.grid || {}));
          if (set.hours?.length) setHours(migrateHours(set.hours));
          /* ★ TIER73: 🏁 AI-रिपोर्ट अब date बदलने से नहीं मिटती — अपनी
             scan की तारीख़ के साथ जीवित रहती है (label में दिखती है)। */''',
      1, 'F1b keep-report-1')

patch(P,
'''          // nothing saved for this date → keep grid empty, don't nuke user edits silently?
          // date switch means a different sheet — reset.
          setGrid({});
          setOcrStats(null);''',
'''          // nothing saved for this date → keep grid empty, don't nuke user edits silently?
          // date switch means a different sheet — reset.
          setGrid({});''', 1, 'F1b keep-report-2')

# ────────────────────────────────────────────────────────────
# F2a — snapshot restore on mount (right after the date effect)
# ────────────────────────────────────────────────────────────
patch(P,
'''    return () => { dead = true; };
  }, [dateIso]);

  /* ── hour chips ────────────────────────────────────────── */''',
'''    return () => { dead = true; };
  }, [dateIso]);

  /* ★ TIER73: section-बदलाव (☰ menu) / app-restart के बाद आख़िरी scan
     वापस लाओ — grid + hours + 🏁 report तीनों snapshot से जी उठते हैं
     (12 घंटे तक)। "AI रिपोर्ट जनरेट नहीं होती" की एक बड़ी जड़ यही थी:
     ErpUpload हर section-switch पर unmount होकर पूरा in-memory state
     (grid + report) खो देता था। */
  useEffect(() => {
    try {
      const raw = localStorage.getItem('erp_last_scan_snap');
      if (!raw) return;
      const snap = JSON.parse(raw);
      if (!snap || !snap.date || !snap.grid || typeof snap.grid !== 'object') return;
      if (!Object.keys(snap.grid).length) return;
      if (Date.now() - (snap.at || 0) > 12 * 3600 * 1000) return; /* बहुत पुरानी बात */
      keepScanRef.current = true; /* mount-wale ख़ाली date-load को रोको */
      setDateIso(snap.date);
      if (snap.hours?.length) setHours(migrateHours(snap.hours));
      setGrid(migrateGridKeys(snap.grid));
      setOcrStats(snap.stats || null);
    } catch { /* non-fatal */ }
  }, []);

  /* ── hour chips ────────────────────────────────────────── */''',
      1, 'F2a restore')

# ────────────────────────────────────────────────────────────
# F2b — scan completion: tag report + persist snapshot
# ────────────────────────────────────────────────────────────
patch(P,
'''      setGrid(prev => enforceCloneRules(applyErpScan(prev, result)).grid);
      setOcrStats(result.__stats || null);''',
'''      const nextGrid = enforceCloneRules(applyErpScan(gridRef.current, result)).grid;
      setGrid(nextGrid);
      /* ★ TIER73: report अब scan की तारीख़ लेकर जीती है + पूरे scan का
         snapshot localStorage में — section/app बंद होने पर भी सब
         वापस मिलेगा (12 घंटे तक)। */
      const stats73 = result.__stats || null;
      if (stats73 && typeof stats73 === 'object') stats73.scanDate = dateIso;
      setOcrStats(stats73);
      try {
        if (stats73) localStorage.setItem('erp_last_scan_snap', JSON.stringify({
          at: Date.now(), date: dateIso, hours: result.hours || hours,
          grid: nextGrid, stats: stats73,
        }));
      } catch { /* quota — non-fatal */ }''', 1, 'F2b snapshot')

# ────────────────────────────────────────────────────────────
# F2c — history load: snapshot follows the loaded set (report cleared)
# ────────────────────────────────────────────────────────────
patch(P,
'''  const loadHistorySet = (set) => {
    setDateIso(set.date);
    setHours(migrateHours(set.hours?.length ? set.hours : DEFAULT_ERP_HOURS));
    setGrid(migrateGridKeys(set.grid || {}));
    setOcrStats(null);
    setToast({ kind: 'success', msg: `📂 ${isoToDdmmyyyy(set.date)} का saved grid load हुआ।` });
  };''',
'''  const loadHistorySet = (set) => {
    setDateIso(set.date);
    setHours(migrateHours(set.hours?.length ? set.hours : DEFAULT_ERP_HOURS));
    setGrid(migrateGridKeys(set.grid || {}));
    setOcrStats(null);
    /* ★ TIER73: जो देखा जा रहा है वही वापस आए — snapshot history-set
       पर shift (उसकी report नहीं होती, stats null)। */
    try {
      localStorage.setItem('erp_last_scan_snap', JSON.stringify({
        at: Date.now(), date: set.date,
        hours: migrateHours(set.hours?.length ? set.hours : DEFAULT_ERP_HOURS),
        grid: migrateGridKeys(set.grid || {}), stats: null,
      }));
    } catch { /* non-fatal */ }
    setToast({ kind: 'success', msg: `📂 ${isoToDdmmyyyy(set.date)} का saved grid load हुआ।` });
  };''', 1, 'F2c history-snap')

# ────────────────────────────────────────────────────────────
# F1c+F2d — sheet-date modal button: guard + retag + snapshot move
# ────────────────────────────────────────────────────────────
patch(P,
'''            <button className="btn-primary w-full text-sm" onClick={() => {
              setDateIso(sheetDateMismatch.sheet);
              setSheetDateMismatch(null);
              setDateModalDone(true);
              setToast({ kind: 'success', msg: `✓ तारीख़ शीट के मुताबिक ${sheetDateMismatch.sheet} कर दी गई।` });
            }}>''',
'''            <button className="btn-primary w-full text-sm" onClick={() => {
              /* ★ TIER73: तारीख़ बदल रहे हैं पर fresh scan का data ही इस
                 तारीख़ का है — saved-set से replace नहीं होगा, 🏁 report
                 की तारीख़ भी अपने आप शीट के मुताबिक, snapshot भी shift। */
              keepScanRef.current = true;
              const sh73 = sheetDateMismatch.sheet;
              setDateIso(sh73);
              setOcrStats(s => (s && typeof s === 'object') ? { ...s, scanDate: sh73 } : s);
              try {
                const raw = localStorage.getItem('erp_last_scan_snap');
                if (raw) { const snap = JSON.parse(raw); snap.date = sh73; localStorage.setItem('erp_last_scan_snap', JSON.stringify(snap)); }
              } catch { /* non-fatal */ }
              setSheetDateMismatch(null);
              setDateModalDone(true);
              setToast({ kind: 'success', msg: `✓ तारीख़ शीट के मुताबिक ${sh73} — fresh scan, grid और AI रिपोर्ट सुरक्षित हैं।` });
            }}>''', 1, 'F1c modal-guard')

# ────────────────────────────────────────────────────────────
# F3 — move the 🏁 block to the TOP of the जाँच-रिपोर्ट card
#      (delete from bottom, insert right after the chips row)
# ────────────────────────────────────────────────────────────
OLD_BLOCK = '''          {ocrStats && (
            <div className="mt-2 pt-2 border-t border-slate-100">
              <div className="text-[10px] text-slate-500 font-mono">
                🏁 इस स्कैन की टाइमिंग — {ocrStats.readersOk}/{ocrStats.racers || ocrStats.readers?.length || 6} पढ़ पाए · {ocrStats.slots || '?'} स्लॉट · {ocrStats.chunkCount || 1} भाग · {Math.round((ocrStats.totalMs || 0) / 1000)}s · {ocrStats.mode === 'assign' ? 'विभाजन: एक AI = एक भाग' : 'race: सब AI हर भाग पर'}
              </div>'''
NEW_BLOCK = '''          {ocrStats && (
            <div className="mt-2 pt-2 border-t border-slate-100">
              <div className="text-[10px] text-slate-500 font-mono">
                🏁 {ocrStats.scanDate && ocrStats.scanDate !== dateIso ? `${isoToDdmmyyyy(ocrStats.scanDate)} की स्कैन की टाइमिंग — ` : 'इस स्कैन की टाइमिंग — '}{ocrStats.readersOk}/{ocrStats.racers || ocrStats.readers?.length || 6} पढ़ पाए · {ocrStats.slots || '?'} स्लॉट · {ocrStats.chunkCount || 1} भाग · {Math.round((ocrStats.totalMs || 0) / 1000)}s · {ocrStats.mode === 'assign' ? 'विभाजन: एक AI = एक भाग' : 'race: सब AI हर भाग पर'}
              </div>'''
patch(P, OLD_BLOCK, NEW_BLOCK, 1, 'F3 retag-headline')

# now physically move: the whole block (headline + readers map + close) sits
# after the const-hint; cut it and re-insert right after the chips row.
src = rd(P)
m = re.search(
    r"\n          \{ocrStats && \(\n            <div className=\"mt-2 pt-2 border-t border-slate-100\">.*?\n          \)\}\n(?=\n          \{stats\.const > 0)",
    src, re.DOTALL)
if not m:
    fails.append('F3 move: ocrStats block not found before stats.const')
else:
    block = m.group(0)
    src2 = src.replace(block, '\n', 1)
    # strip a doubled blank line where the block was removed
    src2 = src2.replace('\n\n\n          {/*', '\n\n          {/*', 1)
    CHIPS_END = '''            {(stats.zeroWords > 0 || ocrStats?.wordZeros > 0) && (
              <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800">🔤 word→0 {stats.zeroWords + (ocrStats?.wordZeros || 0)}</span>
            )}
          </div>
'''
    if src2.count(CHIPS_END) != 1:
        fails.append('F3 move: chips row end anchor count != 1')
    else:
        moved = CHIPS_END + block.lstrip('\n') + '\n'
        src2 = src2.replace(CHIPS_END, moved, 1)
        wr(P, src2)
        print('  ✓ F3 move-to-top')

# ────────────────────────────────────────────────────────────
# F4 — strip-scan honest abstain reason (erpOcr.js)
# ────────────────────────────────────────────────────────────
patch(L,
'''      okChunks: stripReport.blocksScanned, totalChunks: stripReport.blocks,
      avgMs: null, fillPct: null, ...stripReport,
    }] : []),''',
'''      okChunks: stripReport.blocksScanned, totalChunks: stripReport.blocks,
      avgMs: null, fillPct: null, ...stripReport,
      /* ★ TIER73: abstain की वजह भी रिपोर्ट में दिखे — चुपचाप गायब
         होने की जगह honest ✗ line ("केवल N भरोसेमंद blocks…" आदि)। */
      ...(stripReport.abstainReason ? { lastError: stripReport.abstainReason } : {}),
    }] : []),''', 1, 'F4 strip-reason')

# ────────────────────────────────────────────────────────────
# F5 — version bump + README changelog
# ────────────────────────────────────────────────────────────
patch(G, 'versionCode 26', 'versionCode 27', 1, 'F5 vc')
patch(G, 'versionName "1.3.16"', 'versionName "1.3.17"', 1, 'F5 vn')

readme = rd(R)
entry = '''## Changelog — TIER73 (v1.3.17, 02-Oct-2026) — AI SCAN-REPORT SURVIVAL (owner: "AI की OCR scan रिपोर्ट जनरेट नहीं होती")

- **जड़ 1 — तारीख़-बदलाव रिपोर्ट मिटाता था**: scan के तुरंत बाद आने वाला sheet-date modal ("शीट की तारीख़" चुनें) `dateIso` बदलता था → `[dateIso]` effect तुरंत `setOcrStats(null)` कर देता था — 🏁 per-AI रिपोर्ट operator तक पहुँचने से पहले ही मर जाती थी; साथ ही fresh grid पुराने saved-set से replace हो जाता था। अब `keepScanRef` guard: modal की तारीख़-बदलाव पर saved-set load नहीं, और कोई भी तारीख़-बदलाव रिपोर्ट नहीं मिटाता (report अपनी scan-tarikh का label लेकर जीती है)।
- **जड़ 2 — section-switch सब कुछ खो देता था**: `{tab === 'erp' && <ErpUpload/>}` — हर ☰ menu-switch पर component unmount → grid + report दोनों in-memory state खो जाते थे (grid तो Push के बिना कभी save ही नहीं होता था)। अब `erp_last_scan_snap` localStorage snapshot (grid + hours + 🏁 report, 12 घंटे TTL) — section बदलें या app बंद करें, वापस आइए: पिछला scan पूरा खड़ा मिलेगा।
- **जड़ 3 — रिपोर्ट card के सबसे नीचे दबी थी**: 🏁 ब्लॉक hints (🌡/🛠/🔤/⚡) के नीचे आता था — screenshot में ठीक वहीं कटता था। अब वह जाँच-रिपोर्ट card के सबसे ऊपर (chips के तुरंत बाद) है + scan की तारीख़ भी label में ("28-09-2026 की स्कैन की टाइमिंग — …")।
- **बोनस — strip-scan की honest वजह**: बारीक जाँच abstain करे तो अब ✗ line में वजह दिखती है ("केवल N भरोसेमंद blocks…"), चुपचाप "no grid" नहीं।
- Guards: `scripts/test_t73_report_survival.mjs` (15 checks)।

'''
wr(R, entry + readme)
print('  ✓ F5 README')

print()
if fails:
    print('FAILED ANCHORS:')
    for f in fails: print('  ✗ ' + f)
    sys.exit(1)
print('ALL TIER73 PATCHES APPLIED.')

#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""TIER73 fix-up — the 3 anchors whose exact bytes differed from the first pass."""
import sys, io, re

P = 'src/components/ErpUpload.jsx'
L = 'src/lib/erpOcr.js'

def rd(p):
    with io.open(p, encoding='utf-8') as f: return f.read()
def wr(p, s):
    with io.open(p, 'w', encoding='utf-8') as f: f.write(s)

fails = []

# ── 1. keep-report-2 (trailing space after 'silently? ') ──
s = rd(P)
a1 = "          // nothing saved for this date \u2192 keep grid empty, don't nuke user edits silently? \n          // date switch means a different sheet \u2014 reset.\n          setGrid({});\n          setOcrStats(null);"
if s.count(a1) == 1:
    s = s.replace(a1, "          // nothing saved for this date \u2192 keep grid empty, don't nuke user edits silently? \n          // date switch means a different sheet \u2014 reset.\n          setGrid({});", 1)
    print('  ✓ keep-report-2 (trailing space)')
else:
    fails.append('keep-report-2 count=%d' % s.count(a1))

# ── 2. move ocrStats block to top of card ──
# block = from '\n          {ocrStats && (' to the '\n          )}\n' that closes it,
# it is the LAST element inside the stats card (ends right before '\n        </div>\n      )}\n\n      {/* ── THE GRID')
m = re.search(r"\n          \{ocrStats && \(\n            <div className=\"mt-2 pt-2 border-t border-slate-100\">.*?\n          \)\}\n(?=        </div>\n      \)\}\n\n      \{/\* \u2500\u2500 THE GRID)", s, re.DOTALL)
if not m:
    fails.append('move: ocrStats block regex not found')
else:
    block = m.group(0)            # includes leading \n and trailing \n
    s2 = s.replace(block, '\n', 1)
    chips_end = "            {(stats.zeroWords > 0 || ocrStats?.wordZeros > 0) && (\n              <span className=\"px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800\">\U0001F524 word\u21920 {stats.zeroWords + (ocrStats?.wordZeros || 0)}</span>\n            )}\n          </div>\n"
    if s2.count(chips_end) != 1:
        fails.append('move: chips_end count=%d' % s2.count(chips_end))
    else:
        moved = chips_end + block.lstrip('\n')  # block keeps its own trailing \n
        if not moved.endswith('\n'):
            moved += '\n'
        s2 = s2.replace(chips_end, moved, 1)
        # tidy: collapse any triple blank line left behind at the old spot
        s2 = re.sub(r'\n{3,}(\n          \{stats\.const)', r'\n\1', s2)
        s = s2
        wr(P, s)
        print('  ✓ F3 move-to-top')

# ── 3. strip-scan abstain reason (two-line form) ──
s3 = rd(L)
a3 = "      okChunks: stripReport.blocksScanned,\n      totalChunks: stripReport.blocks,\n      avgMs: null,\n      fillPct: null,\n      ...stripReport,\n    }] : []),"
if s3.count(a3) == 1:
    s3 = s3.replace(a3,
"""      okChunks: stripReport.blocksScanned,
      totalChunks: stripReport.blocks,
      avgMs: null,
      fillPct: null,
      ...stripReport,
      /* \u2605 TIER73: abstain \u0915\u0940 \u0935\u091c\u0939 \u092d\u0940 \u0930\u093f\u092a\u094b\u0930\u094d\u091f \u092e\u0947\u0902 \u0926\u093f\u0916\u0947 \u2014 \u091a\u0941\u092a\u091a\u093e\u092a \u0917\u093e\u092f\u092c
         \u0939\u094b\u0928\u0947 \u0915\u0940 \u091c\u0917\u0939 honest \u2717 line \u2014 no grid \u0928\u0939\u0940\u0902\u0964 */
      ...(stripReport.abstainReason ? { lastError: stripReport.abstainReason } : {}),
    }] : []),""", 1)
    wr(L, s3)
    print('  ✓ F4 strip-reason (two-line form)')
else:
    fails.append('strip-reason count=%d' % s3.count(a3))

if fails:
    print('FAILED:'); [print('  ✗ ' + f) for f in fails]; sys.exit(1)
print('FIX-UP COMPLETE.')

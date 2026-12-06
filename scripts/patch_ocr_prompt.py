#!/usr/bin/env python3
"""Patch ocr.js to improve the OCR prompt with:
1. Bansgaon feeder disambiguation (Feeder I vs Tehsil vs Gramin)
2. Row-by-row numbered mapping
3. Existing-reading preservation: if prev is already filled, only fill curr
"""
import re

OCR_PATH = '/home/z/my-project/substation-energy-log/src/lib/ocr.js'

with open(OCR_PATH, 'r') as f:
    content = f.read()

# ── 1. Replace buildPrompt function (lines 299-368) ──
# Find the old buildPrompt function block
old_start = content.find('/* ============================================================\n   Prompt builder (shared by Gemini + MiMo)')
old_end_marker = '\n}\n\nfunction buildResponseSchema(feeders) {'
old_end = content.find(old_end_marker, old_start)

if old_start == -1 or old_end == -1:
    # Try alternate marker
    old_start = content.find('function buildPrompt(feeders) {')
    old_end = content.find(old_end_marker, old_start)

new_buildprompt = '''/* ============================================================
   Prompt builder (shared by Gemini + MiMo)
   ------------------------------------------------------------
   Improved prompt for maximum OCR accuracy on handwritten
   Hindi/English energy log registers:
   - Explicit column layout description
   - Instructions for handling Hindi numerals (Devanagari digits)
   - Decimal preservation rules
   - Blank cell handling
   - Row-by-row guidance with feeder names for context matching
   - CRITICAL: Disambiguation for similarly-named feeders
     (Bansgaon Feeder I / Tehsil / Gramin)
   - CRITICAL: If prev reading is already filled by the user,
     only extract curr — don't disturb existing prev values.
   ============================================================ */
function buildPrompt(feeders, existingReadings) {
  // existingReadings = { 'f_132_gola::import': {prev: 1493834, curr: ''}, ... }
  // If a feeder's prev is already filled, we tell Gemini to only read curr.
  const rows = feeders
    .filter(f => f.lines.some(l => l.dir !== 'reference'))
    .flatMap(f =>
      f.lines
        .filter(l => l.dir !== 'reference')
        .map(l => {
          const key = f.id + '::' + l.dir;
          const ex = existingReadings?.[key];
          const hasPrev = ex && ex.prev !== '' && ex.prev !== null && ex.prev !== undefined;
          const hasCurr = ex && ex.curr !== '' && ex.curr !== null && ex.curr !== undefined;
          let note = '';
          if (hasPrev && !hasCurr) {
            note = ' [PREV ALREADY FILLED = ' + ex.prev + ' — only read CURR, do NOT change prev]';
          } else if (hasPrev && hasCurr) {
            note = ' [BOTH FILLED — skip, output null for both]';
          } else if (!hasPrev && !hasCurr) {
            note = ' [BOTH BLANK — read both prev and curr from image]';
          }
          return '  ' + f.id + '::' + l.dir + '  \\u2192  ' + f.name + '  [' + (l.dir === 'import' ? '\\u0906\\u092f\\u093e\\u0924/Import' : '\\u0928\\u093f\\u0930\\u094d\\u092f\\u093e\\u0924/Export') + ']' + note;
        })
    );

  const refRows = feeders
    .filter(f => f.lines.some(l => l.dir === 'reference'))
    .flatMap(f =>
      f.lines
        .filter(l => l.dir === 'reference')
        .map(l => '  ' + f.id + '::' + l.dir + '  \\u2192  ' + f.name + '  [\\u0938\\u0902\\u0926\\u0930\\u094d\\u092d/Reference]')
    );

  // Build a numbered list with explicit position numbers
  const allRows = rows.concat(refRows);
  const numberedRows = allRows.map((r, i) => '  ROW ' + String(i + 1).padStart(2, '0') + ': ' + r).join('\\n');

  return `You are an expert OCR reader examining a HANDWRITTEN energy log register (\\u0932\\u093e\\u0917 \\u0936\\u0940\\u091f) from 132/33 KV Kauriram Substation, Gorakhpur, India.

========================================
CRITICAL: EXISTING READINGS PRESERVATION
========================================
Some feeder rows already have their "prev" (\\u092a\\u093f\\u091b\\u0932\\u0940) reading filled in by the user from a previous session. For those rows:
- If the prompt shows "[PREV ALREADY FILLED = <value>]" for a feeder, you MUST output that EXACT value as "prev" — do NOT read it from the image again, do NOT change it. Only read the "curr" (\\u0935\\u0930\\u094d\\u0924\\u092e\\u093e\\u0928) value from the image.
- If the prompt shows "[BOTH FILLED — skip]" for a feeder, output {"prev": null, "curr": null} — do NOT read from the image at all.
- If the prompt shows "[BOTH BLANK — read both]" for a feeder, read BOTH prev and curr from the image as normal.

========================================
CRITICAL: ROW-BY-ROW MAPPING
========================================
The register has feeder rows in a FIXED ORDER from top to bottom. The list below gives the EXACT order of rows as they appear in the register. You MUST map each physical row in the image to the corresponding entry below — do NOT skip rows, do NOT swap rows, do NOT copy readings from one row into another.

` + numberedRows + `

========================================
DISAMBIGUATION — SIMILARLY-NAMED FEEDERS
========================================
Three feeder rows have very similar names starting with "\\u092c\\u093e\\u0901\\u0938\\u0917\\u093e\\u0901\\u0935" (Bansgaon). They are THREE SEPARATE ROWS in the register. Match each row by its DISTINCT suffix word:

1. "\\u092c\\u093e\\u0901\\u0938\\u0917\\u093e\\u0901\\u0935 \\u092b\\u0940\\u0921\\u0930 I" (Bansgaon FEEDER I) — suffix is "\\u092b\\u0940\\u0921\\u0930 I"
   This feeder is currently NOT feeding supply. Its prev/curr cells are likely BLANK \\u2192 output {"prev": null, "curr": null}
   Do NOT fill Tehsil's or Gramin's readings here.

2. "\\u092c\\u093e\\u0901\\u0938\\u0917\\u093e\\u0901\\u0935 \\u0924\\u0939\\u0938\\u0940\\u0932" (Bansgaon TEHSIL) — suffix is "\\u0924\\u0939\\u0938\\u0940\\u0932"
   Read ONLY the numbers written on the "\\u0924\\u0939\\u0938\\u0940\\u0932" row.
   Do NOT fill Gramin's readings here.

3. "\\u092c\\u093e\\u0901\\u0938\\u0917\\u093e\\u0901\\u0935 \\u0917\\u094d\\u0930\\u093e\\u092e\\u0940\\u0923" (Bansgaon GRAMIN) — suffix is "\\u0917\\u094d\\u0930\\u093e\\u092e\\u0940\\u0923"
   Read ONLY the numbers written on the "\\u0917\\u094d\\u0930\\u093e\\u092e\\u0940\\u0923" row.

RULE: Each physical row in the register maps to EXACTLY ONE feeder in the list above. If a row is blank (no numbers written), output {"prev": null, "curr": null} for that feeder. NEVER copy readings from an adjacent row to fill a blank row.

========================================
CRITICAL INSTRUCTIONS FOR READING HANDWRITTEN NUMBERS
========================================
1. The register is hand-written in blue/black ink on ruled paper.
2. Numbers may be written in Hindi (Devanagari) numerals (\\u0966\\u0967\\u0968\\u0969\\u096a\\u096b\\u096c\\u096d\\u096e\\u096f) OR English numerals (0123456789). Convert ALL Hindi numerals to English numerals in your output.
3. Read each digit carefully — distinguish 0 from 6, 1 from 7, 3 from 5, 4 from 9, etc.
4. Decimal points may look like small dots or commas. Preserve the exact number of decimal places as written (e.g., 870.851 stays 870.851, NOT 870.85).
5. Large integers have NO comma separators (e.g., write 1493834, NOT 14,93,834).
6. If a cell is blank, empty, or completely unreadable, use null. If you can read SOME digits but not all, still provide your best guess as a number.

========================================
TABLE STRUCTURE
========================================
- The table has TWO numeric columns side by side:
  * LEFT column = \\u092a\\u093f\\u091b\\u0932\\u0940 (Previous Reading) \\u2192 output as "prev"
  * RIGHT column = \\u0935\\u0930\\u094d\\u0924\\u092e\\u093e\\u0928 (Current Reading) \\u2192 output as "curr"
- Each feeder row may have TWO sub-rows: \\u0906\\u092f\\u093e\\u0924 (Import) and \\u0928\\u093f\\u0930\\u094d\\u092f\\u093e\\u0924 (Export).
- Read LEFT\\u2192RIGHT for each row: first number is prev, second number is curr.

========================================
OUTPUT FORMAT — Return EXACTLY this JSON
========================================
(no extra text, no markdown, no explanation, no code fences)

{
` + allRows.map(r => r.split('\\u2192')[0].trim().replace(/\\s+/g, '') + ': {"prev": <number or null>, "curr": <number or null>}').join(',\\n') + `
}

RULES:
- Output ONLY the raw JSON object, starting with { and ending with }
- Do NOT wrap in markdown code blocks
- Do NOT include any explanation, reasoning, or notes
- prev = LEFT column reading, curr = RIGHT column reading
- Convert Hindi numerals to English (\\u0966\\u21920, \\u0967\\u21921, \\u0968\\u21922, \\u0969\\u21923, \\u096a\\u21924, \\u096b\\u21925, \\u096c\\u21926, \\u096d\\u21927, \\u096e\\u21928, \\u096f\\u21929)
- Preserve decimal places exactly as written
- Use null for blank/unreadable cells, NOT 0
- NEVER copy readings from one feeder row to another — each row is independent
- If a feeder has "[PREV ALREADY FILLED]" note, output the given prev value EXACTLY, only read curr from image`;
}'''

content = content[:old_start] + new_buildprompt + content[old_end:]

# ── 2. Update ocrWithGemini signature + prompt call ──
content = content.replace(
    'async function ocrWithGemini(base64jpeg, feeders) {',
    'async function ocrWithGemini(base64jpeg, feeders, existingReadings) {'
)
content = content.replace(
    "const prompt = buildPrompt(feeders);",
    "const prompt = buildPrompt(feeders, existingReadings);"
)

# ── 3. Update ocrWithMimo signature + prompt call ──
content = content.replace(
    'async function ocrWithMimo(base64jpeg, feeders) {',
    'async function ocrWithMimo(base64jpeg, feeders, existingReadings) {'
)

# ── 4. Update ocrLogSheet signature + internal calls ──
content = content.replace(
    'export async function ocrLogSheet(base64jpeg, feeders) {',
    'export async function ocrLogSheet(base64jpeg, feeders, existingReadings) {'
)
content = content.replace(
    'return ocrWithGemini(base64jpeg, feeders);',
    'return ocrWithGemini(base64jpeg, feeders, existingReadings);'
)
content = content.replace(
    'return ocrWithMimo(base64jpeg, feeders);',
    'return ocrWithMimo(base64jpeg, feeders, existingReadings);'
)
content = content.replace(
    'return await ocrWithGemini(base64jpeg, feeders);',
    'return await ocrWithGemini(base64jpeg, feeders, existingReadings);'
)
content = content.replace(
    'return await ocrWithMimo(base64jpeg, feeders);',
    'return await ocrWithMimo(base64jpeg, feeders, existingReadings);'
)

with open(OCR_PATH, 'w') as f:
    f.write(content)

print("✅ ocr.js patched successfully")
print(f"   - buildPrompt now accepts existingReadings")
print(f"   - ocrWithGemini, ocrWithMimo, ocrLogSheet all accept existingReadings")

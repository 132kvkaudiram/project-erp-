# SAP Web GUI Automation Guidelines (Playwright)

## 1. Frame Identification (The "Iframe" Problem)
**Issue:** SAP Web GUI frequently embeds its entire application canvas inside an `iframe` (commonly named `itsframe1_0`). Using standard `page.locator()` fails because Playwright searches the top-level document, missing everything inside the iframe.

**Finding (Oct 2026):** On `dashboard.upptcl.org:8041`, SAP renders the Easy Access menu AND the upload screen **directly in the main frame** — there are NO content iframes. The only iframes present are empty overlays (`cnt0-bgiframe`, `cnt0-iframe`, `ls-blindlayer-0`) used for SAP popup rendering.

**Solution:**
- Use `page.frames()` to enumerate all frames and search for content in each.
- Do not rely on `.isVisible()` for the `<body>` element inside the iframe, as SAP might render it with zero dimensions. Instead, check for the existence of the document root: `if (await frameLocator.locator(':root').count() > 0)`.
- Use specific selectors first `iframe[name="itsframe1_0"], iframe[id*="itsframe"]`, and fallback to `iframe` generally.
- **Always verify** whether content is in main frame or iframe — do not assume.

## 2. Navigation Strategies
**Issue:** Relying on UI tree structures (like clicking "Measuring Point & Counter Reading") is brittle because UI nodes dynamically re-render, cause stale element references, or require complex double-click (`.dblclick({ force: true })`) handling.

**Finding (Oct 2026):** 
- T-Code `ZPM_UPLOAD` is **INVALID** on this SAP system → gives `500 Invalid transaction code ZPM_UPLOAD`.
- The **real T-Code** is `ZPM_MEASPOINT_COUNT` (screen: `ZPMR_010_MP_READING_COUNTING/1000`).
- The `?~transaction=ZPM_UPLOAD` URL parameter approach **does not work** for this system.
- **Double-clicking the menu tree item DOES work** — but only when using `page.getByText('Measuring Point & Counter Reading', { exact: true })` or `.last()` to target the innermost/deepest element. Using broad selectors like `.filter({ hasText: ... }).first()` matches parent containers and the dblclick has no effect.
- **Navigation is intermittent** — first attempt often fails (selectors don't match SAP's dynamic rendering). Retry logic with multiple selector strategies is essential.

**Solution (Working — v6):**
1. Login to SAP Easy Access (no T-Code in URL).
2. Try 4 selector strategies in order:
   - `page.getByText('...', { exact: true }).first()` — exact match
   - `page.locator('span').filter({ hasText: /regex/ }).last()` — span-only deepest match
   - `page.locator('text=/regex/i').last()` — text pseudo-selector
   - `page.mouse.dblclick(234, 324)` — coordinate fallback (known position)
3. Retry navigation up to 3 times with 20s detection window each.
4. Detect upload screen by looking for **text content** like "Select upload file" or "Program for Measuring" — NOT by looking for `input[type="file"]`.

## 3. Upload Screen Structure (Actual DOM)
**Finding (Oct 2026):** The "Program for Measuring Point & Counter Reading Upload" screen has:

| UI Element | SAP DOM Selector | Description |
|---|---|---|
| **Select upload file:** | `input#M0:46:::0:34 [name="InputField"]` | Text input field (NOT `<input type="file">`!) |
| **Browse icon (📁)** | `span#ls-inputfieldhelpbutton` | 26x26px icon, often **outside viewport** — use `{ force: true }` |
| **Upload Mode** | Radio buttons | "Measuring Point Reading" (default ✓), "Counter Reading" |
| **Processing Mode** | Radio buttons | "Background" (default ✓), "Display Error Only" |
| **File Format** | Radio buttons | "Excel(xlsx)" (default ✓), "Text(TAB Delimited)" |
| **GET LAST MEASURMENT READING** | Button | Optional |
| **Execute** | `div[id$="::btn[8]"]` | Blue button at bottom-right |

**File Upload Method (Working — v7, F4 Key):**
- **❌ DOES NOT WORK:** Typing file path into InputField — SAP ITS converts `C:\` to `Z:\` (server-side drive mapping) → "file not found"
- **❌ DOES NOT WORK:** JavaScript `document.getElementById('ls-inputfieldhelpbutton').click()` — opens system info menu popup, NOT file dialog
- **✅ WORKING:** Focus InputField → press **F4 key** → SAP dynamically creates `input[type="file"]` + `#webgui_filebrowser_*` elements → use `setInputFiles()` → click `#webgui_filebrowser_open` confirm button
- There are **NO hidden `<input type="file">` elements** and **NO `#webgui_filebrowser_*` elements** on initial page load — they appear **only after F4**.

## 4. Selector Robustness
**Issue:** SAP generates dynamic IDs (e.g., `ur-id-123`) that change on every reload.
**Solution:**
- Never use direct IDs unless they are known to be static (e.g., `#sap-user`, `#ToolbarOkCode`).
- Rely on structural attributes (`input[type="file"]`, `[title="Execute"]`) or text-based filters (`button:has-text("Execute")`).
- Use `page.getByText('...', { exact: true })` for precise innermost element matching.
- Use `.first()` or `.last()` to avoid strict mode violations if multiple matches appear.
- **Prefer `.last()`** for menu tree items to target the deepest/most specific match.
- **Always use `{ force: true }`** when clicking SAP elements that may be outside viewport.

## 5. Execution Flow Adjustments
- Implement adequate `waitForTimeout()` delays after major state changes (like submitting login or executing commands) since SAP's AJAX responses often don't trigger `networkidle` correctly.
- After login: wait **8 seconds** minimum.
- After dblclick navigation: wait **10 seconds** for the new screen to load.
- After clicking Execute: wait **up to 5 minutes** for SAP server processing (1,336 records took ~224 seconds).
- Detect upload screen by **text content** ("Select upload file", "Text(TAB Delimited)"), NOT by `input[type="file"]`.
- **Retry navigation up to 3 times** — first attempt frequently fails.
- **Result log page:** Title changes to "Display logs", body contains "Measurement document XXXXXXX created" lines with green icons. Counter shows: 🟢 N (successes), 🔴 N (errors), 🟡 N (warnings).

## 6. Known Static Element IDs
| Selector | Element |
|---|---|
| `#sap-user` | Username input on login page |
| `#sap-password` | Password input on login page |
| `#sap-client` | Client input on login page |
| `#ToolbarOkCode` | SAP OkCode/Command field |
| `div[id$="::btn[8]"]` | Execute button (F8) |
| `input[name="InputField"][title*="Local file"]` | File path text field on upload screen |
| `span#ls-inputfieldhelpbutton` | Browse icon (📁) on upload screen |
| `#webgui_filebrowser_file_upload` | Hidden file input (dynamically created, may not exist) |

## 7. Complete Working Flow (v8)
```
Login → Wait 8s → dblclick "Measuring Point & Counter Reading" (retry 3x) 
→ Wait for "Select upload file" text → Click "Text(TAB Delimited)"
→ (Background processing mode is default and correct)
→ Focus InputField → Press F4 → Wait for input[type="file"]
→ setInputFiles() → Click confirm → Wait 3s
→ Click Execute (btn[8]) ONCE — DO NOT press F8 backup (double-press cancels)
→ Wait for loading overlay (●●●) → Wait for result page
```

## 8. Processing Mode
**Finding (Oct 2026):**
- **"Background" (default ✓)** — Green dots result log DOES appear on screen (user confirmed).
- **"Display Error Only"** — Also shows results but with different detail level.
- **KEEP Background mode** — do NOT change it.
- **CRITICAL: Do NOT press F8 as backup** after btn[8] click — double-press can cancel the first Execute.

## 9. Result Log Screen
**Finding (Oct 2026):** After Execute with "Background" mode, SAP shows a **result log screen** with:
- 🟢 **Green dots** next to successful entries (e.g., "Measuring document created")
- 🔴 **Red dots** next to failed/error entries
- The page text changes — "Select upload file" disappears and log entries appear

**Detection:** Wait for body text to NOT contain "Select upload file" and to have length > 100 characters. Parse individual lines and classify as success/error/warning.

## 10. SAP Loading Indicator
**Finding (Oct 2026):** After Execute, SAP shows a **loading overlay** with:
- ●●● animated blue dots
- "Stop Application" button
- Loading box: `#ur-loading-box` (class: `lsLoadABlockLayer`, `lsLoadADialogBox`)
- Upload form stays **behind** the overlay — body text still contains "Select upload file"
- Processing can take **1-5 minutes** for large files

**CRITICAL BUG:** The `#ur-loading-box` element with "Stop Application" text is **ALWAYS in the DOM** even when hidden. Using `document.body.innerText.includes('Stop Application')` gives FALSE POSITIVES. Must use **proper CSS visibility check**:
```javascript
const loadBox = document.getElementById('ur-loading-box');
const style = window.getComputedStyle(loadBox);
const isLoading = loadBox.offsetWidth > 0 && 
                  style.display !== 'none' && 
                  style.visibility !== 'hidden' && 
                  parseFloat(style.opacity || '1') > 0.1;
```

## 11. Path Conversion (C:\ → Z:\)
**Finding (Oct 2026):**
- **Typing file path** into InputField causes SAP ITS to convert `C:\` to `Z:\` (server-side drive mapping) → "Error: file not found"
- **F4 key method** properly uploads via browser file dialog → SAP stores file in `Z:\temp\` on server → works correctly
- After F4 + setInputFiles, InputField shows `Z:\temp\filename.txt` — this is the **correct server-side path**


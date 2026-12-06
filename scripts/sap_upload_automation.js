import { chromium } from 'playwright';
import fs from 'fs';

// ─── Configuration ───────────────────────────────────────────
const TARGET_URL = 'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui';
const USERNAME   = '4126_KARM';
const PASSWORD   = 'Welcome@kauriram';
const FILE_PATH  = 'C:\\Users\\Sandeep\\Desktop\\LOGSHEET KAURIRAM 00 TO 23 HURS 09-22-2026.txt';

async function runSapUpload() {
  console.log('═══════════════════════════════════════════════════');
  console.log('   SAP WEB GUI AUTOMATION — LOGSHEET UPLOAD v6   ');
  console.log('═══════════════════════════════════════════════════');
  console.log(`Target  : ${TARGET_URL}`);
  console.log(`User    : ${USERNAME}`);
  console.log(`File    : ${FILE_PATH}`);

  if (!fs.existsSync(FILE_PATH)) {
    console.error(`❌ File not found: "${FILE_PATH}"`);
    process.exit(1);
  }

  const browser = await chromium.launch({
    headless: false,
    args: ['--ignore-certificate-errors', '--no-sandbox', '--start-maximized']
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: null });
  const page = await context.newPage();

  try {
    // ═══════════════════════════════════════════════════
    // STEP 1: LOGIN
    // ═══════════════════════════════════════════════════
    console.log('\n[1/6] Logging in...');
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle').catch(() => {});

    const userInput = page.locator('#sap-user, input[name="sap-user"]').first();
    if (await userInput.isVisible({ timeout: 15000 }).catch(() => false)) {
      await userInput.fill(USERNAME);
      const passInput = page.locator('#sap-password, input[type="password"]').first();
      await passInput.fill(PASSWORD);
      const clientInput = page.locator('#sap-client, input[name="sap-client"]').first();
      if (await clientInput.isVisible({ timeout: 2000 }).catch(() => false)) {
        await clientInput.fill('300');
      }
      const logonBtn = page.locator('input[type="submit"], button[type="submit"], button:has-text("Log On"), input[value*="Log On" i]').first();
      if (await logonBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await logonBtn.click();
      } else {
        await passInput.press('Enter');
      }
      console.log('  ✓ Login submitted. Waiting 8s...');
      await page.waitForTimeout(8000);
    }

    // Handle any popup (Multiple Logon warning)
    const popupBtn = page.locator('button:has-text("Continue"), button:has-text("Yes"), button:has-text("OK")').first();
    if (await popupBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
      console.log('  Dismissing popup dialog...');
      await popupBtn.click();
      await page.waitForTimeout(3000);
    }

    // ═══════════════════════════════════════════════════
    // STEP 2: NAVIGATE TO UPLOAD SCREEN
    // ═══════════════════════════════════════════════════
    console.log('\n[2/6] Navigating to upload screen...');

    // Helper: try to find and dblclick the menu item using multiple strategies
    async function dblclickMenuItem() {
      // Strategy 1: getByText exact match
      const s1 = page.getByText('Measuring Point & Counter Reading', { exact: true }).first();
      if (await s1.isVisible({ timeout: 3000 }).catch(() => false)) {
        const box = await s1.boundingBox();
        console.log(`  [S1] Found via getByText at (${Math.round(box.x)}, ${Math.round(box.y)})`);
        await s1.dblclick({ force: true });
        return true;
      }

      // Strategy 2: locator with regex filter on span elements (deepest match)
      const s2 = page.locator('span').filter({ hasText: /Measuring Point.*Counter Reading/ }).last();
      if (await s2.isVisible({ timeout: 2000 }).catch(() => false)) {
        const box = await s2.boundingBox();
        console.log(`  [S2] Found via span locator at (${Math.round(box.x)}, ${Math.round(box.y)})`);
        await s2.dblclick({ force: true });
        return true;
      }

      // Strategy 3: broader search in any text-containing element
      const s3 = page.locator('text=/Measuring Point.*Counter Reading/i').last();
      if (await s3.isVisible({ timeout: 2000 }).catch(() => false)) {
        const box = await s3.boundingBox();
        console.log(`  [S3] Found via text regex at (${Math.round(box.x)}, ${Math.round(box.y)})`);
        await s3.dblclick({ force: true });
        return true;
      }

      // Strategy 4: coordinate-based dblclick (from known position in probe)
      console.log('  [S4] All selectors failed — using coordinate dblclick (234, 324)...');
      await page.mouse.dblclick(234, 324);
      return true;
    }

    // Try navigation up to 3 times
    let uploadLoaded = false;
    for (let navAttempt = 1; navAttempt <= 3 && !uploadLoaded; navAttempt++) {
      console.log(`  Navigation attempt ${navAttempt}/3...`);
      await dblclickMenuItem();
      console.log('  ✓ dblclick sent. Waiting for upload screen...');

      for (let i = 0; i < 10; i++) {
        await page.waitForTimeout(2000);
        const bodyText = await page.locator('body').innerText({ timeout: 2000 }).catch(() => '');
        if (/select upload file/i.test(bodyText) || /Program for Measuring/i.test(bodyText)) {
          uploadLoaded = true;
          console.log(`  ✓ Upload screen loaded! (attempt ${navAttempt}, ${(i + 1) * 2}s)`);
          break;
        }
      }

      if (!uploadLoaded && navAttempt < 3) {
        console.log('  Upload screen not loaded yet. Retrying...');
        await page.waitForTimeout(2000);
      }
    }

    if (!uploadLoaded) {
      await page.screenshot({ path: 'sap_nav_failed.png' });
      console.log('  ❌ Upload screen not found after 3 attempts.');
      console.log('  Screenshot: sap_nav_failed.png');
      await page.waitForTimeout(60000);
      return;
    }

    // ═══════════════════════════════════════════════════
    // STEP 3: SELECT "Text(TAB Delimited)" FORMAT
    // ═══════════════════════════════════════════════════
    console.log('\n[3/6] Selecting "Text(TAB Delimited)" format...');
    
    const tabFormat = page.getByText('Text(TAB Delimited)', { exact: false }).first();
    if (await tabFormat.isVisible({ timeout: 3000 }).catch(() => false)) {
      await tabFormat.click();
      console.log('  ✓ Clicked "Text(TAB Delimited)".');
    } else {
      console.log('  ⚠ Format option not found; proceeding with default.');
    }
    // Background mode (default) is correct — user confirmed green dots appear in this mode

    // ═══════════════════════════════════════════════════
    // STEP 4: UPLOAD FILE (F4 KEY METHOD — PROVEN WORKING)
    // ═══════════════════════════════════════════════════
    console.log('\n[4/6] Uploading file...');

    // FINDINGS FROM PROBE:
    // ❌ Typing file path → SAP converts C:\ to Z:\ → file not found
    // ❌ JS click on browse button → opens system info menu, NOT file dialog
    // ✅ Focus InputField → press F4 → SAP creates input[type="file"] + #webgui_filebrowser
    //    Then use setInputFiles() on the dynamic input + click confirm button

    // Step 4a: Focus on the InputField
    console.log('  Focusing on InputField...');
    const inputField = page.locator('input[name="InputField"][title*="Local file"]').first();
    
    if (await inputField.isVisible({ timeout: 5000 }).catch(() => false)) {
      await inputField.click({ force: true });
      console.log('  ✓ InputField focused.');
    } else {
      console.log('  InputField not found by attribute, trying by ID...');
      await page.evaluate(() => {
        const el = document.getElementById('M0:46:::0:34');
        if (el) el.focus();
      });
    }
    await page.waitForTimeout(500);

    // Step 4b: Press F4 to trigger SAP file browser
    console.log('  Pressing F4 to open SAP file browser...');
    await page.keyboard.press('F4');
    await page.waitForTimeout(3000);

    // Step 4c: Wait for dynamic input[type="file"] to appear
    console.log('  Waiting for input[type="file"]...');
    const fileInput = page.locator('input[type="file"]').first();
    let fileInputFound = false;
    
    for (let w = 0; w < 8; w++) {
      if (await fileInput.count() > 0) {
        fileInputFound = true;
        console.log(`  ✓ input[type="file"] appeared! (${(w + 1)}s)`);
        break;
      }
      await page.waitForTimeout(1000);
    }

    if (fileInputFound) {
      // Step 4d: Inject file using setInputFiles
      await fileInput.setInputFiles(FILE_PATH);
      console.log(`  ✓ File injected: ${FILE_PATH}`);
      await page.waitForTimeout(1500);

      // Step 4e: Click confirm button in SAP filebrowser overlay
      console.log('  Looking for confirm button...');
      const confirmSelectors = [
        '#webgui_filebrowser_open',
        '#webgui_filebrowser_upload', 
        '#webgui_filebrowser_ok',
      ];
      let confirmed = false;
      for (const sel of confirmSelectors) {
        const btn = page.locator(sel).first();
        if (await btn.count() > 0) {
          await btn.click({ force: true }).catch(() => {});
          confirmed = true;
          console.log(`  ✓ Confirm button clicked: ${sel}`);
          break;
        }
      }
      if (!confirmed) {
        // Try text-based confirm buttons
        const textBtns = ['Open', 'Upload', 'OK'];
        for (const txt of textBtns) {
          const btn = page.getByText(txt, { exact: true }).first();
          if (await btn.isVisible({ timeout: 1000 }).catch(() => false)) {
            await btn.click({ force: true });
            confirmed = true;
            console.log(`  ✓ Confirm clicked via text: "${txt}"`);
            break;
          }
        }
      }
      if (!confirmed) {
        // Use JS to find and click confirm in filebrowser dialog
        await page.evaluate(() => {
          const selectors = ['webgui_filebrowser_open', 'webgui_filebrowser_upload', 'webgui_filebrowser_ok'];
          for (const id of selectors) {
            const el = document.getElementById(id);
            if (el) { el.click(); return; }
          }
          // Fallback: click any button/link with "Open" text in dialog
          const dialogs = document.querySelectorAll('[id*="filebrowser"],[role="dialog"],.lsDialog');
          for (const d of dialogs) {
            const btns = d.querySelectorAll('div,span,button,a');
            for (const b of btns) {
              if (/^(open|upload|ok)$/i.test((b.textContent || '').trim())) {
                b.click(); return;
              }
            }
          }
        });
        console.log('  ✓ Confirm attempted via JavaScript.');
      }

      await page.waitForTimeout(2000);
    } else {
      console.log('  ❌ input[type="file"] did not appear after F4!');
      await page.screenshot({ path: 'sap_no_file_input.png' });
      console.log('  📸 Screenshot: sap_no_file_input.png');
    }

    await page.screenshot({ path: 'sap_after_file.png' });
    console.log('  📸 Screenshot: sap_after_file.png');

    // ═══════════════════════════════════════════════════
    // STEP 5: CLICK EXECUTE
    // ═══════════════════════════════════════════════════
    console.log('\n[5/6] Clicking Execute...');

    // Wait for format radio to settle (TIER63 finding: SAP needs ~2.4s after format change)
    console.log('  Waiting 3s for format radio to settle...');
    await page.waitForTimeout(3000);

    // Verify InputField has a filename before executing
    const pathValue = await page.evaluate(() => {
      const el = document.getElementById('M0:46:::0:34') || 
                 document.querySelector('input[name="InputField"]');
      return el ? el.value : '';
    });
    console.log(`  InputField value: "${pathValue}"`);
    
    if (!pathValue || pathValue.length < 5) {
      console.log('  ⚠ InputField is empty — file may not have been properly loaded!');
    }

    // Click Execute using multiple methods
    let executeClicked = false;

    // Method 1: Playwright locator with force
    const execBtn = page.locator('div[id$="::btn[8]"]').first();
    if (await execBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await execBtn.click({ force: true });
      executeClicked = true;
      console.log('  ✓ Execute clicked (btn[8] force)!');
    }

    // Method 2: F8 keyboard shortcut (most reliable for SAP)
    if (!executeClicked) {
      console.log('  btn[8] not found, trying F8...');
      await page.keyboard.press('F8');
      executeClicked = true;
      console.log('  ✓ F8 pressed!');
    }
    // NOTE: Do NOT press F8 again as backup — double-press can cancel the first Execute

    // ═══════════════════════════════════════════════════
    // STEP 6: VERIFY RESULT — CAPTURE UPLOAD LOGS
    // ═══════════════════════════════════════════════════
    console.log('\n[6/6] Waiting for SAP upload result logs...');

    // SAP shows a loading overlay (●●● animated dots + "Stop Application" button)
    // while processing the upload. The upload form stays BEHIND the overlay.
    // We need to:
    // 1. Detect the loading indicator to confirm Execute worked
    // 2. Wait for loading to finish (overlay disappears)
    // 3. Capture the result page (green/red dots with log messages)

    // Phase 1: Wait 5s then take a screenshot to see what happened
    await page.waitForTimeout(5000);
    await page.screenshot({ path: 'sap_after_execute.png' });
    console.log('  📸 Screenshot after Execute: sap_after_execute.png');

    // Phase 2: Wait for page to change from upload form
    // SAP shows loading overlay (●●● dots + "Stop Application") while processing,
    // then shows result page with green/red dots.
    // BUG FIX: "Stop Application" text is ALWAYS in DOM (hidden element ur-loading-box).
    // Must check ACTUAL visibility with getComputedStyle, not just text content.
    console.log('  Waiting for SAP processing to complete...');
    let processingDone = false;
    
    // Wait up to 5 minutes for upload processing
    for (let w = 0; w < 150; w++) {
      await page.waitForTimeout(2000);
      
      const state = await page.evaluate(() => {
        // Check if loading overlay is ACTUALLY visible (not just in DOM)
        const loadBox = document.getElementById('ur-loading-box');
        let isLoading = false;
        if (loadBox) {
          const style = window.getComputedStyle(loadBox);
          isLoading = loadBox.offsetWidth > 0 && 
                      style.display !== 'none' && 
                      style.visibility !== 'hidden' && 
                      parseFloat(style.opacity || '1') > 0.1;
        }
        
        // Check body text
        const bodyText = document.body.innerText || '';
        const hasUploadForm = /select upload file/i.test(bodyText) && /Upload Mode/i.test(bodyText);
        
        // Check for visible dialogs (error popups)
        let dialogText = '';
        const dialogs = document.querySelectorAll('[role="dialog"], .lsDialog, .urPopup');
        for (const d of dialogs) {
          if (d.offsetWidth > 0) { dialogText = (d.innerText || '').substring(0, 300); break; }
        }
        
        return { isLoading, hasUploadForm, dialogText, textLength: bodyText.length,
                 bodyPreview: bodyText.substring(0, 200) };
      });

      // Still loading (proper visibility check)
      if (state.isLoading) {
        if (w % 5 === 0) console.log(`  ⏳ SAP processing... (${(w + 1) * 2}s)`);
        continue;
      }

      // Loading done, check if we have results
      if (!state.hasUploadForm && state.textLength > 100) {
        processingDone = true;
        console.log(`  ✓ Processing complete! (${(w + 1) * 2}s)`);
        break;
      }

      // Upload form still showing but no loading — check for dialog or state change
      if (state.hasUploadForm && !state.isLoading) {
        if (state.dialogText && state.dialogText.length > 10) {
          console.log(`  ⚠ Dialog detected: "${state.dialogText.substring(0, 200)}"`);
          // Click OK to dismiss
          await page.evaluate(() => {
            const dialogs = document.querySelectorAll('[role="dialog"], .lsDialog, .urPopup, [class*="Dialog"]');
            for (const d of dialogs) {
              if (d.offsetWidth > 0) {
                const btns = d.querySelectorAll('div,span,button,a');
                for (const b of btns) {
                  if (/^(ok|close|cancel)$/i.test((b.textContent || '').trim())) {
                    b.click(); return;
                  }
                }
              }
            }
          });
          await page.waitForTimeout(2000);
          continue;
        }
        
        // Log diagnostic info periodically
        if (w % 10 === 0 && w > 0) {
          console.log(`  📋 Body preview (${(w + 1) * 2}s): "${state.bodyPreview}"`);
          await page.screenshot({ path: `sap_wait_${w}.png` });
        }
        
        if (w > 30) {
          console.log('  Upload form still showing after 60s — breaking out.');
          break;
        }
        continue;
      }
    }

    // Phase 3: Capture result page
    await page.waitForTimeout(2000);
    const bodyText = await page.locator('body').innerText({ timeout: 5000 }).catch(() => '');
    
    if (processingDone || (!/select upload file/i.test(bodyText))) {
      console.log('\n═══════════════════════════════════════════════════');
      console.log('  📊 SAP UPLOAD RESULT LOGS');
      console.log('═══════════════════════════════════════════════════');

      const lines = bodyText.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const uiChromePatterns = /^(Menu|Exit|Save as|Get Variant|S4P|Client|User|Screen|Transaction|E2E Time|WebGUI|Emphasized|Previous Action|Next Action|Positive|Negative|To open|Press Enter|Split Button|To edit|To select|Arrow|System|300|4126)/i;
      const resultLines = lines.filter(line => !uiChromePatterns.test(line));
      
      if (resultLines.length > 0) {
        console.log('');
        let successCount = 0, errorCount = 0;
        for (const line of resultLines) {
          if (/success|created|saved|uploaded|processed|updated|document/i.test(line)) {
            console.log(`  🟢 ${line}`);
            successCount++;
          } else if (/error|fail|invalid|rejected|not found/i.test(line)) {
            console.log(`  🔴 ${line}`);
            errorCount++;
          } else if (/warning|skip|ignore/i.test(line)) {
            console.log(`  🟡 ${line}`);
          } else {
            console.log(`     ${line}`);
          }
        }
        console.log(`\n  Summary: ${successCount} success, ${errorCount} errors`);
      } else {
        console.log(`\n  Full page text:\n  ${bodyText.substring(0, 1500)}\n`);
      }

      console.log('═══════════════════════════════════════════════════\n');
    } else {
      console.log('  ⚠ Result page did not load.');
      console.log(`  Page text: "${bodyText.substring(0, 500)}"`);
    }

    // Take full-page screenshot of results
    await page.screenshot({ path: 'sap_final_result.png', fullPage: true });
    console.log('  📸 Final screenshot: sap_final_result.png');

    console.log('\n✅ SAP Web GUI Automation v6 completed!');
    console.log('  Browser stays open 60s for visual verification...');
    await page.waitForTimeout(60000);

  } catch (err) {
    console.error('\n❌ SCRIPT ERROR:', err);
    await page.screenshot({ path: 'sap_error.png' }).catch(() => {});
  } finally {
    await browser.close();
  }
}

runSapUpload();

import { chromium } from 'playwright';

const TARGET_URL = 'https://dashboard.upptcl.org:8041/sap/bc/gui/sap/its/webgui';
const USERNAME   = '4126_KARM';
const PASSWORD   = 'Welcome@kauriram';

async function probeBrowseButton() {
  console.log('=== BROWSE BUTTON DEEP PROBE ===\n');

  const browser = await chromium.launch({
    headless: false,
    args: ['--ignore-certificate-errors', '--no-sandbox', '--start-maximized']
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true, viewport: null });
  const page = await context.newPage();

  try {
    // Login
    console.log('[1] Login...');
    await page.goto(TARGET_URL, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForLoadState('networkidle').catch(() => {});
    const userInput = page.locator('#sap-user').first();
    if (await userInput.isVisible({ timeout: 15000 }).catch(() => false)) {
      await userInput.fill(USERNAME);
      await page.locator('#sap-password').first().fill(PASSWORD);
      const cl = page.locator('#sap-client').first();
      if (await cl.isVisible({ timeout: 2000 }).catch(() => false)) await cl.fill('300');
      await page.locator('#sap-password').first().press('Enter');
      await page.waitForTimeout(8000);
    }

    // Navigate to upload screen  
    console.log('[2] Navigate...');
    for (let attempt = 1; attempt <= 3; attempt++) {
      const item = page.getByText('Measuring Point & Counter Reading', { exact: true }).first();
      if (await item.isVisible({ timeout: 3000 }).catch(() => false)) {
        await item.dblclick({ force: true });
      } else {
        await page.mouse.dblclick(234, 324);
      }
      await page.waitForTimeout(5000);
      const body = await page.locator('body').innerText().catch(() => '');
      if (/select upload file/i.test(body)) {
        console.log(`  ✓ Upload screen on attempt ${attempt}`);
        break;
      }
    }

    // Now probe the browse button
    console.log('\n[3] Probing browse button...');
    
    // Get browse button position and viewport info
    const probeData = await page.evaluate(() => {
      const btn = document.getElementById('ls-inputfieldhelpbutton');
      if (!btn) return { error: 'Browse button not found' };
      
      const rect = btn.getBoundingClientRect();
      const vpWidth = window.innerWidth;
      const vpHeight = window.innerHeight;
      
      return {
        id: btn.id,
        rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
        viewport: { w: vpWidth, h: vpHeight },
        outsideViewport: rect.right > vpWidth || rect.bottom > vpHeight || rect.left < 0 || rect.top < 0,
        display: window.getComputedStyle(btn).display,
        visibility: window.getComputedStyle(btn).visibility,
        overflow: window.getComputedStyle(btn).overflow,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
      };
    });
    console.log('Browse Button Data:', JSON.stringify(probeData, null, 2));

    // Method 1: Try scrolling the button into view first
    console.log('\n[4] Scrolling browse button into view...');
    await page.evaluate(() => {
      const btn = document.getElementById('ls-inputfieldhelpbutton');
      if (btn) btn.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
    });
    await page.waitForTimeout(500);
    
    const afterScroll = await page.evaluate(() => {
      const btn = document.getElementById('ls-inputfieldhelpbutton');
      if (!btn) return null;
      const rect = btn.getBoundingClientRect();
      return { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height),
               outsideVP: rect.right > window.innerWidth || rect.left < 0 };
    });
    console.log('After scroll:', JSON.stringify(afterScroll));

    // Method 2: Try JavaScript click
    console.log('\n[5] Clicking browse button via JS...');
    
    // Check DOM state BEFORE click
    const beforeClick = await page.evaluate(() => {
      return {
        fileInputCount: document.querySelectorAll('input[type="file"]').length,
        filebrowserCount: document.querySelectorAll('[id*="filebrowser"]').length,
      };
    });
    console.log('Before click:', JSON.stringify(beforeClick));

    // Click via JS
    await page.evaluate(() => {
      const btn = document.getElementById('ls-inputfieldhelpbutton');
      if (btn) {
        // Try multiple click methods
        btn.click();
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      }
    });
    
    console.log('  JS click dispatched. Waiting 3s...');
    await page.waitForTimeout(3000);
    await page.screenshot({ path: 'sap_after_js_click.png' });

    // Check DOM state AFTER click
    const afterClick = await page.evaluate(() => {
      const result = {
        fileInputCount: document.querySelectorAll('input[type="file"]').length,
        filebrowserElements: [],
        newDialogs: [],
      };
      
      // Check for any new file inputs
      document.querySelectorAll('input[type="file"]').forEach(el => {
        result.filebrowserElements.push({
          tag: 'INPUT[file]', id: el.id, name: el.name,
          display: window.getComputedStyle(el).display,
        });
      });
      
      // Check for filebrowser elements
      document.querySelectorAll('[id*="filebrowser"]').forEach(el => {
        result.filebrowserElements.push({
          tag: el.tagName, id: el.id,
          display: window.getComputedStyle(el).display,
          visible: el.offsetWidth > 0,
        });
      });

      // Check for new popup/dialog
      document.querySelectorAll('[role="dialog"], .lsDialog, .urPopup, [class*="Popup"], [class*="Dialog"]').forEach(el => {
        result.newDialogs.push({
          tag: el.tagName, id: el.id || '', className: (el.className || '').substring(0, 80),
          text: (el.textContent || '').trim().substring(0, 200),
          visible: el.offsetWidth > 0,
        });
      });

      return result;
    });
    console.log('After JS click:', JSON.stringify(afterClick, null, 2));

    // Method 3: Try F4 keyboard shortcut (SAP uses F4 for value help)
    console.log('\n[6] Trying F4 key on input field...');
    const inputField = page.locator('input[name="InputField"][title*="Local file"]').first();
    if (await inputField.isVisible({ timeout: 2000 }).catch(() => false)) {
      await inputField.click({ force: true });
      await page.waitForTimeout(500);
      await page.keyboard.press('F4');
      console.log('  F4 pressed. Waiting 3s...');
      await page.waitForTimeout(3000);
      await page.screenshot({ path: 'sap_after_f4.png' });
      
      // Check DOM again
      const afterF4 = await page.evaluate(() => {
        return {
          fileInputCount: document.querySelectorAll('input[type="file"]').length,
          filebrowserCount: document.querySelectorAll('[id*="filebrowser"]').length,
          dialogCount: document.querySelectorAll('[role="dialog"], .lsDialog, .urPopup').length,
          bodyText: document.body.innerText.substring(0, 200),
        };
      });
      console.log('After F4:', JSON.stringify(afterF4, null, 2));
    }

    // Method 4: Try SAP's lsFieldF4 event pattern
    console.log('\n[7] Trying SAP lsField F4 event dispatch...');
    await page.evaluate(() => {
      const btn = document.getElementById('ls-inputfieldhelpbutton');
      if (btn) {
        // SAP uses mousedown + mouseup + click sequence
        btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }));
        btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true, button: 0 }));
        btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 }));
      }
    });
    await page.waitForTimeout(3000);
    
    const afterMouseEvents = await page.evaluate(() => {
      return {
        fileInputCount: document.querySelectorAll('input[type="file"]').length,
        filebrowserCount: document.querySelectorAll('[id*="filebrowser"]').length,
      };
    });
    console.log('After mousedown/up/click:', JSON.stringify(afterMouseEvents));
    await page.screenshot({ path: 'sap_after_mouse_events.png' });

    // Method 5: Try Playwright force click with scrollIntoView
    console.log('\n[8] Trying Playwright dispatchEvent...');
    const browseBtn = page.locator('#ls-inputfieldhelpbutton').first();
    try {
      await browseBtn.dispatchEvent('click');
      console.log('  dispatchEvent click done. Waiting 3s...');
      await page.waitForTimeout(3000);
      
      const afterDispatch = await page.evaluate(() => {
        return {
          fileInputCount: document.querySelectorAll('input[type="file"]').length,
          filebrowserCount: document.querySelectorAll('[id*="filebrowser"]').length,
        };
      });
      console.log('After dispatchEvent:', JSON.stringify(afterDispatch));
      await page.screenshot({ path: 'sap_after_dispatch.png' });
    } catch (e) {
      console.log('  dispatchEvent failed:', e.message);
    }

    console.log('\n=== PROBE COMPLETE ===');
    await page.waitForTimeout(5000);
  } catch (err) {
    console.error('❌ ERROR:', err);
    await page.screenshot({ path: 'sap_probe_error.png' }).catch(() => {});
  } finally {
    await browser.close();
  }
}

probeBrowseButton();

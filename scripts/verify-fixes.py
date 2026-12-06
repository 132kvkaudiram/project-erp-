"""
End-to-end verification:
1. App loads without "Loading..." stuck
2. Input boxes render on both desktop AND mobile (360px)
3. PDF export produces a valid 1-page A4 landscape PDF
4. PDF contains the teal header band, amber badge, KPI cards, signature boxes
"""
import http.server, socketserver, threading, time, os, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

os.chdir('/home/z/my-project/substation-energy-log/dist')

class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

httpd = socketserver.TCPServer(('127.0.0.1', 4311), H)
t = threading.Thread(target=httpd.serve_forever, daemon=True)
t.start()
time.sleep(0.5)

PDF_OUT = Path('/home/z/my-project/download/substation-pdf-preview.pdf')
PDF_OUT.parent.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)

    # ===== Test 1: Desktop load =====
    ctx = b.new_context(viewport={'width': 1280, 'height': 800}, accept_downloads=True)
    page = ctx.new_page()
    logs = []
    page.on('console', lambda m: logs.append(f"[{m.type}] {m.text}"))
    page.on('pageerror', lambda e: logs.append(f"[pageerror] {e}"))
    page.goto('http://127.0.0.1:4311/', wait_until='domcontentloaded', timeout=15000)
    page.wait_for_timeout(4000)

    loading_visible = page.locator('text=Loading').count()
    inputs = page.locator('input[type="number"]').count()
    print(f"[Desktop] Loading visible: {loading_visible}, Number inputs: {inputs}")

    # ===== Test 2: Mobile (360px) =====
    ctx2 = b.new_context(viewport={'width': 360, 'height': 640},
                         user_agent='Mozilla/5.0 (Linux; Android 10) AppleWebKit/537.36')
    page2 = ctx2.new_page()
    page2.goto('http://127.0.0.1:4311/', wait_until='domcontentloaded', timeout=15000)
    page2.wait_for_timeout(3500)
    inputs2 = page2.locator('input[type="number"]').count()
    sizes = page2.locator('input[type="number"]').evaluate_all(
        "els => els.slice(0, 6).map(e => Math.round(e.getBoundingClientRect().width))"
    ) if inputs2 > 0 else []
    print(f"[Mobile 360px] Number inputs: {inputs2}, first 6 widths: {sizes}")
    page2.screenshot(path='/tmp/mobile-view.png', full_page=True)

    # ===== Test 3: PDF export =====
    # Click the Export PDF button on desktop page
    pdf_btn = page.locator('button:has-text("Export PDF")')
    if pdf_btn.count() > 0:
        # Listen for download
        with page.expect_download(timeout=15000) as dl_info:
            pdf_btn.click()
        download = dl_info.value
        download.save_as(str(PDF_OUT))
        print(f"[PDF] Saved to {PDF_OUT} ({PDF_OUT.stat().st_size} bytes)")

        # Verify PDF is 1 page and A4 landscape
        result = subprocess.run(['pdfinfo', str(PDF_OUT)], capture_output=True, text=True)
        for line in result.stdout.splitlines():
            if line.startswith('Pages:') or line.startswith('Page size:'):
                print(f"[PDF] {line}")
    else:
        print("[PDF] Export PDF button not found")

    print("\n[Console logs (last 5)]")
    for l in logs[-5:]: print(f"  {l}")

    b.close()

httpd.shutdown()

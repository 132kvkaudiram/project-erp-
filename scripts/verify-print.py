"""
Verify:
1. Sample data auto-loads on first launch (today's date has readings).
2. Print button works.
3. Print fits on a single A4 landscape page.
4. Developer name + ERP code appear in the print header.
"""

import http.server
import socketserver
import threading
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

DIST = Path("/home/z/my-project/substation-energy-log/dist")
PDF_OUT = Path("/home/z/my-project/download/print-preview.pdf")
PDF_OUT.parent.mkdir(parents=True, exist_ok=True)

PORT = 4184


def serve():
    handler = lambda *args, **kw: http.server.SimpleHTTPRequestHandler(
        *args, directory=str(DIST), **kw
    )
    with socketserver.TCPServer(("127.0.0.1", PORT), handler) as httpd:
        httpd.serve_forever()


def main():
    t = threading.Thread(target=serve, daemon=True)
    t.start()
    time.sleep(1.5)

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        # Use a fresh context so localStorage is empty → sample seed runs
        context = browser.new_context(viewport={"width": 1280, "height": 900})
        page = context.new_page()

        logs = []
        page.on("console", lambda msg: logs.append(f"[{msg.type}] {msg.text}"))
        page.on("pageerror", lambda err: logs.append(f"[pageerror] {err}"))

        page.goto(f"http://127.0.0.1:{PORT}/", wait_until="networkidle")
        # Wait for feeders to load and sample data to seed
        page.wait_for_selector("text=Energy Meter Readings", timeout=15000)
        page.wait_for_timeout(1500)  # give sample seed time to complete

        # --- Check 1: Sample data auto-loaded ---
        prev_input = page.locator('input[type="number"]').first
        first_curr_input = page.locator('input.text-right.font-semibold').first
        prev_val = prev_input.input_value()
        curr_val = first_curr_input.input_value()
        print(f"First prev input value: {prev_val!r}")
        print(f"First curr input value: {curr_val!r}")
        sample_loaded = bool(prev_val and curr_val)
        print(f"Sample data loaded: {'✅ YES' if sample_loaded else '❌ NO'}")

        # Check the seeded banner is shown
        seeded_banner = page.locator("text=Auto-filled").count()
        print(f"Auto-filled banner visible: {seeded_banner > 0} ({seeded_banner} matches)")

        # Check remarks mentions SAMPLE DATA
        remarks_text = page.locator("textarea").first.input_value()
        print(f"Remarks contains 'SAMPLE DATA': {'SAMPLE DATA' in remarks_text}")

        # --- Check 2: Print button works ---
        page.evaluate("""
            window.__printCalled = false;
            window.print = function() {
                window.__printCalled = true;
                window.dispatchEvent(new CustomEvent('print-intercepted'));
            };
        """)
        page.locator('button:has-text("Save & Print")').click()
        try:
            page.wait_for_function("window.__printCalled === true", timeout=5000)
            print("Print button triggered window.print(): ✅ YES")
        except Exception:
            print("Print button triggered window.print(): ❌ NO")

        # --- Check 3: Single A4 landscape page ---
        page.evaluate("document.body.classList.add('print-daily')")
        page.wait_for_timeout(200)
        page.pdf(
            path=str(PDF_OUT),
            format="A4",
            landscape=True,
            print_background=True,
            margin={"top": "6mm", "bottom": "6mm", "left": "6mm", "right": "6mm"},
            prefer_css_page_size=True,
        )
        import subprocess
        result = subprocess.run(["pdfinfo", str(PDF_OUT)], capture_output=True, text=True)
        for line in result.stdout.splitlines():
            if line.startswith("Pages:"):
                pages = line.split(":", 1)[1].strip()
                print(f"PDF pages: {pages}")
                print(f"Fits single A4 landscape: {'✅ YES' if pages == '1' else '❌ NO'}")
                break

        # --- Check 4: Developer name + ERP in header ---
        # Render the PDF to PNG and inspect with VLM
        subprocess.run(
            ["pdftoppm", "-r", "120", str(PDF_OUT), "/tmp/print-check", "-png"],
            capture_output=True
        )
        # PDF page text
        text_result = subprocess.run(
            ["pdftotext", str(PDF_OUT), "-"],
            capture_output=True, text=True
        )
        pdf_text = text_result.stdout
        has_name = "Sandeep Kumar" in pdf_text
        has_erp = "17400793" in pdf_text
        print(f"Developer name in print header: {'✅ YES' if has_name else '❌ NO'}")
        print(f"ERP code in print header: {'✅ YES' if has_erp else '❌ NO'}")

        browser.close()


if __name__ == "__main__":
    main()

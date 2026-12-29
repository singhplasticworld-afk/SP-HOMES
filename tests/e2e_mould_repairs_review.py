"""Independent repair phone regression; all writes confined to generated disposable fixture."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright
from e2e_mould_repair_pdf import main as baseline

ROOT = Path(__file__).resolve().parents[1]
checks = []

def check(name, valid, detail=None):
    checks.append({"name": name, "passed": bool(valid), "detail": detail})
    print(("PASS " if valid else "FAIL ") + name + (f": {detail}" if detail is not None else ""), flush=True)

async def tap(locator):
    await locator.scroll_into_view_if_needed()
    await locator.click(force=True)

async def main():
    await baseline()
    url = os.environ["REPAIR_FIXTURE_URL"]
    cookies = json.loads(os.environ["REPAIR_STAFF_COOKIES"])
    mould = "TEST_REPAIR_MOULD"
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        try:
            for role, cookie in cookies.items():
                context = await browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
                name, value = cookie.split("=", 1)
                await context.add_cookies([{"name": name, "value": value, "domain": urlparse(url).hostname, "path": "/"}])
                page = await context.new_page()
                errors = []
                page.on("pageerror", lambda error: errors.append(str(error)))
                try:
                    await page.goto(url + "staff")
                    await page.get_by_test_id("department-tabs").wait_for()
                    if role != "Production":
                        check(role + " has no mould repairs navigation", await page.get_by_test_id("nav-mould-repairs").count() == 0 and await page.get_by_test_id("workflow-open-mould-repairs").count() == 0)
                        continue
                    await tap(page.get_by_test_id("workflow-open-mould-repairs"))
                    await page.get_by_test_id("repair-list-" + mould).wait_for()
                    check("Production sees Admin-created current problem", "Cracked runner" in await page.get_by_test_id("repair-list-problem-" + mould).inner_text())
                    page.on("dialog", lambda dialog: asyncio.create_task(dialog.accept()))
                    await tap(page.get_by_test_id("mould-return-active-" + mould))
                    await page.get_by_test_id("mould-report-" + mould).wait_for()
                    await tap(page.get_by_test_id("mould-report-" + mould))
                    problem = page.get_by_test_id("mould-problem-input-" + mould)
                    submit = page.get_by_test_id("mould-start-repair-" + mould)
                    await problem.fill("ab")
                    check("Two-character problem blocks submission", await submit.is_disabled())
                    await problem.fill("TEST mould photo damage")
                    photo = page.get_by_test_id("mould-photo-input-" + mould)
                    image = str(ROOT / "tests/fixtures/product-photos/TEST_real.png")
                    await photo.set_input_files([image] * 4)
                    await page.get_by_test_id("mould-repair-error").wait_for()
                    check("Four photos refused with clear error", "up to three" in await page.get_by_test_id("mould-repair-error").inner_text())
                    await photo.set_input_files({"name": "TEST_wrong.pdf", "mimeType": "application/pdf", "buffer": b"%PDF-1.4"})
                    await page.wait_for_timeout(200)
                    check("Non-image rejected clearly", "JPG, PNG or WebP" in await page.get_by_test_id("mould-repair-error").inner_text())
                    await photo.set_input_files([image] * 3)
                    await page.get_by_test_id("mould-photo-preview-2").wait_for()
                    check("Three real compressed image previews", await photo.is_disabled())
                    box = await page.get_by_test_id("mould-photo-remove-0").bounding_box()
                    check("Photo remove touch target at least 44px", box["width"] >= 44 and box["height"] >= 44, box)
                    await tap(page.get_by_test_id("mould-photo-remove-2"))
                    await tap(page.get_by_test_id("mould-photo-remove-1"))
                    check("Removing photos enables chooser", not await photo.is_disabled())
                    await tap(submit)
                    await page.get_by_test_id("repair-list-" + mould).wait_for(timeout=90000)
                    image_element = page.get_by_test_id("repair-list-photo-" + mould + "-0")
                    await image_element.wait_for()
                    await page.wait_for_function("document.querySelector('[data-testid=\"repair-list-photo-TEST_REPAIR_MOULD-0\"]').naturalWidth > 0")
                    check("Production real upload saved and image rendered", True)
                    await page.reload()
                    await page.get_by_test_id("workflow-open-mould-repairs").wait_for()
                    await tap(page.get_by_test_id("workflow-open-mould-repairs"))
                    await page.wait_for_function("document.querySelector('[data-testid=\"repair-list-photo-TEST_REPAIR_MOULD-0\"]')?.naturalWidth > 0")
                    check("Stored image renders after page reload", True)
                    for width, height in [(390, 844), (320, 667)]:
                        await page.set_viewport_size({"width": width, "height": height})
                        check(f"No horizontal overflow at {width}px", await page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
                    await page.set_viewport_size({"width": 390, "height": 844})
                    await tap(page.get_by_test_id("mould-prepare-pdf"))
                    await page.get_by_test_id("mould-share-pdf").wait_for(timeout=60000)
                    async with page.expect_download() as download:
                        await tap(page.get_by_test_id("mould-share-pdf"))
                    path = ROOT / "test_reports/mould_photo_iter32.pdf"
                    await (await download.value).save_as(path)
                    import subprocess
                    images=subprocess.run(["pdfimages","-list",str(path)],capture_output=True,text=True,check=True).stdout
                    check("PDF with real photo downloads", path.read_bytes().startswith(b"%PDF-") and "image" in images and "jpeg" in images and path.stat().st_size>1500, path.stat().st_size)
                    await page.screenshot(path=str(ROOT / "test_reports/mould_production_photo_iter32.jpeg"), quality=40, full_page=False)
                    await tap(page.get_by_test_id("mould-return-active-" + mould))
                    await page.get_by_test_id("mould-report-" + mould).wait_for()
                    history = page.locator('[data-testid^="mould-history-photo-"]').first
                    await history.wait_for()
                    await history.scroll_into_view_if_needed()
                    await history.evaluate("el=>el.decode()")
                    check("Production return Active preserves photo history", await history.evaluate("el=>el.naturalWidth>0"))
                    check("No JavaScript errors", not errors, errors)
                except Exception as error:
                    check(role + " workflow exception", False, str(error))
                    await page.screenshot(path=str(ROOT / "test_reports/mould_failure_iter32.jpeg"), quality=40, full_page=False)
                finally:
                    await context.close()
        finally:
            await browser.close()
            (ROOT / "test_reports/mould_browser_iter32.json").write_text(json.dumps(checks, indent=2))
    assert all(c["passed"] for c in checks), "See mould_browser_iter32.json"

if __name__ == "__main__":
    asyncio.run(main())
"""Real disposable Worker/D1: cancellation and real network-loss partial upload recovery, no API mocks."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

ROOT = Path(__file__).resolve().parents[1]

async def main():
    checks, uploads, errors = [], [], []
    def check(name, valid, detail=None):
        checks.append({"name": name, "passed": bool(valid), "detail": detail})
        print(("PASS " if valid else "FAIL ") + name, detail or "", flush=True)
    url = os.environ["REPAIR_FIXTURE_URL"]
    mid = "TEST_REPAIR_MOULD"
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        name, value = json.loads(os.environ["REPAIR_STAFF_COOKIES"])["Production"].split("=", 1)
        await context.add_cookies([{"name": name, "value": value, "domain": urlparse(url).hostname, "path": "/"}])
        page = await context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("request", lambda r: uploads.append(r.url) if r.method == "POST" and "/api/mould-repair-photos?" in r.url else None)
        page.on("dialog", lambda d: asyncio.create_task(d.accept()))
        async def tap(tid):
            loc = page.get_by_test_id(tid)
            await loc.evaluate('el=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await loc.click(force=True)
        async def state():
            return await page.evaluate("async()=>{const r=await fetch('/api/state',{headers:{'X-SP-Portal':'staff'}});if(!r.ok)throw Error('state '+r.status);return await r.json()}")
        try:
            await page.goto(url + "staff")
            await tap("workflow-open-mould-repairs")
            await tap("mould-return-active-" + mid)
            await page.get_by_test_id("mould-report-" + mid).wait_for()
            before = await state()
            await tap("mould-report-" + mid)
            await page.get_by_test_id("mould-problem-input-" + mid).fill("TEST cancel selected photos")
            image = str(ROOT / "tests/fixtures/product-photos/TEST_real.png")
            await page.get_by_test_id("mould-photo-input-" + mid).set_input_files(image)
            await page.get_by_test_id("mould-photo-preview-0").wait_for()
            await tap("mould-cancel-repair-" + mid)
            check("Cancel with selected photo makes no upload and leaves exact state unchanged", not uploads and before == await state())
            await tap("mould-report-" + mid)
            await page.get_by_test_id("mould-problem-input-" + mid).fill("TEST interrupted upload मरम्मत — Tool Room")
            await page.get_by_test_id("mould-photo-input-" + mid).set_input_files([image] * 3)
            await page.get_by_test_id("mould-photo-preview-2").wait_for()
            interruption = asyncio.Event()
            async def interrupt(response):
                if "/api/mould-repair-photos?" in response.url and response.status == 200 and not interruption.is_set():
                    interruption.set()
                    await context.set_offline(True)
            page.on("response", interrupt)
            await tap("mould-start-repair-" + mid)
            await page.get_by_test_id("mould-repair-error").wait_for(timeout=90000)
            await context.set_offline(False)
            page.remove_listener("response", interrupt)
            check("Actual upload interruption retains Repair and clear retry error", interruption.is_set() and "Mould is in Repair" in await page.get_by_test_id("mould-repair-error").inner_text())
            saved = await state()
            repair = next(r for r in saved["state"]["mouldRepairs"] if not r.get("closedAt"))
            count = len(repair["photoIds"])
            pending = await page.locator('[data-testid^="mould-extra-photo-preview-"]').count()
            check("Partial success persists attached subset and keeps only failed previews", 0 < count < 3 and count + pending == 3, {"saved":count,"pending":pending})
            await tap("mould-save-extra-photos-" + mid)
            await page.get_by_test_id("mould-add-photos-form-" + mid).wait_for(state="detached", timeout=90000)
            repaired = await state()
            current = next(r for r in repaired["state"]["mouldRepairs"] if not r.get("closedAt"))
            check("Retry completes all three photos with no duplicate IDs", len(current["photoIds"]) == len(set(current["photoIds"])) == 3)
            await page.reload()
            await tap("workflow-open-mould-repairs")
            await page.get_by_test_id("repair-list-photo-" + mid + "-2").wait_for()
            for i in range(3):
                loc = page.get_by_test_id("repair-list-photo-" + mid + "-" + str(i))
                await loc.scroll_into_view_if_needed()
                await loc.evaluate("el=>el.decode()")
            check("All three private stored photos render after reload", True)
            await tap("mould-prepare-pdf")
            await page.get_by_test_id("mould-share-pdf").wait_for(timeout=90000)
            async with page.expect_download() as download:
                await tap("mould-share-pdf")
            output = ROOT / "test_reports/mould_retry_iter33.pdf"
            await (await download.value).save_as(output)
            import subprocess
            text = subprocess.run(["pdftotext", str(output), "-"], capture_output=True, text=True, check=True).stdout
            images = subprocess.run(["pdfimages", "-list", str(output)], capture_output=True, text=True, check=True).stdout
            check("Real three-photo PDF preserves Hindi and excludes completed problem", "मरम्मत" in text and "Worn ejector" not in text and images.count("jpeg") == 3)
            await tap("mould-return-active-" + mid)
            await page.get_by_test_id("mould-report-" + mid).wait_for()
            check("No current repairs means PDF disabled and completed history preserved", await page.get_by_test_id("mould-prepare-pdf").is_disabled() and await page.locator('[data-testid^="mould-history-photo-"]').count() == 3)
            check("No JavaScript runtime errors", not errors, errors)
        except Exception as e:
            check("Recovery workflow exception", False, str(e))
            await context.set_offline(False)
            await page.screenshot(path=str(ROOT / "test_reports/mould_retry_failure_iter33.jpeg"), quality=40, full_page=False)
        finally:
            (ROOT / "test_reports/mould_retry_iter33.json").write_text(json.dumps({"checks": checks, "uploads": len(uploads)}, indent=2))
            await browser.close()
    assert all(c["passed"] for c in checks)

if __name__ == "__main__":
    asyncio.run(main())
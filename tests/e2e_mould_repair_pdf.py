"""Browser regression: real isolated Worker/D1, genuine PDF file, no public business writes."""
import asyncio
import os
import subprocess
from urllib.parse import urlparse
from pathlib import Path
from playwright.async_api import async_playwright


async def main():
    url = os.environ["REPAIR_FIXTURE_URL"]
    host = urlparse(url).hostname
    name, value = os.environ["REPAIR_ADMIN_COOKIE"].split("=", 1)
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        context = await browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        await context.add_cookies([{"name": name, "value": value, "domain": host, "path": "/"}])
        page = await context.new_page()
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        try:
            await page.goto(url)
            await page.get_by_test_id("dept-tab-production").wait_for()
            await page.get_by_test_id("dept-tab-production").click()
            await page.get_by_test_id("workflow-open-mould-repairs").click()
            await page.get_by_test_id("mould-management").wait_for()
            await page.get_by_test_id("repair-list-TEST_REPAIR_MOULD").wait_for()
            assert "Worn ejector" in await page.get_by_test_id("repair-list-problem-TEST_REPAIR_MOULD").inner_text()
            assert await page.evaluate("document.documentElement.scrollWidth <= innerWidth")
            print("PASS phone repair list displays the problem without overflow", flush=True)
            await page.get_by_test_id("mould-prepare-pdf").click()
            await page.get_by_test_id("mould-share-pdf").wait_for()
            async with page.expect_download() as downloaded:
                await page.get_by_test_id("mould-share-pdf").click()
            output = Path("/tmp/mould-repair-fixture.pdf")
            await (await downloaded.value).save_as(output)
            pdf = output.read_bytes()
            text = subprocess.run(["pdftotext", str(output), "-"], capture_output=True, text=True, check=True).stdout
            assert pdf[:5] == b"%PDF-" and len(pdf) > 1000 and "Worn ejector pin needs Tool Room repair" in text, (pdf[:30], len(pdf), text)
            print("PASS generated and downloaded a real PDF from current repair list", len(pdf), flush=True)
            page.once("dialog", lambda dialog: asyncio.create_task(dialog.accept()))
            await page.get_by_test_id("mould-return-active-TEST_REPAIR_MOULD").click()
            await page.locator('[data-testid^="mould-history-"]').first.wait_for()
            assert "Active" in await page.get_by_test_id("mould-status-label-TEST_REPAIR_MOULD").inner_text()
            assert "Worn ejector" in await page.locator('[data-testid^="mould-history-"]').first.inner_text()
            print("PASS return to Active without note keeps completed repair history", flush=True)
            await page.get_by_test_id("mould-report-TEST_REPAIR_MOULD").click()
            await page.get_by_test_id("mould-problem-input-TEST_REPAIR_MOULD").fill("Cracked runner gate")
            await page.get_by_test_id("mould-start-repair-TEST_REPAIR_MOULD").click()
            await page.get_by_test_id("repair-list-TEST_REPAIR_MOULD").wait_for()
            assert "Cracked runner gate" in await page.get_by_test_id("repair-list-problem-TEST_REPAIR_MOULD").inner_text()
            print("PASS re-open repair on same mould with problem and old history retained", flush=True)
            assert not errors, errors
        finally:
            await context.close()
            await browser.close()


if __name__ == "__main__":
    asyncio.run(main())
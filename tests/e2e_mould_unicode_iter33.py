"""Browser-only Unicode PDF preparation on actual disposable Worker, no uploads or mocks."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

async def main():
    url = os.environ["REPAIR_FIXTURE_URL"]
    mid = "TEST_REPAIR_MOULD"
    data = {"requests_failed": [], "page_errors": [], "checks": {}}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={"width":390,"height":844},accept_downloads=True)
        name, value = os.environ["REPAIR_ADMIN_COOKIE"].split("=",1)
        await context.add_cookies([{"name":name,"value":value,"domain":urlparse(url).hostname,"path":"/"}])
        page = await context.new_page()
        page.on("requestfailed", lambda r:data["requests_failed"].append({"url":r.url,"failure":r.failure}))
        page.on("pageerror", lambda e:data["page_errors"].append(str(e)))
        page.on("dialog",lambda d:asyncio.create_task(d.accept()))
        async def tap(tid):
            await page.get_by_test_id(tid).scroll_into_view_if_needed()
            await page.get_by_test_id(tid).click(force=True)
        try:
            await page.goto(url)
            await tap("dept-tab-production")
            await tap("workflow-open-mould-repairs")
            await tap("mould-return-active-"+mid)
            await tap("mould-report-"+mid)
            await page.get_by_test_id("mould-problem-input-"+mid).fill("TEST broken pin — टूल रूम में मरम्मत करें")
            await tap("mould-start-repair-"+mid)
            await page.get_by_test_id("repair-list-"+mid).wait_for()
            await tap("mould-prepare-pdf")
            await page.wait_for_function("document.querySelector('[data-testid=mould-share-pdf]') || document.querySelector('[data-testid=mould-repair-error]')",timeout=45000)
            data["checks"]["Browser Hindi PDF prepares"] = await page.get_by_test_id("mould-share-pdf").count()>0
            if not data["checks"]["Browser Hindi PDF prepares"]:
                data["error"] = await page.get_by_test_id("mould-repair-error").inner_text()
                await page.get_by_test_id("mould-repair-error").scroll_into_view_if_needed()
                await page.screenshot(path="/app/test_reports/mould_unicode_browser_iter33.jpeg",quality=40,full_page=False)
            else:
                async with page.expect_download() as download:
                    await tap("mould-share-pdf")
                await (await download.value).save_as("/app/test_reports/mould_unicode_browser_iter33.pdf")
            error_text = await page.evaluate("""() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}""")
            print(f"Found error message: {error_text}" if error_text else "No error messages found on the page")
        except Exception as e:
            data["exception"] = str(e)
            data["checks"]["Browser Hindi PDF prepares"] = False
        finally:
            Path("/app/test_reports/mould_unicode_browser_iter33.json").write_text(json.dumps(data,indent=2))
            print(json.dumps(data,ensure_ascii=False),flush=True)
            await browser.close()
    assert all(data["checks"].values())

if __name__ == "__main__":
    asyncio.run(main())
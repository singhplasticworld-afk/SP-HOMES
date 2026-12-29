"""Public mould repair review: existing login, unsaved controls only, exact unchanged state."""
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path("/app/test_reports")

async def main():
    checks, writes, errors = {}, [], []
    def check(name, result):
        checks[name] = bool(result)
        print(("PASS " if result else "FAIL ") + name, flush=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={"width":390,"height":844})
        async def tap(tid):
            await page.get_by_test_id(tid).evaluate('e=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.get_by_test_id(tid).click(force=True)
        async def state():
            return await page.evaluate("async()=>{const r=await fetch('/api/state');return {status:r.status,data:await r.json()}}")
        page.on("pageerror", lambda e: errors.append(str(e)))
        try:
            await page.goto(os.environ["preview_endpoint"].rstrip("/") + "/admin")
            await page.get_by_test_id("admin-login-heading").wait_for()
            await page.wait_for_function('Object.keys(document.querySelector("[data-testid=admin-login-submit]")).some(k=>k.startsWith("__reactFiber$"))')
            await page.wait_for_timeout(1500)
            credentials = Path("/app/memory/test_credentials.md").read_text()
            await page.get_by_test_id("admin-login-username").fill(re.search(r"^- Username: (.+)$", credentials, re.M).group(1))
            await page.get_by_test_id("admin-login-password").fill(re.search(r"^- Password: (.+)$", credentials, re.M).group(1))
            await tap("admin-login-submit")
            await page.get_by_test_id("quick-entry-panel").wait_for(timeout=60000)
            before = await state()
            check("Authenticated state loads", before["status"] == 200)
            page.on("request", lambda r: writes.append(r.url) if "/api/" in r.url and "/api/admin-auth" not in r.url and r.method in ["POST","PUT","PATCH","DELETE"] else None)
            await tap("dept-tab-production")
            await tap("workflow-open-mould-repairs")
            await page.get_by_test_id("mould-management").wait_for()
            check("Public Mould Repairs page available", True)
            repairs = before["data"]["state"].get("mouldRepairs", [])
            if not [r for r in repairs if not r.get("closedAt")]:
                check("Empty repair PDF disabled", await page.get_by_test_id("mould-prepare-pdf").is_disabled())
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({"width":width,"height":height})
                check(f"No overflow at {width}", await page.evaluate("document.documentElement.scrollWidth<=innerWidth"))
            await page.set_viewport_size({"width":390,"height":844})
            moulds = before["data"]["state"].get("manufacturing", {}).get("moulds", [])
            active = next((m for m in moulds if m.get("status") != "Repair"), None)
            if active:
                mid = active["id"]
                await page.get_by_test_id("mould-status-search").fill(mid)
                await tap("mould-report-" + mid)
                await page.get_by_test_id("mould-problem-input-" + mid).fill("ab")
                check("Unsaved short problem blocks submit", await page.get_by_test_id("mould-start-repair-" + mid).is_disabled())
                await tap("mould-cancel-repair-" + mid)
                check("Cancel closes unsaved editor", await page.get_by_test_id("mould-repair-form-" + mid).count()==0)
            await page.get_by_test_id("mould-management").scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/"mould_public_iter32.jpeg"),quality=40,full_page=False)
            check("Exact state/revision unchanged", before == await state())
            check("Zero public business writes", not writes)
            check("No runtime errors", not errors)
            error_text = await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f"Found error message: {error_text}" if error_text else "No error messages found on the page")
        except Exception as error:
            check("Public workflow exception: " + str(error), False)
        finally:
            if any(c["name"]=="sp_admin" for c in await page.context.cookies()):
                check("Own session logged out", await page.evaluate("async()=>{const r=await fetch('/api/admin-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});return r.status===200}") )
            (OUT/"mould_public_iter32.json").write_text(json.dumps({"checks":checks,"business_writes":writes,"page_errors":errors},indent=2))
            await browser.close()
    assert all(checks.values())

if __name__ == "__main__":
    asyncio.run(main())
# Diagnostic: real /admin form login on the public preview, logs admin-auth traffic and 4xx/5xx responses.
import asyncio, os, sys
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        page = await ctx.new_page()
        page.on("pageerror", lambda e: print("PAGEERROR", str(e)[:200]))
        page.on("response", lambda r: print("RESP", r.status, r.request.method, r.url.replace(BASE, "")[:120]) if (r.status >= 400 or "/api/" in r.url) else None)
        page.on("requestfailed", lambda q: print("REQFAIL", q.url.replace(BASE, "")[:120], q.failure))
        n = 0
        page.on("request", lambda q: None)
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(int(sys.argv[1]) if len(sys.argv) > 1 else 4500)
        await page.fill('input[autocomplete="username"]', "sphomes_admin")
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        try:
            await page.wait_for_selector("text=Factory overview", timeout=40000)
            print("LOGIN OK")
        except Exception:
            print("LOGIN FAIL")
        await page.wait_for_timeout(2000)
        body = await page.inner_text("body")
        print("BODY", body[:300].replace("\n", " | "))
        await page.screenshot(path="/tmp/dbg_admin.jpg", quality=40)
        await b.close()

asyncio.run(main())

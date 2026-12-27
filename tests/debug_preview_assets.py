# Debug: capture failed/4xx/5xx asset requests on phone admin load.
import asyncio, os, sys
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")
W, H = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (390, 844)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": W, "height": H})
        page = await ctx.new_page()
        page.on("requestfailed", lambda r: print("REQFAILED", r.url.replace(BASE, ""), r.failure))
        page.on("response", lambda r: print("RESP", r.status, r.url.replace(BASE, "")[:150]) if r.status >= 400 else None)
        page.on("console", lambda m: print("CONSOLE", m.type, m.text[:200]) if m.type in ("error", "warning") else None)
        page.on("pageerror", lambda e: print("PAGEERROR", str(e)[:200]))
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(4500)
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        await page.wait_for_timeout(12000)
        print("dept tabs:", await page.locator('[data-testid^="dept-tab-"]').count(), "body:", (await page.inner_text("body"))[:120].replace("\n", " | "))
        await b.close()

asyncio.run(main())

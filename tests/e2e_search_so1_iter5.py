# Iteration 5: admin login, open SO1 via header global search, verify Share on WhatsApp (desktop + phone header toggle).
import asyncio, os
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        page = await ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)[:150]))
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(4500)
        await page.fill('input[autocomplete="username"]', "sphomes_admin")
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        await page.wait_for_selector("text=Factory overview", timeout=40000)
        print("PASS login")
        for vp in ({"width": 1440, "height": 900}, {"width": 390, "height": 844}):
            await page.set_viewport_size(vp)
            await page.wait_for_timeout(500)
            if not await page.is_visible('[data-testid="global-search-input"]') and await page.is_visible('[data-testid="global-search-toggle"]'):
                await page.click('[data-testid="global-search-toggle"]')
                await page.wait_for_timeout(300)
            await page.fill('[data-testid="global-search-input"]', "SO1")
            await page.wait_for_timeout(1000)
            res = page.locator('[data-testid="global-search-results"]')
            txt = await res.inner_text() if await res.is_visible() else ""
            print("RESULTS", vp["width"], txt[:150].replace("\n", " | "))
            try:
                await res.locator("button, a", has_text="SO1").first.click(timeout=5000)
                await page.wait_for_selector('[data-testid="order-share-whatsapp"]', timeout=15000)
                print("PASS", vp["width"], "SO1 opened via header search, Share on WhatsApp visible")
            except Exception as e:
                print("FAIL", vp["width"], "open SO1 via search", str(e)[:150])
            await page.screenshot(path=f"/tmp/search_so1_{vp['width']}.jpg", quality=40)
            if await page.is_visible('[role="dialog"] button[aria-label="Close"]'):
                await page.click('[role="dialog"] button[aria-label="Close"]')
                await page.wait_for_timeout(400)
        print("pageerrors", errs)
        await b.close()

asyncio.run(main())

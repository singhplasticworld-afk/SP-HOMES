# Iteration 3 regression: phone dept tabs/sub tabs render, cards, no page-level horizontal scroll; header search touch targets.
import asyncio, sys
sys.path.insert(0, "/app/tests")
from playwright.async_api import async_playwright
from e2e_iter3_common import *


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, page = await admin_page(b)
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        tg = await page.locator('[data-testid="global-search-toggle"]').bounding_box()
        print("search toggle size", tg["width"], tg["height"])
        await page.click('[data-testid="global-search-toggle"]')
        await page.fill('[data-testid="global-search-input"]', "C3")
        cb = await page.locator('button.globalSearchClear').bounding_box()
        rb = await page.locator('[data-testid^="search-product-"]').first.bounding_box()
        print("clear btn size", cb["width"], cb["height"], "result row h", rb["height"])
        await page.press('[data-testid="global-search-input"]', "Escape")
        depts = await page.evaluate("()=>[...document.querySelectorAll('[data-testid^=dept-tab-]')].map(e=>e.dataset.testid)")
        for d in depts:
            await page.click(f'[data-testid="{d}"]')
            await page.wait_for_timeout(700)
            subs = await page.evaluate("()=>[...document.querySelectorAll('[data-testid^=sub-tab-]')].map(e=>e.dataset.testid)")
            for s in subs or [None]:
                if s:
                    await page.click(f'[data-testid="{d}"]')
                    await page.wait_for_timeout(400)
                    if not await page.is_visible(f'[data-testid="{s}"]'):
                        print("FAIL sub tab missing after re-open:", d, s, await page.evaluate("()=>[...document.querySelectorAll('[data-testid^=sub-tab-]')].map(e=>e.dataset.testid)"))
                        continue
                    await page.click(f'[data-testid="{s}"]')
                    await page.wait_for_timeout(700)
                info = await page.evaluate("()=>({sw:document.documentElement.scrollWidth,h:document.querySelector('.content h2')?.textContent,cards:document.querySelectorAll('.content .cardTable').length,tables:document.querySelectorAll('.content table').length})")
                print(("FAIL " if info["sw"] > 392 else "ok   ") + f"{d}/{s}: {info}")
        check(not errs, f"no page errors {errs[:3]}")
        await ctx.close()
        # desktop share sheet via order detail -> Share last dispatch
        ctx, page = await admin_page(b, 1440, 900)
        await page.click('[data-testid="dept-tab-sales"]') if await page.is_visible('[data-testid="dept-tab-sales"]') else None
        await page.wait_for_timeout(1000)
        await page.locator('.content tbody tr').first.locator('button:has-text("View")').first.click()
        await page.click('[data-testid="order-share-last-dispatch"]')
        await page.wait_for_selector('[data-testid="share-sheet"]')
        print("desktop sheet box", await page.locator('[data-testid="share-sheet"]').bounding_box())
        await page.screenshot(path="/tmp/share_desktop.jpg", quality=40)
        await b.close()

asyncio.run(main())

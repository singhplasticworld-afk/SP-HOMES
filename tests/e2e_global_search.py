# Iteration 3: Global header search (phone 390 + desktop 1440): products / orders / distributors, Esc + clear.
import asyncio, sys
sys.path.insert(0, "/app/tests")
from playwright.async_api import async_playwright
from e2e_iter3_common import *

RES = '[data-testid="global-search-results"]'
INP = '[data-testid="global-search-input"]'


async def run(b, w, h):
    print(f"--- viewport {w}x{h}")
    ctx, page = await admin_page(b, w, h)
    try:
        if w < 800:
            check(not await page.is_visible(INP), "phone: input hidden before toggle")
            await page.click('[data-testid="global-search-toggle"]')
            await page.wait_for_timeout(300)
        check(await page.is_visible(INP), "input visible")
        bb = await page.locator(INP).bounding_box()
        print("input box", bb)
        await page.fill(INP, "C")
        await page.wait_for_timeout(300)
        check(not await page.is_visible(RES), "1 char: no results")
        await page.fill(INP, "C310")
        await page.wait_for_timeout(400)
        labels = await page.locator(RES + " .globalSearchLabel").all_inner_texts()
        check("PRODUCTS" in [l.upper() for l in labels], f"C310 groups {labels}")
        rb = await page.locator(RES).bounding_box()
        print("results box", rb)
        if w < 800:
            await page.screenshot(path=f"/tmp/gs_{w}.jpg", quality=40)
        await page.click('[data-testid="search-product-C310"]')
        await page.wait_for_timeout(1200)
        title = await page.evaluate("()=>document.querySelector('.content h2, .content h1')?.textContent")
        q = await page.evaluate("()=>[...document.querySelectorAll('.content input')].map(i=>i.value).filter(Boolean)")
        check("Stock" in (title or "") and "C310" in q, f"product -> page '{title}', filters {q}")
        check(await page.input_value(INP) == "", "search cleared after pick")
        # order
        if w < 800:
            await page.click('[data-testid="global-search-toggle"]')
        await page.fill(INP, "SO1")
        await page.wait_for_timeout(400)
        orders = await page.locator(RES + ' [data-testid^="search-order-"]').all_inner_texts()
        print("orders:", orders)
        ob = page.locator('[data-testid="search-order-SO1"]')
        if check(await ob.count() > 0, "order SO1 result shown"):
            await ob.click()
            await page.wait_for_timeout(1200)
            check(await page.is_visible('[data-testid="order-share-whatsapp"]'), "order -> Order Details modal open")
            party = (await page.locator('.order-detail-head p').first.inner_text()).split(" · ")[-1]
            print("party", party)
            await page.keyboard.press("Escape")
            await page.wait_for_timeout(300)
            print("modal closes on Esc:", not await page.is_visible('[data-testid="order-share-whatsapp"]'))
            if await page.is_visible('[data-testid="order-share-whatsapp"]'):
                await page.locator('section[role=dialog] button[aria-label="Close"], section[role=dialog] .iconButton').first.click()
            await page.wait_for_timeout(500)
            if w < 800:
                await page.click('[data-testid="global-search-toggle"]')
            await page.fill(INP, party[:5])
            await page.wait_for_timeout(400)
            labels = await page.locator(RES + " .globalSearchLabel").all_inner_texts()
            pb = page.locator(RES + ' [data-testid^="search-party-"]').first
            if check(await pb.count() > 0, f"distributor group shown {labels}"):
                await pb.click()
                await page.wait_for_timeout(1200)
                title = await page.evaluate("()=>document.querySelector('.content h2')?.textContent")
                q = await page.evaluate("()=>[...document.querySelectorAll('.content input')].map(i=>i.value).filter(Boolean)")
                rows = await page.locator('.content tbody tr').count()
                check(party in q, f"party -> '{title}' filters {q} rows {rows}")
        # no match + Esc + clear button
        if w < 800:
            await page.click('[data-testid="global-search-toggle"]')
        await page.fill(INP, "zzqqxx")
        await page.wait_for_timeout(300)
        check("No matches" in await page.locator(RES).inner_text(), "no match message")
        await page.click('button.globalSearchClear')
        check(await page.input_value(INP) == "", "clear button empties")
        await page.fill(INP, "C310")
        await page.press(INP, "Escape")
        await page.wait_for_timeout(300)
        check(await page.input_value(INP) == "" and not await page.is_visible(RES), "Esc closes")
        if w < 800:
            check(not await page.is_visible(INP), "phone: Esc hides box")
    except Exception as e:
        print("ERROR", e)
        await page.screenshot(path=f"/tmp/gs_err_{w}.jpg", quality=40)
    await ctx.close()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await run(b, 390, 844)
        await run(b, 1440, 900)
        await b.close()

asyncio.run(main())

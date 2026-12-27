# Iteration 3: second dispatch without delivery note/vehicle -> auto note, 'Vehicle: Not recorded', last-dispatch picks newest, status page lists both.
import asyncio, sys, re
sys.path.insert(0, "/app/tests")
from playwright.async_api import async_playwright
from e2e_iter3_common import *


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, page = await admin_page(b)
        try:
            # outside click closes search results?
            await page.click('[data-testid="global-search-toggle"]')
            await page.fill('[data-testid="global-search-input"]', "C310")
            await page.mouse.click(200, 700)
            await page.wait_for_timeout(300)
            print("INFO results still open after outside tap:", await page.is_visible('[data-testid="global-search-results"]'))
            await page.press('[data-testid="global-search-input"]', "Escape")
            await page.click('[data-testid="dept-tab-godown"]')
            await page.wait_for_timeout(800)
            await page.click('[data-testid="sub-tab-dispatch"]')
            await page.wait_for_timeout(1200)
            await page.locator('.content button:has-text("Dispatch Order")').first.click()
            dlg = page.locator('section[role=dialog]')
            await dlg.wait_for()
            await dlg.locator('select').first.select_option("A-01")
            await dlg.locator('input[type=number]').first.fill("2")
            await dlg.locator('select').nth(1).select_option("PCS")
            await dlg.locator('button:has-text("Confirm Dispatch")').click()
            await page.wait_for_selector('[data-testid="share-sheet"]', timeout=15000)
            prev = await page.inner_text('[data-testid="share-preview"]')
            print(prev)
            check("Vehicle: Not recorded" in prev, "no vehicle -> 'Not recorded'")
            dn = re.search(r"Delivery note: (.+)", prev).group(1)
            check(dn != "—", f"auto delivery note '{dn}'")
            check("Total sent: 2 PCS" in prev, "only this dispatch's items")
            token = re.search(r"order-status/([a-f0-9]{48})", prev).group(1)
            await page.locator('[data-testid="share-sheet"] button:has-text("Close")').click()
            await page.click('[data-testid="dept-tab-sales"]')
            await page.wait_for_timeout(1200)
            await page.locator('.content tbody tr').first.locator('button:has-text("View")').first.click()
            await page.click('[data-testid="order-share-last-dispatch"]')
            lp = await page.inner_text('[data-testid="share-preview"]')
            check(dn in lp and "Total sent: 2 PCS" in lp, "Share last dispatch = newest dispatch")
            pub = await b.new_context()
            pp = await pub.new_page()
            await pp.goto(f"{BASE}/order-status/{token}", wait_until="networkidle")
            body = await pp.inner_text("body")
            check(dn in body and "TEST_DN" in body, "status page lists both dispatches")
            print("disp%", await pp.inner_text('[data-testid="order-status-dispatched"]'))
            await pub.close()
        except Exception as e:
            print("ERROR", str(e)[:300])
            await page.screenshot(path="/tmp/disp2_err.jpg", quality=40)
        await b.close()

asyncio.run(main())

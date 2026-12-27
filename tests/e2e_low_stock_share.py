# Iteration 3: Low stock alert share (set Min stock above stock -> dashboard 'Share list' wa.me link), then restore minimums to 0.
import asyncio, sys, time
sys.path.insert(0, "/app/tests")
from playwright.async_api import async_playwright
from e2e_iter3_common import *


async def set_min(page, values):
    await page.click('[data-testid="dept-tab-masters"]')
    await page.wait_for_timeout(800)
    await page.click('[data-testid="sub-tab-masters"]')
    await page.wait_for_timeout(1200)
    await page.locator('.content details:has(button:has-text("Min stock"))').first.locator("summary").click()
    await page.locator('.content button:has-text("Min stock")').first.click()
    dlg = page.locator('section[role=dialog]')
    await dlg.wait_for()
    check("C310" in await dlg.inner_text(), "min stock form for C310")
    for color, v in values.items():
        await dlg.locator(f'input[aria-label="{color} minimum BDL"]').fill(str(v))
    await dlg.locator('button:has-text("Save Entry")').click()
    await dlg.wait_for(state="hidden", timeout=15000)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, page = await admin_page(b)
        try:
            await set_min(page, {"Blue": 2, "Orange": 1})
            await page.click('[data-testid="dept-tab-overview"]')
            await page.wait_for_timeout(1500)
            a = page.locator('[data-testid="low-stock-share-whatsapp"]')
            if check(await a.count() > 0, "Share list button on dashboard"):
                await a.scroll_into_view_if_needed()
                bb = await a.bounding_box()
                print("share btn box", bb)
                href = await a.get_attribute("href")
                hp, text = wa_text(href)
                print(text)
                check(hp == "wa.me/", f"href target {hp} (no number)")
                check(time.strftime("%Y-%m-%d") in text or "2026" in text, "text has date")
                check("C310" in text and "Champion Mug" in text and "Blue" in text and "Orange" in text, "items code/name/colour")
                check("stock" in text and "min 2 BDL" in text and "make 2 BDL" in text, "stock/min/BDL to make for Blue")
                check("make 1 BDL" in text, "Orange make 1 BDL")
                check(await a.get_attribute("target") == "_blank", "opens in new tab")
                await page.screenshot(path="/tmp/low_stock.jpg", quality=40)
        except Exception as e:
            print("ERROR", e)
            await page.screenshot(path="/tmp/low_err.jpg", quality=40)
        finally:
            await page.goto(BASE + "/", wait_until="domcontentloaded")
            await page.wait_for_timeout(5000)
            await set_min(page, {"Blue": 0, "Orange": 0})
            await page.click('[data-testid="dept-tab-overview"]')
            await page.wait_for_timeout(1500)
            check(await page.locator('[data-testid="low-stock-share-whatsapp"]').count() == 0, "restored: no low stock share button")
        await b.close()

asyncio.run(main())

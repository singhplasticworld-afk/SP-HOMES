# Iteration 3: is the 'Share last dispatch' sheet on top of the Order Details modal? (phone + desktop)
import asyncio, sys
sys.path.insert(0, "/app/tests")
from playwright.async_api import async_playwright
from e2e_iter3_common import *


async def run(b, w, h):
    ctx, page = await admin_page(b, w, h)
    if w < 800:
        await page.click('[data-testid="dept-tab-sales"]')
    else:
        await page.click('[data-testid="nav-group-sales"]')
        await page.wait_for_timeout(500)
        if await page.locator('[data-testid="nav-orders"]').count(): await page.click('[data-testid="nav-orders"]')
    await page.wait_for_timeout(1200)
    await page.locator('.content tbody tr').first.locator('button:has-text("View")').first.click()
    await page.click('[data-testid="order-share-last-dispatch"]')
    await page.wait_for_selector('[data-testid="share-sheet"]')
    top = await page.evaluate("""()=>{const s=document.querySelector('[data-testid=share-sheet]');const r=s.getBoundingClientRect();
      const e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return {onTop:s.contains(e),hit:e&&e.closest('section')?.className}}""")
    check(top["onTop"], f"{w}px: share sheet is top-most {top}")
    try:
        await page.click('[data-testid="share-sheet-whatsapp"]', timeout=3000, trial=True)
        check(True, f"{w}px: Send on WhatsApp clickable")
    except Exception as e:
        check(False, f"{w}px: Send on WhatsApp NOT clickable ({str(e).splitlines()[0][:80]})")
    await page.screenshot(path=f"/tmp/last_{w}.jpg", quality=40)
    await ctx.close()


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await run(b, 390, 844)
        await run(b, 1440, 900)
        await b.close()

asyncio.run(main())

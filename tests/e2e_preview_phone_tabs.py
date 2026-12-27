# Phone (390x844) regression via preview proxy: form login, every dept tab / sub tab renders with no page errors or API failures.
import asyncio, os
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        errs, apibad = [], []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("response", lambda r: apibad.append(f"{r.request.method} {r.status} {r.url.replace(BASE, '')}") if "/api/" in r.url and r.status >= 400 else None)
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(4500)
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        await page.wait_for_selector("text=Factory overview", timeout=40000)
        await page.wait_for_timeout(4000)
        print("PASS phone login")
        await page.screenshot(path="/tmp/pv_phone_dash.jpg", quality=40)
        depts = await page.evaluate("()=>[...document.querySelectorAll('[data-testid^=dept-tab-]')].map(e=>e.dataset.testid)")
        print("depts", depts)
        n = 0
        for d in depts:
            await page.click(f'[data-testid="{d}"]')
            await page.wait_for_timeout(600)
            subs = await page.evaluate("()=>[...document.querySelectorAll('[data-testid^=sub-tab-]')].map(e=>e.dataset.testid)")
            for s in subs or [None]:
                if s:
                    if not await page.is_visible(f'[data-testid="{s}"]'):
                        await page.click(f'[data-testid="{d}"]')
                        await page.wait_for_timeout(400)
                    await page.click(f'[data-testid="{s}"]')
                    await page.wait_for_timeout(600)
                info = await page.evaluate("()=>({sw:document.documentElement.scrollWidth,h:document.querySelector('.content h2')?.textContent,ut:document.body.innerText.includes('Unexpected token')})")
                n += 1
                print(("FAIL " if info["ut"] or not info["h"] else "ok   ") + f"{d}/{s}: {info}")
        print(f"visited {n} screens; page errors: {errs[:3]}; api>=400: {apibad[:5]}")
        await b.close()

asyncio.run(main())

# Debug: count requests per admin page load and capture a 429 response's headers.
import asyncio, os, collections
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        st = collections.Counter()
        first429 = []

        async def on_resp(r):
            st[r.status] += 1
            if r.status == 429 and not first429:
                first429.append((r.url.replace(BASE, ""), await r.all_headers()))
        page.on("response", lambda r: asyncio.ensure_future(on_resp(r)))
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(4500)
        print("after /admin load:", dict(st))
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        await page.wait_for_timeout(12000)
        print("after login+dashboard:", dict(st), "total", sum(st.values()))
        if first429:
            u, h = first429[0]
            print("429 url", u)
            print({k: v for k, v in h.items() if k in ("server", "retry-after", "via", "x-preview-upstream", "cf-ray", "content-type")})
        await b.close()

asyncio.run(main())

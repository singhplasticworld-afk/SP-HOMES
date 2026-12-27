# Iteration 5: admin login once, then reload the dashboard 3 times back-to-back; count edge 429s and verify dashboard each time.
import asyncio, os, json
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")


async def main():
    out = {}
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        page = await ctx.new_page()
        stats = {"req": 0, "429": [], "err": []}
        page.on("request", lambda q: stats.__setitem__("req", stats["req"] + 1))
        page.on("response", lambda r: stats["429"].append(r.url.replace(BASE, "")[:100]) if r.status == 429 else None)
        page.on("pageerror", lambda e: stats["err"].append(str(e)[:150]))
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(4500)
        await page.fill('input[autocomplete="username"]', "sphomes_admin")
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        try:
            await page.wait_for_selector("text=Factory overview", timeout=40000)
            out["login"] = True
        except Exception:
            out["login"] = False
            out["login_body"] = (await page.inner_text("body"))[:200]
        out["login_requests"] = stats["req"]
        for i in range(1, 4):
            stats["req"], stats["429"], stats["err"] = 0, [], []
            await page.reload(wait_until="domcontentloaded")
            try:
                await page.wait_for_selector("text=Factory overview", timeout=40000)
                ok = True
            except Exception:
                ok = False
            body = await page.inner_text("body")
            # cached responses from browser memory/disk cache
            out[f"reload{i}"] = {"dashboard": ok, "requests": stats["req"], "n429": len(stats["429"]), "429_sample": stats["429"][:3],
                                 "failed_module": "Failed to fetch dynamically imported module" in body, "pageerrors": stats["err"][:2]}
            await page.screenshot(path=f"/tmp/reload{i}.jpg", quality=40)
        await b.close()
    print(json.dumps(out, indent=1))

asyncio.run(main())

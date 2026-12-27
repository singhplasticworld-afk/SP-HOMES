# Preview proxy E2E: fresh browser root load, real admin form login, dashboard, search, order share link, rack save, public status link.
import asyncio, os, re, json, urllib.parse
from playwright.async_api import async_playwright

BASE = os.environ["preview_endpoint"].rstrip("/")
R = {}


def check(name, ok, info=""):
    R[name] = bool(ok)
    print(("PASS " if ok else "FAIL ") + name + (" :: " + str(info) if info else ""))


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        # 1. fresh root load (phone)
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        page = await ctx.new_page()
        errs, bad = [], []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("console", lambda m: bad.append(m.text) if m.type == "error" else None)
        page.on("response", lambda r: bad.append(f"{r.status} {r.url}") if r.status >= 500 else None)
        await page.goto(BASE + "/", wait_until="domcontentloaded")
        await page.wait_for_timeout(5000)
        body = await page.inner_text("body")
        check("root->/sales-order", page.url.endswith("/sales-order"), page.url)
        check("sales-order renders login", bool(re.search(r"sign in|login", body, re.I)), body[:150].replace("\n", " | "))
        check("no 'Unexpected token' on root", "Unexpected token" not in body)
        await page.screenshot(path="/tmp/pv_root.jpg", quality=40)
        await ctx.close()

        # 2. real admin form login (desktop)
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        page = await ctx.new_page()
        page.on("pageerror", lambda e: errs.append(str(e)))
        api_status = []
        page.on("response", lambda r: api_status.append((r.request.method, r.status, r.url.replace(BASE, ""))) if "/api/" in r.url else None)
        await page.goto(BASE + "/admin", wait_until="domcontentloaded")
        await page.wait_for_selector('input[type="password"]', timeout=30000)
        await page.wait_for_timeout(4500)
        page.on("request", lambda q: print("REQ", q.method, q.url.replace(BASE,""), (q.post_data or "")[:120].replace("PreviewAdmin2026!","***")) if "admin-auth" in q.url else None)
        await page.fill('input[autocomplete="username"]', "sphomes_admin")
        await page.fill('input[type="password"]', "PreviewAdmin2026!")
        await page.get_by_role("button", name="Admin Sign In").click()
        try:
            await page.wait_for_selector("text=Factory overview", timeout=40000)
            ok = True
        except Exception:
            ok = False
        await page.wait_for_timeout(4500)
        body = await page.inner_text("body")
        check("admin login -> Factory overview", ok, page.url)
        check("dashboard no 'Unexpected token'", "Unexpected token" not in body)
        cookies = [c["name"] for c in await ctx.cookies()]
        check("sp_admin cookie set", "sp_admin" in cookies, cookies)
        await page.screenshot(path="/tmp/pv_dash.jpg", quality=40)

        # 3. global search
        await page.fill('[data-testid="global-search-input"]', "C3")
        await page.wait_for_timeout(800)
        res = await page.locator('[data-testid="global-search-results"]').inner_text() if await page.is_visible('[data-testid="global-search-results"]') else ""
        check("global search returns results", len(res) > 5, res[:120].replace("\n", " | "))
        await page.press('[data-testid="global-search-input"]', "Escape")

        # 4. order SO1 details + whatsapp link
        await page.click('[data-testid="nav-group-sales"]')
        await page.wait_for_timeout(400)
        await page.click('[data-testid="nav-orders"]')
        await page.wait_for_timeout(1500)
        row = page.locator('.content tbody tr', has_text="SO1").first
        await row.locator('button:has-text("View")').first.click()
        await page.wait_for_selector('[data-testid="order-share-whatsapp"]', timeout=15000)
        await page.wait_for_function("()=>/order-status\\//.test(decodeURIComponent(document.querySelector('[data-testid=order-share-whatsapp]').href))", timeout=10000)
        href = await page.get_attribute('[data-testid="order-share-whatsapp"]', "href")
        text = urllib.parse.parse_qs(urllib.parse.urlparse(href).query).get("text", [""])[0]
        m = re.search(r"https?://\S+/order-status/([0-9a-f]+)", text)
        check("SO1 WhatsApp link has status link", bool(m), text[-160:].replace("\n", " | "))
        token_url = m.group(0) if m else None
        await page.screenshot(path="/tmp/pv_order.jpg", quality=40)
        await page.click('[role="dialog"] button[aria-label="Close"]')
        await page.wait_for_timeout(500)

        # 5. Masters > Racks > Add Rack TEST_RK<time> (POST /api/state); unique per run, racks cannot be deleted in UI
        import time as _t
        RK = "TEST_RK" + _t.strftime("%H%M")
        if not await page.is_visible('[data-testid="nav-masters"]'):
            for g in await page.evaluate("()=>[...document.querySelectorAll('[data-testid^=nav-group-]')].map(e=>e.dataset.testid)"):
                await page.click(f'[data-testid="{g}"]')
                await page.wait_for_timeout(300)
                if await page.is_visible('[data-testid="nav-masters"]'):
                    break
        await page.click('[data-testid="nav-masters"]')
        await page.wait_for_timeout(1000)
        await page.locator('.tabs button', has_text="Racks").click()
        await page.wait_for_timeout(500)
        api_status.clear()
        await page.get_by_role("button", name="Add Rack").click()
        await page.wait_for_selector('[role="dialog"]')
        await page.locator('[role="dialog"] input').first.fill(RK)
        await page.locator('[role="dialog"] button[type="submit"], [role="dialog"] button:has-text("Save")').last.click()
        await page.wait_for_timeout(3000)
        posts = [s for s in api_status if s[0] == "POST" and "/api/state" in s[2]]
        dialog_txt = await page.locator('[role="dialog"]').inner_text() if await page.is_visible('[role="dialog"]') else ""
        check("POST /api/state 200 via proxy", posts and posts[-1][1] == 200, f"{posts} dialog:{dialog_txt[:200]}")
        check("new test rack visible", await page.locator('.rackGrid .rack', has_text=RK).count() > 0)
        await page.screenshot(path="/tmp/pv_rack.jpg", quality=40)
        await page.reload(wait_until="domcontentloaded")
        await page.wait_for_timeout(5000)
        st = await page.evaluate("async()=>{const r=await fetch('/api/state');const d=await r.json();return d.state.racks}")
        check("new test rack persisted after reload", RK in st, st[-5:])
        await ctx.close()

        # 6. public order status link in fresh context
        if token_url:
            path = urllib.parse.urlparse(token_url).path
            ctx = await b.new_context(viewport={"width": 390, "height": 844})
            page = await ctx.new_page()
            page.on("pageerror", lambda e: errs.append(str(e)))
            await page.goto(BASE + path, wait_until="domcontentloaded")
            await page.wait_for_timeout(4000)
            ok = await page.is_visible('[data-testid="order-status-summary"]') or await page.is_visible('[data-testid="order-status-badge"]')
            check("public /order-status/<token> renders", ok, (await page.inner_text("body"))[:150].replace("\n", " | "))
            check("status link host is preview host", urllib.parse.urlparse(token_url).netloc == urllib.parse.urlparse(BASE).netloc, token_url)
            await page.screenshot(path="/tmp/pv_status.jpg", quality=40)
            await ctx.close()
        check("no page errors", not errs, errs[:3])
        print("console/5xx:", bad[:5])
        await b.close()
    print(json.dumps(R))

asyncio.run(main())

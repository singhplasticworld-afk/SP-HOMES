# Iteration 3: Dispatch WhatsApp share sheet -> public order status page -> order detail share/copy link (phone 390x844).
import asyncio, sys, re
sys.path.insert(0, "/app/tests")
from playwright.async_api import async_playwright
from e2e_iter3_common import *

VEH = "GJ06AB1234"
DN = "TEST_DN" + __import__("time").strftime("%H%M%S")
TOKEN_RE = re.compile(r"Track your order: (https?://\S+/order-status/([a-f0-9]{48}))")


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx, page = await admin_page(b)
        token = None
        try:
            await page.click('[data-testid="dept-tab-godown"]')
            await page.wait_for_timeout(800)
            await page.click('[data-testid="sub-tab-dispatch"]')
            await page.wait_for_timeout(1200)
            await page.locator('.content button:has-text("Dispatch Order")').first.click()
            dlg = page.locator('section[role=dialog]')
            await dlg.wait_for()
            await dlg.locator('select').first.select_option("A-01")
            await dlg.locator('input[type=number]').first.fill("4")
            await dlg.locator('select').nth(1).select_option("PCS")
            await dlg.locator('summary:has-text("Delivery note and vehicle")').click()
            await dlg.locator('details.optionalFields input').nth(0).fill(DN)
            await dlg.locator('details.optionalFields input').nth(1).fill(VEH)
            await dlg.locator('button:has-text("Confirm Dispatch")').click()
            sheet = page.locator('[data-testid="share-sheet"]')
            await sheet.wait_for(timeout=15000)
            check(True, "share sheet appears after Confirm Dispatch: " + (await sheet.locator("h2").inner_text()))
            await page.screenshot(path="/tmp/share_sheet.jpg", quality=40)
            prev = await page.locator('[data-testid="share-preview"]').inner_text()
            print(prev)
            check("Delivery note: " + DN in prev, "preview has delivery note")
            check("Vehicle: " + VEH in prev, "preview has vehicle")
            check("Items sent" in prev and "4 PCS" in prev, "preview has items sent 4 PCS")
            check("Still pending" in prev, "preview has still pending")
            m = TOKEN_RE.search(prev)
            check(bool(m), "preview has Track your order link")
            token = m.group(2) if m else None
            host_path, text = wa_text(await page.get_attribute('[data-testid="share-sheet-whatsapp"]', "href"))
            check(host_path == "wa.me/919876543210", f"share-sheet-whatsapp target {host_path}")
            check(text == prev, "wa text equals preview")
            sb = await sheet.bounding_box()
            check(sb["width"] <= 390 and sb["x"] >= 0, f"sheet fits phone {sb}")
            await sheet.locator('button:has-text("Close")').click()
            await page.wait_for_timeout(400)
            check(not await sheet.is_visible(), "sheet closes")
            # Order detail
            await page.click('[data-testid="dept-tab-sales"]')
            await page.wait_for_timeout(1500)
            await page.locator('.content tbody tr').first.locator('button:has-text("View")').first.click()
            await page.wait_for_selector('[data-testid="order-copy-status-link"]:not([disabled])', timeout=10000)
            check(True, "copy status link enabled: " + await page.inner_text('[data-testid="order-copy-status-link"]'))
            _, otext = wa_text(await page.get_attribute('[data-testid="order-share-whatsapp"]', "href"))
            m2 = TOKEN_RE.search(otext)
            check(bool(m2) and m2.group(2) == token, f"order share has same token {m2 and m2.group(2)}")
            await ctx.grant_permissions(["clipboard-read", "clipboard-write"])
            await page.click('[data-testid="order-copy-status-link"]')
            await page.wait_for_timeout(500)
            print("copy button after click:", await page.inner_text('[data-testid="order-copy-status-link"]'))
            lb = page.locator('[data-testid="order-share-last-dispatch"]')
            if check(await lb.count() > 0, "Share last dispatch button present"):
                await lb.click()
                await page.wait_for_selector('[data-testid="share-sheet"]')
                lp = await page.inner_text('[data-testid="share-preview"]')
                check(DN in lp and VEH in lp and token in lp, "last dispatch preview has DN, vehicle, link")
                check("Total sent: 4 PCS" in lp, "last dispatch only latest note (Total sent: 4 PCS)")
                await page.screenshot(path="/tmp/share_last.jpg", quality=40)
        except Exception as e:
            print("ERROR", e)
            await page.screenshot(path="/tmp/disp_err.jpg", quality=40)
        # Public page in a fresh context (no cookies)
        if token:
            pub = await b.new_context(viewport={"width": 390, "height": 844})
            pp = await pub.new_page()
            await pp.goto(f"{BASE}/order-status/{token}", wait_until="networkidle")
            body = await pp.inner_text("body")
            check(await pp.is_visible('[data-testid="order-status-summary"]'), "public status page works without cookies")
            check("SO1" in body and "TEST_Party Traders" in body, "ref + party shown")
            print("badge", await pp.inner_text('[data-testid="order-status-badge"]'),
                  "disp", await pp.inner_text('[data-testid="order-status-dispatched"]'),
                  "ready", await pp.inner_text('[data-testid="order-status-ready"]'),
                  "make", await pp.inner_text('[data-testid="order-status-to-make"]'))
            print("item0:", await pp.inner_text('[data-testid="order-status-item-0"]'))
            check(DN in body and VEH in body, "dispatch list shows delivery note + vehicle")
            sw = await pp.evaluate("()=>document.documentElement.scrollWidth")
            check(sw <= 390, f"no horizontal scroll ({sw})")
            await pp.screenshot(path="/tmp/status_page.jpg", quality=40, full_page=True)
            await pp.goto(f"{BASE}/order-status/{'0'*48}", wait_until="networkidle")
            check(await pp.is_visible('[data-testid="order-status-missing"]'), "unknown token -> Order not found")
            # admin-only link API from fresh context
            r = await pub.request.post(f"{BASE}/api/order-status-link", data={"orderKey": "x"}, headers={"Origin": BASE})
            check(r.status == 403, f"POST link without login -> {r.status}")
            await pub.close()
        await b.close()

asyncio.run(main())

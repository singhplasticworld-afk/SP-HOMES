# Shared helpers for iteration 3 E2E (dispatch share, global search, low stock share, order status page).
import os
from urllib.parse import urlparse, parse_qs

HOST = urlparse(os.environ["preview_endpoint"]).netloc
BASE = f"https://{HOST}"
COOKIE = os.environ.get("SP_ADMIN_COOKIE", "a33bb6116899e6f2dd5590d525c913d88d70eb0aba9116d10ad6765b12d452df")


async def admin_page(browser, w=390, h=844):
    ctx = await browser.new_context(viewport={"width": w, "height": h})
    await ctx.add_cookies([{"name": "sp_admin", "value": COOKIE, "domain": HOST, "path": "/", "secure": True, "httpOnly": True, "sameSite": "Strict"}])
    page = await ctx.new_page()
    page.on("pageerror", lambda e: print("PAGEERROR:", e))
    await page.goto(BASE + "/", wait_until="domcontentloaded")
    await page.wait_for_selector('[data-testid="quick-entry-panel"]', timeout=40000)
    await page.wait_for_timeout(4500)
    return ctx, page


def wa_text(href):
    u = urlparse(href)
    return u.netloc + u.path, parse_qs(u.query).get("text", [""])[0]


def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg)
    return ok

# Regression (iteration 2): phone cards, Production/Packing 3-step wizard, WhatsApp order share.
# Run: python3 /app/tests/e2e_phone_wizard_whatsapp.py  (needs playwright + chromium). Uses admin cookie / preview_endpoint env.
import asyncio, os
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright

HOST = urlparse(os.environ["preview_endpoint"]).netloc
COOKIE = os.environ.get("SP_ADMIN_COOKIE", "a33bb6116899e6f2dd5590d525c913d88d70eb0aba9116d10ad6765b12d452df")
STEP = "()=>document.querySelector('[data-testid=entry-stepper] li.current')?.textContent"


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": 390, "height": 844})
        await ctx.add_cookies([{"name": "sp_admin", "value": COOKIE, "domain": HOST, "path": "/", "secure": True, "httpOnly": True, "sameSite": "Strict"}])
        page = await ctx.new_page()
        await page.goto(f"https://{HOST}/", wait_until="domcontentloaded")
        await page.wait_for_selector('[data-testid="quick-entry-panel"]', timeout=30000)
        await page.wait_for_timeout(4000)
        # Wizard: step 2 -> Next must land on step 3 (not auto-submit)
        await page.locator('[data-testid="quick-entry-panel"] >> text=Production Entry').click()
        form = page.locator('[data-testid="entry-stepper"]').locator("xpath=ancestor::form")
        await form.locator('label:has-text("Product") select').first.select_option("C310")
        await form.locator('label:has-text("Colour") select').first.select_option("Blue")
        await page.click('[data-testid="entry-step-next"]')
        await form.locator('label:has-text("Operator") input').first.fill("TEST_Op")
        await form.locator('label:has-text("Machine") input').first.fill("TEST_M1")
        await form.locator('label:has-text("Shift") select').first.select_option("Day")
        await form.locator('label:has-text("Change reason") input').first.fill("TEST reason")
        await page.click('[data-testid="entry-step-next"]')
        await page.wait_for_timeout(800)
        step = await page.evaluate(STEP)
        print("PASS" if step and step.startswith("3") else "FAIL", "wizard reaches step 3:", step)
        await page.click('[data-testid="entry-step-back"]')
        print("PASS" if await form.locator('label:has-text("Operator") input').first.input_value() == "TEST_Op" else "FAIL", "back keeps values")
        await page.click('[data-testid="entry-step-back"]')  # step 2 -> 1 (Cancel only on step 1)
        await page.locator('.modalActions button:has-text("Cancel")').click()
        # WhatsApp share on first order
        await page.click('[data-testid="dept-tab-sales"]')
        await page.wait_for_timeout(1500)
        await page.locator('.content .tablewrap tbody tr').first.locator('button:has-text("View")').first.click()
        href = await page.locator('[data-testid="order-share-whatsapp"]').get_attribute("href")
        u = urlparse(href)
        print("PASS" if u.netloc == "wa.me" and "Sales Order" in parse_qs(u.query)["text"][0] else "FAIL", "whatsapp href", u.path)
        await b.close()

asyncio.run(main())

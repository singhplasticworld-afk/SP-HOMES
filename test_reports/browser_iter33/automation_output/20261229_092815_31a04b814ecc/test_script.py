async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id("admin-login-heading").wait_for(timeout=30000)
        await page.wait_for_timeout(1500)
        print("PASS public login loads", await page.title())
        print("Script count", await page.locator('script').count())
        error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
        print(f"Found error message: {error_text}" if error_text else "No error messages found on the page")
        await page.screenshot(path="/app/test_reports/browser_iter33/automation_output/20261229_092815_31a04b814ecc/public_login.jpeg", type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print("FAIL public load:", str(e))

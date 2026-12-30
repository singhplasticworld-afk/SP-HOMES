async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.wait_for_selector('[data-testid="mobile-login-form"]', timeout=60000)
        print('PASS: Public Expo login loaded')
        print('Role count:', await page.locator('[data-testid^="login-role-"]').count())
        print('Overflow:', await page.evaluate('document.documentElement.scrollWidth > innerWidth'))
        await page.screenshot(path='/app/test_reports/browser_iter39/automation_output/20261230_040123_13414b19ecd9/mobile_preview_login_iter39.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL:', str(e))

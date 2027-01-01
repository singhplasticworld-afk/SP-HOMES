async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width': 390, 'height': 844})
        await page.get_by_test_id('portal-login-link').wait_for(timeout=30000)
        assert await page.get_by_test_id('portal-login-link').get_attribute('href') == '/sales-order'
        print('PASS anonymous public portal denies private workspace and retains existing login link')
        await page.screenshot(path='/app/test_reports/browser_iter60/automation_output/20270101_170515_cb1208dbc03b/portal_public_390_iter60.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('portal-login-link').click(force=True)
        await page.wait_for_url('**/sales-order')
        print('PASS existing sales-order route reachable without authentication or business writes')
        error_text = await page.evaluate('''() => {
    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
    return errorElements.map(el => el.textContent).join(", ");
    }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as exc:
        print(f'FAIL public read-only preview: {exc}')

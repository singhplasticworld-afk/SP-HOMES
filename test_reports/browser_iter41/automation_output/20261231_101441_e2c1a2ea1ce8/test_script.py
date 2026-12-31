async def run_test(page, output_dir, page_url):
    import json
    writes = []
    runtime_errors = []
    page.on('pageerror', lambda error: runtime_errors.append(str(error)))
    async def read_only(route):
        if route.request.method not in ('GET', 'HEAD', 'OPTIONS'):
            writes.append(route.request.method)
            await route.abort()
        else:
            await route.continue_()
    await page.route('**/api/**', read_only)
    try:
        await page.set_viewport_size({'width': 390, 'height': 844})
        await page.get_by_test_id('mobile-login-form').wait_for(state='visible', timeout=60000)
        assert await page.get_by_test_id('login-heading').inner_text() == 'Your work, together.'
        assert await page.get_by_test_id('backend-config-error').count() == 0
        print('PASS: Actual mobile login renders without backend configuration error')
        for role in ('admin', 'staff', 'distributor', 'salesman', 'company-sales'):
            control = page.get_by_test_id('login-role-' + role)
            await control.click(force=True)
            assert await control.get_attribute('aria-checked') == 'true'
            assert await page.locator('[data-testid^="login-role-"][aria-checked="true"]').count() == 1
            box = await control.bounding_box()
            assert box['height'] >= 44 and box['width'] >= 44
            print('PASS: Role switches and touch target >=44px: ' + role)
        await page.get_by_test_id('login-role-admin').click(force=True)
        for test_id in ('login-username', 'login-password'):
            control = page.get_by_test_id(test_id)
            await control.scroll_into_view_if_needed()
            await control.click(force=True)
            assert await control.evaluate('(el) => document.activeElement === el')
            assert await control.input_value() == ''
            print('PASS: Empty field focuses: ' + test_id)
        assert await page.get_by_test_id('login-submit-button').get_attribute('aria-disabled') == 'true'
        assert await page.get_by_test_id('login-error').count() == 0
        assert not await page.evaluate('document.documentElement.scrollWidth > innerWidth')
        assert not runtime_errors, runtime_errors
        assert not writes, writes
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        await page.get_by_test_id('login-heading').scroll_into_view_if_needed()
        await page.screenshot(path='/app/test_reports/browser_iter41/automation_output/20261231_101441_e2c1a2ea1ce8/mobile_preview_verified_iter41.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS: No horizontal overflow, runtime errors, login attempts or API writes')
        print(json.dumps({'status': 'passed', 'roles': 5, 'api_writes': writes, 'runtime_errors': runtime_errors}))
    except Exception as error:
        print('FAIL: Mobile preview browser check: ' + str(error))
        await page.screenshot(path='/app/test_reports/browser_iter41/automation_output/20261231_101441_e2c1a2ea1ce8/mobile_preview_failure_iter41.jpeg', type="jpeg", quality=40, full_page=False)
        raise

async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.get_by_test_id('mobile-login-form').wait_for(state='visible', timeout=30000)
        print('PASS Expo mobile login renders')
        for realm in ['admin','staff','distributor','salesman','company-sales']:
            role = page.get_by_test_id('login-role-' + realm)
            await role.click(force=True)
            assert await role.get_attribute('aria-checked') == 'true'
            box = await role.bounding_box()
            assert box['height'] >= 44
            print('PASS role selection and touch target: ' + realm)
        assert await page.get_by_test_id('login-password').get_attribute('type') == 'password'
        assert await page.get_by_test_id('login-submit-button').is_disabled()
        assert await page.get_by_test_id('backend-config-error').count() == 0
        assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        print('PASS password masking, empty submit disabled, backend configured, no horizontal overflow')
        await page.get_by_test_id('login-role-admin').click(force=True)
        await page.screenshot(path='/app/test_reports/browser_iter38/automation_output/20261230_034135_3a8e8c4959eb/login.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as e:
        print('FAIL mobile login checks: ' + str(e))

async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(state='visible',timeout=30000)
        await page.wait_for_timeout(4500)
        assert await page.get_by_test_id('admin-login-heading').inner_text() == 'Admin Login'
        assert await page.get_by_test_id('admin-login-submit').inner_text() == 'Admin Sign In'
        assert await page.get_by_test_id('other-portals-heading').is_visible()
        assert not await page.get_by_test_id('owner-recovery-panel').evaluate('(e)=>e.open')
        print('PASS: headings, primary sign-in, grouped portals, recovery initially closed')
        password = page.get_by_test_id('admin-login-password')
        assert await password.get_attribute('type') == 'password'
        await password.fill('TEST_toggle_only')
        requests=[]
        page.on('request', lambda r: requests.append(r.method) if '/api/admin-auth' in r.url and r.method == 'POST' else None)
        await page.get_by_test_id('admin-password-toggle').click(force=True)
        assert await password.get_attribute('type') == 'text' and await password.input_value() == 'TEST_toggle_only'
        await page.get_by_test_id('admin-password-toggle').click(force=True)
        assert await password.get_attribute('type') == 'password' and await password.input_value() == 'TEST_toggle_only'
        assert requests == []
        print('PASS: Show/Hide preserves value without submitting')
        await password.fill('')
        await page.get_by_test_id('admin-login-submit').click(force=True)
        assert await password.evaluate('(e)=>e.validity.valueMissing')
        assert requests == []
        print('PASS: native empty-password validation prevents submission')
        await page.get_by_test_id('owner-recovery-toggle').click(force=True)
        assert await page.get_by_test_id('owner-recovery-panel').evaluate('(e)=>e.open')
        assert await page.get_by_test_id('owner-recovery-help').is_visible()
        assert await page.get_by_test_id('owner-recovery-sign-in').get_attribute('href') == '/signin-with-chatgpt?return_to=%2Fadmin'
        print('PASS: recovery expands and preserves ChatGPT href; external OAuth NOT attempted')
        for width in [390,320]:
            await page.set_viewport_size({'width':width,'height':844})
            assert await page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
            for tid in ['admin-login-username','admin-login-password','admin-password-toggle','admin-login-submit','staff-portal-link','distributor-portal-link','salesman-portal-link','owner-recovery-toggle','owner-recovery-sign-in']:
                box=await page.get_by_test_id(tid).bounding_box()
                assert box['height'] >=44 and box['width'] >=44, f'{tid}: {box}'
            print(f'PASS: {width}px no horizontal overflow and all login touch targets >=44px')
        await page.get_by_test_id('owner-recovery-toggle').click(force=True)
        assert not await page.get_by_test_id('owner-recovery-panel').evaluate('(e)=>e.open')
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('admin-login-heading').scroll_into_view_if_needed()
        await page.screenshot(path='/app/test_reports/browser_iter7/automation_output/20261227_145749_664340ba3f66/admin_login_iter7.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS: recovery collapses; login screenshot saved')
        for tid,path in [('staff-portal-link','/staff'),('distributor-portal-link','/sales-order'),('salesman-portal-link','/company-field-sales')]:
            assert await page.get_by_test_id(tid).get_attribute('href') == path
            response=await page.request.get(path)
            assert response.status == 200
            assert len(await response.text()) > 100
            print(f'PASS: {path} responds 200 with page content')
        error_text = await page.evaluate('''() => {
    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
    return errorElements.map(el => el.textContent).join(", ");
    }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as e:
        print(f'FAIL: {str(e)}')
        await page.screenshot(path='/app/test_reports/browser_iter7/automation_output/20261227_145749_664340ba3f66/admin_login_failure_iter7.jpeg', type="jpeg", quality=40, full_page=False)

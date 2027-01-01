async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('portal-login-link').wait_for(timeout=30000)
        print('PASS anonymous public portal login gate')
        base=page.url.split('/distributor')[0]
        response=await page.request.get(base+'/api/distributor-portal')
        data=await response.json()
        assert response.status==401 and isinstance(data.get('error'),str)
        assert 'preferences' not in data and 'products' not in data and 'account' not in data
        print('PASS public anonymous401 without private response')
        await page.screenshot(path='/app/test_reports/browser_iter63/automation_output/20270101_190639_0722272ebdd3/anonymous_390.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('portal-login-link').click(force=True)
        await page.get_by_label('Login ID',exact=True).wait_for()
        await page.get_by_label('Password',exact=True).wait_for()
        assert await page.get_by_role('button',name='Login',exact=True).is_visible()
        print('PASS public original login page reachable; no credentials submitted')
        await page.set_viewport_size({'width':320,'height':667})
        assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        print('PASS public login320 no horizontal overflow')
        error_text=await page.evaluate('''() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(', ');
        }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL public anonymous checks: {e}')
        await page.screenshot(path='/app/test_reports/browser_iter63/automation_output/20270101_190639_0722272ebdd3/failure.jpeg', type="jpeg", quality=40, full_page=False)

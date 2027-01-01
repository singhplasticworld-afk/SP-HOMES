async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        async def guard(route):
            if route.request.method not in ['GET','HEAD','OPTIONS']:
                await route.abort()
            else:
                await route.continue_()
        await page.route('**/*',guard)
        await page.reload()
        await page.get_by_test_id('portal-login-link').wait_for(timeout=30000)
        assert await page.get_by_test_id('portal-login-link').get_attribute('href') == '/sales-order'
        print('PASS public anonymous portal gate and existing-login link')
        response=await page.request.get('/api/distributor-portal')
        assert response.status==401
        data=await response.json()
        assert isinstance(data.get('error'),str) and 'preferences' not in data
        print('PASS public anonymous portal401 without private data')
        await page.screenshot(path='/app/test_reports/browser_iter62/automation_output/20270101_185935_8bb1b0ff3b03/public_anonymous_390.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('portal-login-link').click(force=True)
        await page.wait_for_url('**/sales-order')
        await page.get_by_label('Login ID',exact=True).wait_for()
        print('PASS public navigation to original login form; no public login performed')
        error_text=await page.evaluate('''() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(", ");
        }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print('FAIL public anonymous verification: '+str(e))
        raise

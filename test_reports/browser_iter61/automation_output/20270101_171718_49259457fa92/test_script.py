async def run_test(page, output_dir, page_url):
    import json
    from pathlib import Path
    try:
        await page.set_viewport_size({'width':390,'height':844})
        writes=[]
        async def guard(route):
            if route.request.method not in ['GET','HEAD','OPTIONS']:
                writes.append({'method':route.request.method,'url':route.request.url})
                await route.abort()
            else:
                await route.continue_()
        await page.route('**/*',guard)
        await page.get_by_test_id('portal-login-link').wait_for(timeout=30000)
        assert await page.get_by_test_id('portal-login-link').get_attribute('href') == '/sales-order'
        print('PASS anonymous distributor gate and existing-login link')
        await page.screenshot(path='/app/test_reports/browser_iter61/automation_output/20270101_171718_49259457fa92/portal_anonymous_390.jpeg', type="jpeg", quality=40, full_page=False)
        statuses=[]
        for path in ['/api/distributor-auth','/api/distributor-portal','/api/state','/api/mobile/state']:
            response=await page.request.get(page.url.split('/distributor')[0]+path)
            data=await response.json()
            expected=200 if path=='/api/distributor-auth' else 403 if path=='/api/state' else 401
            assert response.status==expected, (path,response.status,data)
            if path!='/api/distributor-auth':
                assert isinstance(data.get('error'),str)
                assert 'state' not in data and 'preferences' not in data
            statuses.append({'path':path,'status':response.status})
            print('PASS anonymous GET '+path+' '+str(response.status))
        await page.get_by_test_id('portal-login-link').click(force=True)
        await page.wait_for_url('**/sales-order')
        assert 'Distributor' in await page.locator('body').inner_text()
        assert not writes, str(writes)
        print('PASS existing login navigation; zero write requests')
        error_text = await page.evaluate('''() => {
    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
    return errorElements.map(el => el.textContent).join(", ");
    }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
        Path('/app/test_reports/portal_public_iter61.json').write_text(json.dumps({'passed':True,'statuses':statuses,'blockedWrites':writes},indent=2))
    except Exception as exc:
        print('FAIL public anonymous check: '+repr(exc))
        raise

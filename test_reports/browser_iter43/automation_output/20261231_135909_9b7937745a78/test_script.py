async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.wait_for_function('window.__VINEXT_HYDRATED_AT != null', timeout=45000)
        await page.get_by_test_id('admin-login-username').wait_for(state='visible')
        print('PASS: hydrated Admin preview login loads on mobile')
        await page.screenshot(path='/app/test_reports/browser_iter43/automation_output/20261231_135909_9b7937745a78/login.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as exc:
        print(f'FAIL: preview load: {exc}')

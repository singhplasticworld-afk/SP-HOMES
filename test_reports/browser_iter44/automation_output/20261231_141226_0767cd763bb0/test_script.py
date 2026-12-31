async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_function('window.__VINEXT_HYDRATED_AT != null', timeout=45000)
        await page.get_by_test_id('admin-login-submit').wait_for()
        print('PASS public hydrated Admin login renders; no login or business write attempted')
        await page.screenshot(path='/app/test_reports/browser_iter44/automation_output/20261231_141226_0767cd763bb0/public_initial_iter44.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public loading: '+str(e))

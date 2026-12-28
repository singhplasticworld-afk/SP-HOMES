async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public login screen loads')
        await page.screenshot(path='/app/test_reports/browser_iter21/automation_output/20261228_102225_9f2e2fc6ae1c/public_login.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL public load: {e}')

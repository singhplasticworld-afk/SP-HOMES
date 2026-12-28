async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public Admin login page loads')
        await page.screenshot(path='/app/test_reports/browser_iter20/automation_output/20261228_101225_478d94ae9fa6/public_login.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public load: '+str(e))

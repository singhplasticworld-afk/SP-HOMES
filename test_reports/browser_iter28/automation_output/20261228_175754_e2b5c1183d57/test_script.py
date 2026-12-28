async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public admin login page loads')
        await page.screenshot(path='/app/test_reports/browser_iter28/automation_output/20261228_175754_e2b5c1183d57/public_login.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public load:',str(e))

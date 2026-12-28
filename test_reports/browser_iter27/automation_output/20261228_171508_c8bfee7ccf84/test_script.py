async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public admin login screen loads')
        await page.screenshot(path='/app/test_reports/browser_iter27/automation_output/20261228_171508_c8bfee7ccf84/public_login_iter27.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public initial load:',str(e))

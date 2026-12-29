async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public admin login loads')
        await page.screenshot(path='/app/test_reports/browser_iter29/automation_output/20261229_074522_4fe970dcbc60/mapping_login_iter29.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public load:',str(e))

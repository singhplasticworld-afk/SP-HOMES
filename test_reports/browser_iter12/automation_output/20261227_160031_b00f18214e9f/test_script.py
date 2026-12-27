async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public frontend login screen loads')
        await page.screenshot(path='/app/test_reports/browser_iter12/automation_output/20261227_160031_b00f18214e9f/stock_public_iter12.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public frontend:',str(e))

async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        assert await page.get_by_test_id('admin-login-submit').is_visible()
        print('PASS public admin page loads at phone size')
        await page.screenshot(path='/app/test_reports/browser_iter8/automation_output/20261227_150740_302cd068313c/admin_public_iter8.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL public page: {e}')

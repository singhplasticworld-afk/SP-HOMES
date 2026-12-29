async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        assert await page.get_by_test_id('admin-login-submit').is_visible()
        await page.screenshot(path='/app/test_reports/browser_iter35/automation_output/20261229_120220_7f695a6c45c6/public_login.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS public login page loads at mobile viewport; actual touch contexts tested in retained file')
    except Exception as e:
        print(f'FAIL public page load: {e}')

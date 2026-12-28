async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public preview login renders')
        await page.screenshot(path='/app/test_reports/browser_iter19/automation_output/20261228_094234_b72d19f14ece/select_public_initial_iter19.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL preview load: {e}')

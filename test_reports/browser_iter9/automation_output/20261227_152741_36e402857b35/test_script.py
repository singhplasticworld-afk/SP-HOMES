async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public phone login page loads')
        await page.screenshot(path='/app/test_reports/browser_iter9/automation_output/20261227_152741_36e402857b35/admin_public_iter9.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL public frontend load: {e}')

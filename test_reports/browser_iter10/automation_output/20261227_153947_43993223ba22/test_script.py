async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        await page.screenshot(path='/app/test_reports/browser_iter10/automation_output/20261227_153947_43993223ba22/photo_public_iter10.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS public admin page loads at mobile width')
    except Exception as e:
        print('FAIL public page', str(e))

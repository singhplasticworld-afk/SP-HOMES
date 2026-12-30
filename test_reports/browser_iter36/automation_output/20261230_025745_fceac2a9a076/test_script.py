async def run_test(page, output_dir, page_url):
    try:
     await page.set_viewport_size({"width":390,"height":844})
     await page.get_by_test_id('mobile-login-form').wait_for(timeout=30000)
     print('PASS Expo login loaded')
     await page.screenshot(path='/app/test_reports/browser_iter36/automation_output/20261230_025745_fceac2a9a076/mobile_login36.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
     print(f'FAIL preview access: {e}')

async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('login-username').wait_for(timeout=30000)
        print('PASS separate Expo preview loads login')
        print('BODY',(await page.locator('body').inner_text())[:500])
        print('PASS no horizontal overflow' if not await page.evaluate('document.documentElement.scrollWidth>innerWidth') else 'FAIL horizontal overflow')
        await page.screenshot(path='/app/test_reports/mobile_browser_iter42/automation_output/20261231_131513_dc7fb3c8c2c0/mobile_loaded.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL mobile check',str(e))
        print('BODY',(await page.locator('body').inner_text())[:1200])

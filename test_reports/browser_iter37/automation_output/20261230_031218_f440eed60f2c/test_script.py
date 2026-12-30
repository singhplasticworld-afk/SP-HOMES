async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.wait_for_load_state('networkidle')
        print('PASS root loads: '+str(await page.title()))
        print('Root text: '+(await page.locator('body').inner_text())[:400])
        await page.screenshot(path='/app/test_reports/browser_iter37/automation_output/20261230_031218_f440eed60f2c/root_load_iter37.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL root load '+str(e))

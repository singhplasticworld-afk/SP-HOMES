async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.wait_for_load_state('domcontentloaded')
        print('PASS public frontend loaded:', await page.title())
        print('BODY:', (await page.locator('body').inner_text())[:1200])
        await page.screenshot(path='/app/test_reports/browser_iter13/automation_output/20261227_171554_595d0f411931/public_load.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public frontend loading:', str(e))

async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.wait_for_load_state('networkidle')
        print('PASS public staff login visible:', await page.get_by_role('button', name='Sign In', exact=True).count())
        print('Visible text:', (await page.locator('body').inner_text())[:1600])
        print('Overflow:', await page.evaluate('document.documentElement.scrollWidth > window.innerWidth'))
        await page.screenshot(path='/app/test_reports/browser_iter15/automation_output/20261227_191834_5613c1d7c4a7/public_staff.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public staff load:', str(e))

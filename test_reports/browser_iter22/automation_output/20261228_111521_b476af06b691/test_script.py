async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_label('Department login ID', exact=True).wait_for(timeout=20000)
        print('PASS public staff login page loads')
        print('Overflow:', await page.evaluate('document.documentElement.scrollWidth > innerWidth'))
        await page.screenshot(path='/app/test_reports/browser_iter22/automation_output/20261228_111521_b476af06b691/public_staff_iter22.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public page load:',str(e))

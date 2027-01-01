async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_load_state('networkidle')
        await page.get_by_role('heading', name='Admin Login', exact=True).wait_for(timeout=15000)
        print('PASS public protected preview loads Admin Login; no login or business POST attempted')
        await page.screenshot(path='/app/test_reports/browser_iter54/automation_output/20270101_095436_90c0dcc6e8d0/public_readonly_iter54.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print(f'FAIL public protected preview: {e}')

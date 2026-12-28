async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_load_state('networkidle')
        print('PASS public admin load:', await page.title())
        print('TESTIDS', await page.locator('[data-testid]').evaluate_all('(els)=>els.map(e=>({id:e.dataset.testid,tag:e.tagName}))'))
        await page.screenshot(path='/app/test_reports/browser_iter25/automation_output/20261228_162338_a7d487d7b86a/plc_login_iter25.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL public admin load:',str(e))

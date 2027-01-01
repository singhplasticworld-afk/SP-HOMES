async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.goto('https://neat-flow-1--4vradnid.preview.emergentagent.com/admin/primary-sales', wait_until='networkidle')
        print('PASS public preview responds:', await page.title())
        print('Visible text:', (await page.locator('body').inner_text())[:1000])
        await page.screenshot(path='/app/test_reports/browser_iter53/automation_output/20270101_093703_0c1215e2d063/public_readonly.jpeg', type="jpeg", quality=40, full_page=False)
    except Exception as e:
        print('FAIL preview:',str(e))

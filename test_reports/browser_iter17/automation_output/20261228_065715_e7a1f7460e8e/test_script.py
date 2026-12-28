async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_timeout(3000)
        print('Page title:', await page.title())
        print('Inputs:', await page.locator('input').evaluate_all('(els)=>els.map(e=>({type:e.type,name:e.name,id:e.id,testid:e.dataset.testid,placeholder:e.placeholder}))'))
        print('Buttons:', await page.get_by_role('button').all_text_contents())
        await page.screenshot(path='/app/test_reports/browser_iter17/automation_output/20261228_065715_e7a1f7460e8e/colour_admin_initial.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS public mobile login loads')
    except Exception as e:
        print('FAIL public mobile load:',str(e))

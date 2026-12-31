async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_role('heading',name='Distributor Login',exact=True).wait_for(timeout=30000)
        print('PASS public anonymous distributor login loads')
        await page.screenshot(path='/app/test_reports/browser_iter46/automation_output/20261231_193834_65d9d846fc04/public_order_login_iter46.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate("""() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }""")
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as e:
        print('FAIL public anonymous load: '+str(e))

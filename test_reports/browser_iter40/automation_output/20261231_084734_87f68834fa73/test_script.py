async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_load_state('networkidle')
        print('TITLE', await page.title())
        print('BODY', (await page.locator('body').inner_text())[:1800])
        print('TESTIDS', await page.locator('[data-testid]').evaluate_all('(els)=>els.map(e=>e.dataset.testid)'))
        print('OVERFLOW', await page.evaluate('document.documentElement.scrollWidth > innerWidth'))
        error_text = await page.evaluate("""() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }""")
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        await page.screenshot(path='/app/test_reports/browser_iter40/automation_output/20261231_084734_87f68834fa73/public_mobile.jpeg', type="jpeg", quality=40, full_page=False)
        print('PASS public mobile load')
    except Exception as e:
        print('FAIL public load', str(e))

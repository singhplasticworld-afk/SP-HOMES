async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_load_state('networkidle')
        print('URL:', page.url)
        print('TITLE:', await page.title())
        print('TEXT:', (await page.locator('body').inner_text())[:1200])
        print('INPUTS:', await page.locator('input').count())
        print('OVERFLOW:', await page.evaluate('document.documentElement.scrollWidth > innerWidth'))
        await page.screenshot(path='/app/test_reports/browser_iter45/automation_output/20261231_143110_e9f4a5c13cf4/public_login_iter45.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        print('PASS: public read-only protected-page rendering checked; no authentication or writes')
    except Exception as e:
        print('FAIL: public rendering', str(e))

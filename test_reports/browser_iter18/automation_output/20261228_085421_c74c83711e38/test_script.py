async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public admin login page loads')
        assert await page.get_by_test_id('admin-login-submit').is_visible()
        print('PASS admin login submit visible')
        await page.screenshot(path='/app/test_reports/browser_iter18/automation_output/20261228_085421_c74c83711e38/public_login.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL public load: {e}')

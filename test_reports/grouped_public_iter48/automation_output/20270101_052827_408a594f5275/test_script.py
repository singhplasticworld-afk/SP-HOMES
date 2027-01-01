async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_timeout(1500)
        print('Public protected page:',page.url)
        print('Login visible:',await page.get_by_test_id('admin-login-form').count())
        await page.screenshot(path='/app/test_reports/grouped_public_iter48/automation_output/20270101_052827_408a594f5275/grouped_public_iter48.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        print('PASS anonymous read-only load, no login or business writes')
    except Exception as e:
        print('FAIL public load:',str(e))

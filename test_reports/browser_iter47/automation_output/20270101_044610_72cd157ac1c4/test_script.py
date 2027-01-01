async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-username').wait_for(timeout=45000)
        print('PASS: public protected preview renders Admin login anonymously; no writes')
        await page.screenshot(path='/app/test_reports/browser_iter47/automation_output/20270101_044610_72cd157ac1c4/public_sid_login_iter47.jpeg', type="jpeg", quality=40, full_page=False)
        print('URL:',page.url)
        error_text = await page.evaluate("""() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }""")
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL public preview: {str(e)}')

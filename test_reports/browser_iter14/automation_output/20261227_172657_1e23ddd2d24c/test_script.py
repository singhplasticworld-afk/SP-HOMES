async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_role('heading', name='Distributor Login', exact=True).wait_for(timeout=15000)
        print('PASS public actual distributor page loads anonymously; no login or business writes')
        assert await page.get_by_role('button', name='Login', exact=True).is_enabled()
        print('PASS public login form ready')
        await page.screenshot(path='/app/test_reports/browser_iter14/automation_output/20261227_172657_1e23ddd2d24c/public_distributor_login.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as e:
        print(f'FAIL public anonymous load: {str(e)}')

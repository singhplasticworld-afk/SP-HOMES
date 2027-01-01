async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.get_by_test_id('portal-login-link').wait_for(timeout=30000)
        assert not await page.get_by_test_id('distributor-portal').count()
        print('PASS anonymous portal shows existing login and no private workspace')
        await page.screenshot(path='/app/test_reports/browser_iter59/automation_output/20270101_165324_b1a0c900e574/portal_public_390_iter59.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('portal-login-link').click(force=True)
        await page.wait_for_url('**/sales-order', timeout=20000)
        print('PASS existing login link navigation')
        error_text = await page.evaluate('''() => {
    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
    return errorElements.map(el => el.textContent).join(", ");
    }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL public portal: {e}')

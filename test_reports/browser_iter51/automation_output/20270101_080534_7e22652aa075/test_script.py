async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.wait_for_timeout(1500)
        print('Public anonymous final URL:',page.url)
        print('Public page title:',await page.title())
        print('Login visible:',await page.get_by_text('Admin Login',exact=True).count())
        print('Public body:',(await page.locator('body').inner_text())[:900])
        await page.screenshot(path='/app/test_reports/browser_iter51/automation_output/20270101_080534_7e22652aa075/so4_public_readonly_iter51.jpeg', type="jpeg", quality=40, full_page=False)
        error_text=await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
        print('PASS anonymous read-only preview check; no auth or business writes attempted')
    except Exception as e:
        print('FAIL anonymous preview check:',str(e))

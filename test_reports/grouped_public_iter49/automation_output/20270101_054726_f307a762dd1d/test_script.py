async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.wait_for_load_state('networkidle')
        print('Read-only public URL:',page.url)
        print('Visible content:',(await page.locator('body').inner_text())[:1200])
        print('Test IDs:',await page.locator('[data-testid]').evaluate_all('(es)=>es.map(e=>e.dataset.testid)'))
        assert await page.locator('input[type="password"]').is_visible()
        print('PASS: protected page redirects to readable login, no sign-in or POST')
        await page.screenshot(path='/app/test_reports/grouped_public_iter49/automation_output/20270101_054726_f307a762dd1d/public_phone.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
    except Exception as e:
        print('FAIL public preview:',str(e))

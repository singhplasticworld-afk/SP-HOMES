async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_label('Department login ID',exact=True).wait_for(timeout=20000)
        print('PASS anonymous public staff page loaded')
        for width in [320,390]:
            await page.set_viewport_size({'width':width,'height':844})
            overflow = await page.evaluate('document.documentElement.scrollWidth>innerWidth')
            assert not overflow
            print(f'PASS public staff no horizontal overflow at {width}px')
        await page.screenshot(path='/app/test_reports/browser_iter23/automation_output/20261228_112932_f48bb95e993c/public_staff_iter23.jpeg', type="jpeg", quality=40, full_page=False)
        error_text = await page.evaluate('''() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL public staff loading/layout: {e}')

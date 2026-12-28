async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_label('Department login ID', exact=True).wait_for(timeout=20000)
        print('PASS public staff login loads')
        print('Horizontal overflow:', await page.evaluate('document.documentElement.scrollWidth > innerWidth'))
    except Exception as e:
        print('FAIL public loading:', str(e))

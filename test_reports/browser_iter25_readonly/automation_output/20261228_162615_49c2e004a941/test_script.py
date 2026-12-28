async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        for route, expected in [('/api/plc-records',403),('/api/plc-share/not-a-valid-token',404)]:
            response=await page.request.get(route)
            data=await response.json()
            assert response.status==expected
            assert isinstance(data.get('error'),str)
            print('PASS public read-only route',route,response.status)
        error_text = await page.evaluate("""() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}""")
        print(f"Found error message: {error_text}" if error_text else 'No error messages found on the page')
    except Exception as e:
        print('FAIL public route check',str(e))

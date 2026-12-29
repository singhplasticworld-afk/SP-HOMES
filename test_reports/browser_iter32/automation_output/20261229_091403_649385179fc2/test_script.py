async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width": 390, "height": 844})
        await page.wait_for_load_state("domcontentloaded")
        print("Public preview title:", await page.title())
        print("Login visible:", await page.get_by_text("Admin Sign In", exact=True).count())
        await page.screenshot(path="/app/test_reports/browser_iter32/automation_output/20261229_091403_649385179fc2/public_initial_iter32.jpeg", type="jpeg", quality=40, full_page=False)
        print("PASS public preview loads")
    except Exception as e:
        print("FAIL public preview", str(e))

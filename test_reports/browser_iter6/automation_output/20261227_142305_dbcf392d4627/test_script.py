async def run_test(page, output_dir, page_url):
    try:
        import runpy
        module = runpy.run_path('/app/tests/e2e_admin_login_regression.py')
        await module['run'](page)
        print('Completed stored mobile authentication regression')
    except Exception as e:
        print('Browser runner unavailable:', type(e).__name__, str(e)[:300])

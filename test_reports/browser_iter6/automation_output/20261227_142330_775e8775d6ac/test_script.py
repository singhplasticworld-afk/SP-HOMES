async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        print('Cookie metadata only:', [{k:c[k] for k in ['name','secure','httpOnly','sameSite']} for c in await page.context.cookies()])
        auth = await page.evaluate("async()=>{const r=await fetch('/api/admin-auth');return {status:r.status,data:await r.json()}}")
        print('Existing session auth:', auth)
        print('Loaded dashboard:', await page.get_by_test_id('quick-entry-panel').is_visible())
    except Exception as e:
        print('FAIL existing-session inspection:', type(e).__name__, str(e)[:300])

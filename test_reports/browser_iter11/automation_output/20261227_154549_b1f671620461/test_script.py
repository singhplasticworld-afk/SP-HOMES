async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({"width":390,"height":844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        print('PASS public admin login loads; no authentication attempted')
        fixtures = await page.evaluate('''() => {const c=document.createElement('canvas');c.width=3;c.height=2;const x=c.getContext('2d');x.fillStyle='blue';x.fillRect(0,0,3,2);return ['image/png','image/webp'].map(type=>({type,data:c.toDataURL(type).split(',')[1]}));}''')
        print(fixtures)
    except Exception as e:
        print('FAIL public preview or image fixture creation: '+str(e))

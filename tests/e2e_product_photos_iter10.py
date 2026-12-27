# Live managed-storage/UI smoke: one login, unsaved photo drafts only; no business writes.
import asyncio, json, os, re
from pathlib import Path
from playwright.async_api import async_playwright

BASE = os.environ['preview_endpoint'].rstrip('/')
OUT = Path('/app/test_reports')

async def main():
    checks, failures, photo_ids, page_errors = {}, [], [], []
    def check(name, value):
        checks[name] = bool(value)
        print(('PASS ' if value else 'FAIL ') + name, flush=True)
        if not value: failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844})
        page.on('pageerror', lambda e: page_errors.append(str(e)))
        async def api(path, method='GET', data=None, headers=None):
            return await page.evaluate('''async ({path,method,data,headers})=>{const r=await fetch(path,{method,headers:{...(data?{'Content-Type':'application/json'}:{}),...headers},body:data?JSON.stringify(data):undefined});return {status:r.status,data:r.status===304?null:await r.json()}}''', dict(path=path,method=method,data=data,headers=headers or {}))
        try:
            await page.goto(BASE+'/admin', wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(4500)
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            assert await page.get_by_test_id('admin-password-toggle').get_attribute('aria-pressed') == 'true'
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            creds=Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',creds,re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',creds,re.M).group(1))
            async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as login:
                await page.get_by_test_id('admin-login-submit').click(force=True)
            check('one settled real login', (await login.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await api('/api/state')
            discounts=await api('/api/primary-discounts')
            image=await page.request.get(BASE+'/products/ST01.jpeg',timeout=60000)
            assert image.status==200
            image_bytes=await image.body()
            await page.get_by_test_id('admin-add-product').click(force=True)
            await page.get_by_test_id('product-photo-field').wait_for()
            # Client rejection must not upload or clear existing draft.
            await page.get_by_test_id('product-photo-input').set_input_files({'name':'TEST_invalid.svg','mimeType':'image/svg+xml','buffer':b'<svg></svg>'})
            await page.get_by_test_id('product-photo-error').wait_for()
            check('invalid client type has actionable error', 'JPG' in await page.get_by_test_id('product-photo-error').inner_text())
            for index in range(2):
                async with page.expect_response(lambda r:'/api/product-photos' in r.url and r.request.method=='POST',timeout=75000) as upload:
                    await page.get_by_test_id('product-photo-input').set_input_files({'name':f'TEST_photo_{index}.jpeg','mimeType':'image/jpeg','buffer':image_bytes})
                    check(f'upload {index} disables Save Product', await page.get_by_test_id('entry-save-button').is_disabled())
                response=await upload.value
                data=await response.json()
                check(f'real managed upload {index}', response.status==200 and isinstance(data.get('id'),str))
                if response.status!=200:
                    print('UPLOAD ERROR',response.status,data,flush=True)
                    break
                photo_ids.append(data['id'])
                check('upload exposes only public metadata', set(data)=={'id','url','size','contentType'} and data['contentType']=='image/jpeg' and data['size']<=5*1024*1024)
                await page.wait_for_function("()=>{const i=document.querySelector('[data-testid=product-photo-image]');return i&&i.complete&&i.naturalWidth>0}",timeout=65000)
                check(f'preview {index} renders server photo', (await page.get_by_test_id('product-photo-image').get_attribute('src')).endswith(data['id']))
                download=await page.request.get(BASE+data['url'],timeout=65000)
                # The preview edge can enforce no-store over the Worker's private cache.
                # Both policies prohibit shared/public caching of authenticated images.
                cache=download.headers.get('cache-control','')
                check('authenticated GET headers', download.status==200 and download.headers.get('content-type')=='image/jpeg' and download.headers.get('x-content-type-options')=='nosniff' and ('private' in cache or 'no-store' in cache) and 'public' not in cache)
                conditional=await page.request.get(BASE+data['url'],headers={'If-None-Match':download.headers['etag']})
                check('authenticated ETag returns 304',conditional.status==304)
                await page.get_by_test_id('product-photo-input').set_input_files({'name':'TEST_bad.jpg','mimeType':'image/jpeg','buffer':b'invalid jpeg'})
                await page.get_by_test_id('product-photo-error').wait_for()
                check('failed replacement retains previous photo', (await page.get_by_test_id('product-photo-image').get_attribute('src')).endswith(data['id']))
            if photo_ids:
                check('replace gets fresh ID',len(photo_ids)==2 and photo_ids[0]!=photo_ids[1])
                for width in [390,320]:
                    await page.set_viewport_size({'width':width,'height':844})
                    dims=await page.get_by_role('dialog').evaluate('(e)=>({width:e.clientWidth,scroll:e.scrollWidth})')
                    check(f'{width}px no overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth') and dims['scroll']<=dims['width'])
                    for tid in ['product-photo-upload','product-photo-remove']:
                        box=await page.get_by_test_id(tid).bounding_box()
                        check(f'{width}px {tid} 44px',box['width']>=44 and box['height']>=44)
                await page.set_viewport_size({'width':390,'height':844})
                await page.get_by_test_id('product-photo-field').scroll_into_view_if_needed()
                await page.screenshot(path=str(OUT/'product_photo_iter10.jpg'),quality=40,full_page=False)
                await page.get_by_test_id('product-photo-remove').click(force=True)
                check('remove clears unsaved preview',await page.get_by_test_id('product-photo-placeholder').is_visible() and await page.get_by_test_id('product-photo-image').count()==0)
            await page.get_by_role('dialog').get_by_role('button',name='Cancel',exact=True).click(force=True)
            check('business state and discounts unchanged',await api('/api/state')==before and await api('/api/primary-discounts')==discounts)
            check('no uncaught browser errors',not page_errors)
            error_text=await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e));print('FAIL',str(e),flush=True)
            await page.screenshot(path=str(OUT/'product_photo_failure_iter10.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                await api('/api/admin-auth','POST',{'action':'logout'})
            for photo_id in photo_ids:
                r=await page.request.get(BASE+'/api/product-photos/'+photo_id)
                check('anonymous cannot read uploaded photo',r.status==403)
            (OUT/'product_photo_ui_iter10.json').write_text(json.dumps(dict(checks=checks,failures=failures,photo_ids=photo_ids,page_errors=page_errors),indent=2))
            await browser.close()

if __name__=='__main__': asyncio.run(main())
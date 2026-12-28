# Photo-only five-slot PLC form: public unsaved-only; isolated real Worker503 and sharing.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    fixture = bool(os.environ.get('PLC_FIXTURE_URL'))
    base = os.environ.get('PLC_FIXTURE_URL') or os.environ['preview_endpoint']
    checks, failures, errors, writes, metrics = {}, [], [], [], {}
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def api(route, body=None):
            return await page.evaluate('''async ({route,body})=>{const r=await fetch(route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);return {status:r.status,data:await r.json()}}''', {'route':route,'body':body})
        async def click(tid):
            await page.get_by_test_id(tid).evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(250)
            await page.get_by_test_id(tid).click(force=True)
            await page.wait_for_timeout(250)
        async def nav(group, target):
            await page.get_by_role('button', name='Menu', exact=True).click(force=True)
            await page.wait_for_timeout(500)
            head = page.get_by_test_id('nav-group-'+group)
            if await head.get_attribute('aria-expanded') != 'true':
                await click('nav-group-'+group)
            await click('nav-'+target)
            await page.wait_for_function('document.querySelector(".sidebar").getBoundingClientRect().right<=0')
        try:
            if fixture:
                await page.context.add_cookies([{'name':'sp_admin','value':os.environ['PLC_ADMIN_COOKIE'].split('=',1)[1],'url':base}])
                await page.goto(base,wait_until='domcontentloaded')
            else:
                await page.goto(base.rstrip('/')+'/admin',wait_until='domcontentloaded')
                await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                await page.wait_for_timeout(3000)
                credentials=Path('/app/memory/test_credentials.md').read_text()
                await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
                await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
                async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                    await click('admin-login-submit')
                check('public existing-admin login', (await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await api('/api/state')
            check('real authenticated state loaded', before['status']==200)
            page.on('request',lambda r:writes.append(r.url) if r.method in ['POST','DELETE','PUT','PATCH'] and '/api/' in r.url else None)
            await nav('production','process-records')
            await page.get_by_test_id('plc-loading-records').wait_for(state='detached')
            check('photo-first process records loads',await page.get_by_test_id('plc-photo-records').is_visible())
            check('five slots immediately visible without new-record click',await page.get_by_test_id('plc-capture-form').is_visible() and await page.get_by_test_id('plc-page-5').count()==1)
            check('no product machine mapping or typed inputs',await page.get_by_test_id('plc-capture-form').locator('select,input:not([type=file]),textarea').count()==0)
            check('no incremental Add page gate',await page.get_by_test_id('plc-add-page').count()==0)
            check('save disabled with no photos',await page.get_by_test_id('plc-save-record').is_disabled())
            check('camera uses rear environment capture',await page.get_by_test_id('plc-page-input-1').get_attribute('capture')=='environment')
            check('camera accepts JPG PNG WebP',await page.get_by_test_id('plc-page-input-1').get_attribute('accept')=='image/jpeg,image/png,image/webp')
            await page.get_by_test_id('plc-photo-records').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/('plc_empty_fixture_iter26.jpg' if fixture else 'plc_empty_public_iter26.jpg')),quality=40,full_page=False)
            await page.get_by_test_id('plc-page-input-1').set_input_files('/app/tests/fixtures/product-photos/TEST_real.png')
            await page.get_by_test_id('plc-preview-1').wait_for()
            await page.wait_for_timeout(300)
            check('preview decoded successfully',await page.get_by_test_id('plc-preview-1').evaluate('(e)=>e.complete&&e.naturalWidth>0'))
            check('single photo alone enables Save 1 page',await page.get_by_test_id('plc-save-record').is_enabled() and await page.get_by_test_id('plc-save-record').inner_text()=='Save 1 page')
            for i in range(2,6):
                ext=['jpg','webp','png','jpg'][i-2]
                await page.get_by_test_id(f'plc-page-input-{i}').set_input_files(f'/app/tests/fixtures/product-photos/TEST_real.{ext}')
                await page.get_by_test_id(f'plc-preview-{i}').wait_for()
                await page.wait_for_timeout(150)
                check(f'page{i} valid preview',await page.get_by_test_id(f'plc-preview-{i}').evaluate('(e)=>e.complete&&e.naturalWidth>0'))
                check(f'{i} photos enable Save without metadata',await page.get_by_test_id('plc-save-record').is_enabled() and await page.get_by_test_id('plc-save-record').inner_text()==f'Save {i} pages')
            check('maximum five hides add-page',await page.get_by_test_id('plc-add-page').count()==0)
            check('five pages save count',await page.get_by_test_id('plc-save-record').inner_text()=='Save 5 pages')
            for width,height in [(390,844),(320,667),(390,420),(320,360)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(200)
                key=f'{width}x{height}'
                metrics[key]=await page.get_by_test_id('plc-capture-form').locator('button,select,input:not([type=file]),.plc-camera,img').evaluate_all('(els)=>els.map(e=>({id:e.dataset.testid||e.className,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,x:e.getBoundingClientRect().x,fit:getComputedStyle(e).objectFit}))')
                check(key+' no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                check(key+' previews contained',all(m['x']>=0 and m['x']+m['w']<=width+1 and m['fit']=='contain' for m in metrics[key] if str(m['id']).startswith('plc-preview')))
                check(key+' controls minimum44px',all(m['h']>=44 for m in metrics[key] if not str(m['id']).startswith('plc-preview')))
                for i in range(1,6):
                    slot=page.get_by_test_id(f'plc-page-{i}')
                    await slot.scroll_into_view_if_needed()
                    check(key+f' page{i} caption and camera reachable',await slot.get_by_text(f'Page {i}',exact=True).is_visible() and await slot.locator('.plc-camera').is_visible() and await page.get_by_test_id(f'plc-page-input-{i}').get_attribute('capture')=='environment')
                await click('plc-remove-page-5')
                check(key+' remove updates count',await page.get_by_test_id('plc-save-record').inner_text()=='Save 4 pages')
                await page.get_by_test_id('plc-page-input-5').set_input_files('/app/tests/fixtures/product-photos/TEST_real.png')
                await page.get_by_test_id('plc-preview-5').wait_for()
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('plc-page-input-1').set_input_files({'name':'TEST_bad.jpg','mimeType':'image/jpeg','buffer':b'not an image'})
            await page.get_by_test_id('plc-record-error').wait_for()
            check('bad photo retains previous preview and count',await page.get_by_test_id('plc-preview-1').evaluate('(e)=>e.naturalWidth>0') and await page.get_by_test_id('plc-save-record').inner_text()=='Save 5 pages')
            if fixture:
                async with page.expect_response(lambda r:'/api/plc-records' in r.url and r.request.method=='POST') as response:
                    await click('plc-save-record')
                check('real uploadForm reaches unavailable storage503', (await response.value).status==503)
                check('503 clear message and photos retained','not ready' in await page.get_by_test_id('plc-record-error').inner_text() and await page.get_by_test_id('plc-preview-5').count()==1)
                rid=os.environ['PLC_RECORD_ID']
                await click('plc-share-'+rid)
                check('share only creates link not WhatsApp popup',len(page.context.pages)==1)
                check('WhatsApp uses wa.me with private viewer URL','https://wa.me/' in await page.get_by_test_id('plc-whatsapp-'+rid).get_attribute('href') and '%2Fapi%2Fplc-share%2F' in await page.get_by_test_id('plc-whatsapp-'+rid).get_attribute('href'))
                from urllib.parse import urlparse,parse_qs
                summary=parse_qs(urlparse(await page.get_by_test_id('plc-whatsapp-'+rid).get_attribute('href')).query)['text'][0]
                check('WhatsApp photo-only summary has no blank code machine',summary.startswith('SP HOMES PLC photos · 1 page · ') and 'Machine:' not in summary and ' ·  · ' not in summary)
                await click('plc-stop-share-'+rid)
                check('stop share removes WhatsApp controls',await page.get_by_test_id('plc-whatsapp-'+rid).count()==0)
            await page.get_by_test_id('plc-capture-form').evaluate('(e)=>e.scrollIntoView({block:"start"})')
            await page.screenshot(path=str(OUT/('plc_fixture_iter26.jpg' if fixture else 'plc_public_iter26.jpg')),quality=40,full_page=False)
            await nav('masters','manufacturing')
            tab=page.get_by_role('button',name='Process Standards',exact=True)
            await tab.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await tab.click(force=True)
            check('Standards photo CTA visible before Add Set',await page.get_by_test_id('master-plc-photo-button').is_visible() and await page.get_by_text('Manual setpoint sheet (optional)',exact=True).count()==0)
            await click('master-plc-photo-button')
            check('Standards CTA goes directly to photo-only five slots',await page.get_by_test_id('plc-capture-form').is_visible() and await page.get_by_test_id('plc-page-5').count()==1 and await page.get_by_test_id('plc-capture-form').locator('select,input:not([type=file]),textarea').count()==0)
            await nav('masters','manufacturing')
            tab=page.get_by_role('button',name='Process Standards',exact=True)
            await tab.scroll_into_view_if_needed()
            await tab.click(force=True)
            await page.get_by_role('button',name='Add / Set',exact=True).click(force=True)
            check('manual sheet remains optional',await page.get_by_text('Manual setpoint sheet (optional)',exact=True).is_visible())
            await page.get_by_text('Manual setpoint sheet (optional)',exact=True).click(force=True)
            check('existing manual setpoint editor opens',await page.get_by_role('heading',name='Machine setpoint sheet',exact=True).is_visible())
            await page.screenshot(path=str(OUT/('plc_manual_fixture_iter26.jpg' if fixture else 'plc_manual_public_iter26.jpg')),quality=40,full_page=False)
            await click('master-plc-photo-button')
            check('master CTA needs no selected mapping',await page.get_by_test_id('plc-photo-records').is_visible())
            await nav('production','production')
            await click('add-production-button')
            metrics['production_steps']=await page.get_by_test_id('entry-stepper').locator('li').all_text_contents()
            check('existing production entry retains three steps',[re.sub(r'\s+','',s) for s in metrics['production_steps']]==['1Product','2Machine','3Quantity'])
            await page.get_by_role('dialog').get_by_role('button',name='Close',exact=True).click(force=True)
            check('business state revision logs stock unchanged',before==await api('/api/state'))
            if not fixture:
                check('zero public business mutations',len(writes)==0)
            check('no browser runtime errors',not errors)
            error_text=await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e))
            await page.screenshot(path=str(OUT/('plc_fixture_failure_iter26.jpg' if fixture else 'plc_public_failure_iter26.jpg')),quality=40,full_page=False)
        finally:
            if not fixture and any(c['name']=='sp_admin' for c in await page.context.cookies()):
                check('logout own public session',(await api('/api/admin-auth',{'action':'logout'}))['status']==200)
            (OUT/('plc_fixture_iter26.json' if fixture else 'plc_public_iter26.json')).write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'mutations':len(writes),'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
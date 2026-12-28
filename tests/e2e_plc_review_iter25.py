# Process Standards photo-first and existing Process Records: public unsaved-only; isolated real Worker503.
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
        async def choose_product(code):
            await click('plc-weight-product')
            await page.wait_for_timeout(200)
            await page.get_by_test_id('searchable-select-input').fill(code)
            await page.get_by_test_id('searchable-select-results').get_by_role('option').filter(has_text=code).first.click(force=True)
            await page.get_by_test_id('searchable-select-dialog').wait_for(state='detached')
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
            check('optional product weights without machine mapping registration',await page.get_by_test_id('plc-weight-product').count()==1 and await page.get_by_test_id('plc-product').count()==0 and await page.get_by_test_id('plc-machine').count()==0 and await page.get_by_test_id('plc-mapping').count()==0)
            labels=['INJECTION PAGE','CLAMP PAGE','TEMP PAGE','EJECTOR PAGE','OPTIONAL PAGE']
            for i,label in enumerate(labels,1):
                check(f'exact named page{i}',await page.get_by_test_id(f'plc-page-title-{i}').inner_text()==f'Page {i} — {label}')
            check('no incremental Add page gate',await page.get_by_test_id('plc-add-page').count()==0)
            check('save disabled with no photos',await page.get_by_test_id('plc-save-record').is_disabled())
            check('camera uses rear environment capture',await page.get_by_test_id('plc-page-input-1').get_attribute('capture')=='environment')
            check('camera accepts JPG PNG WebP',await page.get_by_test_id('plc-page-input-1').get_attribute('accept')=='image/jpeg,image/png,image/webp')
            await page.get_by_test_id('plc-photo-records').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/('plc_empty_fixture_iter27.jpg' if fixture else 'plc_empty_public_iter27.jpg')),quality=40,full_page=False)
            await page.get_by_test_id('plc-page-input-1').set_input_files('/app/tests/fixtures/product-photos/TEST_real.png')
            await page.get_by_test_id('plc-preview-1').wait_for()
            await page.wait_for_timeout(300)
            check('preview decoded successfully',await page.get_by_test_id('plc-preview-1').evaluate('(e)=>e.complete&&e.naturalWidth>0'))
            check('single photo alone enables Save 1 page',await page.get_by_test_id('plc-save-record').is_enabled() and await page.get_by_test_id('plc-save-record').inner_text()=='Save 1 page')
            await page.get_by_test_id('plc-rejected-pcs').fill('3')
            check('missing master weight warning and save disabled',await page.get_by_test_id('plc-missing-standard').is_visible() and await page.get_by_test_id('plc-save-record').is_disabled())
            await choose_product('TEST_PLC' if fixture else 'C310')
            check('standard weight fetched read only72', '72 g/PCS' in await page.get_by_test_id('plc-standard-weight').inner_text() and await page.get_by_test_id('plc-standard-weight').locator('input').count()==0)
            check('rejected3 times master72 is216g and0.216kg','216 g (0.216 kg)' in await page.get_by_test_id('plc-rejected-weight').inner_text())
            await page.get_by_test_id('plc-product-weight').fill('73.125')
            await page.get_by_test_id('plc-runner-weight').fill('1.234')
            await page.get_by_test_id('plc-lumps-weight').fill('0')
            check('all metrics inputs retain three decimals and zero',await page.get_by_test_id('plc-product-weight').input_value()=='73.125' and await page.get_by_test_id('plc-runner-weight').input_value()=='1.234' and await page.get_by_test_id('plc-lumps-weight').input_value()=='0')
            check('valid rejection metrics allow save',await page.get_by_test_id('plc-save-record').is_enabled())
            await page.get_by_test_id('plc-rejected-pcs').fill('1.5')
            check('fractional rejectedPCS blocks save',await page.get_by_test_id('plc-save-record').is_disabled())
            await page.get_by_test_id('plc-rejected-pcs').fill('3')
            for i in range(2,6):
                ext=['jpg','webp','png','jpg'][i-2]
                await page.get_by_test_id(f'plc-page-input-{i}').set_input_files(f'/app/tests/fixtures/product-photos/TEST_real.{ext}')
                await page.get_by_test_id(f'plc-preview-{i}').wait_for()
                await page.wait_for_timeout(150)
                check(f'page{i} valid preview',await page.get_by_test_id(f'plc-preview-{i}').evaluate('(e)=>e.complete&&e.naturalWidth>0'))
                check(f'{i} photos enable Save without registration',await page.get_by_test_id('plc-save-record').is_enabled() and await page.get_by_test_id('plc-save-record').inner_text()==f'Save {i} pages')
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
                    check(key+f' page{i} caption and camera reachable',await page.get_by_test_id(f'plc-page-title-{i}').inner_text()==f'Page {i} — {labels[i-1]}' and await slot.locator('.plc-camera').is_visible() and await page.get_by_test_id(f'plc-page-input-{i}').get_attribute('capture')=='environment')
                await click('plc-remove-page-5')
                check(key+' remove updates count',await page.get_by_test_id('plc-save-record').inner_text()=='Save 4 pages')
                await page.get_by_test_id('plc-page-input-5').set_input_files('/app/tests/fixtures/product-photos/TEST_real.png')
                await page.get_by_test_id('plc-preview-5').wait_for()
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('plc-page-input-1').set_input_files({'name':'TEST_bad.jpg','mimeType':'image/jpeg','buffer':b'not an image'})
            await page.get_by_test_id('plc-record-error').wait_for()
            check('bad photo retains previous preview and count',await page.get_by_test_id('plc-preview-1').evaluate('(e)=>e.naturalWidth>0') and await page.get_by_test_id('plc-save-record').inner_text()=='Save 5 pages')
            for i in [1,2,4,5]:
                await click(f'plc-remove-page-{i}')
            check('sparse page3 alone is valid and first four not mandatory',await page.get_by_test_id('plc-save-record').is_enabled() and await page.get_by_test_id('plc-save-record').inner_text()=='Save 1 page' and await page.get_by_test_id('plc-preview-3').count()==1)
            await page.get_by_test_id('plc-weight-fields').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/('plc_weights_fixture_iter27.jpg' if fixture else 'plc_weights_public_iter27.jpg')),quality=40,full_page=False)
            if fixture:
                async with page.expect_response(lambda r:'/api/plc-records' in r.url and r.request.method=='POST') as response:
                    await click('plc-save-record')
                check('real uploadForm reaches unavailable storage503', (await response.value).status==503)
                check('503 clear message and sparse photo metrics retained','not ready' in await page.get_by_test_id('plc-record-error').inner_text() and await page.get_by_test_id('plc-preview-3').count()==1 and await page.get_by_test_id('plc-rejected-pcs').input_value()=='3')
                rid=os.environ['PLC_RECORD_ID']
                sparse=os.environ['PLC_SPARSE_RECORD_ID']
                await click('plc-view-'+sparse)
                check('saved sparse gallery retains Page3 TEMP label',await page.get_by_test_id('plc-record-'+sparse).locator('figcaption').inner_text()=='Page 3 — TEMP PAGE')
                check('saved gallery displays captured metrics','216 g' in await page.get_by_test_id('plc-record-'+sparse).get_by_test_id('plc-weight-summary').inner_text())
                metrics['saved_sparse_summary']=await page.get_by_test_id('plc-record-'+sparse).get_by_test_id('plc-weight-summary').inner_text()
                allrid=os.environ['PLC_ALL_RECORD_ID']
                await click('plc-view-'+allrid)
                for i,label in enumerate(labels,1):
                    check(f'saved gallery exact page{i} name',await page.get_by_test_id('plc-record-'+allrid).locator('figcaption').nth(i-1).inner_text()==f'Page {i} — {label}')
                await click('plc-share-'+rid)
                check('share only creates link not WhatsApp popup',len(page.context.pages)==1)
                check('WhatsApp uses wa.me with private viewer URL','https://wa.me/' in await page.get_by_test_id('plc-whatsapp-'+rid).get_attribute('href') and '%2Fapi%2Fplc-share%2F' in await page.get_by_test_id('plc-whatsapp-'+rid).get_attribute('href'))
                from urllib.parse import urlparse,parse_qs
                summary=parse_qs(urlparse(await page.get_by_test_id('plc-whatsapp-'+rid).get_attribute('href')).query)['text'][0]
                check('WhatsApp photo-only summary has no blank code machine',summary.startswith('SP HOMES PLC photos · 1 page · ') and 'Machine:' not in summary and ' ·  · ' not in summary)
                await click('plc-stop-share-'+rid)
                check('stop share removes WhatsApp controls',await page.get_by_test_id('plc-whatsapp-'+rid).count()==0)
            await page.get_by_test_id('plc-capture-form').evaluate('(e)=>e.scrollIntoView({block:"start"})')
            await page.screenshot(path=str(OUT/('plc_fixture_iter27.jpg' if fixture else 'plc_public_iter27.jpg')),quality=40,full_page=False)
            await nav('masters','manufacturing')
            tab=page.get_by_role('button',name='Process Standards',exact=True)
            await tab.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await tab.click(force=True)
            await page.get_by_test_id('plc-loading-records').wait_for(state='detached')
            form=page.get_by_test_id('plc-standard-capture-form')
            check('Standards directly opens five named camera slots',await form.is_visible() and await page.get_by_test_id('plc-page-5').count()==1)
            check('obsolete CTA Add Set and manual editor absent',await page.get_by_test_id('master-plc-photo-button').count()==0 and await page.get_by_role('button',name='Add / Set',exact=True).count()==0 and await page.get_by_text('Manual setpoint sheet (optional)',exact=True).count()==0)
            check('only three measurement inputs below photos',await page.get_by_test_id('plc-standard-fields').locator('input').count()==3 and await form.locator('input:not([type=file])').count()==3 and await page.get_by_test_id('plc-rejected-pcs').count()==0 and await page.get_by_test_id('plc-lumps-weight').count()==0)
            check('product above cameras measurements below',await form.evaluate('e=>{const p=e.querySelector("[data-testid=plc-standard-product]"),f=e.querySelector(".plc-page-grid"),m=e.querySelector("[data-testid=plc-standard-fields]");return !!(p.compareDocumentPosition(f)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(f.compareDocumentPosition(m)&Node.DOCUMENT_POSITION_FOLLOWING)}'))
            for i,label in enumerate(labels,1):
                check(f'standard exact named page{i}',await page.get_by_test_id(f'plc-page-title-{i}').inner_text()==f'Page {i} — {label}')
            check('standard initially requires product photos measurements',await page.get_by_test_id('plc-standard-save').is_disabled())
            history=page.get_by_test_id('previous-numeric-standards')
            check('previous numeric standards collapsed read only',await history.get_attribute('open') is None and await history.locator('input,select,button').count()==0)
            await history.locator('summary').evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(250)
            await history.locator('summary').click(force=True)
            await page.wait_for_timeout(200)
            metrics['history']=await history.evaluate('e=>({open:e.open,text:e.textContent,summary:e.querySelector("summary").getBoundingClientRect().toJSON(),table:e.querySelector("table").getBoundingClientRect().toJSON(),hit:(()=>{const r=e.querySelector("summary").getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,500)})()})')
            print('History diagnostics:',json.dumps(metrics['history']))
            await page.screenshot(path=str(OUT/('plc_history_fixture_iter28.jpg' if fixture else 'plc_history_public_iter28.jpg')),quality=40,full_page=False)
            saved_rows=await history.locator('tbody tr').count()
            history_content=await history.locator('table').is_visible() if saved_rows else await history.get_by_text('No previous numeric standards.',exact=True).is_visible()
            check('previous numeric history expands',await history.get_attribute('open') is not None and history_content)
            check('previous numeric history summary minimum44px',metrics['history']['summary']['height']>=44)
            if fixture:
                check('legacy numeric standard retained', '30' in await history.inner_text() and '72' in await history.inner_text())
            await history.locator('summary').evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(250)
            await history.locator('summary').click(force=True)
            await page.get_by_test_id('plc-standard-product-weight').fill('73.125')
            await page.get_by_test_id('plc-standard-runner-weight').fill('0')
            await page.get_by_test_id('plc-standard-cycle-time').fill('30.001')
            await page.get_by_test_id('plc-page-input-3').set_input_files('/app/tests/fixtures/product-photos/TEST_real.png')
            await page.get_by_test_id('plc-preview-3').wait_for()
            check('standard missing product blocks save despite photo and values',await page.get_by_test_id('plc-standard-save').is_disabled())
            code='TEST_PLC' if fixture else before['data']['state']['products'][0]['code']
            await click('plc-standard-product')
            await page.wait_for_timeout(200)
            await page.get_by_test_id('searchable-select-input').fill(code)
            await page.get_by_test_id('searchable-select-results').get_by_role('option').filter(has_text=code).first.click(force=True)
            await page.get_by_test_id('searchable-select-dialog').wait_for(state='detached')
            check('standard sparse page3 three decimals zero runner enable save',await page.get_by_test_id('plc-standard-save').is_enabled() and await page.get_by_test_id('plc-standard-runner-weight').input_value()=='0')
            standard_values={'plc-standard-product-weight':'73.125','plc-standard-runner-weight':'0','plc-standard-cycle-time':'30.001'}
            for tid,valid in standard_values.items():
                for invalid in ['', '-1', '1.2345', '1000000.001']+(['0'] if tid!='plc-standard-runner-weight' else []):
                    await page.get_by_test_id(tid).fill(invalid)
                    check(tid+' rejects '+repr(invalid),await page.get_by_test_id('plc-standard-save').is_disabled())
                await page.get_by_test_id(tid).fill(valid)
            await click('plc-remove-page-3')
            check('standard valid values still require photo',await page.get_by_test_id('plc-standard-save').is_disabled())
            for i in range(1,6):
                await page.get_by_test_id(f'plc-page-input-{i}').set_input_files('/app/tests/fixtures/product-photos/TEST_real.png')
                await page.get_by_test_id(f'plc-preview-{i}').wait_for()
                await page.wait_for_timeout(150)
                check(f'standard accepts {i} photos without registration',await page.get_by_test_id('plc-standard-save').is_enabled())
            for width,height in [(390,844),(320,360)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(200)
                key=f'standard {width}x{height}'
                check(key+' no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                boxes=await form.locator('button,select,input:not([type=file]),.plc-camera').evaluate_all('(els)=>els.map(e=>({id:e.dataset.testid||e.className,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))')
                metrics[key]=boxes
                check(key+' controls minimum44px',all(b['h']>=44 and b['w']>=44 for b in boxes))
                for i in range(1,6):
                    await page.get_by_test_id(f'plc-page-{i}').scroll_into_view_if_needed()
                    check(key+f' named camera{i} reachable',await page.get_by_test_id(f'plc-page-{i}').locator('.plc-camera').is_visible())
            await page.set_viewport_size({'width':390,'height':844})
            for i in [1,2,4,5]:
                await click(f'plc-remove-page-{i}')
            if fixture:
                async with page.expect_response(lambda r:'/api/plc-records' in r.url and r.request.method=='POST') as response:
                    await click('plc-standard-save')
                check('standard real storage adapter returns503 not mocked upload',(await response.value).status==503)
                check('standard storage failure retains photo and three values','not ready' in await page.get_by_test_id('plc-record-error').inner_text() and await page.get_by_test_id('plc-preview-3').count()==1 and all([await page.get_by_test_id(tid).input_value()==v for tid,v in standard_values.items()]))
                sid=os.environ['PLC_STANDARD_ID']
                card=page.get_by_test_id('plc-record-'+sid)
                check('saved standard fixture summary exactly three measures',await card.get_by_test_id('plc-standard-summary').locator('dt').count()==3 and '0 g/cycle' in await card.inner_text() and '30.001 seconds' in await card.inner_text() and await card.get_by_test_id('plc-weight-summary').count()==0)
                await click('plc-view-'+sid)
                check('standard saved sparse Page3 label',await card.locator('figcaption').inner_text()=='Page 3 — TEMP PAGE')
                await click('plc-share-'+sid)
                from urllib.parse import urlparse,parse_qs
                summary=parse_qs(urlparse(await page.get_by_test_id('plc-whatsapp-'+sid).get_attribute('href')).query)['text'][0]
                check('standard WhatsApp summary includes correct three units and private URL','73.125 g/PCS' in summary and '0 g/cycle' in summary and '30.001 seconds' in summary and '/api/plc-share/' in summary and 'Rejected' not in summary)
                await click('plc-stop-share-'+sid)
                check('standard revoke removes WhatsApp control',await page.get_by_test_id('plc-whatsapp-'+sid).count()==0)
            await page.get_by_test_id('plc-standard-fields').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/('plc_standard_fixture_iter28.jpg' if fixture else 'plc_standard_public_iter28.jpg')),quality=40,full_page=False)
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
            await page.screenshot(path=str(OUT/('plc_fixture_failure_iter27.jpg' if fixture else 'plc_public_failure_iter27.jpg')),quality=40,full_page=False)
        finally:
            if not fixture and any(c['name']=='sp_admin' for c in await page.context.cookies()):
                check('logout own public session',(await api('/api/admin-auth',{'action':'logout'}))['status']==200)
            (OUT/('plc_fixture_iter28.json' if fixture else 'plc_public_iter28.json')).write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'mutations':len(writes),'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
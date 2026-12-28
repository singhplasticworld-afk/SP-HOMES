# Packing editor regression: public unsaved-only and real isolated Worker/D1 browser saves.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    fixture = bool(os.environ.get('PACKING_FIXTURE_URL'))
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
            await page.get_by_test_id(tid).scroll_into_view_if_needed()
            await page.wait_for_timeout(350)
            await page.get_by_test_id(tid).click(force=True)
            await page.wait_for_timeout(350)
        async def choose(tid, value):
            label=await page.get_by_test_id(tid).evaluate('(e,value)=>[...e.options].find(o=>o.value===value).label',value)
            await click(tid)
            await page.wait_for_timeout(200)
            await page.get_by_test_id('searchable-select-input').fill(label)
            await page.get_by_test_id('searchable-select-option-0').click(force=True)
            await page.wait_for_timeout(350)
        async def tab(name):
            target=page.get_by_role('button',name=name,exact=True)
            await target.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(600)
            await target.click(force=True)
            await page.wait_for_timeout(600)
        async def open_materials():
            await click('dept-tab-masters')
            await click('sub-tab-materials')
            await tab('Item-wise Packing')
        async def save(tid):
            async with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST') as response:
                await click(tid)
            check(tid+' actual API success '+str(len(checks)), (await response.value).status==200)
            await page.wait_for_timeout(900)
        try:
            base=os.environ.get('PACKING_FIXTURE_URL') or os.environ['preview_endpoint']
            if fixture:
                await page.context.add_cookies([{'name':'sp_admin','value':os.environ['PACKING_ADMIN_COOKIE'].split('=',1)[1],'url':base}])
                await page.goto(base,wait_until='domcontentloaded')
            else:
                await page.goto(base.rstrip('/')+'/admin',wait_until='domcontentloaded')
                await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                await page.wait_for_timeout(3500)
                credentials=Path('/app/memory/test_credentials.md').read_text()
                await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
                await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
                async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                    await click('admin-login-submit')
                check('public admin login', (await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await api('/api/state')
            check('authenticated real state',before['status']==200)
            page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and '/api/state' in r.url else None)
            code='TEST_A' if fixture else 'C310'
            await open_materials()
            check('zero initial materials',len(before['data']['state'].get('materials',[]))==0)
            for width in [390,320]:
                await page.set_viewport_size({'width':width,'height':844 if width==390 else 667})
                await click('packing-standard-edit-'+code)
                await page.wait_for_timeout(900)
                check(str(width)+' editor heading',await page.get_by_test_id('packing-item-editor-heading').inner_text()==f'Editing {code} packing standard')
                check(str(width)+' editor focused',await page.get_by_test_id('packing-item-editor').evaluate('(e)=>document.activeElement===e'))
                bounds=await page.get_by_test_id('packing-item-editor-heading').bounding_box()
                sticky=await page.evaluate('''()=>Math.max(...[...document.querySelectorAll('header,.deptBar')].filter(e=>{const r=e.getBoundingClientRect();return r.height&&r.top>=0&&r.top<innerHeight}).map(e=>e.getBoundingClientRect().bottom))''')
                metrics[str(width)]={'heading':bounds,'stickyBottom':sticky}
                check(str(width)+' heading below sticky header',bounds['y']>=sticky and bounds['y']+bounds['height']<= (844 if width==390 else 667))
                check(str(width)+' no page overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                check(str(width)+' Add Material enabled',await page.get_by_test_id('packing-item-add-material').is_enabled())
                check(str(width)+' empty standard save disabled',await page.get_by_test_id('packing-item-save-standard').is_disabled())
            await click('packing-standard-edit-'+code)
            await page.wait_for_timeout(800)
            check('same item repeated edit opens',await page.get_by_test_id('packing-item-product').input_value()==code)
            await click('packing-item-add-material')
            check('first material creation opens',await page.get_by_test_id('packing-material-master-form').is_visible())
            check('return explanation names item',f'After saving, return to {code}' in await page.get_by_test_id('packing-material-master-form').inner_text())
            if fixture:
                metrics['material_form_touch_targets']=await page.get_by_test_id('packing-material-master-form').locator('input,select,button').evaluate_all('(els)=>els.map(e=>({testID:e.dataset.testid||null,label:e.labels?.[0]?.childNodes[0]?.textContent||e.textContent,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))')
            await click('material-master-cancel-button')
            check('cancel returns selected item',await page.get_by_test_id('packing-item-product').input_value()==code)
            if fixture:
                await click('packing-item-add-material')
                await page.get_by_test_id('material-master-code').fill('TEST_SHEET')
                await page.get_by_test_id('material-master-name').fill('TEST Sheet')
                await choose('material-master-type','Corrugated Sheet')
                await page.get_by_test_id('material-master-size').fill('20 x 30 inch')
                await save('material-master-save-button')
                check('material save returns same item',await page.get_by_test_id('packing-item-product').input_value()==code)
                await click('packing-item-add-material')
                check('incompatible stage guidance',await page.get_by_test_id('packing-add-compatible-0').is_visible())
                await choose('packing-line-stage-0','master')
                await choose('packing-line-material-0','TEST_SHEET')
                await page.get_by_test_id('packing-line-qty-0').fill('2')
                metrics['line_touch_targets']=await page.get_by_test_id('packing-material-line-0').locator('input,select,button').evaluate_all('(els)=>els.map(e=>({testID:e.dataset.testid,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))')
                await click('packing-item-add-material')
                await click('packing-add-compatible-1')
                await page.get_by_test_id('material-master-code').fill('TEST_LINER')
                await page.get_by_test_id('material-master-name').fill('TEST Liner')
                await page.get_by_test_id('material-master-size').fill('10 x 15 inch')
                await save('material-master-save-button')
                check('material creation preserves unsaved first line',await page.get_by_test_id('packing-line-material-0').input_value()=='TEST_SHEET' and await page.get_by_test_id('packing-line-qty-0').input_value()=='2')
                await choose('packing-line-material-1','TEST_LINER')
                await page.get_by_test_id('packing-line-qty-1').fill('3')
                await save('packing-item-save-standard')
                saved=await api('/api/state')
                expected=[{'stage':'master','materialCode':'TEST_SHEET','qty':2},{'stage':'inner','materialCode':'TEST_LINER','qty':3}]
                check('real GET persists exact standard',saved['data']['state']['products'][0]['materialLines']==expected)
                check('revision advances exactly three',saved['data']['revision']==before['data']['revision']+3)
                await page.reload(wait_until='domcontentloaded')
                await page.get_by_test_id('quick-entry-panel').wait_for()
                await open_materials()
                await click('packing-standard-edit-TEST_A')
                check('reload reopen retains both lines',await page.get_by_test_id('packing-line-qty-0').input_value()=='2' and await page.get_by_test_id('packing-line-qty-1').input_value()=='3')
                await page.get_by_test_id('packing-line-qty-0').fill('4')
                await save('packing-item-save-standard')
                await choose('packing-item-product','TEST_B')
                check('different item selector resets saved lines',await page.locator('[data-testid^="packing-material-line-"]').count()==0)
                await click('packing-standard-edit-TEST_A')
                check('table search selection restores saved lines',await page.get_by_test_id('packing-line-qty-0').input_value()=='4')
                await page.get_by_test_id('packing-line-qty-0').fill('7')
                await page.get_by_placeholder('Search item code or name',exact=True).fill('TEST_B')
                check('configured item search filters other item',await page.get_by_test_id('packing-standard-edit-TEST_A').count()==0 and await page.get_by_test_id('packing-standard-edit-TEST_B').count()==1)
                await click('packing-standard-edit-TEST_B')
                check('table different item discards unsaved lines',await page.locator('[data-testid^="packing-material-line-"]').count()==0)
                await page.get_by_placeholder('Search item code or name',exact=True).fill('')
                await click('packing-standard-edit-TEST_A')
                check('return loads saved not unsaved quantity',await page.get_by_test_id('packing-line-qty-0').input_value()=='4')
                await tab('Material Master')
                await click('material-master-edit-TEST_SHEET')
                check('existing material edit read-only code',await page.get_by_test_id('material-master-code').get_attribute('readonly') is not None)
                await page.get_by_test_id('material-master-name').fill('TEST Sheet edited')
                await page.get_by_test_id('material-master-size').fill('25 x 35 inch')
                await save('material-master-save-button')
                after=await api('/api/state')
                check('material edit persisted',after['data']['state']['materials'][0]['size']=='25 x 35 inch')
                check('other product unchanged',after['data']['state']['products'][1]==before['data']['state']['products'][1])
                for field in ['orders','stock','loose','logs','dispatch','productionPlans','dispatchPlans']:
                    check(field+' unchanged by packing edits',after['data']['state'].get(field)==before['data']['state'].get(field))
                await tab('Item-wise Packing')
                await click('packing-standard-edit-TEST_A')
                await click('packing-line-remove-1')
                await click('packing-line-remove-0')
                check('existing standard can clear',await page.get_by_test_id('packing-item-save-standard').is_enabled())
                await save('packing-item-save-standard')
                after=await api('/api/state')
                check('cleared standard persisted',after['data']['state']['products'][0]['materialLines']==[])
                check('cleared standard now save disabled',await page.get_by_test_id('packing-item-save-standard').is_disabled())
            else:
                other=next(p['code'] for p in before['data']['state']['products'] if p['code']!=code)
                await choose('packing-item-product',other)
                check('different public selection shows correct heading',await page.get_by_test_id('packing-item-editor-heading').inner_text()==f'Editing {other} packing standard')
                check('public business state revision unchanged',before==await api('/api/state'))
                check('zero public business writes',len(writes)==0)
            check('no browser runtime errors',not errors)
            error_text=await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            await page.screenshot(path=str(OUT/('packing_fixture_iter24.jpg' if fixture else 'packing_public_iter24.jpg')),quality=40,full_page=False)
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e))
            await page.screenshot(path=str(OUT/('packing_fixture_failure_iter24.jpg' if fixture else 'packing_public_failure_iter24.jpg')),quality=40,full_page=False)
        finally:
            if not fixture and any(c['name']=='sp_admin' for c in await page.context.cookies()):
                check('logout own session',(await api('/api/admin-auth',{'action':'logout'}))['status']==200)
            (OUT/('packing_fixture_iter24.json' if fixture else 'packing_public_iter24.json')).write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':len(writes),'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
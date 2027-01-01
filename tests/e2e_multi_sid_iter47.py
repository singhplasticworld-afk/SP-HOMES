"""Actual SID picker, save/error/persistence, XLSX import and reports; disposable fixture only."""
import asyncio
import io
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from openpyxl import Workbook,load_workbook
from playwright.async_api import async_playwright

ROOT=Path('/app')
BASE=os.environ['DISCOUNT_FIXTURE_URL'].rstrip('/')
assert urlparse(BASE).hostname in ['127.0.0.1','localhost']

async def main():
    checks=[];errors=[];dialogs=[];actions=[]
    def check(ok,name,details=''):
        checks.append({'name':name,'passed':bool(ok),'details':details})
        print(('PASS ' if ok else 'FAIL ')+name+(' '+details if not ok else ''))
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
        name,value=os.environ['DISCOUNT_FIXTURE_COOKIE'].split('=',1)
        await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        async def dialog(d):
            dialogs.append(d.message);await d.accept()
        page.on('dialog',dialog)
        page.on('request',lambda r:actions.append(r.post_data_json.get('action')) if r.method=='POST' and r.url.endswith('/api/discount-management') else None)
        async def get():return await (await context.request.get(BASE+'/api/discount-management')).json()
        async def click(id):
            el=page.get_by_test_id(id);await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})');await el.click(force=True)
        async def category(text):
            el=page.locator('[data-testid^="sid-category-"]').filter(has_text=text)
            await el.scroll_into_view_if_needed();await el.click(force=True)
        async def section(index):
            if await page.get_by_test_id('discount-mobile-section').is_visible():await page.get_by_test_id('discount-mobile-section').select_option(index=index)
            else:await click('discount-tab-'+str(index))
        async def load():
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle');await page.get_by_test_id('discount-management').wait_for()
        async def save():
            async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as waiting:await click('rule-save')
            response=await waiting.value;return response,await response.json()
        try:
            await load();baseline=await get()
            for width,height in [(1280,900),(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height});await section(2);await click('discount-add-rule')
                check(await page.get_by_test_id('rule-save').is_disabled(),f'{width}: zero selection save disabled')
                await click('rule-product-category');await page.wait_for_timeout(200)
                await page.get_by_test_id('searchable-select-input').fill('TEST_ALPHA');await click('searchable-select-option-0')
                check(await page.get_by_test_id('rule-product-category').input_value()=='' and await page.locator('[data-testid^="sid-category-"]').filter(has_text='TEST_ALPHA').get_attribute('aria-pressed')=='true',f'{width}: searchable category quick-add keeps active chip after value reset')
                await category('TEST_BETA')
                check(await page.locator('[data-testid^="sid-item-"]').count()==4,f'{width}: categories OR includes four items')
                await page.get_by_test_id('rule-product-search').fill('alpha product')
                check(await page.locator('[data-testid^="sid-item-"]').count()==2,f'{width}: name search intersects categories')
                await click('sid-select-all-items')
                check('2 selected' in await page.get_by_test_id('sid-filter-count').inner_text(),f'{width}: select all matching selects only filtered items')
                await page.get_by_test_id('rule-product-search').fill('TEST_002');await click('sid-item-TEST_002')
                check('3 selected' in await page.get_by_test_id('sid-filter-count').inner_text(),f'{width}: code search and selection survives filter switch')
                await category('TEST_ALPHA');await page.get_by_test_id('rule-product-search').fill('');await click('sid-clear-matching')
                check('2 selected' in await page.get_by_test_id('sid-filter-count').inner_text() and await page.get_by_test_id('sid-remove-TEST_000').count()==1 and await page.get_by_test_id('sid-remove-TEST_001').count()==1,f'{width}: clear matching preserves other categories')
                await click('sid-remove-TEST_001');check('1 selected' in await page.get_by_test_id('sid-filter-count').inner_text(),f'{width}: remove selected chip')
                await category('TEST_BETA');await page.get_by_test_id('rule-product-search').fill('');await click('sid-select-all-items')
                count=len(baseline['products'])
                check(f'{count} selected' in await page.get_by_test_id('sid-filter-count').inner_text(),f'{width}: entire current Item Master selection possible')
                check(await page.get_by_test_id('rule-save').inner_text()==f'Save {count} item rules',f'{width}: save count accurate')
                await page.get_by_test_id('sid-multi-picker').scroll_into_view_if_needed()
                check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),f'{width}: no horizontal overflow')
                targets=await page.locator('[data-testid^="sid-category-"], [data-testid="sid-select-all-items"], [data-testid="sid-clear-matching"], [data-testid^="sid-remove-"]').evaluate_all('(els)=>els.filter(e=>e.getBoundingClientRect().height>0).filter(e=>e.getBoundingClientRect().height<44).map(e=>[e.dataset.testid,e.getBoundingClientRect().height])')
                check(not targets,f'{width}: category/action/chip touch targets >=44px',str(targets))
                await page.screenshot(path=str(ROOT/f'test_reports/multi_sid_{width}_iter47.jpeg'),quality=40,full_page=False)
                if width==1280:
                    check(await page.get_by_test_id('rule-save').is_disabled() and await page.get_by_test_id('sid-selection-limit').is_visible(),'over500 selection is blocked with a visible limit before confirmation')
                    check('up to 500 items' in await page.get_by_test_id('sid-selection-limit').inner_text() and not actions and not dialogs and await get()==baseline,'over500 selection does not submit, confirm or partially save any rules')
                await click('rule-cancel-bottom');check(await get()==baseline,f'{width}: cancel leaves exact settings audit revision unchanged')
            await page.set_viewport_size({'width':390,'height':844});await click('discount-add-rule')
            await page.get_by_test_id('rule-name').fill('TEST_BROWSER_SHARED');await page.get_by_test_id('rule-percent').fill('5');await page.get_by_test_id('rule-start').fill('2026-01-01');await category('TEST_ALPHA');await click('sid-select-all-items')
            await page.get_by_test_id('rule-status').select_option('active')
            response,data=await save()
            check(response.status==400 and 'TEST_001' in data.get('error',''), 'conflicting final item fails whole batch with code')
            await page.get_by_test_id('rule-form-error').wait_for()
            check(await page.get_by_test_id('rule-form-error').is_visible() and 'Overlapping' in await page.get_by_test_id('rule-form-error').inner_text(),'failure visible inside retained modal')
            check(await get()==baseline,'failed browser batch leaves rules audit revision unchanged')
            await page.get_by_test_id('rule-status').select_option('inactive')
            response,data=await save();await page.get_by_test_id('discount-notice').wait_for()
            check(response.status==200 and data.get('created')==2 and '2 item-specific SID rules' in await page.get_by_test_id('discount-notice').inner_text(),'shared inactive5% batch save confirms accurate count')
            check('Create 2 item-specific SID rules' in dialogs[-1],'batch confirmation accurately describes explicit items')
            await load();saved=await get();rules=[r for r in saved['settings']['rules'] if r['name']=='TEST_BROWSER_SHARED']
            check(len(rules)==2 and {r['code'] for r in rules}=={'TEST_000','TEST_001'} and all(r['percent']==5 and r['status']=='inactive' and r['start']=='2026-01-01' for r in rules) and len(saved['settings']['audit'])==2,'reload persists distinct SKU rules with shared terms and two audits')
            await section(2);await click('edit-rule-'+rules[0]['id'])
            check(await page.get_by_test_id('sid-multi-picker').count()==0 and await page.get_by_test_id('rule-product').input_value()==rules[0]['code'],'existing SID editor remains single-item')
            await page.get_by_test_id('rule-percent').fill('6');response,data=await save();check(response.status==200 and actions[-1]=='saveRule','existing SID edits through original saveRule')
            await click('discount-add-rule');await page.get_by_test_id('rule-name').fill('TEST_BROWSER_SINGLE');await page.get_by_test_id('rule-percent').fill('5')
            await click('rule-product');await page.wait_for_timeout(200);await page.get_by_test_id('searchable-select-input').fill('TEST_002');await click('searchable-select-option-0')
            check(await page.get_by_test_id('sid-remove-TEST_002').is_visible(),'searchable product quick-add inside modal selects explicit item')
            response,data=await save()
            check(response.status==200 and actions[-1]=='saveRule' and any(r['name']=='TEST_BROWSER_SINGLE' and r['code']=='TEST_002' for r in (await get())['settings']['rules']),'one selected SID uses original saveRule and persists')
            # Simulator previews active fixture-only rules while global engine remains OFF.
            latest=await get();active=[{**r,'id':None,'status':'active','name':'TEST_SIM_SELECTED','code':code} for r,code in zip(rules,['TEST_000','TEST_002'])]
            active[0]['percent']=5;active[1]['percent']=5
            resp=await context.request.post(BASE+'/api/discount-management',data={'action':'saveRuleBatch','revision':latest['revision'],'rules':active},headers={'Origin':BASE});check(resp.status==200,'isolated selected active SID rules created without activation')
            future=await context.request.post(BASE+'/__test_future');check(future.status==200,'future SKU added only after scheme creation in disposable fixture')
            await load();await section(6);await page.get_by_test_id('sim-distributor').select_option('TEST_A');await page.get_by_test_id('sim-date').fill('2026-06-01')
            for code,expected in [('TEST_000',5),('TEST_002',5),('TEST_003',0),('TEST_FUTURE',0)]:
                await page.get_by_test_id('sim-code-0').select_option(code);await page.get_by_test_id('sim-colour-0').select_option('Blue')
                async with page.expect_response(lambda r:'/api/discount-management/quote' in r.url) as waiting:await click('sim-calculate')
                quote=await (await waiting.value).json();await page.get_by_test_id('sim-result').wait_for()
                check(quote['lines'][0]['discountV2']['sid']==expected,f'simulator {code} receives only explicit SID {expected}%')
            await section(9);await page.get_by_test_id('excel-type').select_option('SID')
            book=Workbook();book.active.title='SID';book.active.append(['type','name','percent','code','start','noExpiry','status']);book.active.append(['SID','TEST_XLSX_IMPORT',5,'TEST_003','2026-01-01',True,'inactive']);stream=io.BytesIO();book.save(stream)
            await page.get_by_test_id('xlsx-upload').set_input_files({'name':'TEST_sid.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':stream.getvalue()});await click('xlsx-preview');await page.get_by_test_id('xlsx-confirm').wait_for();await click('xlsx-confirm');await page.get_by_test_id('discount-notice').wait_for()
            check(any(r['name']=='TEST_XLSX_IMPORT' and r['code']=='TEST_003' for r in (await get())['settings']['rules']),'real prior XLSX upload validation confirmation persists one SKU rule')
            await section(7);await page.get_by_test_id('report-view').select_option(index=1)
            async with page.expect_download() as waiting:await click('detailed-reports-xlsx')
            download=await waiting.value;file=ROOT/'test_reports/TEST_sid_report_iter47.xlsx';await download.save_as(file);report=load_workbook(io.BytesIO(file.read_bytes()),data_only=True)
            check(len(list(report.active.values))>1,'discount report exports readable nonempty native XLSX')
            check(not errors,'no browser runtime exceptions',str(errors))
            error_text=await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            check(False,'execution',str(e));await page.screenshot(path=str(ROOT/'test_reports/multi_sid_failure_iter47.jpeg'),quality=40,full_page=False)
        finally:await browser.close()
    (ROOT/'test_reports/multi_sid_browser_iter47.json').write_text(json.dumps({'checks':checks,'runtime_errors':errors,'confirmation_messages':dialogs,'actions':actions},indent=2))
    assert all(c['passed'] for c in checks)

if __name__=='__main__':asyncio.run(main())
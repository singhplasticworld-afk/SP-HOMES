"""Actual Admin grouped scheme UI and workbook flows using real disposable Worker/D1 only."""
import asyncio
import io
import json
import os
import re
from pathlib import Path
from urllib.parse import urlparse
from openpyxl import Workbook,load_workbook
from playwright.async_api import async_playwright
ROOT=Path('/app')
BASE=os.environ['DISCOUNT_FIXTURE_URL'].rstrip('/')
assert urlparse(BASE).hostname in ['127.0.0.1','localhost']

async def main():
    checks=[];errors=[];dialogs=[]
    def check(ok,name,details=''):
        checks.append({'name':name,'passed':bool(ok),'details':details})
        print(('PASS ' if ok else 'FAIL ')+name+(' '+details if not ok else ''))
    async with async_playwright() as p:
        engine=os.environ.get('GROUPED_BROWSER_ENGINE','chromium')
        device=os.environ.get('GROUPED_DEVICE','')
        browser=await getattr(p,engine).launch(headless=True)
        device_options=p.devices['iPhone 13'] if device=='iphone' else p.devices['Pixel 7'] if device=='android' else {}
        context=await browser.new_context(**{**device_options,'viewport':{'width':390,'height':844},'accept_downloads':True})
        suffix='_'+device if device else ''
        name,value=os.environ['DISCOUNT_FIXTURE_COOKIE'].split('=',1)
        await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        async def dialog(d):dialogs.append(d.message);await d.accept()
        page.on('dialog',dialog)
        async def get():return await (await context.request.get(BASE+'/api/discount-management')).json()
        async def click(id):
            e=page.get_by_test_id(id);await e.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})');await e.click(force=True)
        async def section(i):
            if await page.get_by_test_id('discount-mobile-section').is_visible():await page.get_by_test_id('discount-mobile-section').select_option(index=i)
            else:await click('discount-tab-'+str(i))
        async def select(id,value):
            # Native controlled select is supported by the actual shared select layer.
            await page.get_by_test_id(id).select_option(value=value,force=True)
        async def category(label):
            await click('scheme-category-open')
            await page.get_by_test_id('scheme-category-search').fill(label)
            await page.get_by_test_id('scheme-category-choice-0').click(force=True)
            await click('scheme-apply-categories')
        async def request_button(id):
            async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as pending:await click(id)
            response=await pending.value
            return response.status,await response.json()
        async def fill_terms(name):
            await page.get_by_test_id('scheme-name').fill(name)
            await page.get_by_test_id('scheme-percent').fill('5')
            await page.get_by_test_id('scheme-start').fill('2026-01-01')
        try:
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle');await page.get_by_test_id('discount-management').wait_for()
            baseline=await get()
            for width,height in [(1280,900),(800,1024),(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height});await section(3);await click('new-grouped-scheme')
                default_start=await page.get_by_test_id('scheme-start').input_value()
                check(bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}',default_start)),f'{width} India date defaults to ISO for date inputs on this browser',default_start)
                await fill_terms('TEST layout '+str(width))
                check(await page.get_by_test_id('scheme-save').is_disabled(),f'{width} save gated before preview')
                await category('TEST_ALPHA');await click('scheme-select-all-filtered')
                check('23 selected' in await page.get_by_test_id('scheme-selected-count').inner_text(),f'{width} select all filtered across pagination20')
                await click('scheme-next-page')
                check(await page.get_by_test_id('scheme-product-TEST_022').is_checked(),f'{width} page2 selection retained')
                await page.get_by_test_id('scheme-product-TEST_022').uncheck(force=True)
                check('22 selected' in await page.get_by_test_id('scheme-selected-count').inner_text(),f'{width} individual exclusion after Select All retained')
                await page.get_by_test_id('scheme-product-TEST_022').check(force=True)
                await click('scheme-remove-category-TEST_ALPHA')
                check('23 selected' in await page.get_by_test_id('scheme-selected-count').inner_text(),f'{width} category removal KEEPS selected products')
                await page.get_by_test_id('scheme-item-search').fill('TEST_044');await click('scheme-product-TEST_044')
                await select('scheme-colour','Dark Blue');await page.get_by_test_id('scheme-colour-warning').wait_for()
                check('1 are unavailable' in await page.get_by_test_id('scheme-colour-warning').inner_text(),f'{width} product-first eligibility warning accurate')
                await click('scheme-show-ineligible')
                await page.get_by_test_id('scheme-product-TEST_044').wait_for()
                check(await page.get_by_test_id('scheme-product-TEST_044').is_enabled() and await page.get_by_test_id('scheme-product-TEST_044').is_checked(),f'{width} selected incompatible remains removable')
                await click('scheme-remove-ineligible')
                check('23 selected' in await page.get_by_test_id('scheme-selected-count').inner_text() and await page.get_by_test_id('scheme-colour-warning').count()==0,f'{width} remove ineligible keeps eligible23')
                await click('scheme-view-ineligible');await page.get_by_test_id('scheme-item-search').fill('TEST_044')
                await page.get_by_test_id('scheme-eligible-only').uncheck(force=True)
                check(await page.get_by_test_id('scheme-product-TEST_044').is_disabled(),f'{width} unselected incompatible disabled')
                check(await page.get_by_test_id('scheme-colour').get_attribute('multiple') is None,f'{width} exactly one colour control')
                await page.get_by_test_id('scheme-item-picker').scroll_into_view_if_needed()
                page_overflow=await page.evaluate('document.documentElement.scrollWidth>innerWidth')
                modal_overflow=await page.get_by_test_id('scheme-editor').evaluate('(e)=>[e.scrollWidth,e.clientWidth]')
                check(not page_overflow and modal_overflow[0]<=modal_overflow[1],f'{width} no horizontal page/modal overflow',str(modal_overflow))
                small=await page.get_by_test_id('scheme-editor').locator('button,select,input:not([type="checkbox"]),textarea').evaluate_all('(es)=>es.filter(e=>e.getBoundingClientRect().height>0&&e.getBoundingClientRect().height<44).map(e=>[e.dataset.testid,e.getBoundingClientRect().height])')
                check(not small,f'{width} action/input targets44px',str(small))
                await page.screenshot(path=str(ROOT/f'test_reports/grouped_{width}_iter48{suffix}.jpeg'),quality=40,full_page=False)
                before=await get();status,preview=await request_button('scheme-preview-button')
                check(status==200 and preview.get('selected')==23 and await get()==before,f'{width} preview real API no persistence')
                check(await page.get_by_test_id('scheme-save').is_enabled(),f'{width} save enabled only after valid preview')
                await page.get_by_test_id('scheme-percent').fill('6')
                check(await page.get_by_test_id('scheme-save').is_disabled() and await page.get_by_test_id('scheme-preview').count()==0,f'{width} edits invalidate preview')
                await click('scheme-cancel');check(await get()==baseline,f'{width} cancel leaves state revision unchanged')
            # One visible parent save, reload, full view, category-preserving edit and duplicate.
            await page.set_viewport_size({'width':390,'height':844});await section(2);await click('new-grouped-scheme');await fill_terms('TEST_BROWSER_GROUP')
            await category('TEST_ALPHA');await page.get_by_test_id('scheme-item-search').fill('TEST_000');await click('scheme-product-TEST_000')
            await page.get_by_test_id('scheme-item-search').fill('TEST_001');await click('scheme-product-TEST_001')
            await request_button('scheme-preview-button');status,saved=await request_button('scheme-save')
            check(status==200 and saved['scheme']['productCodes']==['TEST_000','TEST_001'],'save actual parent+two children')
            gid=saved['scheme']['id'];await page.get_by_test_id('discount-notice').wait_for()
            check(await page.locator('[data-testid^="scheme-row-"]').count()==1 and await page.locator('[data-testid^="rule-"]').count()==1,'one visible group and unchanged separate existing SID')
            await page.reload(wait_until='networkidle');await section(2);await click('scheme-view-'+gid)
            check(await page.get_by_test_id('scheme-view-products').locator('b').all_text_contents()==['TEST_000','TEST_001'],'full product view after reload')
            await click('scheme-view-done');await click('scheme-edit-'+gid);await click('scheme-remove-category-TEST_ALPHA')
            check('2 selected' in await page.get_by_test_id('scheme-selected-count').inner_text(),'edit category removal retains both items')
            await click('scheme-remove-product-TEST_001');await page.get_by_test_id('scheme-item-search').fill('TEST_002');await click('scheme-product-TEST_002')
            await request_button('scheme-preview-button');status,edited=await request_button('scheme-save')
            check(status==200 and edited['scheme']['version']==2 and edited['scheme']['productCodes']==['TEST_000','TEST_002'],'edit add/remove one parent and version')
            await click('scheme-duplicate-'+gid);await request_button('scheme-preview-button');status,copy=await request_button('scheme-save')
            current=await get();check(status==200 and len(current['settings']['groups'])==2 and next(g for g in current['settings']['groups'] if g['id']==gid)==edited['scheme'],'inactive duplicate leaves original unchanged')
            await click('scheme-toggle-'+gid);await page.wait_for_timeout(250)
            current=await get();check(next(g for g in current['settings']['groups'] if g['id']==gid)['status']=='active','parent status toggles with confirmation')
            copyid=copy['scheme']['id']
            status,rejected=await request_button('scheme-toggle-'+copyid)
            check(status==400 and 'overlap' in rejected.get('error',''),'conflicting duplicate activation rejects real API')
            visible_error=await page.get_by_test_id('discount-error').count()
            check(visible_error>0 and await page.get_by_test_id('discount-error').is_visible(),'failed list activation displays visible error',json.dumps(rejected))
            await page.screenshot(path=str(ROOT/f'test_reports/grouped_silent_status_iter48{suffix}.jpeg'),quality=40,full_page=False)
            await section(0)
            count=await page.get_by_test_id('metric-active-sid-schemes').inner_text()
            formatted_today=await page.evaluate("new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())")
            check(count.strip().endswith('2'),'dashboard counts one active group plus one legacy rule not linked children',f'{count}; browser en-CA today={formatted_today}')
            await section(2);await click('scheme-duplicate-'+gid);status,preview=await request_button('scheme-preview-button')
            check(status==200 and bool(preview.get('conflicts')) and await page.get_by_test_id('scheme-inactive-overlap-note').is_visible() and await page.get_by_test_id('scheme-save').is_enabled(),'active scheme duplicate can be saved as inactive draft with overlap warning',json.dumps(preview))
            await page.screenshot(path=str(ROOT/f'test_reports/grouped_duplicate_active_iter48{suffix}.jpeg'),quality=40,full_page=False)
            await click('scheme-cancel')
            # Category search and clear/apply, selected-only view, colour-first path.
            await section(3);await click('new-grouped-scheme');await fill_terms('TEST colour first');await select('scheme-colour','Dark Blue')
            await page.get_by_test_id('scheme-item-search').fill('TEST_044')
            check('No matching' in await page.get_by_test_id('scheme-product-list').inner_text(),'colour first eligible-only excludes wrong colour')
            await page.get_by_test_id('scheme-item-search').fill('Alpha Product 0');await click('scheme-select-all-filtered');await click('scheme-view-selected')
            check(await page.get_by_test_id('scheme-product-TEST_000').is_checked(),'name search selected-only retains correct item')
            await click('scheme-clear-selected');check('0 selected' in await page.get_by_test_id('scheme-selected-count').inner_text(),'clear all selected')
            await click('scheme-category-open');await click('scheme-all-categories');await click('scheme-clear-categories');await click('scheme-apply-categories')
            check('No category filter' in await page.get_by_test_id('scheme-selected-categories').inner_text(),'category select-all clear apply');await click('scheme-cancel')
            # Native XLSX export/edit/reimport; all workbook API calls real.
            await section(9)
            async with page.expect_download() as pending:await click('group-workbook-export')
            download=await pending.value;file=ROOT/'test_reports/TEST_grouped_export_iter48.xlsx';await download.save_as(file)
            book=load_workbook(io.BytesIO(file.read_bytes()));rows=list(book['Grouped Schemes'].values);check(len(rows)==3 and rows[0][6]=='categoryKeys' and isinstance(rows[1][5],(float,int)),'group workbook native numeric export one row per parent')
            # Deactivate first to avoid conflict with exported copy, then export fresh updates.
            await section(2);await click('scheme-toggle-'+gid);await page.wait_for_timeout(250);await section(9)
            async with page.expect_download() as pending:await click('group-workbook-export')
            d=await pending.value;await d.save_as(file);book=load_workbook(io.BytesIO(file.read_bytes()))
            sheet=book['Grouped Schemes'];sheet.cell(2,6,7);stream=io.BytesIO();book.save(stream)
            await page.get_by_test_id('group-workbook-upload').set_input_files({'name':'TEST_roundtrip.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':stream.getvalue()})
            before=await get();await request_button('group-workbook-preview')
            check(await get()==before and '0 rejected' in await page.get_by_test_id('group-workbook-preview-results').inner_text(),'XLSX roundtrip real preview no writes')
            status,imported=await request_button('group-workbook-confirm');check(status==200 and imported.get('updated')==2 and any(g['percent']==7 for g in (await get())['settings']['groups']),'XLSX atomic update persists')
            await page.get_by_test_id('group-workbook-upload').set_input_files({'name':'TEST_bad.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':b'not xlsx'})
            await page.get_by_test_id('group-workbook-error').wait_for();check(await page.get_by_test_id('group-workbook-confirm').count()==0,'invalid replacement workbook removes confirmation')
            # Blank percent must not silently become a zero-percent financial rule.
            blank=Workbook();blank.active.title='Grouped Schemes';blank.active.append(list(rows[0]));blank.active.append(['create','','','SID','TEST_BLANK_PERCENT','','["TEST_ALPHA"]','["TEST_004"]','',0,'>','2026-01-01','',True,'inactive','',''])
            stream=io.BytesIO();blank.save(stream)
            await page.get_by_test_id('group-workbook-upload').set_input_files({'name':'TEST_blank_percent.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':stream.getvalue()})
            await page.get_by_test_id('group-workbook-error').wait_for()
            check('numeric discount percentage' in await page.get_by_test_id('group-workbook-error').inner_text() and await page.get_by_test_id('group-workbook-confirm').count()==0,'blank workbook percentage rejected locally before confirmation')
            await page.screenshot(path=str(ROOT/f'test_reports/grouped_blank_percent_iter48{suffix}.jpeg'),quality=40,full_page=False)
            check(not errors,'no browser runtime exceptions',str(errors))
            error_text=await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            check(False,'execution',str(e));await page.screenshot(path=str(ROOT/f'test_reports/grouped_failure_iter48{suffix}.jpeg'),quality=40,full_page=False)
        finally:await browser.close()
    (ROOT/f'test_reports/grouped_browser_iter48{suffix}.json').write_text(json.dumps({'checks':checks,'runtime_errors':errors,'dialogs':dialogs},indent=2))
    assert all(c['passed'] for c in checks)
if __name__=='__main__':asyncio.run(main())
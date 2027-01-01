"""Extra read/write UI checks restricted to the generated disposable D1 fixture."""
import asyncio
import io
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from openpyxl import Workbook
from playwright.async_api import async_playwright

ROOT=Path('/app')
BASE=os.environ['DISCOUNT_FIXTURE_URL'].rstrip('/')
assert urlparse(BASE).hostname in ['127.0.0.1','localhost']

async def main():
    results=[]
    def check(ok,name,details=None):
        results.append({'name':name,'passed':bool(ok),'details':details})
        print(('PASS EXTRA ' if ok else 'FAIL EXTRA ')+name+' '+str(details or ''))
    async with async_playwright() as p:
        engine=os.environ.get('GROUPED_BROWSER_ENGINE','chromium')
        browser=await getattr(p,engine).launch(headless=True)
        context=await browser.new_context(viewport={'width':390,'height':844})
        name,value=os.environ['DISCOUNT_FIXTURE_COOKIE'].split('=',1)
        await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        page=await context.new_page()
        page.on('dialog',lambda d:d.accept())
        async def click(id):
            e=page.get_by_test_id(id);await e.scroll_into_view_if_needed();await e.click(force=True)
        async def get():return await (await context.request.get(BASE+'/api/discount-management')).json()
        async def section(i):await page.get_by_test_id('discount-mobile-section').select_option(index=i,force=True)
        async def post(body):return await context.request.post(BASE+'/api/discount-management',data=body,headers={'Origin':BASE})
        try:
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle')
            await page.get_by_test_id('discount-management').wait_for()
            await section(2);await click('new-grouped-scheme')
            await page.get_by_test_id('scheme-name').fill('TEST_BLANK_UI')
            await page.get_by_test_id('scheme-percent').fill('5')
            await page.get_by_test_id('scheme-percent').fill('')
            blank=await page.get_by_test_id('scheme-percent').input_value()
            await page.get_by_test_id('scheme-item-search').fill('TEST_000');await click('scheme-product-TEST_000')
            async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as pending:await click('scheme-preview-button')
            response=await pending.value
            check(blank=='' and response.status==400 and await page.get_by_test_id('scheme-save').is_disabled(),'blank form percent is not silently converted to explicit zero',{'display':blank,'status':response.status,'save_enabled':await page.get_by_test_id('scheme-save').is_enabled()})
            await page.screenshot(path=str(ROOT/'test_reports/grouped_blank_form_iter49.jpeg'),quality=40,full_page=False)
            await click('scheme-cancel')
            await click('new-grouped-scheme')
            await page.get_by_test_id('scheme-type').select_option('QD')
            await page.get_by_test_id('scheme-name').fill('TEST_BLANK_QD_UI')
            await page.get_by_test_id('scheme-percent').fill('5')
            await page.get_by_test_id('scheme-item-search').fill('TEST_000');await click('scheme-product-TEST_000')
            await page.get_by_test_id('scheme-quantity-threshold').fill('0')
            await page.get_by_test_id('scheme-quantity-threshold').fill('')
            check(await page.get_by_test_id('scheme-quantity-threshold').input_value()=='' and await page.get_by_test_id('scheme-save').is_disabled(),'cleared QD threshold remains blank and cannot save')
            await click('scheme-cancel')
            # Blank QD threshold in a genuine XLSX must not become a valid zero-BDL rule.
            await section(9)
            columns=['operation','id','version','type','name','percent','categoryKeys','productCodes','color','threshold','thresholdType','start','end','noExpiry','status','remarks','requestId']
            book=Workbook();sheet=book.active;sheet.title='Grouped Schemes';sheet.append(columns)
            sheet.append(['create','','','QD','TEST_BLANK_QD',5,'TEST_ALPHA','TEST_004','','','>=','2026-01-01','',True,'inactive','',''])
            stream=io.BytesIO();book.save(stream)
            before=await get()
            await page.get_by_test_id('group-workbook-upload').set_input_files({'name':'TEST_blank_qd.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':stream.getvalue()})
            await page.locator('[data-testid="group-workbook-preview"], [data-testid="group-workbook-error"]').first.wait_for(state='visible')
            if await page.get_by_test_id('group-workbook-preview').count():
                async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as pending:await click('group-workbook-preview')
                response=await pending.value;data=await response.json()
            else:data={'local_error':await page.get_by_test_id('group-workbook-error').inner_text()}
            check('local_error' in data or data.get('rejected',0)>0,'blank XLSX QD threshold rejected rather than zero',data)
            check(await get()==before,'blank QD preview has zero persistence')
            if data.get('rejected')==0:
                async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as pending:await click('group-workbook-confirm')
                response=await pending.value;imported=await response.json();after=await get()
                imported_group=next((g for g in after['settings']['groups'] if g['name']=='TEST_BLANK_QD'),None)
                check(not imported_group,'blank QD threshold cannot persist via confirmed import',{'status':response.status,'created':imported.get('created'),'persisted_threshold':imported_group.get('threshold') if imported_group else None})
            await page.get_by_test_id('grouped-scheme-workbook').scroll_into_view_if_needed()
            overflow=await page.get_by_test_id('grouped-scheme-workbook').evaluate('(e)=>({scroll:e.scrollWidth,width:e.clientWidth,right:e.getBoundingClientRect().right,viewport:innerWidth})')
            check(overflow['scroll']<=overflow['width'] and overflow['right']<=390,'390px workbook panel fits viewport',overflow)
            await page.screenshot(path=str(ROOT/'test_reports/grouped_blank_qd_iter49.jpeg'),quality=40,full_page=False)
            # Saved group filter interactions use actual persisted fixture parents.
            current=await get()
            scheme={'requestId':__import__('uuid').uuid4().__str__(),'type':'SID','name':'TEST_FILTER_GROUP','percent':5,'categoryKeys':['TEST_ALPHA'],'productCodes':['TEST_000'],'color':'','threshold':0,'thresholdType':'>','start':'2026-01-26','end':'2026-01-26','noExpiry':False,'status':'inactive','remarks':'TEST'}
            r=await post({'action':'saveSchemeGroup','revision':current['revision'],'scheme':scheme});saved=await r.json()
            check(r.status==200,'create isolated parent for group filters',saved.get('error'))
            gid=saved['scheme']['id'];await page.reload(wait_until='networkidle');await section(2)
            for id,value in [('group-filter-search','TEST Alpha Product 0'),('group-filter-category','TEST_ALPHA'),('group-filter-status','inactive'),('group-filter-date','2026-01-26')]:
                control=page.get_by_test_id(id)
                if id in ['group-filter-category','group-filter-status']:await control.select_option(value=value,force=True)
                else:await control.fill(value)
                check(await page.get_by_test_id('scheme-row-'+gid).count()==1,'filter includes correct group '+id)
            await page.get_by_test_id('group-filter-date').fill('2026-01-27')
            check(await page.get_by_test_id('scheme-row-'+gid).count()==0,'date filter excludes expired group after exact holiday boundary')
            # Evaluate the exact shared date helper bundle on each engine, not a duplicate implementation.
            await page.add_script_tag(content=(ROOT/'test_reports/grouped_date_browser_iter49.js').read_text())
            dates=await page.evaluate('''() => ['2026-12-31T18:29:59.999Z','2026-12-31T18:30:00Z','2028-02-28T18:30:00Z','2028-02-29T18:30:00Z','2026-01-25T18:30:00Z','2026-08-14T18:30:00Z'].map(x=>DiscountDates.indiaDate(new Date(x)))''')
            check(dates==['2026-12-31','2027-01-01','2028-02-29','2028-03-01','2026-01-26','2026-08-15'],'shared India date leap/holiday/year-end parity '+engine,dates)
            current_date=await page.evaluate('DiscountDates.indiaDate()')
            await click('new-grouped-scheme')
            check(await page.get_by_test_id('scheme-start').input_value()==current_date,'default date equals current India date '+engine,current_date)
            await click('scheme-cancel')
            await page.get_by_test_id('group-filter-date').fill('')
            before_archive=await get()
            async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as pending:await click('scheme-archive-'+gid)
            archived_response=await pending.value
            after_archive=await get()
            archived=next((g for g in after_archive['settings']['groups'] if g['id']==gid),None)
            children=[r for r in after_archive['settings']['rules'] if r.get('schemeId')==gid]
            check(archived_response.status==200 and archived and archived['status']=='archived' and children and all(r['status']=='archived' for r in children) and after_archive['orders']==before_archive['orders'],'Archive button preserves history and archives parent plus linked SKUs')
            await page.get_by_test_id('group-filter-status').select_option('archived')
            await page.get_by_test_id('scheme-row-'+gid).wait_for()
            check(await page.get_by_test_id('scheme-edit-'+gid).is_disabled() and await page.get_by_test_id('scheme-archive-'+gid).count()==0 and await page.get_by_test_id('scheme-toggle-'+gid).count()==0 and await page.get_by_test_id('scheme-duplicate-'+gid).is_enabled(),'archived scheme is read-only in list; duplication remains available')
            error_text=await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:check(False,'execution',str(e))
        finally:await browser.close()
    (ROOT/f'test_reports/grouped_extra_browser_iter49_{engine}.json').write_text(json.dumps(results,indent=2))
    assert all(r['passed'] for r in results),'Independent extra findings retained'

if __name__=='__main__':asyncio.run(main())
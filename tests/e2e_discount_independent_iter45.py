"""Real report/editor browser checks, including independently decoded Excel exports; isolated only."""
import asyncio
import io
import json
import os
from pathlib import Path
from openpyxl import load_workbook
from playwright.async_api import async_playwright

ROOT=Path('/app')
BASE=os.environ['DISCOUNT_FIXTURE_URL'].rstrip('/')
assert os.environ['DISCOUNT_REVIEW_ITER45']=='1'

async def main():
    checks=[];errors=[];blocked=[]
    def check(ok,name,details=''):
        checks.append({'name':name,'passed':bool(ok),'details':details})
        print(('PASS ' if ok else 'FAIL ')+name+(' '+details if not ok else ''))
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
        name,value=os.environ['DISCOUNT_FIXTURE_COOKIE'].split('=',1)
        await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        async def guard(route):
            req=route.request
            if '/api/' in req.url and req.method not in ['GET','HEAD','OPTIONS']:
                allowed=req.url.endswith('/api/discount-management/quote') or (req.url.endswith('/api/discount-management') and req.post_data_json.get('action')=='validateImport')
                if not allowed: blocked.append(req.url);await route.abort();return
            await route.continue_()
        await context.route('**/*',guard)
        page=await context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
        async def click(id):
            await page.get_by_test_id(id).evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await page.get_by_test_id(id).click(force=True)
        async def metric(id):
            text=await page.get_by_test_id(id).inner_text()
            return round(float(''.join(x for x in text if x.isdigit() or x=='.'))*100)
        baseline=await (await context.request.get(BASE+'/api/state')).json()
        try:
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle')
            await page.get_by_test_id('discount-management').wait_for()
            await page.get_by_test_id('discount-mobile-section').select_option(index=7)
            await page.get_by_test_id('report-view').select_option(index=10)
            await page.get_by_test_id('report-category').select_option('TEST')
            check(await metric('report-dispatched')==23322,'mixed-category DN line item+FD totals are proportional',str(await metric('report-dispatched')))
            await page.get_by_test_id('report-category').select_option('')
            await page.get_by_test_id('report-view').select_option(index=13)
            await page.get_by_test_id('report-discount-type').fill('DD')
            check(await metric('report-booked')==60000,'scheme performance keeps historical DD type despite changed master type',str(await metric('report-booked')))
            await page.get_by_test_id('report-discount-type').fill('')
            await page.get_by_test_id('report-view').select_option(index=12)
            async with page.expect_download() as waiting: await click('detailed-reports-xlsx')
            file=await waiting.value;path=ROOT/'test_reports/report_numeric_iter45.xlsx';await file.save_as(path)
            book=load_workbook(path);sheet=book.active
            check(all(sheet.cell(2,c).data_type=='n' for c in [12,13,14]),'report monetary cells use native numeric Excel types',str([(sheet.cell(2,c).value,sheet.cell(2,c).data_type) for c in [12,13,14]]))
            await page.get_by_test_id('discount-mobile-section').select_option(index=9)
            await page.get_by_test_id('excel-type').select_option('SID')
            async with page.expect_download() as waiting: await click('xlsx-export')
            file=await waiting.value;raw=await file.path();book=load_workbook(io.BytesIO(Path(raw).read_bytes()));sheet=book.active
            check(sheet.cell(2,3).data_type=='n' and sheet.cell(2,12).data_type=='b' and sheet.cell(2,16).data_type=='n','rule export numeric percent/version and boolean native typing')
            sheet.cell(2,3,sheet.cell(2,3).value+1);output=io.BytesIO();book.save(output)
            await page.get_by_test_id('xlsx-upload').set_input_files({'name':'TEST_UPDATE.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':output.getvalue()})
            async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as waiting: await click('xlsx-preview')
            data=await (await waiting.value).json()
            check(data['updated']==1 and data['rejected']==0,'export edit reupload yields explicit versioned update preview',str(data))
            await page.get_by_test_id('xlsx-upload').set_input_files({'name':'TEST_BAD.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':b'bad'})
            await page.get_by_test_id('discount-error').wait_for()
            check(await page.get_by_test_id('xlsx-confirm').count()==0 and await page.get_by_test_id('xlsx-preview').count()==0,'invalid selection clears confirmation AND parsed payload')
            await page.goto(BASE+'/review/catalogue',wait_until='networkidle')
            await page.wait_for_function('Number(document.querySelector("[data-testid=fixture-offer-count]")?.textContent)>0')
            await click('distributor-order-catalogue-toggle')
            await page.get_by_test_id('distributor-order-catalogue-search').fill('TEST_PRODUCT')
            text=await page.get_by_test_id('distributor-order-catalogue-product-0').inner_text()
            check('excl. GST (Blue)' in text and '69.84' in text,'first colour catalogue price is explicitly colour-scoped and ex-GST',text)
            await click('distributor-order-catalogue-product-0')
            await page.get_by_test_id('distributor-order-quantity-1').fill('1')
            await page.get_by_test_id('distributor-order-offer-TEST_PRODUCT-Red').wait_for()
            await page.wait_for_function('document.querySelector("[data-testid=distributor-order-offer-TEST_PRODUCT-Red]")?.textContent.includes("At current order quantity")')
            text=await page.get_by_test_id('distributor-order-applicable-offers').inner_text()
            check('Red' in text and '77.60' in text and 'Blue' not in text and 'Colour 0%' in text,'selected Red shows only its own offer and authoritative server quote',text)
            check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),'catalogue editor fits390px')
            await page.screenshot(path=str(ROOT/'test_reports/catalogue_red_iter45.jpeg'),quality=40,full_page=False)
            check(not errors,'no browser runtime errors',str(errors))
        except Exception as e:
            check(False,'execution',str(e))
            await page.screenshot(path=str(ROOT/'test_reports/independent_failure_iter45.jpeg'),quality=40,full_page=False)
        finally:
            check(await (await context.request.get(BASE+'/api/state')).json()==baseline,'all independent browser checks preserve exact payload/revision')
            check(not blocked,'no business mutation attempted',str(blocked))
            await browser.close()
    (ROOT/'test_reports/discount_independent_browser_iter45.json').write_text(json.dumps({'checks':checks,'runtime_errors':errors,'blocked':blocked},indent=2))
    assert all(c['passed'] for c in checks)

if __name__=='__main__': asyncio.run(main())
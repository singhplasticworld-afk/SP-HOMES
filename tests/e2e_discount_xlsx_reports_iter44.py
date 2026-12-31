"""Actual browser + disposable Worker/D1 XLSX and report review; never confirms imports."""
import asyncio
import io
import json
import os
import zipfile
from pathlib import Path
from openpyxl import Workbook, load_workbook
from playwright.async_api import async_playwright

ROOT=Path('/app')
BASE=os.environ['DISCOUNT_FIXTURE_URL'].rstrip('/')
assert os.environ.get('DISCOUNT_EXTENDED_REVIEW')=='1'
HEADERS=['name','type','percent','distributorId','state','code','color','threshold','thresholdType','start','end','noExpiry','status','remarks']

def workbook(rows, instructions=False):
    book=Workbook()
    sheet=book.active
    sheet.title='Rules'
    for row in rows: sheet.append(row)
    if instructions:
        sheet2=book.create_sheet('Instructions',0)
        sheet2.append(['Instructions only'])
    output=io.BytesIO();book.save(output);return output.getvalue()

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
                if not allowed:
                    blocked.append(req.url);await route.abort();return
            await route.continue_()
        await context.route('**/*',guard)
        page=await context.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        async def click(id):
            await page.get_by_test_id(id).evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(100)
            await page.get_by_test_id(id).click(force=True)
        async def section(index):
            if await page.get_by_test_id('discount-mobile-section').is_visible():
                await page.get_by_test_id('discount-mobile-section').select_option(index=index)
            else: await click('discount-tab-'+str(index))
        async def download(id,label):
            async with page.expect_download() as waiting: await click(id)
            file=await waiting.value
            path=ROOT/'test_reports'/('iter44_'+file.suggested_filename)
            await file.save_as(path)
            raw=path.read_bytes()
            book=load_workbook(io.BytesIO(raw),data_only=True)
            check(raw[:2]==b'PK' and zipfile.ZipFile(io.BytesIO(raw)).testzip() is None and len(book.sheetnames)>=1 and book.active.title!='Instructions',label+' valid ZIP/OOXML independently read')
            if label.startswith('template '):
                check('Instructions' in book.sheetnames and any('approved percentage' in str(cell.value).lower() for row in book['Instructions'] for cell in row),label+' contains type-specific guidance without sample rates')
            return list(book.active.values)
        async def upload(rows,label,expected,master='FD'):
            await page.get_by_test_id('excel-type').select_option(master)
            await page.get_by_test_id('xlsx-upload').set_input_files({'name':'TEST_'+label+'.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':workbook([HEADERS,*rows])})
            async with page.expect_response(lambda r:r.url.endswith('/api/discount-management') and r.request.method=='POST') as waiting:
                await click('xlsx-preview')
            response=await waiting.value;data=await response.json()
            check(response.status==200 and (data.get('accepted'),data.get('rejected'))==expected,label+' browser upload/server validation',json.dumps(data))
            check(expected[1]>0 or await page.get_by_test_id('xlsx-confirm').is_visible(),label+' preview confirmation gating')
            return data
        baseline=None
        try:
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle')
            await page.wait_for_function('window.__VINEXT_HYDRATED_AT != null')
            await page.get_by_test_id('discount-management').wait_for()
            baseline=await (await context.request.get(BASE+'/api/state')).json()
            settings=await (await context.request.get(BASE+'/api/discount-management')).json()
            await section(9)
            for i in range(6):
                rows=await download('xlsx-template-'+str(i),'template '+str(i))
                check(list(rows[0])[:len(HEADERS)]==HEADERS and list(rows[0])[-3:]==['id','version','operation'] and len(rows)==1,'template '+str(i)+' complete create/update header')
            for master in ['DD','SID','SKU','QD','FD']:
                await page.get_by_test_id('excel-type').select_option(master)
                await page.get_by_test_id('xlsx-export').filter(has_text='Export current '+master+' rules').wait_for()
                rows=await download('xlsx-export',master+' current-rule export')
                expected=[r for r in settings['settings']['rules'] if r['type']==master]
                check(len(rows)-1==len(expected) and all(row[1]==master for row in rows[1:]),master+' export matches actual current rules')
            row=['TEST Preview','FD',7,'','Gujarat','','',0,'>','2020-01-01','',True,'active','TEST unsaved']
            await upload([row],'native_excel_boolean_no_expiry',(1,0))
            row[11]='true'
            await upload([row],'valid_preview',(1,0))
            missing=row.copy();missing[2]=None
            data=await upload([missing],'missing_percentage',(0,1))
            check('percentage' in str(data).lower(),'missing percentage rejected, never converted to zero')
            await upload([row,row],'duplicate_in_workbook',(1,1))
            conflict=row.copy();conflict[4]='Rajasthan'
            await upload([conflict],'conflict_current_rule',(0,1))
            await upload([row],'valid_again',(1,0))
            await page.get_by_test_id('xlsx-upload').set_input_files({'name':'TEST_invalid.xlsx','mimeType':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','buffer':b'not a zip'})
            await page.get_by_test_id('discount-error').wait_for()
            check(await page.get_by_test_id('xlsx-confirm').count()==0,'invalid workbook selection clears prior successful import confirmation')
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            await section(7)
            view=page.get_by_test_id('report-view')
            check(await view.locator('option').count()==15,'15 report views provided')
            orders=settings['orders'];dispatch=settings['dispatch']
            discount=lambda o:sum(o['discountV2'][k] for k in ['ddPaise','sidPaise','skuPaise','qdPaise'])
            booked=sum(discount(o) for o in orders)
            actual=sum(o['discountV2']['originalBasicPaise']-o['discountV2']['afterQdPaise'] for o in orders[:2])+sum(d['freightV2']['discountPaise'] for d in dispatch)
            async def metric(id):
                text=await page.get_by_test_id(id).inner_text()
                return round(float(''.join(x for x in text if x.isdigit() or x=='.'))*100)
            for width,height in [(390,844),(1920,1080)]:
                await page.set_viewport_size({'width':width,'height':height})
                for index in range(15):
                    await view.select_option(index=index)
                    check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),f'report{index} fits{width}px')
                await view.select_option(index=12)
                check(await metric('report-booked')==booked and await metric('report-dispatched')==actual,f'month totals separate booked and actual item+FD{width}px',str({'booked':await metric('report-booked'),'actual':await metric('report-dispatched'),'expected':(booked,actual)}))
                await page.screenshot(path=str(ROOT/f'test_reports/reports_{width}_iter44.jpeg'),quality=40,full_page=False)
            await view.select_option(index=10)
            await page.get_by_test_id('detailed-report-search').fill('TEST_DN2')
            rows=await download('detailed-reports-xlsx','filtered dispatch export')
            check(len(rows)==2 and rows[1][1]=='TEST_DN2','export contains only filtered dispatch row')
            await page.get_by_test_id('detailed-report-search').fill('')
            await view.select_option(index=9)
            await page.get_by_test_id('report-sku').fill('TEST_PRODUCT')
            expected=sum(discount(o) for o in orders if o['code']=='TEST_PRODUCT')
            check(await metric('report-booked')==expected,'SO report SKU filter applied before aggregation',str({'actual':await metric('report-booked'),'expected':expected}))
            await page.get_by_test_id('report-sku').fill('')
            await view.select_option(index=12)
            await page.get_by_test_id('report-distributor').fill('TEST_A')
            expected=sum(discount(o) for o in orders if o['party'].endswith('TEST_A'))
            check(await metric('report-booked')==expected,'monthly distributor filter before aggregation',str({'actual':await metric('report-booked'),'expected':expected}))
            await page.get_by_test_id('report-distributor').fill('')
            await view.select_option(index=10)
            await page.get_by_test_id('report-category').select_option('TEST')
            check(await page.get_by_test_id('report-count').inner_text()=='2','dispatch category filter includes matching mixed-category dispatch',await page.get_by_test_id('report-count').inner_text())
            await page.get_by_test_id('report-category').select_option('')
            await view.select_option(index=13)
            await page.get_by_test_id('report-distributor').fill('TEST_A')
            check(await metric('report-booked')==expected,'scheme performance distributor filter before aggregation',str({'actual':await metric('report-booked'),'expected':expected}))
            check(not errors,'no runtime exceptions',str(errors))
        except Exception as e:
            check(False,'execution',str(e))
            await page.screenshot(path=str(ROOT/'test_reports/xlsx_reports_failure_iter44.jpeg'),quality=40,full_page=False)
        finally:
            if baseline:
                after=await (await context.request.get(BASE+'/api/state')).json()
                check(after==baseline,'every browser upload/preview/report preserves exact fixture payload and revision')
            check(not blocked,'no import confirmation or other business write attempted',str(blocked))
            await browser.close()
    (ROOT/'test_reports/xlsx_reports_browser_iter44.json').write_text(json.dumps({'checks':checks,'runtime_errors':errors,'blocked':blocked},indent=2))
    assert all(c['passed'] for c in checks)

if __name__=='__main__': asyncio.run(main())
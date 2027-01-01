"""Actual Primary Sales React components, loopback disposable Worker/D1 only; no API mocks."""
import asyncio
import io
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from zipfile import ZipFile
from xml.etree import ElementTree
from playwright.async_api import async_playwright, expect

ROOT = Path('/app')
BASE = os.environ['SO4_FIXTURE_URL'].rstrip('/')
assert urlparse(BASE).hostname in ['127.0.0.1', 'localhost']

async def main():
    results = []
    def check(ok, name, details=None):
        results.append({'name':name, 'passed':bool(ok), 'details':details})
        print(('PASS UI ' if ok else 'FAIL UI ') + name + ' ' + str(details or ''))
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width':390,'height':844}, accept_downloads=True)
        name, value = os.environ['SO4_FIXTURE_ADMIN'].split('=',1)
        await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        page = await context.new_page()
        errors = []
        page.on('pageerror',lambda e:errors.append(str(e)))
        async def click(testid):
            e=page.get_by_test_id(testid)
            await e.evaluate('(el)=>el.scrollIntoView({block:"center",inline:"nearest"})')
            await e.click(force=True)
        async def get():
            return await (await context.request.get(BASE+'/api/primary-sales')).json()
        async def act(testid):
            async with page.expect_response(lambda r:'/api/primary-sales' in r.url and r.request.method=='POST') as pending:
                await click(testid)
            r=await pending.value
            await page.wait_for_timeout(100)
            return r.status,await r.json()
        async def section(tab):
            await click('primary-tab-'+tab.lower())
        try:
            await page.goto(BASE+'/admin/primary-sales',wait_until='networkidle')
            await page.get_by_test_id('admin-live-booking').wait_for()
            check(await page.get_by_test_id('primary-sales-workspace').is_visible(),'actual Admin workspace loads')
            for tab in ['Overview','Orders','Reservations','Planning','Dispatch','Invoices','Reports','Credit','Notifications']:
                await section(tab)
                if tab=='Reports':await page.get_by_test_id('report-title').wait_for()
                dimensions=await page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')
                check(dimensions['scroll']<=dimensions['width'],'390px no page horizontal overflow '+tab,dimensions)
            await section('Overview')
            async with page.expect_response(lambda r:urlparse(r.url).path=='/api/distributor-order' and r.request.method=='GET' and 'distributorId=TEST_A' in r.url) as catalogue_pending:
                await page.get_by_test_id('booking-distributor').select_option('TEST_A',force=True)
            catalogue=await catalogue_pending.value
            assert catalogue.status==200,await catalogue.text()
            await page.get_by_test_id('booking-sku-search').fill('TEST_SKU')
            await click('sku-option-TEST_SKU')
            await page.get_by_test_id('booking-variant-entry').wait_for()
            # Saved colour labels are strong elements, not the retired colour selector.
            blue=page.locator('[data-testid^="entry-row-"]').filter(has=page.get_by_text('Blue',exact=True))
            await expect(blue).to_have_count(1)
            await blue.locator('[data-testid^="entry-quantity-"]').fill('10')
            await click('booking-add-to-cart')
            await expect(page.get_by_test_id('summary-lines')).to_have_text('1')
            await expect(page.get_by_test_id('summary-bdl')).to_have_text('10')
            await expect(page.get_by_test_id('summary-pcs')).to_have_text('10')
            await expect(page.get_by_test_id('summary-payable')).not_to_have_text('—')
            await expect(page.get_by_test_id('booking-pricing-loading')).to_have_count(0)
            await expect(page.get_by_test_id('booking-save-draft')).to_be_enabled()
            async with page.expect_response(lambda r:urlparse(r.url).path=='/api/distributor-order' and r.request.method=='POST') as pending:
                await click('booking-save-draft')
            response=await pending.value
            check(response.status==200,'new Admin booking actual Save draft works',{'status':response.status,'body':await response.json()})
            await expect(page.get_by_test_id('draft-order-ref')).to_have_text('DRAFT SO5')
            await section('Orders')
            await page.get_by_test_id('order-open-SO5').wait_for()
            await page.screenshot(path=str(ROOT/'test_reports/so4_booking_success_iter50.jpeg'),quality=40,full_page=False)
            await section('Orders')
            await click('order-open-TEST_SO_TEST_LINE')
            row=page.locator('[data-testid="order-line-TEST_LINE"]')
            cells=await row.locator('td').all_text_contents()
            headings=await page.get_by_test_id('order-detail').locator('thead th').all_text_contents()
            check(len(cells)==len(headings) and '220' in cells[3], 'order table pending/reserved/physical/amount column alignment',{'headings':headings,'cells':cells})
            await page.screenshot(path=str(ROOT/'test_reports/so4_order_columns_iter50.jpeg'),quality=40,full_page=False)
            await section('Reservations')
            data=await get();rid=data['reservations'][0]['id']
            await page.get_by_test_id('release-pcs-'+rid).fill('10')
            status,body=await act('release-'+rid)
            saved=await get()
            check(status==200 and saved['reservations'][0]['pcs']==140 and saved['stock'][0]['physical']==300,'release10 persists without changing physical stock',body.get('error'))
            await section('Planning')
            await page.get_by_test_id('planning-pcs-TEST_LINE').fill('30')
            await page.get_by_test_id('planning-note').fill('TEST explicit production request')
            status,body=await act('planning-send-TEST_LINE')
            saved=await get()
            check(status==200 and saved['productionRequests'][0]['pcs']==30 and await page.get_by_test_id('planning-send-TEST_LINE').is_disabled(),'explicit production request saves; retry disabled',body.get('error'))
            request=saved['productionRequests'][0]
            edit_controls=await page.get_by_test_id('planning-edit-'+request['id']).count()
            check(edit_controls==1,'sent production request has editable UI control',{'edit_buttons':edit_controls})
            await section('Dispatch')
            await page.get_by_test_id('dn-order-TEST_SO_TEST_LINE').check(force=True)
            await page.get_by_test_id('dn-select-'+rid).fill('20')
            status,body=await act('dn-create')
            check(status==200,'create second DN from remaining reserved PCS',body.get('error'))
            saved=await get();note=next(n for n in saved['notes'] if n['status']=='Draft');nid=note['id']
            status,body=await act('dn-submit-'+nid)
            check(status==200,'DN submit persists',body.get('error'))
            status,body=await act('dn-approve-'+nid)
            check(status==200,'DN approve persists',body.get('error'))
            status,body=await act('dn-issue-'+nid)
            check(status==400 and 'review' in body.get('error','').lower(),'unconfigured credit blocks actual Issue button',body.get('error'))
            await section('Credit')
            await page.get_by_test_id('payment-dn').select_option(nid,force=True)
            await page.get_by_test_id('payment-amount').fill('118.00')
            await page.get_by_test_id('payment-date').fill('2027-01-01')
            await page.get_by_test_id('payment-utr').fill('TEST_UI_ONE_DN_PAYMENT')
            await page.get_by_test_id('payment-remarks').fill('TEST verified against bank credit')
            await page.get_by_test_id('payment-reason').fill('TEST independently reviewed documented exception')
            status,body=await act('payment-override-save')
            check(status==200,'paid, documented single-DN credit exception persists',body.get('error'))
            await section('Dispatch')
            status,body=await act('dn-issue-'+nid)
            saved=await get()
            check(status==200 and next(n for n in saved['notes'] if n['id']==nid)['status']=='Pending Invoice' and saved['stock'][0]['physical']==300,'Issue holds stock; physical stays300',body.get('error'))
            pdf=await context.request.get(BASE+await page.get_by_test_id('dn-pdf-'+nid).get_attribute('href'))
            check(pdf.status==200 and (await pdf.body()).startswith(b'%PDF-'),'actual issued DN link returns native PDF')
            await section('Reports')
            await page.get_by_test_id('report-title').wait_for()
            options=await page.get_by_test_id('report-type').locator('option').evaluate_all('(els)=>els.map(e=>({value:e.value,label:e.textContent}))')
            for opt in options:
                await page.get_by_test_id('report-type').select_option(opt['value'],force=True)
                await page.get_by_test_id('report-title').filter(has_text=opt['label']).wait_for()
            check(len(options)==18,'all18 report selections load real API responses')
            await page.get_by_test_id('report-type').select_option('register',force=True)
            await page.get_by_test_id('report-filter-so').fill('TEST_SO_TEST_LINE')
            await page.wait_for_timeout(200)
            await page.get_by_test_id('report-title').filter(has_text='Sales Order Register').wait_for()
            check('1 records' in await page.get_by_test_id('report-title').inner_text(),'report SO filter uses actual saved order')
            await click('report-expand-0')
            check(await page.get_by_text('Saved identifiers:',exact=True).is_visible(),'report row details expands')
            async with page.expect_download() as pending:await click('report-xlsx')
            download=await pending.value
            path=await download.path()
            with ZipFile(path) as z:
                sheet=ElementTree.fromstring(z.read('xl/worksheets/sheet1.xml'))
                rows=sheet.findall('.//{*}row')
                content=z.read('xl/worksheets/sheet1.xml').decode()+(z.read('xl/sharedStrings.xml').decode() if 'xl/sharedStrings.xml' in z.namelist() else '')
            check(len(rows)==2 and 'TEST_SO_TEST_LINE' in content,'complete filtered Excel contains saved row',{'row_count':len(rows)})
            await download.save_as(str(ROOT/'test_reports/TEST_SO4_report_iter50.xlsx'))
            await page.screenshot(path=str(ROOT/'test_reports/so4_reports_mobile_iter50.jpeg'),quality=40,full_page=False)
            await section('Notifications')
            unread=page.locator('[data-testid^="notification-read-"]')
            if await unread.count():
                testid=await unread.first.get_attribute('data-testid')
                status,body=await act(testid)
                check(status==200,'notification Mark read persists',body.get('error'))
            sizes=await page.locator('button,input:not([type=checkbox]),select,a[data-testid]').evaluate_all('(els)=>els.filter(e=>e.getBoundingClientRect().width>0).map(e=>({id:e.dataset.testid,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})).filter(e=>e.w<44||e.h<44)')
            check(not sizes,'visible interactive touch targets at least44px',sizes)
            error_text=await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            # Separate generated distributor session only; no admin cookies mixed into this context.
            dist_context=await browser.new_context(viewport={'width':390,'height':844})
            name,value=os.environ['SO4_FIXTURE_DIST'].split('=',1)
            await dist_context.add_cookies([{'name':name,'value':value,'url':BASE}])
            dp=await dist_context.new_page()
            await dp.goto(BASE+'/my-primary-orders',wait_until='networkidle')
            await dp.get_by_test_id('tracking-open-TEST_SO_TEST_LINE').click(force=True)
            check('Approved' in await dp.get_by_test_id('tracking-status').inner_text(),'distributor tracking own order loads')
            await dp.get_by_test_id('tracking-request-reason').fill('TEST requested amendment with documented reason')
            async with dp.expect_response(lambda r:r.url.endswith('/api/primary-sales') and r.request.method=='POST') as pending:
                await dp.get_by_test_id('tracking-request-amendment').click(force=True)
            response=await pending.value
            check(response.status==200,'distributor amendment request records real event')
            data=await (await dist_context.request.get(BASE+'/api/primary-sales')).json()
            check(all(o['distributorId']=='TEST_A' for o in data['orders']) and 'stock' not in data and 'credit' not in data,'distributor owns all visible orders; physical/credit omitted')
            dimensions=await dp.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')
            check(dimensions['scroll']<=dimensions['width'],'distributor390px no page horizontal overflow',dimensions)
            await dp.screenshot(path=str(ROOT/'test_reports/so4_distributor_mobile_iter50.jpeg'),quality=40,full_page=False)
            await dist_context.close()
            check(not errors,'no React runtime errors',errors)
        except Exception as e:
            check(False,'browser execution',str(e))
            await page.screenshot(path=str(ROOT/'test_reports/so4_browser_failure_iter50.jpeg'),quality=40,full_page=False)
        finally:
            await browser.close()
    (ROOT/'test_reports/so4_browser_iter50.json').write_text(json.dumps(results,indent=2))
    assert all(r['passed'] for r in results),'Actual UI findings retained'

if __name__=='__main__':asyncio.run(main())
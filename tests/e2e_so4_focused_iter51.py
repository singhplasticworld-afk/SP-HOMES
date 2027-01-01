"""New amendment and attested-credit forms against disposable real Worker/D1, no response mocks."""
import asyncio
import json
import os
from datetime import datetime
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

ROOT = Path('/app')
BASE = os.environ['SO4_FIXTURE_URL'].rstrip('/')
assert urlparse(BASE).hostname in ['127.0.0.1', 'localhost']

async def main():
    results = []
    def check(ok, name, details=None):
        results.append({'name': name, 'passed': bool(ok), 'details': details})
        print(('PASS NEW UI ' if ok else 'FAIL NEW UI ') + name + ' ' + str(details or ''))
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width':390,'height':844})
        name, value = os.environ['SO4_FIXTURE_ADMIN'].split('=',1)
        await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        page = await context.new_page()
        errors = []
        page.on('pageerror',lambda e: errors.append(str(e)))
        async def click(testid):
            element = page.get_by_test_id(testid)
            await element.evaluate('(el)=>el.scrollIntoView({block:"center",inline:"nearest"})')
            await element.click(force=True)
        async def act(testid):
            async with page.expect_response(lambda r:'/api/primary-sales' in r.url and r.request.method=='POST') as pending:
                await click(testid)
            response = await pending.value
            await page.wait_for_timeout(100)
            return response.status, await response.json()
        async def saved():
            return await (await context.request.get(BASE+'/api/primary-sales')).json()
        try:
            await page.goto(BASE+'/admin/primary-sales',wait_until='networkidle')
            await click('primary-tab-orders')
            await click('order-open-TEST_SO')
            await page.get_by_test_id('amendment-line').select_option('TEST_LINE',force=True)
            await page.get_by_test_id('amendment-pcs').fill('10')
            await page.get_by_test_id('amendment-reason').fill('TEST buyer reduced unreserved pending PCS')
            status,body = await act('amendment-confirm')
            data = await saved()
            check(status==200 and data['lines'][0]['remaining']==90 and data['lines'][0]['basicPaise']==1000000,'reviewed decrease persists and original amounts remain',body.get('error'))
            check(await page.get_by_test_id('order-pdf-revision-2').count()==1,'archived original SO link visible')
            link = await page.get_by_test_id('order-pdf-revision-2').get_attribute('href')
            pdf = await context.request.get(BASE+link)
            check(pdf.status==200 and (await pdf.body()).startswith(b'%PDF-'),'archived original SO downloads real PDF')
            await page.get_by_test_id('amendment-direction').select_option('increase',force=True)
            await page.get_by_test_id('amendment-pcs').fill('101')
            status,body = await act('amendment-confirm')
            check(status==200,'increase beyond original quantity supported in actual form',body.get('error'))
            check(await page.get_by_test_id('amendment-pcs').input_value()=='101','rejected amendment retains selected quantity')
            await page.screenshot(path=str(ROOT/'test_reports/so4_amendment_failure_iter51.jpeg'),quality=40,full_page=False)
            await page.get_by_test_id('amendment-new-sku').select_option('TEST_SKU',force=True)
            await page.get_by_test_id('amendment-new-colour').select_option('Red',force=True)
            await page.get_by_test_id('amendment-new-bdl').fill('5')
            await page.get_by_test_id('amendment-new-reason').fill('TEST buyer approved genuinely new colour at current terms')
            check(await page.get_by_test_id('amendment-new-confirm').is_disabled(),'new colour requires explicit Admin review checkbox')
            await page.get_by_test_id('amendment-new-reviewed').check(force=True)
            status,body = await act('amendment-new-confirm')
            data = await saved()
            check(status==200 and any(l['color']=='Red' and l['pcs']==5 for l in data['lines']),'new reviewed colour persists through actual form',body.get('error'))
            await click('primary-tab-credit')
            await page.get_by_test_id('credit-distributor').select_option('TEST_A',force=True)
            for testid,value in [('credit-limit','0'),('credit-period','30'),('credit-grace','0'),('credit-tolerance','0')]:
                await page.get_by_test_id(testid).fill(value)
            status,body = await act('credit-save')
            check(status==200,'credit settings save from actual form',body.get('error'))
            await page.get_by_test_id('statement-distributor').select_option('TEST_A',force=True)
            await page.get_by_test_id('statement-outstanding').fill('1000.00')
            await page.get_by_test_id('statement-timestamp').fill(datetime.now().strftime('%Y-%m-%dT%H:%M'))
            await page.get_by_test_id('statement-reference').fill('TEST statement copy original')
            await page.get_by_test_id('statement-no-bills').check(force=True)
            status,body = await act('statement-save')
            check(status==200 and await page.get_by_test_id('statement-saved').is_visible(),'attested linked statement saves and is displayed',body.get('error'))
            data = await saved()
            note = next(n for n in data['notes'] if n['status']=='Approved')
            await page.get_by_test_id('payment-dn').select_option(note['id'],force=True)
            for testid,value in [('payment-amount','118.00'),('payment-date',datetime.now().strftime('%Y-%m-%d')),('payment-utr','TEST_NEW_UI_UTR'),('payment-remarks','TEST receipt independently reviewed'),('payment-reason','TEST authorised exception against this blocked DN')]:
                await page.get_by_test_id(testid).fill(value)
            status,body = await act('payment-override-save')
            check(status==200,'actual one-DN paid exception records all required evidence',body.get('error'))
            await page.get_by_test_id('statement-outstanding').fill('5000.00')
            await page.get_by_test_id('statement-reference').fill('TEST corrected statement SAME source time')
            status,body = await act('statement-save')
            check(status==200,'corrected same-timestamp statement saved',body.get('error'))
            await click('primary-tab-dispatch')
            status,body = await act('dn-issue-'+note['id'])
            check(status==400,'changed credit source requires fresh exception in actual UI',{'status':status,'error':body.get('error')})
            data = await saved()
            check(data['stock'][0]['physical']==300,'DN issue still does not deduct physical stock')
            await page.screenshot(path=str(ROOT/'test_reports/so4_credit_revalidation_failure_iter51.jpeg'),quality=40,full_page=False)
            await click('primary-tab-reports')
            await page.get_by_test_id('report-type').select_option('override',force=True)
            await page.get_by_test_id('report-title').filter(has_text='Admin Override History').wait_for()
            check('1 records' in await page.get_by_test_id('report-title').inner_text(),'override history report displays recorded evidence')
            check(not errors,'no React runtime errors during new flows',errors)
            error_text = await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            check(False,'new form browser execution',str(e))
            await page.screenshot(path=str(ROOT/'test_reports/so4_focused_browser_error_iter51.jpeg'),quality=40,full_page=False)
        finally:
            await browser.close()
    (ROOT/'test_reports/so4_focused_browser_iter51.json').write_text(json.dumps(results,indent=2))
    assert all(r['passed'] for r in results),'Actual new-form findings retained'

if __name__=='__main__':
    asyncio.run(main())
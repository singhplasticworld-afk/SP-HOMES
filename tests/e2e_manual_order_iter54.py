"""Actual manual Admin form and linked discount gates; all writes confined to disposable D1."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

ROOT = Path('/app/test_reports')
BASE = os.environ['DISCOUNT_GATE_URL'].rstrip('/')
assert urlparse(BASE).hostname == '127.0.0.1'

async def main():
    results, screenshots, runtime_errors, posts, quotes = [], [], [], [], []
    def check(ok, name, details=None):
        results.append(dict(name=name, passed=bool(ok), details=details))
        print(('PASS UI ' if ok else 'FAIL UI ') + name, flush=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width':390,'height':844})
        name, value = os.environ['DISCOUNT_GATE_ADMIN'].split('=',1)
        await context.add_cookies([dict(name=name,value=value,url=BASE)])
        page = await context.new_page()
        page.on('pageerror', lambda e:runtime_errors.append(str(e)))
        page.on('request', lambda r:posts.append(r.post_data_json) if r.method=='POST' and urlparse(r.url).path=='/api/distributor-order' else None)
        page.on('request', lambda r:quotes.append(r.post_data_json) if r.method=='POST' and urlparse(r.url).path=='/api/discount-management/quote' else None)
        tid = page.get_by_test_id
        async def click(testid):
            await tid(testid).scroll_into_view_if_needed()
            await tid(testid).click(force=True)
        async def snap(label):
            file = ROOT/f'manual_order_{label}_iter54.jpeg'
            await page.screenshot(path=str(file),quality=40,full_page=False)
            screenshots.append(str(file))
        try:
            await page.goto(BASE+'/sales-order',wait_until='networkidle')
            await tid('active-distributor-select').select_option('manual',force=True)
            await page.get_by_placeholder('Firm name',exact=True).fill('TEST_manual_UI_iter54')
            await page.get_by_placeholder('Contact number',exact=True).fill('0000000000')
            await page.get_by_placeholder('City, State',exact=True).fill('TEST City')
            check(await page.get_by_placeholder('Firm name',exact=True).is_editable(),'manual selection exposes editable legacy party/contact/city fields')
            await tid('distributor-order-sku').select_option('C310',force=True)
            for i in [0,1,2]:
                await tid(f'distributor-order-quantity-{i}').fill('1')
            async with page.expect_response(lambda r:'/api/discount-management/quote' in r.url and r.request.method=='POST' and len(r.request.post_data_json.get('lines',[]))==3) as waiting:
                await click('distributor-order-add-product')
            response = await waiting.value
            data = await response.json()
            await expect(tid('sales-order-submit')).to_be_enabled()
            check(response.status==200 and data['mode']=='manual-order' and data['totals']['grossPaise']==2505600 and data['totals']['payablePaise']==2505600,'manual form receives real nonzero baseline quote and rounded payable',data)
            check(quotes and quotes[-1].get('mode')=='manual-order' and not quotes[-1].get('distributorId'),'manual-only quote mode and no linked distributor ID sent')
            check(await tid('sales-order-total-pieces').inner_text()=='864 PCS','manual cart retains three lines and 864 PCS')
            check(await tid('sales-order-submit-error').count()==0 and await tid('distributor-discount-activation-blocker').count()==0,'manual no erroneous simulator or activation blocker')
            await tid('sales-order-submit').scroll_into_view_if_needed()
            await snap('ready_390')
            async with page.expect_response(lambda r:urlparse(r.url).path=='/api/distributor-order' and r.request.method=='POST') as saving:
                await tid('sales-order-submit').evaluate('(e)=>{e.click();e.click();e.click()}')
            saved_response = await saving.value
            saved = await saved_response.json()
            await tid('sales-order-confirmation').wait_for()
            check(saved_response.status==200 and saved['party']=='TEST_manual_UI_iter54' and len(saved['lines'])==3,'manual submit returns verified legacy receipt')
            check(len(posts)==1,'three immediate submit clicks produce exactly one business POST',len(posts))
            check(not posts[0].get('distributorId') and posts[0]['pricingVersion']=='PRIMARY_UNDISCOUNTED_V1','legacy submit payload preserves manual semantics without fake discount rule')
            check(saved['status']=='Requires reconciliation' and sum(l['grossPaise'] for l in saved['lines'])==2505600,'manual receipt keeps legacy reconciliation status and undiscounted totals')
            await tid('sales-order-confirmed-reference').scroll_into_view_if_needed()
            await snap('confirmation_390')
            lookup = await context.request.get(BASE+'/api/distributor-order?requestId='+posts[0]['requestId'])
            check(lookup.status==200 and (await lookup.json())['receipt']['ref']==saved['ref'],'manual persisted receipt retrievable by same request ID')
            # Current simulator must remain strict when its mode is absent.
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle')
            await tid('discount-mobile-section').select_option(label='Discount Simulator',force=True)
            for i,colour in enumerate(['Firoza Green','Orange','Blue']):
                if i: await click('sim-add-line')
                await tid(f'sim-code-{i}').select_option('C310',force=True)
                await tid(f'sim-colour-{i}').select_option(colour,force=True)
                await tid(f'sim-bdl-{i}').fill('1')
            async with page.expect_response(lambda r:'/api/discount-management/quote' in r.url and r.request.method=='POST') as waiting:
                await click('sim-calculate')
            response = await waiting.value
            data = await response.json()
            await expect(tid('discount-error')).to_contain_text('Select an active distributor')
            check(response.status==400 and 'Select an active distributor' in data['error'] and await tid('sim-result').count()==0,'Simulator missing distributor is HTTP400 with visible error and no empty result')
            await tid('discount-error').scroll_into_view_if_needed()
            await snap('simulator_missing_distributor')
            await tid('sim-distributor').select_option(os.environ['DISCOUNT_GATE_ACCOUNT'],force=True)
            await click('sim-calculate')
            await tid('sim-result').wait_for()
            await tid('sim-saved-payable').wait_for()
            text = await tid('sim-result').inner_text()
            payable = await tid('sim-saved-payable').inner_text()
            check('21,298.00' in payable and '21,297.60' in payable and '0.40' in payable and text.count('DD 15%')==3,'Simulator shows shared rounded payable 21298 and raw 21297.60 with DD15',dict(breakdown=text,payable=payable))
            check(await tid('sim-activation-warning').is_visible(),'what-if simulator retains activation warning')
            await tid('sim-saved-payable').scroll_into_view_if_needed()
            await snap('simulator_rounding_390')
            # Same Admin legacy form with linked account must not inherit manual-mode bypass.
            quotes.clear()
            await page.goto(BASE+'/sales-order',wait_until='networkidle')
            await tid('active-distributor-select').select_option(os.environ['DISCOUNT_GATE_ACCOUNT'],force=True)
            await tid('distributor-order-sku').select_option('C310',force=True)
            await tid('distributor-order-quantity-0').fill('1')
            await click('distributor-order-add-product')
            await tid('distributor-discount-activation-blocker').wait_for()
            check(await tid('sales-order-submit').is_disabled(),'linked xyz in legacy Admin form remains activation-blocked')
            check(quotes and all(q.get('mode')!='manual-order' for q in quotes) and quotes[-1]['distributorId']==os.environ['DISCOUNT_GATE_ACCOUNT'],'linked selection never sends manual-order mode')
            await tid('distributor-discount-activation-blocker').scroll_into_view_if_needed()
            await snap('linked_admin_blocked')
            await page.goto(BASE+'/admin/primary-sales',wait_until='networkidle')
            await tid('booking-distributor').select_option(os.environ['DISCOUNT_GATE_ACCOUNT'],force=True)
            await tid('booking-sku-search').fill('C310')
            await click('sku-option-C310')
            rows=page.locator('[data-testid^="entry-row-"]')
            for colour in ['Firoza Green','Orange','Blue']:
                await rows.filter(has=page.get_by_text(colour,exact=True)).locator('[data-testid^="entry-quantity-"]').fill('1')
            await click('booking-add-to-cart')
            await tid('booking-discount-activation-blocker').wait_for()
            check(all([await tid(k).is_disabled() for k in ['booking-save-draft','booking-preview-pdf','booking-submit-final']]),'linked managed Admin draft/final/PDF stay disabled')
            check(await tid('summary-payable').inner_text()=='Approval required','managed cart does not claim an approved discounted payable')
            await tid('booking-discount-activation-blocker').scroll_into_view_if_needed()
            await snap('linked_managed_blocked')
            check(len(posts)==1,'entire browser run made only one disposable manual business POST')
            error_text = await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            check(False,'browser interrupted',str(e))
            await snap('failure')
        check(not runtime_errors,'no React runtime errors',runtime_errors)
        await browser.close()
    (ROOT/'manual_order_browser_iter54.json').write_text(json.dumps(dict(results=results,screenshots=screenshots,runtime_errors=runtime_errors,business_posts=len(posts),mocked_apis=False),indent=2))
    assert results and all(r['passed'] for r in results),'Browser findings retained'

if __name__=='__main__':
    asyncio.run(main())
"""Actual Admin/distributor/simulator UI against disposable real Worker; network aborts only for fault checks."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

ROOT=Path('/app/test_reports')
BASE=os.environ['DISCOUNT_GATE_URL'].rstrip('/')
assert urlparse(BASE).hostname=='127.0.0.1'

async def main():
    results=[]
    errors=[]
    screenshots=[]
    def check(ok,name,details=None):
        results.append(dict(name=name,passed=bool(ok),details=details))
        print(('PASS UI ' if ok else 'FAIL UI ')+name+' '+str(details or ''),flush=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await browser.new_context(viewport={'width':390,'height':844})
        name,value=os.environ['DISCOUNT_GATE_ADMIN'].split('=',1)
        await context.add_cookies([dict(name=name,value=value,url=BASE)])
        page=await context.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.set_default_timeout(10000)
        tid=page.get_by_test_id
        async def click(testid):
            await tid(testid).evaluate('(e)=>e.scrollIntoView({block:"center"})')
            await tid(testid).click(force=True)
        async def snap(label):
            file=ROOT/f'discount_gate_{label}_iter53.jpeg'
            await page.screenshot(path=str(file),quality=40,full_page=False)
            screenshots.append(str(file))
        async def widths(screen,anchor):
            for width,height in [(320,844),(390,844),(1920,1080)]:
                await page.set_viewport_size({'width':width,'height':height})
                await tid(anchor).scroll_into_view_if_needed()
                dims=await page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')
                check(dims['scroll']<=width,f'{screen} {width}px no horizontal overflow',dims)
                await snap(f'{screen}_{width}')
            await page.set_viewport_size({'width':390,'height':844})
        try:
            await page.goto(BASE+'/admin/discount-management',wait_until='networkidle')
            await tid('discount-management').wait_for()
            await expect(tid('discount-activation-badge')).to_contain_text('Inactive')
            await tid('discount-mobile-section').select_option(label='Distributor Discount – DD',force=True)
            check('15%' in await tid('dd-default-info').inner_text() and '20%' in await tid('dd-distributor-matrix').inner_text(),'actual DD15 default and prior DD20 visible')
            await page.set_viewport_size({'width':1920,'height':1080})
            await snap('actual_rules')
            await page.set_viewport_size({'width':390,'height':844})
            await tid('discount-mobile-section').select_option(label='Discount Simulator',force=True)
            await tid('sim-distributor').select_option(os.environ['DISCOUNT_GATE_ACCOUNT'],force=True)
            for i,colour in enumerate(['Firoza Green','Orange','Blue']):
                if i:await click('sim-add-line')
                await tid(f'sim-code-{i}').select_option('C310',force=True)
                await tid(f'sim-colour-{i}').select_option(colour,force=True)
                await tid(f'sim-bdl-{i}').fill('1')
            await click('sim-calculate')
            await tid('sim-result').wait_for()
            text=await tid('sim-result').inner_text()
            check('What-if total incl. GST' in text and '21,297.60' in text and text.count('DD 15%')==3,'actual three-colour simulation DD15 and clearly what-if',text)
            check(await tid('sim-activation-warning').is_visible(),'simulator activation warning visible')
            await widths('simulator','sim-result')
            await tid('sim-distributor').select_option('',force=True)
            async with page.expect_response(lambda r:'/api/discount-management/quote' in r.url and r.request.method=='POST') as waiting:
                await click('sim-calculate')
            response=await waiting.value
            data=await response.json()
            await expect(tid('discount-error')).to_contain_text('Select an active distributor')
            await expect(tid('sim-result')).to_have_count(0)
            text=await tid('discount-error').inner_text()
            check(response.status==400 and 'Select an active distributor' in data.get('error','') and 'Select an active distributor' in text and await tid('sim-result').count()==0,'simulator rejects missing distributor with real HTTP400, actionable discount-error and no sim-result',text)
            await tid('discount-error').scroll_into_view_if_needed()
            await snap('simulator_missing_distributor')
            # Source staging rules remain unchanged: only real quote requests, no mutations.
            await page.goto(BASE+'/admin/primary-sales',wait_until='networkidle')
            await tid('admin-live-booking').wait_for()
            await tid('booking-distributor').select_option(os.environ['DISCOUNT_GATE_ACCOUNT'],force=True)
            await expect(tid('selected-distributor-dd')).to_contain_text('15%')
            await tid('booking-sku-search').fill('C310')
            await click('sku-option-C310')
            rows=page.locator('[data-testid^="entry-row-"]')
            for colour in ['Firoza Green','Orange','Blue']:
                # Match the colour cell exactly, independently of optional batches.
                row=rows.filter(has=page.get_by_text(colour,exact=True))
                await row.locator('[data-testid^="entry-quantity-"]').fill('1')
            await click('booking-add-to-cart')
            await tid('booking-discount-activation-blocker').wait_for()
            await expect(tid('summary-lines')).to_have_text('3')
            check(await tid('summary-pcs').inner_text()=='864' and await tid('summary-bdl').inner_text()=='3','Admin actual three colours, 3 BDL 864 PCS')
            check('25,056.00' in await tid('live-order-summary').inner_text(),'Admin gross DP 25056 matches exact saved Item Master')
            check(await tid('summary-payable').inner_text()=='Approval required','Admin does not represent blocked total as approved payable')
            check(all([await tid(k).is_disabled() for k in ['booking-save-draft','booking-preview-pdf','booking-submit-final']]),'Admin draft/preview/final disabled under activation blocker')
            await widths('admin_blocked','booking-discount-activation-blocker')
            # Network interruption, not a fabricated success/zero-pricing API response.
            await page.route('**/api/primary-sales/cart',lambda route:route.abort('connectionfailed'))
            await page.locator('[data-testid^="cart-qty-"]').first.fill('2')
            await tid('booking-error').wait_for()
            check(all([await tid(k).is_disabled() for k in ['booking-save-draft','booking-preview-pdf','booking-submit-final']]),'Admin quote failure disables all save and PDF actions')
            check(await tid('summary-payable').inner_text()=='—','Admin quote failure clears accepted payable rather than zero')
            await snap('admin_quote_failure')
            await page.unroute('**/api/primary-sales/cart')
        except Exception as e:
            check(False,'Admin/simulator test interrupted',str(e))
            await snap('admin_failure')
        # Independent distributor context: never borrow Admin privileges.
        await context.close()
        context=await browser.new_context(viewport={'width':390,'height':844})
        name,value=os.environ['DISCOUNT_GATE_DIST'].split('=',1)
        await context.add_cookies([dict(name=name,value=value,url=BASE)])
        page=await context.new_page()
        tid=page.get_by_test_id
        page.on('pageerror',lambda e:errors.append(str(e)))
        try:
            await page.goto(BASE+'/sales-order',wait_until='networkidle')
            await tid('distributor-order-sku').select_option('C310',force=True)
            for i in [0,1,2]:
                await tid(f'distributor-order-quantity-{i}').fill('1')
            await click('distributor-order-add-product')
            await tid('distributor-discount-activation-blocker').wait_for()
            check(await tid('sales-order-total-pieces').inner_text()=='864 PCS','distributor three colours 864 PCS')
            check(await tid('sales-order-submit').is_disabled(),'distributor submit disabled with saved-DD activation blocker')
            check('activation is off' in await tid('distributor-discount-activation-blocker').inner_text(),'distributor sees explicit reason, not unexplained zero')
            await widths('distributor_blocked','distributor-discount-activation-blocker')
            await page.route('**/api/discount-management/quote',lambda route:route.abort('connectionfailed'))
            await click('distributor-order-edit-0')
            await tid('distributor-order-quantity-0').fill('2')
            await click('distributor-order-add-product')
            await tid('sales-order-submit-error').wait_for()
            check(await tid('sales-order-submit').is_disabled(),'distributor quote failure disables submit')
            check(await tid('sales-order-retry-quote').is_visible(),'distributor quote failure offers retry')
            await snap('distributor_quote_failure')
            await page.unroute('**/api/discount-management/quote')
            await click('sales-order-retry-quote')
            await tid('distributor-discount-activation-blocker').wait_for()
            check(await tid('sales-order-submit').is_disabled(),'retry restores genuine activation blocker, not permission to save')
            error_text=await page.evaluate('''() => { const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", "); }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            check(False,'distributor test interrupted',str(e))
            await snap('distributor_failure')
        check(not errors,'no React runtime errors',errors)
        await browser.close()
    (ROOT/'discount_gate_browser_iter53.json').write_text(json.dumps(dict(results=results,screenshots=screenshots,runtime_errors=errors,fault_injection='Network aborts only; no fabricated API responses'),indent=2))
    assert results and all(r['passed'] for r in results),'Browser findings retained'

if __name__=='__main__':asyncio.run(main())
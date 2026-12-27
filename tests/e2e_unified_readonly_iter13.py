# Public UI draft-only check: one login/logout, no public order or stock-report writes.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright, expect

BASE = os.environ['preview_endpoint'].rstrip('/')
OUT = Path('/app/test_reports')

async def main():
    checks, failures, errors, writes = {}, [], [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        def check(name, ok):
            checks[name] = bool(ok)
            print(('PASS ' if ok else 'FAIL ') + name)
            if not ok:
                failures.append(name)
        async def click(tid):
            await page.get_by_test_id(tid).evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.get_by_test_id(tid).click(force=True)
        async def api(route, body=None):
            return await page.evaluate('''async ({route,body})=>{const r=await fetch(route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);return {status:r.status,data:await r.json()}}''', {'route':route,'body':body})
        async def close():
            await page.get_by_role('dialog').get_by_role('button',name='Close',exact=True).click(force=True)
            await page.get_by_role('dialog').wait_for(state='hidden')
        async def cart(name, products):
            await page.get_by_test_id('admin-order-composer').wait_for()
            await page.wait_for_timeout(200)
            for product in products:
                await page.get_by_test_id('admin-order-sku').select_option(product['code'])
                await page.get_by_test_id('admin-order-quantity-0').fill('1')
                check(name+' pending final save blocked '+product['code'],await page.get_by_test_id('entry-save-button').is_disabled())
                await click('admin-order-add-product')
                await expect(page.get_by_test_id('admin-order-sku')).to_have_value('')
            check(name+' two SKUs in cart',await page.get_by_test_id('admin-order-item-count').inner_text()=='2 products added')
            check(name+' duplicate cannot enter via disabled option',await page.get_by_test_id('admin-order-sku').locator('option[value="'+products[0]['code']+'"]').get_attribute('disabled') is not None)
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':1080 if width==1920 else 844})
                dims=await page.evaluate('({doc:document.documentElement.scrollWidth,viewport:innerWidth,modal:document.querySelector(".modal").clientWidth,modalScroll:document.querySelector(".modal").scrollWidth})')
                print(name+f' dimensions {width}: '+json.dumps(dims))
                if dims['doc']>dims['viewport'] or dims['modalScroll']>dims['modal']:
                    offenders=await page.evaluate('''()=>Array.from(document.querySelectorAll('body *')).filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+1&&getComputedStyle(e).visibility!=='hidden'}).map(e=>({tag:e.tagName,cls:e.className,id:e.getAttribute('data-testid'),right:Math.round(e.getBoundingClientRect().right),width:Math.round(e.getBoundingClientRect().width)})).slice(0,40)''')
                    print('OVERFLOW ELEMENTS '+json.dumps(offenders))
                check(name+f' modal document no overflow {width}',dims['doc']<=dims['viewport'] and dims['modalScroll']<=dims['modal'])
                if width==320:
                    await page.screenshot(path=str(OUT/(name+'_live_320_iter13.jpg')),quality=40,full_page=False)
            await page.set_viewport_size({'width':390,'height':844})
            await close()
        try:
            await page.goto(BASE+'/admin',wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(4500)
            await click('admin-password-toggle')
            assert await page.get_by_test_id('admin-password-toggle').get_attribute('aria-pressed')=='true'
            await click('admin-password-toggle')
            credentials=Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
            async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                await click('admin-login-submit')
            check('one live admin login',(await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await api('/api/state')
            assert before['status']==200
            page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and '/api/state' in r.url else None)
            products=[p for p in before['data']['state']['products'] if p.get('dealerRate',0)>0 and p['colors']][:2]
            await page.get_by_test_id('quick-entry-panel').get_by_role('button',name='New Sales Order Party · SKU · BDL',exact=True).click(force=True)
            await cart('quick_entry',products)
            await click('dept-tab-sales')
            await click('sub-tab-orders')
            await click('add-order-button')
            await cart('main_sales',products)
            await click('dept-tab-godown')
            await click('sub-tab-stock-taking')
            await page.get_by_test_id('stock-report-page').wait_for()
            await page.get_by_test_id('stock-report-sku').select_option(products[0]['code'])
            check('default stock report has new sequential composer',await page.get_by_test_id('stock-report-capture').is_visible() and await page.get_by_test_id('stock-report-add-sku').is_disabled())
            expected=sum(r['pcs'] for r in before['data']['state']['stock'] if r['code']==products[0]['code'] and r['color']==products[0]['colors'][0])
            actual=await page.get_by_test_id('stock-count-closing-pcs-0').inner_text()
            check('report closing equals real stock',int(actual.split(' total')[0].replace(',',''))==expected)
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':1080 if width==1920 else 844})
                check(f'live report no overflow {width}',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            check('entire live business state revision unchanged',before==await api('/api/state'))
            check('zero live business POSTs',not writes)
            check('no uncaught live browser errors',not errors)
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e))
            await page.screenshot(path=str(OUT/'unified_live_failure_iter13.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                result=await api('/api/admin-auth',{'action':'logout'})
                check('live logout',result['status']==200)
                check('anonymous state denied',(await api('/api/state'))['status']==403)
            (OUT/'unified_live_iter13.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':writes},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
# Live preview read-only verification: one login/logout; never starts or saves a count.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

BASE = os.environ['preview_endpoint'].rstrip('/')
OUT = Path('/app/test_reports')

async def main():
    checks, failures, errors, writes = {}, [], [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390, 'height':844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        def check(name, value):
            checks[name] = bool(value)
            print(('PASS ' if value else 'FAIL ') + name)
            if not value:
                failures.append(name)
        async def api(route, data=None):
            return await page.evaluate('''async ({route,data})=>{const r=await fetch(route,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:undefined);return {status:r.status,data:await r.json()}}''', {'route':route,'data':data})
        try:
            await page.goto(BASE+'/admin',wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(4500)
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            assert await page.get_by_test_id('admin-password-toggle').get_attribute('aria-pressed')=='true', 'login hydration'
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            credentials=Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
            async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as login:
                await page.get_by_test_id('admin-login-submit').click(force=True)
            check('one live admin login', (await login.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await api('/api/state')
            check('real state accessible',before['status']==200)
            page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and '/api/state' in r.url else None)
            await page.get_by_test_id('dept-tab-godown').click(force=True)
            await page.get_by_test_id('sub-tab-stock-taking').click(force=True)
            await page.get_by_test_id('stock-taking-page').wait_for(timeout=20000)
            state=before['data']['state']
            product=next(p for p in state['products'] if p['code']=='C310')
            await page.get_by_test_id('stock-taking-sku').select_option(product['code'])
            expected=list(dict.fromkeys(product['colors']+[r['color'] for r in state['stock'] if r['code']==product['code'] and r['pcs']!=0]))
            labels=await page.locator('[data-testid^="stock-count-colour-"]').all_text_contents()
            check('live SKU shows applicable and stored colours',labels==expected)
            closing_correct=True
            for i,color in enumerate(expected):
                pcs=sum(r['pcs'] for r in state['stock'] if r['code']==product['code'] and r['color']==color)
                actual=await page.get_by_test_id(f'stock-count-closing-pcs-{i}').inner_text()
                closing_correct=closing_correct and int(actual.split(' total')[0].replace(',',''))==pcs
            check('closing equals real finished stock summed across racks',closing_correct)
            check('live physical inputs read-only before start',await page.get_by_test_id('stock-count-bdl-0').get_attribute('readonly') is not None)
            check('scope and date-label explanation present', 'unpacked production excluded' in await page.get_by_test_id('stock-taking-scope').inner_text())
            await page.get_by_test_id('stock-taking-details-toggle').click(force=True)
            check('count details opens and editable admin default',await page.get_by_test_id('stock-taking-counter').input_value()=='Admin' and 'not a historical stock balance' in await page.get_by_test_id('stock-taking-loose-help').inner_text())
            for width in [390,320,1920]:
                await page.set_viewport_size({'width':width,'height':1080 if width==1920 else 844})
                check(f'live {width}px no document overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                for tid in ['stock-taking-sku','stock-taking-date','stock-taking-counter','stock-taking-start','stock-count-bdl-0','stock-count-loose-0']:
                    box=await page.get_by_test_id(tid).bounding_box()
                    check(f'live {width}px {tid} 44px target',bool(box and box['width']>=44 and box['height']>=44))
                await page.get_by_test_id('stock-taking-heading').scroll_into_view_if_needed()
                if width in [320,1920]:
                    await page.screenshot(path=str(OUT/f'sku_count_live_{width}_iter12.jpg'),quality=40,full_page=False)
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('role-view-select').select_option('Packing')
            await page.get_by_test_id('dept-tab-godown').click(force=True)
            await page.get_by_test_id('sub-tab-stock-taking').click(force=True)
            check('Packing view navigation works',await page.get_by_test_id('stock-taking-heading').is_visible())
            await page.get_by_test_id('role-view-select').select_option('Production')
            check('Production view does not expose stock-taking subtab',await page.get_by_test_id('sub-tab-stock-taking').count()==0)
            after=await api('/api/state')
            check('live entire business state and revision unchanged',before==after)
            check('no live count or business writes',not writes)
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            check('no uncaught page errors',not errors)
        except Exception as e:
            failures.append(f'{type(e).__name__}: {e}')
            print('FAIL',failures[-1])
            await page.screenshot(path=str(OUT/'sku_count_live_failure_iter12.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                logout=await api('/api/admin-auth',{'action':'logout'})
                check('live session logout',logout['status']==200)
                denied=await api('/api/state')
                check('live anonymous state denied after logout',denied['status']==403)
            (OUT/'sku_stock_live_iter12.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':writes},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
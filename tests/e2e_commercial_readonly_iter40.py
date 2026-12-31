"""Public web QD editor review: auth only writes; exact state preserved, no saves."""
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path('/app')
BASE = os.environ['preview_endpoint'].rstrip('/')

async def main():
    checks = []
    errors = []
    blocked = []
    def check(ok, text):
        checks.append({'name': text, 'passed': bool(ok)})
        print(('PASS ' if ok else 'FAIL ') + text)
    credentials = (ROOT / 'memory/test_credentials.md').read_text()
    username = re.search(r'Username: (\S+)', credentials).group(1)
    password = re.search(r'Password: (\S+)', credentials).group(1)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        page = await context.new_page()
        page.on('pageerror', lambda error: errors.append(str(error)))
        async def guard(route):
            request = route.request
            if '/api/' in request.url and request.method not in ['GET','HEAD','OPTIONS'] and '/api/admin-auth' not in request.url:
                blocked.append(request.url)
                await route.abort()
            else:
                await route.continue_()
        await context.route('**/*', guard)
        before = None
        try:
            await page.goto(BASE + '/admin', wait_until='networkidle')
            await page.get_by_test_id('admin-login-password').fill(password)
            await page.get_by_test_id('admin-login-username').fill(username)
            await page.wait_for_timeout(1200)
            await page.get_by_test_id('admin-login-submit').click(force=True)
            await page.get_by_test_id('admin-manage-discounts').wait_for(timeout=45000)
            print('PASS Admin login')
            r = await context.request.get(BASE + '/api/state')
            before = await r.json()
            check(r.status==200 and 'state' in before,'authenticated state loads')
            await page.get_by_test_id('admin-manage-discounts').click(force=True)
            await page.get_by_test_id('discount-tab-quantity').wait_for(timeout=20000)
            await page.get_by_test_id('discount-tab-quantity').click(force=True)
            await page.get_by_test_id('quantity-discount-editor').wait_for()
            check(await page.get_by_test_id('quantity-discount-editor').is_visible(),'QD editor opens')
            await page.get_by_test_id('quantity-discount-add').click(force=True)
            check(await page.get_by_test_id('quantity-discount-error').is_visible(),'empty QD validation appears')
            options = await page.get_by_test_id('quantity-discount-sku').locator('option').evaluate_all('(els)=>els.filter(e=>e.value).map(e=>({value:e.value,text:e.textContent}))')
            check(bool(options),'real product list loads')
            await page.get_by_test_id('quantity-discount-sku').select_option(options[0]['value'])
            await page.get_by_test_id('quantity-discount-minimum').fill('99999')
            await page.get_by_test_id('quantity-discount-rate').fill('3')
            await page.get_by_test_id('quantity-discount-add').click(force=True)
            remove = page.get_by_test_id('quantity-discount-remove-'+options[0]['value']+'-99999')
            check(await remove.is_visible(),'unsaved QD slab appears')
            await page.get_by_test_id('quantity-discount-minimum').fill('99999')
            await page.get_by_test_id('quantity-discount-rate').fill('4')
            await page.get_by_test_id('quantity-discount-add').click(force=True)
            check(await page.get_by_test_id('quantity-discount-error').is_visible(),'duplicate threshold rejected')
            check(await remove.count()==1,'duplicate did not add row')
            metrics = await page.get_by_test_id('quantity-discount-editor').locator('button,input,select').evaluate_all('(els)=>els.map(e=>({id:e.dataset.testid,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))')
            check(all(m['height']>=44 and m['width']>=44 for m in metrics),'QD controls have 44px touch targets')
            print('METRICS',json.dumps(metrics))
            check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),'390px no horizontal overflow')
            await page.screenshot(path=str(ROOT/'test_reports/qd_public_iter40.jpeg'),quality=40,full_page=False)
            await remove.click(force=True)
            check(await remove.count()==0,'unsaved slab removal works')
            for width,height in [(320,667),(390,844)]:
                await page.set_viewport_size({'width':width,'height':height})
                check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),f'{width}px QD editor fits')
            error_text = await page.evaluate('''() => {
              const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
              return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            check(not errors,'no uncaught browser errors')
        except Exception as exc:
            check(False,'browser execution: '+str(exc))
            await page.screenshot(path=str(ROOT/'test_reports/commercial_failure_iter40.jpeg'),quality=40,full_page=False)
        finally:
            if before is not None:
                after = await (await context.request.get(BASE+'/api/state')).json()
                check(after==before,'exact public state/revision unchanged')
            check(not blocked,'zero attempted public business writes')
            logout = await context.request.post(BASE+'/api/admin-auth',data={'action':'logout'},headers={'Origin':BASE})
            print('Logout status',logout.status)
            await browser.close()
    result={'checks':checks,'runtime_errors':errors,'blocked_business_writes':blocked}
    (ROOT/'test_reports/commercial_public_iter40.json').write_text(json.dumps(result,indent=2))
    assert all(c['passed'] for c in checks)

if __name__=='__main__':
    asyncio.run(main())
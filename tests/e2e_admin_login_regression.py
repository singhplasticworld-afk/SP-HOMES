# Read-only phone login regression; credentials loaded at runtime, sessions cleaned up.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

BASE = os.environ['preview_endpoint'].rstrip('/')
OUT = Path('/app/test_reports')


async def run(page):
    results = {}
    errors = []
    failed_http = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('response', lambda r: failed_http.append({'status': r.status, 'path': r.url.split('?')[0]}) if r.status >= 400 else None)
    def check(name, ok):
        results[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name)
        assert ok, name
    async def api(path, method='GET', data=None):
        return await page.evaluate('''async ({path,method,data})=>{
          const r=await fetch(path,{method,headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
          return {status:r.status,data:await r.json()};
        }''', {'path': path, 'method': method, 'data': data})
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.goto(BASE + '/admin', wait_until='domcontentloaded')
        await page.get_by_test_id('admin-login-submit').wait_for(timeout=45000)
        await page.wait_for_timeout(4500)
        text = Path('/app/memory/test_credentials.md').read_text()
        username = re.search(r'^- Username: (.+)$', text, re.M).group(1)
        password = re.search(r'^- Password: (.+)$', text, re.M).group(1)
        await page.get_by_test_id('admin-login-username').fill(username)
        await page.get_by_test_id('admin-login-password').fill(password)
        check('login form retains entered credentials', await page.get_by_test_id('admin-login-password').input_value() == password)
        async with page.expect_response(lambda r: '/api/admin-auth' in r.url and r.request.method == 'POST') as login:
            await page.get_by_test_id('admin-login-submit').click(force=True)
        check('real form login returns 200', (await login.value).status == 200)
        await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
        check('Factory overview fully loaded', await page.get_by_role('heading',name='Factory overview',exact=True).is_visible() and not await page.get_by_text('Loading operations data…',exact=True).count())
        cookie = next((c for c in await page.context.cookies() if c['name']=='sp_admin'),None)
        print('Admin cookie metadata only:', {k: cookie[k] for k in ['name','secure','httpOnly','sameSite']} if cookie else None)
        check('cookie Secure HttpOnly', bool(cookie and cookie['secure'] and cookie['httpOnly']))
        auth = await api('/api/admin-auth')
        check('authenticated admin-auth GET', auth['status']==200 and auth['data']['authenticated'] is True)
        state = await api('/api/state')
        check('authenticated state GET structure', state['status']==200 and isinstance(state['data']['revision'],int) and isinstance(state['data']['state']['products'],list))
        revision = state['data']['revision']
        await page.screenshot(path=str(OUT/'admin_dashboard_iter6.jpg'),quality=40,full_page=False)
        await page.wait_for_timeout(2000)
        await page.reload(wait_until='domcontentloaded')
        await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
        auth = await api('/api/admin-auth')
        state = await api('/api/state')
        check('session and operations persist after one reload', auth['status']==200 and auth['data']['authenticated'] is True and state['status']==200 and state['data']['revision']==revision)
        error_text = await page.evaluate('''() => {
          const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
          return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        check('no dashboard warnings or runtime errors', not error_text and not errors and not await page.locator('.warning').count())
        print('Viewport dimensions:', await page.evaluate('({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})'))
        print('Small login/account touch targets:', await page.get_by_test_id('account-menu').bounding_box())
        logout = await api('/api/admin-auth','POST',{'action':'logout'})
        check('authenticated logout succeeds', logout['status']==200 and logout['data']=={'ok':True})
        auth = await api('/api/admin-auth')
        state = await api('/api/state')
        check('logout revokes auth and protects state', auth['data']['authenticated'] is False and state['status']==403 and state['data']=={'error':'Factory login required.'})
    except Exception as e:
        print('FAIL mobile regression:', type(e).__name__, str(e)[:500])
        results['failure'] = type(e).__name__ + ': ' + str(e)[:500]
        await page.screenshot(path=str(OUT/'admin_failure_iter6.jpg'),quality=40,full_page=False)
    finally:
        # Revoke only this run's session, including on assertion failures.
        if any(c['name']=='sp_admin' for c in await page.context.cookies()):
            await api('/api/admin-auth','POST',{'action':'logout'})
        (OUT/'admin_ui_iter6.json').write_text(json.dumps({'checks':results,'page_errors':errors,'http_errors':failed_http},indent=2))
    return results


async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844})
        await run(page)
        await browser.close()

if __name__ == '__main__':
    asyncio.run(main())
# Read-only login clarity regression; no business data mutations or external OAuth.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

BASE = os.environ['preview_endpoint'].rstrip('/')
OUT = Path('/app/test_reports')


async def main():
    results, errors = {}, []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 390, 'height': 844})
        page.on('pageerror', lambda error: errors.append(str(error)))

        def check(name, condition):
            results[name] = bool(condition)
            print(('PASS: ' if condition else 'FAIL: ') + name)
            assert condition, name

        async def api(path, method='GET', data=None):
            return await page.evaluate('''async ({path,method,data})=>{
                const r=await fetch(path,{method,headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
                return {status:r.status,data:await r.json()};
            }''', {'path': path, 'method': method, 'data': data})

        try:
            await page.goto(BASE + '/admin', wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(4500)
            check('clear login headings and grouped portals',
                  await page.get_by_test_id('admin-login-heading').inner_text() == 'Admin Login'
                  and await page.get_by_test_id('admin-login-submit').inner_text() == 'Admin Sign In'
                  and await page.get_by_test_id('other-portals-heading').is_visible())
            panel = page.get_by_test_id('owner-recovery-panel')
            check('recovery initially closed', not await panel.evaluate('(e)=>e.open'))
            password = page.get_by_test_id('admin-login-password')
            check('password initially masked', await password.get_attribute('type') == 'password')
            posts = []
            page.on('request', lambda r: posts.append(r.method) if '/api/admin-auth' in r.url and r.method == 'POST' else None)
            await password.fill('TEST_toggle_only')
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            check('show preserves value', await password.get_attribute('type') == 'text' and await password.input_value() == 'TEST_toggle_only')
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            check('hide preserves value without submitting', await password.get_attribute('type') == 'password' and await password.input_value() == 'TEST_toggle_only' and not posts)
            await password.fill('')
            await page.get_by_test_id('admin-login-submit').click(force=True)
            check('empty password native validation without request', await password.evaluate('(e)=>e.validity.valueMissing') and not posts)
            await page.get_by_test_id('owner-recovery-toggle').click(force=True)
            check('recovery expands with preserved href', await panel.evaluate('(e)=>e.open') and await page.get_by_test_id('owner-recovery-sign-in').get_attribute('href') == '/signin-with-chatgpt?return_to=%2Fadmin')
            targets = ['admin-login-username', 'admin-login-password', 'admin-password-toggle', 'admin-login-submit', 'staff-portal-link', 'distributor-portal-link', 'salesman-portal-link', 'owner-recovery-toggle', 'owner-recovery-sign-in']
            for width in [390, 320]:
                await page.set_viewport_size({'width': width, 'height': 844})
                boxes = [await page.get_by_test_id(tid).bounding_box() for tid in targets]
                check(f'{width}px touch targets and no overflow', all(b and b['height'] >= 44 and b['width'] >= 44 for b in boxes) and await page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            await page.get_by_test_id('owner-recovery-toggle').click(force=True)
            check('recovery collapses', not await panel.evaluate('(e)=>e.open'))
            await page.set_viewport_size({'width': 390, 'height': 844})
            await page.get_by_test_id('admin-login-heading').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT / 'admin_login_iter7.jpg'), quality=40, full_page=False)
            for tid, path in [('staff-portal-link', '/staff'), ('distributor-portal-link', '/sales-order'), ('salesman-portal-link', '/company-field-sales')]:
                response = await page.request.get(BASE + path)
                check(f'{path} preserved and responds', await page.get_by_test_id(tid).get_attribute('href') == path and response.status == 200 and len(await response.text()) > 100)

            credentials = Path('/app/memory/test_credentials.md').read_text()
            username = re.search(r'^- Username: (.+)$', credentials, re.M).group(1)
            real_password = re.search(r'^- Password: (.+)$', credentials, re.M).group(1)
            await page.get_by_test_id('admin-login-username').fill(username)
            await password.fill('TEST_invalid_password_2026')
            async with page.expect_response(lambda r: '/api/admin-auth' in r.url and r.request.method == 'POST') as wrong:
                await page.get_by_test_id('admin-login-submit').click(force=True)
            await page.get_by_test_id('admin-login-error').wait_for(state='visible')
            check('one wrong password shows server error', (await wrong.value).status == 401 and await page.get_by_test_id('admin-login-error').inner_text() == 'Invalid login ID or password.')
            await password.fill(real_password)
            async with page.expect_response(lambda r: '/api/admin-auth' in r.url and r.request.method == 'POST') as login:
                await page.get_by_test_id('admin-login-submit').click(force=True)
            check('one real form login succeeds', (await login.value).status == 200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            check('Factory overview fully loaded', await page.get_by_role('heading', name='Factory overview', exact=True).is_visible() and not await page.get_by_text('Loading operations data…', exact=True).count())
            auth, state = await api('/api/admin-auth'), await api('/api/state')
            check('existing session and operations work', auth['data']['authenticated'] is True and state['status'] == 200 and isinstance(state['data']['state']['products'], list))
            await page.screenshot(path=str(OUT / 'admin_dashboard_iter7.jpg'), quality=40, full_page=False)
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            check('session persists after one reload', (await api('/api/admin-auth'))['data']['authenticated'] is True)
            error_text = await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            check('no runtime or dashboard errors', not errors and not error_text)
            logout = await api('/api/admin-auth', 'POST', {'action': 'logout'})
            auth, state = await api('/api/admin-auth'), await api('/api/state')
            check('only test session logged out and state protected', logout['data'] == {'ok': True} and auth['data']['authenticated'] is False and state['status'] == 403)
        except Exception as error:
            results['failure'] = f'{type(error).__name__}: {error}'
            print('FAIL:', results['failure'])
            await page.screenshot(path=str(OUT / 'admin_failure_iter7.jpg'), quality=40, full_page=False)
        finally:
            if any(c['name'] == 'sp_admin' for c in await page.context.cookies()):
                await api('/api/admin-auth', 'POST', {'action': 'logout'})
            (OUT / 'admin_ui_iter7.json').write_text(json.dumps({'checks': results, 'page_errors': errors}, indent=2))
            await browser.close()


if __name__ == '__main__':
    asyncio.run(main())
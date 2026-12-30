"""Expo read-only Admin workflow; credentials loaded privately; all business writes blocked."""
import asyncio, json, os, re
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path('/app')
async def main():
    credentials = (ROOT/'memory/test_credentials.md').read_text()
    username = re.search(r'Username: (.+)', credentials).group(1).strip()
    password = re.search(r'Password: (.+)', credentials).group(1).strip()
    results = {'checks': [], 'errors': [], 'blocked_writes': [], 'page_errors': []}
    def check(name, condition):
        results['checks'].append({'name': name, 'pass': bool(condition)})
        print(('PASS ' if condition else 'FAIL ') + name)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        page = await browser.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        page.on('pageerror', lambda err: results['page_errors'].append(str(err)))
        session = None
        snapshot = None
        async def guard(route):
            nonlocal session, snapshot
            req = route.request
            if '/api/' in req.url and req.method not in ['GET','HEAD','OPTIONS'] and '/api/mobile/auth' not in req.url:
                results['blocked_writes'].append(req.url)
                await route.abort()
                return
            response = await route.fetch()
            if '/api/mobile/auth' in req.url and req.method == 'POST' and response.status == 200:
                data = await response.json()
                if data.get('token'): session = data
            if '/api/mobile/state' in req.url and response.status == 200:
                snapshot = await response.json()
            await route.fulfill(response=response)
        await page.route('**/api/**', guard)
        async def click(id):
            control=page.get_by_test_id(id)
            await control.scroll_into_view_if_needed()
            await control.click(force=True)
        async def overflow(name):
            check(name, await page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
        try:
            await page.goto(os.environ['MOBILE_REVIEW_URL'], wait_until='networkidle')
            await page.get_by_test_id('mobile-login-form').wait_for()
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                await overflow(f'login no horizontal overflow {width}')
                for role in ['admin','staff','distributor','salesman','company-sales']:
                    await click('login-role-'+role)
                    await page.wait_for_timeout(100)
                    check(f'{width} role {role} visibly selectable', await page.get_by_test_id('login-role-'+role).evaluate('(el)=>getComputedStyle(el).backgroundColor') == 'rgb(248, 235, 226)')
                check(f'{width} role checked accessibility state', await page.get_by_test_id('login-role-company-sales').get_attribute('aria-checked') == 'true')
            await click('login-role-admin')
            await page.get_by_test_id('login-username').fill(username)
            await page.get_by_test_id('login-password').fill('TEST_intentionally_invalid_password')
            await click('login-submit-button')
            await page.get_by_test_id('login-error').wait_for()
            check('invalid password error visible', 'Invalid login' in await page.get_by_test_id('login-error').inner_text())
            await page.get_by_test_id('login-password').fill(password)
            await click('login-submit-button')
            await page.get_by_test_id('home-items-count').wait_for(timeout=60000)
            for id,key in [('home-items-count','products'),('home-orders-count','orders'),('home-stock-count','stock')]:
                actual=int(re.search(r'[\d,]+',await page.get_by_test_id(id).inner_text()).group().replace(',',''))
                check(id+' matches actual API', actual == len(snapshot['state'][key]))
            before=json.dumps(snapshot,sort_keys=True)
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                await click('tab-home'); await overflow(f'home no overflow {width}')
                await click('tab-items')
                await page.get_by_test_id('item-code-0').wait_for()
                code=await page.get_by_test_id('item-code-0').inner_text()
                await page.get_by_test_id('items-search-input').fill(code)
                check(f'items search {width}',code == await page.get_by_test_id('item-code-0').inner_text())
                await click('item-edit-0')
                check(f'item existing name {width}', bool(await page.get_by_test_id('item-form-name').input_value()))
                await page.get_by_test_id('item-form-name').fill('TEST_UNSAVED_ONLY')
                await overflow(f'item form no overflow {width}')
                await click('item-form-cancel')
                check(f'item cancel discards draft {width}', 'TEST_UNSAVED_ONLY' not in await page.get_by_test_id('items-screen').inner_text())
                await click('tab-team'); await page.get_by_test_id('team-count').wait_for()
                check(f'team real records {width}',str(len(snapshot['state'].get('attendanceEmployees',[]))) in await page.get_by_test_id('team-count').inner_text())
                if await page.get_by_test_id('team-edit-0').count():
                    await click('team-edit-0')
                    check(f'team editor populated {width}',bool(await page.get_by_test_id('team-name-input').input_value()))
                    await click('team-cancel-button')
                await overflow(f'team no overflow {width}')
                await click('tab-attendance'); await page.get_by_test_id('attendance-screen').wait_for()
                check(f'attendance date ISO {width}',bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}',await page.get_by_test_id('attendance-date-input').input_value())))
                if await page.get_by_test_id('attendance-person-0').count():
                    await click('attendance-person-0')
                    check(f'attendance editor opens {width}',await page.get_by_test_id('attendance-editor').is_visible())
                    await click('attendance-cancel-button')
                await overflow(f'attendance no overflow {width}')
                await click('tab-process'); await page.get_by_test_id('process-record-count').wait_for()
                await overflow(f'process no overflow {width}')
                await page.get_by_test_id('process-runner-weight').fill('2')
                await click('process-standard-tab')
                await page.wait_for_timeout(600)
                check(f'switch to standards clears differently-unit runner input {width}',await page.get_by_test_id('standard-runner-weight').input_value() == '')
                check(f'standards list available {width}','standards' in await page.get_by_test_id('process-record-count').inner_text())
                await overflow(f'standards no overflow {width}')
                await page.screenshot(path=f'/app/test_reports/mobile_process_{width}_iter36.jpeg',quality=40,full_page=False)
            headers={'Authorization':'Bearer '+session['token'],'X-SP-Mobile-Realm':'admin'}
            state_url=os.environ['preview_endpoint'].rstrip('/')+'/api/mobile/state'
            after=await page.request.get(state_url,headers=headers)
            check('exact public state/revision unchanged',json.dumps(await after.json(),sort_keys=True)==before)
            # Deliberately abort one GET: network failure, NOT a mocked API response.
            await click('tab-home')
            async def offline(route): await route.abort('internetdisconnected')
            await page.route('**/api/mobile/state',offline)
            await click('home-refresh-button')
            await page.wait_for_timeout(600)
            check('home refresh failure displays error', await page.get_by_test_id('home-refresh-error').count() > 0)
            await page.unroute('**/api/mobile/state',offline)
            await click('sign-out-button')
            await page.get_by_test_id('mobile-login-form').wait_for()
            check('sign out returns login',True)
            auth=await page.request.get(os.environ['preview_endpoint'].rstrip('/')+'/api/mobile/auth',headers=headers)
            check('signed-out token revoked',auth.status == 401)
        except Exception as e:
            print('FAIL workflow '+str(e))
            results['errors'].append(str(e))
            await page.screenshot(path='/app/test_reports/mobile_failure_iter36.jpeg',quality=40,full_page=False)
        finally:
            if session:
                await page.request.post(os.environ['preview_endpoint'].rstrip('/')+'/api/mobile/auth',headers={'Authorization':'Bearer '+session['token'],'X-SP-Mobile-Realm':'admin'},data={'action':'logout'})
            error_text = await page.evaluate("""() => {
              const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
              return errorElements.map(el => el.textContent).join(", ");
            }""")
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            (ROOT/'test_reports/mobile_ui_iter36.json').write_text(json.dumps(results,indent=2))
            await browser.close()
    assert not results['errors'],results['errors']
    assert all(row['pass'] for row in results['checks']),[r for r in results['checks'] if not r['pass']]

if __name__=='__main__': asyncio.run(main())
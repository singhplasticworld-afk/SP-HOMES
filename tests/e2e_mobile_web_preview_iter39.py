"""Public Expo browser Admin smoke test: private credentials, read-only state, own-session logout."""
import asyncio
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

ROOT = Path('/app')


async def main():
    credentials = (ROOT / 'memory/test_credentials.md').read_text()
    username = re.search(r'^- Username: (.+)$', credentials, re.M).group(1).strip()
    password = re.search(r'^- Password: (.+)$', credentials, re.M).group(1).strip()
    base = os.environ['preview_endpoint'].rstrip('/')
    url = os.environ['MOBILE_REVIEW_URL']
    results = {'checks': [], 'errors': [], 'page_errors': [], 'blocked_writes': [], 'api_origins': []}
    session = None

    def check(name, passed):
        results['checks'].append({'name': name, 'pass': bool(passed)})
        print(('PASS: ' if passed else 'FAIL: ') + name)

    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(headless=True)
        page = await browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        page.on('pageerror', lambda error: results['page_errors'].append(str(error)))

        async def guard(route):
            request = route.request
            parsed = urlsplit(request.url)
            origin = parsed.scheme + '://' + parsed.netloc
            if origin not in results['api_origins']:
                results['api_origins'].append(origin)
            if request.method not in ['GET', 'HEAD', 'OPTIONS'] and parsed.path != '/api/mobile/auth':
                results['blocked_writes'].append(parsed.path)
                await route.abort()
            else:
                await route.continue_()

        await page.route('**/api/**', guard)

        async def click(test_id):
            element = page.get_by_test_id(test_id)
            await element.scroll_into_view_if_needed()
            await element.click(force=True)

        try:
            response = await page.goto(url, wait_until='networkidle', timeout=60000)
            await page.get_by_test_id('mobile-login-form').wait_for(timeout=30000)
            check('public tunnel returns HTTP 200 and mobile Login', response.status == 200)
            check('login has five families', await page.locator('[data-testid^="login-role-"]').count() == 5)
            check('no login horizontal overflow', await page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            check('empty submit disabled', await page.get_by_test_id('login-submit-button').is_disabled())
            for role in ['admin', 'staff', 'distributor', 'salesman', 'company-sales']:
                element = page.get_by_test_id('login-role-' + role)
                await click('login-role-' + role)
                check(role + ' role selected', await element.get_attribute('aria-checked') == 'true')
                bounds = await element.bounding_box()
                check(role + ' target at least 44px', bounds['height'] >= 44 and bounds['width'] >= 44)
            await click('login-role-admin')
            await page.get_by_test_id('login-username').fill('TEST_UNSAVED_INPUT')
            check('login input works', await page.get_by_test_id('login-username').input_value() == 'TEST_UNSAVED_INPUT')
            check('password masked', await page.get_by_test_id('login-password').get_attribute('type') == 'password')
            check('no backend configuration error', await page.get_by_test_id('backend-config-error').count() == 0)
            await page.get_by_test_id('login-username').fill(username)
            await page.get_by_test_id('login-password').fill(password)
            async with page.expect_response(lambda r: r.url == base + '/api/mobile/auth' and r.request.method == 'POST') as login_result:
                await click('login-submit-button')
            login = await login_result.value
            session = await login.json()
            check('Admin live login succeeds', login.status == 200 and session.get('realm') == 'admin' and bool(session.get('token')))
            await page.get_by_test_id('home-items-count').wait_for(timeout=30000)
            headers = {'Authorization': 'Bearer ' + session['token'], 'X-SP-Mobile-Realm': 'admin'}
            initial = await page.request.get(base + '/api/mobile/state', headers=headers)
            snapshot = await initial.json()
            products = snapshot['state']['products']
            count = int(re.search(r'[\d,]+', await page.get_by_test_id('home-items-count').inner_text()).group().replace(',', ''))
            check('Home Products nonzero and matches live API', count > 0 and count == len(products))
            check('Admin identity shown', await page.get_by_test_id('signed-in-name').inner_text() == 'Administrator')
            check('Home no horizontal overflow', await page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            await page.screenshot(path='/app/test_reports/mobile_preview_home_iter39.jpeg', quality=40, full_page=False)
            await click('tab-items')
            await page.get_by_test_id('item-code-0').wait_for()
            check('Items displays actual first product', await page.get_by_test_id('item-code-0').inner_text() == products[0]['code'] and await page.get_by_test_id('item-name-0').inner_text() == products[0]['name'])
            await page.get_by_test_id('items-search-input').fill(products[0]['code'])
            check('Items search works', await page.get_by_test_id('item-code-0').inner_text() == products[0]['code'])
            check('Items no horizontal overflow', await page.evaluate('document.documentElement.scrollWidth <= innerWidth'))
            await page.screenshot(path='/app/test_reports/mobile_preview_items_iter39.jpeg', quality=40, full_page=False)
            final = await page.request.get(base + '/api/mobile/state', headers=headers)
            check('exact business state/revision unchanged', await final.json() == snapshot)
            check('runtime backend matches configured preview', results['api_origins'] == [base])
            check('no credentials or tokens in browser URL', page.url.rstrip('/') == url.rstrip('/') and not urlsplit(page.url).query)
            await click('sign-out-button')
            await page.get_by_test_id('mobile-login-form').wait_for()
            check('sign out returns to Login', await page.get_by_test_id('mobile-login-form').is_visible())
            revoked = await page.request.get(base + '/api/mobile/auth', headers=headers)
            check('signed out bearer revoked', revoked.status == 401)
            check('no business write attempts', not results['blocked_writes'])
            check('no browser runtime errors', not results['page_errors'])
        except Exception as error:
            results['errors'].append(str(error))
            print('FAIL workflow: ' + str(error))
        finally:
            if session and session.get('token'):
                await page.request.post(base + '/api/mobile/auth', headers={'Authorization': 'Bearer ' + session['token'], 'X-SP-Mobile-Realm': 'admin'}, data={'action': 'logout'})
            error_text = await page.evaluate("""() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }""")
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            (ROOT / 'test_reports/mobile_web_preview_iter39.json').write_text(json.dumps(results, indent=2))
            await browser.close()
    assert not results['errors']
    assert all(row['pass'] for row in results['checks'])


if __name__ == '__main__':
    asyncio.run(main())
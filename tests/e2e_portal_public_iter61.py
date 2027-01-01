"""Anonymous public gate/status only; block every POST, including edge telemetry."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright


async def main():
    base = os.environ['preview_endpoint'].rstrip('/')
    output = Path('/app/test_reports')
    results, blocked, errors = [], [], []
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True, args=['--no-sandbox'])
        page = await browser.new_page(viewport={'width':390,'height':844})

        async def guard(route):
            if route.request.method not in ['GET','HEAD','OPTIONS']:
                blocked.append({'method':route.request.method,'path':urlparse(route.request.url).path})
                await route.abort()
            else:
                await route.continue_()

        await page.route('**/*',guard)
        page.on('pageerror', lambda exc: errors.append(str(exc)))
        try:
            await page.goto(base+'/distributor')
            await page.get_by_test_id('portal-login-link').wait_for(timeout=30000)
            assert await page.get_by_test_id('portal-login-link').get_attribute('href') == '/sales-order'
            results.append({'check':'anonymous portal gate and login link','passed':True})
            print('PASS anonymous portal gate and login link')
            await page.screenshot(path=str(output/'portal_public_390_iter61.jpeg'),quality=40,full_page=False)
            for path, expected in [('/api/distributor-auth',200),('/api/distributor-portal',401),('/api/state',403),('/api/mobile/state',401)]:
                response = await page.request.get(base+path)
                data = await response.json()
                assert response.status == expected, (path,response.status)
                if path != '/api/distributor-auth':
                    assert isinstance(data.get('error'),str) and 'state' not in data and 'preferences' not in data
                else:
                    assert not data.get('account') and not data.get('distributor')
                results.append({'check':path,'status':response.status,'passed':True})
                print(f'PASS anonymous GET {path} {response.status}')
            await page.get_by_test_id('portal-login-link').click(force=True)
            await page.wait_for_url('**/sales-order')
            await page.get_by_label('Login ID',exact=True).wait_for(timeout=15000)
            assert not [r for r in blocked if not r['path'].startswith('/cdn-cgi/')], blocked
            assert not errors, errors
            results.append({'check':'existing login navigation; no application writes/runtime errors','passed':True})
            print('PASS existing login navigation; no application writes/runtime errors')
        except Exception as exc:
            results.append({'check':'public replay','passed':False,'details':repr(exc)})
            print('FAIL '+repr(exc))
            raise
        finally:
            error_text = await page.evaluate('''() => {
const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
return errorElements.map(el => el.textContent).join(", ");
}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            (output/'portal_public_iter61.json').write_text(json.dumps({'results':results,'blockedWrites':blocked,'runtimeErrors':errors},indent=2))
            await browser.close()


if __name__ == '__main__':
    asyncio.run(main())
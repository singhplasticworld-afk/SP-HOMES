"""Read-only public cutover review; auth only writes, no business submissions."""
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path('/app')
BASE = os.environ['preview_endpoint'].rstrip('/')

async def main():
    checks, errors, blocked = [], [], []
    def check(ok, name):
        checks.append({'name': name, 'passed': bool(ok)})
        print(('PASS ' if ok else 'FAIL ') + name)
    credentials = (ROOT/'memory/test_credentials.md').read_text()
    username = re.search(r'Username: (\S+)', credentials).group(1)
    password = re.search(r'Password: (\S+)', credentials).group(1)
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        context = await browser.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        page = await context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def guard(route):
            req = route.request
            if '/api/' in req.url and req.method not in ['GET','HEAD','OPTIONS'] and '/api/admin-auth' not in req.url:
                blocked.append(req.url)
                await route.abort()
            else:
                await route.continue_()
        await context.route('**/*', guard)
        before = None
        try:
            await page.goto(BASE+'/admin', wait_until='networkidle')
            await page.get_by_test_id('admin-login-username').fill(username)
            await page.get_by_test_id('admin-login-password').fill(password)
            await page.wait_for_timeout(1500)
            await page.get_by_test_id('admin-login-submit').click(force=True)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=45000)
            check(True, 'existing Admin login loads dashboard')
            r = await context.request.get(BASE+'/api/state')
            before = await r.json()
            check(r.status==200 and before['revision']==70 and before['state'].get('discountArchive') is not None, 'staging archive is persisted at revision70')
            check(await page.get_by_test_id('admin-manage-discounts').count()==0, 'old dashboard discount shortcut absent')
            check(not re.search(r'Discount Management|Manage discounts', await page.locator('body').inner_text(), re.I), 'normal navigation has no Discount Management')
            await page.get_by_test_id('dept-tab-sales').click(force=True)
            await page.get_by_test_id('add-order-button').click(force=True)
            await page.get_by_test_id('new-primary-no-discounts').wait_for()
            dialog = page.get_by_role('dialog')
            check(await dialog.locator('input[type=checkbox]').count()==0, 'new Admin order has no discount/offer checkboxes')
            check(await dialog.locator('[data-testid*=offer], [data-testid*=discount-choice], [data-testid*=discount-badge]').count()==0, 'new Admin order has no offer badges or old choices')
            check(not re.search(r'direct.*truck|advance payment|quantity discount|freight discount|cash discount', await dialog.inner_text(),re.I), 'new Admin order omits old discount eligibility fields')
            check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'), 'Admin order fits390px')
            await page.screenshot(path=str(ROOT/'test_reports/admin_cutover_iter42.jpeg'),quality=40,full_page=False)
            await dialog.get_by_role('button',name='Close',exact=True).click(force=True)
            await page.goto(BASE+'/sales-order',wait_until='networkidle')
            await page.get_by_test_id('new-distributor-price-notice').wait_for(timeout=30000)
            check(await page.locator('input[type=checkbox]').count()==0,'distributor order has no old eligibility checkboxes')
            check(await page.locator('[data-testid*=offer], [data-testid*=discount-choice], [data-testid*=discount-badge]').count()==0,'distributor order has no old offers or badges')
            catalog = await (await context.request.get(BASE+'/api/distributor-order')).json()
            check(catalog.get('pricingVersion')=='PRIMARY_UNDISCOUNTED_V1' and 'discountPolicy' not in catalog,'public catalog exposes undiscounted version without policy')
            check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),'distributor order fits390px')
            await page.goto(BASE+'/admin/security',wait_until='networkidle')
            await page.get_by_test_id('historical-discount-archive-link').click(force=True)
            await page.get_by_test_id('historical-discount-archive').wait_for()
            check(await page.locator('input,select,textarea,button').count()==0,'authorized archive is read-only with no editable controls')
            check('not used to price new primary orders' in await page.get_by_test_id('archive-status').inner_text(),'archive clearly explains pricing retirement')
            check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),'archive fits390px')
            await page.screenshot(path=str(ROOT/'test_reports/archive_cutover_iter42.jpeg'),quality=40,full_page=False)
            archive = await context.request.get(BASE+'/api/primary-discounts/archive')
            data = await archive.json()
            check(archive.status==200 and data.get('editable') is False,'owner archive GET succeeds read-only')
            check(data.get('archived') is True and data.get('settings',{}).get('enabled') is False, 'saved staging settings are inactive while original snapshot remains')
            original_enabled=data.get('archive',{}).get('settings',{}).get('enabled')
            expected='Enabled (historical)' if original_enabled else 'Paused (historical)'
            check((await page.get_by_test_id('archive-original-policy-state').inner_text())==expected,'archive displays the original policy enabled/paused state')
            retired = await context.request.get(BASE+'/api/primary-discounts')
            check(retired.status==410 and (await retired.json()).get('archiveUrl')=='/admin/discount-archive','owner old endpoint returns410')
            error_text = await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            check(not errors,'no browser runtime errors')
        except Exception as exc:
            check(False,'browser execution: '+str(exc))
            await page.screenshot(path=str(ROOT/'test_reports/cutover_failure_iter42.jpeg'),quality=40,full_page=False)
        finally:
            if before:
                after = await (await context.request.get(BASE+'/api/state')).json()
                check(after==before,'exact public state and revision unchanged')
            check(not blocked,'zero attempted public business writes')
            logout = await context.request.post(BASE+'/api/admin-auth',data={'action':'logout'},headers={'Origin':BASE})
            check(logout.status==200,'own Admin session logged out')
            anonymous = await context.request.get(BASE+'/api/primary-discounts/archive')
            check(anonymous.status==403,'anonymous archive API denied403')
            await browser.close()
    (ROOT/'test_reports/discount_browser_iter42.json').write_text(json.dumps({'checks':checks,'runtime_errors':errors,'blocked_business_writes':blocked},indent=2))
    assert all(c['passed'] for c in checks)

if __name__=='__main__':
    asyncio.run(main())
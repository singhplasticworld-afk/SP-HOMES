"""Read-only public discount UI review; only auth and quote POSTs permitted."""
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

ROOT=Path('/app')
ISOLATED=bool(os.environ.get('DISCOUNT_FIXTURE_URL'))
BASE=os.environ.get('DISCOUNT_FIXTURE_URL',os.environ['preview_endpoint']).rstrip('/')

async def main():
    checks, errors, blocked = [], [], []
    def check(ok,name):
        checks.append({'name':name,'passed':bool(ok)})
        print(('PASS ' if ok else 'FAIL ')+name)
    creds=(ROOT/'memory/test_credentials.md').read_text()
    username=re.search(r'Username: (\S+)',creds).group(1)
    password=re.search(r'Password: (\S+)',creds).group(1)
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        context=await browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        if ISOLATED:
            name,value=os.environ['DISCOUNT_FIXTURE_COOKIE'].split('=',1)
            await context.add_cookies([{'name':name,'value':value,'url':BASE}])
        page=await context.new_page()
        page.on('pageerror',lambda e:errors.append(str(e)))
        async def guard(route):
            req=route.request
            if '/api/' in req.url and req.method not in ['GET','HEAD','OPTIONS'] and not any(x in req.url for x in ['/api/admin-auth','/api/discount-management/quote']):
                blocked.append(req.url)
                await route.abort()
            else:
                await route.continue_()
        await context.route('**/*',guard)
        async def hydrated():
            await page.wait_for_function('window.__VINEXT_HYDRATED_AT != null',timeout=45000)
        async def click(id):
            item=page.get_by_test_id(id)
            await item.scroll_into_view_if_needed()
            await item.click(force=True)
        async def section(index):
            if await page.get_by_test_id('discount-mobile-section').is_visible():
                await page.get_by_test_id('discount-mobile-section').select_option(index=index)
            else:
                await click(f'discount-tab-{index}')
        before=None
        try:
            await page.goto(BASE+'/admin',wait_until='networkidle')
            await hydrated()
            if not ISOLATED:
                await page.get_by_test_id('admin-login-username').fill(username)
                await page.get_by_test_id('admin-login-password').fill(password)
                async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as login_wait:
                    await click('admin-login-submit')
                login_response=await login_wait.value
                if login_response.status!=200:
                    raise RuntimeError('Public login HTTP '+str(login_response.status)+'; no retry permitted')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=45000)
            await hydrated()
            check(True,'Admin authenticated dashboard loads'+(' (isolated)' if ISOLATED else ''))
            before=await (await context.request.get(BASE+'/api/state')).json()
            check((ISOLATED or before['revision']==70) and before['state'].get('discountArchive') is not None,'expected revision and legacy archive retained')
            await click('dept-tab-sales')
            await click('sub-tab-discounts')
            await page.wait_for_url('**/admin/discount-management')
            await hydrated()
            await page.get_by_test_id('discount-management').wait_for()
            check(True,'mobile Sales → Discounts navigation succeeds')
            check(await page.get_by_test_id('discount-mobile-section').locator('option').count()==11,'all11 sections available on mobile')
            check('Inactive' in await page.get_by_test_id('discount-activation-badge').inner_text(),'engine visibly inactive')
            settings_response=await context.request.get(BASE+'/api/discount-management')
            settings=await settings_response.json()
            check(settings_response.status==200 and settings['settings']['enabled'] is False,'Admin settings read succeeds without activation')
            product=next(p for p in settings['products'] if p.get('dealerRate',0)>0 and p.get('colors') and p.get('pack',0)>0)
            for i in range(11):
                await section(i)
                check(await page.get_by_test_id('discount-heading').inner_text()!='',f'section{i} renders')
                check(not await page.evaluate('document.documentElement.scrollWidth>innerWidth'),f'section{i} fits390px')
            for i,kind in enumerate(['DD','SID','SKU','QD','FD'],1):
                await section(i)
                await click('discount-add-rule')
                await page.get_by_test_id('discount-rule-modal').wait_for()
                check(await page.get_by_test_id('rule-type').input_value()==kind,f'{kind} unsaved editor opens')
                await page.get_by_test_id('rule-name').fill('TEST_UNSAVED_'+kind)
                await page.get_by_test_id('rule-percent').fill('7.25')
                if kind in ['SID','SKU','QD']:
                    await page.get_by_test_id('rule-product').select_option(product['code'])
                    await page.wait_for_timeout(200)
                    check(await page.get_by_test_id('rule-product-preview').is_visible(),f'{kind} product master preview renders')
                if kind=='SKU':
                    await page.get_by_test_id('rule-colour').select_option(product['colors'][0])
                if kind=='QD':
                    await page.get_by_test_id('rule-threshold').fill('4')
                    check('5 BDL' in await page.get_by_test_id('first-eligible-bdl').inner_text(),'QD above4 displays first eligible5BDL')
                await click('rule-cancel')
                check(await page.get_by_test_id('discount-rule-modal').count()==0,f'{kind} editor cancels without saving')
            editable=settings['settings']['rules']
            if editable:
                await section(['DD','SID','SKU','QD','FD'].index(editable[0]['type'])+1)
                await click('edit-rule-'+editable[0]['id'])
                check(await page.get_by_test_id('rule-name').input_value()==editable[0]['name'],'existing rule edit prepopulates')
                await click('rule-cancel')
            else:
                print('NOT TESTED: edit existing rule; staging has no V2 rules and saving is forbidden')
            await section(6)
            await click('sim-calculate')
            await page.get_by_test_id('discount-error').wait_for()
            check('whole BDL' in await page.get_by_test_id('discount-error').inner_text(),'invalid simulator input produces server validation')
            if settings['distributors']:
                await page.get_by_test_id('sim-distributor').select_option(settings['distributors'][0]['id'])
            else:
                print('NOT TESTED: existing distributor simulation; no active distributor available')
            await page.get_by_test_id('sim-code-0').select_option(product['code'])
            await page.get_by_test_id('sim-colour-0').select_option(product['colors'][0])
            await page.get_by_test_id('sim-bdl-0').fill('2')
            async with page.expect_response(lambda r:'/api/discount-management/quote' in r.url and r.request.method=='POST') as quote_wait:
                await click('sim-calculate')
            quote=await quote_wait.value
            body=await quote.json()
            await page.get_by_test_id('sim-result').wait_for()
            check(quote.status==200 and body['lines'][0]['pcs']==2*product['pack'],'real server simulator calculates master product quantities')
            check(body['totals']['grossPaise']==round(product['dealerRate']*100)*2*product['pack'],'inactive configuration gives undiscounted master total')
            await page.get_by_test_id('sim-bdl-0').fill('0')
            await click('sim-calculate')
            await page.get_by_test_id('discount-error').wait_for()
            check(await page.get_by_test_id('sim-result').count()==0,'invalid recalculation clears stale successful result')
            await page.get_by_test_id('sim-bdl-0').fill('2')
            await click('sim-calculate')
            await page.get_by_test_id('sim-result').wait_for()
            await page.screenshot(path=str(ROOT/'test_reports/discount_mobile_iter43.jpeg'),quality=40,full_page=False)
            await page.set_viewport_size({'width':1920,'height':1080})
            await page.goto(BASE+'/admin',wait_until='networkidle')
            await hydrated()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await click('nav-group-sales')
            await click('nav-discounts')
            await page.wait_for_url('**/admin/discount-management')
            await hydrated()
            await page.get_by_test_id('discount-management').wait_for()
            check(True,'desktop Sales sidebar → Discounts navigation succeeds')
            check(await page.locator('[data-testid^="discount-tab-"]').count()==11,'desktop displays11 section tabs')
            await section(6)
            await page.screenshot(path=str(ROOT/'test_reports/discount_desktop_iter43.jpeg'),quality=40,full_page=False)
            await section(10)
            check('blocked' in await page.locator('body').inner_text(),'activation blocked warning present; no activation attempted')
            check(not errors,'no browser runtime errors')
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as exc:
            check(False,'execution: '+str(exc))
            await page.screenshot(path=str(ROOT/'test_reports/discount_failure_iter43.jpeg'),quality=40,full_page=False)
        finally:
            if before:
                after=await (await context.request.get(BASE+'/api/state')).json()
                check(before==after,'exact public business state and revision unchanged')
            check(not blocked,'zero public business writes attempted')
            logout=await context.request.post(BASE+'/api/admin-auth',data={'action':'logout'},headers={'Origin':BASE})
            check(logout.status==200,'own Admin session logged out')
            await browser.close()
    (ROOT/('test_reports/discount_fixture_browser_iter43.json' if ISOLATED else 'test_reports/discount_browser_iter43.json')).write_text(json.dumps({'checks':checks,'runtime_errors':errors,'blocked_business_writes':blocked},indent=2))
    assert all(c['passed'] for c in checks)

if __name__=='__main__':
    asyncio.run(main())
"""Real login forms and document navigations; all accounts/data are disposable, APIs NOT MOCKED."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

ROOT=Path('/app')
results=[]


async def main():
    base=os.environ['DASHBOARD_FIXTURE_URL'].rstrip('/')
    assert urlparse(base).hostname in ('127.0.0.1','localhost')
    password=os.environ['DASHBOARD_TEST_PASSWORD']
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROME_EXECUTABLE_PATH'],args=['--no-sandbox'])
        context=await browser.new_context(viewport={'width':390,'height':844})
        page=await context.new_page()
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))

        async def check(name,fn):
            try:
                await fn()
                results.append({'name':name,'passed':True})
                print('PASS '+name)
            except Exception as e:
                results.append({'name':name,'passed':False,'details':str(e)})
                print('FAIL '+name+' '+str(e))
                await page.screenshot(path=str(ROOT/'test_reports/dashboard_login_failure_iter62.jpeg'),quality=40,full_page=False)

        async def login(username,classic=False):
            await context.clear_cookies()
            await page.goto(base+'/sales-order'+('?view=classic' if classic else ''))
            await page.get_by_label('Login ID',exact=True).fill(username)
            await page.get_by_label('Password',exact=True).fill(password)
            await page.get_by_role('button',name='Login',exact=True).click(force=True)

        async def mapped():
            await login('test_a')
            await page.wait_for_url('**/distributor')
            await page.get_by_test_id('distributor-portal').wait_for()
            assert await page.get_by_test_id('portal-account-name').inner_text()=='TEST Buyer TEST_A'
            await page.get_by_test_id('portal-open-menu').click(force=True)
            await page.wait_for_timeout(400)
            await page.get_by_test_id('portal-nav-product-catalogue').click(force=True)
            assert await page.get_by_text('TEST Basket',exact=True).is_visible()
            await page.goto(base+'/')
            await page.wait_for_url('**/distributor')
            await page.get_by_test_id('distributor-portal').wait_for()
            await page.screenshot(path=str(ROOT/'test_reports/dashboard_login_mapped_390_iter62.jpeg'),quality=40,full_page=False)
        await check('mapped form login -> dashboard/catalogue; returning root -> portal',mapped)

        async def returning_bookmark():
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.goto(base+'/sales-order')
                await page.wait_for_url('**/distributor')
                await page.get_by_test_id('distributor-portal').wait_for()
                assert await page.get_by_test_id('portal-account-name').inner_text()=='TEST Buyer TEST_A'
                assert not await page.get_by_label('Login ID',exact=True).count()
                assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                await page.goto(base+'/sales-order?view=classic')
                await page.get_by_role('heading',name='Place your order',exact=True).wait_for()
                await page.wait_for_timeout(600)
                assert page.url==base+'/sales-order?view=classic','classic bookmark redirected/looped'
                assert not await page.get_by_label('Login ID',exact=True).count()
            await page.goto(base+'/distributor')
            await page.get_by_test_id('distributor-portal').wait_for()
            await page.screenshot(path=str(ROOT/'test_reports/dashboard_bookmark_320_iter63.jpeg'),quality=40,full_page=False)
            await page.set_viewport_size({'width':390,'height':844})
        await check('signed-in mapped bookmark -> portal390/320; classic bookmark stays without loop',returning_bookmark)

        async def layouts():
            for width,height in [(390,844),(320,667),(1920,1080)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(150)
                assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'{width}px overflow'
            await page.set_viewport_size({'width':390,'height':844})
        await check('mapped portal390/320/desktop no document overflow',layouts)

        async def unmapped():
            await login('test_unmapped')
            await page.wait_for_url('**/distributor')
            await page.get_by_test_id('portal-account-setup').wait_for()
            r=await context.request.get(base+'/api/distributor-portal')
            assert r.status==403 and (await r.json())['code']=='ACCOUNT_NOT_LINKED'
            assert not await page.get_by_test_id('distributor-portal').count()
            await page.goto(base+'/sales-order')
            await page.wait_for_url('**/distributor')
            await page.get_by_test_id('portal-account-setup').wait_for()
            r=await context.request.get(base+'/api/distributor-portal')
            assert r.status==403 and (await r.json())['code']=='ACCOUNT_NOT_LINKED'
            await page.goto(base+'/')
            await page.wait_for_url('**/distributor')
            await page.get_by_test_id('portal-account-setup').wait_for()
            for route,payload in [('/quote',{'cart':[]}),('/submit',{'lines':[]})]:
                response=await context.request.post(base+'/api/distributor-portal'+route,data=payload,headers={'Origin':base})
                assert response.status in (401,403)
            for width,height in [(390,844),(320,667),(1920,1080)]:
                await page.set_viewport_size({'width':width,'height':height})
                assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
                for tid in ['portal-original-order-link','portal-retry-dashboard']:
                    box=await page.get_by_test_id(tid).bounding_box()
                    assert box['height']>=44 and box['width']>=44,(width,tid,box)
            await page.set_viewport_size({'width':390,'height':844})
            await page.screenshot(path=str(ROOT/'test_reports/dashboard_login_setup_390_iter62.jpeg'),quality=40,full_page=False)
            await page.get_by_test_id('portal-original-order-link').click(force=True)
            await page.wait_for_url('**/sales-order?view=classic')
            await page.get_by_role('heading',name='Place your order',exact=True).wait_for()
            await page.wait_for_timeout(600)
            assert page.url==base+'/sales-order?view=classic','unmapped classic link looped'
            assert not await page.get_by_label('Login ID',exact=True).count()
            await page.get_by_test_id('distributor-open-dashboard').click(force=True)
            await page.get_by_test_id('portal-account-setup').wait_for()
            r=await context.request.post(base+'/__TEST__/map')
            assert r.status==200, 'fixture mapping failed '+str(r.status)
            await page.get_by_test_id('portal-retry-dashboard').click(force=True)
            await page.get_by_test_id('distributor-portal').wait_for()
            assert await page.get_by_test_id('portal-account-name').inner_text()=='TEST Buyer TEST_UNMAPPED'
        await check('unmapped403 setup, denied quote/submit, original form session retained, fixture mapping retry',unmapped)

        async def classic():
            await login('test_a',True)
            await page.get_by_role('heading',name='Place your order',exact=True).wait_for()
            assert urlparse(page.url).path=='/sales-order' and 'view=classic' in page.url
            for width,height in [(390,844),(320,667),(1920,1080)]:
                await page.set_viewport_size({'width':width,'height':height})
                assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'classic {width}px overflow'
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('distributor-open-dashboard').click(force=True)
            await page.get_by_test_id('distributor-portal').wait_for()
        await check('explicit classic login stays old form and dashboard link works',classic)

        async def logout():
            old=await context.cookies()
            session=next(c for c in old if c['name']=='sp_distributor')
            await page.get_by_test_id('portal-open-menu').click(force=True)
            await page.wait_for_timeout(400)
            await page.get_by_test_id('portal-logout').click(force=True)
            await page.wait_for_url('**/sales-order')
            await page.get_by_label('Login ID',exact=True).wait_for()
            response=await context.request.get(base+'/api/distributor-portal',headers={'Cookie':session['name']+'='+session['value']})
            assert response.status==401
            await page.goto(base+'/distributor')
            await page.get_by_test_id('portal-login-link').wait_for()
            assert not await page.get_by_test_id('distributor-portal').count()
            assert 'TEST Buyer' not in await page.locator('body').inner_text()
        await check('logout revokes old cookie and anonymous gate leaks no private data',logout)

        async def guarded():
            for username,message in [('test_inactive','Account disabled'),('test_pending','Awaiting SP HOMES approval')]:
                await login(username)
                await page.get_by_role('alert').filter(has_text=message).wait_for()
                assert urlparse(page.url).path=='/sales-order'
                r=await context.request.get(base+'/api/distributor-portal')
                assert r.status==401
                await page.goto(base+'/distributor')
                await page.get_by_test_id('portal-login-link').wait_for()
                assert not await page.get_by_test_id('distributor-portal').count()
                assert 'TEST Buyer' not in await page.locator('body').inner_text()
        await check('disabled/pending form login remains guarded without session',guarded)
        assert not errors,errors
        await context.close()
        await browser.close()
    (ROOT/'test_reports/dashboard_login_browser_iter62.json').write_text(json.dumps(results,indent=2))
    assert all(r['passed'] for r in results),results


asyncio.run(main())
# Independent touch/keyboard verification; public forms stay unsaved and business writes are blocked.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')
RUN = os.environ.get('SELECT_RETEST_RUN', '1')

async def main():
    fixture = bool(os.environ.get('SELECT_FIXTURE_URL'))
    base = os.environ.get('SELECT_FIXTURE_URL',os.environ['preview_endpoint']).rstrip('/')
    checks, failures, metrics, runtime, writes = {}, [], [], [], []
    network, pending = [], []
    async def response_record(response):
        req = response.request
        if req.resource_type == 'script' or response.status >= 400:
            item = {'url':response.url,'status':response.status,'content_type':response.headers.get('content-type'),'resource_type':req.resource_type}
            if response.status >= 400:
                try:
                    item['body'] = await response.text()
                except Exception as error:
                    item['body_error'] = str(error)
            network.append(item)
    def instrument(page):
        page.on('response',lambda response:pending.append(asyncio.create_task(response_record(response))))
        page.on('requestfailed',lambda req:network.append({'url':req.url,'failure':req.failure,'resource_type':req.resource_type}))
        page.on('pageerror',lambda error:runtime.append(str(error)))
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        if not ok:
            failures.append(name)

    async with async_playwright() as p:
        browser = await p.chromium.launch()
        contexts = []
        session = None
        before = None
        async def protect(route):
            req = route.request
            if '/api/' in req.url and req.method not in ['GET', 'HEAD', 'OPTIONS'] and '/api/admin-auth' not in req.url:
                writes.append({'method': req.method, 'url': req.url})
                await route.abort()
            else:
                await route.continue_()

        async def click(page, tid):
            el = page.get_by_test_id(tid)
            await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            if await page.evaluate('navigator.maxTouchPoints>0'):
                await el.tap(force=True)
            else:
                await el.click(force=True)

        async def open_picker(page, el):
            await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            if await page.evaluate('navigator.maxTouchPoints>0'):
                await el.tap(force=True)
            else:
                await el.click(force=True)
            await page.get_by_test_id('searchable-select-dialog').wait_for()
            await page.wait_for_timeout(250)

        async def geometry(page, label):
            m = await page.get_by_test_id('searchable-select-dialog').evaluate('''e=>{
                const r=e.getBoundingClientRect(), input=e.querySelector('input').getBoundingClientRect(),
                list=e.querySelector('[data-testid="searchable-select-results"]').getBoundingClientRect(),
                rows=[...e.querySelectorAll('[role="option"]')].map(x=>{const b=x.getBoundingClientRect();return {top:b.top,bottom:b.bottom,height:b.height,width:b.width}}),
                v=visualViewport;
                return {dialog:{top:r.top,bottom:r.bottom,left:r.left,right:r.right},input:{top:input.top,bottom:input.bottom},list:{top:list.top,bottom:list.bottom,height:list.height},rows,
                viewport:{top:v.offsetTop,height:v.height,width:innerWidth},overflow:document.documentElement.scrollWidth>innerWidth,
                inputFocused:document.activeElement===e.querySelector('input')};}''')
            m['label'] = label
            metrics.append(m)
            d, v = m['dialog'], m['viewport']
            check(label+' top anchored and sheet in visual viewport', abs(d['top'] - v['top'] - 8) <= 1 and d['bottom'] <= v['top']+v['height']+1)
            check(label+' results above search and visible', m['list']['bottom'] <= m['input']['top'] and m['list']['height'] >= 44 and m['list']['top'] >= v['top'])
            check(label+' no horizontal overflow', not m['overflow'] and d['left'] >= 0 and d['right'] <= v['width']+1)
            check(label+' option targets at least 44px', bool(m['rows']) and all(r['height'] >= 44 and r['width'] >= 44 for r in m['rows']))
            check(label+' at least one complete option visible within results', any(r['top'] >= m['list']['top']-1 and r['bottom'] <= min(m['list']['bottom'],v['top']+v['height'])+1 for r in m['rows']))
            return m

        async def simulated_keyboard(page, height, top=0):
            # SYNTHETIC visualViewport dimensions only: no OS keyboard is created by Playwright.
            await page.evaluate('''({height,top})=>{
                Object.defineProperty(visualViewport,'height',{configurable:true,value:height});
                Object.defineProperty(visualViewport,'offsetTop',{configurable:true,value:top});
                visualViewport.dispatchEvent(new Event('resize'));
                visualViewport.dispatchEvent(new Event('scroll'));
            }''', {'height':height, 'top':top})
            await page.wait_for_timeout(250)

        async def reset_keyboard(page):
            await page.evaluate('''()=>{delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'));}''')
            await page.wait_for_timeout(200)

        try:
            for width, height in [(390,844),(320,667)]:
                tag = str(width)+'x'+str(height)
                ctx = await browser.new_context(viewport={'width':width,'height':height},is_mobile=True,has_touch=True,device_scale_factor=3,**({'storage_state':session} if session else {}))
                contexts.append(ctx)
                ctx.on('page',instrument)
                if fixture and not session:
                    name,value=os.environ['SELECT_ADMIN_COOKIE'].split('=',1)
                    await ctx.add_cookies([{'name':name,'value':value,'url':base}])
                await ctx.route('**/api/**',protect)
                page = await ctx.new_page()
                page.set_default_timeout(20000)
                await page.goto(base+'/admin',wait_until='domcontentloaded')
                if not session and not fixture:
                    await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                    await page.wait_for_timeout(3500)
                    creds = Path('/app/memory/test_credentials.md').read_text()
                    await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',creds,re.M).group(1))
                    await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',creds,re.M).group(1))
                    await click(page,'admin-login-submit')
                await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
                await page.wait_for_timeout(1000)
                if not session:
                    session = await ctx.storage_state()
                    response = await page.request.get(base+'/api/state')
                    check('authenticated business state readable',response.status==200)
                    before = await response.json()
                check(tag+' mobile coarse pointer and touch',await page.evaluate('matchMedia("(pointer:coarse)").matches && navigator.maxTouchPoints>0'))
                await click(page,'dept-tab-sales')
                await click(page,'sub-tab-orders')
                await click(page,'add-order-button')
                modal = page.locator('.modal')
                distributor = modal.get_by_test_id('active-distributor-select')
                await page.wait_for_function('''()=>[...document.querySelectorAll('.modal select')].some(e=>[...e.options].some(o=>o.value==='manual'))''')
                choices = await distributor.locator('option').evaluate_all('(es)=>es.filter(e=>e.value).map(e=>({value:e.value,label:e.label}))')
                await open_picker(page,distributor)
                check(tag+' distributor no input autofocus',not await page.get_by_test_id('searchable-select-input').evaluate('(e)=>e===document.activeElement'))
                await geometry(page,tag+' distributor opened')
                if True:  # Retain immediate Escape/Tab regression assertions on public touch contexts too.
                    await page.keyboard.press('Escape')
                    check(tag+' mobile Escape closes immediately after opening',await page.get_by_test_id('searchable-select-dialog').count()==0)
                    if await page.get_by_test_id('searchable-select-dialog').count():
                        await click(page,'searchable-select-close')
                    await open_picker(page,distributor)
                    await page.keyboard.press('Tab')
                    check(tag+' mobile first Tab enters dialog',await page.get_by_test_id('searchable-select-dialog').evaluate('(e)=>e.contains(document.activeElement)'))
                    await click(page,'searchable-select-close')
                    await open_picker(page,distributor)
                text = 'distributor alpha' if fixture else 'manual'
                await click(page,'searchable-select-input')
                await page.get_by_test_id('searchable-select-input').press_sequentially(text,delay=35)
                check(tag+' tapping Search focuses and filters',await page.get_by_test_id('searchable-select-input').evaluate('(e)=>e===document.activeElement') and await page.get_by_test_id('searchable-select-count').inner_text()=='1 match')
                await geometry(page,tag+' distributor typed')
                await simulated_keyboard(page,360 if width==390 else 300)
                await geometry(page,tag+' distributor simulated keyboard')
                await page.screenshot(path=str(OUT/('select_keyboard_'+tag+'_iter35_run'+RUN+'.jpg')),quality=40,full_page=False)
                await click(page,'searchable-select-option-0')
                if fixture:
                    check(tag+' real distributor controlled change and billing dependency',await distributor.input_value()=='TEST_DIST_ALPHA' and await modal.get_by_test_id('distributor-billing-address').input_value()=='TEST City Alpha' and await modal.get_by_label('Party / Distributor',exact=True).count()==0)
                    await reset_keyboard(page)
                    await open_picker(page,distributor)
                    await click(page,'searchable-select-input')
                    await page.get_by_test_id('searchable-select-input').fill('manual')
                    await click(page,'searchable-select-option-0')
                check(tag+' selection changes controlled distributor and dependent party field',await distributor.input_value()=='manual' and await modal.get_by_label('Party / Distributor',exact=True).is_visible())
                await reset_keyboard(page)
                await modal.get_by_label('Party / Distributor',exact=True).fill('TEST_UNSAVED_MOBILE34')
                sku = page.get_by_test_id('admin-order-sku')
                await open_picker(page,sku)
                check(tag+' SKU no input autofocus',not await page.get_by_test_id('searchable-select-input').evaluate('(e)=>e===document.activeElement'))
                await geometry(page,tag+' SKU opened')
                await click(page,'searchable-select-input')
                await page.get_by_test_id('searchable-select-input').press_sequentially('310',delay=35)
                await simulated_keyboard(page,360 if width==390 else 300,30)
                await geometry(page,tag+' SKU simulated offset keyboard')
                option = page.get_by_test_id('searchable-select-option-0')
                sku_text = await option.inner_text()
                await click(page,'searchable-select-option-0')
                await reset_keyboard(page)
                check(tag+' SKU controlled change and original party draft preserved',bool(await sku.input_value()) and await modal.get_by_label('Party / Distributor',exact=True).input_value()=='TEST_UNSAVED_MOBILE34')
                await open_picker(page,distributor)
                await click(page,'searchable-select-input')
                await page.get_by_test_id('searchable-select-input').fill('NONEXISTENT_TEST34')
                check(tag+' no matches message',await page.get_by_test_id('searchable-select-count').inner_text()=='No matching options')
                await page.keyboard.press('Escape')
                check(tag+' Escape preserves distributor and SKU draft',await distributor.input_value()=='manual' and bool(await sku.input_value()) and await modal.get_by_label('Party / Distributor',exact=True).input_value()=='TEST_UNSAVED_MOBILE34')
                await modal.locator('.modalTitle').get_by_role('button',name='Close',exact=True).click(force=True)
                await click(page,'dept-tab-godown')
                await click(page,'sub-tab-stock-taking')
                report_sku=page.get_by_test_id('stock-report-sku')
                if await report_sku.is_enabled():
                    await open_picker(page,report_sku)
                    check(tag+' optional Clear is available',await page.get_by_test_id('searchable-select-clear').count()==1)
                    await click(page,'searchable-select-input')
                    await page.get_by_test_id('searchable-select-input').fill('310')
                    await click(page,'searchable-select-option-0')
                    check(tag+' report SKU selection updates preview',bool(await report_sku.input_value()) and await page.get_by_test_id('stock-report-preview-help').is_visible())
                    await open_picker(page,report_sku)
                    await click(page,'searchable-select-clear')
                    check(tag+' optional Clear updates value',await report_sku.input_value()=='')
                if fixture:
                    check(tag+' fixture contains two real distributor accounts',len(choices)==3)
                else:
                    check(tag+' public only manual distributor available',len(choices)==1 and choices[0]['value']=='manual')
                error_text = await page.evaluate('''() => {
                    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                    return errorElements.map(el => el.textContent).join(", ");
                }''')
                print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')

            ctx = await browser.new_context(viewport={'width':1920,'height':1080},storage_state=session)
            contexts.append(ctx)
            ctx.on('page',instrument)
            await ctx.route('**/api/**',protect)
            page = await ctx.new_page()
            await page.goto(base+'/admin',wait_until='domcontentloaded')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            role = page.get_by_test_id('role-view-select')
            await open_picker(page,role)
            check('desktop click autofocuses Search',await page.get_by_test_id('searchable-select-input').evaluate('(e)=>e===document.activeElement'))
            await page.get_by_test_id('searchable-select-input').fill('god')
            await page.keyboard.press('Enter')
            check('desktop Enter selects controlled role and restores focus',await role.input_value()=='Godown' and await role.evaluate('(e)=>e===document.activeElement'))
            await role.focus()
            await page.keyboard.press('a')
            check('desktop typing opens and seeds focused Search',await page.get_by_test_id('searchable-select-input').input_value()=='a' and await page.get_by_test_id('searchable-select-input').evaluate('(e)=>e===document.activeElement'))
            await page.keyboard.press('Escape')
            await role.focus()
            await page.keyboard.press('ArrowDown')
            check('desktop Arrow opens focused Search',await page.get_by_test_id('searchable-select-input').evaluate('(e)=>e===document.activeElement'))
            await page.get_by_test_id('searchable-select-input').fill('')
            expected=await page.get_by_test_id('searchable-select-option-1').inner_text()
            await page.keyboard.press('ArrowDown')
            await page.keyboard.press('Enter')
            check('desktop Arrow/Enter picks highlighted role',await role.input_value()==expected.replace('Selected','').strip())
            await open_picker(page,role)
            await page.get_by_test_id('searchable-select-close').focus()
            await page.keyboard.press('Shift+Tab')
            check('desktop Shift Tab stays trapped',await page.get_by_test_id('searchable-select-dialog').evaluate('(e)=>e.contains(document.activeElement)'))
            await page.keyboard.press('Tab')
            check('desktop Tab wraps to close',await page.get_by_test_id('searchable-select-close').evaluate('(e)=>e===document.activeElement'))
            await page.keyboard.press('Escape')
            check('desktop Escape closes and restores trigger focus',await page.get_by_test_id('searchable-select-dialog').count()==0 and await role.evaluate('(e)=>e===document.activeElement'))
            await role.select_option('Admin')
            check('desktop native programmatic selection preserved',await role.input_value()=='Admin')
            after = await (await page.request.get(base+'/api/state')).json()
            check('exact public state and revision unchanged',before==after)
            check('zero attempted public business writes',not writes)
            check('no uncaught browser runtime errors',not runtime)
        except Exception as e:
            failures.append(str(e))
            print('FAIL '+str(e),flush=True)
            if 'page' in locals():
                await page.screenshot(path=str(OUT/('select_failure_iter35_run'+RUN+'.jpg')),quality=40,full_page=False)
        finally:
            if contexts:  # Also revoke this browser's session when hydration fails before storage_state is captured.
                response = await contexts[0].request.post(base+'/api/admin-auth',headers={'Origin':base},data={'action':'logout'})
                check('own admin session logged out',response.status==200)
            for ctx in contexts:
                await ctx.close()
            if pending:
                await asyncio.gather(*pending,return_exceptions=True)
            await browser.close()
            (OUT/('select_public_iter35_run'+RUN+'.json')).write_text(json.dumps({'checks':checks,'failures':failures,'metrics':metrics,'runtime_errors':runtime,'network':network,'attempted_business_writes':writes,'limitations':['Chromium mobile/touch emulation, not physical iPhone','Keyboard visualViewport dimensions are SYNTHETIC; OS keyboard not tested','Public distributor choices may contain only manual entry; see check results']},indent=2))
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
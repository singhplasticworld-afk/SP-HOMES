"""Actual primary page and Worker/D1; deliberate transport faults are MOCKED in disposable fixture only."""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/app/test_reports')

async def main():
    base = os.environ['ORDER_FIXTURE_URL'].rstrip('/')
    assert '/__' not in base and '127.0.0.1' in base, 'Disposable fixture only'
    checks, captures, console, errors = [], [], [], []

    async def check(name, fn):
        try:
            await fn()
            checks.append({'name':name,'passed':True})
            print('PASS '+name, flush=True)
        except Exception as e:
            checks.append({'name':name,'passed':False,'detail':str(e)})
            print('FAIL '+name+': '+str(e), flush=True)

    async with async_playwright() as p:
        for engine, mobile in [('webkit',True),('chromium',True),('chromium',False)]:
            label = engine+('-phone' if mobile else '-desktop')
            browser = None
            try:
                browser = await getattr(p,engine).launch()
                device = p.devices['iPhone 13' if engine=='webkit' else 'Pixel 7'] if mobile else {}
                context = await browser.new_context(viewport={'width':390 if mobile else 1280,'height':844},is_mobile=mobile,has_touch=mobile,ignore_https_errors=True,**({'user_agent':device['user_agent'],'device_scale_factor':device['device_scale_factor']} if mobile else {}))
                page = await context.new_page()
                page.on('console',lambda m: console.append({'type':m.type,'text':m.text}))
                page.on('pageerror',lambda e: errors.append(str(e)))
                page.on('request',lambda r: captures.append({'method':r.method,'payload':r.post_data}) if r.method=='POST' and r.url.endswith('/api/distributor-order') else None)

                async def config(active=False,rate=318):
                    r=await context.request.post(base+'/__test_config',data={'active':active,'rate':rate})
                    assert r.status==200

                async def login():
                    await config()
                    await page.goto(base+'/sales-order')
                    await page.get_by_label('Login ID',exact=True).fill('test_a')
                    await page.get_by_label('Password',exact=True).fill(os.environ['ORDER_FIXTURE_PASSWORD'])
                    await page.get_by_role('button',name='Login',exact=True).click(force=True)
                    await page.get_by_test_id('distributor-order-sku').wait_for()

                async def add(multi=False):
                    await page.get_by_test_id('distributor-order-sku').select_option('TEST_318')
                    await page.get_by_test_id('distributor-order-quantity-0').fill('20')
                    await page.get_by_test_id('distributor-order-quantity-1').fill('21' if not multi else '10')
                    await page.get_by_test_id('distributor-order-add-product').click(force=True)
                    if multi:
                        await page.get_by_test_id('distributor-order-sku').select_option('TEST_OTHER')
                        await page.get_by_test_id('distributor-order-quantity-0').fill('11')
                        await page.get_by_test_id('distributor-order-add-product').click(force=True)
                    await expect(page.get_by_test_id('sales-order-submit')).to_be_enabled()
                    await expect(page.get_by_test_id('sales-order-total-bundles')).to_have_text('41 BDL')
                    await expect(page.get_by_test_id('sales-order-total-pieces')).to_have_text('1,025 PCS')

                async def fresh(active=False):
                    await page.unroute('**/api/distributor-order*')
                    await page.unroute('**/api/discount-management/quote')
                    await config(active)
                    await page.goto(base+'/sales-order')
                    await page.get_by_test_id('distributor-order-sku').wait_for()
                    await expect(page.get_by_test_id('sales-order-retry-catalogue')).to_have_count(0)

                async def submit():
                    el=page.get_by_test_id('sales-order-submit')
                    await el.scroll_into_view_if_needed()
                    await el.click(force=True)

                async def receipt():
                    await expect(page.get_by_test_id('sales-order-confirmation')).to_be_visible()
                    return await page.get_by_test_id('sales-order-confirmed-reference').inner_text()

                async def state():
                    r=await context.request.get(base+'/api/state',headers={'Cookie':os.environ['ORDER_FIXTURE_ADMIN']})
                    assert r.status==200
                    return (await r.json())['state']

                async def happy():
                    await login()
                    for multi in [False,True]:
                        if multi:
                            await fresh()
                        await add(multi)
                        start=len(captures)
                        async with page.expect_response(lambda r:r.url.endswith('/api/distributor-order') and r.request.method=='POST') as pending:
                            await submit()
                        r=await pending.value
                        d=await r.json()
                        captures.append({'engine':label,'status':r.status,'response':d})
                        assert r.status==200
                        assert sum(x['grossPaise'] for x in d['lines'])==32595000
                        if not multi:
                            assert [sum(x[k] for x in d['lines']) for k in ['basicPaise','taxPaise']]==[27622881,4972119]
                        ref=await receipt()
                        assert ref==d['ref']
                        assert len([x for x in captures[start:] if x.get('method')=='POST'])==1
                        assert len([x for x in (await state())['orders'] if x['ref']==ref])==(3 if multi else 2)
                        pdf=await context.request.get(base+await page.get_by_test_id('sales-order-commercial-pdf').get_attribute('href'))
                        assert pdf.status==200 and (await pdf.body()).startswith(b'%PDF-')
                        await page.reload()
                        await expect(page.get_by_role('heading',name='My Orders',exact=True)).to_be_visible()
                        assert ref in await page.locator('body').inner_text()
                    await page.screenshot(path=str(OUT/(label+'_order_iter46.jpeg')),quality=40,full_page=False)

                await check(label+' actual login single/multi SKU 41BDL receipt PDF persisted history',happy)
                if mobile:
                    for mode in ['plain503','html503','network','committed-html503']:
                        async def fault(mode=mode):
                            await fresh()
                            await add()
                            before=(await state())['lastSalesOrderSerial']
                            attempts=[]
                            async def intercept(route):
                                if route.request.method!='POST':
                                    await route.continue_()
                                    return
                                attempts.append(route.request.post_data_json)
                                if len(attempts)>1:
                                    await route.continue_()
                                elif mode=='network':
                                    await route.abort('failed')
                                else:
                                    if mode=='committed-html503':
                                        actual=await route.fetch()
                                        assert actual.status==200
                                    await route.fulfill(status=503,content_type='text/plain' if mode=='plain503' else 'text/html',body='Preview unavailable' if mode=='plain503' else '<html>Unavailable</html>')
                            await page.route('**/api/distributor-order*',intercept)
                            await submit()
                            if mode=='committed-html503':
                                ref=await receipt()
                            else:
                                await expect(page.get_by_test_id('sales-order-submit-error')).to_contain_text('could not confirm')
                                await expect(page.get_by_test_id('sales-order-submit')).to_be_enabled()
                                await expect(page.get_by_test_id('sales-order-total-bundles')).to_have_text('41 BDL')
                                assert 'The string did not match' not in await page.locator('body').inner_text()
                                assert len((await state())['orders'])>0
                                await submit()
                                ref=await receipt()
                                assert attempts[0]['requestId']==attempts[1]['requestId']
                                assert attempts[0]['lines']==attempts[1]['lines']
                            s=await state()
                            assert s['lastSalesOrderSerial']==before+1
                            assert len([x for x in s['orders'] if x['ref']==ref])==2
                            captures.append({'engine':label,'fault':mode,'attempts':attempts,'ref':ref})
                        await check('transport '+mode+' cart retry reconciliation',fault)

                    async def repeated():
                        await fresh()
                        await add()
                        before=(await state())['lastSalesOrderSerial']
                        start=len(captures)
                        await page.get_by_test_id('sales-order-submit').evaluate('(el)=>{el.click();el.click();el.click()}')
                        await receipt()
                        assert len([x for x in captures[start:] if x.get('method')=='POST'])==1
                        assert (await state())['lastSalesOrderSerial']==before+1
                    await check('three immediate clicks send one POST',repeated)

                    async def stale_catalogue():
                        await fresh()
                        await add()
                        fail_get=True
                        first=True
                        async def intercept(route):
                            nonlocal first
                            if route.request.method=='POST' and first:
                                first=False
                                await route.fulfill(status=400,content_type='application/json',body=json.dumps({'error':'Order pricing changed. Refresh the order form and confirm the current price.'}))
                            elif route.request.method=='GET' and fail_get:
                                await route.fulfill(status=503,content_type='text/plain',body='Unavailable')
                            else:
                                await route.continue_()
                        await page.route('**/api/distributor-order*',intercept)
                        await submit()
                        await expect(page.get_by_test_id('sales-order-retry-catalogue')).to_be_visible()
                        await expect(page.get_by_test_id('sales-order-submit')).to_be_disabled()
                        await expect(page.get_by_test_id('sales-order-total-bundles')).to_have_text('41 BDL')
                        fail_get=False
                        await page.get_by_test_id('sales-order-retry-catalogue').click(force=True)
                        await expect(page.get_by_test_id('sales-order-submit')).to_be_enabled()
                        await submit()
                        await receipt()
                    await check('stale pricing cached catalogue failure visible retry restores cart',stale_catalogue)

                    async def active_quote():
                        await fresh(True)
                        fail_quote=True
                        async def intercept(route):
                            if fail_quote:
                                await route.fulfill(status=503,content_type='text/html',body='<html>Unavailable</html>')
                            else:
                                await route.continue_()
                        await page.route('**/api/discount-management/quote',intercept)
                        await page.get_by_test_id('distributor-order-sku').select_option('TEST_318')
                        await page.get_by_test_id('distributor-order-quantity-0').fill('20')
                        await page.get_by_test_id('distributor-order-quantity-1').fill('21')
                        await page.get_by_test_id('distributor-order-add-product').click(force=True)
                        await expect(page.get_by_test_id('sales-order-retry-quote')).to_be_visible()
                        await expect(page.get_by_test_id('sales-order-submit')).to_be_disabled()
                        fail_quote=False
                        await page.get_by_test_id('sales-order-retry-quote').click(force=True)
                        await expect(page.get_by_test_id('sales-order-submit')).to_be_enabled()
                        async with page.expect_response(lambda r:r.url.endswith('/api/distributor-order') and r.request.method=='POST') as pending:
                            await submit()
                        d=await (await pending.value).json()
                        await receipt()
                        assert all(x['discountV2']['dd']==10 and x['discountV2']['sid']==3 and x['discountV2']['qd']==5 for x in d['lines'])
                        assert [x['discountV2']['sku'] for x in d['lines']]==[2,0]
                        assert all('freight' not in x['discountV2'] for x in d['lines'])
                    await check('active V2 quote failure retry saves DD SID SKU QD only',active_quote)

                    async def actual_master_change():
                        await fresh()
                        await add()
                        await config(False,319)
                        before=(await state())['lastSalesOrderSerial']
                        await submit()
                        await expect(page.get_by_test_id('sales-order-submit-error')).to_be_visible()
                        await page.get_by_test_id('sales-order-submit-error').scroll_into_view_if_needed()
                        await page.screenshot(path=str(OUT/(label+'_stale_rate_iter46.jpeg')),quality=40,full_page=False)
                        assert (await state())['lastSalesOrderSerial']==before, 'Rejected stale-rate order must not consume a serial'
                        if await page.get_by_test_id('sales-order-retry-catalogue').count():
                            await page.get_by_test_id('sales-order-retry-catalogue').click(force=True)
                        await expect(page.get_by_test_id('sales-order-total-bundles')).to_have_text('41 BDL')
                        await expect(page.get_by_text('₹3,26,975.00',exact=True).first).to_be_visible()
                        await expect(page.get_by_test_id('sales-order-submit')).to_be_enabled()
                        async with page.expect_response(lambda r:r.url.endswith('/api/distributor-order') and r.request.method=='POST') as pending:
                            await submit()
                        saved=await (await pending.value).json()
                        assert sum(line['grossPaise'] for line in saved['lines'])==32697500
                        ref=await receipt()
                        assert any(x['ref']==ref for x in (await state())['orders'])
                    await check('actual dealer rate change offers in-place catalogue recovery',actual_master_change)

                error_text = await page.evaluate("""() => {
                    const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                    return errorElements.map(el => el.textContent).join(", ");
                }""")
                print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            except Exception as e:
                checks.append({'name':label+' setup','passed':False,'detail':str(e)})
                print('FAIL '+label+' setup: '+str(e),flush=True)
            finally:
                if browser:
                    await browser.close()
    (OUT/'primary_submit_browser_iter46.json').write_text(json.dumps({'checks':checks,'requests_responses':captures,'console':console,'uncaught_errors':errors,'scope':'Real actual page and Worker/D1; fault transport responses MOCKED only inside disposable fixture; no public orders; emulation not physical Safari'},indent=2))
    if any(not x['passed'] for x in checks) or errors:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
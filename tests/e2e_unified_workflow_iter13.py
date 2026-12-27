# Real multi-SKU React/D1 workflow; order wrappers use a payload-inspection callback, not a saved-order API.
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/app/test_reports')

async def main():
    checks, failures, errors = {}, [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 390, 'height': 844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        cookie = os.environ['SKU_FIXTURE_COOKIE'].split('=', 1)
        base = os.environ['SKU_FIXTURE_URL']
        await page.context.add_cookies([{'name': cookie[0], 'value': cookie[1], 'url': base}])
        def check(name, ok):
            checks[name] = bool(ok)
            print(('PASS ' if ok else 'FAIL ') + name)
            if not ok:
                failures.append(name)
        async def click(test_id):
            await page.get_by_test_id(test_id).evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await page.get_by_test_id(test_id).click(force=True)
        async def settled():
            await expect(page.get_by_test_id('stock-report-notice')).to_be_visible(timeout=15000)
        async def counts(values):
            for i, (bdl, loose) in enumerate(values):
                await page.get_by_test_id(f'stock-count-bdl-{i}').fill(bdl)
                await page.get_by_test_id(f'stock-count-loose-{i}').fill(loose)
        async def api():
            return await page.evaluate("async()=>await (await fetch('/api/state')).json()")
        async def layout(name):
            for width in [320, 390, 1920]:
                await page.set_viewport_size({'width': width, 'height': 1080 if width == 1920 else 844})
                check(f'{name} document no overflow {width}', await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            await page.set_viewport_size({'width': 390, 'height': 844})
        try:
            await page.goto(base)
            await page.get_by_test_id('stock-report-page').wait_for()
            before = (await api())['state']
            await page.get_by_test_id('stock-report-date').fill('2024-02-29')
            await page.get_by_test_id('stock-report-sku').select_option('TEST_A')
            check('report preview finished stock15 loose999 excluded', await page.get_by_test_id('stock-count-closing-0').inner_text() == '1 BDL + 5 PCS')
            check('report preview inputs read-only', await page.get_by_test_id('stock-count-bdl-0').get_attribute('readonly') is not None)
            await click('stock-report-capture')
            check('capture pending inputs and cancel locked', await page.get_by_test_id('stock-report-sku').is_disabled() and await page.get_by_test_id('stock-report-cancel-sku').is_disabled())
            await settled()
            check('blank counts cannot add or complete', await page.get_by_test_id('stock-report-add-sku').is_disabled() and await page.get_by_test_id('stock-report-complete').is_disabled())
            await counts([('1','2'),('0','4'),('0','5')])
            check('colour shortage and excess immediate', await page.get_by_test_id('stock-count-variance-0').inner_text() == '-3 PCS' and await page.get_by_test_id('stock-count-variance-1').inner_text() == '+4 PCS')
            page.once('dialog', lambda d: d.dismiss())
            check('dirty event navigation cancelled', await page.evaluate('window.dispatchEvent(new Event("sp-before-page-change",{cancelable:true}))') is False)
            page.once('dialog', lambda d: d.dismiss())
            try:
                await page.reload(wait_until='domcontentloaded', timeout=3000)
            except Exception:
                pass
            check('browser unload cancel retains counts', await page.get_by_test_id('stock-count-loose-0').input_value() == '2')
            await click('stock-report-add-sku')
            check('report add pending button disabled', await page.get_by_test_id('stock-report-add-sku').is_disabled())
            await settled()
            check('first SKU cart added entry cleared', await page.get_by_test_id('stock-report-item-count').inner_text() == '1 SKU added' and await page.get_by_test_id('stock-report-sku').input_value() == '')
            first = next(t for t in (await api())['state']['stockTakes'] if t.get('mode') == 'sku-report')
            capture = first['skus'][0]['capturedAt']
            await page.get_by_test_id('stock-report-sku').select_option('TEST_B')
            check('pending selected SKU blocks complete and export', await page.get_by_test_id('stock-report-complete').is_disabled() and await page.get_by_test_id('stock-report-export').is_disabled())
            await click('stock-report-capture')
            await settled()
            await counts([('1','0')])
            check('summary excludes staged SKU', await page.get_by_test_id('stock-report-total-shortage').inner_text() == '3' and await page.get_by_test_id('stock-report-total-excess').inner_text() == '4')
            await click('stock-report-add-sku')
            await settled()
            check('two SKU combined summary', await page.get_by_test_id('stock-report-item-count').inner_text() == '2 SKUs added' and await page.get_by_test_id('stock-report-total-excess').inner_text() == '24')
            await page.reload()
            await page.get_by_test_id('stock-report-item-1').wait_for()
            check('saved two SKUs survive reload', await page.get_by_test_id('stock-report-item-count').inner_text() == '2 SKUs added')
            await click('stock-report-edit-0')
            check('editing own counts restored', await page.get_by_test_id('stock-count-bdl-0').input_value() == '1' and await page.get_by_test_id('stock-count-loose-0').input_value() == '2')
            await page.get_by_test_id('stock-count-loose-0').fill('3')
            await click('stock-report-add-sku')
            await settled()
            edited = next(t for t in (await api())['state']['stockTakes'] if t.get('mode') == 'sku-report')
            check('edit no duplication original snapshot retained', len(edited['skus']) == 2 and edited['skus'][0]['capturedAt'] == capture and edited['rows'][0]['snapshotPcs'] == 15 and await page.get_by_test_id('stock-report-total-shortage').inner_text() == '2')
            await layout('two SKU report')
            page.once('dialog', lambda d: d.dismiss())
            await click('stock-report-remove-1')
            check('remove dismiss retains second SKU', await page.get_by_test_id('stock-report-item-count').inner_text() == '2 SKUs added')
            page.once('dialog', lambda d: d.accept())
            await click('stock-report-remove-1')
            await settled()
            check('remove confirmation removes only second SKU', await page.get_by_test_id('stock-report-item-count').inner_text() == '1 SKU added')
            removed = next(t for t in (await api())['state']['stockTakes'] if t['id'] == edited['id'])
            check('remove preserves other SKU rows and snapshot', removed['skus'] == edited['skus'][:1] and removed['rows'] == [r for r in edited['rows'] if r['code'] == 'TEST_A'])
            await page.get_by_test_id('stock-report-sku').select_option('TEST_B')
            await click('stock-report-capture')
            await settled()
            await counts([('2','1')])
            page.once('dialog', lambda d: d.accept())
            await click('stock-report-cancel-sku')
            await settled()
            cancelled = next(t for t in (await api())['state']['stockTakes'] if t['id'] == edited['id'])
            check('staged cancel preserves added SKU and clears entry', cancelled == removed and await page.get_by_test_id('stock-report-sku').input_value() == '')
            await page.get_by_test_id('stock-report-sku').select_option('TEST_B')
            await click('stock-report-capture')
            await settled()
            await counts([('1','0')])
            await click('stock-report-add-sku')
            await settled()
            check('restage and readd restores two SKU report', await page.get_by_test_id('stock-report-item-count').inner_text() == '2 SKUs added')
            await click('stock-report-complete')
            await settled()
            check('completed combined report read-only', 'Completed' in await page.get_by_test_id('stock-report-status').inner_text() and await page.get_by_test_id('stock-report-entry').count() == 0 and await page.get_by_test_id('stock-report-edit-0').count() == 0)
            async with page.expect_download() as download_info:
                await click('stock-report-export')
            csv = Path(await (await download_info.value).path()).read_text(encoding='utf-8-sig')
            check('combined CSV both SKUs timestamps numeric negatives', all(v in csv for v in ['TEST_A','TEST_B',capture,'"-2"','"4"','"20"','Completed']))
            after = (await api())['state']
            check('whole report flow never changes inventory orders logs', {k:v for k,v in before.items() if k != 'stockTakes'} == {k:v for k,v in after.items() if k != 'stockTakes'})
            await click('stock-report-new')
            check('New report shows empty entry', await page.get_by_test_id('stock-report-sku').input_value() == '' and await page.get_by_test_id('stock-report-item-count').inner_text() == '0 SKUs added')
            await click('stock-report-history-toggle')
            await page.get_by_test_id('stock-report-history').select_option(edited['id'])
            check('history reopens completed two SKUs', 'Completed' in await page.get_by_test_id('stock-report-status').inner_text() and await page.get_by_test_id('stock-report-item-count').inner_text() == '2 SKUs added')
            complete_state = await api()
            for action in ['stockTakeRemove', 'stockTakeSave', 'stockTakeAdd', 'stockTakeFinish']:
                result = await page.evaluate('''async ({action,id,revision})=>{const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({type:action,takeId:id,code:'TEST_A',counter:'TEST',revision})});return {status:r.status,data:await r.json()}}''', {'action':action,'id':edited['id'],'revision':complete_state['revision']})
                check('completed report rejects '+action, result['status'] == 400 and 'Open stock report not found' in result['data'].get('error','') and await api() == complete_state)
            await click('stock-report-new')
            await page.get_by_test_id('stock-report-sku').select_option('TEST_A')
            await click('stock-report-capture')
            await settled()
            last_id = next(t['id'] for t in (await api())['state']['stockTakes'] if t['status'] == 'Open')
            await click('stock-report-cancel-sku')
            await settled()
            last = next(t for t in (await api())['state']['stockTakes'] if t['id'] == last_id)
            check('last staged cancel cancels empty report', last['status'] == 'Cancelled' and last['skus'] == [] and last['rows'] == [] and await page.get_by_test_id('stock-report-item-count').inner_text() == '0 SKUs added')
            await page.get_by_test_id('stock-report-sku').select_option('TEST_A')
            await click('stock-report-capture')
            await settled()
            await counts([('0','0'),('0','0'),('0','0')])
            await click('stock-report-add-sku')
            await settled()
            last_added_id = next(t['id'] for t in (await api())['state']['stockTakes'] if t['status'] == 'Open')
            page.once('dialog', lambda d: d.accept())
            await click('stock-report-remove-0')
            await settled()
            last_added = next(t for t in (await api())['state']['stockTakes'] if t['id'] == last_added_id)
            check('last added removal cancels empty report', last_added['status'] == 'Cancelled' and last_added['skus'] == [] and last_added['rows'] == [])
            final = (await api())['state']
            check('all removals cancellations preserve inventory and business state', {k:v for k,v in before.items() if k != 'stockTakes'} == {k:v for k,v in final.items() if k != 'stockTakes'})
            await click('stock-report-older-counts')
            check('legacy visible no legacy start', await page.get_by_test_id('stock-taking-page').is_visible() and await page.get_by_test_id('stock-taking-start').count() == 0)
        except Exception as e:
            failures.append('stock: '+str(e))
            print('FAIL', failures[-1])
            await page.screenshot(path=str(OUT/'stock_report_failure_iter13.jpg'),quality=40,full_page=False)

        for mode in ['admin','distributor','company','secondary']:
            prefix = {'admin':'admin-order','distributor':'distributor-order','company':'company-order','secondary':'secondary-order'}[mode]
            try:
                await page.goto(base+'?mode='+mode)
                await page.get_by_test_id(prefix+'-composer').wait_for()
                await page.get_by_test_id(prefix+'-sku').select_option('TEST_A')
                await page.get_by_test_id(prefix+'-quantity-0').fill('2')
                await page.get_by_test_id(prefix+'-quantity-2').fill('1')
                if mode == 'company':
                    await page.get_by_test_id('company-order-item-discount').fill('5')
                if mode == 'secondary':
                    await page.get_by_test_id('secondary-order-rate').fill('12.34')
                check(mode+' pending entry blocks native final submit', await page.get_by_test_id('fixture-submit').is_disabled())
                await click(prefix+'-add-product')
                await expect(page.get_by_test_id(prefix+'-sku')).to_have_value('')
                check(mode+' add clears entry and creates one cart item', await page.get_by_test_id(prefix+'-sku').input_value() == '' and await page.get_by_test_id(prefix+'-item-count').inner_text() == '1 product added')
                await page.get_by_test_id(prefix+'-sku').select_option('TEST_B')
                await page.get_by_test_id(prefix+'-quantity-0').fill('2')
                if mode == 'secondary':
                    await page.get_by_test_id('secondary-order-rate').fill('20')
                await click(prefix+'-add-product')
                await expect(page.get_by_test_id(prefix+'-item-count')).to_have_text('2 products added')
                check(mode+' duplicate SKU option disabled', await page.get_by_test_id(prefix+'-sku').locator('option[value="TEST_A"]').get_attribute('disabled') is not None)
                await click(prefix+'-edit-0')
                check(mode+' own fields preserved on cart edit', await page.get_by_test_id(prefix+'-quantity-0').input_value() == '2' and (mode != 'company' or await page.get_by_test_id('company-order-item-discount').input_value() == '5') and (mode != 'secondary' or await page.get_by_test_id('secondary-order-rate').input_value() == '12.34'))
                await page.get_by_test_id(prefix+'-quantity-0').fill('3')
                await click(prefix+'-cancel-entry')
                await click(prefix+'-edit-0')
                check(mode+' cancel edit leaves saved cart unchanged', await page.get_by_test_id(prefix+'-quantity-0').input_value() == '2')
                await click('fixture-busy')
                check(mode+' busy locks quantities cancel remove select', await page.get_by_test_id(prefix+'-quantity-0').is_disabled() and await page.get_by_test_id(prefix+'-cancel-entry').is_disabled() and await page.get_by_test_id(prefix+'-remove-0').is_disabled() and await page.get_by_test_id(prefix+'-sku').is_disabled())
                await click('fixture-busy')
                await page.get_by_test_id(prefix+'-quantity-0').fill('-1')
                check(mode+' negative quantity non-submittable', await page.get_by_test_id(prefix+'-add-product').is_disabled())
                await page.get_by_test_id(prefix+'-quantity-0').fill('9999999999999999999999999')
                check(mode+' huge quantity non-submittable no crash', await page.get_by_test_id(prefix+'-add-product').is_disabled() and await page.get_by_test_id(prefix+'-composer').is_visible())
                await page.get_by_test_id(prefix+'-quantity-0').fill('2')
                if mode == 'secondary':
                    await page.get_by_test_id('secondary-order-rate').fill('-1')
                    check('secondary negative custom rate blocked', await page.get_by_test_id(prefix+'-add-product').is_disabled())
                    await page.get_by_test_id('secondary-order-rate').fill('99999999999999999')
                    check('secondary huge custom rate blocked no crash', await page.get_by_test_id(prefix+'-add-product').is_disabled())
                    await page.get_by_test_id('secondary-order-rate').fill('12.34')
                if mode == 'company':
                    await page.get_by_test_id('company-order-item-discount').fill('11')
                    check('company discount above cap blocked', await page.get_by_test_id(prefix+'-add-product').is_disabled())
                    await page.get_by_test_id('company-order-item-discount').fill('5')
                await click(prefix+'-add-product')
                check(mode+' edit replaces not duplicates', await page.get_by_test_id(prefix+'-item-count').inner_text() == '2 products added')
                await click(prefix+'-catalogue-toggle')
                await page.get_by_test_id(prefix+'-catalogue-search').fill('Stool')
                check(mode+' catalogue search finds second SKU', await page.get_by_test_id(prefix+'-catalogue-count').inner_text() == '1 products' and 'TEST_B' in await page.get_by_test_id(prefix+'-catalogue-product-0').inner_text())
                await click(prefix+'-catalogue-product-0')
                check(mode+' catalogue existing SKU enters edit', await page.get_by_test_id(prefix+'-sku').input_value() == 'TEST_B')
                await click(prefix+'-cancel-entry')
                await layout(mode+' order')
                if mode == 'admin':
                    await page.set_viewport_size({'width':320,'height':844})
                    await page.screenshot(path=str(OUT/'admin_order_320_iter13.jpg'),quality=40,full_page=False)
                    await page.set_viewport_size({'width':390,'height':844})
                await click('fixture-submit')
                await expect(page.get_by_test_id('fixture-payload')).not_to_have_text('')
                payload = json.loads(await page.get_by_test_id('fixture-payload').inner_text())
                check(mode+' native form submits with blank new SKU', len(payload['lines']) == 3)
                if mode == 'company':
                    check('company PCS discount total parity', payload['totals']['totalPaise'] == 37730 and payload['lines'][0]['pcs'] == 2 and payload['lines'][0]['discount'] == 5)
                elif mode == 'secondary':
                    check('secondary BDL pack retailer rate total parity', payload['total'] == 117020 and payload['lines'][0]['bdl'] == 2 and payload['lines'][0]['pack'] == 10 and payload['lines'][0]['rate'] == '12.34')
                else:
                    check(mode+' primary BDL lines unchanged', payload['lines'][0] == {'code':'TEST_A','color':'Blue','qty':'2'})
                await click(prefix+'-remove-1')
                check(mode+' remove drops only second cart item', await page.get_by_test_id(prefix+'-item-count').inner_text() == '1 product added')
            except Exception as e:
                failures.append(mode+': '+str(e))
                print('FAIL', failures[-1])
                await page.screenshot(path=str(OUT/(mode+'_order_failure_iter13.jpg')),quality=40,full_page=False)
        check('no uncaught React/browser errors', not errors)
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        (OUT/'unified_browser_iter13.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors},indent=2))
        await browser.close()
    if failures:
        raise SystemExit(1)

if __name__ == '__main__':
    asyncio.run(main())
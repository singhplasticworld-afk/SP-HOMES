# Actual React SKU count component integrated with actual /api/state in disposable D1.
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    checks, failures, errors = {}, [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 390, 'height': 844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        cookie = os.environ['SKU_FIXTURE_COOKIE'].split('=', 1)
        await page.context.add_cookies([{'name': cookie[0], 'value': cookie[1], 'url': os.environ['SKU_FIXTURE_URL']}])
        def check(name, ok):
            checks[name] = bool(ok)
            print(('PASS ' if ok else 'FAIL ') + name)
            if not ok:
                failures.append(name)
        async def ready():
            await page.get_by_test_id('stock-taking-page').wait_for(timeout=30000)
        async def saved():
            await page.get_by_test_id('stock-taking-message').wait_for(timeout=15000)
        async def enter(index, bdl, loose):
            await page.get_by_test_id(f'stock-count-bdl-{index}').fill(bdl)
            await page.get_by_test_id(f'stock-count-loose-{index}').fill(loose)
        async def layout(name):
            for width in [390, 320, 1920]:
                await page.set_viewport_size({'width': width, 'height': 1080 if width == 1920 else 844})
                check(f'{name} {width}px no overflow', await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                dimensions = await page.get_by_test_id('stock-count-closing-0').evaluate('(e)=>({width:e.parentElement.clientWidth,scroll:e.parentElement.scrollWidth})')
                check(f'{name} {width}px closing cell no overflow', dimensions['scroll'] <= dimensions['width'])
            await page.set_viewport_size({'width': 390, 'height': 844})
        async def api(action=None):
            return await page.evaluate('''async a=>{const r=await fetch('/api/state',a?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(a)}:undefined);return {status:r.status,data:await r.json()}}''', action)
        try:
            await page.goto(os.environ['SKU_FIXTURE_URL'])
            await ready()
            await page.get_by_test_id('stock-taking-sku').select_option('TEST_COUNT')
            check('before start exact closing with production excluded', await page.get_by_test_id('stock-count-closing-0').inner_text() == '1 BDL + 5 PCS' and await page.get_by_test_id('stock-count-closing-pcs-1').inner_text() == '0 total PCS')
            check('physical inputs read-only before start', await page.get_by_test_id('stock-count-bdl-0').get_attribute('readonly') is not None)
            await page.get_by_test_id('stock-taking-date').fill('2024-02-29')
            await layout('preview')
            before = (await api())['data']['state']
            await page.get_by_test_id('stock-taking-start').click(force=True)
            check('start disabled while saving', await page.get_by_test_id('stock-taking-start').is_disabled())
            await saved()
            check('started snapshot date and status', await page.get_by_test_id('stock-taking-status').inner_text() == 'TEST_COUNT · Open' and await page.get_by_test_id('stock-taking-date').input_value() == '2024-02-29')
            check('blank not zero and finish disabled', await page.get_by_test_id('stock-taking-counted').inner_text() == '0 / 3' and await page.get_by_test_id('stock-taking-complete').is_disabled())
            await page.get_by_test_id('stock-count-bdl-0').fill('1')
            check('missing half disables save', await page.get_by_test_id('stock-taking-save').is_disabled())
            await page.get_by_test_id('stock-count-loose-0').fill('2')
            check('immediate shortage and unsaved export disabled', await page.get_by_test_id('stock-count-variance-0').inner_text() == '-3 PCS' and await page.get_by_test_id('stock-count-result-0').inner_text() == 'Shortage' and await page.get_by_test_id('stock-taking-export').is_disabled())
            page.once('dialog', lambda d: d.dismiss())
            await page.get_by_test_id('stock-taking-sku').select_option('TEST_OTHER')
            check('cancel SKU switch protects dirty count', await page.get_by_test_id('stock-taking-sku').input_value() == 'TEST_COUNT' and await page.get_by_test_id('stock-count-loose-0').input_value() == '2')
            page.once('dialog', lambda d: d.dismiss())
            guarded = await page.evaluate('window.dispatchEvent(new Event("sp-before-page-change",{cancelable:true}))')
            check('navigation/role custom event cancelled by dirty guard', guarded is False)
            page.once('dialog', lambda d: d.dismiss())
            try:
                await page.reload(wait_until='domcontentloaded', timeout=3000)
            except Exception:
                pass
            check('browser unload cancel retains unsaved physical input', await page.get_by_test_id('stock-count-loose-0').input_value() == '2')
            await page.get_by_test_id('stock-taking-save').click(force=True)
            check('save and complete disabled while pending', await page.get_by_test_id('stock-taking-save').is_disabled() and await page.get_by_test_id('stock-taking-complete').is_disabled())
            await saved()
            await page.reload()
            await ready()
            await page.get_by_test_id('stock-taking-sku').select_option('TEST_COUNT')
            check('partial save reload resume exact values', await page.get_by_test_id('stock-count-bdl-0').input_value() == '1' and await page.get_by_test_id('stock-count-loose-0').input_value() == '2' and await page.get_by_test_id('stock-count-bdl-1').input_value() == '')
            await enter(1, '0', '4')
            await enter(2, '0', '5')
            check('immediate separate shortage excess matched', await page.get_by_test_id('stock-taking-shortage').inner_text() == '3' and await page.get_by_test_id('stock-taking-excess').inner_text() == '4' and await page.get_by_test_id('stock-count-result-2').inner_text() == 'Matched')
            await layout('counted')
            await page.get_by_test_id('stock-taking-complete').click(force=True)
            await saved()
            check('atomic save+complete remains displayed read-only', await page.get_by_test_id('stock-taking-status').inner_text() == 'TEST_COUNT · Completed' and await page.get_by_test_id('stock-count-bdl-1').get_attribute('readonly') is not None and await page.get_by_test_id('stock-taking-save').count() == 0)
            await page.get_by_test_id('stock-taking-export').scroll_into_view_if_needed()
            async with page.expect_download() as download_info:
                await page.get_by_test_id('stock-taking-export').click(force=True)
            download = await download_info.value
            csv = Path(await download.path()).read_text(encoding='utf-8-sig')
            check('real CSV download contains SKU date status negative variance', all(t in csv for t in ['TEST_COUNT', '2024-02-29', 'Completed', '"-3"', '"4"', 'Shortage', 'Excess']))
            after = (await api())['data']['state']
            check('entire workflow only changed stockTakes', {k:v for k,v in before.items() if k != 'stockTakes'} == {k:v for k,v in after.items() if k != 'stockTakes'})
            await page.get_by_test_id('stock-taking-new').click(force=True)
            check('New count returns preview', await page.get_by_test_id('stock-taking-start').is_visible() and await page.get_by_test_id('stock-count-bdl-0').input_value() == '')
            await page.get_by_test_id('stock-taking-start').click(force=True)
            await saved()
            await enter(0, '0', '0')
            await page.get_by_test_id('stock-taking-history-toggle').click(force=True)
            completed_id = next(t['id'] for t in after['stockTakes'] if t.get('mode') == 'sku-colour')
            page.once('dialog', lambda d: d.dismiss())
            await page.get_by_test_id('stock-taking-history').select_option(completed_id)
            check('history cancel keeps unsaved values', await page.get_by_test_id('stock-count-bdl-0').input_value() == '0' and 'Open' in await page.get_by_test_id('stock-taking-status').inner_text())
            page.once('dialog', lambda d: d.accept())
            await page.get_by_test_id('stock-taking-history').select_option(completed_id)
            check('history accept loads completed snapshot', 'Completed' in await page.get_by_test_id('stock-taking-status').inner_text() and await page.get_by_test_id('stock-count-bdl-0').input_value() == '1')
            await page.get_by_test_id('stock-taking-legacy-toggle').click(force=True)
            check('legacy counts preserved without new legacy start', await page.get_by_test_id('stock-taking-legacy-toggle').inner_text() == 'Previous rack-based counts (1)' and await page.get_by_role('button', name='Start new stock taking', exact=True).count() == 0)
            # Master changes use real API routes; frozen session survives a reload.
            current = (await api())['data']
            product = next(p for p in current['state']['products'] if p['code'] == 'TEST_COUNT')
            result = await api({**product, 'type':'product', 'editing':True, 'pack':20, 'colors':['Blue','Orange','Red','Green'], 'revision':current['revision']})
            check('isolated real master edit accepted', result['status'] == 200)
            await page.reload()
            await ready()
            await page.get_by_test_id('stock-taking-sku').select_option('TEST_COUNT')
            check('pack warning and frozen colour count', await page.get_by_test_id('stock-taking-pack-warning').is_visible() and await page.locator('[data-testid^="stock-count-row-"]').count() == 3)
            await enter(0, '100000000', '0')
            check('huge valid physical quantity accepted at captured pack', await page.get_by_test_id('stock-count-physical-pcs-0').inner_text() == '1,00,00,00,000 total PCS')
            await layout('huge amount')
            # Discard via SKU switch, then verify a huge saved closing and long colour label.
            page.once('dialog', lambda d: d.accept())
            await page.get_by_test_id('stock-taking-sku').select_option('TEST_OTHER')
            current = (await api())['data']
            long_color = 'TEST_' + 'LongColour' * 5
            result = await api({'type':'color','name':long_color,'revision':current['revision']})
            check('valid 55-character colour fixture created', result['status']==200)
            current = (await api())['data']
            other = next(p for p in current['state']['products'] if p['code']=='TEST_OTHER')
            result = await api({**other,'type':'product','editing':True,'colors':[long_color],'revision':current['revision']})
            current = (await api())['data']
            result = await api({'type':'opening','code':'TEST_OTHER','color':long_color,'rack':'A-01','qty':1000000000,'unit':'PCS','revision':current['revision']})
            check('huge closing long-colour fixture accepted', result['status']==200)
            await page.reload()
            await ready()
            await page.get_by_test_id('stock-taking-sku').select_option('TEST_OTHER')
            await layout('huge closing long colour')
            await page.screenshot(path=str(OUT/'sku_count_huge_iter12.jpg'), quality=40, full_page=False)
            error_text = await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            check('no uncaught browser errors', not errors)
        except Exception as e:
            failures.append(f'{type(e).__name__}: {e}')
            print('FAIL', failures[-1])
            await page.screenshot(path=str(OUT/'sku_count_failure_iter12.jpg'), quality=40, full_page=False)
        finally:
            (OUT/'sku_stock_browser_iter12.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__ == '__main__':
    asyncio.run(main())
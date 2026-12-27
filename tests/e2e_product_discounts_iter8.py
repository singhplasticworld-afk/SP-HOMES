# Live read-only mobile review: one login, only unsaved form changes, own session logout.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

BASE = os.environ['preview_endpoint'].rstrip('/')
OUT = Path('/app/test_reports')

async def main():
    results, errors, failures, sizes = {}, [], [], {}
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width': 390, 'height': 844})
        page.on('pageerror', lambda e: errors.append(str(e)))

        def check(name, value):
            results[name] = bool(value)
            print(('PASS ' if value else 'FAIL ') + name)
            if not value:
                failures.append(name)

        async def api(path, method='GET', data=None):
            return await page.evaluate('''async ({path,method,data})=>{
                const r=await fetch(path,{method,headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined});
                return {status:r.status,data:await r.json()};
            }''', {'path': path, 'method': method, 'data': data})

        async def layout(screen):
            for width in [390, 320]:
                await page.set_viewport_size({'width': width, 'height': 844})
                await page.wait_for_timeout(150)
                dimensions = await page.evaluate('({width:innerWidth,scroll:document.documentElement.scrollWidth})')
                print(screen, width, dimensions)
                if dimensions['scroll'] > width:
                    print('OVERFLOW ELEMENTS', await page.evaluate('''() => Array.from(document.querySelectorAll('body *')).filter(e=>{const r=e.getBoundingClientRect();return r.right>innerWidth+1&&getComputedStyle(e).position!=='fixed';}).slice(0,15).map(e=>({tag:e.tagName,testid:e.dataset.testid,cls:e.className,right:e.getBoundingClientRect().right,text:e.innerText?.slice(0,80)}))'''))
                check(f'{screen} {width}px document no overflow', dimensions['scroll'] <= width)
                if await page.get_by_role('dialog').count():
                    dialog = page.get_by_role('dialog')
                    dimensions = await dialog.evaluate('(e)=>({width:e.clientWidth,scroll:e.scrollWidth})')
                    check(f'{screen} {width}px dialog no overflow', dimensions['scroll'] <= dimensions['width'])
            await page.set_viewport_size({'width': 390, 'height': 844})

        try:
            await page.goto(BASE + '/admin', wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(4500)
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            assert await page.get_by_test_id('admin-password-toggle').get_attribute('aria-pressed') == 'true', 'Login hydration not ready'
            await page.get_by_test_id('admin-password-toggle').click(force=True)
            credentials = Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$', credentials, re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$', credentials, re.M).group(1))
            async with page.expect_response(lambda r: '/api/admin-auth' in r.url and r.request.method == 'POST') as login:
                await page.get_by_test_id('admin-login-submit').click(force=True)
            check('one live admin login', (await login.value).status == 200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            state_before = await api('/api/state')
            master_before = await api('/api/primary-discounts')
            check('real state and discount APIs accessible', state_before['status'] == master_before['status'] == 200)
            for tid in ['admin-add-product', 'admin-manage-products', 'admin-manage-discounts']:
                box = await page.get_by_test_id(tid).bounding_box()
                check(tid+' touch target', box['height'] >= 44 and box['width'] >= 44)
            await layout('dashboard')
            await page.get_by_test_id('admin-product-controls').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'products_dashboard_iter8.jpg'), quality=40, full_page=False)
            await page.get_by_test_id('admin-add-product').click(force=True)
            await page.get_by_test_id('product-master-fields').wait_for()
            await page.get_by_test_id('product-code').fill('test_unsaved')
            check('code uppercases', await page.get_by_test_id('product-code').input_value() == 'TEST_UNSAVED')
            await page.get_by_test_id('product-name').fill('TEST Unsaved Only')
            await page.get_by_test_id('product-category').fill('TEST')
            await page.get_by_test_id('product-pack').fill('12')
            await page.get_by_test_id('product-dealer-rate').fill('118.50')
            check('product text/rate/pack inputs editable', await page.get_by_test_id('product-name').input_value() == 'TEST Unsaved Only' and await page.get_by_test_id('product-pack').input_value() == '12' and await page.get_by_test_id('product-dealer-rate').input_value() == '118.50')
            color = state_before['data']['state']['colors'][0]
            await page.get_by_test_id('product-color-search').fill(color)
            choice = page.locator('[data-testid^="product-color-"][type="checkbox"]').first
            await choice.check(force=True)
            check('search/select product colour', await choice.is_checked())
            await page.get_by_test_id('product-optional-toggle').scroll_into_view_if_needed()
            await page.wait_for_timeout(250)
            await page.get_by_test_id('product-optional-toggle').click(force=True)
            optional_open = await page.get_by_test_id('product-optional-toggle').evaluate('(e)=>e.parentElement.open') if await page.get_by_test_id('product-optional-toggle').count() else False
            check('optional section expands', optional_open)
            if optional_open:
                await page.get_by_test_id('product-standard-weight').fill('25.5')
                await page.get_by_test_id('product-minimum').fill('3')
                check('optional weight and minimum work', await page.get_by_test_id('product-standard-weight').input_value() == '25.5' and await page.get_by_test_id('product-minimum').input_value() == '3')
            if not await page.get_by_test_id('product-code').count():
                await page.get_by_test_id('admin-add-product').click(force=True)
            await page.get_by_test_id('product-code').fill(state_before['data']['state']['products'][0]['code'])
            check('duplicate warning visible', await page.get_by_test_id('product-duplicate-warning').is_visible())
            await layout('product form')
            await page.get_by_test_id('product-code').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'product_form_iter8.jpg'), quality=40, full_page=False)
            await page.get_by_role('dialog').get_by_role('button', name='Cancel', exact=True).click(force=True)
            await page.get_by_test_id('admin-manage-products').click(force=True)
            check('manage products shortcut opens master', await page.get_by_role('heading', name='Master Data', exact=True).is_visible())
            await layout('product master')
            await page.get_by_test_id('dept-tab-overview').click(force=True)
            await page.get_by_test_id('admin-manage-discounts').click(force=True)
            await page.get_by_test_id('discount-tab-dead-stock').wait_for(timeout=30000)
            await page.get_by_test_id('discount-tab-dead-stock').click(force=True)
            check('dead stock editor opens', await page.get_by_test_id('dead-stock-editor').is_visible())
            if not master_before['data']['settings']['enabled']:
                check('disabled draft explanation visible', await page.get_by_test_id('dead-stock-disabled-notice').is_visible())
            product = next(p for p in master_before['data']['products'] if p['colors'])
            await page.get_by_test_id('dead-stock-product').select_option(product['code'])
            await page.get_by_test_id('dead-stock-color').select_option(product['colors'][0])
            options = await page.get_by_test_id('dead-stock-color').locator('option').all_text_contents()
            check('only selected SKU colours offered', options[1:] == product['colors'])
            current_stock = product['stockByColor'][product['colors'][0]]
            stock_text = await page.get_by_test_id('dead-stock-current-stock').inner_text()
            check('current stock agrees with real API', str(current_stock) == re.search(r'Finished stock: ([\d,]+)', stock_text).group(1).replace(',', ''))
            for value in ['', '0', '-1', '101']:
                await page.get_by_test_id('dead-stock-percent').fill(value)
                await page.get_by_test_id('dead-stock-add').click(force=True)
                check('client rejects percent '+repr(value), await page.get_by_test_id('dead-stock-add-error').is_visible())
            count_before = await page.locator('[data-testid^="dead-stock-rule-percent-"]').count()
            await page.get_by_test_id('dead-stock-percent').fill('20')
            await page.get_by_test_id('dead-stock-add').click(force=True)
            rule_id = str(count_before)
            await page.get_by_test_id('dead-stock-rule-percent-'+rule_id).wait_for()
            check('add unsaved offer', await page.get_by_test_id('dead-stock-rule-percent-'+rule_id).input_value() == '20')
            await page.get_by_test_id('dead-stock-color').select_option(product['colors'][0])
            await page.get_by_test_id('dead-stock-percent').fill('15')
            await page.get_by_test_id('dead-stock-add').click(force=True)
            check('client rejects duplicate SKU colour', 'Only one' in await page.get_by_test_id('dead-stock-add-error').inner_text())
            await page.get_by_test_id('dead-stock-rule-percent-'+rule_id).fill('25')
            await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).uncheck(force=True)
            check('edit percent and pause', await page.get_by_test_id('dead-stock-rule-percent-'+rule_id).input_value() == '25' and not await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).is_checked())
            await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).check(force=True)
            check('unpause', await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).is_checked())
            await layout('dead stock editor')
            await page.get_by_test_id('dead-stock-rule-'+rule_id).scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'dead_stock_offer_iter8.jpg'), quality=40, full_page=False)
            for tid in ['dead-stock-add', 'dead-stock-product', 'dead-stock-color', 'dead-stock-percent', 'discount-save-top', 'discount-save-bottom']:
                box = await page.get_by_test_id(tid).bounding_box()
                sizes[tid] = box
                check(tid+' touch target', box['width'] >= 44 and box['height'] >= 44)
            await page.get_by_test_id('dead-stock-rule-remove-'+rule_id).click(force=True)
            check('remove unsaved offer', await page.locator('[data-testid^="dead-stock-rule-percent-"]').count() == count_before)
            state_after, master_after = await api('/api/state'), await api('/api/primary-discounts')
            check('live business state/settings unchanged', state_before['data'] == state_after['data'] and master_before['data'] == master_after['data'])
            error_text = await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            check('no uncaught page errors', not errors)
        except Exception as e:
            failures.append(f'{type(e).__name__}: {e}')
            print('FAIL', failures[-1])
            await page.screenshot(path=str(OUT/'product_failure_iter8.jpg'), quality=40, full_page=False)
        finally:
            if any(c['name'] == 'sp_admin' for c in await page.context.cookies()):
                await api('/api/admin-auth', 'POST', {'action': 'logout'})
            (OUT/'product_ui_iter8.json').write_text(json.dumps({'checks': results, 'failures': failures, 'page_errors': errors, 'sizes': sizes}, indent=2))
            await browser.close()

if __name__ == '__main__':
    asyncio.run(main())
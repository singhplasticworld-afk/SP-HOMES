# Maintained iteration-9 regression (legacy filename retained): one login, unsaved drafts only.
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
            writes = []
            page.on('request', lambda r: writes.append(r.url) if r.method != 'GET' and '/api/primary-discounts' in r.url else None)
            product = next(p for p in master_before['data']['products'] if len(p['colors']) >= 3)
            other_product = next(p for p in master_before['data']['products'] if p['code'] != product['code'] and p['colors'])
            async def draft_rules():
                return await page.evaluate('''() => Array.from(document.querySelectorAll('[data-testid^="dead-stock-rule-title-"]')).map(e=>{
                    const i=e.dataset.testid.split('-').pop();
                    return {title:e.querySelector('b').textContent, percent:document.querySelector(`[data-testid="dead-stock-rule-percent-${i}"]`).value, enabled:document.querySelector(`[data-testid="dead-stock-rule-enabled-${i}"]`).checked};
                })''')
            def title(color):
                return product['code']+' · '+color
            def rule_index(rules, color):
                return next(i for i,r in enumerate(rules) if r['title'] == title(color))
            await page.get_by_test_id('dead-stock-product').select_option(product['code'])
            labels = await page.locator('[data-testid^="dead-stock-color-label-"]').all_text_contents()
            check('only selected SKU colours offered', len(labels) == len(product['colors']) and all(labels[i].startswith(c) for i,c in enumerate(product['colors'])))
            for i in [0,1]:
                await page.get_by_test_id('dead-stock-color-choice-'+str(i)).check(force=True)
            check('multiple checkboxes selected', '2 / '+str(len(product['colors'])) in await page.get_by_test_id('dead-stock-selection-count').inner_text())
            current_stock = sum(product['stockByColor'].get(c,0) for c in product['colors'][:2])
            stock_text = await page.get_by_test_id('dead-stock-current-stock').inner_text()
            check('aggregate selected stock agrees with real API', str(current_stock) == re.search(r'Selected finished stock: ([\d,]+)', stock_text).group(1).replace(',', ''))
            await page.get_by_test_id('dead-stock-select-all').click(force=True)
            check('select all', await page.locator('[data-testid^="dead-stock-color-choice-"]:checked').count() == len(product['colors']))
            await page.get_by_test_id('dead-stock-clear-colors').click(force=True)
            check('clear selection', await page.locator('[data-testid^="dead-stock-color-choice-"]:checked').count() == 0)
            await page.get_by_test_id('dead-stock-percent').fill('15')
            before_invalid = await draft_rules()
            await page.get_by_test_id('dead-stock-add').click(force=True)
            check('no selection rejected atomically', await page.get_by_test_id('dead-stock-add-error').is_visible() and await draft_rules() == before_invalid)
            for i in [0,1]:
                await page.get_by_test_id('dead-stock-color-choice-'+str(i)).check(force=True)
            for value in ['', '0', '-1', '101']:
                await page.get_by_test_id('dead-stock-percent').fill(value)
                await page.get_by_test_id('dead-stock-add').click(force=True)
                check('client rejects percent '+repr(value), await page.get_by_test_id('dead-stock-add-error').is_visible() and await draft_rules() == before_invalid)
            await page.get_by_test_id('dead-stock-percent').fill('15')
            if await page.get_by_test_id('dead-stock-replace-existing').count():
                await page.get_by_test_id('dead-stock-replace-existing').check(force=True)
            await page.get_by_test_id('dead-stock-add').click(force=True)
            batch = await draft_rules()
            check('two-colour draft uses same percentage', all(batch[rule_index(batch,c)]['percent'] == '15' for c in product['colors'][:2]))
            check('draft notice and unsaved master', '2 colours' in await page.get_by_test_id('dead-stock-batch-notice').inner_text() and 'Unsaved' in await page.get_by_test_id('discount-save-status').inner_text())
            rule_id = str(rule_index(batch,product['colors'][0]))
            await page.get_by_test_id('dead-stock-rule-percent-'+rule_id).fill('25')
            await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).uncheck(force=True)
            check('per-colour edit and pause', await page.get_by_test_id('dead-stock-rule-percent-'+rule_id).input_value() == '25' and not await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).is_checked())
            await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).check(force=True)
            check('unpause', await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).is_checked())
            await page.get_by_test_id('dead-stock-rule-enabled-'+rule_id).uncheck(force=True)
            for i in [0,1]:
                await page.get_by_test_id('dead-stock-color-choice-'+str(i)).check(force=True)
            await page.get_by_test_id('dead-stock-percent').fill('18')
            before_replace = await draft_rules()
            check('existing replacement count', '2 existing offers' in await page.get_by_test_id('dead-stock-batch-preview').inner_text())
            await page.get_by_test_id('dead-stock-add').click(force=True)
            check('replacement blocked without explicit consent', 'Confirm replacing' in await page.get_by_test_id('dead-stock-add-error').inner_text() and await draft_rules() == before_replace)
            await page.get_by_test_id('dead-stock-replace-existing').check(force=True)
            await page.get_by_test_id('dead-stock-add').click(force=True)
            replaced = await draft_rules()
            check('confirmed replace once and reactivate', len(replaced) == len(before_replace) and all(replaced[rule_index(replaced,c)]['percent'] == '18' and replaced[rule_index(replaced,c)]['enabled'] for c in product['colors'][:2]))
            selected_titles = [title(c) for c in product['colors'][:2]]
            check('replacement retains every unrelated rule', [r for r in replaced if r['title'] not in selected_titles] == [r for r in before_replace if r['title'] not in selected_titles])
            await page.get_by_test_id('dead-stock-scope-item').click(force=True)
            check('whole item selects all current colours', await page.locator('[data-testid^="dead-stock-color-choice-"]:checked').count() == len(product['colors']) and 'Whole item:' in await page.get_by_test_id('dead-stock-selection-count').inner_text())
            check('whole item future-colour explanation', 'later need a new offer' in await page.get_by_test_id('dead-stock-scope-help').inner_text())
            await page.get_by_test_id('dead-stock-scope-colors').click(force=True)
            check('switch to selected retains all choices', await page.locator('[data-testid^="dead-stock-color-choice-"]:checked').count() == len(product['colors']))
            await page.get_by_test_id('dead-stock-color-choice-0').uncheck(force=True)
            check('deselect after whole item works', await page.locator('[data-testid^="dead-stock-color-choice-"]:checked').count() == len(product['colors'])-1)
            await page.get_by_test_id('dead-stock-scope-item').click(force=True)
            stock_text = await page.get_by_test_id('dead-stock-current-stock').inner_text()
            check('whole item stock aggregate', str(sum(product['stockByColor'].get(c,0) for c in product['colors'])) == re.search(r'Selected finished stock: ([\d,]+)', stock_text).group(1).replace(',', ''))
            await page.get_by_test_id('dead-stock-replace-existing').check(force=True)
            await page.get_by_test_id('dead-stock-product').select_option(other_product['code'])
            check('SKU switch clears choices scope and consent', await page.locator('[data-testid^="dead-stock-color-choice-"]:checked').count() == 0 and await page.get_by_test_id('dead-stock-scope-colors').get_attribute('aria-pressed') == 'true' and await page.get_by_test_id('dead-stock-replace-existing').count() == 0)
            check('new SKU only valid colours', await page.locator('[data-testid^="dead-stock-color-choice-"]').count() == len(other_product['colors']))
            await page.get_by_test_id('dead-stock-product').select_option(product['code'])
            await page.get_by_test_id('dead-stock-scope-item').click(force=True)
            await page.get_by_test_id('dead-stock-percent').fill('20')
            check('SKU switch never retains prior replacement consent', not await page.get_by_test_id('dead-stock-replace-existing').is_checked())
            await page.get_by_test_id('dead-stock-replace-existing').check(force=True)
            await page.get_by_test_id('dead-stock-percent').fill('21')
            check('percentage change clears replacement consent', not await page.get_by_test_id('dead-stock-replace-existing').is_checked())
            await page.get_by_test_id('dead-stock-replace-existing').check(force=True)
            await page.get_by_test_id('dead-stock-add').click(force=True)
            whole_draft = await draft_rules()
            check('whole item creates one active rule per current colour', all(whole_draft[rule_index(whole_draft,c)]['percent'] == '21' and whole_draft[rule_index(whole_draft,c)]['enabled'] for c in product['colors']) and len({r['title'] for r in whole_draft}) == len(whole_draft))
            await layout('dead stock editor')
            await page.get_by_test_id('dead-stock-scope-item').click(force=True)
            await page.get_by_test_id('dead-stock-selection-count').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'dead_stock_batch_iter9.jpg'), quality=40, full_page=False)
            await page.get_by_test_id('dead-stock-scope-colors').click(force=True)
            for tid in ['dead-stock-add', 'dead-stock-product', 'dead-stock-percent', 'dead-stock-scope-colors', 'dead-stock-scope-item', 'dead-stock-select-all', 'dead-stock-clear-colors', 'discount-save-top', 'discount-save-bottom']:
                box = await page.get_by_test_id(tid).bounding_box()
                sizes[tid] = box
                check(tid+' touch target', box['width'] >= 44 and box['height'] >= 44)
            for width in [390,320]:
                await page.set_viewport_size({'width':width,'height':844})
                boxes = await page.locator('[data-testid^="dead-stock-color-choice-"]').evaluate_all('(es)=>es.map(e=>{const r=e.closest("label").getBoundingClientRect();return {width:r.width,height:r.height}})')
                check(f'{width}px colour label touch targets', all(b['width']>=44 and b['height']>=44 for b in boxes))
            check('mode select and Apply never submit outer form', not writes)
            await page.get_by_test_id('dead-stock-percent').fill('22')
            await page.get_by_test_id('dead-stock-percent').press('Enter')
            await page.wait_for_timeout(200)
            check('Enter does not submit outer form', not writes)
            count_before = len(whole_draft)
            await page.get_by_test_id('dead-stock-rule-remove-'+rule_id).click(force=True)
            check('remove unsaved offer', await page.locator('[data-testid^="dead-stock-rule-percent-"]').count() == count_before-1)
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
            (OUT/'product_ui_iter9.json').write_text(json.dumps({'checks': results, 'failures': failures, 'page_errors': errors, 'sizes': sizes}, indent=2))
            await browser.close()

if __name__ == '__main__':
    asyncio.run(main())
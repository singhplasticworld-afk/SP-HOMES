"""Actual full sales pages + real disposable Worker/D1, not wrapper submit callbacks."""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/app/test_reports')

async def main():
    base = os.environ['FULLPAGE_FIXTURE_URL'].rstrip('/')
    password = os.environ['FULLPAGE_TEST_PASSWORD']
    admin_cookie = os.environ['FULLPAGE_ADMIN_COOKIE']
    checks, failures, errors = {}, [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width':390,'height':844}, geolocation={'latitude':22.3,'longitude':73.2,'accuracy':10}, permissions=['geolocation'])
        page = await context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))

        def check(name, ok):
            checks[name] = bool(ok)
            print(('PASS ' if ok else 'FAIL ') + name, flush=True)
            if not ok:
                failures.append(name)

        async def click_id(test_id):
            el = page.get_by_test_id(test_id)
            await el.evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await el.click(force=True)

        async def button(text):
            el = page.get_by_role('button', name=text, exact=True)
            await el.scroll_into_view_if_needed()
            await el.click(force=True)

        async def login(path, username):
            await page.goto(base+path)
            await page.get_by_label('Login ID', exact=True).fill(username)
            await page.get_by_label('Password', exact=True).fill(password)
            await button('Login')

        async def get_api(path, headers=None):
            r = await context.request.get(base+path, headers=headers)
            assert r.status == 200, f'{path} status={r.status}'
            return await r.json()

        async def state():
            return (await get_api('/api/state', {'Cookie':admin_cookie}))['state']

        async def add_pair(prefix, secondary=False, company=False):
            await page.get_by_test_id(prefix+'-sku').select_option('TEST_A')
            await page.get_by_test_id(prefix+'-quantity-0').fill('2')
            await page.get_by_test_id(prefix+'-quantity-1').fill('1')
            if secondary:
                await page.get_by_test_id(prefix+'-rate').fill('12.34')
            if company:
                await page.get_by_test_id(prefix+'-item-discount').fill('5')
            await click_id(prefix+'-add-product')
            await expect(page.get_by_test_id(prefix+'-sku')).to_have_value('')
            await page.get_by_test_id(prefix+'-sku').select_option('TEST_B')
            await page.get_by_test_id(prefix+'-quantity-0').fill('2')
            if secondary:
                await page.get_by_test_id(prefix+'-rate').fill('20')
            await click_id(prefix+'-add-product')
            await expect(page.get_by_test_id(prefix+'-item-count')).to_have_text('2 products added')

        async def fail(flow, e):
            failures.append(flow+': '+str(e))
            print('FAIL '+failures[-1], flush=True)
            await page.screenshot(path=str(OUT/(flow+'_fullpage_failure_iter14.jpg')), quality=40, full_page=False)

        try:
            before = await state()
            await login('/sales-order', 'test_dist')
            await page.get_by_test_id('distributor-order-composer').wait_for()
            check('distributor actual login fills firm', await page.get_by_label('Firm / Distributor name', exact=True).input_value() == 'TEST Distributor')
            await add_pair('distributor-order')
            async with page.expect_response(lambda r: '/api/distributor-order' in r.url and r.request.method == 'POST') as saved:
                await button('Submit Sales Order')
            response = await saved.value
            receipt = await response.json()
            check('distributor full-page save receipt follows inactive undiscounted gate', response.status == 200 and len(receipt.get('lines',[])) == 3 and sum(l['grossPaise'] for l in receipt['lines']) == 500000)
            await expect(page.get_by_role('heading', name='Order received', exact=True)).to_be_visible()
            saved_rows = [r for r in (await state())['orders'] if r['ref'] == receipt['ref']]
            check('distributor saved three lines actual state and BDL prices', len(saved_rows) == 3 and {r['code'] for r in saved_rows} == {'TEST_A','TEST_B'} and sum(r['pcs'] for r in saved_rows) == 70 and sum(r['grossPaise'] for r in saved_rows) == 500000 and all(r['submitter'] == 'distributor:TEST_DIST' for r in saved_rows))
            await page.reload()
            await expect(page.get_by_role('heading', name='My Orders', exact=True)).to_be_visible()
            history = (await get_api('/api/distributor-order'))['history']
            check('distributor history persists reload with exact total', any(h['ref'] == receipt['ref'] and h['grossPaise'] == 500000 and h['lines'] == 3 and h['bdl'] == 5 for h in history) and receipt['ref'] in await page.locator('body').inner_text())
            await page.get_by_test_id('distributor-order-sku').select_option('TEST_A')
            await page.get_by_test_id('distributor-order-quantity-0').fill('9')
            await button('Logout')
            await expect(page.get_by_label('Login ID', exact=True)).to_be_visible()
            check('distributor logout revokes session', (await get_api('/api/distributor-auth'))['account'] is None)
            await page.get_by_label('Login ID', exact=True).fill('test_dist')
            await page.get_by_label('Password', exact=True).fill(password)
            await button('Login')
            await expect(page.get_by_test_id('distributor-order-sku')).to_have_value('')
            check('distributor logout clears unfinished cart', await page.get_by_test_id('distributor-order-item-count').inner_text() == '0 products added')
            await button('Logout')
        except Exception as e:
            await fail('distributor', e)

        try:
            await login('/company-field-sales', 'test_company')
            await button('Book order in PCS')
            await page.get_by_test_id('company-order-composer').wait_for()
            await page.get_by_label('Additional whole-order discount %', exact=True).fill('2')
            await page.get_by_test_id('company-order-sku').select_option('TEST_A')
            await page.get_by_test_id('company-order-quantity-0').fill('2')
            await page.get_by_test_id('company-order-item-discount').fill('11')
            check('company full page cap rejects above ten', await page.get_by_test_id('company-order-add-product').is_disabled())
            await click_id('company-order-cancel-entry')
            await add_pair('company-order', company=True)
            await page.get_by_label('Additional whole-order discount %', exact=True).fill('6')
            check('company full page combined discount cap blocks save', await page.get_by_role('button', name='Save & forward to distributor', exact=True).is_disabled())
            await page.get_by_label('Additional whole-order discount %', exact=True).fill('2')
            async with page.expect_response(lambda r: '/api/company-sales' in r.url and r.request.method == 'POST') as saved:
                await button('Save & forward to distributor')
            response = await saved.value
            ack = await response.json()
            check('company actual queued save server confirms', response.status == 200 and ack.get('ok') is True and ack.get('order',{}).get('totalPaise') == 37730)
            await expect(page.get_by_role('button', name='Book order in PCS', exact=True)).to_be_visible()
            records = (await get_api('/api/company-sales', {'X-SP-Company-Sales':'employee'}))['records']
            order = next(r for r in records if r['kind'] == 'order')
            check('company actual records retain PCS discounts and prices', len(order['lines']) == 3 and sum(l['pcs'] for l in order['lines']) == 5 and order['totalPaise'] == 37730 and sorted(l['pcs'] for l in order['lines']) == [1,2,2] and all(l['discount'] == 5 for l in order['lines'] if l['code'] == 'TEST_A'))
            await page.reload()
            await button('Book order in PCS')
            await page.get_by_text('Repeat order & product suggestions', exact=True).click(force=True)
            await page.get_by_role('button', name='Repeat last order · '+order['date'], exact=True).click(force=True)
            await expect(page.get_by_test_id('company-order-item-count')).to_have_text('2 products added')
            await click_id('company-order-edit-0')
            check('company real repeat preserves PCS resets item/order discount', await page.get_by_test_id('company-order-quantity-0').input_value() == '2' and await page.get_by_test_id('company-order-quantity-1').input_value() == '1' and await page.get_by_test_id('company-order-item-discount').input_value() == '0' and await page.get_by_label('Additional whole-order discount %', exact=True).input_value() == '0')
            await click_id('company-order-cancel-entry')
            async with page.expect_response(lambda r: '/api/company-sales' in r.url and r.request.method == 'POST') as saved:
                await button('Save & forward to distributor')
            repeated = await (await saved.value).json()
            check('company repeated two SKU order saved at current undiscounted prices', repeated.get('order',{}).get('totalPaise') == 40000 and repeated['order']['id'] != order['id'])
            records = (await get_api('/api/company-sales', {'X-SP-Company-Sales':'employee'}))['records']
            check('company both saved orders persist independently', len([r for r in records if r['kind'] == 'order']) == 2 and next(r for r in records if r['id'] == order['id']) == order)
            await expect(page.get_by_role('button', name='Book order in PCS', exact=True)).to_be_visible()
            await button('Book order in PCS')
            await page.get_by_test_id('company-order-sku').select_option('TEST_A')
            await page.get_by_test_id('company-order-quantity-0').fill('9')
            page.once('dialog', lambda d: d.accept())
            await button('Check out with GPS')
            await expect(page.get_by_role('button', name='Check in with GPS', exact=True)).to_be_visible()
            records = (await get_api('/api/company-sales', {'X-SP-Company-Sales':'employee'}))['records']
            check('company actual checkout ends visit order booked', next(r for r in records if r['kind'] == 'visit')['outcome'] == 'Order booked' and all(r.get('endAt') for r in records if r['kind'] == 'visit'))
            page.once('dialog', lambda d: d.accept())
            await button('Logout')
            await expect(page.get_by_label('Login ID', exact=True)).to_be_visible()
            check('company actual logout revokes session', (await get_api('/api/company-sales-auth'))['account'] is None)
        except Exception as e:
            await fail('company', e)

        try:
            await login('/field-sales', 'test_secondary')
            await page.get_by_role('checkbox').check(force=True)
            await button('Start duty with GPS')
            await expect(page.get_by_role('combobox', name='Select shop', exact=True)).to_be_visible()
            shop_options = page.get_by_role('combobox', name='Select shop', exact=True).locator('option')
            shop_id = await shop_options.nth(1).get_attribute('value')
            await page.get_by_role('combobox', name='Select shop', exact=True).select_option(shop_id)
            await button('Check in with GPS')
            await button('Book order')
            await add_pair('secondary-order', secondary=True)
            async with page.expect_response(lambda r: '/api/sfa' in r.url and r.request.method == 'POST') as saved:
                await click_id('secondary-order-submit')
            response = await saved.value
            data = await response.json()
            sale = next(r for r in data['records'] if r['kind'] == 'sale')
            check('secondary full-page two SKU booking saves agreed rates', response.status == 200 and len(sale['lines']) == 3 and sale['totalPaise'] == 117020 and sum(l['pcs'] for l in sale['lines']) == 70 and all(l['ratePaise'] == (1234 if l['code']=='TEST_A' else 2000) for l in sale['lines']))
            stored = (await get_api('/api/sfa', {'X-SP-SFA':'salesman'}))['records']
            check('secondary save persists actual route record', next(r for r in stored if r['id'] == sale['id']) == sale)
            await expect(page.get_by_test_id('secondary-order-composer')).to_have_count(0)
            await button('Book order')
            await page.get_by_test_id('secondary-order-sku').select_option('TEST_A')
            await page.get_by_test_id('secondary-order-quantity-0').fill('7')
            await page.get_by_test_id('secondary-order-rate').fill('17')
            await click_id('secondary-order-add-product')
            await expect(page.get_by_test_id('secondary-order-item-count')).to_have_text('1 product added')
            await page.get_by_test_id('secondary-order-sku').select_option('TEST_B')
            await page.get_by_test_id('secondary-order-quantity-0').fill('9')
            await page.get_by_test_id('secondary-order-rate').fill('99')
            await button('Check out with GPS')
            await expect(page.get_by_role('combobox', name='Select shop', exact=True)).to_be_visible()
            await page.get_by_role('combobox', name='Select shop', exact=True).select_option(shop_id)
            await button('Check in with GPS')
            await button('Book order')
            check('secondary checkout clears committed and staged draft on new visit', await page.get_by_test_id('secondary-order-sku').input_value() == '' and await page.get_by_test_id('secondary-order-item-count').inner_text() == '0 products added')
            await page.get_by_test_id('secondary-order-sku').select_option('TEST_B')
            await page.get_by_test_id('secondary-order-quantity-0').fill('9')
            await page.get_by_test_id('secondary-order-rate').fill('99')
            page.once('dialog', lambda d: d.accept())
            await button('Logout')
            await expect(page.get_by_label('Login ID', exact=True)).to_be_visible()
            check('secondary logout revokes session', (await get_api('/api/sfa-auth'))['account'] is None)
            await page.get_by_label('Login ID', exact=True).fill('test_secondary')
            await page.get_by_label('Password', exact=True).fill(password)
            await button('Login')
            await button('Book order')
            check('secondary logout clears draft despite retained open visit', await page.get_by_test_id('secondary-order-sku').input_value() == '' and await page.get_by_test_id('secondary-order-item-count').inner_text() == '0 products added')
            stored = (await get_api('/api/sfa', {'X-SP-SFA':'salesman'}))['records']
            check('secondary no accidental draft orders and checkout outcome stored', len([r for r in stored if r['kind'] == 'sale']) == 1 and any(r['kind']=='visit' and r.get('endAt') and r.get('outcome') == 'Order booked' for r in stored))
            await button('Check out with GPS')
            await button('End duty with GPS')
            await expect(page.get_by_role('button', name='Start duty with GPS', exact=True)).to_be_visible()
            await button('Logout')
        except Exception as e:
            await fail('secondary', e)

        try:
            cookie = admin_cookie.split('=',1)
            await context.add_cookies([{'name':cookie[0],'value':cookie[1],'url':base}])
            await page.goto(base+'/operations-test')
            await page.get_by_test_id('quick-entry-panel').wait_for()
            # Sales now opens Primary Sales Management; use the real Overview quick entry.
            await page.get_by_test_id('quick-entry-panel').get_by_role('button').filter(has_text='New Sales Order').click(force=True)
            await page.get_by_role('combobox', name='Active Distributor', exact=True).select_option('TEST_DIST', force=True)
            await add_pair('admin-order')
            # Current Admin waits for its authoritative quote before enabling submission.
            await expect(page.get_by_test_id('entry-save-button')).to_be_enabled()
            async with page.expect_response(lambda r: '/api/state' in r.url and r.request.method == 'POST') as saved:
                await page.get_by_role('dialog').get_by_role('button', name='Save Complete Order', exact=True).click(force=True)
            response = await saved.value
            result = await response.json()
            check('admin actual operations save registered distributor', response.status == 200 and bool(result.get('orderRef')))
            saved_rows = [r for r in (await state())['orders'] if r['ref'] == result['orderRef']]
            check('admin saved full-page three lines undiscounted and party', len(saved_rows) == 3 and sum(r['grossPaise'] for r in saved_rows) == 500000 and all(r['party']=='TEST Distributor' and r['submitter']=='distributor:TEST_DIST' for r in saved_rows))
            await page.reload()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            # Navigate explicitly to legacy Orders, not the Sales department landing page.
            await page.get_by_role('button', name='Menu', exact=True).click(force=True)
            await page.wait_for_timeout(250)  # Mobile sidebar transform transition is 200ms.
            await click_id('nav-group-sales')
            await click_id('nav-orders')
            await expect(page.get_by_test_id('add-order-button')).to_be_visible()
            check('admin saved order visible after full page reload', result['orderRef'] in await page.locator('.content').inner_text())
            after = await state()
            check('all actual saved page flows preserve stock loose dispatch', all(before[k] == after[k] for k in ['stock','loose','dispatch','products']))
            await page.screenshot(path=str(OUT/'fullpage_saved_orders_iter14.jpg'), quality=40, full_page=False)
        except Exception as e:
            await fail('admin', e)

        check('full-page browser no uncaught errors', not errors)
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        (OUT/'fullpage_orders_iter14.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'scope':'Actual distributor/company/secondary/operations page components and real Worker/D1 APIs; disposable accounts; browser GPS simulated; no public writes; no mocked order callbacks.'}, indent=2))
        await browser.close()
    if failures:
        raise SystemExit(1)

if __name__ == '__main__':
    asyncio.run(main())
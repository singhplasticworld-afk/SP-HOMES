"""Actual portal browser flows using generated disposable-D1 sessions, no mocked responses."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright

ROOT = Path('/app/test_reports')
results = []

async def main():
    url = os.environ['PORTAL_FIXTURE_URL']
    assert urlparse(url).hostname in ['127.0.0.1', 'localhost'], 'Disposable fixture only'
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True, args=['--no-sandbox'])
        context = await browser.new_context(viewport={'width': 390, 'height': 844})
        name, value = os.environ['PORTAL_FIXTURE_A'].split('=', 1)
        await context.add_cookies([{'name': name, 'value': value, 'url': url}])
        page = await context.new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))

        async def check(label, action):
            try:
                await action()
                results.append({'name': label, 'passed': True})
                print('PASS ' + label)
            except Exception as exc:
                results.append({'name': label, 'passed': False, 'details': repr(exc)})
                print('FAIL ' + label + ': ' + repr(exc))
                await page.screenshot(path=str(ROOT/('portal_failure_'+label[:2]+'_iter59.jpeg')), quality=40, full_page=False)

        async def tap(tid):
            loc = page.get_by_test_id(tid).first
            await loc.scroll_into_view_if_needed()
            await loc.click(force=True)
            await page.wait_for_timeout(250)

        async def nav(section):
            await page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            await page.wait_for_timeout(300)
            if await page.get_by_test_id('portal-open-menu').is_visible():
                await page.get_by_test_id('portal-open-menu').click(force=True)
                await page.wait_for_timeout(400)
            await page.get_by_test_id('portal-nav-' + section).click(force=True)
            await page.wait_for_timeout(400)

        async def quote_ready():
            await page.wait_for_timeout(700)
            await page.wait_for_function("!document.querySelector('[data-testid=product-calculating], [data-testid=cart-calculating]')")

        async def loaded():
            await page.goto(url)
            await page.get_by_test_id('portal-dashboard-hero').wait_for()
            assert 'TEST Buyer TEST_A' in await page.get_by_test_id('portal-account-name').inner_text()
            await page.screenshot(path=str(ROOT/'portal_dashboard_390_iter59.jpeg'), quality=40, full_page=False)
        await check('01 approved account dashboard loads', loaded)

        async def catalogue():
            await nav('product-catalogue')
            assert await page.get_by_test_id('portal-product-count').inner_text() == '2 products'
            await page.get_by_test_id('catalogue-search').fill('Basket')
            assert await page.get_by_test_id('product-card-TEST_SKU').is_visible()
            assert await page.get_by_test_id('product-card-TEST_SECOND').count() == 0
            await page.get_by_test_id('catalogue-search').fill('')
            await page.get_by_test_id('catalogue-category').select_option('TEST Bath')
            assert await page.get_by_test_id('product-card-TEST_SECOND').is_visible()
            await page.get_by_test_id('catalogue-category').select_option('')
            await tap('favourite-TEST_SKU')
            await page.get_by_test_id('catalogue-filter').select_option('favourite')
            assert await page.get_by_test_id('portal-product-count').inner_text() == '1 products'
            await page.get_by_test_id('catalogue-filter').select_option('all')
            await tap('open-product-TEST_SKU')
            assert await page.get_by_test_id('product-pack').inner_text() == '10 PCS / BDL'
        await check('02 search category favourites and product packing', catalogue)

        async def multicolour():
            await page.get_by_test_id('product-qty-Blue').fill('2')
            await page.get_by_test_id('product-qty-Red').fill('2')
            await tap('focus-colour-Blue')
            await quote_ready()
            assert await page.get_by_test_id('product-qty-Red').input_value() == '2'
            assert '40 PCS' in await page.get_by_test_id('product-total-pcs').inner_text()
            assert await page.get_by_test_id('cart-empty').is_visible()
            assert await page.get_by_test_id('product-add-to-cart').is_enabled()
            await page.screenshot(path=str(ROOT/'portal_product_390_iter59.jpeg'), quality=40, full_page=False)
        await check('03 multi-colour focus preserves BDL and unadded candidate separate', multicolour)

        async def compare():
            await tap('product-compare-quantity')
            await page.get_by_test_id('portal-comparison-modal').wait_for()
            assert await page.get_by_test_id('product-qty-Blue').input_value() == '2'
            assert await page.get_by_test_id('comparison-outlay').inner_text()
            await page.screenshot(path=str(ROOT/'portal_compare_390_iter59.jpeg'), quality=40, full_page=False)
            await tap('comparison-keep')
            assert await page.get_by_test_id('product-qty-Blue').input_value() == '2'
            await tap('product-compare-quantity')
            await page.get_by_test_id('portal-comparison-modal').wait_for()
            await tap('comparison-apply')
            assert await page.get_by_test_id('product-qty-Blue').input_value() == '3'
            assert await page.get_by_test_id('product-qty-Red').input_value() == '2'
            await quote_ready()
        await check('04 quantity comparison Keep and explicit Apply', compare)

        async def profit():
            await tap('focus-colour-Blue')
            await quote_ready()
            await page.get_by_test_id('profit-resale-input').fill('118')
            await page.get_by_test_id('profit-target-margin').fill('25')
            await page.get_by_test_id('profit-tax-basis').select_option('inclusive')
            # DD10 SID3 QD4: ex-GST cost 100 * .9 * .97 * .96 = 83.808.
            assert '16.19%' in await page.get_by_test_id('profit-margin').inner_text(), await page.get_by_test_id('profit-margin').inner_text()
            assert '111.74' in await page.get_by_test_id('profit-suggested').inner_text(), await page.get_by_test_id('profit-suggested').inner_text()
            for invalid in ['-1', '100']:
                await page.get_by_test_id('profit-target-margin').fill(invalid)
                assert await page.get_by_test_id('profit-save-price').is_disabled()
            await page.get_by_test_id('profit-target-margin').fill('0')
            assert await page.get_by_test_id('profit-save-price').is_enabled()
            await page.get_by_test_id('profit-resale-input').fill('1')
            await tap('profit-save-price')
            await page.get_by_test_id('profit-margin-warning').wait_for()
            await page.get_by_test_id('profit-tax-basis').select_option('exclusive')
            await tap('profit-save-price')
            await tap('product-add-to-cart')
            await page.get_by_test_id('product-detail-TEST_SKU').wait_for(state='detached')
            await quote_ready()
            assert '2 colour rows' in await page.get_by_test_id('cart-line-count').inner_text()
            await page.reload()
            await page.get_by_test_id('portal-dashboard-hero').wait_for()
            await nav('smart-cart')
            await quote_ready()
            assert '2 colour rows' in await page.get_by_test_id('cart-line-count').inner_text()
        await check('05 profit is margin not markup invalid targets save loss price Add all reload', profit)

        async def price_persists():
            await tap('cart-edit-TEST_SKU')
            await quote_ready()
            assert await page.get_by_test_id('profit-resale-input').input_value() == '1'
            assert await page.get_by_test_id('profit-tax-basis').input_value() == 'exclusive'
            assert await page.get_by_test_id('profit-target-margin').input_value() == '0'
            await nav('product-catalogue')
            await tap('open-product-TEST_SECOND')
            await page.get_by_test_id('product-qty-Blue').fill('1')
            await quote_ready()
            assert '2 colour rows' in await page.get_by_test_id('cart-line-count').inner_text()
            await tap('cart-review-submit')
            await page.get_by_test_id('portal-draft-prompt').wait_for()
            await tap('draft-discard')
            assert await page.get_by_test_id('product-detail-TEST_SECOND').count() == 0
        await check('06 private price reload and checkout unadded selection guard', price_persists)

        async def loss_warning():
            await tap('cart-review-submit')
            await page.get_by_test_id('portal-final-review').wait_for()
            text = await page.get_by_test_id('portal-final-review').inner_text()
            assert any(word in text.lower() for word in ['loss', 'negative margin']), 'Checkout has no loss warning for saved resale 1 versus cost >80'
        await check('07 negative gross margin warns at checkout but permits order', loss_warning)

        async def final_submit():
            await page.get_by_test_id('portal-final-review').wait_for()
            requests = []
            page.on('request', lambda req: requests.append(req.url) if req.url.endswith('/api/distributor-portal/submit') else None)
            await page.get_by_test_id('portal-confirm-submit').click(force=True, click_count=3)
            await page.get_by_test_id('portal-order-SO5').wait_for(timeout=15000)
            assert len(requests) == 1, f'{len(requests)} submission requests'
            assert 'Submitted' in await page.get_by_test_id('portal-order-SO5').inner_text()
            async with page.expect_download() as download:
                await tap('portal-download-so-SO5')
            doc = await download.value
            assert doc.suggested_filename.endswith('.pdf')
            await page.screenshot(path=str(ROOT/'portal_order_390_iter59.jpeg'), quality=40, full_page=False)
            await tap('portal-reorder-SO5')
            await quote_ready()
            assert '2 colour rows' in await page.get_by_test_id('cart-line-count').inner_text()
        await check('08 triple tap creates one pending SO document link and current-term reorder', final_submit)

        async def viewport_checks():
            measurements = []
            for width in [1366, 390, 320]:
                await page.set_viewport_size({'width': width, 'height': 844})
                await nav('product-catalogue')
                await tap('open-product-TEST_SKU')
                await quote_ready()
                await page.screenshot(path=str(ROOT/f'portal_layout_{width}_iter59.jpeg'), quality=40, full_page=False)
                dims = await page.evaluate('({w:innerWidth,scroll:document.documentElement.scrollWidth})')
                overflow = await page.locator('[data-testid]').evaluate_all('els=>els.map(e=>({id:e.dataset.testid,w:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right})).filter(e=>e.right>innerWidth+1)')
                small = await page.locator('[data-testid="distributor-portal"] button, [data-testid="distributor-portal"] input, [data-testid="distributor-portal"] select').evaluate_all('els=>els.map(e=>({id:e.dataset.testid,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})).filter(e=>e.w>0&&e.h>0&&(e.w<44||e.h<44))')
                measurements.append({'width': width, 'dimensions': dims, 'overflow': overflow, 'small_controls': small})
            (ROOT/'portal_layout_metrics_iter59.json').write_text(json.dumps(measurements, indent=2))
            assert all(m['dimensions']['scroll'] <= m['width'] for m in measurements), str(measurements)
            assert not errors, str(errors)
        await check('09 desktop1366 mobile390 and320 no overflow or React errors', viewport_checks)

        async def edit_remove():
            await nav('smart-cart')
            quantity = page.locator('[data-testid^="cart-qty-"]').first
            await quantity.fill('1')
            await quantity.blur()
            await quote_ready()
            response = await context.request.get(urlparse(url)._replace(path='/api/distributor-portal').geturl())
            stored = await response.json()
            assert sum(r['qty'] for r in stored['preferences']['cart']) == 4
            await page.locator('[data-testid^="cart-remove-"]').first.click(force=True)
            await quote_ready()
            response = await context.request.get(urlparse(url)._replace(path='/api/distributor-portal').geturl())
            stored = await response.json()
            assert len(stored['preferences']['cart']) == 1
            assert stored['preferences']['cart'][0]['qty'] == 3
        await check('09b cart inline edit and remove persist and reprice', edit_remove)

        async def switch():
            name_b, val_b = os.environ['PORTAL_FIXTURE_B'].split('=', 1)
            await context.add_cookies([{'name': name_b, 'value': val_b, 'url': url}])
            await page.evaluate("window.dispatchEvent(new Event('focus'))")
            await page.wait_for_timeout(1500)
            assert 'TEST Buyer TEST_B' in await page.get_by_test_id('portal-account-name').inner_text()
            await nav('smart-cart')
            assert await page.get_by_test_id('cart-empty').is_visible()
            await nav('my-selling-prices')
            assert 'have not saved' in await page.get_by_test_id('portal-saved-prices').inner_text()
            await nav('my-orders')
            assert await page.get_by_test_id('portal-orders-empty').is_visible()
            await nav('notifications')
            assert 'no in-app' in await page.get_by_test_id('portal-notifications').inner_text()
            await page.get_by_test_id('portal-open-menu').click(force=True)
            await page.wait_for_timeout(400)
            await tap('portal-logout')
            await page.wait_for_url('**/sales-order')
            assert await page.get_by_test_id('portal-login-link').is_visible()
        await check('10 account switch clears private cache and logout revokes session', switch)
        error_text = await page.evaluate('''() => {
const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
return errorElements.map(el => el.textContent).join(", ");
}''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
        await browser.close()
    (ROOT/'portal_browser_iter59.json').write_text(json.dumps(results, indent=2))
    assert all(r['passed'] for r in results), 'Browser findings retained'

if __name__ == '__main__':
    asyncio.run(main())
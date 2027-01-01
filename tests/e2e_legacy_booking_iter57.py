"""Actual legacy Operations preview against disposable Worker/D1, no fabricated API responses."""
import asyncio
import json
import os
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

async def main():
    base = os.environ['LEGACY_URL'].rstrip('/')
    assert urlparse(base).hostname in ['127.0.0.1', 'localhost']
    active = os.environ['LEGACY_ACTIVE'] == 'true'
    results, errors, quotes = [], [], []
    def check(ok, name, details=None):
        results.append(dict(name=name, passed=bool(ok), details=details))
        print(('PASS ' if ok else 'FAIL ') + name, details or '', flush=True)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width':390,'height':844})
        name, value = os.environ['LEGACY_ADMIN'].split('=', 1)
        await context.add_cookies([dict(name=name,value=value,url=base)])
        page = await context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def click(tid):
            el = page.get_by_test_id(tid)
            await el.evaluate('(el)=>el.scrollIntoView({block:"center"})')
            await el.click(force=True)
        try:
            await page.goto(base+'/admin', wait_until='networkidle')
            await page.get_by_test_id('quick-entry-panel').wait_for()
            check(True, 'Operations loads at390px')
            await page.get_by_test_id('quick-entry-panel').get_by_role('button').filter(has_text='New Sales Order').click(force=True)
            await expect(page.get_by_test_id('active-distributor-select').locator('option[value="'+os.environ['LEGACY_ACCOUNT']+'"]')).to_have_count(1)
            await page.get_by_test_id('active-distributor-select').select_option(os.environ['LEGACY_ACCOUNT'], force=True)
            await page.get_by_test_id('admin-order-sku').select_option('C310', force=True)
            await page.locator('[data-testid^="admin-order-quantity-"][aria-label="C310 Blue quantity BDL"]').fill('1')
            async with page.expect_response(lambda r: '/api/discount-management/quote' in r.url and r.request.method=='POST') as response:
                await click('admin-order-add-product')
            quote = await (await response.value).json()
            quotes.append(quote)
            await expect(page.get_by_test_id('admin-pricing-loading')).to_have_count(0)
            check(bool(quote.get('lines')) and quote['lines'][0]['code']=='C310', 'preview uses actual server quote', quote.get('error'))
            check(quote['pricingGate']['blocked'] is not active, 'server quote activation gate matches disposable state')
            save = page.get_by_test_id('entry-save-button')
            if active:
                await expect(save).to_be_enabled()
                check(quote['lines'][0]['discountV2']['dd']==15, 'server active quote applies saved DD15')
                await expect(page.get_by_test_id('admin-order-quote-C310-Blue')).to_contain_text('DD 15%')
                check(True, 'legacy Operations displays authoritative applied DD15')
                await expect(page.get_by_test_id('primary-v2-discount-summary')).to_contain_text('7,099.20')
                check(True, 'active legacy preview unrounded total7099.20 visible')
            else:
                await expect(save).to_be_disabled()
                check(True, 'legacy Save disabled while eligible saved DD activation is off')
                check('activation is off' in await page.locator('.modal').inner_text(), 'inactive legacy blocker is actionable')
            check(not errors, 'no React runtime errors', errors)
            error_text = await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
            await page.screenshot(path='/app/test_reports/legacy_'+str(active).lower()+'_iter57.jpeg', quality=40, full_page=False)
        except Exception as e:
            check(False, 'legacy Operations browser execution', str(e))
            await page.screenshot(path='/app/test_reports/legacy_failure_'+str(active).lower()+'_iter57.jpeg', quality=40, full_page=False)
        finally:
            await browser.close()
    Path('/app/test_reports/legacy_browser_'+str(active).lower()+'_iter57.json').write_text(json.dumps(dict(results=results, quotes=quotes), indent=2))
    assert results and all(r['passed'] for r in results)

if __name__ == '__main__':
    asyncio.run(main())
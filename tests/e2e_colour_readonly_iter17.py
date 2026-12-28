# Colour master public mobile preview: read-only dialogs, one login/logout, no business writes.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    checks, failures, errors, writes, metrics = {}, [], [], [], {}
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844})
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def api(route, body=None):
            return await page.evaluate('''async ({route,body})=>{const r=await fetch(route,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:undefined);return {status:r.status,data:await r.json()}}''', {'route':route,'body':body})
        async def click(tid):
            await page.get_by_test_id(tid).scroll_into_view_if_needed()
            await page.get_by_test_id(tid).click(force=True)
        try:
            await page.goto(os.environ['preview_endpoint'].rstrip('/')+'/admin',wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(3500)
            credentials=Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
            async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                await click('admin-login-submit')
            check('admin form login', (await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await api('/api/state')
            check('authenticated state load',before['status']==200)
            page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and '/api/state' in r.url else None)
            await click('admin-manage-products')
            await page.get_by_role('button',name='Colours',exact=True).click(force=True)
            await page.get_by_test_id('colour-master-grid').wait_for()
            colors=before['data']['state']['colors']
            check('all colour cards render',await page.locator('[data-testid^="colour-card-"]').count()==len(colors))
            mixed=colors.index('Mixed Color')
            check('Mixed Color protected in UI',await page.get_by_test_id(f'colour-card-{mixed}').get_by_text('Item-wise option · cannot delete',exact=True).is_visible() and await page.get_by_test_id(f'colour-delete-{mixed}').count()==0)
            blue=colors.index('Blue')
            check('Blue edit and delete visible',await page.get_by_test_id(f'colour-edit-{blue}').is_visible() and await page.get_by_test_id(f'colour-delete-{blue}').is_visible())
            dimensions=await page.locator('[data-testid^="colour-edit-"], [data-testid^="colour-delete-"]').evaluate_all('(els)=>els.map(e=>({id:e.dataset.testid,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))')
            metrics['card_buttons']=dimensions
            check('all edit/delete touch targets at least 44px',all(d['width']>=44 and d['height']>=44 for d in dimensions))
            check('colour master no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            await click(f'colour-edit-{blue}')
            await page.get_by_role('heading',name='Edit Colour',exact=True).wait_for()
            check('edit still opens existing name',await page.get_by_role('dialog').locator('input').first.input_value()=='Blue')
            await page.get_by_role('dialog').get_by_role('button',name='Cancel',exact=True).click(force=True)
            await click(f'colour-delete-{blue}')
            await page.get_by_test_id('colour-delete-dialog').wait_for()
            check('confirmation names Blue',await page.get_by_test_id('colour-delete-title').inner_text()=='Delete Blue?')
            text=await page.get_by_test_id('colour-delete-impact').inner_text()
            check('confirmation explains future removal and preserved history','colour master' in text and 'reports stay unchanged' in text and 'completed orders' in text)
            check('Blue clear dependency reasons',await page.get_by_test_id('colour-delete-blockers').is_visible() and 'Cannot delete yet' in await page.get_by_test_id('colour-delete-blockers').inner_text())
            check('Blue confirm disabled',await page.get_by_test_id('colour-delete-confirm').is_disabled())
            metrics['dialog']=await page.get_by_test_id('colour-delete-dialog').evaluate('(e)=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom,client:e.clientWidth,scroll:e.scrollWidth,scrollHeight:e.scrollHeight,clientHeight:e.clientHeight}}')
            d=metrics['dialog']
            print('Dialog dimensions',json.dumps(d))
            check('compact bottom sheet within phone',d['x']>=0 and d['width']<=390 and d['bottom']<=845 and d['height']<700 and d['client']==d['scroll'])
            for tid in ['colour-delete-cancel','colour-delete-confirm']:
                b=await page.get_by_test_id(tid).bounding_box()
                check(tid+' visible 44px target',b['height']>=44 and b['width']>=44 and b['y']+b['height']<=844)
            await page.screenshot(path=str(OUT/'colour_blocked_mobile_iter17.jpg'),quality=40,full_page=False)
            await click('colour-delete-cancel')
            await page.get_by_test_id('colour-delete-dialog').wait_for(state='hidden')
            check('cancel retains Blue',await page.get_by_test_id(f'colour-name-{blue}').inner_text()=='Blue')
            check('business state and revision unchanged',before==await api('/api/state'))
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            check('reload retains authenticated session',(await api('/api/admin-auth'))['data'].get('authenticated') is True)
            check('reload business state unchanged',before==await api('/api/state'))
            check('zero public business POSTs',not writes)
            check('no uncaught browser errors',not errors)
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e))
            await page.screenshot(path=str(OUT/'colour_public_failure_iter17.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                check('logout own session',(await api('/api/admin-auth',{'action':'logout'}))['status']==200)
                check('anonymous state forbidden',(await api('/api/state'))['status']==403)
            (OUT/'colour_public_iter17.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':writes,'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
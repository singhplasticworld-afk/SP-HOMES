"""Dispatch touch/duplicate/long-draft review; public unsaved or actual disposable D1."""
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/app/test_reports')
ITERATION = os.environ.get('DISPATCH_REPORT_ITERATION', '20')

async def main():
    fixture = bool(os.environ.get('DISPATCH_FIXTURE_URL'))
    base = os.environ['DISPATCH_FIXTURE_URL' if fixture else 'preview_endpoint'].rstrip('/')
    checks, failures, errors, writes, metrics = {}, [], [], [], []
    label = 'fixture' if fixture else 'public'
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True, device_scale_factor=3)
        if fixture:
            name, value = os.environ['DISPATCH_ADMIN_COOKIE'].split('=', 1)
            await context.add_cookies([{'name':name,'value':value,'url':base}])
        page = await context.new_page()
        page.set_default_timeout(15000)
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.on('console',lambda m:errors.append(m.text) if m.type=='error' else None)
        async def click(tid):
            el = page.get_by_test_id(tid)
            await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            await el.click(force=True)
        async def state():
            r=await page.request.get(base+'/api/state')
            assert r.status==200
            return await r.json()
        async def query(text):
            el=page.get_by_test_id('dispatch-add-product-search')
            await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await el.tap()
            await el.fill(text)
            await page.wait_for_timeout(200)
        async def result_metrics(name):
            data=await page.evaluate('''()=>{const field=document.querySelector('[data-testid="dispatch-add-product-search"]').getBoundingClientRect(), list=document.querySelector('[data-testid="dispatch-product-results"]').getBoundingClientRect(), option=document.querySelector('[data-testid="dispatch-product-result-0"]')?.getBoundingClientRect();return {width:innerWidth,height:innerHeight,field:field.toJSON(),list:list.toJSON(),option:option?.toJSON(),overflow:document.documentElement.scrollWidth>innerWidth,touch:navigator.maxTouchPoints,focused:document.activeElement?.dataset.testid,hit:option?document.elementFromPoint(option.x+option.width/2,option.y+option.height/2)?.closest('button')?.dataset.testid:null}}''')
            metrics.append({'name':name,**data})
            o=data['option']
            check(name+' result above input and tappable',bool(o and o['top']>=0 and o['bottom']<=data['field']['top'] and o['bottom']<=data['height'] and data['hit']=='dispatch-product-result-0' and not data['overflow'] and o['height']>=44))
            check(name+' whole result list in viewport',data['list']['top']>=0 and data['list']['bottom']<=data['height'])
        async def titles():
            return await page.locator('[data-testid^="dispatch-product-title-"]').all_inner_texts()
        async def remove_code(code):
            ts=await titles()
            idx=next((i for i,t in enumerate(ts) if t.startswith(code+' ·')),None)
            if idx is not None:
                await click('dispatch-remove-product-'+str(idx))
        try:
            await page.goto(base+('/operations-test' if fixture else '/admin'),wait_until='domcontentloaded')
            if not fixture:
                await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                await page.wait_for_timeout(3500)
                creds=Path('/app/memory/test_credentials.md').read_text()
                await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',creds,re.M).group(1))
                await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',creds,re.M).group(1))
                await click('admin-login-submit')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before=await state()
            page.on('request',lambda r:writes.append(r.url) if r.method not in ['GET','HEAD'] and '/api/' in r.url and 'admin-auth' not in r.url else None)
            await click('dept-tab-godown')
            await click('sub-tab-dispatch')
            order=page.get_by_test_id('dispatch-order-select')
            options=await order.locator('option').evaluate_all('(es)=>es.filter(e=>e.value).map(e=>e.value)')
            await order.select_option('order:TEST_O1' if fixture else options[0])
            await click('dispatch-start-plan')
            if await page.get_by_test_id('dispatch-edit-plan').count():
                await click('dispatch-edit-plan')
            await page.get_by_test_id('dispatch-plan-editor').wait_for()
            code='TEST_B' if fixture else 'P022'
            name='Stool' if fixture else 'wer Gham'
            exact_name=next(p['name'] for p in before['state']['products'] if p['code']==code)
            await remove_code(code)
            if fixture:
                check('long order has at least 100 editable rows',await page.locator('[data-testid^="dispatch-line-qty-"]').count()>=100)
                # Keep the actual draft rows, clearing all but original Blue to zero.
                for el in await page.locator('[data-testid^="dispatch-line-qty-0-"]').all():
                    if await el.get_attribute('data-testid')!='dispatch-line-qty-0-0':
                        await el.fill('0')
                check('zero placeholder draft still permits positive rows',await page.get_by_test_id('dispatch-save-draft').is_enabled())
            check('touch emulation active',await page.evaluate('navigator.maxTouchPoints>0'))
            for width,height in [(390,844),(320,667),(390,420),(320,360)]:
                await page.set_viewport_size({'width':width,'height':height})
                await query(code.lower())
                await result_metrics(f'{width}x{height} code')
                # Real tap: no force and no helper scroll which could hide overlay problems.
                await page.get_by_test_id('dispatch-product-result-0').tap()
                await page.wait_for_timeout(800)
                ts=await titles()
                check(f'{width}x{height} one tap adds exactly one card',sum(t.startswith(code+' ·') for t in ts)==1)
                index=next(i for i,t in enumerate(ts) if t.startswith(code+' ·'))
                box=await page.get_by_test_id('dispatch-product-title-'+str(index)).bounding_box()
                heading=await page.get_by_test_id('dispatch-product-title-'+str(index)).evaluate('''e=>{const r=e.getBoundingClientRect(),bottom=Math.max(0,...[...document.querySelectorAll('header,.deptBar')].filter(x=>{const b=x.getBoundingClientRect();return x.getClientRects().length&&b.top>=0&&b.bottom<innerHeight&&['sticky','fixed'].includes(getComputedStyle(x).position)}).map(x=>x.getBoundingClientRect().bottom));return {top:r.top,bottom:r.bottom,stickyBottom:bottom,hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===e}}''')
                metrics.append({'name':f'{width}x{height} heading',**heading})
                check(f'{width}x{height} added card scrolled into view',bool(box and heading['top']>=heading['stickyBottom'] and heading['bottom']<=height and heading['hit']))
                await page.get_by_test_id(f'dispatch-line-qty-{index}-0').fill('1')
                pack=next(p['pack'] for p in before['state']['products'] if p['code']==code)
                check(f'{width}x{height} colour BDL editable',await page.get_by_test_id(f'dispatch-line-qty-{index}-0').input_value()=='1' and await page.get_by_test_id(f'dispatch-line-pcs-{index}-0').inner_text()==str(pack) and (await page.get_by_test_id(f'dispatch-product-total-{index}').inner_text()).startswith(f'1 BDL · {pack} PCS'))
                await query(code)
                check(f'{width}x{height} included code explains duplicate',await page.get_by_test_id('dispatch-product-result-0').count()==0 and 'Already in this plan' in await page.get_by_test_id('dispatch-product-no-results').inner_text())
                await query(exact_name)
                message=page.get_by_test_id('dispatch-product-no-results')
                check(f'{width}x{height} included name explains duplicate',await message.count()>0 and 'Already in this plan' in await message.inner_text())
                await remove_code(code)
                await query(name)
                check(f'{width}x{height} middle name finds removed product',code in await page.get_by_test_id('dispatch-product-results').inner_text())
                await result_metrics(f'{width}x{height} middle name')
                await page.locator('[data-testid^="dispatch-product-result-"]').filter(has_text=code).first.tap()
                await page.wait_for_timeout(500)
                check(f'{width}x{height} remove and readd no duplication',sum(t.startswith(code+' ·') for t in await titles())==1)
                await remove_code(code)
            await page.set_viewport_size({'width':390,'height':844})
            await query('TEST_NO_SUCH_SKU_20')
            check('no-match state', 'No matching product' in await page.get_by_test_id('dispatch-product-no-results').inner_text())
            await query('')
            check('empty query browse available',await page.get_by_test_id('dispatch-browse-products').is_visible())
            await click('dispatch-browse-products')
            await result_metrics('browse')
            await page.screenshot(path=str(OUT/f'dispatch_touch_{label}_iter{ITERATION}.jpg'),quality=40,full_page=False)
            if not fixture:
                for width,height in [(320,667),(390,420),(320,360)]:
                    await page.set_viewport_size({'width':width,'height':height})
                    await query('')
                    await result_metrics(f'{width}x{height} browse')
                await page.set_viewport_size({'width':390,'height':844})
                await page.get_by_test_id('dispatch-line-qty-0-0').fill('1')
                check('Enter tested on valid unsaved draft',await page.get_by_test_id('dispatch-save-draft').is_enabled())
                await query('P022')
                await page.get_by_test_id('dispatch-add-product-search').press('Enter')
                check('Search Enter adds SKU without submitting draft',any(t.startswith('P022 ·') for t in await titles()) and await page.get_by_test_id('dispatch-plan-editor').count()==1 and not writes)
                await remove_code('P022')
            if fixture:
                await query('TEST_B')
                check('fixture Enter tested on valid unsaved long draft',await page.get_by_test_id('dispatch-save-draft').is_enabled())
                enter_before=await state()
                await page.get_by_test_id('dispatch-add-product-search').press('Enter')
                await page.wait_for_timeout(500)
                check('fixture Search Enter adds without submitting valid draft',sum(t.startswith('TEST_B ·') for t in await titles())==1 and not writes and enter_before==await state())
                await remove_code('TEST_B')
                await query('TEST_C')
                await page.get_by_test_id('dispatch-product-result-0').tap()
                check('other SKU can be added',any('TEST_C ·' in t for t in await titles()))
                await remove_code('TEST_C')
                await query('TEST_B')
                await page.get_by_test_id('dispatch-product-result-0').tap()
                await page.get_by_test_id('dispatch-line-qty-1-0').fill('1')
                await page.get_by_test_id('dispatch-line-qty-0-0').fill('1')
                # >100 positive shades must be blocked even though zero rows were usable.
                for el in await page.locator('[data-testid^="dispatch-line-qty-0-"]').all():
                    await el.fill('1')
                check('101 positive lines blocked',await page.get_by_test_id('dispatch-save-draft').is_disabled() and 'Maximum 100' in await page.get_by_test_id('dispatch-draft-validation').inner_text())
                for el in await page.locator('[data-testid^="dispatch-line-qty-0-"]').all():
                    if await el.get_attribute('data-testid')!='dispatch-line-qty-0-0':
                        await el.fill('0')
                async with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST') as pending:
                    await click('dispatch-save-draft')
                response=await pending.value
                check('actual Worker save succeeds',response.status==200)
                after=await state()
                plan=after['state']['dispatchPlans'][0]
                check('positive lines only persisted linked draft',plan['orderKey']=='order:TEST_O1' and plan['status']=='Draft' and len(plan['lines'])==2 and {l['code']:l['pcs'] for l in plan['lines']}=={'TEST_A':10,'TEST_B':20})
                check('source order and inventory exactly unchanged',before['state']['orders']==after['state']['orders'] and before['state']['stock']==after['state']['stock'])
                check('approval remains required',not plan.get('approvedBy'))
            else:
                check('public state and revision exactly unchanged',before==await state() and not writes)
            check('no console or page errors',not errors)
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL '+str(e),flush=True)
            await page.screenshot(path=str(OUT/f'dispatch_touch_{label}_failure_iter{ITERATION}.jpg'),quality=40,full_page=False)
        finally:
            if not fixture and any(c['name']=='sp_admin' for c in await context.cookies()):
                r=await page.request.post(base+'/api/admin-auth',headers={'Origin':base},data={'action':'logout'})
                check('own session logout',r.status==200)
            (OUT/f'dispatch_touch_{label}_iter{ITERATION}.json').write_text(json.dumps({'checks':checks,'failures':failures,'errors':errors,'business_writes':writes,'metrics':metrics,'scope':'actual Worker/D1 fixture' if fixture else 'public unsaved only'},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
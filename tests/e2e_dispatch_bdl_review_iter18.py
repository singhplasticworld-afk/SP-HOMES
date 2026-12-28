# Actual dispatch page review, disposable D1 or public unsaved/read-only mode; no API mocks.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/app/test_reports')


async def main():
    fixture = os.environ.get('DISPATCH_REVIEW') == '1'
    base = os.environ['DISPATCH_FIXTURE_URL' if fixture else 'preview_endpoint'].rstrip('/')
    label = 'fixture' if fixture else 'public'
    checks, failures, errors, writes, metrics = {}, [], [], [], []
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width':390, 'height':844})
        if fixture:
            name, value = os.environ['DISPATCH_ADMIN_COOKIE'].split('=', 1)
            await context.add_cookies([{'name':name, 'value':value, 'url':base}])
        page = await context.new_page()
        page.set_default_timeout(12000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def click(tid):
            await page.get_by_test_id(tid).evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            await page.get_by_test_id(tid).click(force=True)
        async def state():
            r = await page.request.get(base+'/api/state')
            assert r.status == 200
            return await r.json()
        async def planner():
            await click('dept-tab-godown')
            await click('sub-tab-dispatch')
            await page.get_by_test_id('dispatch-planning').wait_for()
        async def start(key):
            await page.get_by_test_id('dispatch-order-select').select_option(key)
            await click('dispatch-start-plan')
            await page.get_by_test_id('dispatch-plan-editor').wait_for()
        async def close():
            page.once('dialog', lambda d:d.accept())
            await click('dispatch-editor-close')
            await page.get_by_test_id('dispatch-order-select').wait_for()
        async def layout(width):
            await page.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
            data=await page.get_by_test_id('dispatch-plan-editor').evaluate('''root=>({
                overflow:document.documentElement.scrollWidth>innerWidth,
                duplicates:[...document.querySelectorAll('[data-testid]')].map(e=>e.dataset.testid).filter((v,i,a)=>a.indexOf(v)!==i),
                small:[...root.querySelectorAll('button,input,select,textarea,summary')].filter(e=>e.getClientRects().length).filter(e=>e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().width<43.5).map(e=>({id:e.dataset.testid,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})),
                colourWidths:[...root.querySelectorAll('.colourOrderLabel>span')].map(e=>({text:e.textContent,width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height})),
                images:[...root.querySelectorAll('img')].map(e=>({src:e.getAttribute('src'),loaded:e.complete&&e.naturalWidth>0}))})''')
            metrics.append({'width':width,**data})
            check(f'{width}px editor no overflow duplicate IDs or small targets',not data['overflow'] and not data['duplicates'] and not data['small'])
            check(f'{width}px colour text has readable width',all(c['width']>=60 for c in data['colourWidths']))
            check(f'{width}px any product images load',all(i['loaded'] for i in data['images']))
            await page.get_by_test_id('dispatch-product-0').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/f'dispatch_bdl_{label}_{width}_iter18.jpg'),quality=40,full_page=False)
        try:
            await page.goto(base+('/operations-test' if fixture else '/admin'),wait_until='domcontentloaded')
            if not fixture:
                await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                await page.wait_for_timeout(3500)
                text=Path('/app/memory/test_credentials.md').read_text()
                await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',text,re.M).group(1))
                await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',text,re.M).group(1))
                async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as pending:
                    await click('admin-login-submit')
                check('admin public login',(await pending.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            await page.wait_for_timeout(1000)
            before=await state()
            page.on('request',lambda r:writes.append(r.url) if r.method=='POST' and '/api/state' in r.url else None)
            await planner()
            options=await page.get_by_test_id('dispatch-order-select').locator('option').evaluate_all('(es)=>es.map(e=>({value:e.value,text:e.textContent}))')
            completed=[o for o in options if '0 PCS pending' in o['text'] and not re.search(r'\d0 PCS pending',o['text'])]
            check('order chooser excludes completed orders',not completed)
            if fixture:
                await start('order:TEST_PARTIAL')
                check('partial pending order preloads blank not rounded',await page.get_by_test_id('dispatch-line-qty-0-0').input_value()=='' and '15 PCS' in await page.get_by_test_id('dispatch-partial-0-0').inner_text() and await page.get_by_test_id('dispatch-save-draft').is_disabled())
                await page.get_by_test_id('dispatch-line-qty-0-0').fill('0')
                check('explicit zero resolves partial warning but empty plan blocked',await page.get_by_test_id('dispatch-partial-0-0').count()==0 and await page.get_by_test_id('dispatch-save-draft').is_disabled())
                await page.get_by_test_id('dispatch-line-qty-0-1').fill('1')
                check('explicit removal plus substitute permits whole BDL draft',await page.get_by_test_id('dispatch-save-draft').is_enabled() and await page.get_by_test_id('dispatch-line-pcs-0-1').inner_text()=='10')
                await close()
                legacy=next(p for p in before['state']['dispatchPlans'] if p['orderKey']=='order:TEST_LEGACY')
                await click('dispatch-open-'+legacy['id'])
                check('legacy saved partial submit disabled',await page.get_by_test_id('dispatch-submit-approval').is_disabled() and await page.get_by_test_id('dispatch-partial-preview-0').is_visible())
                await click('dispatch-edit-plan')
                check('legacy edit blank and adjustment warning',await page.get_by_test_id('dispatch-line-qty-0-0').input_value()=='' and await page.get_by_test_id('dispatch-partial-0-0').is_visible())
                await page.get_by_test_id('dispatch-line-qty-0-0').fill('2')
                async with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST') as pending:
                    await click('dispatch-save-draft')
                check('legacy adjusted draft saved',(await pending.value).status==200)
                await page.reload()
                await page.get_by_test_id('quick-entry-panel').wait_for()
                await planner()
                await click('dispatch-open-'+legacy['id'])
                await click('dispatch-edit-plan')
                check('saved legacy edit reload retains BDL and PCS',await page.get_by_test_id('dispatch-line-qty-0-0').input_value()=='2' and await page.get_by_test_id('dispatch-line-pcs-0-0').inner_text()=='20')
                await close()
                key='order:TEST_O1'
            else:
                key=next(o['value'] for o in options if o['value'] and o not in completed)
            await start(key)
            editor=page.get_by_test_id('dispatch-plan-editor')
            check('one optional direct product search, no per-line SKU or PCS unit selector',await editor.get_by_test_id('dispatch-add-product-search').count()==1 and await editor.locator('[data-testid^="dispatch-item-"][data-testid$="-search"],select[data-testid*="unit"]').count()==0 and await editor.get_by_text('Quantity (BDL)',exact=True).count()>0)
            qty=page.get_by_test_id('dispatch-line-qty-0-0')
            original_qty=await qty.input_value()
            for value in ['-1','1.5',str(int(await qty.get_attribute('max'))+1)]:
                await qty.fill(value)
                check('invalid BDL '+value+' blocks save',await page.get_by_test_id('dispatch-save-draft').is_disabled())
            await qty.fill(await qty.get_attribute('max'))
            check('maximum whole BDL accepted client-side',await page.get_by_test_id('dispatch-save-draft').is_enabled())
            await qty.fill(original_qty)
            if fixture:
                await click('dispatch-rack-toggle-0-0')
                await page.get_by_test_id('dispatch-line-rack-0-0').select_option('A-02')
                check('rack selection updates row context','A-02' in await page.get_by_test_id('dispatch-rack-toggle-0-0').inner_text() and '3 BDL' in await page.get_by_test_id('dispatch-colour-context-0-0').inner_text())
            for width in [320,390,1920]:
                await layout(width)
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('dispatch-plan-notes').fill('TEST_UNSAVED_REVIEW')
            page.once('dialog',lambda d:d.dismiss())
            await click('dispatch-editor-close')
            check('cancel dismissal retains draft',await page.get_by_test_id('dispatch-plan-notes').input_value()=='TEST_UNSAVED_REVIEW')
            await close()
            check('confirmed close removes draft',await editor.count()==0)
            after=await state()
            check('original order stock prices preserved',all(after['state'][k]==before['state'][k] for k in ['orders','stock','products','dispatch']))
            if not fixture:
                check('zero public business writes and unchanged revision',not writes and after==before)
            else:
                staff=await browser.new_page(viewport={'width':390,'height':844})
                await staff.goto(base+'/staff')
                await staff.get_by_label('Department login ID',exact=True).fill('test_dispatch')
                await staff.get_by_label('Password',exact=True).fill(os.environ['DISPATCH_TEST_PASSWORD'])
                await staff.get_by_role('button',name='Sign in',exact=True).click(force=True)
                await staff.get_by_test_id('dispatch-order-select').wait_for()
                await staff.get_by_test_id('dispatch-order-select').select_option('order:TEST_O1')
                await staff.get_by_test_id('dispatch-start-plan').click(force=True)
                await staff.get_by_test_id('dispatch-line-qty-0-0').fill('1')
                await staff.get_by_test_id('dispatch-line-qty-0-1').fill('1')
                await staff.get_by_test_id('dispatch-plan-notes').fill('TEST_STAFF_EDIT')
                await staff.get_by_test_id('dispatch-remove-product-1').click(force=True)
                await staff.get_by_test_id('dispatch-save-draft').evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
                await staff.wait_for_timeout(200)
                async with staff.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST') as pending:
                    await staff.get_by_test_id('dispatch-save-draft').click(force=True)
                check('Dispatch staff can change colour quantity remove item and notes',(await pending.value).status==200)
                check('Dispatch staff saved draft still requires approval',await staff.get_by_test_id('dispatch-plan-status').inner_text()=='Draft' and await staff.get_by_test_id('dispatch-confirm').count()==0 and await staff.get_by_test_id('dispatch-approve-plan').count()==0)
                final=await state()
                own=next(p for p in final['state']['dispatchPlans'] if p['orderKey']=='order:TEST_O1')
                check('staff changes persist without order stock mutation',own['notes']=='TEST_STAFF_EDIT' and [(l['color'],l['pcs']) for l in own['lines']]==[('Blue',10),('Red',10)] and final['state']['orders']==before['state']['orders'] and final['state']['stock']==before['state']['stock'])
                await staff.close()
            check('no uncaught runtime errors',not errors)
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL '+str(e),flush=True)
            await page.screenshot(path=str(OUT/f'dispatch_bdl_{label}_failure_iter18.jpg'),quality=40,full_page=False)
        finally:
            if not fixture and any(c['name']=='sp_admin' for c in await context.cookies()):
                response=await page.request.post(base+'/api/admin-auth',headers={'Origin':base},data={'action':'logout'})
                check('public own session logout',response.status==200)
            (OUT/f'dispatch_bdl_{label}_iter18.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':len(writes),'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)


if __name__=='__main__':
    asyncio.run(main())
"""Actual operations and staff pages against disposable D1/Worker; no mocked APIs."""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright, expect

OUT = Path('/app/test_reports')

async def main():
    base = os.environ['DISPATCH_FIXTURE_URL'].rstrip('/')
    password = os.environ['DISPATCH_TEST_PASSWORD']
    admin_cookie = os.environ['DISPATCH_ADMIN_COOKIE']
    checks, failures, errors, layouts = {}, [], [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width':390, 'height':844})
        name, value = admin_cookie.split('=', 1)
        await context.add_cookies([{'name':name, 'value':value, 'url':base}])
        page = await context.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_default_timeout(7000)
        staff_ctx = await browser.new_context(viewport={'width':390, 'height':844})
        staff = await staff_ctx.new_page()
        staff.on('pageerror', lambda e: errors.append(str(e)))
        staff.set_default_timeout(7000)

        def check(label, ok):
            checks[label] = bool(ok)
            print(('PASS ' if ok else 'FAIL ') + label, flush=True)
            if not ok:
                failures.append(label)

        async def click(pg, test_id):
            el = pg.get_by_test_id(test_id)
            await el.evaluate('(el)=>el.scrollIntoView({block:"center",behavior:"instant"})')
            await pg.wait_for_timeout(200)
            await el.click(force=True)

        async def button(pg, text):
            el = pg.get_by_role('button', name=text, exact=True)
            await el.scroll_into_view_if_needed()
            await el.click(force=True)

        async def api(pg, action=None):
            r = await pg.request.get(base+'/api/state')
            assert r.status == 200, f'GET state: {r.status}'
            data = await r.json()
            if action:
                r = await pg.request.post(base+'/api/state', headers={'Origin':base}, data={**action,'revision':data['revision']})
                assert r.status == 200, f'POST state: {r.status} {await r.text()}'
                data = await r.json()
            return data['state']

        async def saved(pg, test_id):
            invalid = await pg.locator('input:invalid,select:invalid,textarea:invalid').evaluate_all('(es)=>es.map(e=>({id:e.dataset.testid,value:e.value,message:e.validationMessage}))')
            if invalid:
                print('Native validation blocking '+test_id+': '+json.dumps(invalid),flush=True)
            try:
                async with pg.expect_response(lambda r: '/api/state' in r.url and r.request.method == 'POST') as pending:
                    await click(pg, test_id)
            except Exception:
                info = await pg.get_by_test_id(test_id).evaluate('''e=>({type:e.type,disabled:e.disabled,form:!!e.form,valid:e.form?.checkValidity(),rect:e.getBoundingClientRect().toJSON(),hit:(()=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,400)})()})''')
                print('Blocked submit '+test_id+': '+json.dumps(info),flush=True)
                raise
            r = await pending.value
            body = await r.json()
            assert r.status == 200, f'{test_id}: {r.status} {body.get("error")}'
            return body['state']

        async def layout(pg, label):
            data = await pg.evaluate('''() => ({overflow:document.documentElement.scrollWidth>innerWidth,
                duplicates:[...document.querySelectorAll('[data-testid]')].map(e=>e.dataset.testid).filter((v,i,a)=>a.indexOf(v)!==i),
                small:[...document.querySelectorAll('.erp-card button,.erp-card input,.erp-card select,.erp-planning button,[data-testid="production-plan-draft"] button,[data-testid="production-plan-draft"] input,[data-testid="production-plan-draft"] select,[data-testid="production-planning-page"] .tabs button')].filter(e=>e.getClientRects().length&&!e.disabled&&(e.getBoundingClientRect().height<43.5||e.getBoundingClientRect().width<43.5)).map(e=>({id:e.dataset.testid,height:e.getBoundingClientRect().height,width:e.getBoundingClientRect().width}))})''')
            if data['overflow']:
                data['offenders'] = await pg.evaluate('''() => [...document.querySelectorAll('body *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.x>=0&&r.right>innerWidth+1&&getComputedStyle(e).position!=='fixed'}).map(e=>({tag:e.tagName,class:e.className,id:e.dataset.testid,text:e.textContent?.slice(0,65),x:e.getBoundingClientRect().x,right:e.getBoundingClientRect().right})).slice(0,16)''')
                await pg.screenshot(path=str(OUT/('staff_overflow_'+str(pg.viewport_size['width'])+'_iter15.jpg')),quality=40,full_page=False)
            layouts.append({'label':label, **data})
            check(label+' no overflow/duplicate IDs/short targets', not data['overflow'] and not data['duplicates'] and not data['small'])

        async def fail(label, e, pg=page):
            failures.append(label+': '+str(e))
            print('FAIL '+failures[-1], flush=True)
            await pg.screenshot(path=str(OUT/(label+'_dispatch_failure_iter15.jpg')), quality=40, full_page=False)

        plan_id = ''
        original = None
        try:
            await page.goto(base+'/operations-test')
            await page.get_by_test_id('quick-entry-panel').wait_for()
            original = await api(page)
            await click(page,'dept-tab-sales')
            await button(page,'View Order')
            await expect(page.get_by_test_id('order-workflow-links')).to_be_visible()
            await page.get_by_role('dialog').get_by_role('button',name='Dispatch Order',exact=True).click(force=True)
            await expect(page.get_by_test_id('dispatch-plan-editor')).to_be_visible()
            check('linked order preloads grouped products and BDL quantities', 'TEST_A' in await page.get_by_test_id('dispatch-product-title-0').inner_text() and await page.get_by_test_id('dispatch-line-qty-0-0').input_value()=='2' and 'TEST_B' in await page.get_by_test_id('dispatch-product-title-1').inner_text())
            check('no search SKU or PCS unit in dispatch editor', await page.locator('[data-testid^="dispatch-item-"][data-testid$="-search"]').count()==0 and await page.locator('[data-testid^="dispatch-line-unit-"]').count()==0 and await page.get_by_text('Quantity (BDL)',exact=True).count()>0)
            await page.get_by_test_id('dispatch-line-qty-0-0').fill('1')
            await page.get_by_test_id('dispatch-line-qty-0-1').fill('1')
            await page.get_by_test_id('dispatch-line-qty-0-0').fill('1.5')
            check('fractional BDL cannot be saved', await page.get_by_test_id('dispatch-save-draft').is_disabled())
            await page.get_by_test_id('dispatch-line-qty-0-0').fill('1')
            await click(page,'dispatch-remove-product-1')
            await click(page,'dispatch-add-product-sku')
            await page.get_by_test_id('searchable-select-input').fill('test_b')
            await click(page,'searchable-select-option-0')
            check('search sheet updates dispatch add-product choice',await page.get_by_test_id('dispatch-add-product-sku').input_value()=='TEST_B')
            await click(page,'dispatch-add-product')
            check('optional add product without SKU search', 'TEST_B' in await page.get_by_test_id('dispatch-product-title-1').inner_text() and await page.locator('input[placeholder="SKU or product name"]').count()==0)
            await click(page,'dispatch-remove-product-1')
            await page.get_by_test_id('dispatch-plan-notes').fill('TEST_BROWSER internal dispatch notes')
            await page.get_by_test_id('dispatch-plan-vehicle').fill('TEST_BROWSER Truck')
            await page.get_by_test_id('dispatch-plan-delivery-note').fill('TEST_BROWSER_DN')
            await page.get_by_test_id('dispatch-product-0').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'dispatch_bdl_editor_phone.jpg'),quality=20,full_page=False)
            page.once('dialog', lambda d:d.dismiss())
            await click(page,'dept-tab-overview')
            check('dispatch unsaved navigation dismiss preserves edits', await page.get_by_test_id('dispatch-plan-notes').input_value()=='TEST_BROWSER internal dispatch notes')
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
                await layout(page,'dispatch editor '+str(width))
            await page.set_viewport_size({'width':390,'height':844})
            state = await saved(page,'dispatch-save-draft')
            plan = state['dispatchPlans'][0]
            plan_id = plan['id']
            check('actual BDL draft saved immutable order and stock', state['orders']==original['orders'] and state['stock']==original['stock'] and [(r['color'],r['pcs']) for r in plan['lines']]==[('Blue',10),('Red',10)])
            await page.reload()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await click(page,'dept-tab-godown')
            await click(page,'sub-tab-dispatch')
            await click(page,'dispatch-open-'+plan_id)
            check('dispatch reload keeps reference notes source', plan['ref']==await page.get_by_test_id('dispatch-plan-reference').inner_text() and 'TEST_BROWSER internal dispatch notes' in await page.get_by_test_id('dispatch-saved-notes').inner_text())
            await saved(page,'dispatch-submit-approval')
            await expect(page.get_by_test_id('dispatch-plan-status')).to_have_text('Awaiting admin approval')
            check('admin reject disabled without reason', await page.get_by_test_id('dispatch-reject-plan').is_disabled())
            await page.get_by_test_id('dispatch-reject-reason').fill('TEST_BROWSER revise')
            await saved(page,'dispatch-reject-plan')
            await expect(page.get_by_test_id('dispatch-rejection-reason')).to_contain_text('TEST_BROWSER revise')
            await click(page,'dispatch-edit-plan')
            await page.get_by_test_id('dispatch-plan-notes').fill('TEST_BROWSER corrected internal notes')
            await saved(page,'dispatch-save-draft')
            await saved(page,'dispatch-submit-approval')
            await saved(page,'dispatch-approve-plan')
            await expect(page.get_by_test_id('dispatch-plan-status')).to_have_text('Approved')
            check('actual UI reject edit resubmit approve lifecycle', (await api(page))['dispatchPlans'][0]['status']=='Approved')
        except Exception as e:
            await fail('admin_dispatch',e)
            # Continue independent staff coverage using a real-route-created fixture, without hiding failed UI save.
            state = await api(page,{'type':'saveDispatchPlan','orderKey':'order:TEST_O1','date':'2026-01-01','notes':'TEST_BROWSER corrected internal notes','vehicle':'TEST_BROWSER Truck','deliveryNote':'TEST_BROWSER_DN','lines':[{'code':'TEST_A','color':'Red','qty':1,'unit':'BDL','rack':''},{'code':'TEST_A','color':'Blue','qty':1,'unit':'BDL','rack':''}]})
            plan_id = state['dispatchPlans'][0]['id']
            for action in ['submitDispatchPlan','approveDispatchPlan']:
                plan=state['dispatchPlans'][0]
                state=await api(page,{'type':action,'planId':plan['id'],'expectedVersion':plan['version']})

        try:
            await staff.goto(base+'/staff')
            await staff.get_by_label('Department login ID',exact=True).fill('test_dispatch')
            await staff.get_by_label('Password',exact=True).fill(password)
            await button(staff,'Sign in')
            await staff.get_by_test_id('dispatch-planning').wait_for()
            check('Dispatch login defaults planner and only stock/dispatch navigation', await staff.get_by_test_id('sidebar-nav').locator('[data-testid^="nav-"]').evaluate_all('(es)=>es.map(e=>e.dataset.testid)')==['nav-group-godown','nav-stock','nav-dispatch'] and await staff.get_by_test_id('role-view-select').count()==0)
            await click(staff,'dispatch-open-'+plan_id)
            check('Dispatch staff has confirm but no admin decision', await staff.get_by_test_id('dispatch-confirm').count()==1 and await staff.get_by_test_id('dispatch-approve-plan').count()==0)
            for width in [320,390,1920]:
                await staff.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
                await layout(staff,'staff approved detail '+str(width))
            await staff.set_viewport_size({'width':390,'height':844})
            await staff.get_by_test_id('dispatch-actual-date').fill('2026-01-01')
            staff.once('dialog',lambda d:d.accept())
            state = await saved(staff,'dispatch-confirm')
            await expect(staff.get_by_test_id('dispatch-plan-status')).to_have_text('Dispatched')
            full = await api(page)
            check('staff actual confirm stored proper BDL fulfilment and colour extras', full['dispatchPlans'][0]['fulfilledPcs']==10 and full['dispatchPlans'][0]['extraPcs']==10 and full['orders'][0]['remaining']==10 and full['orders'][1]['remaining']==20 and all({k:v for k,v in before.items() if k!='remaining'}=={k:v for k,v in after.items() if k!='remaining'} for before,after in zip(original['orders'],full['orders'])))
            await click(staff,'dispatch-audit-toggle')
            check('audit includes approval and authenticated staff confirmation', 'test_dispatch (Dispatch)' in await staff.get_by_test_id('dispatch-plan-audit').inner_text() and 'Approved' in await staff.get_by_test_id('dispatch-plan-audit').inner_text())
            await click(staff,'dispatch-share-delivery')
            await expect(staff.get_by_test_id('share-sheet')).to_be_visible()
            share = await staff.get_by_test_id('share-preview').inner_text()
            check('staff share correct delivery ref truck and no internal notes', 'TEST_BROWSER_DN' in share and 'TEST_BROWSER Truck' in share and 'internal notes' not in share)
            check('staff share never contains NaN/undefined financial placeholders', 'NaN' not in share and 'undefined' not in share)
            await staff.screenshot(path=str(OUT/'dispatch_staff_delivery_iter15.jpg'),quality=40,full_page=False)
            await staff.get_by_test_id('share-sheet').get_by_role('button',name='Close',exact=True).last.click(force=True)
            await button(staff,'Sign out')
            await expect(staff.get_by_label('Department login ID',exact=True)).to_be_visible()
            auth = await staff.request.get(base+'/api/staff-auth')
            check('staff UI logout revokes own session', (await auth.json())['account'] is None)
        except Exception as e:
            await fail('staff_dispatch',e,staff)

        try:
            await page.reload()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await click(page,'dept-tab-masters')
            await click(page,'sub-tab-staff-accounts')
            await page.get_by_test_id('staff-account-dispatch').wait_for()
            check('Department Logins option includes Dispatch account', 'test_dispatch' in await page.get_by_test_id('staff-username-dispatch').inner_text())
            await click(page,'dept-tab-sales')
            await button(page,'View Order')
            check('original Connected work shows dispatched plan', 'Dispatched' in await page.get_by_test_id('order-dispatch-plan-'+plan_id).inner_text())
            await page.get_by_role('dialog').get_by_role('button',name='Close',exact=True).last.click(force=True)
            # Increase only this run's disposable order demand through a new TEST order.
            await api(page,{'type':'orderBatch','date':'2026-01-01','party':'TEST_BROWSER extra demand','lines':[{'code':'TEST_A','color':'Blue','qty':10}]})
            await page.get_by_role('button',name='Refresh data',exact=True).click(force=True)
            await click(page,'dept-tab-production')
            await page.get_by_role('button').filter(has=page.get_by_role('heading',name='Production Planning',exact=True)).first.click(force=True)
            await page.get_by_test_id('production-planning-page').wait_for()
            check('Production defaults saved Plans with shortages separated', await page.get_by_test_id('production-tab-plans').get_attribute('class')=='selected' and await page.get_by_test_id('production-demand').count()==0 and await page.get_by_test_id('production-saved-search').count()==1)
            await page.screenshot(path=str(OUT/'production_default_plans_iter16.jpg'),quality=40,full_page=False)
            await click(page,'production-tab-sales-order-shortages')
            await page.get_by_test_id('production-demand').wait_for()
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
                await layout(page,'production shortages '+str(width))
            await click(page,'production-plan-shortage-TEST_A')
            await expect(page.get_by_test_id('production-draft-sources')).to_contain_text('TEST_SO1')
            check('shortage UI preloads BDL targets and safe source reference', int(await page.get_by_test_id('production-qty-Blue').input_value())>0 and await page.get_by_test_id('production-plan-sku').input_value()=='TEST_A')
            check('shortage switches to Plans and disables mixed targets', await page.get_by_test_id('production-tab-plans').get_attribute('class')=='selected' and await page.get_by_test_id('production-mixed-bdl').is_disabled())
            current_blue = sum(row['pcs'] for row in (await api(page))['stock'] if row['code']=='TEST_A' and row['color']=='Blue')
            check('production direct colour fields and visible stock context', await page.get_by_test_id('production-qty-Blue').count()==1 and await page.get_by_test_id('production-qty-Red').count()==1 and await page.get_by_test_id('production-add-color').count()==0 and await page.get_by_test_id('production-stock-graph').count()==0 and await page.get_by_test_id('production-context').evaluate('e=>e.tagName')=='SECTION' and f'{current_blue} PCS' in await page.get_by_test_id('production-stock-Blue').inner_text())
            await page.get_by_test_id('production-qty-Red').fill('3')
            check('direct colour quantities update PCS preview', '30 PCS' in await page.get_by_test_id('production-pcs-Red').inner_text())
            await page.get_by_test_id('production-qty-Red').fill('0')
            check('clear colour back to zero updates target', '0 PCS' in await page.get_by_test_id('production-pcs-Red').inner_text())
            await page.get_by_test_id('production-plan-notes').fill('TEST_BROWSER linked production')
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
                await layout(page,'production draft '+str(width))
            await page.set_viewport_size({'width':390,'height':844})
            state = await saved(page,'production-save-plan')
            production_plan = state['productionPlans'][0]
            await click(page,'production-tab-sales-order-shortages')
            check('actual production save source refs notes no duplicate shortage', production_plan['remarks']=='TEST_BROWSER linked production' and 'TEST_SO1' in production_plan['sourceOrderRefs'] and await page.get_by_test_id('production-plan-shortage-TEST_A').count()==0 and all(r['color']!='Red' for r in production_plan['rows']))
            await click(page,'production-tab-plans')
            await page.get_by_test_id('production-planning-page').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'production_saved_plans_iter16.jpg'),quality=40,full_page=False)
            await click(page,'production-view-'+production_plan['id'])
            await expect(page.get_by_test_id('production-saved-sources')).to_contain_text('TEST_SO1')
            await click(page,'production-edit-'+production_plan['id'])
            check('saved production edit retains source refs and notes', 'TEST_SO1' in await page.get_by_test_id('production-draft-sources').inner_text() and await page.get_by_test_id('production-plan-notes').input_value()=='TEST_BROWSER linked production')
            page.once('dialog',lambda d:d.dismiss())
            await click(page,'dept-tab-sales')
            check('production unsaved shell navigation dismiss retains draft', await page.get_by_test_id('production-plan-draft').count()==1)
            # Existing View Plan control must not silently discard dirty edits.
            await page.get_by_test_id('production-plan-notes').fill('TEST_BROWSER UNSAVED')
            dialogs=[]
            async def dismiss(d):
                dialogs.append(d.message)
                await d.dismiss()
            page.on('dialog',dismiss)
            await click(page,'production-view-'+production_plan['id'])
            check('production View Plan guards dirty draft', bool(dialogs) and await page.get_by_test_id('production-plan-notes').count()==1)
            page.remove_listener('dialog',dismiss)
            for control in ['production-tab-sales-order-shortages','production-draft-cancel','production-draft-cancel-bottom']:
                dialogs=[]
                page.on('dialog',dismiss)
                await click(page,control)
                check(control+' dismissal preserves unsaved inputs', bool(dialogs) and await page.get_by_test_id('production-plan-notes').input_value()=='TEST_BROWSER UNSAVED')
                page.remove_listener('dialog',dismiss)
            # Explicit manual switch edits the same linked saved draft and removes links on the real server.
            await click(page,'production-switch-manual')
            check('explicit manual switch enables mixed and removes draft source UI', await page.get_by_test_id('production-mixed-bdl').is_enabled() and await page.get_by_test_id('production-draft-sources').count()==0)
            switched = await saved(page,'production-save-plan')
            switched_plan = next(p for p in switched['productionPlans'] if p['id']==production_plan['id'])
            check('manual switch persists source removal on existing plan', not switched_plan.get('sourceMode') and not switched_plan.get('sourceOrderRefs') and not switched_plan.get('sourceOrderKeys'))
            await page.reload()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await click(page,'dept-tab-production')
            await page.get_by_role('button').filter(has=page.get_by_role('heading',name='Production Planning',exact=True)).first.click(force=True)
            await click(page,'production-view-'+production_plan['id'])
            check('production reload keeps existing saved record without source refs', await page.get_by_test_id('production-saved-sources').count()==0 and await page.get_by_test_id('production-edit-'+production_plan['id']).count()==1)
        except Exception as e:
            await fail('production_planning',e)

        try:
            await click(page,'production-new-plan')
            await page.get_by_test_id('production-plan-search').fill('Bucket')
            await click(page,'production-plan-sku')
            await page.get_by_test_id('searchable-select-input').fill('test_a')
            await click(page,'searchable-select-option-0')
            check('typed product code selects production SKU',await page.get_by_test_id('production-plan-sku').input_value()=='TEST_A')
            check('new manual plan shows all individual colours and requires positive target', await page.get_by_test_id('production-qty-Blue').count()==1 and await page.get_by_test_id('production-qty-Red').count()==1 and await page.get_by_test_id('production-qty-Mixed Color').count()==0 and await page.get_by_test_id('production-save-plan').is_disabled())
            check('stock history and machine context displayed without expansion', 'Last Production Plan' in await page.get_by_test_id('production-context').inner_text() and 'TEST_BROWSER UNSAVED' in await page.get_by_test_id('production-context').inner_text() and await page.get_by_test_id('production-machine-details').evaluate('e=>e.tagName')=='SECTION')
            for value in ['-1','1.5','1000001']:
                await page.get_by_test_id('production-qty-Blue').fill(value)
                check('invalid single quantity '+value+' rejected before save', await page.get_by_test_id('production-save-plan').is_disabled())
            await page.get_by_test_id('production-qty-Blue').fill('2')
            dialogs=[]
            page.on('dialog',dismiss)
            await page.get_by_test_id('production-plan-sku').select_option('TEST_B')
            check('SKU change dismissal preserves targets and SKU', bool(dialogs) and await page.get_by_test_id('production-plan-sku').input_value()=='TEST_A' and await page.get_by_test_id('production-qty-Blue').input_value()=='2')
            page.remove_listener('dialog',dismiss)
            page.once('dialog',lambda d:d.accept())
            await page.get_by_test_id('production-plan-sku').select_option('TEST_B')
            check('confirmed SKU change clears targets and applicability', await page.get_by_test_id('production-qty-Blue').input_value()=='' and await page.get_by_test_id('production-qty-Red').count()==0 and await page.get_by_test_id('production-save-plan').is_disabled())
            await page.get_by_test_id('production-plan-sku').select_option('TEST_A')
            await page.get_by_test_id('production-qty-Blue').fill('2')
            await page.get_by_test_id('production-qty-Red').fill('0')
            await page.get_by_test_id('production-plan-notes').fill('TEST_BROWSER manual direct')
            before = await api(page)
            state = await saved(page,'production-save-plan')
            manual = state['productionPlans'][0]
            immutable=['stock','loose','orders','products','primaryDiscounts','dispatchPlans','dispatch']
            check('search-selected product saved in real production plan without business mutation', manual['code']=='TEST_A' and manual['rows']==[{'color':'Blue','singleBdl':2,'mixedPcs':0,'target':20,'produced':0,'assembled':0}] and all(state.get(k)==before.get(k) for k in immutable))
            await click(page,'production-view-'+manual['id'])
            await click(page,'production-edit-'+manual['id'])
            await page.get_by_test_id('production-qty-Blue').fill('0')
            await page.get_by_test_id('production-mixed-bdl').fill('2')
            await page.get_by_test_id('production-mix-Blue').fill('10')
            check('mixed recipe needs at least two colours', await page.get_by_test_id('production-save-plan').is_disabled())
            await page.get_by_test_id('production-mix-Blue').fill('4')
            await page.get_by_test_id('production-mix-Red').fill('5')
            check('mixed recipe must sum exactly pack', await page.get_by_test_id('production-save-plan').is_disabled())
            await page.get_by_test_id('production-mix-Red').fill('6')
            check('mixed-only target preview allows zero single BDL', await page.get_by_test_id('production-save-plan').is_enabled() and '8 PCS' in await page.get_by_test_id('production-pcs-Blue').inner_text() and '12 PCS' in await page.get_by_test_id('production-pcs-Red').inner_text())
            await page.get_by_test_id('production-qty-Blue').fill('1')
            check('combined single and mixed totals accurate', '18 PCS' in await page.get_by_test_id('production-pcs-Blue').inner_text() and '30 PCS' in await page.get_by_test_id('production-target-summary').inner_text() and '3 BDL' in await page.get_by_test_id('production-target-summary').inner_text())
            combined = await saved(page,'production-save-plan')
            combined_plan=next(p for p in combined['productionPlans'] if p['id']==manual['id'])
            check('combined single and mixed save persists exact breakup', combined_plan['mixedBdl']==2 and combined_plan['mix']=={'Blue':4,'Red':6} and sum(r['target'] for r in combined_plan['rows'])==30)
            await click(page,'production-view-'+manual['id'])
            await click(page,'production-edit-'+manual['id'])
            await page.get_by_test_id('production-qty-Blue').fill('0')
            mixed_state = await saved(page,'production-save-plan')
            mixed_plan=next(p for p in mixed_state['productionPlans'] if p['id']==manual['id'])
            check('mixed-only edit save accepts all singles zero', mixed_plan['mixedBdl']==2 and all(r['singleBdl']==0 for r in mixed_plan['rows']) and sum(r['target'] for r in mixed_plan['rows'])==20)
            await page.reload()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await click(page,'dept-tab-production')
            await page.get_by_role('button').filter(has=page.get_by_role('heading',name='Production Planning',exact=True)).first.click(force=True)
            await click(page,'production-view-'+manual['id'])
            await click(page,'production-edit-'+manual['id'])
            check('mixed-only reload edit retains recipe without requiring singles', await page.get_by_test_id('production-qty-Blue').input_value()=='' and await page.get_by_test_id('production-qty-Red').input_value()=='' and await page.get_by_test_id('production-mixed-bdl').input_value()=='2' and await page.get_by_test_id('production-mix-Blue').input_value()=='4' and await page.get_by_test_id('production-save-plan').is_enabled())
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
                await layout(page,'production mixed-only editor '+str(width))
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('production-colour-targets').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'production_direct_mixed_editor_iter16.jpg'),quality=40,full_page=False)
            page.once('dialog',lambda d:d.accept())
            await click(page,'production-draft-cancel')
            # All master setup belongs to this disposable D1, never the public preview.
            for own_id in [production_plan['id'],manual['id']]:
                await api(page,{'type':'cancelProductionPlan','planId':own_id})
            await api(page,{'type':'innerStandard','code':'TEST_A','enabled':True,'standard':{'pcsPerInner':5,'innersPerBdl':2,'mix':{'Blue':2,'Red':3}}})
            await api(page,{'type':'component','component':{'code':'TEST_HANDLE','name':'TEST Handle','colors':['Common']}})
            await api(page,{'type':'assemblyBom','code':'TEST_A','lines':[{'componentCode':'TEST_HANDLE','qty':1,'colorMode':'fixed','fixedColor':'Common'}]})
            await api(page,{'type':'manufacturingMaster','kind':'machines','record':{'id':'TEST_M','name':'TEST Machine','tonnage':150}})
            await api(page,{'type':'manufacturingMaster','kind':'moulds','record':{'id':'TEST_MOULD','name':'TEST Mould','cavities':2}})
            await api(page,{'type':'manufacturingMaster','kind':'mappings','record':{'sku':'TEST_A','machineId':'TEST_M','mouldId':'TEST_MOULD','approved':True,'preferred':True}})
            await page.get_by_role('button',name='Refresh data',exact=True).click(force=True)
            await click(page,'production-new-plan')
            await page.get_by_test_id('production-plan-sku').select_option('TEST_A')
            await page.get_by_test_id('production-mixed-bdl').fill('3')
            check('fixed inner recipe read-only and scaled per BDL', await page.get_by_test_id('production-mix-Blue').count()==0 and '4'==await page.get_by_test_id('production-mixed-pcs-Blue').locator('strong').inner_text() and '6'==await page.get_by_test_id('production-mixed-pcs-Red').locator('strong').inner_text() and '2 PCS per inner' in await page.get_by_test_id('production-mixed-pcs-Blue').inner_text() and '12 PCS' in await page.get_by_test_id('production-pcs-Blue').inner_text() and '18 PCS' in await page.get_by_test_id('production-pcs-Red').inner_text())
            check('component shortage preview and mapped machine visible while draft save enabled', '30 PCS short' in await page.get_by_test_id('production-component-requirement-0').inner_text() and 'TEST_M' in await page.get_by_test_id('production-machine-details').inner_text() and await page.get_by_test_id('production-save-plan').is_enabled())
            for width in [320,390,1920]:
                await page.set_viewport_size({'width':width,'height':844 if width<1000 else 1080})
                await layout(page,'fixed recipe requirements and context '+str(width))
                await page.get_by_test_id('production-colour-targets').scroll_into_view_if_needed()
                await page.screenshot(path=str(OUT/('production_fixed_editor_'+str(width)+'_iter16.jpg')),quality=40,full_page=False)
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('production-plan-preview').scroll_into_view_if_needed()
            await page.screenshot(path=str(OUT/'production_requirements_iter16.jpg'),quality=40,full_page=False)
            before=await api(page)
            fixed_state=await saved(page,'production-save-plan')
            fixed_plan=fixed_state['productionPlans'][0]
            check('fixed mixed-only draft saved actual BOM mapping without business mutation', fixed_plan['mix']=={'Blue':4,'Red':6} and fixed_plan['requirements']==[{'code':'TEST_HANDLE','color':'Common','pcs':30}] and fixed_plan['machineId']=='TEST_M' and all(fixed_state.get(k)==before.get(k) for k in immutable))
            await click(page,'production-view-'+fixed_plan['id'])
            check('component shortage blocks release not draft save', await page.get_by_test_id('production-release-plan').is_disabled())
            await click(page,'production-edit-'+fixed_plan['id'])
            check('fixed mixed-only saved edit stays valid', await page.get_by_test_id('production-save-plan').is_enabled() and await page.get_by_test_id('production-mixed-bdl').input_value()=='3')
            page.once('dialog',lambda d:d.accept())
            await click(page,'production-draft-cancel')
            await page.reload()
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await click(page,'dept-tab-production')
            await page.get_by_role('button').filter(has=page.get_by_role('heading',name='Production Planning',exact=True)).first.click(force=True)
            await click(page,'production-view-'+fixed_plan['id'])
            await click(page,'production-edit-'+fixed_plan['id'])
            check('fixed mixed-only reload preserves recipe mapping requirements', await page.get_by_test_id('production-save-plan').is_enabled() and await page.get_by_test_id('production-mixed-bdl').input_value()=='3' and '30 PCS short' in await page.get_by_test_id('production-component-requirement-0').inner_text() and 'TEST_MOULD' in await page.get_by_test_id('production-machine-details').inner_text())
            page.once('dialog',lambda d:d.accept())
            await click(page,'production-tab-sales-order-shortages')
            check('confirmed tab switch discards draft and changes view', await page.get_by_test_id('production-demand').count()==1 and await page.get_by_test_id('production-plan-draft').count()==0)
        except Exception as e:
            await fail('production_manual_mixed',e)

        check('no uncaught runtime errors', not errors)
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        (OUT/'dispatch_planning_browser_iter16.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'layouts':layouts,'scope':'Actual operations/staff components and real Worker/D1. Disposable accounts and TEST records only. No mocked API/save callbacks.'},indent=2))
        await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
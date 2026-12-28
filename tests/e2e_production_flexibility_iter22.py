"""Actual phone Production/Packing forms with disposable real Worker/D1 only; no mocks."""
import asyncio
import csv
import io
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    base = os.environ['PRODUCTION_FIXTURE_URL'].rstrip('/')
    plan_id = os.environ['PRODUCTION_PLAN_ID']
    checks, failures, errors, layouts = {}, [], [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        context = await browser.new_context(viewport={'width':390,'height':844})
        page = await context.new_page()
        page.set_default_timeout(8000)
        page.on('pageerror', lambda e:errors.append(str(e)))

        def check(label, ok):
            checks[label] = bool(ok)
            print(('PASS ' if ok else 'FAIL ')+label, flush=True)
            if not ok:
                failures.append(label)

        async def tap(test_id):
            await page.get_by_test_id(test_id).scroll_into_view_if_needed()
            await page.wait_for_timeout(200)
            await page.get_by_test_id(test_id).click(force=True)
            await page.wait_for_timeout(100)

        async def api(pg=page):
            response = await pg.request.get(base+'/api/state')
            assert response.status == 200
            return await response.json()

        async def layout(label):
            data = await page.evaluate('''() => ({overflow:document.documentElement.scrollWidth>innerWidth,
              short:[...document.querySelectorAll('[role="dialog"] button,[role="dialog"] input,[role="dialog"] select')].filter(e=>e.getClientRects().length&&!e.disabled&&e.type!=='checkbox').filter(e=>{let r=e.getBoundingClientRect();return r.width<43.5||r.height<43.5}).map(e=>({label:e.closest('label')?.textContent?.slice(0,80)||e.textContent?.slice(0,30),width:e.getBoundingClientRect().width,height:e.getBoundingClientRect().height}))})''')
            if data['overflow']:
                data['viewport'] = await page.evaluate('innerWidth')
                data['pageWidth'] = await page.evaluate('document.documentElement.scrollWidth')
                data['offenders'] = await page.evaluate('''() => [...document.querySelectorAll('.packing-planner *')].filter(e=>{let r=e.getBoundingClientRect();return r.width&&r.right>innerWidth+1&&getComputedStyle(e).position!=='fixed'}).map(e=>({tag:e.tagName,class:e.className,label:e.textContent?.slice(0,70),right:e.getBoundingClientRect().right,width:e.getBoundingClientRect().width})).slice(0,12)''')
                await page.screenshot(path=str(OUT/('production_linked_overflow_'+str(data['viewport'])+'_iter22.jpg')),quality=40,full_page=False)
            layouts.append({'label':label,**data})
            check(label+' no page overflow', not data['overflow'])
            check(label+' minimum44px form controls', not data['short'])

        async def selector_bounds(test_id, label):
            for width in [320,390]:
                await page.set_viewport_size({'width':width,'height':844})
                rect = await page.get_by_test_id(test_id).evaluate('e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height,overflow:document.documentElement.scrollWidth>innerWidth}}')
                layouts.append({'label':label+' '+str(width),'selector':rect})
                check(label+' contained44px '+str(width),rect['left']>=0 and rect['right']<=width and rect['height']>=44 and not rect['overflow'])

        async def save():
            async with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST') as pending:
                await tap('entry-save-button')
            response = await pending.value
            data = await response.json()
            assert response.status == 200, data.get('error')
            await page.get_by_role('dialog').wait_for(state='hidden')
            return data['state']

        async def production(qty, linked=False, validate=False):
            await tap('add-production-button')
            dialog = page.get_by_role('dialog')
            await dialog.get_by_label(re.compile(r'^Product')).select_option('TEST_A')
            await dialog.get_by_label(re.compile(r'^Colour')).select_option('Blue')
            picker = page.get_by_test_id('production-entry-plan')
            check('plan optional default despite released/completed plan '+str(qty), await picker.input_value()=='' and not await picker.evaluate('e=>e.required'))
            if linked:
                await picker.select_option(plan_id)
                check('linked context permits extra '+str(qty),'You may record extra' in await page.get_by_test_id('production-entry-plan-context').inner_text())
            if validate:
                for width in [320,390]:
                    await page.set_viewport_size({'width':width,'height':844})
                    await layout('production product '+str(width))
                await page.screenshot(path=str(OUT/'production_optional_390_iter22.jpg'),quality=40,full_page=False)
            await tap('entry-step-next')
            if validate:
                await tap('entry-step-next')
                check('missing operator machine shift process prevents next', 'Machine' in await page.get_by_test_id('entry-stepper').inner_text() and await dialog.get_by_label('Operator',exact=True).is_visible())
            await dialog.get_by_label('Operator',exact=True).fill('TEST_UI_Operator')
            await dialog.get_by_label('Machine',exact=True).fill('TEST_UI_Machine')
            await dialog.get_by_label(re.compile(r'^Shift')).select_option('Day')
            await dialog.get_by_label('Change reason / process remarks (required)',exact=True).fill('TEST settings unavailable')
            if validate:
                for width in [320,390]:
                    await page.set_viewport_size({'width':width,'height':844})
                    await layout('production machine '+str(width))
            notice = page.locator('.toast')
            if not validate and await notice.is_visible():
                button = page.get_by_test_id('entry-step-next')
                await button.scroll_into_view_if_needed()
                hit = await button.evaluate('e=>{const r=e.getBoundingClientRect();return {button:e===document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)||e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),toast:!!document.querySelector(".toast")}}')
                check('Next hit target while success toast visible '+str(qty),hit['toast'] and hit['button'])
                await button.click(timeout=1000)
                check('immediate Next transition before toast expires '+str(qty),await notice.is_visible() and await dialog.get_by_label('Quantity (PCS)',exact=True).is_visible())
            else:
                await tap('entry-step-next')
            if await dialog.get_by_label('Quantity (PCS)',exact=True).count()==0:
                invalid = await dialog.locator(':invalid').evaluate_all('(es)=>es.map(e=>({tag:e.tagName,label:e.closest("label")?.textContent?.slice(0,100),value:e.value,reason:e.validationMessage}))')
                hit = await page.get_by_test_id('entry-step-next').evaluate('e=>{let r=e.getBoundingClientRect();return {rect:r.toJSON(),hit:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.outerHTML.slice(0,300),step:document.querySelector("[data-testid=entry-stepper] .current")?.textContent}}')
                print('Next transition diagnostic '+json.dumps({'invalid':invalid,'hit':hit}),flush=True)
                check('save toast does not cover next-entry controls '+str(qty),not ('class="toast"' in (hit.get('hit') or '')))
                await page.get_by_test_id('entry-step-next').click(timeout=5000)
                await dialog.get_by_label('Quantity (PCS)',exact=True).wait_for(timeout=3000)
                check('quantity transition succeeds on unforced retry '+str(qty),True)
            quantity = dialog.get_by_label('Quantity (PCS)',exact=True)
            check('no frontend production maximum '+str(qty), await quantity.get_attribute('max') is None)
            if validate:
                for value in ['0','-1','1.5']:
                    await quantity.fill(value)
                    check('invalid PCS '+value+' blocked by form', not await quantity.evaluate('e=>e.checkValidity()'))
            await quantity.fill(str(qty))
            for width in [320,390]:
                await page.set_viewport_size({'width':width,'height':844})
                await layout('production quantity '+str(qty)+' '+str(width))
            return await save()

        try:
            await page.goto(base+'/staff')
            await page.get_by_label('Department login ID',exact=True).fill('test_production')
            await page.get_by_label('Password',exact=True).fill(os.environ['PRODUCTION_TEST_PASSWORD'])
            await page.get_by_role('button',name='Sign in',exact=True).click(force=True)
            await page.get_by_role('button').filter(has=page.get_by_role('heading',name='Production',exact=True)).first.click(force=True)
            await page.get_by_test_id('add-production-button').wait_for()
            s = await production(7,validate=True)
            check('actual unlinked phone save not attributed to active plan',s['productionPlans'][0]['rows'][0]['produced']==0 and s['loose'][0]['pcs']==7 and not s['logs'][0].get('planId'))
            s = await production(30,linked=True)
            check('above-plan phone save preserves target and loose partial PCS',s['productionPlans'][0]['rows'][0]['target']==20 and s['productionPlans'][0]['rows'][0]['produced']==30 and s['productionPlans'][0]['status']=='Completed' and not s['productionPlans'][0].get('packingRevisions'))
            s = await production(10,linked=True)
            check('completed plan accepts further PCS and automatic revision persists',s['productionPlans'][0]['rows'][0]['produced']==40 and s['productionPlans'][0]['packingRevisions'][0]['singles']['Blue']==2 and (await api())['state']['productionPlans']==s['productionPlans'])
            check('staff no role-switch or actual packing button',await page.get_by_test_id('role-view-select').count()==0 and await page.get_by_test_id('add-packing-button').count()==0)
            await page.get_by_role('button',name='Sign out',exact=True).click(force=True)
            check('production own session logged out',(await (await page.request.get(base+'/api/staff-auth')).json())['account'] is None)
        except Exception as e:
            failures.append('production flow: '+str(e));print('FAIL '+failures[-1],flush=True)
            await page.screenshot(path=str(OUT/'production_phone_failure_iter22.jpg'),quality=40,full_page=False)

        try:
            admin_ctx = await browser.new_context(viewport={'width':390,'height':844},accept_downloads=True)
            name,value = os.environ['PRODUCTION_ADMIN_COOKIE'].split('=',1)
            await admin_ctx.add_cookies([{'name':name,'value':value,'url':base}])
            page = await admin_ctx.new_page()
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.set_default_timeout(8000)
            await page.goto(base+'/operations-test')
            await page.get_by_test_id('quick-entry-panel').wait_for()
            await tap('dept-tab-production')
            await page.get_by_role('button').filter(has=page.get_by_role('heading',name='Production Planning',exact=True)).first.click(force=True)
            await page.get_by_test_id('production-saved-status').select_option('All')
            await tap('production-view-'+plan_id)
            check('plan detail shows extra and nonnegative remaining', '20 extra' in await page.get_by_test_id('production-extra-Blue').inner_text() and await page.get_by_test_id('production-produce-Blue').is_enabled())
            async with page.expect_download() as pending:
                await tap('production-export-plan')
            download = await pending.value
            rows = list(csv.reader(io.StringIO(Path(await download.path()).read_text(encoding='utf-8-sig'))))
            blue = next(r for r in rows if r and r[0]=='Blue')
            check('real CSV original target actual remaining extra',[blue[i] for i in [3,4,6,7]]==['20','40','0','20'])
            await page.locator('.production-stage-nav').get_by_role('button',name=re.compile('Packing Planner')).click(force=True)
            await page.get_by_test_id('packing-extra-ready').wait_for()
            check('linked planner shows automatic extra20PCS','20 PCS' in await page.get_by_test_id('packing-extra-ready').inner_text())
            await selector_bounds('packing-plan-selector','linked plan selector')
            for width in [320,390]:
                await page.set_viewport_size({'width':width,'height':844})
                await layout('linked planner '+str(width))
            await page.get_by_role('button',name='Pack',exact=True).first.click(force=True)
            await tap('entry-step-next')
            await page.get_by_role('dialog').get_by_label(re.compile(r'^Destination Rack')).select_option('A-01')
            await tap('entry-step-next')
            check('linked packing quantity prefilled2BDL',await page.get_by_role('dialog').get_by_label('Quantity',exact=True).input_value()=='2')
            s = await save()
            check('real linked packing consumes exactly40PCS once',s['loose'][0]['pcs']==7 and s['stock'][0]['pcs']==40)
            shown_extra = await page.get_by_test_id('packing-extra-ready').locator('strong').inner_text()
            print('Post-packing Extra ready above plan displays '+shown_extra,flush=True)
            check('extra ready excludes already packed extra PCS',shown_extra.strip()=='0 PCS')
            await page.get_by_role('button',name='Stock-based Packing',exact=True).click(force=True)
            await page.get_by_label(re.compile(r'^Product / Item')).select_option('TEST_A')
            await selector_bounds('packing-stock-product-selector','stock product selector')
            check('stock-based planner retains unlinked partial7PCS', '7' in await page.locator('.planner-summary').inner_text() and await page.get_by_role('button',name='Pack',exact=True).first.is_disabled())
            await page.screenshot(path=str(OUT/'production_stock_packing_iter22.jpg'),quality=40,full_page=False)
        except Exception as e:
            failures.append('packing/detail flow: '+str(e));print('FAIL '+failures[-1],flush=True)
            await page.screenshot(path=str(OUT/'production_packing_failure_iter22.jpg'),quality=40,full_page=False)

        check('no runtime page errors',not errors)
        error_text = await page.evaluate('''() => {
            const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
            return errorElements.map(el => el.textContent).join(", ");
        }''')
        print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        (OUT/'production_review_browser_iter22.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'layouts':layouts,'scope':'Actual pages and real Worker/D1, no API/save mocks; fixture-only data.'},indent=2))
        await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
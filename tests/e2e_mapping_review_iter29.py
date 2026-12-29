# Real mapping UI: public read-only or generated-password disposable Worker/D1 saves.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    fixture = bool(os.environ.get('MAPPING_FIXTURE_URL'))
    base = os.environ.get('MAPPING_FIXTURE_URL') or os.environ['preview_endpoint']
    mode = 'fixture' if fixture else 'public'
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
            await page.get_by_test_id(tid).evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(250)
            await page.get_by_test_id(tid).click(force=True)
            await page.wait_for_timeout(200)
        async def choose(tid, value):
            await click(tid)
            await page.get_by_test_id(tid+'-options').wait_for()
            panel=await page.get_by_test_id(tid+'-options').bounding_box()
            trigger=await page.get_by_test_id(tid).bounding_box()
            check(tid+' opens upward',bool(panel and trigger and panel['y']+panel['height']<=trigger['y']+2))
            check(tid+' does not open keyboard automatically',not await page.get_by_test_id(tid+'-search').evaluate('(e)=>e===document.activeElement'))
            await page.get_by_test_id(tid+'-search').fill(value)
            await page.get_by_test_id(tid+'-option-'+value).click()
            await page.get_by_test_id(tid+'-options').wait_for(state='detached')
        async def open_mapping():
            await click('dept-tab-masters')
            await click('sub-tab-manufacturing')
            await click('manufacturing-tab-mappings')
            await page.get_by_test_id('manufacturing-mapping').wait_for()
        async def pick_sku(code):
            await page.get_by_test_id('sku-mould-search').fill(code)
            await click('sku-mould-pick-'+code)
        async def save(tid):
            async with page.expect_response(lambda r:'/api/state' in r.url and r.request.method=='POST') as response:
                await click(tid)
            check(tid+' real save '+str(len(checks)),(await response.value).status==200)
            await page.get_by_test_id('mapping-success').wait_for()
        try:
            if fixture:
                await page.context.add_cookies([{'name':'sp_admin','value':os.environ['MAPPING_ADMIN_COOKIE'].split('=',1)[1],'url':base}])
                await page.goto(base,wait_until='domcontentloaded')
            else:
                await page.goto(base.rstrip('/')+'/admin',wait_until='domcontentloaded')
                await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                await page.wait_for_function('Object.keys(document.querySelector("[data-testid=admin-login-submit]")).some(k=>k.startsWith("__reactFiber$"))')
                credentials=Path('/app/memory/test_credentials.md').read_text()
                await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
                await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
                async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                    await click('admin-login-submit')
                check('public existing-admin login',(await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            await page.wait_for_function('Object.keys(document.querySelector("[data-testid=dept-tab-masters]")).some(k=>k.startsWith("__reactFiber$"))')
            before=await api('/api/state')
            check('authenticated state loaded',before['status']==200)
            page.on('request',lambda r:writes.append(r.url) if r.method in ['POST','PUT','PATCH','DELETE'] and '/api/' in r.url else None)
            await open_mapping()
            check('mapping tab opens',await page.get_by_test_id('manufacturing-mapping').is_visible())
            await page.get_by_test_id('sku-mould-search').fill('513')
            check('partial code finds G513',await page.get_by_test_id('sku-mould-pick-G513').count()==1)
            product=next(p for p in before['data']['state']['products'] if p['code']=='G513')
            await page.get_by_test_id('sku-mould-search').fill(product['name'][1:8])
            check('partial name finds G513',await page.get_by_test_id('sku-mould-pick-G513').count()==1)
            await pick_sku('G513')
            check('item selection replaces long result list with mould editor',await page.get_by_test_id('sku-mould-results').count()==0 and await page.get_by_test_id('sku-mould-form').is_visible())
            await page.wait_for_function('''() => {const r=document.querySelector('[data-testid="sku-mould-select"]')?.getBoundingClientRect();return !!r && r.top>=0 && r.bottom<=innerHeight}''')
            check('selected mould picker immediately reachable on phone',True)
            if not before['data']['state']['manufacturing']['moulds']:
                check('missing moulds show in-form setup action',await page.get_by_test_id('sku-mould-select').is_disabled() and await page.get_by_test_id('sku-mould-open-master').is_visible())
            check('one mould selector not multiselect',await page.get_by_test_id('sku-mould-select').get_attribute('multiple') is None)
            if fixture:
                machine_maps_before=before['data']['state']['manufacturing'].get('mouldMachines',[])
                await choose('sku-mould-select','TEST_MO1')
                await save('sku-mould-save')
                await pick_sku('G504')
                await choose('sku-mould-select','TEST_MO1')
                await save('sku-mould-save')
                check('two item saves leave machine mappings unchanged',(await api('/api/state'))['data']['state']['manufacturing'].get('mouldMachines',[])==machine_maps_before)
                await choose('machine-mould-select','TEST_MO1')
                check('approval initially required',await page.get_by_test_id('mould-machines-save').is_disabled())
                await click('mould-machine-option-TEST_M1')
                await click('mould-machine-option-TEST_M2')
                check('two machines selected',await page.get_by_test_id('mould-machine-check-TEST_M1').is_checked() and await page.get_by_test_id('mould-machine-check-TEST_M2').is_checked())
                await choose('mould-preferred-machine','TEST_M2')
                await click('mould-approval-check')
                check('explicit approval enables save',await page.get_by_test_id('mould-machines-save').is_enabled())
                await save('mould-machines-save')
                check('save clears approval',not await page.get_by_test_id('mould-approval-check').is_checked())
                await choose('machine-mould-select','TEST_MO2')
                await choose('machine-mould-select','TEST_MO1')
                check('reopen keeps machine list and preferred',await page.get_by_test_id('mould-machine-check-TEST_M1').is_checked() and await page.get_by_test_id('mould-machine-check-TEST_M2').is_checked() and await page.get_by_test_id('mould-preferred-machine').get_attribute('data-value')=='TEST_M2')
                await page.reload(wait_until='domcontentloaded')
                await page.get_by_test_id('quick-entry-panel').wait_for()
                await open_mapping()
                await pick_sku('G513')
                check('reload retains single mould',await page.get_by_test_id('sku-mould-select').get_attribute('data-value')=='TEST_MO1')
                await pick_sku('G504')
                check('reload retains second item mould',await page.get_by_test_id('sku-mould-select').get_attribute('data-value')=='TEST_MO1')
                await pick_sku('G513')
                await choose('machine-mould-select','TEST_MO1')
                check('reload retains both machines and preferred',await page.get_by_test_id('mould-machine-check-TEST_M1').is_checked() and await page.get_by_test_id('mould-machine-check-TEST_M2').is_checked() and await page.get_by_test_id('mould-preferred-machine').get_attribute('data-value')=='TEST_M2')
                overview=await page.get_by_test_id('mapping-overview-TEST_MO1').inner_text()
                check('overview displays both shared SKUs and machines',all(s in overview for s in ['G513','G504','TEST_M1','TEST_M2']))
                await choose('sku-mould-select','TEST_MO2')
                saved_before=await api('/api/state')
                page.once('dialog',lambda dialog:dialog.dismiss())
                await click('sku-mould-save')
                check('cancel replacement leaves revision state unchanged',saved_before==await api('/api/state'))
                page.once('dialog',lambda dialog:dialog.accept())
                await save('sku-mould-save')
                check('confirm replacement persists exactly one assignment',len([x for x in (await api('/api/state'))['data']['state']['manufacturing']['itemMoulds'] if x['sku']=='G513'])==1)
                await click('mould-machine-option-TEST_M3')
                check('machine changes clear technical approval',await page.get_by_test_id('mould-machines-save').is_disabled())
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(250)
                boxes=await page.get_by_test_id('manufacturing-mapping').locator('button,input[type=search],select,label:has(input[type=checkbox])').evaluate_all('(els)=>els.map(e=>({id:e.dataset.testid||e.className,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,x:e.getBoundingClientRect().x}))')
                metrics[str(width)]=boxes
                check(str(width)+' no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                check(str(width)+' controls and checkbox label targets minimum44',all(b['h']>=44 and b['w']>=44 for b in boxes))
                check(str(width)+' mapping controls stay within viewport',all(b['x']>=0 and b['x']+b['w']<=width+1 for b in boxes))
                await page.get_by_test_id('sku-mould-section').scroll_into_view_if_needed()
                await page.screenshot(path=str(OUT/f'mapping_{mode}_{width}_iter29.jpg'),quality=40,full_page=False)
            after=await api('/api/state')
            if fixture:
                for key in ['products','stock','orders','loose','logs','dispatch','productionPlans','dispatchPlans']:
                    check(key+' unchanged by mapping UI saves',before['data']['state'].get(key)==after['data']['state'].get(key))
                async def send(action):
                    current=await api('/api/state')
                    result=await api('/api/state',{**action,'revision':current['data']['revision']})
                    assert result['status']==200, result
                    return result['data']
                created=await send({'type':'productionPlan','code':'G504','date':'2026-12-29','singles':{'Blue':1},'mappingId':json.dumps(['G504','TEST_M1','TEST_MO1'],separators=(',',':'))})
                plan=created['state']['productionPlans'][0]
                await send({'type':'releaseProductionPlan','planId':plan['id']})
                await send({'type':'manufacturingMaster','kind':'itemMoulds','record':{'sku':'G504','mouldId':'TEST_MO2','replace':True}})
                await page.reload(wait_until='domcontentloaded')
                await page.get_by_test_id('quick-entry-panel').wait_for()
                await page.get_by_role('button',name='Menu',exact=True).click(force=True)
                await page.wait_for_timeout(300)
                await click('nav-group-production')
                await click('nav-production-plan')
                await click('production-view-'+plan['id'])
                detail=page.get_by_test_id('production-planning-page').get_by_text('Machine / mould:',exact=False)
                metrics['historical_plan_label']=await detail.inner_text()
                check('historical plan detail displays retained machine mould','TEST_M1' in metrics['historical_plan_label'] and 'TEST_MO1' in metrics['historical_plan_label'])
                await detail.scroll_into_view_if_needed()
                await page.screenshot(path=str(OUT/'mapping_history_label_iter29.jpg'),quality=40,full_page=False)
                await click('production-produce-Blue')
                await page.get_by_role('button',name='Next',exact=True).click(force=True)
                dialog_text=await page.get_by_role('dialog').inner_text()
                metrics['historical_production_machine_step']=dialog_text
                check('historical production machine step displays snapshot','TEST_M1' in dialog_text and 'TEST_MO1' in dialog_text)
                await page.screenshot(path=str(OUT/'mapping_history_production_iter29.jpg'),quality=40,full_page=False)
            else:
                check('public exact state revision unchanged',before==after)
                check('zero public business writes',len(writes)==0)
            check('no browser runtime errors',not errors)
            error_text=await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e))
            await page.screenshot(path=str(OUT/f'mapping_{mode}_failure_iter29.jpg'),quality=40,full_page=False)
        finally:
            if not fixture and any(c['name']=='sp_admin' for c in await page.context.cookies()):
                check('logout own session',(await api('/api/admin-auth',{'action':'logout'}))['status']==200)
            (OUT/f'mapping_{mode}_iter29.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':len(writes),'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
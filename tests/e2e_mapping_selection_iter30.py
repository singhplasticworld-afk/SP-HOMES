# Mapping-selection regression: public unsaved UI only; credentials read at runtime.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    fixture = bool(os.environ.get('MAPPING_FIXTURE_URL'))
    mode = 'fixture' if fixture else 'public'
    checks, failures, metrics, writes, errors = {}, [], {}, [], []
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def state():
            return await page.evaluate('''async()=>{const r=await fetch('/api/state');return {status:r.status,data:await r.json()}}''')
        async def click(tid):
            await page.get_by_test_id(tid).scroll_into_view_if_needed()
            await page.get_by_test_id(tid).click(force=True)
            await page.wait_for_timeout(250)
        async def mapping():
            await click('dept-tab-masters')
            await click('sub-tab-manufacturing')
            await click('manufacturing-tab-mappings')
            await page.get_by_test_id('sku-mould-search').wait_for()
        try:
            if fixture:
                base=os.environ['MAPPING_FIXTURE_URL']
                await page.context.add_cookies([{'name':'sp_admin','value':os.environ['MAPPING_ADMIN_COOKIE'].split('=',1)[1],'url':base}])
                await page.goto(base,wait_until='domcontentloaded')
            else:
                await page.goto(os.environ['preview_endpoint'].rstrip('/')+'/admin',wait_until='domcontentloaded')
                await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
                await page.wait_for_function('Object.keys(document.querySelector("[data-testid=admin-login-submit]")).some(k=>k.startsWith("__reactFiber$"))')
                creds=Path('/app/memory/test_credentials.md').read_text()
                await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',creds,re.M).group(1))
                await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',creds,re.M).group(1))
                async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                    await click('admin-login-submit')
                check('existing admin login',(await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            await page.wait_for_function('Object.keys(document.querySelector("[data-testid=dept-tab-masters]")).some(k=>k.startsWith("__reactFiber$"))')
            before=await state()
            check('real authenticated state',before['status']==200 and isinstance(before['data']['state']['products'],list))
            page.on('request',lambda r:writes.append(r.url) if r.method in ['POST','PUT','PATCH','DELETE'] and '/api/' in r.url and '/api/admin-auth' not in r.url else None)
            await mapping()
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                if not before['data']['state']['manufacturing']['moulds']:
                    check(f'{width} section2 empty master disabled',await page.get_by_test_id('machine-mould-select').is_disabled())
                    check(f'{width} section2 disabled picker has no panel',await page.get_by_test_id('machine-mould-select-options').count()==0 and await page.get_by_test_id('searchable-select-dialog').count()==0)
                for code in ['C310','G513']:
                    search=page.get_by_test_id('sku-mould-search')
                    await search.fill(code)
                    await click('sku-mould-pick-'+code)
                    # Do not scroll or click anything after selection: test the app's own positioning.
                    await page.wait_for_timeout(800)
                    boxes=await page.evaluate('''()=>{const ids=['sku-mould-form','sku-mould-select','sku-mould-selected-product','sku-mould-change-item'];return Object.fromEntries(ids.map(id=>{const r=document.querySelector(`[data-testid="${id}"]`).getBoundingClientRect();return [id,{x:r.x,y:r.y,width:r.width,height:r.height,bottom:r.bottom}]}))}''')
                    metrics[f'{width}-{code}']=boxes
                    check(f'{width} {code} selected summary',code in await page.get_by_test_id('sku-mould-selected-product').inner_text())
                    check(f'{width} {code} result list removed',await page.get_by_test_id('sku-mould-results').count()==0)
                    for tid in ['sku-mould-select','sku-mould-selected-product','sku-mould-change-item']:
                        b=boxes[tid]
                        check(f'{width} {code} {tid} automatically in viewport',b['y']>=0 and b['bottom']<=height and b['x']>=0 and b['x']+b['width']<=width+1)
                    check(f'{width} {code} search blurred',not await search.evaluate('(e)=>document.activeElement===e'))
                    check(f'{width} {code} no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
                    check(f'{width} {code} editor gold border',await page.get_by_test_id('sku-mould-form').evaluate('(e)=>getComputedStyle(e).borderTopColor==="rgb(172, 128, 0)" && getComputedStyle(e).borderTopWidth==="2px"'))
                    if before['data']['state']['manufacturing']['moulds']:
                        await click('sku-mould-select')
                        positions=await page.evaluate('''()=>{const option=document.querySelector('[data-testid="sku-mould-select-options"]').getBoundingClientRect(),trigger=document.querySelector('[data-testid="sku-mould-select"]').getBoundingClientRect();return {optionBottom:option.bottom,triggerTop:trigger.top,optionTop:option.top,optionHeight:option.height}}''')
                        check(f'{width} {code} mould choices open upward without focus',positions['optionBottom']<=positions['triggerTop']+2 and positions['optionHeight']>44 and not await page.get_by_test_id('sku-mould-select-search').evaluate('(e)=>e===document.activeElement'))
                        await click('sku-mould-select')
                    if not before['data']['state']['manufacturing']['moulds']:
                        check(f'{width} {code} empty master disabled',await page.get_by_test_id('sku-mould-select').is_disabled() and await page.get_by_test_id('sku-mould-save').is_disabled())
                        check(f'{width} {code} setup action visible',await page.get_by_test_id('sku-mould-open-master').is_visible())
                    if code=='C310':
                        await page.screenshot(path=str(OUT/f'mapping_selection_{mode}_{width}_iter30.jpg'),quality=40,full_page=False)
                    await click('sku-mould-change-item')
                    check(f'{width} {code} Change item restores choices',await page.get_by_test_id('sku-mould-results').is_visible() and await page.get_by_test_id('sku-mould-pick-'+code).count()==1 and await page.get_by_test_id('sku-mould-form').count()==0)
                    check(f'{width} {code} Change item focuses search',await search.evaluate('(e)=>document.activeElement===e'))
                await page.get_by_test_id('sku-mould-search').fill('TEST_NO_SUCH_SKU_ITER30')
                check(f'{width} empty search feedback',await page.get_by_test_id('sku-mould-no-results').is_visible())
                await page.get_by_test_id('sku-mould-search').fill('C310')
                await click('sku-mould-pick-C310')
                await page.wait_for_timeout(600)
                await page.get_by_test_id('sku-mould-search').fill('G513')
                check(f'{width} editing search clears previous selection',await page.get_by_test_id('sku-mould-form').count()==0 and await page.get_by_test_id('sku-mould-pick-G513').count()==1)
                await click('sku-mould-pick-G513')
                await page.wait_for_timeout(600)
                if not before['data']['state']['manufacturing']['moulds']:
                    await click('sku-mould-open-master')
                    check(f'{width} setup opens Mould Master draft',await page.get_by_role('button',name='Save Master',exact=True).is_visible() and await page.get_by_role('heading',name='Mould Master',exact=True).is_visible())
                    await page.get_by_role('button',name='Cancel',exact=True).click(force=True)
                    await click('manufacturing-tab-mappings')
                else:
                    await click('sku-mould-change-item')
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=45000)
            check(mode+' state and revision unchanged after reload',before==await state())
            check('zero '+mode+' business writes',not writes)
            check('no runtime page errors',not errors)
            error_text=await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e))
            await page.screenshot(path=str(OUT/f'mapping_selection_{mode}_failure_iter30.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                result=await page.evaluate('''async()=>{const r=await fetch('/api/admin-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});return r.status}''')
                check('logout own session',result==200)
            (OUT/f'mapping_selection_{mode}_iter30.json').write_text(json.dumps({'checks':checks,'failures':failures,'page_errors':errors,'business_writes':writes,'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
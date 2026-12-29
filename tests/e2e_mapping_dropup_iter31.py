# Mapping drop-up independent public regression: unsaved UI only, no business writes.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    checks, failures, metrics, writes, errors = {}, [], {}, [], []
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390,'height':844}, is_mobile=True, has_touch=True)
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def click(tid):
            await page.get_by_test_id(tid).evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            await page.get_by_test_id(tid).click(force=True)
            await page.wait_for_timeout(650)
        async def state():
            return await page.evaluate('''async()=>{const r=await fetch('/api/state');return {status:r.status,data:await r.json()}}''')
        async def mapping():
            for tid in ['dept-tab-masters','sub-tab-manufacturing','manufacturing-tab-mappings']:
                await click(tid)
            await page.get_by_test_id('manufacturing-mapping').wait_for()
        async def inspect(tid, prefix, height):
            await click(tid)
            panel = page.get_by_test_id(tid+'-options')
            await panel.wait_for()
            b = await panel.bounding_box()
            t = await page.get_by_test_id(tid).bounding_box()
            metrics[prefix] = {'panel':b,'trigger':t}
            check(prefix+' opens above trigger',b['y']+b['height'] <= t['y']+2)
            check(prefix+' panel fully visible',b['y'] >= 0 and b['y']+b['height'] <= height)
            check(prefix+' search below choices',await panel.locator('input').evaluate('(e)=>e.getBoundingClientRect().top >= e.previousElementSibling.getBoundingClientRect().bottom-1'))
            check(prefix+' no automatic input focus',not await page.evaluate('document.activeElement?.matches("input,textarea")'))
            check(prefix+' global dialog absent',await page.get_by_test_id('searchable-select-dialog').count()==0)
            check(prefix+' no horizontal overflow',await page.evaluate('document.documentElement.scrollWidth<=innerWidth'))
            options = panel.get_by_role('option')
            check(prefix+' option targets minimum44',await options.evaluate_all('(els)=>els.every(e=>{const b=e.getBoundingClientRect();return b.width>=44&&b.height>=44})'))
            return panel
        try:
            await page.goto(os.environ['preview_endpoint'].rstrip('/')+'/admin',wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_function('Object.keys(document.querySelector("[data-testid=admin-login-submit]")).some(k=>k.startsWith("__reactFiber$"))')
            credentials = Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',credentials,re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',credentials,re.M).group(1))
            async with page.expect_response(lambda r:'/api/admin-auth' in r.url and r.request.method=='POST') as response:
                await click('admin-login-submit')
            check('public admin login',(await response.value).status==200)
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before = await state()
            check('real state loaded',before['status']==200 and isinstance(before['data']['state']['products'],list))
            page.on('request',lambda r:writes.append(r.url) if '/api/' in r.url and '/api/admin-auth' not in r.url and r.method in ['POST','PUT','PATCH','DELETE'] else None)
            await mapping()
            moulds = before['data']['state']['manufacturing']['moulds']
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(400)
                if not moulds:
                    check(f'{width} section2 empty master disabled',await page.get_by_test_id('machine-mould-select').is_disabled())
                    continue
                tid = 'machine-mould-select'
                panel = await inspect(tid,f'{width} section2',height)
                await page.screenshot(path=str(OUT/f'mapping_dropup_public_{width}_iter31.jpg'),quality=40,full_page=False)
                first = panel.get_by_role('option').first
                option_id = await first.get_attribute('data-testid')
                value = option_id.removeprefix(tid+'-option-')
                text = await first.inner_text()
                fragment = text.split(' · ')[-1].replace('Selected','').strip()[1:5] or value[1:]
                await page.get_by_test_id(tid+'-search').fill(fragment.swapcase())
                check(f'{width} section2 substring case insensitive search',await page.get_by_test_id(option_id).count()==1)
                await page.get_by_test_id(tid+'-search').fill('TEST_NO_MATCH_ITER31')
                check(f'{width} section2 no match feedback',await page.get_by_test_id(tid+'-no-results').is_visible())
                await page.get_by_test_id(tid+'-search').fill(value)
                await click(option_id)
                check(f'{width} section2 selection closes and updates trigger',await page.get_by_test_id(tid+'-options').count()==0 and await page.get_by_test_id(tid).get_attribute('data-value')==value)
                check(f'{width} section2 reveals machines',await page.get_by_test_id('mould-machine-options').is_visible())
                await inspect(tid,f'{width} section2 reopen',height)
                check(f'{width} section2 selected retained',await page.get_by_test_id(option_id).get_attribute('aria-selected')=='true')
                await page.keyboard.press('Escape')
                check(f'{width} Escape dismisses',await page.get_by_test_id(tid+'-options').count()==0)
                await click(tid)
                await click('mapping-instructions')
                check(f'{width} outside tap dismisses',await page.get_by_test_id(tid+'-options').count()==0)
                machines = page.locator('[data-testid^="mould-machine-check-"]')
                if await machines.count():
                    machine = machines.first
                    if not await machine.is_checked():
                        await click(await machine.get_attribute('data-testid'))
                    preferred = 'mould-preferred-machine'
                    await inspect(preferred,f'{width} preferred',height)
                    machine_id = (await machine.get_attribute('data-testid')).removeprefix('mould-machine-check-')
                    await page.get_by_test_id(preferred+'-search').fill(machine_id[1:] or machine_id)
                    check(f'{width} preferred substring search',await page.get_by_test_id(preferred+'-option-'+machine_id).count()==1)
                    await click(preferred+'-option-'+machine_id)
                    check(f'{width} preferred trigger updates',await page.get_by_test_id(preferred).get_attribute('data-value')==machine_id)
                    await inspect(preferred,f'{width} preferred reopen',height)
                    check(f'{width} preferred retained',await page.get_by_test_id(preferred+'-option-'+machine_id).get_attribute('aria-selected')=='true')
                    await click(preferred+'-option-clear')
                    check(f'{width} preferred clear',await page.get_by_test_id(preferred).get_attribute('data-value')=='')
                else:
                    check(f'{width} no machine master hint',await page.get_by_test_id('mould-machine-needs-master').is_visible())
                await page.get_by_test_id('sku-mould-search').fill(before['data']['state']['products'][0]['code'])
                await click('sku-mould-pick-'+before['data']['state']['products'][0]['code'])
                item = 'sku-mould-select'
                panel = await inspect(item,f'{width} item',height)
                await page.get_by_test_id(item+'-search').fill(value[1:] or value)
                check(f'{width} item substring search',await page.get_by_test_id(item+'-option-'+value).count()==1)
                await click(item+'-option-'+value)
                check(f'{width} item trigger updates',await page.get_by_test_id(item).get_attribute('data-value')==value and await page.get_by_test_id(item+'-options').count()==0)
                await inspect(item,f'{width} item reopen',height)
                check(f'{width} item selected retained',await page.get_by_test_id(item+'-option-'+value).get_attribute('aria-selected')=='true')
                await page.keyboard.press('Escape')
                await click('sku-mould-change-item')
            await page.reload(wait_until='domcontentloaded')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=45000)
            check('public exact state and revision unchanged after reload',before==await state())
            check('zero public business writes',not writes)
            check('no runtime errors',not errors)
            error_text = await page.evaluate('''() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));return errorElements.map(el => el.textContent).join(", ");}''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL',str(e),flush=True)
            await page.screenshot(path=str(OUT/'mapping_dropup_public_failure_iter31.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                result = await page.evaluate('''async()=>{const r=await fetch('/api/admin-auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});return r.status}''')
                check('logout own session',result==200)
            (OUT/'mapping_dropup_public_iter31.json').write_text(json.dumps({'checks':checks,'failures':failures,'business_writes':writes,'page_errors':errors,'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
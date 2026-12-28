# Public actual-page search selection regression; unsaved forms only, no business mutations.
import asyncio
import json
import os
import re
from pathlib import Path
from playwright.async_api import async_playwright

OUT = Path('/app/test_reports')

async def main():
    checks, failures, errors, writes, metrics = {}, [], [], [], []
    base = os.environ['preview_endpoint'].rstrip('/')
    def check(name, ok):
        checks[name] = bool(ok)
        print(('PASS ' if ok else 'FAIL ') + name, flush=True)
        if not ok:
            failures.append(name)
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        page = await browser.new_page(viewport={'width':390, 'height':844})
        page.set_default_timeout(15000)
        page.on('pageerror', lambda e: errors.append(str(e)))
        async def click(tid):
            el = page.get_by_test_id(tid)
            await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            await el.click(force=True)
        async def open_select(el):
            await el.evaluate('(e)=>e.scrollIntoView({block:"center",behavior:"instant"})')
            await page.wait_for_timeout(200)
            await el.click(force=True)
            await page.get_by_test_id('searchable-select-dialog').wait_for()
            await page.wait_for_timeout(200)
            check('immediate input focus '+str(len(checks)), await page.get_by_test_id('searchable-select-input').evaluate('(e)=>document.activeElement===e'))
        async def search(text):
            await page.get_by_test_id('searchable-select-input').fill(text)
        async def choose(text):
            await page.get_by_test_id('searchable-select-results').get_by_role('option',name=text,exact=True).click(force=True)
        async def nav(group, sub):
            await click('dept-tab-'+group)
            await click('sub-tab-'+sub)
        async def state():
            r = await page.request.get(base+'/api/state')
            assert r.status == 200
            return await r.json()
        async def close_form():
            await page.locator('.modalTitle').get_by_role('button',name='Close',exact=True).click(force=True)
        try:
            await page.goto(base+'/admin',wait_until='domcontentloaded')
            await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
            await page.wait_for_timeout(3500)
            creds=Path('/app/memory/test_credentials.md').read_text()
            await page.get_by_test_id('admin-login-username').fill(re.search(r'^- Username: (.+)$',creds,re.M).group(1))
            await page.get_by_test_id('admin-login-password').fill(re.search(r'^- Password: (.+)$',creds,re.M).group(1))
            await click('admin-login-submit')
            await page.get_by_test_id('quick-entry-panel').wait_for(timeout=60000)
            before = await state()
            page.on('request',lambda r:writes.append(r.url) if r.method not in ['GET','HEAD'] and '/api/' in r.url and 'admin-auth' not in r.url else None)
            role=page.get_by_test_id('role-view-select')
            await open_select(role)
            await search('gOd')
            check('case insensitive middle role match',await page.get_by_test_id('searchable-select-count').inner_text()=='1 match')
            await page.get_by_test_id('searchable-select-input').press('Enter')
            check('Enter updates controlled role',await role.input_value()=='Godown')
            await role.select_option('Admin')
            check('native programmatic select_option preserved',await role.input_value()=='Admin' and await page.get_by_test_id('admin-product-controls').is_visible())
            await open_select(role)
            await search('not-a-real-role')
            check('no matches state',await page.get_by_test_id('searchable-select-count').inner_text()=='No matching options')
            await page.keyboard.press('Escape')
            check('Escape retains current role',await role.input_value()=='Admin' and await page.get_by_test_id('searchable-select-dialog').count()==0)
            await nav('godown','stock')
            await click('add-opening-button')
            modal=page.locator('.modal')
            product=modal.locator('label').filter(has_text=re.compile(r'^Product')).locator('select').first
            await open_select(product)
            check('required cannot clear',await page.get_by_test_id('searchable-select-clear').count()==0)
            await search('uCk')
            labels=await page.get_by_test_id('searchable-select-results').get_by_role('option').all_text_contents()
            check('middle name substring case insensitive',bool(labels) and all('uck' in t.lower() for t in labels))
            first=await page.get_by_test_id('searchable-select-option-0').inner_text()
            code=first.split(' — ')[0]
            await click('searchable-select-option-0')
            check('product changes controlled select and colours',await product.input_value()==code and await modal.locator('label').filter(has_text=re.compile(r'^Colour')).locator('select option').count()>1)
            await modal.get_by_label('Entered by / Staff',exact=True).fill('TEST_UNSAVED_SEARCH')
            await open_select(product)
            await search(code[1:].lower())
            check('middle product code search',code in await page.get_by_test_id('searchable-select-results').inner_text())
            await click('searchable-select-close')
            check('close preserves unsaved form values',await modal.get_by_label('Entered by / Staff',exact=True).input_value()=='TEST_UNSAVED_SEARCH' and await product.input_value()==code)
            await open_select(product)
            for width,height in [(320,667),(390,844),(1920,1080),(390,420)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(150)
                m=await page.get_by_test_id('searchable-select-dialog').evaluate('''e=>{const r=e.getBoundingClientRect();return {width:innerWidth,height:innerHeight,left:r.left,right:r.right,top:r.top,bottom:r.bottom,overflow:document.documentElement.scrollWidth>innerWidth,small:[...e.querySelectorAll('button,input')].filter(x=>x.getBoundingClientRect().height<44).length}}''')
                metrics.append(m)
                check(f'{width}x{height} sheet visible no overflow and 44px targets',m['left']>=0 and m['right']<=width+1 and m['top']>=0 and m['bottom']<=height+1 and not m['overflow'] and m['small']==0)
                if width==320:
                    await page.screenshot(path=str(OUT/'select_sheet_320_iter19.jpg'),quality=40,full_page=False)
            await page.set_viewport_size({'width':390,'height':844})
            await page.get_by_test_id('searchable-select-close').focus()
            await page.keyboard.press('Shift+Tab')
            check('Shift Tab trapped in sheet',await page.get_by_test_id('searchable-select-dialog').evaluate('(e)=>e.contains(document.activeElement)'))
            await page.keyboard.press('Tab')
            check('Tab wraps to close',await page.get_by_test_id('searchable-select-close').evaluate('(e)=>e===document.activeElement'))
            await page.get_by_test_id('searchable-select-backdrop').click(position={'x':3,'y':3},force=True)
            check('backdrop preserves original product and unsaved form',await product.input_value()==code and await modal.get_by_label('Entered by / Staff',exact=True).input_value()=='TEST_UNSAVED_SEARCH')
            await close_form()
            await nav('godown','stock-taking')
            sku=page.get_by_test_id('stock-report-sku')
            if await sku.is_enabled():
                await open_select(sku)
                await search('310')
                check('stock taking code search',await page.get_by_test_id('searchable-select-results').get_by_role('option').count()>0)
                await click('searchable-select-option-0')
                check('stock SKU preview updates without capture',await page.get_by_test_id('stock-report-preview-help').is_visible())
                await open_select(sku)
                check('optional SKU has clear',await page.get_by_test_id('searchable-select-clear').count()==1)
                await click('searchable-select-clear')
                check('optional clear updates controlled value',await sku.input_value()=='')
            await nav('sales','orders')
            await click('add-order-button')
            modal=page.locator('.modal')
            distributor=modal.locator('label').filter(has_text=re.compile(r'^Active Distributor')).locator('select')
            await open_select(distributor)
            await search('manual')
            await choose('Other party (manual entry)')
            check('distributor dependent manual input appears',await modal.get_by_label('Party / Distributor',exact=True).is_visible())
            osku=page.get_by_test_id('admin-order-sku')
            if await osku.count()==0:
                osku=modal.locator('select[data-testid$="-sku"]').first
            await open_select(osku)
            await search('310')
            await click('searchable-select-option-0')
            check('sales order SKU selection updates editor',bool(await osku.input_value()))
            await close_form()
            await nav('godown','dispatch')
            dorder=page.get_by_test_id('dispatch-order-select')
            await open_select(dorder)
            await search('')
            choices=await page.get_by_test_id('searchable-select-results').get_by_role('option').all_text_contents()
            check('dispatch order searchable options',len(choices)>1)
            await click('searchable-select-close')
            options=await dorder.locator('option').evaluate_all('(es)=>es.filter(e=>e.value).map(e=>({value:e.value,label:e.label}))')
            if options:
                await dorder.select_option(options[0]['value'])
                await click('dispatch-start-plan')
                if await page.get_by_test_id('dispatch-edit-plan').count():
                    await click('dispatch-edit-plan')
                await page.get_by_test_id('dispatch-add-product-search').fill('P022')
                if await page.get_by_test_id('dispatch-product-result-0').count():
                    suggestion=await page.get_by_test_id('dispatch-product-result-0').bounding_box()
                    entry=await page.get_by_test_id('dispatch-add-product-search').bounding_box()
                    check('dispatch SKU suggestion visible above phone keyboard field',bool(suggestion and entry and suggestion['y']>=0 and suggestion['y']+suggestion['height']<=entry['y'] and suggestion['y']+suggestion['height']<=844))
                    await click('dispatch-product-result-0')
                    product_titles=await page.locator('[data-testid^="dispatch-product-title-"]').all_inner_texts()
                    check('dispatch product search adds P022 without saving', any('P022' in title for title in product_titles) and await page.get_by_test_id('dispatch-product-added').count()==1)
                else:
                    product_titles=await page.locator('[data-testid^="dispatch-product-title-"]').all_inner_texts()
                    check('dispatch product already included can be changed above',any('P022' in title for title in product_titles))
                page.once('dialog',lambda d:d.accept())
                await click('dispatch-editor-close')
            await click('dept-tab-production')
            await page.locator('.production-flow-card').filter(has=page.get_by_role('heading',name='Production Planning',exact=True)).click(force=True)
            await click('production-new-plan')
            psku=page.get_by_test_id('production-plan-sku')
            await open_select(psku)
            await search('310')
            await click('searchable-select-option-0')
            check('production SKU updates dependent fields',await page.get_by_test_id('production-pack-size').is_visible())
            await page.get_by_test_id('production-plan-notes').fill('TEST_UNSAVED_PLAN_SEARCH')
            await open_select(psku)
            await page.keyboard.press('Escape')
            check('production search cancellation preserves draft',await page.get_by_test_id('production-plan-notes').input_value()=='TEST_UNSAVED_PLAN_SEARCH')
            page.once('dialog',lambda d:d.dismiss())
            await click('dept-tab-godown')
            check('production navigation guard preserves draft',await page.get_by_test_id('production-plan-draft').is_visible() and await page.get_by_test_id('production-plan-notes').input_value()=='TEST_UNSAVED_PLAN_SEARCH')
            page.once('dialog',lambda d:d.accept())
            await click('production-draft-cancel')
            # Synthetic DOM choices exercise global layer boundaries only, not backend or app data.
            await page.evaluate('''()=>{const s=document.createElement('select');s.dataset.testid='review-synthetic-select';s.setAttribute('aria-label','TEST synthetic choices');s.innerHTML='<option value="">Empty</option>'+Array.from({length:150},(_,i)=>`<option value="TEST_${i}">TEST Choice ${i}</option>`).join('')+'<option disabled value="TEST_DISABLED">TEST Disabled</option><optgroup disabled label="Disabled"><option value="TEST_GROUP_DISABLED">TEST Group Disabled</option></optgroup>';document.body.prepend(s)}''')
            synthetic=page.get_by_test_id('review-synthetic-select')
            await open_select(synthetic)
            check('large list first 120 prompt', 'showing first 120' in await page.get_by_test_id('searchable-select-count').inner_text() and await page.get_by_test_id('searchable-select-results').get_by_role('option').count()==121)
            await search('disabled')
            check('disabled option and optgroup excluded',await page.get_by_test_id('searchable-select-count').inner_text()=='No matching options')
            await search('choice 14')
            await page.keyboard.press('ArrowDown')
            await page.keyboard.press('ArrowUp')
            await page.keyboard.press('ArrowDown')
            expected=await page.get_by_test_id('searchable-select-option-1').inner_text()
            await page.keyboard.press('Enter')
            check('ArrowDown Up Enter selects highlighted',await synthetic.input_value()=='TEST_'+expected.split()[-1])
            await open_select(synthetic)
            await page.keyboard.press('ArrowDown')
            for _ in range(15):
                await page.keyboard.press('ArrowDown')
            offscreen=await page.locator('[class*="highlight"][data-testid^="searchable-select-option-"]').evaluate('(e)=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return r.top<p.top||r.bottom>p.bottom}')
            check('keyboard highlighted option remains visible',not offscreen)
            active_id=await page.get_by_test_id('searchable-select-input').get_attribute('aria-activedescendant')
            controls=await page.get_by_test_id('searchable-select-input').get_attribute('aria-controls')
            check('keyboard choice linked to accessible listbox',bool(active_id) and controls=='searchable-select-results-list' and await page.locator('#'+active_id).get_attribute('aria-selected')=='true')
            for _ in range(15):
                await page.keyboard.press('ArrowUp')
            top_offscreen=await page.locator('[class*="highlight"][data-testid^="searchable-select-option-"]').evaluate('(e)=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return r.top<p.top||r.bottom>p.bottom}')
            check('ArrowUp keeps highlighted option visible',not top_offscreen)
            await page.keyboard.press('Escape')
            await synthetic.evaluate('(e)=>e.remove()')
            after=await state()
            check('exact public business state and revision unchanged',before==after and not writes)
            check('no uncaught browser runtime errors',not errors)
            error_text=await page.evaluate('''() => {
                const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
                return errorElements.map(el => el.textContent).join(", ");
            }''')
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page')
        except Exception as e:
            failures.append(str(e))
            print('FAIL '+str(e),flush=True)
            await page.screenshot(path=str(OUT/'select_failure_iter19.jpg'),quality=40,full_page=False)
        finally:
            if any(c['name']=='sp_admin' for c in await page.context.cookies()):
                r=await page.request.post(base+'/api/admin-auth',headers={'Origin':base},data={'action':'logout'})
                check('own session logged out',r.status==200)
            (OUT/'select_public_iter19.json').write_text(json.dumps({'checks':checks,'failures':failures,'errors':errors,'business_writes':writes,'metrics':metrics},indent=2))
            await browser.close()
    if failures:
        raise SystemExit(1)

if __name__=='__main__':
    asyncio.run(main())
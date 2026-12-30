"""Actual Expo UI with disposable Worker/D1; explicitly labeled recovery response simulations."""
import asyncio
import json
import os
import base64
import struct
import zlib
from email.parser import BytesParser
from email.policy import default
from pathlib import Path
from urllib.parse import urlsplit
from playwright.async_api import async_playwright

ROOT=Path('/app')
async def main():
    results={'checks':[],'errors':[],'page_errors':[],'public_api_requests':[], 'simulated_responses':[],'real_business_writes':[]}
    def check(name,condition):
        results['checks'].append({'name':name,'pass':bool(condition)})
        print(('PASS ' if condition else 'FAIL ')+name,flush=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        page=await browser.new_page(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
        page.on('pageerror',lambda err:results['page_errors'].append(str(err)))
        state={'session':None,'snapshot':None,'fail_state':False,'delay_state':False,'upload_mock':False,'partial_mock':False,'cas_fail':False,'uploads':0,'saves':[],'photo':None}
        requested=asyncio.Event();release=asyncio.Event()
        async def guard(route):
            req=route.request;parsed=urlsplit(req.url)
            if parsed.path=='/api/mobile/state' and req.method=='GET' and state['fail_state']:
                await route.abort('internetdisconnected');return
            if parsed.path=='/api/mobile/product-photos' and req.method=='POST' and state['upload_mock']:
                state['uploads']+=1
                multipart=BytesParser(policy=default).parsebytes(('Content-Type: '+req.headers['content-type']+'\r\n\r\n').encode()+req.post_data_buffer)
                image=next(part for part in multipart.iter_parts() if part.get_filename())
                data=image.get_payload(decode=True)
                dimensions=await page.evaluate("""async b64=>{const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));const image=await createImageBitmap(new Blob([bytes],{type:'image/jpeg'}));return {width:image.width,height:image.height}}""",base64.b64encode(data).decode())
                state['photo']={'mime':image.get_content_type(),'size':len(data),**dimensions}
                results['simulated_responses'].append('MOCKED product photo upload200; no storage write')
                await route.fulfill(status=200,json={'id':'TEST_SIMULATED_PHOTO_ID'},headers={'Access-Control-Allow-Origin':'*'});return
            if parsed.path=='/api/mobile/plc-records' and req.method=='POST' and state['partial_mock']:
                results['simulated_responses'].append('MOCKED partial207; saved page1 only; no storage write')
                await route.fulfill(status=207,json={'record':{'pageNumbers':[1]},'warning':'Only 1 of 2 PLC pages were saved.'},headers={'Access-Control-Allow-Origin':'*'});return
            if parsed.path=='/api/mobile/state' and req.method=='POST':
                state['saves'].append(req.post_data_json)
                if state['cas_fail']:
                    results['simulated_responses'].append('MOCKED state conflict409; no D1 write')
                    await route.fulfill(status=409,json={'error':'State changed. Refresh and retry.'},headers={'Access-Control-Allow-Origin':'*'});return
            response=await page.request.fetch(os.environ['MOBILE_FIXTURE_API']+parsed.path+('?' + parsed.query if parsed.query else ''),method=req.method,headers=req.headers,data=req.post_data_buffer,timeout=60000)
            if parsed.path=='/api/mobile/state' and req.method=='POST':
                results['real_business_writes'].append({'payload':req.post_data_json,'status':response.status})
            if parsed.path=='/api/mobile/auth' and req.method=='POST' and response.status==200:
                data=await response.json()
                if data.get('token'):state['session']=data
            if parsed.path=='/api/mobile/state' and req.method=='GET' and response.status==200:
                state['snapshot']=await response.json()
                if state['delay_state']:
                    requested.set();await release.wait()
            await route.fulfill(response=response)
        await page.route('**/api/**',guard)
        async def click(id):
            el=page.get_by_test_id(id);await el.scroll_into_view_if_needed();await el.click(force=True)
        async def login(realm='admin',username='sphomes_admin'):
            await page.get_by_test_id('mobile-login-form').wait_for()
            await click('login-role-'+realm)
            await page.get_by_test_id('login-username').fill(username)
            await page.get_by_test_id('login-password').fill(os.environ['MOBILE_FIXTURE_PASSWORD'])
            await click('login-submit-button')
            await page.get_by_test_id('mobile-app-shell').wait_for(timeout=30000)
        async def logout():
            await click('sign-out-button');await page.get_by_test_id('mobile-login-form').wait_for()
        async def choose(id,large=False):
            async with page.expect_file_chooser() as info:await click(id)
            chooser=await info.value
            if large:
                def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data))
                png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',3000,2000,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+b'\x32\x66\x99'*3000)*2000))+chunk(b'IEND',b'')
                await chooser.set_files({'name':'TEST_large.png','mimeType':'image/png','buffer':png})
            else:await chooser.set_files(str(ROOT/'tests/fixtures/product-photos/TEST_real.png'))
        try:
            await page.goto(os.environ['MOBILE_REVIEW_URL'],wait_until='networkidle')
            state['fail_state']=True
            await login()
            await page.get_by_test_id('sync-error').wait_for()
            check('first state-fetch failure exposes retry, not invisible infinite startup',await page.get_by_test_id('sync-error').is_visible())
            state['fail_state']=False;await click('sync-error')
            await page.get_by_test_id('home-items-count').wait_for()
            check('state failure retry loads real disposable snapshot',await page.get_by_test_id('home-items-count').is_visible())
            before=json.dumps(state['snapshot'],sort_keys=True)
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                state['fail_state']=True
                count=await page.get_by_test_id('home-items-count').inner_text()
                await click('home-refresh-button');await page.get_by_test_id('home-refresh-error').wait_for()
                check(f'home failure retains last loaded counters {width}',await page.get_by_test_id('home-items-count').inner_text()==count)
                state['fail_state']=False;await click('home-refresh-button')
                await page.get_by_test_id('home-refresh-error').wait_for(state='detached')
                check(f'home retry clears failure {width}',True)
                await click('tab-items');await click('item-edit-0')
                original=await page.get_by_test_id('item-form-code').input_value()
                await page.get_by_test_id('item-form-code').fill('TEST_BAD_CODE')
                check(f'edit existing item code immutable {width}',await page.get_by_test_id('item-form-code').input_value()==original)
                await page.get_by_test_id('item-form-name').fill('TEST_UNSAVED_NAME')
                await page.get_by_test_id('item-form-rate').fill('123.45')
                color=state['snapshot']['state']['colors'][-1]
                await page.get_by_test_id('item-color-search').fill(color[-4:])
                index=state['snapshot']['state']['colors'].index(color)
                check(f'colour substring search includes last catalogue colour {width}',await page.get_by_test_id(f'item-color-{index}').count()==1)
                await click(f'item-color-{index}')
                await page.get_by_test_id('item-color-search').fill('')
                check(f'unsaved item fields survive colour search {width}',await page.get_by_test_id('item-form-rate').input_value()=='123.45' and await page.get_by_test_id('item-form-name').input_value()=='TEST_UNSAVED_NAME')
                await choose('item-library-button')
                await page.get_by_test_id('item-photo-status').filter(has_text='New photo selected').wait_for()
                check(f'genuine PNG selection converted, no upload on pick {width}',state['uploads']==0)
                await click('item-form-cancel');await click('item-edit-0')
                check(f'cancel discards rate and photo draft {width}',await page.get_by_test_id('item-form-rate').input_value()!='123.45' and 'New photo selected' not in await page.get_by_test_id('item-photo-status').inner_text())
                await click('item-form-cancel');await click('tab-team');await click('team-edit-0')
                employee_id=await page.get_by_test_id('team-id-input').input_value()
                await page.get_by_test_id('team-id-input').fill('TEST_CHANGED')
                check(f'existing employee ID immutable {width}',await page.get_by_test_id('team-id-input').input_value()==employee_id)
                await click('team-cancel-button');await click('tab-process')
                await page.get_by_test_id('process-runner-weight').fill('2')
                await page.get_by_test_id('process-product-weight').fill('72')
                await choose('process-library-1')
                await page.get_by_test_id('process-photo-1-status').filter(has_text='Photo ready').wait_for()
                await click('process-standard-tab')
                check(f'standard draft has separate metrics and photo {width}',await page.get_by_test_id('standard-runner-weight').input_value()=='' and await page.get_by_test_id('process-photo-1-status').inner_text()=='No photo')
                await page.get_by_test_id('standard-runner-weight').fill('3')
                await choose('process-library-2')
                await page.get_by_test_id('process-photo-2-status').filter(has_text='Photo ready').wait_for()
                await click('process-record-tab')
                check(f'record kg draft and photo restored {width}',await page.get_by_test_id('process-runner-weight').input_value()=='2' and await page.get_by_test_id('process-photo-1-status').inner_text()=='Photo ready' and await page.get_by_test_id('process-photo-2-status').inner_text()=='No photo')
                await click('process-standard-tab')
                check(f'standard g/cycle draft and photo restored {width}',await page.get_by_test_id('standard-runner-weight').input_value()=='3' and await page.get_by_test_id('process-photo-2-status').inner_text()=='Photo ready')
                await click('tab-home');await page.get_by_test_id('home-items-count').wait_for()
            check('unsaved workflows preserve exact disposable state/revision',json.dumps(state['snapshot'],sort_keys=True)==before and not state['saves'])
            # Simulated partial success tests UI recovery only, not real managed storage.
            await click('tab-process');await choose('process-library-1');await choose('process-library-3')
            await page.get_by_test_id('process-photo-3-status').filter(has_text='Photo ready').wait_for()
            state['partial_mock']=True;await click('process-save-button');await page.get_by_test_id('process-success').wait_for()
            check('MOCKED207 clears saved photo1 only',await page.get_by_test_id('process-photo-1-status').inner_text()=='No photo')
            check('MOCKED207 retains unsaved sparse photo3',await page.get_by_test_id('process-photo-3-status').inner_text()=='Photo ready')
            state['partial_mock']=False
            # Simulated uploaded ID + CAS failure: prove retry does not re-upload.
            await click('tab-items');await click('item-edit-0');await choose('item-library-button',large=True)
            await page.get_by_test_id('item-photo-status').filter(has_text='New photo selected').wait_for()
            state['upload_mock']=True;state['cas_fail']=True
            await click('item-form-save');await page.get_by_test_id('item-form-error').wait_for()
            check('MOCKED photo upload cached after save409',state['uploads']==1 and 'Photo uploaded' in await page.get_by_test_id('item-photo-status').inner_text())
            check('real3000x2000 PNG resized to1600px JPEG under2MB before simulated upload',state['photo']['mime']=='image/jpeg' and max(state['photo']['width'],state['photo']['height'])==1600 and 0<state['photo']['size']<=2*1024*1024)
            await click('item-form-save');await page.wait_for_timeout(200)
            check('MOCKED cached ID retry avoids duplicate upload',state['uploads']==1 and state['saves'][-1].get('photoId')=='TEST_SIMULATED_PHOTO_ID')
            check('unsaved editing remains available with cached photo',await page.get_by_test_id('item-form-name').is_editable())
            await page.get_by_test_id('item-form-name').fill('TEST_AFTER_UPLOAD')
            check('cached photo does not freeze text draft',await page.get_by_test_id('item-form-name').input_value()=='TEST_AFTER_UPLOAD')
            state['upload_mock']=False;state['cas_fail']=False
            # A real late state GET is delayed, not fabricated, then released after logout.
            await click('tab-home');await page.get_by_test_id('home-items-count').wait_for()
            state['delay_state']=True;await click('home-refresh-button');await asyncio.wait_for(requested.wait(),10)
            await logout();release.set();state['delay_state']=False;await page.wait_for_timeout(400)
            check('late real refresh cannot resurrect signed-out shell',await page.get_by_test_id('mobile-login-form').is_visible() and await page.get_by_test_id('mobile-app-shell').count()==0)
            await login();await page.get_by_test_id('home-items-count').wait_for();await logout()
            # Actual role logins and navigation use real disposable D1 responses.
            for realm,username,tabs,absent in [
                ('staff','test_production',['home','items','attendance','process'],['team']),
                ('staff','test_packing',['home','items'],['team','attendance','process']),
                ('staff','test_dispatch',['home','items'],['team','attendance','process']),
                ('distributor','test_distributor',['home','sales'],['items','team','attendance','process']),
                ('salesman','test_field',['home','sales'],['items','team','attendance','process']),
                ('company-sales','test_company',['home','sales'],['items','team','attendance','process'])]:
                await login(realm,username)
                check(username+' exact role navigation',all([await page.get_by_test_id('tab-'+tab).count()==1 for tab in tabs]) and all([await page.get_by_test_id('tab-'+tab).count()==0 for tab in absent]))
                if realm=='staff':
                    await click('tab-items');await page.get_by_test_id('items-screen').wait_for()
                    check(username+' cannot edit Item Master',await page.get_by_test_id('items-add-button').count()==0 and await page.get_by_test_id('item-edit-0').count()==0)
                    if username=='test_production':
                        await click('tab-process');await page.get_by_test_id('process-screen').wait_for()
                        check('Production cannot select Standards',await page.get_by_test_id('process-standard-tab').count()==0)
                else:
                    await click('tab-sales');await page.get_by_test_id('sales-screen').wait_for()
                    await page.get_by_test_id('sales-loading').wait_for(state='detached')
                    check(username+' sales read loads',await page.get_by_test_id('sales-screen').is_visible() and await page.get_by_test_id('sales-error').count()==0)
                await logout()
            # Real writable regression: a new ID sharing an existing prefix must not edit that employee.
            await login();await page.get_by_test_id('home-items-count').wait_for()
            await click('tab-team');await page.get_by_test_id('team-count').wait_for()
            old_name=next(e['name'] for e in state['snapshot']['state']['attendanceEmployees'] if e['id']=='TEST001')
            old_attendance=list(state['snapshot']['state']['attendanceRecords'])
            await click('team-add-employee')
            await page.get_by_test_id('team-name-input').fill('TEST_NEW_EMPLOYEE')
            await page.get_by_test_id('team-id-input').press_sequentially('TEST0012',delay=40)
            check('new employee ID can extend an existing employee ID prefix',await page.get_by_test_id('team-id-input').input_value()=='TEST0012')
            await page.get_by_test_id('team-id-input').press('Backspace')
            check('new employee ID accepts backspace into duplicate',await page.get_by_test_id('team-id-input').input_value()=='TEST001')
            before_attempt=json.dumps(state['snapshot'],sort_keys=True);before_saves=len(state['saves'])
            await click('team-save-button');await page.get_by_test_id('team-save-error').wait_for()
            check('duplicate new employee ID refused before API mutation',len(state['saves'])==before_saves and json.dumps(state['snapshot'],sort_keys=True)==before_attempt)
            await page.get_by_test_id('team-id-input').fill('TEST00')
            check('new employee ID does not become permanently locked on collision',await page.get_by_test_id('team-id-input').input_value()=='TEST00')
            await page.get_by_test_id('team-id-input').press_sequentially('12',delay=40)
            check('new employee ID can be corrected after collision',await page.get_by_test_id('team-id-input').input_value()=='TEST0012')
            await click('team-save-button');await page.get_by_test_id('team-success').wait_for()
            results['team_collision']={'intended_new_id':'TEST0012','original_name':old_name,'after_employees':state['snapshot']['state']['attendanceEmployees'],'after_attendance':state['snapshot']['state']['attendanceRecords']}
            check('new employee entry cannot silently rename existing attendance owner',next(e['name'] for e in state['snapshot']['state']['attendanceEmployees'] if e['id']=='TEST001')==old_name and any(e['id']=='TEST0012' for e in state['snapshot']['state']['attendanceEmployees']) and state['snapshot']['state']['attendanceRecords']==old_attendance)
            await page.screenshot(path='/app/test_reports/mobile_team_collision_iter37.jpeg',quality=40,full_page=False)
            await logout()
            check('no uncaught runtime error',not results['page_errors'])
        except Exception as e:
            print('FAIL workflow '+str(e),flush=True);results['errors'].append(str(e))
            await page.screenshot(path='/app/test_reports/mobile_followup_failure_iter37.jpeg',quality=40,full_page=False)
        finally:
            release.set()
            error_text=await page.evaluate("""() => {const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]')); return errorElements.map(el => el.textContent).join(", ");}""")
            print(f'Found error message: {error_text}' if error_text else 'No error messages found on the page',flush=True)
            (ROOT/'test_reports/mobile_followup_iter37.json').write_text(json.dumps(results,indent=2))
            await browser.close()
    assert not results['errors'],results['errors']
    assert all(row['pass'] for row in results['checks']),[r for r in results['checks'] if not r['pass']]
if __name__=='__main__':asyncio.run(main())
async def run_test(page, output_dir, page_url):
    try:
        await page.set_viewport_size({'width':390,'height':844})
        await page.get_by_test_id('admin-login-heading').wait_for(timeout=45000)
        await page.wait_for_timeout(3500)
        await page.evaluate('''()=>{const s=document.createElement('select');s.dataset.testid='review-keyboard-select';s.setAttribute('aria-label','TEST keyboard choices');s.innerHTML=Array.from({length:150},(_,i)=>`<option value="TEST_${i}">TEST Choice ${i}</option>`).join('');document.body.prepend(s)}''')
        await page.get_by_test_id('review-keyboard-select').click(force=True)
        await page.get_by_test_id('searchable-select-dialog').wait_for()
        await page.wait_for_timeout(200)
        for _ in range(16):
            await page.get_by_test_id('searchable-select-input').press('ArrowDown')
        m=await page.get_by_test_id('searchable-select-option-16').evaluate('(e)=>{const r=e.getBoundingClientRect(),p=e.parentElement.getBoundingClientRect();return {text:e.textContent,top:r.top,bottom:r.bottom,listTop:p.top,listBottom:p.bottom,scrollTop:e.parentElement.scrollTop,highlight:e.className}}')
        print(f'Keyboard visibility reproduction: {m}')
        print('FAIL ArrowDown highlight offscreen' if m['bottom']>m['listBottom'] else 'PASS highlight visible')
        await page.screenshot(path='/app/test_reports/browser_iter19_keyboard/automation_output/20261228_094707_8f9a7101f7ef/select_keyboard_offscreen_iter19.jpeg', type="jpeg", quality=40, full_page=False)
        await page.get_by_test_id('searchable-select-input').press('Enter')
        print('Underlying selected after blind Enter: '+await page.get_by_test_id('review-keyboard-select').input_value())
        await page.get_by_test_id('review-keyboard-select').evaluate('(e)=>e.remove()')
    except Exception as e:
        print(f'FAIL isolated reproduction: {e}')

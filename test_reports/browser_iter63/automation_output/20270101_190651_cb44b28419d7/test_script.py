async def run_test(page, output_dir, page_url):
    try:
        await page.get_by_label('Login ID',exact=True).wait_for(timeout=30000)
        for width,height in [(390,844),(320,667)]:
            await page.set_viewport_size({'width':width,'height':height})
            await page.wait_for_timeout(200)
            layout=await page.evaluate('''() => ({width:innerWidth,documentWidth:document.documentElement.scrollWidth,overflow:Array.from(document.querySelectorAll('main,section,form,label,input,button,nav,a')).map(el=>({tag:el.tagName,cls:el.className,text:(el.innerText||'').slice(0,70),x:el.getBoundingClientRect().x,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width,minWidth:getComputedStyle(el).minWidth,display:getComputedStyle(el).display})).filter(e=>e.right>innerWidth+1)})''')
            print('LAYOUT '+str(layout))
            print(('PASS' if layout['documentWidth']<=width else 'FAIL')+f' anonymous login{width}px horizontal fit')
        await page.screenshot(path='/app/test_reports/browser_iter63/automation_output/20270101_190651_cb44b28419d7/login_overflow_320.jpeg', type="jpeg", quality=40, full_page=False)
        error_text=await page.evaluate('''() => {
        const errorElements = Array.from(document.querySelectorAll('.error, [class*="error"], [id*="error"]'));
        return errorElements.map(el => el.textContent).join(', ');
        }''')
        if error_text:
            print(f'Found error message: {error_text}')
        else:
            print('No error messages found on the page')
    except Exception as e:
        print(f'FAIL layout diagnosis: {e}')

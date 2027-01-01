"""Anonymous public login layout regression; GET-only, no credentials or API mocks."""
import asyncio
import json
import os
from pathlib import Path
from playwright.async_api import async_playwright

ROOT = Path('/app')


async def main():
    results = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=os.environ['PLAYWRIGHT_CHROME_EXECUTABLE_PATH'], args=['--no-sandbox'])
        context = await browser.new_context(viewport={'width':390,'height':844})
        await context.route('**/*', lambda route: route.continue_() if route.request.method in ('GET','HEAD','OPTIONS') else route.abort())
        page = await context.new_page()
        try:
            await page.goto(os.environ['preview_endpoint'].rstrip('/')+'/sales-order')
            await page.get_by_label('Login ID', exact=True).wait_for()
            for width,height in [(390,844),(320,667)]:
                await page.set_viewport_size({'width':width,'height':height})
                await page.wait_for_timeout(200)
                evidence = await page.evaluate('''() => ({width:innerWidth,documentWidth:document.documentElement.scrollWidth,formColumns:getComputedStyle(document.querySelector('.authBody form')).gridTemplateColumns,controls:Array.from(document.querySelectorAll('.authBody input,.authBody button')).map(el=>({text:el.textContent,x:el.getBoundingClientRect().x,right:el.getBoundingClientRect().right,width:el.getBoundingClientRect().width,whiteSpace:getComputedStyle(el).whiteSpace,minWidth:getComputedStyle(el).minWidth}))})''')
                passed = evidence['documentWidth'] <= width
                results.append({'name':f'anonymous login {width}px no document overflow','passed':passed,'evidence':evidence})
                print(('PASS ' if passed else 'FAIL ')+results[-1]['name']+' '+json.dumps(evidence))
                if not passed:
                    await page.screenshot(path=str(ROOT/'test_reports/public_login_overflow_320_iter63.jpeg'),quality=40,full_page=False)
        except Exception as exc:
            results.append({'name':'public layout load','passed':False,'details':str(exc)})
            print('FAIL public layout load '+str(exc))
        finally:
            await context.close()
            await browser.close()
            (ROOT/'test_reports/public_login_layout_iter63.json').write_text(json.dumps(results,indent=2))
    assert results and all(result['passed'] for result in results), 'Public login layout regression failed; see evidence JSON'


asyncio.run(main())
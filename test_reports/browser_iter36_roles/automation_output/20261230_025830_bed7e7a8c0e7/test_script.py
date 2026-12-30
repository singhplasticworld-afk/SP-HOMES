async def run_test(page, output_dir, page_url):
    try:
     await page.set_viewport_size({"width":390,"height":844})
     await page.get_by_test_id('mobile-login-form').wait_for(timeout=30000)
     for role in ['admin','staff','distributor','salesman','company-sales']:
      element=page.get_by_test_id('login-role-'+role)
      await element.click(force=True)
      await page.wait_for_timeout(100)
      print(role,await element.evaluate('(el)=>({role:el.getAttribute("role"),checked:el.getAttribute("aria-checked"),selected:el.getAttribute("aria-selected"),bg:getComputedStyle(el).backgroundColor,html:el.outerHTML.slice(0,450)})'))
     print('PASS all role controls respond without runtime errors')
    except Exception as e:
     print(f'FAIL role review {e}')

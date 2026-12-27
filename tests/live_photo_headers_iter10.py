# Targeted live headers and invalid multipart requests; never changes business records.
import json, os, re
from pathlib import Path
import requests

BASE=os.environ['preview_endpoint'].rstrip('/')
credentials=Path('/app/memory/test_credentials.md').read_text()
session=requests.Session()
session.headers['Origin']=BASE
results=[]
try:
    login=session.post(BASE+'/api/admin-auth',json={'action':'login','username':re.search(r'^- Username: (.+)$',credentials,re.M).group(1),'password':re.search(r'^- Password: (.+)$',credentials,re.M).group(1)},timeout=60)
    assert login.status_code==200, f'login status {login.status_code}'
    print('PASS one targeted API login',flush=True)
    ids=json.loads(Path('/app/test_reports/product_photo_ui_iter10.json').read_text())['photo_ids']
    for photo_id in ids:
        r=session.get(BASE+'/api/product-photos/'+photo_id,timeout=65)
        h={k:r.headers.get(k) for k in ['Content-Type','X-Content-Type-Options','Cache-Control','ETag','Vary']}
        results.append({'id':photo_id,'status':r.status_code,'headers':h,'size':len(r.content)})
        print('HEADER RESULT',results[-1],flush=True)
    for name,files,expected in [
        ('empty',{'file':('TEST_empty.jpg',b'','image/jpeg')},413),
        ('SVG',{'file':('TEST_bad.svg',b'<svg></svg>','image/svg+xml')},415),
        ('bad magic',{'file':('TEST_bad.jpg',b'not an image','image/jpeg')},415),
        ('oversize',{'file':('TEST_large.jpg',b'0'*(5*1024*1024+70000),'image/jpeg')},413),
    ]:
        r=session.post(BASE+'/api/product-photos',files=files,timeout=65)
        try: message=r.json().get('error')
        except ValueError: message=r.text[:200]
        result={'case':name,'status':r.status_code,'expected':expected,'content_type':r.headers.get('content-type'),'error':message}
        results.append(result)
        print(('PASS' if r.status_code==expected else 'FAIL'),result,flush=True)
except Exception as e:
    print('FAIL',str(e),flush=True);results.append({'failure':str(e)})
finally:
    session.post(BASE+'/api/admin-auth',json={'action':'logout'},timeout=60)
    Path('/app/test_reports/live_photo_headers_iter10.json').write_text(json.dumps(results,indent=2))
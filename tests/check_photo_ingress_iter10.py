# Cookie-free oversized request distinguishes ingress rejection from route authorization.
import os,json
from pathlib import Path
import requests
base=os.environ['preview_endpoint'].rstrip('/')
try:
    r=requests.post(base+'/api/product-photos',headers={'Origin':base},files={'file':('TEST_large.jpg',b'0'*(5*1024*1024+70000),'image/jpeg')},timeout=65)
    result={'status':r.status_code,'content_type':r.headers.get('content-type'),'body_excerpt':r.text[:250]}
    print(result)
    Path('/app/test_reports/photo_ingress_iter10.json').write_text(json.dumps(result,indent=2))
except Exception as e: print('FAIL',str(e))
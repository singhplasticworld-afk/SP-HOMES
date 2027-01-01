"""Read-only staging preservation against supplied pre-change hash; never writes SQLite."""
import hashlib
import json
import sqlite3
from pathlib import Path

ROOT=Path('/app')
for path in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
    with sqlite3.connect(f'file:{path}?mode=ro',uri=True) as db:
        if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:continue
        row=db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        if not row:continue
        revision,payload=row;state=json.loads(payload)
        result={'revision':revision,'sha256':hashlib.sha256(payload.encode()).hexdigest(),'enabled':state.get('discountV2',{}).get('enabled'),'counts':{k:len(state.get(k,[])) for k in ['products','orders','dispatch','stock']},'sid_rules':sum(r['type']=='SID' for r in state.get('discountV2',{}).get('rules',[])),'business_array_sha256':{k:hashlib.sha256(json.dumps(v,sort_keys=True).encode()).hexdigest() for k,v in state.items() if isinstance(v,list)}}
        result['matches_supplied_prechange']=revision==83 and result['sha256']=='680bd7ad74d36df4cd557ff0c5665fa31a4a439f6b5913d21e3f1e48fee5c6d8'
        out=ROOT/'test_reports/staging_readonly_iter47.json'
        if out.exists():
            previous=json.loads(out.read_text());result['business_arrays_match_previous_read']=previous['business_array_sha256']==result['business_array_sha256']
        out.write_text(json.dumps(result,indent=2));print(json.dumps({k:v for k,v in result.items() if k!='business_array_sha256'},indent=2))
        assert result['enabled'] is False
        break
else:raise AssertionError('No staging operations_state found')
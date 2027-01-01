"""Read-only D1 current state and business-table comparison; no auth or public requests."""
import hashlib
import json
import sqlite3
from pathlib import Path
ROOT=Path('/app')
BACKUP=Path('/tmp/sp-homes-grouped-discounts-20261231T204500Z/staging-before-grouped-schemes.sqlite')
def digest(value):return hashlib.sha256(json.dumps(value,sort_keys=True,default=str).encode()).hexdigest()
def main():
    result={}
    with sqlite3.connect(f'file:{BACKUP}?mode=ro',uri=True) as original:
        old=original.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        result['backup']={'revision':old[0],'sha256':hashlib.sha256(old[1].encode()).hexdigest()}
        for file in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
            with sqlite3.connect(f'file:{file}?mode=ro',uri=True) as db:
                if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:continue
                revision,payload=db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone();state=json.loads(payload)
                result.update(revision=revision,sha256=hashlib.sha256(payload.encode()).hexdigest(),engine_enabled=state.get('discountV2',{}).get('enabled'),counts={k:len(state.get(k,[])) for k in ['products','orders','dispatch','stock']},business_array_sha256={k:digest(v) for k,v in state.items() if isinstance(v,list)},business_table_hashes={},changed_business_tables=[])
                result['exact_payload_matches_backup']=payload==old[1]
                for (table,) in original.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
                    if 'session' in table or table in ['distributor_limits','_cf_METADATA','operations_state']:continue
                    query='SELECT * FROM "'+table.replace('"','""')+'"';before=sorted(original.execute(query).fetchall(),key=repr);current=sorted(db.execute(query).fetchall(),key=repr)
                    result['business_table_hashes'][table]=digest(current)
                    if before!=current:result['changed_business_tables'].append(table)
                out=ROOT/'test_reports/grouped_staging_readonly_iter48.json'
                if out.exists():
                    previous=json.loads(out.read_text());result['business_arrays_match_previous_read']=previous['business_array_sha256']==result['business_array_sha256'];result['business_tables_match_previous_read']=previous['business_table_hashes']==result['business_table_hashes']
                out.write_text(json.dumps(result,indent=2));print(json.dumps({k:v for k,v in result.items() if 'hashes' not in k and 'array_sha' not in k},indent=2));return
    raise AssertionError('Staging not found')
if __name__=='__main__':main()
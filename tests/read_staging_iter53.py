"""Read-only actual D1 evidence and private disposable-fixture export; no credentials exported."""
import hashlib
import json
import sqlite3
from pathlib import Path

ROOT = Path('/app')
EXPORT = Path('/tmp/TEST_discount_iter53_source.json')
for file in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
    with sqlite3.connect(f'file:{file}?mode=ro', uri=True) as db:
        if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
            continue
        revision, payload = db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        state = json.loads(payload)
        db.row_factory = sqlite3.Row
        accounts = [dict(r) for r in db.execute("SELECT id,username,firm,contact,city,status,created_at FROM distributors WHERE status='active'")]
        assert len(accounts) == 1 and accounts[0]['firm'] == 'xyz'
        tables = {r[0]: hashlib.sha256(repr(sorted(db.execute('SELECT * FROM "'+r[0].replace('"','""')+'"').fetchall(), key=repr)).encode()).hexdigest() for r in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")}
        # Hash tuple values rather than sqlite Row object addresses for stable preservation.
        tables = {name: hashlib.sha256(repr(sorted([tuple(r) for r in db.execute('SELECT * FROM "'+name.replace('"','""')+'"')], key=repr)).encode()).hexdigest() for name in tables}
        product = next(p for p in state['products'] if p['code'] == 'C310')
        rules = state['discountV2']['rules']
        evidence = dict(revision=revision, sha256=hashlib.sha256(payload.encode()).hexdigest(), enabled=state['discountV2']['enabled'], product=product, account={'firm':accounts[0]['firm'],'city':accounts[0]['city']}, rules=[{k:r.get(k) for k in ['type','name','percent','status','code','color','threshold','state','start','end','noExpiry']} for r in rules], so6=[{k:o.get(k) for k in ['ref','code','color','pcs','packedAt','rate','pricingVersion','discountV2','basicPaise','taxPaise','grossPaise']} for o in state['orders'] if o['ref']=='SO6'], table_hashes=tables)
        assert revision == 84 and evidence['sha256'] == '0e145f456baffee88a0ee0103c74c5e5984c5a5e57724ae087389b7da33726c5'
        assert product['dealerRate'] == 29 and product['pack'] == 288 and evidence['enabled'] is False
        destination=ROOT/'test_reports/staging_readonly_iter53.json'
        if destination.exists():
            previous=json.loads(destination.read_text())
            assert previous['table_hashes'] == tables, 'Persistent D1 changed during tests'
            evidence['unchanged_tables_after_testing']=len(tables)
        destination.write_text(json.dumps(evidence,indent=2))
        EXPORT.write_text(json.dumps(dict(state=state, account=accounts[0], tally_master=[dict(r) for r in db.execute('SELECT * FROM tally_debtor_master')], tally_links=[dict(r) for r in db.execute('SELECT * FROM tally_debtor_links')])))
        EXPORT.chmod(0o600)
        print(json.dumps({k:evidence[k] for k in ['revision','sha256','enabled','account']}))
        print('PASS read-only C310 rate29 pack288, tables='+str(len(tables)))
        break
else:
    raise AssertionError('No staging operations_state found')
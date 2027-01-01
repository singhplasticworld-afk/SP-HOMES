"""Read-only preservation diagnostic: report changed table names/hashes without exposing credentials."""
import hashlib
import json
import sqlite3
from pathlib import Path

ROOT = Path('/app')
previous = json.loads((ROOT/'test_reports/staging_readonly_iter54.json').read_text())
for file in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
    with sqlite3.connect(f'file:{file}?mode=ro', uri=True) as db:
        if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
            continue
        revision, payload = db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        tables = {}
        for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
            rows = db.execute('SELECT * FROM "'+name.replace('"','""')+'"').fetchall()
            tables[name] = hashlib.sha256(repr(sorted(rows, key=repr)).encode()).hexdigest()
        changed = [name for name in tables if tables[name] != previous['table_hashes'].get(name)]
        metadata = [dict(key=row[0], value=repr(row[1])) for row in db.execute('SELECT * FROM _cf_METADATA')]
        result = dict(revision=revision, sha256=hashlib.sha256(payload.encode()).hexdigest(), enabled=json.loads(payload)['discountV2']['enabled'], total_tables=len(tables), unchanged_tables=len(tables)-len(changed), changed_tables=changed, infrastructure_metadata=metadata, table_hashes=tables)
        (ROOT/'test_reports/staging_final_audit_iter54.json').write_text(json.dumps(result, indent=2))
        print(json.dumps({k:v for k,v in result.items() if k!='table_hashes'}, indent=2))
        break
else:
    raise AssertionError('Staging database missing')
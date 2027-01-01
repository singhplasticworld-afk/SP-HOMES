"""Read-only all-table comparison against pre-SO4 checkpoint, including auth tables."""
import hashlib
import json
import sqlite3
from pathlib import Path

ROOT = Path('/app')
CHECKPOINT = Path('/tmp/sp-homes-so4-checkpoint-20270101/staging-before-so-management.sqlite')

def test_all_staging_tables_unchanged():
    with sqlite3.connect(f'file:{CHECKPOINT}?mode=ro', uri=True) as old:
        baseline = old.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        matched = False
        for file in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
            with sqlite3.connect(f'file:{file}?mode=ro', uri=True) as current:
                if not current.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
                    continue
                assert current.execute('PRAGMA integrity_check').fetchone()[0] == 'ok'
                assert current.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone() == baseline
                tables = []
                for (table,) in old.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name != '_cf_METADATA'"):
                    query = 'SELECT * FROM "' + table.replace('"','""') + '"'
                    assert sorted(old.execute(query).fetchall(),key=repr) == sorted(current.execute(query).fetchall(),key=repr), table
                    tables.append(table)
                payload = json.loads(baseline[1])
                result = {'revision':baseline[0], 'sha256':hashlib.sha256(baseline[1].encode()).hexdigest(), 'integrity':'ok', 'unchanged_tables':tables, 'counts':{key:len(payload[key]) for key in ['products','orders','dispatch','stock']}, 'v2_enabled':payload.get('discountV2',{}).get('enabled',False)}
                (ROOT/'test_reports/so4_preservation_iter51.json').write_text(json.dumps(result,indent=2))
                print(json.dumps(result,indent=2))
                matched = True
                break
        assert matched, 'Persistent database not found'
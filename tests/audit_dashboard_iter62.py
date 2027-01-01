"""Read-only preview mapping availability; never import or modify real ledgers."""
import json
import sqlite3
from pathlib import Path

ROOT=Path('/app')
for path in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
    with sqlite3.connect(f'file:{path}?mode=ro',uri=True) as db:
        if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
            continue
        counts={
            'active_distributors':db.execute("SELECT count(*) FROM distributors WHERE status='active'").fetchone()[0],
            'linked_active_distributors':db.execute("SELECT count(*) FROM distributors d JOIN tally_debtor_links l ON l.distributor_id=d.id JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE d.status='active'").fetchone()[0],
            'debtor_masters':db.execute('SELECT count(*) FROM tally_debtor_master').fetchone()[0],
        }
        (ROOT/'test_reports/dashboard_mapping_readonly_iter62.json').write_text(json.dumps(counts,indent=2))
        print(json.dumps(counts))
        break
else:
    raise AssertionError('Preview database unavailable')
"""Read-only dashboard follow-up: exact shared D1 preservation and mapping availability."""
import json
import runpy
import sqlite3
from pathlib import Path

ROOT = Path('/app')
audit = runpy.run_path(str(ROOT/'tests/read_staging_iter53.py'))


def test_shared_d1_unchanged_during_followup():
    baseline = json.loads(Path('/tmp/TEST_dashboard63_baseline.json').read_text())
    current, _ = audit['snapshot']()
    audit['verify'](baseline, current)
    assert current['revision'] == 106 and len(current['table_hashes']) == 28
    (ROOT/'test_reports/staging_final_iter63.json').write_text(json.dumps(current, indent=2))


def test_prior_revision106_business_auth_hashes_unchanged():
    previous = json.loads((ROOT/'test_reports/staging_final_iter62.json').read_text())
    current, _ = audit['snapshot']()
    for key in ['revision', 'sha256', 'enabled', 'business_hashes', 'table_hashes']:
        assert current[key] == previous[key], key
    assert current['enabled'] is False


def test_preview_dashboard_mapping_blocker_readonly():
    current, _ = audit['snapshot']()
    with sqlite3.connect(f"file:{current['source']}?mode=ro", uri=True) as db:
        counts = {
            'active_distributors': db.execute("SELECT count(*) FROM distributors WHERE status='active'").fetchone()[0],
            'linked_active_distributors': db.execute("SELECT count(*) FROM distributors d JOIN tally_debtor_links l ON l.distributor_id=d.id JOIN tally_debtor_master m ON m.id=l.debtor_id WHERE d.status='active'").fetchone()[0],
            'debtor_masters': db.execute('SELECT count(*) FROM tally_debtor_master').fetchone()[0],
        }
    (ROOT/'test_reports/dashboard_mapping_readonly_iter63.json').write_text(json.dumps(counts, indent=2))
    assert counts == {'active_distributors': 1, 'linked_active_distributors': 0, 'debtor_masters': 0}
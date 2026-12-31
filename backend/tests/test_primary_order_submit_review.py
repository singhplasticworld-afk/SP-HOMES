"""Primary submission recovery: real disposable Worker/D1 API and browser regressions."""
import os
import json
import sqlite3
import hashlib
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize('source', ['tests/sales-order-number-api.mts', 'tests/primary-discounts-api.mts', 'tests/discount-v2-api.mts', 'tests/primary-submit-review-iter46.mts'])
def test_primary_submission(source):
    output = ROOT / 'tests' / ('.generated-review46-' + Path(source).stem + '.mjs')
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), source, '--bundle', '--platform=node', '--format=esm', '--packages=external', '--jsx=automatic', '--loader:.css=empty', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(['node',str(output)], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=260)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        output.unlink(missing_ok=True)

def test_current_staging_readonly_revision77():
    """Inspect current staging directly read-only; never compare against the obsolete revision70 backup."""
    for path in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
        with sqlite3.connect(f'file:{path}?mode=ro',uri=True) as db:
            if not db.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
                continue
            revision, payload = db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
            state = json.loads(payload)
            report = {'revision':revision,'payload_sha256':hashlib.sha256(payload.encode()).hexdigest(),'counts':{k:len(state.get(k,[])) for k in ['products','orders','dispatch','stock']},'lastSalesOrderSerial':state.get('lastSalesOrderSerial'),'discountV2_present':'discountV2' in state,'discountV2_enabled':state.get('discountV2',{}).get('enabled'),'mode':'SQLite mode=ro; no public login or business writes'}
            (ROOT/'test_reports/staging_readonly_iter46.json').write_text(json.dumps(report,indent=2))
            assert revision == 77, report
            assert report['counts'] == {'products':111,'orders':14,'dispatch':2,'stock':7}
            assert report['discountV2_present'] and report['discountV2_enabled'] is False
            assert report['lastSalesOrderSerial'] == 4
            return
    pytest.fail('Current staging database not found')
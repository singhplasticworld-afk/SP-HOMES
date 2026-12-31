"""New primary discount engine and historical Worker/D1 regressions; no persistent writes."""
import hashlib
import json
import sqlite3
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize('name', ['discount-v2-api', 'primary-discounts-api', 'commercial-pdf-api', 'dispatch-planning-api', 'discount-v2-review-edges', 'discount-v2-review-fixture'])
def test_isolated_discount_routes(name):
    bundle = ROOT / 'tests' / f'.review43-{name}.mjs'
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), f'tests/{name}.mts', '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={bundle}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(['node', str(bundle)], cwd=ROOT, capture_output=True, text=True, timeout=260)
        (ROOT/'test_reports'/f'{name}-iter43.log').write_text(run.stdout+run.stderr)
        print(run.stdout)
        assert run.returncode == 0, run.stdout+run.stderr
    finally:
        bundle.unlink(missing_ok=True)

def test_staging_unchanged_against_new_backup():
    backup = Path('/tmp/sp-homes-new-discounts-backup-20261231T133528Z/staging-d1-before-new-discounts.sqlite')
    with sqlite3.connect(f'file:{backup}?mode=ro',uri=True) as original:
        expected = original.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        assert expected[0] == 70
        assert hashlib.sha256(expected[1].encode()).hexdigest() == '7b373b27d432559bb938780d464487f4b9ae78246af43267a74a8c6b7e985d26'
        for path in (ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'):
            with sqlite3.connect(f'file:{path}?mode=ro',uri=True) as current:
                if not current.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
                    continue
                revision,payload=current.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
                assert revision == 77
                assert hashlib.sha256(payload.encode()).hexdigest() == 'e796ded86f25fc8e7cad37de3e2019af87986f47b069df688f6fd52d8b718638'
                current_data=json.loads(payload)
                assert current_data.get('discountV2',{}).get('enabled') is False
                assert {k:v for k,v in current_data.items() if k!='discountV2'} == json.loads(expected[1])
                assert json.loads(expected[1]).get('discountArchive') is not None
                assert not json.loads(expected[1]).get('discountV2',{}).get('enabled',False)
                tables = [r[0] for r in original.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
                checked = []
                for table in tables:
                    if 'session' in table or table in ['distributor_limits','_cf_METADATA','operations_state']:
                        continue
                    query = 'SELECT * FROM "'+table.replace('"','""')+'"'
                    assert sorted(original.execute(query).fetchall(),key=repr) == sorted(current.execute(query).fetchall(),key=repr), table
                    checked.append(table)
                (ROOT/'test_reports/preservation_iter43.json').write_text(json.dumps({'revision':revision,'sha256':hashlib.sha256(payload.encode()).hexdigest(),'discountV2_enabled':False,'checked_business_tables':checked},indent=2))
                return
    pytest.fail('Persistent D1 operations_state not found')

def test_v2_pdf_preserves_order_remarks():
    pdf=ROOT/'test_reports/v2_photo_remarks_iter43.pdf'
    result=subprocess.run(['pdftotext','-layout',str(pdf),'-'],capture_output=True,text=True,check=True)
    assert 'TEST_REMARK_MUST_APPEAR' in result.stdout, 'V2 summary returns before rendering saved remarks'
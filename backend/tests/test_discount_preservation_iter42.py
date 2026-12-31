"""Read-only exact comparison of preview D1 business data against protected staging backup."""
import hashlib
import json
import sqlite3
import subprocess
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path('/app')
BACKUP = Path('/tmp/sp-homes-new-discounts-backup-20261231T133528Z')

def test_clean_pdf_pagination():
    output = ROOT/'tests/.clean-pagination-iter42.mjs'
    try:
        built = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/discount-clean-pagination-iter42.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={output}'],cwd=ROOT,capture_output=True,text=True)
        assert built.returncode == 0,built.stdout+built.stderr
        result = subprocess.run(['node',str(output)],cwd=ROOT,capture_output=True,text=True,timeout=60)
        (ROOT/'test_reports/clean_pagination_iter42.log').write_text(result.stdout+result.stderr)
        assert result.returncode == 0,result.stdout+result.stderr
    finally:
        output.unlink(missing_ok=True)

def test_clean_pdf_geometry_and_historical_text():
    for count in [1,15,50]:
        path = ROOT/f'test_reports/clean_{count}_items_iter42.pdf'
        xml = subprocess.run(['pdftotext','-bbox',str(path),'-'],capture_output=True,text=True,check=True).stdout
        for page in ET.fromstring(xml).findall('.//{*}page'):
            width,height = float(page.attrib['width']),float(page.attrib['height'])
            assert abs(width-841.89)<.1 and abs(height-595.28)<.1
            boxes = [tuple(float(word.attrib[k]) for k in ['xMin','yMin','xMax','yMax']) for word in page.findall('.//{*}word')]
            assert all(a[0]>=0 and a[1]>=0 and a[2]<=width and a[3]<=height for a in boxes)
            for i,a in enumerate(boxes):
                for b in boxes[i+1:]:
                    assert not (min(a[2],b[2])-max(a[0],b[0])>.6 and min(a[3],b[3])-max(a[1],b[1])>.6)
    for name in ['commercial_sample_sales_order.pdf','commercial_sample_dispatch_note.pdf','review_all_discounts_iter40.pdf']:
        original = subprocess.run(['git','show',f'HEAD:test_reports/{name}'],cwd=ROOT,capture_output=True,check=True).stdout
        old_text = subprocess.run(['pdftotext','-layout','-','-'],input=original,capture_output=True,check=True).stdout
        current_text = subprocess.run(['pdftotext','-layout',str(ROOT/'test_reports'/name),'-'],capture_output=True,check=True).stdout
        assert current_text == old_text,name

def test_staging_business_data_matches_protected_backup():
    candidates = list((ROOT/'.wrangler/state/v3/d1/miniflare-D1DatabaseObject').glob('*.sqlite'))
    original = sqlite3.connect(f'file:{BACKUP / "staging-d1-before-new-discounts.sqlite"}?mode=ro',uri=True)
    current = None
    try:
        for path in candidates:
            connection = sqlite3.connect(f'file:{path}?mode=ro',uri=True)
            if connection.execute("SELECT count(*) FROM sqlite_master WHERE name='operations_state'").fetchone()[0]:
                current = connection
                break
            connection.close()
        assert current is not None
        assert original.execute('PRAGMA quick_check').fetchone()[0] == 'ok'
        assert original.execute("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").fetchall() == current.execute("SELECT type,name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").fetchall()
        saved = original.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        actual = current.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
        assert actual[0] == 77
        assert hashlib.sha256(actual[1].encode()).hexdigest() == 'e796ded86f25fc8e7cad37de3e2019af87986f47b069df688f6fd52d8b718638'
        data = json.loads(actual[1])
        baseline = json.loads(saved[1])
        assert data.get('discountV2',{}).get('enabled') is False
        assert {k:v for k,v in data.items() if k!='discountV2'} == baseline
        counts = {k:len(baseline.get(k,[])) for k in ['products','orders','dispatch','stock']}
        assert {k:len(data.get(k,[])) for k in counts} == counts
        order_totals = {k:sum(o.get(k,0) for o in baseline['orders']) for k in ['basicPaise','taxPaise','grossPaise']}
        assert {k:sum(o.get(k,0) for o in data['orders']) for k in order_totals} == order_totals
        tables = [r[0] for r in original.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")]
        checked = []
        for table in tables:
            if 'session' in table or table in ['distributor_limits','_cf_METADATA','operations_state']:
                continue
            query = 'SELECT * FROM "'+table.replace('"','""')+'"'
            assert sorted(original.execute(query).fetchall(),key=repr)==sorted(current.execute(query).fetchall(),key=repr), table
            checked.append(table)
        result = {'revision':actual[0],'payload_sha256':hashlib.sha256(actual[1].encode()).hexdigest(),'counts':counts,'financial_totals':order_totals,'exact_business_tables':checked,'auth_metadata_excluded':True}
        (ROOT/'test_reports/preservation_iter42.json').write_text(json.dumps(result,indent=2))
    finally:
        original.close()
        if current:
            current.close()
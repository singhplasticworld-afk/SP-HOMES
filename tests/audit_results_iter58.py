"""Read-only final evidence and inherited assertion preservation; never restore staging."""
import ast
import hashlib
import importlib.util
import json
import os
import sqlite3
import subprocess
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path('/app')
OUT = ROOT/'test_reports'
spec = importlib.util.spec_from_file_location('reader', ROOT/'tests/read_staging_iter53.py')
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
before = json.loads((OUT/'staging_baseline_iter58.json').read_text())
after, source = reader.snapshot()
reader.verify(before, after)
assert after['revision'] == 87 and after['enabled'] is False
assert len(source['state']['orders']) == 34

script = 'tests/e2e_fullpage_orders_iter14.py'
original = subprocess.run(['git','show','HEAD:'+script],cwd=ROOT,capture_output=True,text=True,check=True).stdout
def assertions(text):
    return [ast.dump(n, include_attributes=False) for n in ast.walk(ast.parse(text))
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Name) and n.func.id == 'check']
assert assertions(original) == assertions((ROOT/script).read_text())
flags = ['SP_DISCOUNT_ACTIVATION_APPROVED','SP_DISCOUNT_TALLY_COMPATIBLE']
assert not any(os.environ.get(k) for k in flags)
dev_vars = ROOT/'.dev.vars'
if dev_vars.exists():
    assert not any(line.strip().split('=',1)[0] in flags for line in dev_vars.read_text().splitlines())

backup = Path('/tmp/sp-homes-primary-activation-20270101T103927Z/preview-before-activation.sqlite')
with sqlite3.connect(f'file:{backup}?mode=ro&immutable=1', uri=True) as db:
    revision, payload = db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
    integrity = db.execute('PRAGMA integrity_check').fetchone()[0]
    assert revision == 87 and integrity == 'ok'
    assert hashlib.sha256(payload.encode()).hexdigest() == after['sha256']

summary = dict(staging=dict(revision=87,enabled=False,sha256=after['sha256'],order_lines=34,
    all_business_auth_tables_unchanged=before['table_hashes']==after['table_hashes'],
    table_count=len(after['table_hashes']),application_source_unchanged=before['source_code_hashes']==after['source_code_hashes'],
    runtime_metadata_unchanged=before['runtime_metadata_hash']==after['runtime_metadata_hash'],
    approval_flags_absent=True,backup_revision=revision,backup_integrity=integrity),
    original_fullpage_check_calls_unchanged=True,checks={},pytest={})
names = ['fullpage_orders_iter14','legacy_booking_api_iter57','legacy_browser_false_iter57','legacy_browser_true_iter57',
    'activation_draft_iter55','manual_order_api_iter54','manual_order_browser_iter54','discount_gate_api_iter53',
    'discount_gate_browser_iter53','cart_api_iter52','cart_browser_iter52','so4_api_iter50','so4_browser_iter50',
    'so4_focused_iter51','so4_focused_browser_iter51','grouped_api_iter48','grouped_extra_api_iter49','grouped_browser_iter48']
for name in names:
    data = json.loads((OUT/(name+'.json')).read_text())
    rows = data if isinstance(data,list) else data.get('results',data.get('checks',[]))
    passed = sum(bool(v) for v in rows.values()) if isinstance(rows,dict) else sum(bool(r.get('passed')) for r in rows)
    failures = data.get('failures',[]) if isinstance(data,dict) else []
    assert passed == len(rows) and not failures, name
    summary['checks'][name] = dict(passed=passed,total=len(rows))
for name in ['fullpage_iter58','regression_iter58']:
    suite = ElementTree.parse(OUT/'pytest'/(name+'.xml')).getroot().find('testsuite')
    summary['pytest'][name] = {k:suite.attrib[k] for k in ['tests','failures','errors','skipped']}
    assert suite.attrib['failures'] == suite.attrib['errors'] == '0'
summary['historical_statuses'] = {ref:sorted(set(o.get('workflowStatus','unmanaged') for o in source['state']['orders'] if o['ref']==ref)) for ref in ['SO6','SO7']}
(OUT/'evidence_summary_iter58.json').write_text(json.dumps(summary,indent=2))
print(json.dumps(summary,indent=2))
"""Summarize current executed results and exact read-only staging preservation."""
import json
import importlib.util
from pathlib import Path
from xml.etree import ElementTree

ROOT = Path('/app')
REPORT = ROOT/'test_reports'
spec = importlib.util.spec_from_file_location('reader', ROOT/'tests/read_staging_iter53.py')
reader = importlib.util.module_from_spec(spec)
spec.loader.exec_module(reader)
before = json.loads((REPORT/'staging_baseline_iter57.json').read_text())
after, source = reader.snapshot()
after['runtime_metadata_changed'] = before['runtime_metadata_hash'] != after['runtime_metadata_hash']
(REPORT/'staging_final_iter57.json').write_text(json.dumps(after, indent=2))
reader.verify(before, after)
summary = {'staging':dict(before_revision=before['revision'],after_revision=after['revision'],payload_sha256=after['sha256'],enabled=after['enabled'],tables_unchanged=before['table_hashes']==after['table_hashes'],table_count=len(after['table_hashes']),source_unchanged=before['source_code_hashes']==after['source_code_hashes'],runtime_metadata_changed=after['runtime_metadata_changed']), 'checks':{}, 'pytest':{}}
names = ['legacy_booking_api_iter57','activation_draft_iter55','manual_order_api_iter54','manual_order_browser_iter54','discount_gate_api_iter53','discount_gate_browser_iter53','cart_api_iter52','cart_browser_iter52','so4_api_iter50','so4_browser_iter50','so4_focused_iter51','so4_focused_browser_iter51','grouped_api_iter48','grouped_extra_api_iter49','grouped_browser_iter48','legacy_browser_false_iter57','legacy_browser_true_iter57','fullpage_orders_iter14']
for name in names:
    data = json.loads((REPORT/(name+'.json')).read_text())
    rows = data if isinstance(data,list) else data.get('results',data.get('checks',[]))
    passed = sum(bool(v) for v in rows.values()) if isinstance(rows,dict) else sum(bool(r.get('passed')) for r in rows)
    summary['checks'][name] = dict(passed=passed,total=len(rows),execution_failures=data.get('failures',[]) if isinstance(data,dict) else [])
for name in ['legacy_booking_iter57_retest','regression_iter57','secondary_iter57']:
    node = ElementTree.parse(REPORT/'pytest'/(name+'.xml')).getroot().find('testsuite')
    summary['pytest'][name] = {k:node.attrib[k] for k in ['tests','failures','errors','skipped']}
summary['historical_statuses'] = {ref:sorted(set(o.get('workflowStatus','unmanaged') for o in source['state']['orders'] if o['ref']==ref)) for ref in ['SO6','SO7']}
(REPORT/'evidence_summary_iter57.json').write_text(json.dumps(summary, indent=2))
print(json.dumps(summary, indent=2))
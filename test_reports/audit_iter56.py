"""Read-only iteration56 evidence audit; never restores or replaces any baseline."""
import ast
import json
import sqlite3
import subprocess
from pathlib import Path
from xml.etree import ElementTree

root = Path('/app')
report = root/'test_reports'
before = json.loads((report/'staging_baseline_iter56.json').read_text())
after = json.loads((report/'staging_final_iter56.json').read_text())
summary = {'staging': {
    'before_revision': before['revision'], 'after_revision': after['revision'],
    'before_sha256': before['sha256'], 'after_sha256': after['sha256'],
    'enabled': after['enabled'],
    'source_unchanged': before['source_code_hashes'] == after['source_code_hashes'],
    'so6_unchanged': before['so6'] == after['so6'],
    'changed_business_fields': [k for k in before['business_hashes'] if before['business_hashes'][k] != after['business_hashes'][k]],
    'changed_tables': [k for k in before['table_hashes'] if before['table_hashes'][k] != after['table_hashes'][k]],
    'runtime_metadata_changed': before['runtime_metadata_hash'] != after['runtime_metadata_hash'],
}, 'wrapper_preservation': {}, 'checks': {}}
for name in ['activation', 'manual', 'gate']:
    a = json.loads((report/f'staging_baseline_{name}_iter55.json').read_text())
    b = json.loads((report/f'staging_after_{name}_iter55.json').read_text())
    summary['wrapper_preservation'][name] = {
        'before_revision': a['revision'], 'after_revision': b['revision'],
        'changed_fields': [k for k in a if k != 'runtime_metadata_hash' and a[k] != b.get(k)],
        'changed_tables': [k for k in a['table_hashes'] if a['table_hashes'][k] != b['table_hashes'][k]],
    }
for name in ['activation_draft_iter55', 'manual_order_api_iter54', 'manual_order_browser_iter54',
             'discount_gate_api_iter53', 'discount_gate_browser_iter53', 'cart_api_iter52', 'cart_browser_iter52',
             'so4_api_iter50', 'so4_browser_iter50', 'so4_focused_iter51', 'so4_focused_browser_iter51',
             'grouped_api_iter48', 'grouped_extra_api_iter49', 'grouped_browser_iter48']:
    data = json.loads((report/f'{name}.json').read_text())
    rows = data if isinstance(data, list) else data.get('results', data.get('checks', []))
    summary['checks'][name] = {'passed': sum(bool(r.get('passed')) for r in rows), 'total': len(rows)}
backup = Path('/tmp/sp-homes-primary-activation-20270101T101917Z/preview-before-activation.sqlite')
with sqlite3.connect(f'file:{backup}?mode=ro&immutable=1', uri=True) as old, sqlite3.connect(f"file:{after['source']}?mode=ro", uri=True) as current:
    revision, payload = old.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
    saved = json.loads(payload)
    current_state = json.loads(current.execute('SELECT payload FROM operations_state WHERE id=1').fetchone()[0])
    summary['backup'] = {'revision': revision, 'integrity': old.execute('PRAGMA integrity_check').fetchone()[0]}
    summary['state_changed_keys'] = [k for k in set(saved) | set(current_state) if saved.get(k) != current_state.get(k)]
    old_orders = {o['id']: o for o in saved['orders']}
    summary['order_changes'] = [{'ref': o.get('ref'), 'new': o['id'] not in old_orders,
        'changed_fields': [k for k in set(o) | set(old_orders.get(o['id'], {})) if o.get(k) != old_orders.get(o['id'], {}).get(k)]}
        for o in current_state['orders'] if o != old_orders.get(o['id'])]
xml = ElementTree.parse(report/'pytest/regression_iter56.xml').getroot().find('testsuite')
summary['pytest'] = {k: xml.attrib[k] for k in ['tests', 'failures', 'errors', 'skipped', 'time']}
script = 'tests/e2e_so4_iter50.py'
original = subprocess.run(['git', 'show', 'HEAD:'+script], cwd=root, capture_output=True, text=True, check=True).stdout
def assertions(source):
    return [ast.dump(node, include_attributes=False) for node in ast.walk(ast.parse(source))
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == 'check']
summary['original_check_calls_preserved'] = assertions(original) == assertions((root/script).read_text())
assert summary['original_check_calls_preserved'], 'Original SO4 check assertions must remain identical'
summary['preview_log_evidence'] = [line for line in Path('/var/log/supervisor/backend.out.log').read_text().splitlines()[-100:]
    if any(route in line for route in ['POST /api/state ', 'POST /api/order-status-link '])]
(report/'evidence_summary_iter56.json').write_text(json.dumps(summary, indent=2))
print(json.dumps(summary, indent=2))
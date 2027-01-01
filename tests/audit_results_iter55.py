"""Summarize executed fixture artifacts and read-only staging/backup verification."""
import hashlib
import json
import sqlite3
from pathlib import Path

ROOT = Path('/app')
report = ROOT/'test_reports'
files = ['activation_draft_iter55.json', 'manual_order_api_iter54.json', 'manual_order_browser_iter54.json',
    'discount_gate_api_iter53.json', 'discount_gate_browser_iter53.json', 'cart_api_iter52.json',
    'cart_browser_iter52.json', 'so4_api_iter50.json', 'so4_browser_iter50.json',
    'so4_focused_iter51.json', 'so4_focused_browser_iter51.json', 'grouped_api_iter48.json',
    'grouped_extra_api_iter49.json', 'grouped_browser_iter48.json']
counts = {}
for name in files:
    data = json.loads((report/name).read_text())
    rows = data if isinstance(data, list) else data.get('results', data.get('checks', []))
    counts[name] = {'passed':sum(bool(r.get('passed')) for r in rows), 'total':len(rows)}
final = json.loads((report/'staging_final_iter55.json').read_text())
baseline = json.loads(Path('/tmp/TEST_iter55_run_baseline.json').read_text())
# The backup is opened immutable and never restored. Provided cb021... is payload SHA, not file SHA.
backup = Path('/tmp/sp-homes-primary-activation-20270101T101917Z/preview-before-activation.sqlite')
with sqlite3.connect(f'file:{backup}?mode=ro&immutable=1', uri=True) as db:
    integrity = db.execute('PRAGMA integrity_check').fetchone()[0]
    revision, payload = db.execute('SELECT revision,payload FROM operations_state WHERE id=1').fetchone()
assert integrity == 'ok'
assert revision == baseline['revision']
assert hashlib.sha256(payload.encode()).hexdigest() == baseline['sha256']
summary = dict(counts=counts, staging=dict(revision=final['revision'],payload_sha256=final['sha256'],
    enabled=final['enabled'],business_auth_tables=len(final['table_hashes']),
    business_auth_unchanged=final['table_hashes']==baseline['table_hashes'],
    source_code_unchanged=final['source_code_hashes']==baseline['source_code_hashes'],
    runtime_metadata_changed=final['runtime_metadata_changed']),
    backup=dict(integrity=integrity,revision=revision,payload_matches_current_baseline=True,
    sqlite_file_sha256=hashlib.sha256(backup.read_bytes()).hexdigest()))
(report/'evidence_summary_iter55.json').write_text(json.dumps(summary,indent=2))
print(json.dumps(summary,indent=2))
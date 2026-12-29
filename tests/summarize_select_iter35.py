"""Summarize retained selector and public transport evidence without exposing authentication data."""
import json
from collections import Counter
from pathlib import Path

root = Path('/app/test_reports')
summary = {}
for name in ['select_fixture_iter35', 'select_public_iter35_run1', 'select_public_iter35_run2']:
    data = json.loads((root / (name + '.json')).read_text())
    network = data.get('network', [])
    bad = [item for item in network if item.get('status', 0) >= 400]
    summary[name] = {
        'passed': sum(data['checks'].values()), 'total_checks': len(data['checks']),
        'failures': data['failures'], 'runtime_errors': data['runtime_errors'],
        'attempted_business_writes': data['attempted_business_writes'],
        'http_errors': dict(Counter(str(item['status']) for item in bad)),
        'failed_requests': len([item for item in network if 'failure' in item]),
        'operations_module': [item for item in network if '/app/operations-client.tsx' in item['url']],
        'first_http_errors': bad[:3],
    }
    print(name, json.dumps(summary[name], indent=2))
(root / 'select_evidence_summary_iter35.json').write_text(json.dumps(summary, indent=2))
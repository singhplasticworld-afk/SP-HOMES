"""Manual Admin legacy booking and Primary activation guard: disposable Worker/D1 only."""
import json
import os
import subprocess
from pathlib import Path

ROOT = Path('/app')

def test_manual_order_and_primary_gate():
    before = subprocess.run(['/usr/local/bin/python3', 'tests/read_staging_iter53.py'], cwd=ROOT, capture_output=True, text=True, timeout=30)
    assert before.returncode == 0, before.stdout + before.stderr
    evidence = json.loads((ROOT/'test_reports/staging_readonly_iter53.json').read_text())
    try:
        run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), 'tests/manual-order-iter54.mts'], cwd=ROOT, env={**os.environ, 'DISCOUNT_GATE_BROWSER':'1'}, capture_output=True, text=True, timeout=240)
        (ROOT/'test_reports/manual_order_iter54.log').write_text(run.stdout + run.stderr)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        after = subprocess.run(['/usr/local/bin/python3', 'tests/read_staging_iter53.py'], cwd=ROOT, capture_output=True, text=True, timeout=30)
        assert after.returncode == 0, after.stdout + after.stderr
        final = json.loads((ROOT/'test_reports/staging_readonly_iter53.json').read_text())
        assert final['table_hashes'] == evidence['table_hashes']
        (ROOT/'test_reports/staging_readonly_iter54.json').write_text(json.dumps(final, indent=2))
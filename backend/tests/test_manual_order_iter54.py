"""Manual Admin booking on disposable Worker/D1; current staging baseline is read-only."""
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path('/app')


def test_manual_order_and_primary_gate():
    with tempfile.TemporaryDirectory(prefix='TEST_manual54_') as folder:
        baseline, export = Path(folder)/'before.json', Path(folder)/'source.json'
        read = ['/usr/local/bin/python3', 'tests/read_staging_iter53.py', '--baseline', str(baseline)]
        before = subprocess.run([*read, '--export', str(export)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        assert before.returncode == 0, before.stdout + before.stderr
        try:
            run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), 'tests/manual-order-iter54.mts'], cwd=ROOT,
                env={**os.environ, 'DISCOUNT_GATE_BROWSER':'1', 'DISCOUNT_GATE_SOURCE':str(export)}, capture_output=True, text=True, timeout=240)
            (ROOT/'test_reports/manual_order_iter54.log').write_text(run.stdout + run.stderr)
            print(run.stdout)
            assert run.returncode == 0, run.stdout + run.stderr
        finally:
            (ROOT/'test_reports/staging_baseline_manual_iter55.json').write_bytes(baseline.read_bytes())
            after = subprocess.run([*read, '--verify', '--output', str(ROOT/'test_reports/staging_after_manual_iter55.json')], cwd=ROOT, capture_output=True, text=True, timeout=30)
            assert after.returncode == 0, after.stdout + after.stderr
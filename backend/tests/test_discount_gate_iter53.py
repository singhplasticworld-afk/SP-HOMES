"""Saved C310 activation gate on disposable D1; verify this run's exact baseline."""
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path('/app')


def test_saved_c310_discount_gate():
    with tempfile.TemporaryDirectory(prefix='TEST_gate53_') as folder:
        baseline, export = Path(folder)/'before.json', Path(folder)/'source.json'
        read = ['/usr/local/bin/python3', 'tests/read_staging_iter53.py', '--baseline', str(baseline)]
        before = subprocess.run([*read, '--export', str(export)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        assert before.returncode == 0, before.stdout + before.stderr
        try:
            run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), 'tests/discount-gate-iter53.mts'], cwd=ROOT,
                env={**os.environ, 'DISCOUNT_GATE_BROWSER':'1', 'DISCOUNT_GATE_SOURCE':str(export)}, capture_output=True, text=True, timeout=240)
            (ROOT/'test_reports/discount_gate_iter53.log').write_text(run.stdout + run.stderr)
            print(run.stdout)
            assert run.returncode == 0, run.stdout + run.stderr
        finally:
            (ROOT/'test_reports/staging_baseline_gate_iter55.json').write_bytes(baseline.read_bytes())
            after = subprocess.run([*read, '--verify', '--output', str(ROOT/'test_reports/staging_after_gate_iter55.json')], cwd=ROOT, capture_output=True, text=True, timeout=30)
            assert after.returncode == 0, after.stdout + after.stderr
"""Preactivation V1 draft guard against real isolated Worker/D1 V2 activation."""
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path('/app')


def test_activation_draft_worker():
    with tempfile.TemporaryDirectory(prefix='TEST_activation55_') as folder:
        baseline, export = Path(folder)/'before.json', Path(folder)/'source.json'
        read = ['/usr/local/bin/python3', 'tests/read_staging_iter53.py', '--baseline', str(baseline)]
        before = subprocess.run([*read, '--export', str(export)], cwd=ROOT, capture_output=True, text=True, timeout=30)
        assert before.returncode == 0, before.stdout + before.stderr
        try:
            result = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), 'tests/activation-draft-iter55.mts'], cwd=ROOT,
                capture_output=True, text=True, timeout=240, env={**os.environ, 'DISCOUNT_GATE_SOURCE':str(export)})
            (ROOT/'test_reports/activation_draft_iter55.log').write_text(result.stdout + result.stderr)
            print(result.stdout)
            assert result.returncode == 0, result.stdout + result.stderr
        finally:
            (ROOT/'test_reports/staging_baseline_activation_iter55.json').write_bytes(baseline.read_bytes())
            after = subprocess.run([*read, '--verify', '--output', str(ROOT/'test_reports/staging_after_activation_iter55.json')], cwd=ROOT, capture_output=True, text=True, timeout=30)
            assert after.returncode == 0, after.stdout + after.stderr
"""Distributor portal API/security/browser review against disposable Worker/D1 only."""
import os
import subprocess
from pathlib import Path

ROOT = Path('/app')

def test_distributor_portal_real_worker():
    run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), 'tests/distributor-portal-review-iter59.mts'], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=240)
    (ROOT/'test_reports/portal_review_iter59.log').write_text(run.stdout + run.stderr)
    print(run.stdout)
    assert run.returncode == 0, run.stdout + run.stderr
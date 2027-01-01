"""Disposable Worker/D1 regression for new SO4 credit, amendments, rounding and invoice CAS."""
import subprocess
from pathlib import Path

ROOT = Path('/app')

def test_focused_so4_credit_amendments():
    run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), 'tests/so4-focused-iter51.mts'], cwd=ROOT, capture_output=True, text=True, timeout=240)
    (ROOT/'test_reports/so4_focused_iter51.log').write_text(run.stdout + run.stderr)
    print(run.stdout)
    assert run.returncode == 0, run.stdout + run.stderr
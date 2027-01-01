"""Legacy Primary booking guards and Operations browser using genuine disposable Worker/D1."""
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path('/app')

def test_legacy_booking_guards_and_browser():
    with tempfile.TemporaryDirectory(prefix='TEST_legacy57_') as folder:
        baseline, export = Path(folder)/'baseline.json', Path(folder)/'source.json'
        reader = ['/usr/local/bin/python3','tests/read_staging_iter53.py','--baseline',str(baseline)]
        before = subprocess.run([*reader,'--export',str(export)],cwd=ROOT,capture_output=True,text=True,timeout=30)
        assert before.returncode == 0, before.stdout+before.stderr
        (ROOT/'test_reports/staging_baseline_legacy_iter57.json').write_bytes(baseline.read_bytes())
        try:
            run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'),'tests/legacy-booking-iter57.mts'],cwd=ROOT,env={**os.environ,'DISCOUNT_GATE_SOURCE':str(export)},capture_output=True,text=True,timeout=240)
            (ROOT/'test_reports/legacy_booking_iter57.log').write_text(run.stdout+run.stderr)
            print(run.stdout)
            assert run.returncode == 0, run.stdout+run.stderr
        finally:
            after = subprocess.run([*reader,'--verify','--output',str(ROOT/'test_reports/staging_after_legacy_iter57.json')],cwd=ROOT,capture_output=True,text=True,timeout=30)
            assert after.returncode == 0, after.stdout+after.stderr
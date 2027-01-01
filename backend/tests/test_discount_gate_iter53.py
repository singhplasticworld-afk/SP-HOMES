"""Saved C310 activation safety gate, actual Worker/D1 APIs and real component browser."""
import os
import subprocess
from pathlib import Path

ROOT=Path('/app')

def test_saved_c310_discount_gate():
    snapshot=subprocess.run(['/usr/local/bin/python3','tests/read_staging_iter53.py'],cwd=ROOT,capture_output=True,text=True,timeout=30)
    assert snapshot.returncode==0,snapshot.stdout+snapshot.stderr
    run=subprocess.run([str(ROOT/'node_modules/.bin/tsx'),'tests/discount-gate-iter53.mts'],cwd=ROOT,env={**os.environ,'DISCOUNT_GATE_BROWSER':'1'},capture_output=True,text=True,timeout=240)
    (ROOT/'test_reports/discount_gate_iter53.log').write_text(run.stdout+run.stderr)
    print(run.stdout)
    after=subprocess.run(['/usr/local/bin/python3','tests/read_staging_iter53.py'],cwd=ROOT,capture_output=True,text=True,timeout=30)
    assert after.returncode==0,after.stdout+after.stderr
    assert run.returncode==0,run.stdout+run.stderr
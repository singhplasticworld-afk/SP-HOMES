"""Real Worker/D1 fixture for shared mobile selectors, without mutating public business data."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_real_distributor_touch_selection():
    output = ROOT / 'tests/.generated-select-mobile-iter34.mjs'
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/select-mobile-fixture-iter34.mts','--bundle','--platform=node','--format=esm','--packages=external','--jsx=automatic','--loader:.css=empty',f'--outfile={output}'],cwd=ROOT,capture_output=True,text=True)
        assert build.returncode == 0, build.stdout+build.stderr
        run = subprocess.run(['node',str(output)],cwd=ROOT,env=os.environ.copy(),capture_output=True,text=True,timeout=260)
        print(run.stdout)
        assert run.returncode == 0, run.stdout+run.stderr
    finally:
        output.unlink(missing_ok=True)
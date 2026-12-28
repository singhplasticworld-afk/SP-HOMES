"""Colour retirement dependency matrix and concurrent CAS against disposable actual Worker/D1."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_colour_review_routes():
    output = ROOT / 'tests/.generated-colour-review.mjs'
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), 'tests/colour-master-review-api.mts', '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(['node',str(output)],cwd=ROOT,env=os.environ.copy(),capture_output=True,text=True,timeout=200)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        output.unlink(missing_ok=True)
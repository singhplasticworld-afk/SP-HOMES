"""Dispatch linked planning and production suggestions via disposable real Worker/D1 routes."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_dispatch_planning_routes_and_browser():
    output = ROOT / 'tests/.generated-dispatch-planning-api.mjs'
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), 'tests/dispatch-planning-api.mts', '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(['node', str(output)], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=260)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        output.unlink(missing_ok=True)
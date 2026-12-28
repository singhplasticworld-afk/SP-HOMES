"""Photo Process Standards and Process Records: real Worker/D1 validation, sharing and phone UI."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_plc_photos_worker_d1_browser():
    output = ROOT / 'tests/.generated-plc-review.mjs'
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), 'tests/plc-photo-review-api.mts', '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(['node', str(output)], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=260)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        output.unlink(missing_ok=True)
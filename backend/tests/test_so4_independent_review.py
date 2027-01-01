"""Managed Primary Sales isolated Worker/D1, financial documents and actual React UI review."""
import os
import subprocess
from pathlib import Path

ROOT = Path('/app')

def test_so4_isolated_workflow():
    bundle = ROOT / 'tests/.so4-independent50.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), 'tests/so4-independent-iter50.mts', '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={bundle}'], cwd=ROOT, check=True, capture_output=True, text=True)
        result = subprocess.run(['node', str(bundle)], cwd=ROOT, capture_output=True, text=True, timeout=250, env=os.environ.copy())
        (ROOT/'test_reports/so4_review_iter50.log').write_text(result.stdout + result.stderr)
        print(result.stdout)
        assert result.returncode == 0, result.stdout + result.stderr
    finally:
        bundle.unlink(missing_ok=True)
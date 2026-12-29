"""SKU/mould/machine validation, real isolated Worker/D1 persistence and phone UI."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize('source', ['tests/mould-mapping-api.mts', 'tests/mould-mapping-review-api.mts', 'tests/mapping-selection-empty-api.mts'])
def test_mapping_real_worker(source):
    output = ROOT / 'tests' / ('.review-' + Path(source).stem + '.mjs')
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), source, '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(['node', str(output)], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=260)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        output.unlink(missing_ok=True)
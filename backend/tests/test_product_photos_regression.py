"""Photo source and actual disposable D1 route regressions (managed storage tested live separately)."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize('source', ['tests/product-photos.test.ts', 'tests/product-photos-api.mts'])
def test_photo_regression(source):
    output = ROOT / 'tests' / ('.generated-' + Path(source).stem + '.mjs')
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), source, '--bundle', '--platform=node', '--format=esm', '--packages=external', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout+build.stderr
        run = subprocess.run(['node',str(output)],cwd=ROOT,env=os.environ.copy(),capture_output=True,text=True,timeout=200)
        print(run.stdout)
        assert run.returncode == 0, run.stdout+run.stderr
    finally:
        output.unlink(missing_ok=True)
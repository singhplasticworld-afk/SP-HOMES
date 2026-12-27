"""Pure/action/React/browser and actual isolated D1 SKU count regression suites."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize('source', ['tests/sku-stock-taking.test.ts', 'tests/sku-stock-taking-api.mts', 'tests/sku-stock-taking-browser.mts'])
def test_sku_stock_taking(source):
    output = ROOT / 'tests' / ('.generated-' + Path(source).stem + '.mjs')
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), source, '--bundle', '--platform=node', '--format=esm', '--packages=external', '--jsx=automatic', '--loader:.css=empty', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout+build.stderr
        run = subprocess.run(['node',str(output)],cwd=ROOT,env=os.environ.copy(),capture_output=True,text=True,timeout=240)
        print(run.stdout)
        assert run.returncode == 0, run.stdout+run.stderr
    finally:
        output.unlink(missing_ok=True)
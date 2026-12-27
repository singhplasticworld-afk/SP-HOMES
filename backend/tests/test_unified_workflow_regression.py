"""Shared order contexts and multi-SKU stock report: pure, real isolated D1, browser regressions."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize('source', [
    'tests/unified-workflow.test.ts',
    'tests/stock-report-api.mts',
    'tests/unified-workflow-browser.mts',
    'tests/fullpage-orders-browser.mts',
    'tests/distributor-order-editor.test.tsx',
    'tests/company-order-editor.test.tsx',
    'tests/colour-orders.test.ts',
    'tests/company-phase1.test.ts',
    'tests/company-phase2.test.ts',
    'tests/company-sales.test.ts',
    'tests/sfa.test.ts',
    'tests/sales-order-number.test.ts',
    'tests/company-sales-api.mts',
    'tests/sales-order-number-api.mts',
])
def test_unified_workflow(source):
    output = ROOT / 'tests' / ('.generated-' + Path(source).stem + '.mjs')
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), source, '--bundle', '--platform=node', '--format=esm', '--packages=external', '--jsx=automatic', '--loader:.css=empty', f'--outfile={output}'], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout+build.stderr
        run = subprocess.run(['node',str(output)],cwd=ROOT,env=os.environ.copy(),capture_output=True,text=True,timeout=260)
        print(run.stdout)
        assert run.returncode == 0, run.stdout+run.stderr
    finally:
        output.unlink(missing_ok=True)
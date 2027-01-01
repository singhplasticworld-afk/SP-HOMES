"""Existing Primary pricing, Tally and Secondary regressions; isolated fixtures only."""
import subprocess
from pathlib import Path
import pytest

ROOT = Path('/app')

@pytest.mark.parametrize('source', [
    'tests/discount-v2-api.mts',
    'tests/primary-discounts-api.mts',
    'tests/commercial-pdf-api.mts',
    'tests/tally-invoices-api.mts',
    'tests/tally-invoices.test.ts',
    'tests/company-sales.test.ts',
    'tests/sfa.test.ts',
    'tests/company-sales-api.mts',
])
def test_existing_isolated_preservation(source):
    bundle = ROOT/'tests'/('.so4-preserve-'+Path(source).stem+'.mjs')
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),source,'--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,check=True,capture_output=True,text=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=200)
        (ROOT/'test_reports'/('so4_preserve_'+Path(source).stem+'_iter50.log')).write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally:
        bundle.unlink(missing_ok=True)
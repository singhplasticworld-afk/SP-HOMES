"""Managed planning/packing/report integration edge cases, pure disposable TEST objects."""
import subprocess
from pathlib import Path

ROOT=Path('/app')
def test_managed_integration_edges():
    bundle=ROOT/'tests/.so4-edges50.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/so4-integration-edges-iter50.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=60)
        (ROOT/'test_reports/so4_integration_edges_iter50.log').write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally:
        bundle.unlink(missing_ok=True)
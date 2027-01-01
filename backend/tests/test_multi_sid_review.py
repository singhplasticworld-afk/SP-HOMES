"""Multi-SID batch API and actual picker browser integration in disposable D1 only."""
import subprocess
from pathlib import Path

ROOT=Path('/app')

def test_multi_sid_batch_and_picker():
    bundle=ROOT/'tests/.multi-sid-review47.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/multi-sid-review-iter47.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=260)
        (ROOT/'test_reports/multi_sid_iter47.log').write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally:
        bundle.unlink(missing_ok=True)
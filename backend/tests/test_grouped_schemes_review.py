"""Grouped Primary discount schemes: disposable real Worker/D1 and actual React component."""
import os
import subprocess
from pathlib import Path
ROOT=Path('/app')
def test_grouped_schemes_api_and_browser():
    bundle=ROOT/'tests/.grouped-review48.mjs'
    try:
        subprocess.run([str(ROOT/'node_modules/.bin/esbuild'),'tests/grouped-schemes-review-iter48.mts','--bundle','--platform=node','--format=esm','--packages=external',f'--outfile={bundle}'],cwd=ROOT,capture_output=True,text=True,check=True)
        result=subprocess.run(['node',str(bundle)],cwd=ROOT,capture_output=True,text=True,timeout=260,env=os.environ.copy())
        (ROOT/'test_reports/grouped_review_iter48.log').write_text(result.stdout+result.stderr)
        print(result.stdout)
        assert result.returncode==0,result.stdout+result.stderr
    finally:
        bundle.unlink(missing_ok=True)
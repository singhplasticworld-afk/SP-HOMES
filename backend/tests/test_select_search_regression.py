"""Search option matching unit regression; browser review is unsaved public UI only."""
import os
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_selection_matching():
    output = ROOT / 'tests/.generated-select-search.mjs'
    try:
        build = subprocess.run([str(ROOT/'node_modules/.bin/esbuild'), 'tests/select-search.test.ts', '--bundle', '--platform=node', '--format=esm', f'--outfile={output}'],cwd=ROOT,capture_output=True,text=True)
        assert build.returncode == 0, build.stdout+build.stderr
        run = subprocess.run(['node',str(output)],cwd=ROOT,env=os.environ.copy(),capture_output=True,text=True,timeout=60)
        assert run.returncode == 0, run.stdout+run.stderr
    finally:
        output.unlink(missing_ok=True)
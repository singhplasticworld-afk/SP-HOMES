"""Run native TS pricing/product and real isolated D1 route regressions with JUnit support."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize("source", [
    "tests/primary-discounts.test.ts",
    "tests/operations.test.ts",
    "tests/dead-stock.test.ts",
    "tests/dead-stock-batch.test.ts",
    "tests/dead-stock-ui.test.tsx",
    "tests/primary-discounts-api.mts",
    "tests/dead-stock-api.mts",
    "tests/colour-master.test.ts",
    "tests/colour-master-api.mts",
    "tests/dispatch-bdl.test.ts",
    "tests/production-flexibility.test.ts",
    "tests/production-flexibility-api.mts",
])
def test_native_regression(source):
    output = ROOT / "tests" / (".generated-" + Path(source).stem + ".mjs")
    try:
        build = subprocess.run([str(ROOT / "node_modules/.bin/esbuild"), source,
            "--bundle", "--platform=node", "--format=esm", "--packages=external", "--jsx=automatic", "--loader:.css=empty",
            f"--outfile={output}"], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        run = subprocess.run(["node", str(output)], cwd=ROOT,
            env=os.environ.copy(), capture_output=True, text=True, timeout=200)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        output.unlink(missing_ok=True)
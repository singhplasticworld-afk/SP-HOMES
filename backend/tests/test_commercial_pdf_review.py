"""Commercial PDFs and primary/QD pricing through real disposable Worker/D1 fixtures."""
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize("name", ["commercial-pdf-api", "primary-discounts-api", "commercial-review-iter40"])
def test_commercial_regression(name):
    bundle = ROOT / "tests" / f".{name}.mjs"
    try:
        built = subprocess.run([str(ROOT / "node_modules/.bin/esbuild"), f"tests/{name}.mts", "--bundle", "--platform=node", "--format=esm", "--packages=external", f"--outfile={bundle}"], cwd=ROOT, capture_output=True, text=True)
        assert built.returncode == 0, built.stdout + built.stderr
        result = subprocess.run(["node", str(bundle)], cwd=ROOT, capture_output=True, text=True, timeout=200)
        (ROOT / "test_reports" / f"{name}-iter40.log").write_text(result.stdout + result.stderr)
        print(result.stdout)
        assert result.returncode == 0, result.stdout + result.stderr
    finally:
        bundle.unlink(missing_ok=True)
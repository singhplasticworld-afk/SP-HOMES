"""Mould repair real Worker/D1 lifecycle, permissions, production safety and browser/PDF."""
import os
import json
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.mark.parametrize("source", ["tests/mould-repairs-review-api.mts", "tests/mould-repair-review-browser.mts"])
def test_mould_repairs_real_worker(source):
    output = ROOT / "tests" / (".review-" + Path(source).stem + ".mjs")
    try:
        build = subprocess.run([str(ROOT / "node_modules/.bin/esbuild"), source, "--bundle", "--platform=node", "--format=esm", "--packages=external", f"--outfile={output}"], cwd=ROOT, capture_output=True, text=True)
        assert build.returncode == 0, build.stdout + build.stderr
        result = subprocess.run(["node", str(output)], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=260)
        print(result.stdout)
        assert result.returncode == 0, result.stdout + result.stderr
    finally:
        output.unlink(missing_ok=True)

@pytest.mark.parametrize("field", ["problem", "mouldId"])
def test_pdf_preserves_accepted_text(field):
    """Accepted Unicode problem and full 100-character mould identifier must survive export."""
    output = ROOT / "tests/.review-mould-pdf.mjs"
    try:
        subprocess.run([str(ROOT / "node_modules/.bin/esbuild"), "tests/mould-repair-pdf-review.mts", "--bundle", "--platform=node", "--format=esm", "--packages=external", f"--outfile={output}"], cwd=ROOT, check=True, capture_output=True)
        subprocess.run(["node", str(output)], cwd=ROOT, check=True, capture_output=True)
        text = subprocess.run(["pdftotext", "-layout", str(ROOT / "test_reports/mould_pdf_fidelity_iter32.pdf"), "-"], check=True, capture_output=True, text=True).stdout
        expected = json.loads((ROOT / "test_reports/mould_pdf_expected_iter32.json").read_text())
        value = "मरम्मत" if field == "problem" else expected[field]
        assert "".join(value.split()) in "".join(text.split()), f"PDF drops accepted {field}: {text}"
    finally:
        output.unlink(missing_ok=True)
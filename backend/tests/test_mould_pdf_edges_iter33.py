"""Real PDF script coverage and multipage/long-SKU fidelity; no storage or API mocks."""
import subprocess
from pathlib import Path
import pytest

ROOT = Path(__file__).resolve().parents[2]

@pytest.fixture(scope="module")
def edge_pdfs():
    bundle = ROOT / "tests/.review-pdf-edges.mjs"
    try:
        subprocess.run([str(ROOT / "node_modules/.bin/esbuild"), "tests/mould-pdf-edge-iter33.mts", "--bundle", "--platform=node", "--format=esm", "--packages=external", f"--outfile={bundle}"], cwd=ROOT, check=True, capture_output=True)
        subprocess.run(["node", str(bundle)], cwd=ROOT, check=True, capture_output=True)
        return ROOT / "test_reports"
    finally:
        bundle.unlink(missing_ok=True)

def test_other_accepted_language_preserved(edge_pdfs):
    text = subprocess.run(["pdftotext", "-layout", str(edge_pdfs / "mould_pdf_tamil_iter33.pdf"), "-"], check=True, capture_output=True, text=True).stdout
    assert "பழுது" in text, "Accepted Tamil problem is absent; visual raster shows missing-glyph boxes"

def test_full_multiline_report_and_sku_list(edge_pdfs):
    text = subprocess.run(["pdftotext", "-layout", str(edge_pdfs / "mould_pdf_multipage_iter33.pdf"), "-"], check=True, capture_output=True, text=True).stdout
    assert all(f"END_{i}" in text for i in range(8)), "A repair is truncated"
    assert text.count("TEST_SKU_49") == 8, "Linked-SKU list is truncated"
    assert "मरम्मत" in text and "TEST_" + "C" * 95 in "".join(text.split())
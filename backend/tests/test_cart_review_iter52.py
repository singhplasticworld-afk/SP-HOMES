"""Live cart and legacy contract tests use generated sessions and disposable D1 only."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT = Path('/app')

@pytest.mark.parametrize('script', ['cart-review-iter52','so4-independent-iter50','so4-focused-iter51','discount-v2-api','commercial-pdf-api','dispatch-planning-api'])
def test_disposable_cart_and_legacy(script):
    run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), f'tests/{script}.mts'], cwd=ROOT, capture_output=True, text=True, timeout=240, env=os.environ.copy())
    (ROOT/f'test_reports/{script}-iter52.log').write_text(run.stdout + run.stderr)
    print(run.stdout)
    assert run.returncode == 0, run.stdout + run.stderr
"""Actual Expo/Worker/D1 recovery and role regression; storage success responses explicitly simulated."""
import os
import subprocess
from pathlib import Path
import pytest

ROOT=Path(__file__).resolve().parents[2]
def test_mobile_followup_browser():
    if not os.environ.get('MOBILE_REVIEW_URL'):
        pytest.skip('MOBILE_REVIEW_URL is required for the running Expo preview')
    result=subprocess.run(['npx','tsx','tests/mobile-followup-fixture-iter37.mts'],cwd=ROOT,capture_output=True,text=True,timeout=180)
    (ROOT/'test_reports/mobile_followup_iter37.log').write_text(result.stdout+result.stderr)
    assert result.returncode==0,result.stdout+result.stderr
    assert 'PASS no uncaught runtime error' in result.stdout
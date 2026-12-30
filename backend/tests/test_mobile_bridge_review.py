"""Real Expo mobile bridge regression on disposable Miniflare Worker/D1; no public writes."""
import subprocess
import re
import pytest
from pathlib import Path
ROOT=Path(__file__).resolve().parents[2]

@pytest.fixture(scope='module')
def bridge_run():
    result=subprocess.run(['npx','tsx','tests/mobile-bridge-fixture.mts'],cwd=ROOT,capture_output=True,text=True,timeout=180)
    (ROOT/'test_reports/mobile_fixture_pytest_iter36.log').write_text(result.stdout+result.stderr)
    return result

def test_existing_mobile_bridge(bridge_run):
    result=bridge_run
    assert result.returncode == 0,result.stdout+result.stderr
    assert 'PASS seven existing login identities' in result.stdout

def test_malformed_auth_is_client_error(bridge_run):
    assert re.findall(r'OBSERVED malformed mobile auth status (\d+)',bridge_run.stdout) == ['400','400'],bridge_run.stdout+bridge_run.stderr
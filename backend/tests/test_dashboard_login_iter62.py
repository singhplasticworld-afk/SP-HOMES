"""Dashboard login redirects and setup gate: generated identities, disposable real Worker/D1."""
import os
import subprocess
from pathlib import Path

ROOT = Path('/app')


def test_dashboard_login_fullpage():
    source = (ROOT/'tests/distributor-portal-review-iter60.mts').read_text()
    source = source[:source.index(" await check('00")]
    extra = (ROOT/'tests/dashboard-login-runner-iter62.txt').read_text()
    script = ROOT/'tests/TEST_dashboard_login_iter62.mts'
    try:
        with script.open('x') as stream:
            stream.write(source + extra)
        run = subprocess.run([str(ROOT/'node_modules/.bin/tsx'), str(script)], cwd=ROOT, env=os.environ.copy(), capture_output=True, text=True, timeout=240)
        (ROOT/'test_reports/dashboard_login_iter62.log').write_text(run.stdout + run.stderr)
        print(run.stdout)
        assert run.returncode == 0, run.stdout + run.stderr
    finally:
        script.unlink(missing_ok=True)
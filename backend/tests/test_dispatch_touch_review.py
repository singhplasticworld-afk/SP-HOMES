"""Phone-touch SKU picker against actual Worker/D1 with >100 zero draft rows."""
from test_dispatch_planning_regression import test_dispatch_planning_routes_and_browser as run_fixture

def test_dispatch_touch_and_long_draft(monkeypatch):
    monkeypatch.setenv('DISPATCH_BROWSER','1')
    monkeypatch.setenv('DISPATCH_TOUCH_REVIEW','1')
    run_fixture()
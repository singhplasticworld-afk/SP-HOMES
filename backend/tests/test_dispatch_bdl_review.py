"""Whole-BDL boundaries and legacy browser adjustment on actual disposable Worker/D1."""
from test_dispatch_planning_regression import test_dispatch_planning_routes_and_browser as run_fixture


def test_dispatch_bdl_review(monkeypatch):
    monkeypatch.setenv('DISPATCH_BROWSER', '1')
    monkeypatch.setenv('DISPATCH_REVIEW', '1')
    run_fixture()
"""Retained real full-page order saving/reload checks on disposable Worker/D1."""
from test_unified_workflow_regression import test_unified_workflow as run_workflow


def test_fullpage_orders():
    run_workflow('tests/fullpage-orders-browser.mts')
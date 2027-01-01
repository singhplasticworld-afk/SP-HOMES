"""Static approval-binding boundaries and snapshot verifier drift protection (no DB writes)."""
import copy
import importlib.util
import re
from pathlib import Path
import pytest

ROOT = Path('/app')
FLAGS = ['SP_DISCOUNT_ACTIVATION_APPROVED', 'SP_DISCOUNT_TALLY_COMPATIBLE']


def test_approval_flags_server_only_and_activation_requirements():
    config = (ROOT/'vite.config.ts').read_text()
    binding = config.split('...(command === "serve" ? {vars: Object.fromEntries(', 1)[1].split(')} : {})', 1)[0]
    for flag in FLAGS:
        assert config.count(flag) == 1 and flag in binding
    assert '.filter(key => Boolean(process.env[key]))' in binding
    assert '.map(key => [key, process.env[key]!])' in binding
    assert not re.search(r'\bdefine\s*:|\benvPrefix\s*:', config)
    assert not any('VITE_'+flag in config for flag in FLAGS)
    route = (ROOT/'app/api/discount-management/route.ts').read_text().split('action==="activation"', 1)[1]
    assert 'SP_DISCOUNT_ACTIVATION_APPROVED==="true"' in route
    assert 'SP_DISCOUNT_TALLY_COMPATIBLE!=="true"' in route
    assert 'if(!state.discountArchive)throw' in route
    assert 'r.type==="DD"&&!r.distributorId&&r.status==="active"' in route
    assert '!Number.isFinite(Date.parse(at))' in route
    assert 'new Date(at).toISOString()' in route
    client = ROOT/'dist/client'
    assert client.exists()
    for file in client.rglob('*'):
        if file.is_file() and file.suffix in ['.js', '.mjs', '.json', '.html']:
            content = file.read_text()
            assert not any(flag in content for flag in FLAGS), str(file)


def test_baseline_verifier_only_ignores_runtime_metadata():
    spec = importlib.util.spec_from_file_location('staging_read', ROOT/'tests/read_staging_iter53.py')
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    before, _ = module.snapshot()
    current = copy.deepcopy(before)
    current['runtime_metadata_hash'] = 'TEST_changed_bookmark'
    module.verify(before, current)
    # Every protected field, including revision, payload, tables/Tally and source, rejects drift.
    for key in [k for k in before if k != 'runtime_metadata_hash']:
        changed = copy.deepcopy(before)
        changed[key] = 'TEST_changed_value'
        with pytest.raises(AssertionError, match='changed during tests'):
            module.verify(before, changed)
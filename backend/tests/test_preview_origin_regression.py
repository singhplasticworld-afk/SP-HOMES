# Preview-origin regression: safe logout probes and isolated header-forwarding unit tests.
import asyncio
import os
import re
import runpy
from pathlib import Path
from urllib.parse import urlsplit

import dotenv
import httpx
import pytest
import requests
from starlette.requests import Request

BASE = os.environ['preview_endpoint'].rstrip('/')
DIRECT = os.environ['PREVIEW_API_URL'].rstrip('/')
HOST = urlsplit(BASE).hostname
LABEL, SUFFIX = HOST.split('.', 1)
ORIGINS = [
    (BASE, 200),
    (f'https://{LABEL}.cluster-1.{SUFFIX}', 200),
    ('https://foreign.example', 403),
    (f'https://other-app.{SUFFIX}', 403),
    (BASE + '.evil.example', 403),
    (None, 403),
]


@pytest.mark.parametrize('target', [BASE, DIRECT], ids=['public', 'backend'])
@pytest.mark.parametrize('origin,status', ORIGINS, ids=['current', 'cluster-alias', 'foreign', 'other-app', 'lookalike', 'missing'])
def test_origin_policy_without_cookie(target, origin, status):
    headers = {'X-Forwarded-Proto': 'https'}
    if origin is not None:
        headers['Origin'] = origin
    r = requests.post(target + '/api/admin-auth', headers=headers,
                      json={'action': 'logout'}, timeout=45)
    assert r.status_code == status, f'{r.status_code}: {r.text[:160]}'
    if status == 200:
        assert r.json() == {'ok': True}
    elif origin is None:
        assert r.json() == {'error': 'Invalid request origin.'}
    else:
        # Vinext rejects disallowed origins before the JSON route executes.
        assert r.text == 'Forbidden'


def test_wrong_password_once():
    text = Path('/app/memory/test_credentials.md').read_text()
    username = re.search(r'^- Username: (.+)$', text, re.M).group(1)
    r = requests.post(BASE + '/api/admin-auth', headers={'Origin': BASE},
                      json={'action': 'login', 'username': username, 'password': 'TEST_invalid_password_2026'}, timeout=45)
    assert r.status_code == 401
    assert r.json() == {'error': 'Invalid login ID or password.'}
    assert 'sp_admin=' not in r.headers.get('set-cookie', '')


@pytest.mark.parametrize('target', [BASE, DIRECT], ids=['public', 'backend'])
def test_logout_cookie_flags_and_protected_state(target):
    r = requests.post(target + '/api/admin-auth', headers={'Origin': BASE, 'X-Forwarded-Proto': 'https'},
                      json={'action': 'logout'}, timeout=45)
    assert r.status_code == 200 and r.json() == {'ok': True}
    cookie = r.headers.get('set-cookie', '')
    assert 'HttpOnly' in cookie and 'Secure' in cookie and 'Max-Age=0' in cookie
    print('Logout cookie flags:', {'secure': 'Secure' in cookie, 'httpOnly': 'HttpOnly' in cookie,
                                    'sameSiteStrict': 'SameSite=Strict' in cookie, 'sameSiteNone': 'SameSite=None' in cookie})
    auth = requests.get(target + '/api/admin-auth', timeout=45)
    assert auth.status_code == 200 and auth.json() == {'authenticated': False, 'recovery': False}
    state = requests.get(target + '/api/state', timeout=45)
    assert state.status_code == 403 and state.json() == {'error': 'Factory login required.'}


@pytest.mark.parametrize('proto', ['https', 'http', 'https, http'])
def test_python_proxy_preserves_origin_proto_and_ignores_app_url(monkeypatch, proto):
    captured = {}
    class Transport:
        def __init__(self, **kwargs):
            captured['base_url'] = kwargs['base_url']
        async def request(self, method, url, **kwargs):
            captured.update(method=method, url=url, **kwargs)
            return httpx.Response(200, json={'ok': True})
    monkeypatch.setattr(dotenv, 'load_dotenv', lambda: None)
    monkeypatch.setattr(httpx, 'AsyncClient', Transport)
    monkeypatch.setenv('APP_URL', 'https://unrelated.example')
    monkeypatch.setenv('PREVIEW_PORT', urlsplit(DIRECT).port.__str__())
    monkeypatch.delenv('PREVIEW_PROXY_URL', raising=False)
    module = runpy.run_path('/app/backend/server.py')
    async def receive():
        return {'type': 'http.request', 'body': b'{"action":"logout"}', 'more_body': False}
    req = Request({'type': 'http', 'method': 'POST', 'scheme': 'http',
                   'server': ('test', 80), 'path': '/api/admin-auth', 'query_string': b'probe=1',
                   'headers': [(b'host', b'test'), (b'origin', BASE.encode()),
                               (b'x-forwarded-proto', proto.encode())]}, receive)
    response = asyncio.run(module['forward'](req))
    assert response.status_code == 200
    assert captured['base_url'] == 'http://127.0.0.1:' + os.environ['PREVIEW_PORT']
    assert captured['headers']['origin'] == BASE
    assert captured['headers']['x-forwarded-proto'] == proto
    assert 'host' not in captured['headers']
    assert captured['url'] == '/api/admin-auth?probe=1'
    assert captured['content'] == b'{"action":"logout"}'


def test_python_proxy_uses_explicit_page_proxy_not_app_url(monkeypatch):
    captured = {}
    monkeypatch.setattr(dotenv, 'load_dotenv', lambda: None)
    monkeypatch.setenv('APP_URL', 'https://unrelated.example')
    monkeypatch.setenv('PREVIEW_PROXY_URL', BASE)
    def transport(**kwargs):
        captured.update(kwargs)
        return object()
    monkeypatch.setattr(httpx, 'AsyncClient', transport)
    runpy.run_path('/app/backend/server.py')
    assert captured['base_url'] == BASE
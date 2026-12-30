"""Exact public Expo tunnel CORS and existing cookie-route denial; no business mutations."""
import os
import pytest
import requests

BASE = os.environ['preview_endpoint'].rstrip('/')
ORIGIN = os.environ['MOBILE_REVIEW_URL'].rstrip('/')


def test_exact_mobile_preflight():
    response = requests.options(BASE + '/api/mobile/auth', headers={
        'Origin': ORIGIN, 'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type,authorization,x-sp-mobile-realm'}, timeout=30)
    assert response.status_code == 204
    assert response.content == b''
    assert response.headers.get('access-control-allow-origin') == '*'


def test_exact_mobile_anonymous_state():
    response = requests.get(BASE + '/api/mobile/state', headers={'Origin': ORIGIN}, timeout=30)
    assert response.status_code == 401
    assert response.json() == {'error': 'Mobile login required.'}
    assert response.headers.get('access-control-allow-origin') == '*'


@pytest.mark.parametrize('path', ['/api/admin-auth', '/api/state'])
def test_exact_cookie_routes_reject_tunnel(path):
    headers = {'Origin': ORIGIN, 'Access-Control-Request-Method': 'POST',
               'Access-Control-Request-Headers': 'content-type'}
    preflight = requests.options(BASE + path, headers=headers, timeout=30)
    assert preflight.status_code == 403
    assert preflight.text == 'Forbidden'
    assert preflight.headers.get('access-control-allow-origin') is None
    response = requests.post(BASE + path, headers={'Origin': ORIGIN},
                             json={'action': 'logout'}, timeout=30)
    assert response.status_code == 403
    assert response.text == 'Forbidden'